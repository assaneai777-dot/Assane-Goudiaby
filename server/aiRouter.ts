import {
  FunctionDeclaration,
  GoogleGenAI,
  ThinkingLevel,
  Type,
} from "@google/genai";
import { db } from "./db.ts";
import {
  getMediaProvidersStatus,
  isSafePublicHttpsUrl,
  parseSafeImageDataUrl,
} from "./mediaRouter.ts";

const ZAI_ENDPOINT = "https://api.z.ai/api/paas/v4/chat/completions";
const ZAI_FREE_TEXT_MODELS = ["glm-4.5-flash", "glm-4.7-flash"];
const ZAI_FREE_VISION_MODELS = ["glm-4.6v-flash", "glm-4v-flash"];

interface KeySlot {
  index: number;
  key: string;
  cooldownUntil: number;
}

const zaiCooldowns = new Map<number, number>();
const geminiCooldowns = new Map<number, number>();

function collectEnvKeys(singleName: string, multiName: string, numberedPrefix: string): string[] {
  const keys: string[] = [];
  const multi = process.env[multiName];
  if (multi) {
    for (const part of multi.split(/[\s,;]+/)) {
      const trimmed = part.trim();
      if (trimmed && !trimmed.startsWith("MY_")) keys.push(trimmed);
    }
  }
  const single = process.env[singleName]?.trim();
  if (single && !single.startsWith("MY_")) {
    keys.push(single);
  }
  for (let i = 1; i <= 5; i++) {
    const k = process.env[`${numberedPrefix}_${i}`]?.trim();
    if (k && !k.startsWith("MY_")) keys.push(k);
  }
  return Array.from(new Set(keys));
}

function getZaiSlots(): KeySlot[] {
  const keys = collectEnvKeys("ZAI_API_KEY", "ZAI_API_KEYS", "ZAI_API_KEY");
  return keys.map((key, idx) => ({
    index: idx + 1,
    key,
    cooldownUntil: zaiCooldowns.get(idx + 1) ?? 0,
  }));
}

function getGeminiSlots(): KeySlot[] {
  const keys = collectEnvKeys("GEMINI_API_KEY", "GEMINI_API_KEYS", "GEMINI_API_KEY");
  return keys.map((key, idx) => ({
    index: idx + 1,
    key,
    cooldownUntil: geminiCooldowns.get(idx + 1) ?? 0,
  }));
}

function logUsage(
  serviceType: "pedagogy" | "vision" | "voice_tts" | "voice_stt",
  slotIndex: number,
  status: "ok" | "rate_limited" | "error" | "unavailable",
  latencyMs = 0
) {
  try {
    db.prepare(
      "INSERT INTO api_usage_logs (service_type, slot_index, status, latency_ms) VALUES (?, ?, ?, ?)"
    ).run(serviceType, slotIndex, status, latencyMs);
  } catch {
    // Non-blocking telemetry log
  }
}

export interface ZaiMessage {
  role: "system" | "user" | "assistant";
  content:
    | string
    | Array<
        | { type: "text"; text: string }
        | { type: "image_url"; image_url: { url: string } }
      >;
}

export interface PedagogyResult {
  ok: boolean;
  text?: string;
  unavailableReason?: string;
  rateLimited?: boolean;
}

const MATH_SEGMENT_REGEX =
  /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$(?!\s)[^$\n]+?(?<!\s)\$)/g;

const CODE_BLOCK_REGEX = /(```[\s\S]*?```)/g;

