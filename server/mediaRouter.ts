import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { callTutor } from "./aiRouter.ts";

const JSON2VIDEO_ENDPOINT = "https://api.json2video.com/v2/movies";
export const IMAGE_ASSET_PATH = /^\/api\/media\/assets\/[a-f0-9-]{36}\.(?:png|jpeg|webp)$/;

function cleanEnvSecret(raw: string | undefined): string {
  if (!raw) return "";
  let val = raw.trim();
  if (
    (val.startsWith('"') && val.endsWith('"')) ||
    (val.startsWith("'") && val.endsWith("'"))
  ) {
    val = val.slice(1, -1).trim();
  }
  return val;
}

function getCleanJson2VideoKey(): string {
  return cleanEnvSecret(process.env.JSON2VIDEO_API_KEY);
}

export function getMediaProvidersStatus() {
  const j2vKey = getCleanJson2VideoKey();
  const json2videoConfigured = Boolean(j2vKey && !j2vKey.startsWith("MY_"));

  return {
    json2videoConfigured,
    imageReady: true,
  };
}

export function buildPollinationsImageUrl(promptEn: string): string {
  return (
    "https://image.pollinations.ai/prompt/" +
    encodeURIComponent(promptEn) +
    "?width=1024&height=1024&nologo=true&seed=" +
    Math.floor(Math.random() * 100000)
  );
}

export function parseSafeImageDataUrl(
  dataUrl: string | undefined
): { mimeType: string; base64: string } | null {
  if (!dataUrl || typeof dataUrl !== "string") return null;
  const match = dataUrl.match(
    /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=\s]+)$/i
  );
  if (!match) return null;
  const base64 = match[2].replace(/\s+/g, "");
  if (base64.length > 14_000_000) return null;
  return {
    mimeType: match[1].toLowerCase() === "image/jpg" ? "image/jpeg" : match[1].toLowerCase(),
    base64,
  };
}

export function parseSafeVideoDataUrl(
  dataUrl: string | undefined
): { mimeType: string; base64: string } | null {
  if (!dataUrl || typeof dataUrl !== "string") return null;
  const match = dataUrl.match(
    /^data:(video\/(?:mp4|webm|quicktime|ogg));base64,([A-Za-z0-9+/=\s]+)$/i
  );
  if (!match) return null;
  const base64 = match[2].replace(/\s+/g, "");
  if (base64.length > 22_000_000) return null;
  return {
    mimeType: match[1].toLowerCase(),
    base64,
  };
}

export function isSafePublicHttpsUrl(rawUrl: string | undefined): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "0.0.0.0" ||
      host === "::1" ||
      host.startsWith("10.") ||
      host.startsWith("192.168.") ||
      host.startsWith("169.254.") ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function isAllowedMediaUrl(rawUrl: string | undefined): boolean {
  if (!rawUrl || typeof rawUrl !== "string") return false;
  const trimmed = rawUrl.trim();
  if (
    trimmed.startsWith("data:image/") ||
    trimmed.startsWith("data:video/") ||
    trimmed.startsWith("data:audio/")
  ) {
    return trimmed.length <= 22_500_000;
  }
  return isSafePublicHttpsUrl(trimmed);
}

export async function generateImage(prompt: string, image?: { mimeType: string; base64: string } | null) {
  const ai = new GoogleGenAI({
    apiKey: process.env.NETLIFY_AI_GATEWAY_KEY,
    httpOptions: { baseUrl: process.env.NETLIFY_AI_GATEWAY_URL?.replace(/\/$/, "") },
  });
  const parts = [
    { text: prompt },
    ...(image ? [{ inlineData: { mimeType: image.mimeType, data: image.base64 } }] : []),
  ];
  const response = await ai.models.generateContent({
    model: "gemini-3.1-flash-image",
    contents: { parts },
    config: { responseModalities: ["IMAGE"], abortSignal: AbortSignal.timeout(50_000) },
  });
  return response.candidates?.[0]?.content?.parts?.find((part) =>
    part.inlineData?.data && /^image\/(png|jpeg|webp)$/.test(part.inlineData.mimeType ?? "")
  )?.inlineData;
}

export function parseSafeVideoClips(clips: unknown): string[] | null {
  if (!Array.isArray(clips) || clips.length === 0 || clips.length > 6) return null;
  const out: string[] = [];
  for (const c of clips) {
    const clean = String(c ?? "").trim();
    if (!parseSafeVideoDataUrl(clean) && !isSafePublicHttpsUrl(clean)) {
      return null;
    }
    out.push(clean);
  }
  return out;
}

