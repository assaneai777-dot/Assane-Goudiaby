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

export async function generateStudioImage(params: { promptImage: string; sourceImageUrl?: string }) {
  const source = params.sourceImageUrl ? await blobOrExternalUrlToDataUrl(params.sourceImageUrl) : undefined;
  if (source && !source.startsWith("data:image/")) {
    throw new Error("Impossible de lire l’image de référence.");
  }
  const { item } = await apiFetch<{ item: MediaCreation }>("/api/media/image", {
    method: "POST",
    body: JSON.stringify({ prompt: params.promptImage, sourceImageDataUrl: source }),
  });
  return item;
}

export async function generateVideoClips(params: {
  promptVideo: string;
  duree?: "courte" | "longue";
  topicOriginal?: string;
}): Promise<string[]> {
  const { item } = await apiFetch<{ item: MediaCreation }>("/api/media/video", {
    method: "POST",
    body: JSON.stringify({ topic: params.topicOriginal || params.promptVideo, duration: params.duree }),
  });
  let current = item;
  for (let attempt = 0; attempt < 30; attempt++) {
    if (current.status === "done" && current.result_url) return [current.result_url];
    if (current.status === "error") throw new Error(current.error_message || "Le rendu de la vidéo a échoué.");
    await new Promise((resolve) => setTimeout(resolve, 3_500));
    current = (await apiFetch<{ item: MediaCreation }>(`/api/media/video/${item.id}/status`)).item;
  }
  throw new Error("Le rendu se poursuit. Retrouvez la vidéo dans l’historique du studio.");
}

export async function generateVoiceoverWithCascade(
  texteVoixOff?: string,
  langueVoix: "fr" | "wo" = "fr",
  styleVoix: VoiceStyle = "narrateur"
): Promise<string | null> {
  const cleanText = texteVoixOff?.trim();
  if (!cleanText) return null;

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
      body: JSON.stringify({ text: cleanText, voiceName: serverVoiceName, style: langueVoix === "wo" ? "Wolof du Sénégal" : "Français" }),
    });
    if (ttsRes.ok && ttsRes.audioBase64) {
      return `data:${ttsRes.mimeType || "audio/wav"};base64,${ttsRes.audioBase64}`;
    }
  } catch {
    // Ignore si indisponible
  }

  return null;
}

export async function generateSpeechMessage(params: {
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