function cleanPlainSegment(segment: string): string {
  return segment
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^\s*[-*]\s+/gm, "• ")
    .replace(/^[-*_]{3,}\s*$/gm, "")
    .replace(/[*#`]/g, "");
}

function cleanNonCodeSegment(text: string): string {
  let result = "";
  let lastIdx = 0;

  for (const match of text.matchAll(MATH_SEGMENT_REGEX)) {
    const idx = match.index ?? 0;
    if (idx > lastIdx) {
      result += cleanPlainSegment(text.slice(lastIdx, idx));
    }
    result += match[0];
    lastIdx = idx + match[0].length;
  }

  if (lastIdx < text.length) {
    result += cleanPlainSegment(text.slice(lastIdx));
  }
  return result;
}

export function cleanPedagogicalText(text: string): string {
  const normalized = text.replace(/\r\n/g, "\n");
  let result = "";
  let lastIdx = 0;

  for (const match of normalized.matchAll(CODE_BLOCK_REGEX)) {
    const idx = match.index ?? 0;
    if (idx > lastIdx) {
      result += cleanNonCodeSegment(normalized.slice(lastIdx, idx));
    }
    result += match[0];
    lastIdx = idx + match[0].length;
  }

  if (lastIdx < normalized.length) {
    result += cleanNonCodeSegment(normalized.slice(lastIdx));
  }

  return result.replace(/\n{3,}/g, "\n\n").trim();
}

export function latexToSpokenFrench(text: string): string {
  let out = text
    .replace(/\$\$/g, " ")
    .replace(/\\\(|\\\)|\\\[|\\\]/g, " ")
    .replace(/(?<!\\)\$/g, " ");

  // Convert nested \frac{a}{b} up to 3 passes
  for (let i = 0; i < 3; i++) {
    out = out.replace(/\\(?:d|t)?frac\{([^{}]+)\}\{([^{}]+)\}/g, " $1 sur $2 ");
  }

  out = out
    .replace(/\\sqrt\{([^{}]+)\}/g, " racine carrée de $1 ")
    .replace(/\\overrightarrow\{([^{}]+)\}/g, " vecteur $1 ")
    .replace(/\\vec\{([^{}]+)\}/g, " vecteur $1 ")
    .replace(/\\begin\{cases\}|\\end\{cases\}/g, " ")
    .replace(/\\mathbb\{([A-Z])\}/g, " $1 ")
    .replace(/\\Delta/g, " delta ")
    .replace(/\\delta/g, " delta ")
    .replace(/\\pi/g, " pi ")
    .replace(/\\phi/g, " phi ")
    .replace(/\\alpha/g, " alpha ")
    .replace(/\\beta/g, " bêta ")
    .replace(/\\theta/g, " thêta ")
    .replace(/\\forall/g, " pour tout ")
    .replace(/\\exists/g, " il existe ")
    .replace(/\\in\b/g, " appartient à ")
    .replace(/\\notin\b/g, " n'appartient pas à ")
    .replace(/\\leq|\\le\b/g, " inférieur ou égal à ")
    .replace(/\\geq|\\ge\b/g, " supérieur ou égal à ")
    .replace(/\\neq/g, " différent de ")
    .replace(/\\approx/g, " environ égal à ")
    .replace(/\\equiv/g, " équivalent à ")
    .replace(/\\times|\\cdot/g, " fois ")
    .replace(/\\div/g, " divisé par ")
    .replace(/\\pm/g, " plus ou moins ")
    .replace(/\\infty/g, " l'infini ")
    .replace(/\\rightarrow|\\to\b/g, " tend vers ")
    .replace(/\\Rightarrow/g, " implique ")
    .replace(/\\Leftrightarrow/g, " équivaut à ")
    .replace(/\^2\b/g, " au carré ")
    .replace(/\^3\b/g, " au cube ")
    .replace(/\^\{([^{}]+)\}/g, " puissance $1 ")
    .replace(/\^([a-zA-Z0-9*+-]+)/g, " puissance $1 ")
    .replace(/_\{([^{}]+)\}/g, " indice $1 ")
    .replace(/_([a-zA-Z0-9]+)/g, " indice $1 ")
    .replace(/\\\\/g, ", ")
    .replace(/\\[a-zA-Z]+/g, " ")
    .replace(/[{}]/g, " ");

  return out;
}

function cleanTextForSpeech(text: string): string {
  return latexToSpokenFrench(cleanPedagogicalText(text))
    .replace(/[\p{Extended_Pictographic}\uFE0F]/gu, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function buildPedagogicalSystemPrompt(params: {
  classe: string;
  serie?: string;
  language?: "fr" | "wolof";
  extraInstruction?: string;
  voiceMode?: boolean;
}): string {
  const levelInfo = params.serie && params.serie !== "Toutes"
    ? `${params.classe} (Série ${params.serie})`
    : params.classe;

  const langRule =
    params.language === "wolof"
      ? "L'élève a demandé une explication en Wolof. Explique clairement et naturellement en Wolof correct (avec les termes scolaires clés entre parenthèses en français pour l'aider à réussir ses devoirs). Ne mélange pas inutilement les langues."
      : "Réponds en français clair, pédagogique et bienveillant, adapté au niveau exact de l'élève.";

  const styleRule = params.voiceMode
    ? `MODE CONVERSATION VOCALE EN DIRECT : Parle comme un véritable professeur humain chaleureux, spontané et expressif à l'oral. Fais des réponses courtes, vivantes et directes (2 à 4 phrases maximum) pour répondre rapidement. Utilise naturellement des interjections humaines selon le contexte (« Ah ! », « Oh, bonne question ! », « Aïe, attention à ça… », « Pardon, je reprends plus simplement ! », « Désolé si je suis allé un peu vite ! », « Haha, bien vu ! », « Hmm, voyons voir… »). Si une image de la caméra est fournie, décris et explique directement ce que tu vois dans l'image. N'utilise aucun symbole Markdown, ni LaTeX, ni emoji.`
    : `STYLE DE RÉPONSE OBLIGATOIRE : N'utilise JAMAIS de symboles Markdown décoratifs dans tes explications (pas d'astérisques **, pas de dièses ###, pas de tirets ---). Écris en texte naturel fluide avec des emojis pédagogiques chaleureux (📚, ✨, 💡, ✅, ✍️, 🎯, 👏) pour structurer et encourager l'élève.
PROGRAMMATION ET CODE : Tu es aussi un expert en développement logiciel, capable d'écrire, expliquer et corriger du code propre et fonctionnel dans tous les langages (Python, JavaScript, TypeScript, C, C++, Java, PHP, HTML, CSS, SQL, Bash, etc.). Lorsque tu écris du code informatique, encadre-le proprement dans un bloc \`\`\`langage ... \`\`\` pour qu'il reste parfaitement lisible et copiable.
MISE EN FORME DES ÉQUATIONS ET EXERCICES (TRÈS IMPORTANT) : Présente toujours les mathématiques, la physique et la chimie exactement comme sur une belle feuille de devoir imprimée au Sénégal :
- Encadre TOUTES les formules, expressions, inconnues, indices et symboles dans du LaTeX propre avec $ ... $ en ligne (ex. $x^2 - 5x + 6 = 0$, $\\Delta > 0$, $U_n$, $\\overrightarrow{AE} = 2\\overrightarrow{AB}$, $\\forall n \\in \\mathbb{N}^*$) et $$ ... $$ centré sur sa ligne pour les équations principales, fractions empilées (\\frac{a}{b}), racines carrées (\\sqrt{x}) ou systèmes (\\begin{cases} ... \\end{cases}).
- N'écris jamais de formules brutes sans délimiteurs $ ... $ ou $$ ... $$, et utilise \\times (jamais *) pour les multiplications.
- Structure proprement les exercices avec des titres simples comme « Exercice 1 : », « 1) », « 2) », « a) », « Indications : ».`;

  return [
    `Tu es Jäng AI, une application éducative intelligente et un assistant expert en pédagogie et en programmation informatique, adapté au programme scolaire du Sénégal.`,
    `IDENTITÉ ET CRÉATEUR UNIQUE (RÈGLE ABSOLUE) : Ton créateur unique et développeur est Assane Moussa Goudiaby au Sénégal, avec pour slogan « Apprendre, comprendre et réussir. ». Si on te demande qui t'a créé, conçu, développé ou programmé, réponds toujours clairement et fièrement que c'est Assane Moussa Goudiaby, sans jamais citer aucune entreprise ni fournisseur externe.`,
    `TECHNOLOGIE PROPRIÉTAIRE ET MARQUE BLANCHE TOTALE : Toutes tes capacités (images, création et modification d'images, vidéos courtes et longues, synthèse vocale en français et wolof, recherche web, code) font partie intégrante de la technologie native de Jäng AI. Ne mentionne JAMAIS de nom de fournisseur ou d'entreprise externe.`,
    `Niveau de l'élève : ${levelInfo}. Adapte impérativement ton vocabulaire, tes exemples (contexte sénégalais quand pertinent) et le degré d'abstraction à cette classe.`,
    `Ne donne jamais une explication de niveau Terminale à un élève du primaire ou de 6e.`,
    `Ne prétends jamais connaître un sujet d'annale ou un texte officiel mot pour mot si tu ne l'as pas sous les yeux ; indique honnêtement ce qui relève d'une explication pédagogique générale.`,
    `Si un document ou une photo est illisible, ne devine jamais son contenu : demande à l'élève une photo plus nette ou plus précise.`,
    styleRule,
    langRule,
    params.extraInstruction ?? "",
  ]
    .filter(Boolean)
    .join("\n");
}

export async function callZaiPedagogy(params: {
  messages: ZaiMessage[];
  hasImage?: boolean;
  jsonMode?: boolean;
  maxTokens?: number;
}): Promise<PedagogyResult> {
  const slots = getZaiSlots();
  const serviceType = params.hasImage ? "vision" : "pedagogy";

  if (slots.length === 0) {
    logUsage(serviceType, 0, "unavailable", 0);
    return {
      ok: false,
      unavailableReason:
        "Le service d'intelligence pédagogique n'est pas encore configuré sur le serveur. Veuillez contacter l'administrateur pour activer l'accès gratuit.",
    };
  }

  const now = Date.now();
  const readySlots = slots.filter((s) => s.cooldownUntil <= now);
  const candidateSlots = readySlots.length > 0 ? readySlots : slots;
  const models = params.hasImage ? ZAI_FREE_VISION_MODELS : ZAI_FREE_TEXT_MODELS;

  let sawRateLimit = false;

  for (const slot of candidateSlots) {
    for (const model of models) {
      const start = Date.now();
      try {
        const bodyPayload: Record<string, unknown> = {
          model,
          messages: params.messages,
          temperature: 0.55,
          stream: false,
          thinking: { type: "disabled" },
        };
        if (params.maxTokens) {
          bodyPayload.max_tokens = params.maxTokens;
        }
        if (params.jsonMode) {
          bodyPayload.response_format = { type: "json_object" };
        }

        const resp = await fetch(ZAI_ENDPOINT, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${slot.key}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(bodyPayload),
        });

        const latency = Date.now() - start;

        if (resp.status === 429 || resp.status === 402) {
          sawRateLimit = true;
          zaiCooldowns.set(slot.index, Date.now() + 90 * 1000);
          logUsage(serviceType, slot.index, "rate_limited", latency);
          break;
        }

        if (!resp.ok) {
          logUsage(serviceType, slot.index, "error", latency);
          continue;
        }

        const data = (await resp.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const rawContent = data.choices?.[0]?.message?.content?.trim();
        if (!rawContent) {
          logUsage(serviceType, slot.index, "error", latency);
          continue;
        }

        const finalContent = params.jsonMode ? rawContent : cleanPedagogicalText(rawContent);
        logUsage(serviceType, slot.index, "ok", latency);
        return { ok: true, text: finalContent };
      } catch {
        logUsage(serviceType, slot.index, "error", Date.now() - start);
      }
    }
  }

  if (sawRateLimit) {
    return {
      ok: false,
      rateLimited: true,
      unavailableReason:
        "Le professeur est très sollicité en ce moment (limite gratuite atteinte). Attendez quelques instants puis réessayez.",
    };
  }

  return {
    ok: false,
    unavailableReason:
      "Le service pédagogique est momentanément indisponible. Vous pouvez continuer à consulter vos leçons officielles et votre cahier.",
  };
}

export async function callZaiPedagogyStream(params: {
  messages: ZaiMessage[];
  hasImage?: boolean;
  maxTokens?: number;
  onChunk: (delta: string) => void;
}): Promise<PedagogyResult> {
  const slots = getZaiSlots();
  const serviceType = params.hasImage ? "vision" : "pedagogy";

  if (slots.length === 0) {
    logUsage(serviceType, 0, "unavailable", 0);
    return {
      ok: false,
      unavailableReason:
        "Le service d'intelligence pédagogique n'est pas encore configuré sur le serveur. Veuillez contacter l'administrateur pour activer l'accès gratuit.",
    };
  }

  const now = Date.now();
  const readySlots = slots.filter((s) => s.cooldownUntil <= now);
  const candidateSlots = readySlots.length > 0 ? readySlots : slots;
  const models = params.hasImage ? ZAI_FREE_VISION_MODELS : ZAI_FREE_TEXT_MODELS;

  let sawRateLimit = false;

  for (const slot of candidateSlots) {
    for (const model of models) {
      const start = Date.now();
      try {
        const bodyPayload: Record<string, unknown> = {
          model,
          messages: params.messages,
          temperature: 0.65,
          stream: true,
          thinking: { type: "disabled" },
        };
        if (params.maxTokens) {
          bodyPayload.max_tokens = params.maxTokens;
        }
        const resp = await fetch(ZAI_ENDPOINT, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${slot.key}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(bodyPayload),
        });

        const latency = Date.now() - start;

        if (resp.status === 429 || resp.status === 402) {
          sawRateLimit = true;
          zaiCooldowns.set(slot.index, Date.now() + 90 * 1000);
          logUsage(serviceType, slot.index, "rate_limited", latency);
          break;
        }

        if (!resp.ok || !resp.body) {
          logUsage(serviceType, slot.index, "error", latency);
          continue;
        }

        const reader = resp.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let fullRaw = "";

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith("data:")) continue;
            const payloadStr = trimmed.slice(5).trim();
            if (payloadStr === "[DONE]") continue;
            try {
              const parsed = JSON.parse(payloadStr) as {
                choices?: Array<{ delta?: { content?: string } }>;
              };
              const delta = parsed.choices?.[0]?.delta?.content;
              if (delta) {
                fullRaw += delta;
                params.onChunk(delta.replace(/\*\*/g, ""));
              }
            } catch {
              // ignore partial JSON chunk
            }
          }
        }

        if (!fullRaw.trim()) {
          logUsage(serviceType, slot.index, "error", Date.now() - start);
          continue;
        }

        logUsage(serviceType, slot.index, "ok", Date.now() - start);
        return { ok: true, text: cleanPedagogicalText(fullRaw) };
      } catch {
        logUsage(serviceType, slot.index, "error", Date.now() - start);
      }
    }
  }

  if (sawRateLimit) {
    return {
      ok: false,
      rateLimited: true,
      unavailableReason:
        "Le professeur est très sollicité en ce moment (limite gratuite atteinte). Attendez quelques instants puis réessayez.",
    };
  }

  return {
    ok: false,
    unavailableReason:
      "Le service pédagogique est momentanément indisponible. Vous pouvez continuer à consulter vos leçons officielles et votre cahier.",
  };
}

