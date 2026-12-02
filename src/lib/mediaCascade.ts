import { apiFetch } from "./api";
import type { MediaCreation } from "../types";

export type VoiceStyle = "homme" | "femme" | "narrateur" | "grave" | "douce";

async function blobOrExternalUrlToDataUrl(src: string): Promise<string> {
  if (!src) return src;
  if (src.startsWith("data:")) return src;
  try {
    const resp = await fetch(src);
    const blob = await resp.blob();
    return await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () =>
        resolve(typeof reader.result === "string" ? reader.result : src);
      reader.onerror = () => resolve(src);
      reader.readAsDataURL(blob);
    });
  } catch {
    return src;
  }
}

async function imageSrcToDataParts(
  src: string
): Promise<{ dataUrl: string; mimeType: string; base64: string } | null> {
  const dataUrl = await blobOrExternalUrlToDataUrl(src);
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/s);
  if (!match) return null;
  return {
    dataUrl,
    mimeType: match[1].toLowerCase() === "image/jpg" ? "image/jpeg" : match[1].toLowerCase(),
    base64: match[2].replace(/\s+/g, ""),
  };
}

function waitForPuterAi(timeoutMs = 3500): Promise<NonNullable<Window["puter"]>["ai"] | null> {
  if (window.puter?.ai) return Promise.resolve(window.puter.ai);
  return new Promise((resolve) => {
    const started = Date.now();
    const timer = window.setInterval(() => {
      if (window.puter?.ai) {
        window.clearInterval(timer);
        resolve(window.puter.ai);
      } else if (Date.now() - started >= timeoutMs) {
        window.clearInterval(timer);
        resolve(null);
      }
    }, 150);
  });
}

export async function generateImageWithPuter(params: {
  promptImage: string;
  sourceImageUrl?: string;
}): Promise<string> {
  const ai = await waitForPuterAi();
  if (!ai?.txt2img) {
    throw new Error(
      "Le moteur de création d'images est momentanément indisponible. Réessayez dans un instant."
    );
  }

  const prompt = params.promptImage.trim();

  if (params.sourceImageUrl) {
    const parts = await imageSrcToDataParts(params.sourceImageUrl);
    if (parts) {
      const attempts: Array<Record<string, unknown>> = [
        {
          input_image: parts.base64,
          input_image_mime_type: parts.mimeType,
        },
        {
          input_image: parts.dataUrl,
        },
      ];
      for (const opts of attempts) {
        try {
          const imgEl = await ai.txt2img(prompt, opts);
          if (imgEl?.src) {
            return await blobOrExternalUrlToDataUrl(imgEl.src);
          }
        } catch {
          // Essayer le format suivant
        }
      }
    }
  }

  try {
    const imgEl = await ai.txt2img(prompt);
    if (imgEl?.src) {
      return await blobOrExternalUrlToDataUrl(imgEl.src);
    }
  } catch {
    // erreur remontée ci-dessous
  }

  throw new Error(
    "Impossible de finaliser la création de l'image pour le moment. Réessayez dans un instant."
  );
}

async function fallbackServerVideoRender(params: {
  topic: string;
  resolution?: "sd" | "full-hd";
  sourceImageUrl?: string;
}): Promise<string | null> {
  try {
    const startRes = await apiFetch<{ item: MediaCreation }>("/api/media/video", {
      method: "POST",
      body: JSON.stringify({
        topic: params.topic,
        resolution: params.resolution ?? "sd",
        sourceImageUrl: params.sourceImageUrl,
      }),
    });
    const mediaId = startRes.item?.id;
    if (!mediaId) return null;
    if (startRes.item.status === "done" && startRes.item.result_url) {
      return startRes.item.result_url;
    }

    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setTimeout(r, 3500));
      const poll = await apiFetch<{ item: MediaCreation }>(
        `/api/media/video/${mediaId}/status`
      );
      if (poll.item.status === "done" && poll.item.result_url) {
        return poll.item.result_url;
      }
      if (poll.item.status === "error") {
        return null;
      }
    }
  } catch {
    return null;
  }
  return null;
}

function buildLongVideoScenePrompts(basePrompt: string): string[] {
  return [
    `Scene 1 (Opening establishing shot, smooth cinematic camera): ${basePrompt}`,
    `Scene 2 (Dynamic middle progression, rich visual detail, continuous lighting): ${basePrompt}`,
    `Scene 3 (Closing final reveal and conclusion, warm atmospheric finish): ${basePrompt}`,
  ];
}