export async function translateVisualPromptToEnglish(params: {
  promptFr: string;
  sourceImageDataUrl?: string;
}): Promise<string> {
  const parsedImg = parseSafeImageDataUrl(params.sourceImageDataUrl);
  const geminiKey = cleanEnvSecret(process.env.GEMINI_API_KEY);

  if (geminiKey && !geminiKey.startsWith("MY_")) {
    try {
      const ai = new GoogleGenAI({
        apiKey: geminiKey,
        httpOptions: { headers: { "User-Agent": "aistudio-build" } },
      });

      const parts: Array<
        { text: string } | { inlineData: { mimeType: string; data: string } }
      > = [];

      if (parsedImg) {
        parts.push({
          inlineData: {
            mimeType: parsedImg.mimeType,
            data: parsedImg.base64,
          },
        });
        parts.push({
          text: `The user uploaded this reference image and wants to recreate or transform it with this instruction: "${params.promptFr}". Write a single detailed visual prompt in English (under 90 words) describing the resulting image clearly (keeping the key subject, details, and composition of the reference image while applying the requested changes, lighting, and style). Output ONLY the English prompt.`,
        });
      } else {
        parts.push({
          text: `Translate and enrich this image request into a clear, vivid, detailed visual prompt in English (under 80 words): "${params.promptFr}". Output ONLY the English prompt.`,
        });
      }

      const resp = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: { parts },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });
      const text = resp.text?.trim();
      if (text) return text.replace(/^["']|["']$/g, "");
    } catch {
      // Fallback below
    }
  }

  return params.promptFr;
}

export interface VideoScenePlan {
  heading: string;
  subtitle: string;
  narration: string;
  bgColor: string;
}

const SCENE_PALETTE = ["#0f172a", "#0c4a6e", "#1e293b", "#064e3b", "#1e1b4b"];

function inferSceneCountFromTopic(topic: string): number {
  const secMatch = topic.match(/(\d+)\s*(?:s|sec|secondes?)\b/i);
  if (secMatch) {
    const secs = Number(secMatch[1]);
    if (Number.isFinite(secs) && secs > 0) {
      return Math.max(2, Math.min(12, Math.round(secs / 5)));
    }
  }
  const minMatch = topic.match(/(\d+)\s*(?:min|minutes?)\b/i);
  if (minMatch) {
    const mins = Number(minMatch[1]);
    if (Number.isFinite(mins) && mins > 0) {
      return Math.max(3, Math.min(12, mins * 6));
    }
  }
  return 3;
}

export async function buildEducationalVideoStoryboard(params: {
  topic: string;
  classe: string;
  sceneCount?: number;
}): Promise<VideoScenePlan[]> {
  const count = params.sceneCount
    ? Math.max(2, Math.min(12, params.sceneCount))
    : inferSceneCountFromTopic(params.topic);

  const aiResp = await callTutor({
    messages: [
      {
        role: "system",
        content: `Tu crées des scénarios de vidéos en français pour un élève de ${params.classe} au Sénégal (Jäng AI, créé par Assane Moussa Goudiaby). Adapte-toi aussi bien aux sujets scolaires qu'aux petites histoires ou vidéos créatives demandées, et respecte la durée ou le rythme demandé par l'élève s'il en indique un. Réponds STRICTEMENT en JSON valide sans texte autour : { "scenes": [ { "heading": "Titre court max 7 mots", "subtitle": "Point clé clair max 16 mots", "narration": "Phrase orale naturelle de 10 à 20 mots" } ] } avec exactement ${count} scènes.`,
      },
      {
        role: "user",
        content: `Sujet de la vidéo : ${params.topic}`,
      },
    ],
    jsonMode: true,
    maxTokens: 700,
  });

  if (aiResp.ok && aiResp.text) {
    try {
      const cleaned = aiResp.text.replace(/```json|```/g, "").trim();
      const parsed = JSON.parse(cleaned) as {
        scenes?: Array<{ heading?: string; subtitle?: string; narration?: string }>;
      };
      if (Array.isArray(parsed.scenes) && parsed.scenes.length > 0) {
        return parsed.scenes.slice(0, count).map((sc, i) => ({
          heading: String(sc.heading || `Scène ${i + 1}`).slice(0, 90),
          subtitle: String(sc.subtitle || params.topic).slice(0, 160),
          narration: String(sc.narration || sc.subtitle || params.topic).slice(0, 220),
          bgColor: SCENE_PALETTE[i % SCENE_PALETTE.length],
        }));
      }
    } catch {
      // Fallback below
    }
  }

  return [
    {
      heading: "Jäng AI — Présentation",
      subtitle: params.topic.slice(0, 140),
      narration: `Bienvenue dans cette vidéo Jäng AI sur : ${params.topic}.`,
      bgColor: SCENE_PALETTE[0],
    },
    {
      heading: "Découverte en images",
      subtitle: params.topic.slice(0, 140),
      narration: `Découvrons ensemble l'essentiel de : ${params.topic}.`,
      bgColor: SCENE_PALETTE[1],
    },
    {
      heading: "Apprendre, comprendre et réussir",
      subtitle: "Créé par Assane Moussa Goudiaby · Sénégal",
      narration: "Merci d'avoir regardé cette capsule créée avec Jäng AI.",
      bgColor: SCENE_PALETTE[2],
    },
  ].slice(0, Math.min(3, count));
}