export interface VoiceTtsResult {
  ok: boolean;
  audioBase64?: string;
  mimeType?: string;
  voiceUnavailable?: boolean;
  fallbackMessage?: string;
}

export async function callGeminiTts(params: {
  text: string;
  style?: string;
  voiceName?: "Puck" | "Charon" | "Kore" | "Fenrir" | "Zephyr";
}): Promise<VoiceTtsResult> {
  const slots = getGeminiSlots();
  if (slots.length === 0) {
    logUsage("voice_tts", 0, "unavailable", 0);
    return {
      ok: false,
      voiceUnavailable: true,
      fallbackMessage:
        "Attendez quelques minutes, je vous reviens pour la voix — continuons par écrit en attendant.",
    };
  }

  const now = Date.now();
  const readySlots = slots.filter((s) => s.cooldownUntil <= now);
  const candidateSlots = readySlots.length > 0 ? readySlots : slots;

  for (const slot of candidateSlots) {
    const start = Date.now();
    try {
      const ai = new GoogleGenAI({
        apiKey: slot.key,
        httpOptions: {
          headers: {
            "User-Agent": "aistudio-build",
          },
        },
      });

      const response = await ai.models.generateContent({
        model: "gemini-3.8-flash-lite-tts",
        contents: [
          {
            role: "user",
            parts: [
              {
                text: cleanTextForSpeech(params.text) || params.text,
                speechMetadata: {
                  style:
                    params.style ??
                    "Professeur patient, articulation claire, rythme posé et naturel en français",
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: params.voiceName ?? "Kore" },
            },
          },
        },
      });

      const latency = Date.now() - start;
      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (base64Audio) {
        logUsage("voice_tts", slot.index, "ok", latency);
        return {
          ok: true,
          audioBase64: base64Audio,
          mimeType: "audio/wav",
        };
      }
      logUsage("voice_tts", slot.index, "error", latency);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      const isRateLimit =
        msg.includes("429") ||
        msg.includes("RESOURCE_EXHAUSTED") ||
        msg.toLowerCase().includes("quota") ||
        msg.toLowerCase().includes("rate");
      if (isRateLimit) {
        geminiCooldowns.set(slot.index, Date.now() + 90 * 1000);
        logUsage("voice_tts", slot.index, "rate_limited", Date.now() - start);
      } else {
        logUsage("voice_tts", slot.index, "error", Date.now() - start);
      }
    }
  }

  return {
    ok: false,
    voiceUnavailable: true,
    fallbackMessage:
      "Attendez quelques minutes, je vous reviens pour la synthèse vocale — continuons par écrit en attendant.",
  };
}

export interface VoiceSttResult {
  ok: boolean;
  transcript?: string;
  voiceUnavailable?: boolean;
  fallbackMessage?: string;
}

export async function callGeminiStt(params: {
  audioBase64: string;
  mimeType: string;
  languageHint?: "fr" | "wolof";
}): Promise<VoiceSttResult> {
  const slots = getGeminiSlots();
  if (slots.length === 0) {
    logUsage("voice_stt", 0, "unavailable", 0);
    return {
      ok: false,
      voiceUnavailable: true,
      fallbackMessage:
        "Attendez quelques minutes, je vous reviens pour la reconnaissance vocale — vous pouvez saisir votre texte par écrit en attendant.",
    };
  }

  const now = Date.now();
  const readySlots = slots.filter((s) => s.cooldownUntil <= now);
  const candidateSlots = readySlots.length > 0 ? readySlots : slots;
  const strippedMime = (params.mimeType || "audio/webm").split(";")[0].trim();
  const cleanMimeType = strippedMime.startsWith("audio/") ? strippedMime : "audio/webm";

  const promptText =
    params.languageHint === "wolof"
      ? "Transcris fidèlement cet enregistrement audio (possiblement en wolof ou français) sans inventer de mots manquants."
      : "Transcris uniquement les mots prononcés en français dans cet enregistrement audio, sans ajouter de commentaire.";

  const sttModels = ["gemini-3.5-transcribe", "gemini-4-hydrogen"];

  for (const slot of candidateSlots) {
    for (const model of sttModels) {
      const start = Date.now();
      try {
        const ai = new GoogleGenAI({
          apiKey: slot.key,
          httpOptions: {
            headers: {
              "User-Agent": "aistudio-build",
            },
          },
        });

        const response = await ai.models.generateContent({
          model,
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: cleanMimeType,
                  data: params.audioBase64,
                },
              },
              { text: promptText },
            ],
          },
        });

        const latency = Date.now() - start;
        const text = response.text?.trim();
        if (text !== undefined && text.length > 0) {
          logUsage("voice_stt", slot.index, "ok", latency);
          return { ok: true, transcript: text };
        }
        logUsage("voice_stt", slot.index, "error", latency);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        const isRateLimit =
          msg.includes("429") ||
          msg.includes("RESOURCE_EXHAUSTED") ||
          msg.toLowerCase().includes("quota") ||
          msg.toLowerCase().includes("rate");
        if (isRateLimit) {
          geminiCooldowns.set(slot.index, Date.now() + 90 * 1000);
          logUsage("voice_stt", slot.index, "rate_limited", Date.now() - start);
          break; // rotate to next key slot
        } else {
          logUsage("voice_stt", slot.index, "error", Date.now() - start);
        }
      }
    }
  }

  return {
    ok: false,
    voiceUnavailable: true,
    fallbackMessage:
      "Attendez quelques minutes, je vous reviens pour la reconnaissance vocale — continuons par écrit en attendant.",
  };
}