export async function generateVideoClipsWithPuter(params: {
  promptVideo: string;
  duree?: "courte" | "longue";
  topicOriginal?: string;
  resolution?: "sd" | "full-hd";
  sourceImageUrl?: string;
}): Promise<string[]> {
  const ai = await waitForPuterAi();
  const isLong = params.duree === "longue";

  if (ai?.txt2vid) {
    const scenePrompts = isLong
      ? buildLongVideoScenePrompts(params.promptVideo)
      : [params.promptVideo];

    const clips: string[] = [];
    for (const scenePrompt of scenePrompts) {
      try {
        const videoElement = await ai.txt2vid(scenePrompt);
        const rawSrc = videoElement?.src;
        if (rawSrc) {
          clips.push(await blobOrExternalUrlToDataUrl(rawSrc));
        }
      } catch {
        // Si une scène échoue sur un clip long, continuer si d'autres scènes ont réussi
      }
    }
    if (clips.length > 0) {
      return clips;
    }
  }

  const serverUrl = await fallbackServerVideoRender({
    topic: params.topicOriginal || params.promptVideo,
    resolution: params.resolution,
    sourceImageUrl: params.sourceImageUrl,
  });
  if (serverUrl) return [serverUrl];

  throw new Error(
    "Le moteur vidéo est momentanément sollicité. Réessayez dans quelques instants."
  );
}

export async function generateVideoWithCascade(params: {
  promptVideo: string;
  duree?: "courte" | "longue";
  topicOriginal?: string;
  resolution?: "sd" | "full-hd";
  sourceImageUrl?: string;
}): Promise<string> {
  const clips = await generateVideoClipsWithPuter(params);
  return clips[0];
}

function getSpeechConfigsForStyle(
  langue: "fr" | "wo",
  styleVoix: VoiceStyle = "narrateur"
): Array<Record<string, unknown>> {
  const elevenVoiceId =
    styleVoix === "homme" || styleVoix === "grave"
      ? "TxGEqnHWrfWFTfGW9XjX"
      : styleVoix === "femme" || styleVoix === "douce"
      ? "EXAVITQu4vr4xnSDxMaL"
      : "21m00Tcm4TlvDq8ikWAM";

  const standardVoiceName =
    styleVoix === "homme" || styleVoix === "grave"
      ? "onyx"
      : styleVoix === "femme" || styleVoix === "douce"
      ? "nova"
      : "alloy";

  if (langue === "wo") {
    return [
      {
        provider: "elevenlabs",
        model: "eleven_multilingual_v2",
        voice: elevenVoiceId,
      },
      {
        language: "fr-FR",
        voice: standardVoiceName,
      },
      {},
    ];
  }

  return [
    {
      language: "fr-FR",
      voice: standardVoiceName,
    },
    {
      provider: "elevenlabs",
      model: "eleven_multilingual_v2",
      voice: elevenVoiceId,
    },
    {
      language: "fr-FR",
    },
  ];
}

export async function generateVoiceoverWithCascade(
  texteVoixOff?: string,
  langueVoix: "fr" | "wo" = "fr",
  styleVoix: VoiceStyle = "narrateur"
): Promise<string | null> {
  const cleanText = texteVoixOff?.trim();
  if (!cleanText) return null;

  const ai = await waitForPuterAi(2500);
  if (ai?.txt2speech) {
    const configs = getSpeechConfigsForStyle(langueVoix, styleVoix);
    for (const cfg of configs) {
      try {
        const audioEl = await ai.txt2speech(cleanText, cfg);
        if (audioEl?.src) {
          return await blobOrExternalUrlToDataUrl(audioEl.src);
        }
      } catch {
        // Essayer la configuration suivante
      }
    }
  }

  // Fallback serveur discret si disponible
  try {
    const serverVoiceName =
      styleVoix === "homme" || styleVoix === "grave"
        ? "Charon"
        : styleVoix === "femme" || styleVoix === "douce"
        ? "Kore"
        : "Zephyr";

    const ttsRes = await apiFetch<{
      ok: boolean;
      audioBase64?: string;
      mimeType?: string;
    }>("/api/voice/tts", {
      method: "POST",
      body: JSON.stringify({ text: cleanText, voiceName: serverVoiceName }),
    });
    if (ttsRes.ok && ttsRes.audioBase64) {
      return `data:${ttsRes.mimeType || "audio/wav"};base64,${ttsRes.audioBase64}`;
    }
  } catch {
    // Ignore si indisponible
  }

  return null;
}

export async function generateSpeechMessageWithPuter(params: {
  texte: string;
  langue?: "fr" | "wo";
  styleVoix?: VoiceStyle;
}): Promise<string> {
  const url = await generateVoiceoverWithCascade(
    params.texte,
    params.langue ?? "fr",
    params.styleVoix ?? "narrateur"
  );
  if (!url) {
    throw new Error(
      "Le moteur de synthèse vocale est momentanément indisponible. Réessayez dans un instant."
    );
  }
  return url;
}
