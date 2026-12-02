import React, { useEffect, useRef, useState } from "react";
import {
  Clapperboard,
  Download,
  FolderUp,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Sparkles,
  Upload,
  Video,
  Volume2,
  X,
} from "lucide-react";
import { apiFetch } from "../lib/api";
import {
  generateImageWithPuter,
  generateVideoClipsWithPuter,
  generateVoiceoverWithCascade,
  type VoiceStyle,
} from "../lib/mediaCascade";
import type { MediaCreation, UserProfile } from "../types";
import { SyncedVideoPlayer, downloadMediaAsset } from "./SyncedVideoPlayer";

export const StudioMediaSpace: React.FC<{ user: UserProfile }> = ({ user }) => {
  const [tab, setTab] = useState<"image" | "video">("image");
  const [history, setHistory] = useState<MediaCreation[]>([]);
  const [error, setError] = useState("");

  // Image creation & remix state
  const [imagePrompt, setImagePrompt] = useState("");
  const [sourceImageDataUrl, setSourceImageDataUrl] = useState<string>("");
  const [sourceImageName, setSourceImageName] = useState<string>("");
  const [generatingImage, setGeneratingImage] = useState(false);
  const [importingImage, setImportingImage] = useState(false);

  // Video creation state (courte / longue + voix off FR/Wolof + style de voix)
  const [videoTopic, setVideoTopic] = useState("");
  const [videoDuration, setVideoDuration] = useState<"courte" | "longue">("courte");
  const [voiceoverText, setVoiceoverText] = useState("");
  const [voiceoverLang, setVoiceoverLang] = useState<"fr" | "wo">("fr");
  const [voiceStyle, setVoiceStyle] = useState<VoiceStyle>("narrateur");
  const [generatingVideo, setGeneratingVideo] = useState(false);
  const [importingVideo, setImportingVideo] = useState(false);

  const pollTimersRef = useRef<Map<number, number>>(new Map());

  useEffect(() => {
    loadHistory();
    return () => {
      for (const timer of pollTimersRef.current.values()) {
        window.clearInterval(timer);
      }
      pollTimersRef.current.clear();
    };
  }, []);

  async function loadHistory() {
    try {
      const res = await apiFetch<{ items: MediaCreation[] }>("/api/media/history");
      setHistory(res.items);
      for (const it of res.items) {
        if (it.kind === "video" && it.status === "rendering") {
          startVideoPolling(it.id);
        }
      }
    } catch {
      // ignore
    }
  }

  function startVideoPolling(id: number) {
    if (pollTimersRef.current.has(id)) return;
    const timer = window.setInterval(async () => {
      try {
        const res = await apiFetch<{ item: MediaCreation }>(`/api/media/video/${id}/status`);
        setHistory((prev) => prev.map((x) => (x.id === id ? res.item : x)));
        if (res.item.status === "done" || res.item.status === "error") {
          const t = pollTimersRef.current.get(id);
          if (t) {
            window.clearInterval(t);
            pollTimersRef.current.delete(id);
          }
        }
      } catch {
        // retry on next tick
      }
    }, 3500);
    pollTimersRef.current.set(id, timer);
  }

  function handleSourceImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/^image\/(png|jpeg|jpg|webp)$/i.test(file.type)) {
      setError("Veuillez choisir une image PNG, JPG ou WEBP.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setSourceImageDataUrl(reader.result);
        setSourceImageName(file.name);
        setError("");
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleImportImageFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!/^image\/(png|jpeg|jpg|webp)$/i.test(file.type)) {
      setError("Format image non supporté (PNG, JPG ou WEBP requis).");
      return;
    }
    setError("");
    setImportingImage(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () =>
          typeof reader.result === "string"
            ? resolve(reader.result)
            : reject(new Error("Lecture impossible."));
        reader.onerror = () => reject(new Error("Lecture impossible."));
        reader.readAsDataURL(file);
      });

      const res = await apiFetch<{ item: MediaCreation }>("/api/media/import", {
        method: "POST",
        body: JSON.stringify({
          kind: "image",
          title: file.name.replace(/\.[^.]+$/, ""),
          mediaUrl: dataUrl,
        }),
      });
      setHistory((prev) => [res.item, ...prev]);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Impossible d'importer l'image."
      );
    } finally {
      setImportingImage(false);
    }
  }

  async function handleImportVideoFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!/^video\/(mp4|webm|ogg|quicktime)$/i.test(file.type)) {
      setError("Format vidéo non supporté (MP4, WEBM ou OGG requis).");
      return;
    }
    if (file.size > 16 * 1024 * 1024) {
      setError("La vidéo importée ne doit pas dépasser 16 Mo.");
      return;
    }
    setError("");
    setImportingVideo(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () =>
          typeof reader.result === "string"
            ? resolve(reader.result)
            : reject(new Error("Lecture impossible."));
        reader.onerror = () => reject(new Error("Lecture impossible."));
        reader.readAsDataURL(file);
      });

      const res = await apiFetch<{ item: MediaCreation }>("/api/media/import", {
        method: "POST",
        body: JSON.stringify({
          kind: "video",
          title: file.name.replace(/\.[^.]+$/, ""),
          mediaUrl: dataUrl,
        }),
      });
      setHistory((prev) => [res.item, ...prev]);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Impossible d'importer la vidéo."
      );
    } finally {
      setImportingVideo(false);
    }
  }

  async function handleGenerateImage(e: React.FormEvent) {
    e.preventDefault();
    if (!imagePrompt.trim()) {
      setError("Décrivez l'image ou la modification souhaitée.");
      return;
    }
    setError("");
    setGeneratingImage(true);
    try {
      const prep = await apiFetch<{
        requiresClientGeneration?: boolean;
        promptEn?: string;
        item?: MediaCreation;
      }>("/api/media/image", {
        method: "POST",
        body: JSON.stringify({
          prompt: imagePrompt.trim(),
          sourceImageDataUrl: sourceImageDataUrl || undefined,
        }),
      });

      if (prep.item) {
        setHistory((prev) => [prep.item!, ...prev]);
        return;
      }

      const generatedUrl = await generateImageWithPuter({
        promptImage: prep.promptEn || imagePrompt.trim(),
        sourceImageUrl: sourceImageDataUrl || undefined,
      });

      const saved = await apiFetch<{ item: MediaCreation }>("/api/media/image", {
        method: "POST",
        body: JSON.stringify({
          prompt: imagePrompt.trim(),
          sourceImageDataUrl: sourceImageDataUrl || undefined,
          resultUrl: generatedUrl,
        }),
      });
      if (saved.item) {
        setHistory((prev) => [saved.item!, ...prev]);
      }
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Impossible de créer l'image."
      );
    } finally {
      setGeneratingImage(false);
    }
  }

  async function handleGenerateVideo(e: React.FormEvent) {
    e.preventDefault();
    if (!videoTopic.trim()) {
      setError("Décrivez le thème ou la scène de la vidéo à créer.");
      return;
    }
    setError("");
    setGeneratingVideo(true);
    try {
      const cleanTopic = videoTopic.trim();
      const [clips, audioUrl] = await Promise.all([
        generateVideoClipsWithPuter({
          promptVideo: cleanTopic,
          duree: videoDuration,
          topicOriginal: cleanTopic,
        }),
        voiceoverText.trim()
          ? generateVoiceoverWithCascade(voiceoverText.trim(), voiceoverLang, voiceStyle)
          : Promise.resolve(null),
      ]);

      const saved = await apiFetch<{ item: MediaCreation }>("/api/media/video", {
        method: "POST",
        body: JSON.stringify({
          prompt: cleanTopic,
          resultUrl: clips[0],
          videoClips: clips,
          audioUrl: audioUrl || "",
        }),
      });

      setHistory((prev) => [saved.item, ...prev]);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Impossible de créer la vidéo."
      );
    } finally {
      setGeneratingVideo(false);
    }
  }

  const imageItems = history.filter((h) => h.kind === "image");
  const videoItems = history.filter((h) => h.kind === "video");

  return (
    <div className="space-y-6">
      {/* Barre supérieure du Studio */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setTab("image");
              setError("");
            }}
            className={`px-4 py-2 rounded-lg text-sm font-medium inline-flex items-center gap-2 transition-colors ${
              tab === "image"
                ? "bg-sky-600 text-white"
                : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
            }`}
          >
            <ImageIcon className="w-4 h-4" />
            Images & Reprise d'image
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("video");
              setError("");
            }}
            className={`px-4 py-2 rounded-lg text-sm font-medium inline-flex items-center gap-2 transition-colors ${
              tab === "video"
                ? "bg-sky-600 text-white"
                : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
            }`}
          >
            <Clapperboard className="w-4 h-4" />
            Création de vidéos
          </button>
        </div>

        <div className="text-xs text-slate-500 dark:text-slate-400">
          Studio créatif Jäng AI · Niveau {user.classe}
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 dark:border-red-900/60 dark:bg-red-950/40 px-4 py-3 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {tab === "image" ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleGenerateImage}
            className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
          >
            <div>
              <h2 className="font-display text-lg font-bold">Créer ou modifier une image</h2>
              <p className="text-xs text-slate-500 mt-1">
                Décrivez une illustration pour vos révisions ({user.classe}) ou envoyez une image existante à modifier ou reproduire.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">
                Description souhaitée
              </label>
              <textarea
                rows={4}
                value={imagePrompt}
                onChange={(e) => setImagePrompt(e.target.value)}
                placeholder="Ex. Un schéma coloré du cycle de l'eau au Sénégal, style livre scolaire..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[
                "Schéma clair de la cellule végétale annoté",
                "Baobab majestueux dans la savane sénégalaise au coucher du soleil",
                "Reprends cette image en style dessin animé lumineux",
              ].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setImagePrompt(preset)}
                  className="text-[11px] px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                >
                  {preset}
                </button>
              ))}
            </div>

            {/* Option Reprise / modification d'image */}
            <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium">
                  Image de référence à modifier (optionnel)
                </span>
                {sourceImageDataUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setSourceImageDataUrl("");
                      setSourceImageName("");
                    }}
                    className="text-xs text-red-600 inline-flex items-center gap-1"
                  >
                    <X className="w-3.5 h-3.5" />
                    Retirer
                  </button>
                )}
              </div>

              {sourceImageDataUrl ? (
                <div className="space-y-1.5">
                  <img
                    src={sourceImageDataUrl}
                    alt={sourceImageName || "Image de référence"}
                    className="max-h-40 rounded-lg border border-slate-200 dark:border-slate-700 object-contain"
                  />
                  <p className="text-[11px] text-slate-500">
                    L'image de référence sera reprise et transformée selon votre description.
                  </p>
                </div>
              ) : (
                <label className="flex items-center justify-center gap-2 py-3 px-3 rounded-lg bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs text-slate-600 dark:text-slate-300 cursor-pointer transition-colors">
                  <Upload className="w-4 h-4 text-sky-600" />
                  <span>Envoyer une image à reprendre ou transformer</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleSourceImageUpload}
                    className="hidden"
                  />
                </label>
              )}
            </div>

            <button
              type="submit"
              disabled={generatingImage}
              className="w-full py-2.5 px-4 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium inline-flex items-center justify-center gap-2 disabled:opacity-60 transition-colors"
            >
              {generatingImage ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Création de l'image en cours...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  {sourceImageDataUrl ? "Modifier l'image" : "Créer l'image"}
                </>
              )}
            </button>
          </form>

          {/* Galerie d'images */}
          <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-base font-semibold">
                Mes images ({imageItems.length})
              </h3>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium cursor-pointer transition-colors">
                {importingImage ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-600" />
                ) : (
                  <FolderUp className="w-3.5 h-3.5 text-sky-600" />
                )}
                <span>Importer une image</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleImportImageFile}
                  disabled={importingImage}
                  className="hidden"
                />
              </label>
            </div>

            {imageItems.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-500">
                Aucune image pour l'instant. Décrivez une scène à gauche ou cliquez sur « Importer une image ».
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {imageItems.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 overflow-hidden flex flex-col justify-between"
                  >
                    {item.result_url && (
                      <img
                        src={item.result_url}
                        alt={item.prompt}
                        className="w-full h-52 object-cover bg-slate-200 dark:bg-slate-800"
                      />
                    )}
                    <div className="p-3 space-y-2">
                      <p className="text-xs font-medium line-clamp-2">{item.prompt}</p>
                      <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <span>
                          {item.provider === "import"
                            ? "Image importée"
                            : item.source_image_used === 1
                            ? "Image modifiée"
                            : "Illustration créée"}
                        </span>
                        {item.result_url && (
                          <button
                            type="button"
                            onClick={() =>
                              downloadMediaAsset(item.result_url, `jang-ai-image-${item.id}.png`)
                            }
                            className="inline-flex items-center gap-1 text-sky-600 hover:underline font-medium"
                          >
                            <Download className="w-3.5 h-3.5" />
                            Télécharger
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleGenerateVideo}
            className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
          >
            <div>
              <h2 className="font-display text-lg font-bold">Créer une vidéo</h2>
              <p className="text-xs text-slate-500 mt-1">
                Créez une vidéo courte ou une séquence longue multi-scènes avec voix off synchronisée en français ou en wolof.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">
                Sujet ou description visuelle de la vidéo
              </label>
              <textarea
                rows={4}
                value={videoTopic}
                onChange={(e) => setVideoTopic(e.target.value)}
                placeholder="Ex. Un lion qui marche dans la savane sénégalaise au lever du soleil, ou une explication animée sur la photosynthèse..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setVideoDuration("courte")}
                className={`px-3 py-2 rounded-lg border text-xs font-medium transition-colors ${
                  videoDuration === "courte"
                    ? "bg-sky-600 text-white border-sky-600"
                    : "border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                }`}
              >
                Vidéo courte (1 scène)
              </button>
              <button
                type="button"
                onClick={() => setVideoDuration("longue")}
                className={`px-3 py-2 rounded-lg border text-xs font-medium transition-colors ${
                  videoDuration === "longue"
                    ? "bg-sky-600 text-white border-sky-600"
                    : "border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                }`}
              >
                Vidéo longue (3 scènes)
              </button>
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-medium inline-flex items-center gap-1.5">
                  <Volume2 className="w-3.5 h-3.5 text-sky-600" />
                  Voix off (optionnel)
                </label>
                <div className="flex items-center gap-1.5">
                  <select
                    value={voiceoverLang}
                    onChange={(e) => setVoiceoverLang(e.target.value as "fr" | "wo")}
                    className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs"
                  >
                    <option value="fr">Français</option>
                    <option value="wo">Wolof</option>
                  </select>
                  <select
                    value={voiceStyle}
                    onChange={(e) => setVoiceStyle(e.target.value as VoiceStyle)}
                    className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs"
                  >
                    <option value="narrateur">Narrateur</option>
                    <option value="homme">Voix homme</option>
                    <option value="femme">Voix femme</option>
                    <option value="grave">Voix grave</option>
                    <option value="douce">Voix douce</option>
                  </select>
                </div>
              </div>
              <textarea
                rows={2}
                value={voiceoverText}
                onChange={(e) => setVoiceoverText(e.target.value)}
                placeholder={
                  voiceoverLang === "wo"
                    ? "Ex. Salaam aleekum ! Xoolal gaynde gi ci àll bi..."
                    : "Ex. Bonjour ! Découvrons ensemble ce phénomène naturel..."
                }
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              />
              <p className="text-[11px] text-slate-500">
                Astuce : écrivez les nombres en toutes lettres pour une prononciation naturelle.
              </p>
            </div>

            <button
              type="submit"
              disabled={generatingVideo}
              className="w-full py-2.5 px-4 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium inline-flex items-center justify-center gap-2 disabled:opacity-60 transition-colors"
            >
              {generatingVideo ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Création de la vidéo en cours...
                </>
              ) : (
                <>
                  <Video className="w-4 h-4" />
                  Créer la vidéo
                </>
              )}
            </button>
          </form>

          {/* Liste et lecteurs vidéo */}
          <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-base font-semibold">
                Mes vidéos ({videoItems.length})
              </h3>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium cursor-pointer transition-colors">
                {importingVideo ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-600" />
                ) : (
                  <FolderUp className="w-3.5 h-3.5 text-sky-600" />
                )}
                <span>Importer une vidéo</span>
                <input
                  type="file"
                  accept="video/mp4,video/webm,video/ogg,video/quicktime"
                  onChange={handleImportVideoFile}
                  disabled={importingVideo}
                  className="hidden"
                />
              </label>
            </div>

            {videoItems.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-500">
                Aucune vidéo pour l'instant. Décrivez une scène à gauche ou cliquez sur « Importer une vidéo ».
              </div>
            ) : (
              <div className="space-y-4">
                {videoItems.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold">{item.prompt}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {item.provider === "import" ? "Vidéo importée" : "Vidéo générée"} ·{" "}
                          {item.status === "done"
                            ? "Prête"
                            : item.status === "rendering"
                            ? "Création en cours..."
                            : "Erreur"}
                        </div>
                      </div>
                      {item.status === "rendering" && (
                        <button
                          type="button"
                          onClick={() => startVideoPolling(item.id)}
                          className="px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 text-xs inline-flex items-center gap-1"
                        >
                          <RefreshCw className="w-3.5 h-3.5 animate-spin text-sky-600" />
                          Actualiser
                        </button>
                      )}
                    </div>

                    {item.status === "rendering" && (
                      <div className="rounded-lg bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-900 p-4 flex items-center gap-3 text-xs text-sky-800 dark:text-sky-200">
                        <Loader2 className="w-4 h-4 shrink-0 animate-spin" />
                        <span>Création de la vidéo en cours...</span>
                      </div>
                    )}

                    {item.status === "error" && (
                      <div className="text-xs text-red-600">
                        {item.error_message || "La création de cette vidéo a échoué."}
                      </div>
                    )}

                    {item.status === "done" && item.result_url && (
                      <SyncedVideoPlayer
                        videoUrl={item.result_url}
                        videoClips={item.result_clips}
                        audioUrl={item.audio_url}
                        filePrefix={`jang-ai-studio-${item.id}`}
                        className="w-full max-h-80"
                      />
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