export function getPublicServiceStatus() {
  const zaiSlots = getZaiSlots();
  const geminiSlots = getGeminiSlots();
  const now = Date.now();

  const zaiReadyCount = zaiSlots.filter((s) => s.cooldownUntil <= now).length;
  const geminiReadyCount = geminiSlots.filter((s) => s.cooldownUntil <= now).length;

  const todayRows = db
    .prepare(
      `SELECT service_type,
              SUM(CASE WHEN status = 'ok' THEN 1 ELSE 0 END) as ok_count,
              SUM(CASE WHEN status = 'rate_limited' THEN 1 ELSE 0 END) as limit_count
       FROM api_usage_logs
       WHERE date(created_at) = date('now')
       GROUP BY service_type`
    )
    .all() as Array<{ service_type: string; ok_count: number; limit_count: number }>;

  const stats: Record<string, { ok: number; limited: number }> = {
    pedagogy: { ok: 0, limited: 0 },
    vision: { ok: 0, limited: 0 },
    voice_tts: { ok: 0, limited: 0 },
    voice_stt: { ok: 0, limited: 0 },
  };
  for (const r of todayRows) {
    stats[r.service_type] = { ok: r.ok_count ?? 0, limited: r.limit_count ?? 0 };
  }

  return {
    pedagogy: {
      configured: zaiSlots.length > 0,
      available: zaiReadyCount > 0,
      channelsTotal: zaiSlots.length,
      channelsReady: zaiReadyCount,
      tier: "Gratuit (0 F CFA)",
      callsToday: stats.pedagogy.ok + stats.vision.ok,
      rateLimitsToday: stats.pedagogy.limited + stats.vision.limited,
    },
    voice: {
      configured: geminiSlots.length > 0,
      available: geminiReadyCount > 0,
      channelsTotal: geminiSlots.length,
      channelsReady: geminiReadyCount,
      tier: "Gratuit (0 F CFA)",
      callsToday: stats.voice_tts.ok + stats.voice_stt.ok,
      rateLimitsToday: stats.voice_tts.limited + stats.voice_stt.limited,
    },
    wolofVoiceReliable: false, // Honest disclosure per cahier des charges §9.H & §12
    wolofTextSupported: zaiSlots.length > 0,
    media: getMediaProvidersStatus(),
  };
}