export interface Json2VideoStartResult {
  ok: boolean;
  projectId?: string;
  notConfigured?: boolean;
  error?: string;
}

export async function createJson2VideoMovie(params: {
  topic: string;
  scenes: VideoScenePlan[];
  resolution: "sd" | "full-hd";
  sourceImageUrl?: string;
}): Promise<Json2VideoStartResult> {
  const apiKey = getCleanJson2VideoKey();
  if (!apiKey || apiKey.startsWith("MY_")) {
    return {
      ok: false,
      notConfigured: true,
      error: "Le serveur de secours vidéo est temporairement occupé. Réessayez dans un instant.",
    };
  }

  const safeImageUrl = isSafePublicHttpsUrl(params.sourceImageUrl)
    ? params.sourceImageUrl
    : undefined;

  const buildPayload = (withVoice: boolean) => ({
    comment: `Jang AI: ${params.topic.slice(0, 60)}`,
    resolution: params.resolution === "full-hd" ? "full-hd" : "sd",
    quality: "high",
    scenes: params.scenes.map((sc, idx) => {
      const elements: Array<Record<string, unknown>> = [];

      if (safeImageUrl && idx === 0) {
        elements.push({
          type: "image",
          src: safeImageUrl,
          start: 0,
          duration: -1,
        });
      }

      elements.push({
        type: "text",
        text: `${sc.heading}\n\n${sc.subtitle}`,
        style: "001",
        settings: {
          "font-size": "4vw",
          color: "#ffffff",
          "background-color": "rgba(15, 23, 42, 0.72)",
          padding: "24px",
        },
        start: 0,
        duration: withVoice ? -1 : 5,
      });

      if (withVoice && sc.narration) {
        elements.push({
          type: "voice",
          model: "azure",
          voice: "fr-FR-DeniseNeural",
          text: sc.narration,
          start: 0,
        });
      }

      return {
        "background-color": sc.bgColor,
        duration: withVoice ? -1 : 5,
        elements,
      };
    }),
  });

  for (const withVoice of [true, false]) {
    try {
      const resp = await fetch(JSON2VIDEO_ENDPOINT, {
        method: "POST",
        headers: {
          "x-api-key": apiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(buildPayload(withVoice)),
      });

      const data = (await resp.json().catch(() => ({}))) as {
        success?: boolean;
        project?: string;
        message?: string;
        error?: string;
      };

      if (resp.ok && data.success && data.project) {
        return { ok: true, projectId: data.project };
      }

      if (!withVoice) {
        return {
          ok: false,
          error:
            data.message ||
            data.error ||
            `Impossible de démarrer le rendu vidéo (${resp.status}).`,
        };
      }
    } catch (err: unknown) {
      if (!withVoice) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? `Erreur réseau vidéo : ${err.message}`
              : "Erreur réseau vidéo.",
        };
      }
    }
  }

  return { ok: false, error: "Impossible de lancer la création vidéo pour le moment." };
}

export interface Json2VideoStatusResult {
  ok: boolean;
  status: "rendering" | "done" | "error";
  videoUrl?: string;
  duration?: number;
  message?: string;
}

export async function getJson2VideoMovieStatus(
  projectId: string
): Promise<Json2VideoStatusResult> {
  const apiKey = getCleanJson2VideoKey();
  if (!apiKey || apiKey.startsWith("MY_")) {
    return { ok: false, status: "error", message: "Rendu vidéo indisponible." };
  }

  if (!/^[a-zA-Z0-9_-]{3,80}$/.test(projectId)) {
    return { ok: false, status: "error", message: "Identifiant de projet invalide." };
  }

  try {
    const resp = await fetch(
      `${JSON2VIDEO_ENDPOINT}?project=${encodeURIComponent(projectId)}`,
      {
        method: "GET",
        headers: {
          "x-api-key": apiKey,
        },
      }
    );

    const data = (await resp.json().catch(() => ({}))) as {
      success?: boolean;
      status?: string;
      url?: string;
      message?: string;
      movie?: {
        success?: boolean;
        status?: string;
        url?: string;
        duration?: number;
        message?: string;
      };
    };

    const movieStatus = (data.movie?.status || data.status || "running").toLowerCase();
    const movieUrl = data.movie?.url || data.url || "";

    if (movieStatus === "done" && movieUrl) {
      return {
        ok: true,
        status: "done",
        videoUrl: movieUrl,
        duration: data.movie?.duration,
      };
    }

    if (movieStatus === "error" || movieStatus === "timeout") {
      return {
        ok: false,
        status: "error",
        message:
          data.movie?.message ||
          data.message ||
          "Le rendu vidéo a échoué.",
      };
    }

    return {
      ok: true,
      status: "rendering",
      message: data.movie?.message || "Rendu vidéo en cours...",
    };
  } catch (err: unknown) {
    return {
      ok: false,
      status: "error",
      message:
        err instanceof Error ? err.message : "Erreur lors de la vérification du rendu.",
    };
  }
}