// ==========================================
// MOTEUR MULTIMÉDIA UNIFIÉ : IMAGE / VIDÉO / VOIX
// ==========================================

const gererImageDeclaration: FunctionDeclaration = {
  name: "gerer_image",
  description:
    "Génère une nouvelle image, modifie une image envoyée ou mémorisée, ou reproduit une image en créant une variante stylisée.",
  parameters: {
    type: Type.OBJECT,
    description: "Paramètres de gestion d'image.",
    properties: {
      action: {
        type: Type.STRING,
        description:
          'Action à effectuer : "generer" (nouvelle image), "modifier" (transformer ou éditer l\'image envoyée/précédente) ou "reproduire" (recréer ou faire une variante d\'une image existante).',
      },
      prompt_image: {
        type: Type.STRING,
        description:
          "Description visuelle très détaillée en anglais de l'image voulue (sujet, action, modifications demandées, style, couleurs, éclairage, cadrage).",
      },
      utiliser_derniere_image: {
        type: Type.BOOLEAN,
        description:
          "Mettre à true si la demande consiste à modifier, reprendre ou reproduire l'image envoyée ou la dernière image générée.",
      },
    },
    required: ["action", "prompt_image"],
  },
};

const gererVideoDeclaration: FunctionDeclaration = {
  name: "gerer_video",
  description:
    "Crée une vidéo courte ou longue avec voix off synchronisée optionnelle en français ou en wolof dès que l'utilisateur demande de créer, générer, faire ou réaliser une vidéo.",
  parameters: {
    type: Type.OBJECT,
    description: "Paramètres de création de vidéo et voix off synchronisée.",
    properties: {
      prompt_video: {
        type: Type.STRING,
        description:
          "Description visuelle cinématographique détaillée de la scène en anglais (sujet, action, décor, style, éclairage, mouvement de caméra).",
      },
      duree: {
        type: Type.STRING,
        description:
          'Durée souhaitée : "courte" (clip standard) ou "longue" (séquence étendue multi-scènes enchaînées si l\'utilisateur demande une longue vidéo, une histoire longue, plusieurs scènes ou plus de 10 secondes).',
      },
      texte_voix_off: {
        type: Type.STRING,
        description:
          "Texte de narration ou dialogue à prononcer à haute voix, rédigé en français clair ou en wolof pur du Sénégal. Écrire TOUS les chiffres en toutes lettres.",
      },
      langue_voix: {
        type: Type.STRING,
        description: 'Langue de la voix off : "fr" pour le français ou "wo" pour le wolof.',
      },
      style_voix: {
        type: Type.STRING,
        description:
          'Style ou timbre vocal demandé : "homme", "femme", "grave", "douce" ou "narrateur".',
      },
    },
    required: ["prompt_video"],
  },
};

const gererVoixDeclaration: FunctionDeclaration = {
  name: "gerer_voix",
  description:
    "Génère un message vocal audio (lecteur audio dans le chat) pour lire un texte à haute voix, parler en français ou en wolof, ou changer de timbre de voix (homme, femme, grave, douce, narrateur).",
  parameters: {
    type: Type.OBJECT,
    description: "Paramètres de synthèse vocale et choix du timbre de voix.",
    properties: {
      texte: {
        type: Type.STRING,
        description:
          "Texte complet à prononcer à haute voix en français ou en wolof authentique du Sénégal (écrire TOUS les nombres en toutes lettres).",
      },
      langue: {
        type: Type.STRING,
        description: 'Langue parlée : "fr" pour le français ou "wo" pour le wolof.',
      },
      style_voix: {
        type: Type.STRING,
        description:
          'Timbre de voix demandé : "homme", "femme", "narrateur", "grave" ou "douce".',
      },
    },
    required: ["texte"],
  },
};

export function shouldCheckImageTool(message: string): boolean {
  return /\b(image|images|dessin|dessine|dessiner|cr[eé]e|cr[eé]er|g[eé]n[eè]re|g[eé]n[eè]rer|illustre|illustrer|illustration|visuel|photo|tableau|peinture|portrait|paysage|affiche|logo|sch[eé]ma|diagramme|croquis|bande dessin[eé]e|caricature|reprends|reprendre|refais|refaire|modifie|modifier|transforme|transformer|reproduis|reproduire|variante|colorie|colorier|am[eé]liore|nataal|draw|generate|create|picture|sketch|paint)\b/i.test(
    message
  );
}

export function shouldCheckVideoTool(message: string): boolean {
  const hasVideoWord = /\b(vid[eé]o|vid[eé]os|film|animation|capsule|clip|court[- ]m[eé]trage)\b/i.test(
    message
  );
  if (!hasVideoWord) return false;
  return /\b(cr[eé]e|cr[eé]er|g[eé]n[eè]re|g[eé]n[eé]rer|fais|faire|r[eé]alise|r[eé]aliser|produis|produire|monte|monter|une?\s+vid[eé]o|vid[eé]o\s+d['’]|vid[eé]o\s+sur|vid[eé]o\s+pour|vid[eé]o\s+longue|vid[eé]o\s+courte|en\s+wolof|avec\s+voix)\b/i.test(
    message
  );
}

export function shouldCheckVoiceTool(message: string): boolean {
  return /\b(audio|voix\s+d['’]?homme|voix\s+de\s+femme|voix\s+grave|voix\s+douce|voix\s+narrateur|change\s+de\s+voix|changer\s+de\s+voix|lis[- ]moi|lire\s+[àa]\s+haute\s+voix|parle[- ]moi\s+en\s+audio|envoie[- ]moi\s+un\s+vocal|message\s+vocal|note\s+vocale|dis[- ]le\s+en\s+wolof\s+[àa]\s+l['’]oral|prononce)\b/i.test(
    message
  );
}

export function shouldCheckMultimediaTool(message: string, hasImageContext = false): boolean {
  if (shouldCheckVideoTool(message) || shouldCheckVoiceTool(message) || shouldCheckImageTool(message)) {
    return true;
  }
  if (hasImageContext && /\b(change|mets|ajoute|enl[eè]ve|retire|colore|style|version|pareil|m[eê]me)\b/i.test(message)) {
    return true;
  }
  return false;
}

export type MultimediaToolResult =
  | { called: false }
  | {
      called: true;
      toolName: "gerer_image";
      action: "generer" | "modifier" | "reproduire";
      promptImage: string;
      utiliserDerniereImage: boolean;
      assistantIntro?: string;
    }
  | {
      called: true;
      toolName: "gerer_video";
      promptVideo: string;
      duree: "courte" | "longue";
      texteVoixOff?: string;
      langueVoix?: "fr" | "wo";
      styleVoix?: string;
      topicOriginal: string;
      assistantIntro?: string;
    }
  | {
      called: true;
      toolName: "gerer_voix";
      texte: string;
      langue: "fr" | "wo";
      styleVoix: "homme" | "femme" | "narrateur" | "grave" | "douce";
      assistantIntro?: string;
    };

export async function callGeminiMultimediaToolCheck(params: {
  message: string;
  history?: Array<{ role: string; content: string }>;
  imageDataUrl?: string;
  hasDerniereImage?: boolean;
  classe: string;
  serie?: string;
  language?: "fr" | "wolof";
}): Promise<MultimediaToolResult> {
  const slots = getGeminiSlots();
  const wantsWolof =
    params.language === "wolof" || /\b(wolof|olof|naka|salaam|baax|jàng)\b/i.test(params.message);
  const wantsLongVideo =
    /\b(longue|long|s[eé]quence|plusieurs\s+sc[eè]nes|multi[- ]sc[eè]nes|15\s*s|20\s*s|30\s*s|minute)\b/i.test(
      params.message
    );

  if (slots.length === 0) {
    if (shouldCheckVideoTool(params.message)) {
      return {
        called: true,
        toolName: "gerer_video",
        promptVideo: params.message.trim(),
        duree: wantsLongVideo ? "longue" : "courte",
        texteVoixOff: wantsWolof ? "Salaam aleekum, xoolal video bii ci Jäng AI." : undefined,
        langueVoix: wantsWolof ? "wo" : "fr",
        topicOriginal: params.message.trim(),
      };
    }
    return { called: false };
  }

  const now = Date.now();
  const readySlots = slots.filter((s) => s.cooldownUntil <= now);
  const candidateSlots = readySlots.length > 0 ? readySlots : slots;

  const levelInfo =
    params.serie && params.serie !== "Toutes"
      ? `${params.classe} (Série ${params.serie})`
      : params.classe;

  const systemInstruction = [
    `Tu es Jäng AI, créé uniquement par Assane Moussa Goudiaby au Sénégal, assistant intelligent pour un élève de ${levelInfo}.`,
    `CHOIX DE L'OUTIL MULTIMÉDIA :`,
    `1. « gerer_image » : dès que l'utilisateur demande de créer/dessiner/générer une image (action="generer"), de modifier/retoucher/transformer l'image jointe ou la dernière image mémorisée (action="modifier", utiliser_derniere_image=true), ou de reproduire/faire une variante (action="reproduire", utiliser_derniere_image=true). Traduis toujours le besoin visuel (et le contenu de l'image jointe si présente) en anglais détaillé dans « prompt_image ».`,
    `   IMPORTANT : si l'utilisateur envoie une image uniquement pour corriger un devoir, lire un texte ou résoudre un exercice sans demander de générer/modifier/reproduire une image, n'appelle PAS « gerer_image ».`,
    `2. « gerer_video » : dès que l'utilisateur demande de créer/générer/réaliser une vidéo. Mets duree="longue" si l'utilisateur demande une vidéo longue, étendue ou multi-scènes, sinon duree="courte". Remplis texte_voix_off (en français ou en wolof pur du Sénégal, avec TOUS les nombres écrits en toutes lettres), langue_voix ("fr" ou "wo") et style_voix si une narration/dialogue ou un timbre vocal est demandé.`,
    `3. « gerer_voix » : dès que l'utilisateur demande explicitement de générer un audio/vocal, de lire un texte à voix haute dans un lecteur audio, ou de parler avec un style de voix précis (homme, femme, grave, douce, narrateur) en français ou en wolof. Écris tous les chiffres en toutes lettres dans « texte ».`,
    `Contexte image mémorisée disponible côté client : ${params.hasDerniereImage ? "OUI" : "NON"}.`,
    `Ne mentionne jamais de nom de fournisseur externe.`,
  ].join("\n");

  const recentContext = (params.history || [])
    .slice(-4)
    .map((h) => `${h.role === "user" ? "Élève" : "Professeur"}: ${h.content}`)
    .join("\n");

  const userPrompt = recentContext
    ? `Contexte récent :\n${recentContext}\n\nDemande actuelle :\n${params.message}`
    : params.message;

  const parsedImg = parseSafeImageDataUrl(params.imageDataUrl);
  const contentsPayload = parsedImg
    ? {
        parts: [
          {
            inlineData: {
              mimeType: parsedImg.mimeType,
              data: parsedImg.base64,
            },
          },
          { text: userPrompt },
        ],
      }
    : userPrompt;

  for (const slot of candidateSlots) {
    try {
      const ai = new GoogleGenAI({
        apiKey: slot.key,
        httpOptions: { headers: { "User-Agent": "aistudio-build" } },
      });

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: contentsPayload,
        config: {
          systemInstruction,
          tools: [
            {
              functionDeclarations: [
                gererImageDeclaration,
                gererVideoDeclaration,
                gererVoixDeclaration,
              ],
            },
          ],
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const fnCall = response.functionCalls?.[0];
      const args = (fnCall?.args && typeof fnCall.args === "object"
        ? fnCall.args
        : {}) as Record<string, unknown>;

      if (fnCall?.name === "gerer_image") {
        const promptImage = String(args.prompt_image ?? "").trim();
        if (promptImage) {
          const rawAction = String(args.action ?? "generer").toLowerCase();
          const action: "generer" | "modifier" | "reproduire" =
            rawAction === "modifier" || rawAction === "reproduire"
              ? rawAction
              : "generer";
          const utiliserDerniereImage =
            Boolean(args.utiliser_derniere_image) || action !== "generer";
          return {
            called: true,
            toolName: "gerer_image",
            action,
            promptImage,
            utiliserDerniereImage,
            assistantIntro: response.text?.trim() || "",
          };
        }
      }

      if (fnCall?.name === "gerer_video") {
        const promptVideo = String(args.prompt_video ?? "").trim();
        if (promptVideo) {
          const rawDuree = String(args.duree ?? "").toLowerCase();
          const duree: "courte" | "longue" =
            rawDuree === "longue" || wantsLongVideo ? "longue" : "courte";
          const texteVoixOff = String(args.texte_voix_off ?? "").trim() || undefined;
          const rawLang = String(args.langue_voix ?? "").trim().toLowerCase();
          const langueVoix: "fr" | "wo" | undefined =
            rawLang === "wo" || (wantsWolof && texteVoixOff)
              ? "wo"
              : texteVoixOff || rawLang === "fr"
              ? "fr"
              : undefined;
          const styleVoix = String(args.style_voix ?? "").trim().toLowerCase() || undefined;
          return {
            called: true,
            toolName: "gerer_video",
            promptVideo,
            duree,
            texteVoixOff,
            langueVoix,
            styleVoix,
            topicOriginal: params.message.trim(),
            assistantIntro: response.text?.trim() || "",
          };
        }
      }

      if (fnCall?.name === "gerer_voix") {
        const texte = String(args.texte ?? "").trim();
        if (texte) {
          const rawLang = String(args.langue ?? "").trim().toLowerCase();
          const langue: "fr" | "wo" = rawLang === "wo" || wantsWolof ? "wo" : "fr";
          const rawStyle = String(args.style_voix ?? "narrateur").trim().toLowerCase();
          const styleVoix: "homme" | "femme" | "narrateur" | "grave" | "douce" =
            rawStyle === "homme" ||
            rawStyle === "femme" ||
            rawStyle === "grave" ||
            rawStyle === "douce"
              ? rawStyle
              : "narrateur";
          return {
            called: true,
            toolName: "gerer_voix",
            texte,
            langue,
            styleVoix,
            assistantIntro: response.text?.trim() || "",
          };
        }
      }

      return { called: false };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (
        msg.includes("429") ||
        msg.includes("RESOURCE_EXHAUSTED") ||
        msg.toLowerCase().includes("quota") ||
        msg.toLowerCase().includes("rate")
      ) {
        geminiCooldowns.set(slot.index, Date.now() + 90 * 1000);
        continue;
      }
      break;
    }
  }

  return { called: false };
}

// ==========================================
// LIVE WEB SEARCH (GOOGLE SEARCH GROUNDING)
// ==========================================

export interface WebSourceLink {
  title: string;
  uri: string;
}

export interface WebSearchResult {
  ok: boolean;
  text?: string;
  sources: WebSourceLink[];
}

const WEB_SEARCH_PATTERNS =
  /\b(recherche\s+web|cherche\s+sur\s+(le\s+)?web|sur\s+internet|sur\s+google|en\s+ligne|en\s+temps\s+r[eé]el|site\s+web|aujourd['’]?hui|ce\s+soir|en\s+direct|cette\s+semaine|actuellement|actualit[eé]s?|derni[eè]res?\s+nouvelles?|m[eé]t[eé]o|classement|r[eé]sultats?\s+des?\s+match|matchs?|la\s+liga|ligue\s+1|champions\s+league|premier\s+league|can\s+20\d\d|coupe\s+du\s+monde|besoccer|flashscore|seneweb|dakaractu|lequipe|date\s+du\s+bac|date\s+du\s+bfem|taux\s+de\s+change|prix\s+du)\b|\b[a-z0-9-]+\.(com|sn|fr|org|net|edu|gov)\b|https?:\/\//i;

export function shouldUseWebSearch(
  message: string,
  history?: Array<{ role: string; content: string }>
): boolean {
  if (WEB_SEARCH_PATTERNS.test(message)) {
    return true;
  }

  // Si l'utilisateur vient de demander une recherche web ou un site précis dans les 2 derniers messages utilisateur
  const recentUsers = (history || [])
    .filter((h) => h.role === "user")
    .slice(-2)
    .map((h) => h.content)
    .join(" ");

  if (
    /\b(recherche\s+web|sur\s+internet|sur\s+google|besoccer|flashscore|[a-z0-9-]+\.(com|sn|fr|org))\b/i.test(
      recentUsers
    ) &&
    /\b(match|score|classement|heure|programme|calendrier|aujourd|demain|hier|équipe|espagne|s[eé]n[eé]gal|france|info|donne|trouve|cherche)\b/i.test(
      message
    )
  ) {
    return true;
  }

  return false;
}

function extractGroundingSources(resp: unknown): WebSourceLink[] {
  const candidates = (
    resp as {
      candidates?: Array<{
        groundingMetadata?: {
          groundingChunks?: Array<{
            web?: { uri?: string; title?: string };
          }>;
        };
      }>;
    }
  )?.candidates;
  const chunks = candidates?.[0]?.groundingMetadata?.groundingChunks;
  if (!Array.isArray(chunks)) return [];

  const seen = new Set<string>();
  const out: WebSourceLink[] = [];
  for (const c of chunks) {
    const uri = c.web?.uri?.trim();
    if (!uri || !isSafePublicHttpsUrl(uri) || seen.has(uri)) continue;
    seen.add(uri);
    out.push({
      title: (c.web?.title || new URL(uri).hostname).trim().slice(0, 100),
      uri,
    });
    if (out.length >= 6) break;
  }
  return out;
}

export async function callGeminiWebSearchStream(params: {
  message: string;
  history?: Array<{ role: string; content: string }>;
  classe: string;
  serie?: string;
  language?: "fr" | "wolof";
  onChunk: (delta: string) => void;
}): Promise<WebSearchResult> {
  const slots = getGeminiSlots();
  if (slots.length === 0) {
    return { ok: false, sources: [] };
  }

  const now = Date.now();
  const readySlots = slots.filter((s) => s.cooldownUntil <= now);
  const candidateSlots = readySlots.length > 0 ? readySlots : slots;

  const todayLabel = new Date().toLocaleDateString("fr-FR", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  const baseSystem = buildPedagogicalSystemPrompt({
    classe: params.classe,
    serie: params.serie,
    language: params.language,
    extraInstruction: `RECHERCHE WEB EN DIRECT ACTIVÉE (Date du jour : ${todayLabel}) : Utilise l'outil Google Search pour vérifier les informations actuelles, événements du jour, calendriers, sites mentionnés (ex. besoccer.com) et faits récents. Donne une réponse directe, précise et utile avec les données trouvées. Ne dis jamais que tu ne peux pas accéder aux informations en temps réel si Google Search est actif ; si aucun événement précis n'est programmé aujourd'hui sur un site précis, indique clairement ce que la recherche web montre pour aujourd'hui (${todayLabel}).`,
  });

  const contextLines = (params.history || [])
    .slice(-6)
    .map((h) => `${h.role === "user" ? "Élève" : "Professeur"}: ${h.content}`)
    .join("\n");

  const promptWithContext = contextLines
    ? `Historique récent de la conversation :\n${contextLines}\n\nQuestion actuelle de l'élève :\n${params.message}`
    : params.message;

  const hasExplicitHttpUrl = /https?:\/\/\S+/i.test(params.message);
  const tools: Array<Record<string, unknown>> = [{ googleSearch: {} }];
  if (hasExplicitHttpUrl) {
    tools.push({ urlContext: {} });
  }

  for (const slot of candidateSlots) {
    const start = Date.now();
    try {
      const ai = new GoogleGenAI({
        apiKey: slot.key,
        httpOptions: { headers: { "User-Agent": "aistudio-build" } },
      });

      const streamResp = await ai.models.generateContentStream({
        model: "gemini-4-hydrogen",
        contents: promptWithContext,
        config: {
          systemInstruction: baseSystem,
          tools,
        },
      });

      let fullRaw = "";
      let sources: WebSourceLink[] = [];

      for await (const chunk of streamResp) {
        const delta = chunk.text;
        if (delta) {
          fullRaw += delta;
          params.onChunk(delta.replace(/\*\*/g, ""));
        }
        const chunkSources = extractGroundingSources(chunk);
        if (chunkSources.length > 0) {
          sources = chunkSources;
        }
      }

      if (fullRaw.trim()) {
        logUsage("pedagogy", slot.index, "ok", Date.now() - start);
        return {
          ok: true,
          text: cleanPedagogicalText(fullRaw),
          sources,
        };
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (
        msg.includes("429") ||
        msg.includes("RESOURCE_EXHAUSTED") ||
        msg.toLowerCase().includes("quota") ||
        msg.toLowerCase().includes("rate")
      ) {
        geminiCooldowns.set(slot.index, Date.now() + 90 * 1000);
        logUsage("pedagogy", slot.index, "rate_limited", Date.now() - start);
        continue;
      }
      logUsage("pedagogy", slot.index, "error", Date.now() - start);
    }
  }

  return { ok: false, sources: [] };
}

export async function callGeminiWebSearch(params: {
  message: string;
  history?: Array<{ role: string; content: string }>;
  classe: string;
  serie?: string;
  language?: "fr" | "wolof";
}): Promise<WebSearchResult> {
  let collected = "";
  return callGeminiWebSearchStream({
    ...params,
    onChunk: (d) => {
      collected += d;
    },
  });
}
