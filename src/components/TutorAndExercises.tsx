import React, { useEffect, useRef, useState } from "react";
import {
  AudioLines,
  BookOpen,
  Calculator,
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  HelpCircle,
  Languages,
  Lightbulb,
  Loader2,
  MessageSquarePlus,
  Mic,
  Paperclip,
  Pencil,
  RefreshCw,
  Send,
  Share2,
  Square,
  Trash2,
  Volume2,
  X,
  XCircle,
} from "lucide-react";
import { apiFetch, getAuthToken } from "../lib/api";
import {
  generateImageWithPuter,
  generateSpeechMessageWithPuter,
  generateVideoClipsWithPuter,
  generateVoiceoverWithCascade,
  type VoiceStyle,
} from "../lib/mediaCascade";
import { playReadAloud, type PlaybackHandle } from "../lib/speech";
import type {
  ChatMessage,
  ConversationSummary,
  ExerciseWork,
  UserProfile,
} from "../types";
import { DocumentPicker, type AttachedDocumentPayload } from "./DocumentPicker";
import { SyncedVideoPlayer, downloadMediaAsset } from "./SyncedVideoPlayer";
import {
  LiveCameraQuickModal,
  LiveDictationWindow,
  VoiceConversationModal,
} from "./VoiceOverlays";
import { MathText } from "./MathText";

const SUBJECTS = [
  "Général",
  "Mathématiques",
  "Français",
  "Philosophie",
  "Histoire",
  "Géographie",
  "Physique",
  "Chimie",
  "Sciences de la vie et de la Terre",
  "Anglais",
  "Économie",
  "Informatique",
  "Éducation civique et morale",
];

// ==========================================
// 1. MON PROFESSEUR IA
// ==========================================

export const TutorSpace: React.FC<{ user: UserProfile }> = ({ user }) => {
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConvId, setActiveConvId] = useState<number | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [matiere, setMatiere] = useState("Général");
  const [input, setInput] = useState("");
  const [attached, setAttached] = useState<AttachedDocumentPayload | null>(null);
  const [derniereImageUrl, setDerniereImageUrl] = useState<string | null>(null);
  const [editTargetImage, setEditTargetImage] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [voiceBanner, setVoiceBanner] = useState("");
  const [showDictationWindow, setShowDictationWindow] = useState(false);
  const [showVoiceModal, setShowVoiceModal] = useState(false);
  const [showCameraModal, setShowCameraModal] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState<number | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [sharedId, setSharedId] = useState<number | null>(null);

  const playbackRef = useRef<PlaybackHandle | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const imageUploadInputRef = useRef<HTMLInputElement | null>(null);
  const composerTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    loadConversations();
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, sending]);

  useEffect(() => {
    const renderingMsgs = messages.filter(
      (m) => m.media_creation_id && m.video_status === "rendering"
    );
    if (renderingMsgs.length === 0) return;

    const timer = setInterval(async () => {
      for (const msg of renderingMsgs) {
        if (!msg.media_creation_id) continue;
        try {
          const data = await apiFetch<{
            item: {
              id: number;
              status: "rendering" | "done" | "error";
              result_url?: string;
              error_message?: string;
            };
          }>(`/api/media/video/${msg.media_creation_id}/status`);

          if (data.item.status === "done" && data.item.result_url) {
            setMessages((prev) =>
              prev.map((m) =>
                m.media_creation_id === msg.media_creation_id
                  ? {
                      ...m,
                      content: "🎬 Voici votre vidéo générée :",
                      video_status: "done",
                      generated_video_url: data.item.result_url,
                    }
                  : m
              )
            );
          } else if (data.item.status === "error") {
            setMessages((prev) =>
              prev.map((m) =>
                m.media_creation_id === msg.media_creation_id
                  ? {
                      ...m,
                      content:
                        data.item.error_message ||
                        "La création de la vidéo a échoué.",
                      video_status: "error",
                    }
                  : m
              )
            );
          }
        } catch {
          // ignore transient poll errors
        }
      }
    }, 3500);

    return () => clearInterval(timer);
  }, [messages]);

  async function loadConversations() {
    try {
      const data = await apiFetch<{ conversations: ConversationSummary[] }>("/api/conversations");
      setConversations(data.conversations);
    } catch {
      // ignore initial empty
    }
  }

  async function selectConversation(id: number) {
    setActiveConvId(id);
    setError("");
    try {
      const data = await apiFetch<{ messages: ChatMessage[] }>(`/api/conversations/${id}/messages`);
      setMessages(data.messages);
      const lastImg = [...data.messages].reverse().find((m) => Boolean(m.generated_image_url));
      setDerniereImageUrl(lastImg?.generated_image_url || null);
      setEditTargetImage(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Impossible de charger la conversation.");
    }
  }

  function startNewConversation() {
    setActiveConvId(null);
    setMessages([]);
    setDerniereImageUrl(null);
    setEditTargetImage(null);
    setError("");
  }

  async function downloadGeneratedImage(imageUrl: string) {
    await downloadMediaAsset(imageUrl, `jang-ai-illustration-${Date.now()}.png`);
  }

  async function shareMediaItem(msgId: number, label: string, url?: string) {
    const shareText = url && url.startsWith("https://")
      ? `${label}\n${url}`
      : `${label} — Créé avec Jäng AI`;
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({
          title: "Jäng AI — Création",
          text: shareText,
          ...(url && url.startsWith("https://") ? { url } : {}),
        });
        setSharedId(msgId);
        setTimeout(() => setSharedId((cur) => (cur === msgId ? null : cur)), 2000);
        return;
      } catch {
        // fallback clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(shareText);
      setSharedId(msgId);
      setTimeout(() => setSharedId((cur) => (cur === msgId ? null : cur)), 2000);
    } catch {
      // ignore
    }
  }

  async function deleteMessageItem(msgId: number) {
    setMessages((prev) => prev.filter((m) => m.id !== msgId));
    if (msgId < 1_000_000_000) {
      apiFetch(`/api/messages/${msgId}`, { method: "DELETE" }).catch(() => {});
    }
  }

  function handleAttachUpdate(doc: AttachedDocumentPayload | null) {
    setAttached(doc);
    if (doc?.imageDataUrl) {
      setDerniereImageUrl(doc.imageDataUrl);
    }
  }

  function handleQuickImageSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!/^image\/(png|jpeg|jpg|webp|gif)$/i.test(file.type)) {
      setError("Veuillez sélectionner une image valide (PNG, JPG ou WEBP).");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setError("");
        setAttached({
          filename: file.name,
          mimeType: file.type,
          imageDataUrl: reader.result,
        });
        setDerniereImageUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  }

  async function generateAndAttachImage(
    targetMsgId: number,
    serverMessageId: number | undefined,
    params: {
      action: "generer" | "modifier" | "reproduire";
      promptImage: string;
      sourceImageUrl?: string;
      introReply?: string;
    }
  ) {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === targetMsgId
          ? {
              ...m,
              id: serverMessageId || m.id,
              content:
                params.action === "modifier"
                  ? "Modification de l'image en cours..."
                  : params.action === "reproduire"
                  ? "Reproduction de l'image en cours..."
                  : "Création de l'image en cours...",
              generatingImage: true,
            }
          : m
      )
    );
    const activeId = serverMessageId || targetMsgId;

    try {
      const imageUrl = await generateImageWithPuter({
        promptImage: params.promptImage,
        sourceImageUrl: params.sourceImageUrl,
      });
      setDerniereImageUrl(imageUrl);

      const defaultCaption =
        params.action === "modifier"
          ? "Voici votre image modifiée ✨"
          : params.action === "reproduire"
          ? "Voici la reproduction de votre image ✨"
          : "Voici l'image créée ✨";
      const caption = params.introReply?.trim() || defaultCaption;

      setMessages((prev) =>
        prev.map((m) =>
          m.id === activeId
            ? {
                ...m,
                content: caption,
                generated_image_url: imageUrl,
                generatingImage: false,
              }
            : m
        )
      );

      if (serverMessageId) {
        apiFetch(`/api/messages/${serverMessageId}/image`, {
          method: "PATCH",
          body: JSON.stringify({ imageUrl, content: caption }),
        }).catch(() => {});
      }
    } catch (imgErr: unknown) {
      const msg =
        imgErr instanceof Error && imgErr.message
          ? imgErr.message
          : "Désolé, impossible de créer l'image pour le moment.";
      setMessages((prev) =>
        prev.map((m) =>
          m.id === activeId
            ? {
                ...m,
                content: msg,
                generatingImage: false,
              }
            : m
        )
      );
    }
  }

  async function generateAndAttachVideo(
    targetMsgId: number,
    serverMessageId: number | undefined,
    toolCall: {
      prompt_video: string;
      duree?: "courte" | "longue";
      texte_voix_off?: string;
      langue_voix?: "fr" | "wo";
      style_voix?: string;
      topic_original?: string;
    }
  ) {
    const activeId = serverMessageId || targetMsgId;
    setMessages((prev) =>
      prev.map((m) =>
        m.id === targetMsgId
          ? {
              ...m,
              id: activeId,
              content:
                toolCall.duree === "longue"
                  ? "Création de votre vidéo longue en cours..."
                  : "Création de la vidéo en cours...",
              generatingVideo: true,
            }
          : m
      )
    );

    try {
      const [clips, audioUrl] = await Promise.all([
        generateVideoClipsWithPuter({
          promptVideo: toolCall.prompt_video,
          duree: toolCall.duree === "longue" ? "longue" : "courte",
          topicOriginal: toolCall.topic_original,
        }),
        toolCall.texte_voix_off
          ? generateVoiceoverWithCascade(
              toolCall.texte_voix_off,
              toolCall.langue_voix === "wo" ? "wo" : "fr",
              (toolCall.style_voix as VoiceStyle) || "narrateur"
            )
          : Promise.resolve(null),
      ]);

      const caption =
        toolCall.duree === "longue"
          ? "🎬 Voici votre vidéo longue multi-scènes :"
          : "🎬 Voici votre vidéo générée :";
      setMessages((prev) =>
        prev.map((m) =>
          m.id === activeId
            ? {
                ...m,
                content: caption,
                generated_video_url: clips[0],
                generated_video_clips: clips,
                generated_audio_url: audioUrl || undefined,
                generatingVideo: false,
              }
            : m
        )
      );

      if (serverMessageId) {
        apiFetch(`/api/messages/${serverMessageId}/video`, {
          method: "PATCH",
          body: JSON.stringify({
            videoUrl: clips[0],
            videoClips: clips,
            audioUrl: audioUrl || "",
            content: caption,
          }),
        }).catch(() => {});
      }
    } catch (vidErr: unknown) {
      const errDetail =
        vidErr instanceof Error && vidErr.message
          ? ` ${vidErr.message}`
          : " Réessayez dans un instant.";
      setMessages((prev) =>
        prev.map((m) =>
          m.id === activeId
            ? {
                ...m,
                content: `Désolé, la vidéo n'a pas pu être créée pour le moment.${errDetail}`,
                generatingVideo: false,
              }
            : m
        )
      );
    }
  }

  async function generateAndAttachVoice(
    targetMsgId: number,
    serverMessageId: number | undefined,
    toolCall: {
      texte: string;
      langue?: "fr" | "wo";
      style_voix?: VoiceStyle;
    }
  ) {
    const activeId = serverMessageId || targetMsgId;
    setMessages((prev) =>
      prev.map((m) =>
        m.id === targetMsgId
          ? {
              ...m,
              id: activeId,
              content: "Génération vocale en cours...",
              generatingVoice: true,
            }
          : m
      )
    );

    try {
      const audioUrl = await generateSpeechMessageWithPuter({
        texte: toolCall.texte,
        langue: toolCall.langue === "wo" ? "wo" : "fr",
        styleVoix: toolCall.style_voix || "narrateur",
      });

      const langBadge = toolCall.langue === "wo" ? "Wolof" : "Français";
      const caption = `🔊 Message vocal (${langBadge}) :\n« ${toolCall.texte} »`;

      setMessages((prev) =>
        prev.map((m) =>
          m.id === activeId
            ? {
                ...m,
                content: caption,
                generated_audio_url: audioUrl,
                generatingVoice: false,
              }
            : m
        )
      );

      if (serverMessageId) {
        apiFetch(`/api/messages/${serverMessageId}/audio`, {
          method: "PATCH",
          body: JSON.stringify({ audioUrl, content: caption }),
        }).catch(() => {});
      }
    } catch (voiceErr: unknown) {
      const msg =
        voiceErr instanceof Error && voiceErr.message
          ? voiceErr.message
          : "Le message vocal n'a pas pu être généré pour le moment.";
      setMessages((prev) =>
        prev.map((m) =>
          m.id === activeId
            ? {
                ...m,
                content: msg,
                generatingVoice: false,
              }
            : m
        )
      );
    }
  }

  async function sendTutorMessage(opts?: {
    customText?: string;
    modeAction?: "plus_simple" | "exemple";
    language?: "fr" | "wolof";
    customImageDataUrl?: string;
    customAttachmentName?: string;
  }) {
    const textToSend = (opts?.customText ?? input).trim();
    const imgUrl = opts?.customImageDataUrl ?? attached?.imageDataUrl ?? editTargetImage ?? undefined;
    const docText = opts?.customImageDataUrl ? undefined : attached?.extractedText;
    const attachName = opts?.customAttachmentName ?? attached?.filename;
    const attachType = opts?.customImageDataUrl ? "image/jpeg" : attached?.mimeType;

    if (!textToSend && !attached && !imgUrl) return;
    if (imgUrl) {
      setDerniereImageUrl(imgUrl);
    }
    setError("");
    setVoiceBanner("");
    setSending(true);

    const userMsgId = Date.now();
    const assistantMsgId = userMsgId + 1;

    const optimisticMsg: ChatMessage = {
      id: userMsgId,
      role: "user",
      content: textToSend || "Analyse ce document s'il te plaît.",
      attachment_name: attachName,
      created_at: new Date().toISOString(),
    };
    const streamingPlaceholder: ChatMessage = {
      id: assistantMsgId,
      role: "assistant",
      content: "",
      created_at: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, optimisticMsg, streamingPlaceholder]);
    if (!opts?.customText) setInput("");
    setEditTargetImage(null);

    const payloadBody = {
      conversationId: activeConvId,
      message: textToSend,
      matiere,
      modeAction: opts?.modeAction,
      language: opts?.language ?? "fr",
      imageDataUrl: imgUrl && imgUrl.startsWith("data:image/") ? imgUrl : undefined,
      hasDerniereImage: Boolean(imgUrl || derniereImageUrl),
      documentText: docText,
      attachmentName: attachName,
      attachmentType: attachType,
    };

    try {
      const token = getAuthToken();
      const resp = await fetch("/api/tutor/chat/stream", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(payloadBody),
      });

      if (!resp.ok || !resp.body) {
        const errData = await resp.json().catch(() => ({}));
        throw new Error(errData.error || "Le professeur est momentanément indisponible.");
      }

      setAttached(null);
      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let sseBuffer = "";
      let accumulated = "";
      let handledMultimediaTool = false;

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        sseBuffer += decoder.decode(value, { stream: true });
        const events = sseBuffer.split("\n\n");
        sseBuffer = events.pop() ?? "";

        for (const ev of events) {
          const line = ev.trim();
          if (!line.startsWith("data:")) continue;
          try {
            const data = JSON.parse(line.slice(5).trim()) as {
              conversationId?: number;
              messageId?: number;
              chunk?: string;
              done?: boolean;
              reply?: string;
              generatedImageUrl?: string;
              mediaCreationId?: number;
              videoStatus?: "rendering" | "done" | "error";
              webSources?: Array<{ title: string; uri: string }>;
              error?: string;
              toolCall?: {
                name?: string;
                action?: "generer" | "modifier" | "reproduire";
                prompt_image?: string;
                utiliser_derniere_image?: boolean;
                prompt_video?: string;
                duree?: "courte" | "longue";
                texte_voix_off?: string;
                langue_voix?: "fr" | "wo";
                style_voix?: VoiceStyle;
                topic_original?: string;
                texte?: string;
                langue?: "fr" | "wo";
              };
            };
            if (data.conversationId) {
              setActiveConvId(data.conversationId);
            }
            if (data.error) {
              throw new Error(data.error);
            }
            if (data.mediaCreationId) {
              handledMultimediaTool = true;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? {
                        ...m,
                        id: data.messageId || m.id,
                        content: data.reply || "Création de la vidéo en cours...",
                        media_creation_id: data.mediaCreationId,
                        video_status: data.videoStatus || "rendering",
                      }
                    : m
                )
              );
              continue;
            }
            if (data.generatedImageUrl) {
              handledMultimediaTool = true;
              setDerniereImageUrl(data.generatedImageUrl);
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? {
                        ...m,
                        id: data.messageId || m.id,
                        content: data.reply || "Voici l'image générée ✨",
                        generated_image_url: data.generatedImageUrl,
                        generatingImage: false,
                      }
                    : m
                )
              );
              continue;
            }
            if (
              (data.toolCall?.name === "gerer_video" || data.toolCall?.name === "generer_video") &&
              data.toolCall.prompt_video
            ) {
              handledMultimediaTool = true;
              void generateAndAttachVideo(assistantMsgId, data.messageId, {
                prompt_video: data.toolCall.prompt_video,
                duree: data.toolCall.duree,
                texte_voix_off: data.toolCall.texte_voix_off,
                langue_voix: data.toolCall.langue_voix,
                style_voix: data.toolCall.style_voix,
                topic_original: data.toolCall.topic_original,
              });
              continue;
            }
            if (
              (data.toolCall?.name === "gerer_image" || data.toolCall?.name === "generer_image") &&
              data.toolCall.prompt_image
            ) {
              handledMultimediaTool = true;
              const action = data.toolCall.action || "generer";
              const shouldUseSource =
                Boolean(data.toolCall.utiliser_derniere_image) ||
                action === "modifier" ||
                action === "reproduire";
              const sourceImg = shouldUseSource
                ? imgUrl || derniereImageUrl || undefined
                : undefined;

              void generateAndAttachImage(assistantMsgId, data.messageId, {
                action,
                promptImage: data.toolCall.prompt_image,
                sourceImageUrl: sourceImg,
                introReply: data.reply,
              });
              continue;
            }
            if (data.toolCall?.name === "gerer_voix" && data.toolCall.texte) {
              handledMultimediaTool = true;
              void generateAndAttachVoice(assistantMsgId, data.messageId, {
                texte: data.toolCall.texte,
                langue: data.toolCall.langue,
                style_voix: data.toolCall.style_voix,
              });
              continue;
            }
            if (data.chunk && !handledMultimediaTool) {
              accumulated += data.chunk;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId ? { ...m, content: accumulated } : m
                )
              );
            }
            if (data.done && !handledMultimediaTool) {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? {
                        ...m,
                        content: data.reply || m.content,
                        web_sources:
                          data.webSources && data.webSources.length > 0
                            ? data.webSources
                            : m.web_sources,
                      }
                    : m
                )
              );
            }
          } catch (innerErr) {
            if (innerErr instanceof Error && innerErr.message) {
              throw innerErr;
            }
          }
        }
      }

      loadConversations();
    } catch (err: unknown) {
      setMessages((prev) =>
        prev.filter((m) => !(m.id === assistantMsgId && !m.content))
      );
      setError(err instanceof Error ? err.message : "Le professeur est momentanément indisponible.");
    } finally {
      setSending(false);
    }
  }

  function handleDictationComplete(transcribed: string) {
    setShowDictationWindow(false);
    if (transcribed) {
      setInput((prev) => (prev.trim() ? `${prev.trim()} ${transcribed}` : transcribed));
    }
  }

  function openVoiceMode() {
    playbackRef.current?.stop();
    setSpeakingMsgId(null);
    setShowDictationWindow(false);
    setVoiceBanner("");
    setShowVoiceModal(true);
  }

  async function speakReply(msgId: number, text: string) {
    if (speakingMsgId === msgId) {
      playbackRef.current?.stop();
      playbackRef.current = null;
      setSpeakingMsgId(null);
      return;
    }

    setVoiceBanner("");
    playbackRef.current?.stop();
    setSpeakingMsgId(msgId);
    playbackRef.current = await playReadAloud(text, {
      onEnd: () => {
        setSpeakingMsgId((cur) => (cur === msgId ? null : cur));
      },
      onError: (msg) => {
        setSpeakingMsgId((cur) => (cur === msgId ? null : cur));
        setVoiceBanner(msg);
      },
    });
  }

  async function copyMessage(msgId: number, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(msgId);
      setTimeout(() => setCopiedId((cur) => (cur === msgId ? null : cur)), 2000);
    } catch {
      // ignore clipboard errors
    }
  }

  async function shareMessage(msgId: number, text: string) {
    const shareText = `Explication Jäng AI (${matiere}) :\n\n${text}`;
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({
          title: `Jäng AI — ${matiere}`,
          text: shareText,
        });
        setSharedId(msgId);
        setTimeout(() => setSharedId((cur) => (cur === msgId ? null : cur)), 2000);
        return;
      } catch {
        // Fallback to copy if share cancelled or unsupported in iframe
      }
    }
    try {
      await navigator.clipboard.writeText(shareText);
      setSharedId(msgId);
      setTimeout(() => setSharedId((cur) => (cur === msgId ? null : cur)), 2000);
    } catch {
      // ignore
    }
  }

  const lastAssistantMsg = [...messages]
    .reverse()
    .find((m) => m.role === "assistant" && m.content.trim().length > 0);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Conversations sidebar */}
      <aside className="lg:col-span-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col gap-3">
        <button
          type="button"
          onClick={startNewConversation}
          className="w-full py-2.5 px-3 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors"
        >
          <MessageSquarePlus className="w-4 h-4" />
          Nouvelle question
        </button>

        <div className="text-xs text-slate-500 dark:text-slate-400 pt-1">
          Conversations récentes ({conversations.length})
        </div>

        <div className="space-y-1.5 max-h-80 lg:max-h-[520px] overflow-y-auto">
          {conversations.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">
              Aucune discussion enregistrée pour le moment.
            </p>
          ) : (
            conversations.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => selectConversation(c.id)}
                className={`w-full text-left px-3 py-2 rounded-lg text-xs transition-colors ${
                  activeConvId === c.id
                    ? "bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 font-medium"
                    : "hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300"
                }`}
              >
                <div className="truncate">{c.title}</div>
                <div className="text-[11px] text-slate-500 truncate">{c.matiere}</div>
              </button>
            ))
          )}
        </div>
      </aside>

      {/* Main chat stage */}
      <div className="lg:col-span-9 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col min-h-[620px]">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold">Mon professeur particulier</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Adapté à votre niveau : {user.classe}
              {user.serie ? ` · Série ${user.serie}` : ""}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {/* Bouton Écouter = Lire la dernière réponse à haute voix */}
            {lastAssistantMsg && (
              <button
                type="button"
                onClick={() => speakReply(lastAssistantMsg.id, lastAssistantMsg.content)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 border transition-colors ${
                  speakingMsgId === lastAssistantMsg.id
                    ? "bg-amber-600 text-white border-amber-600"
                    : "border-amber-600/40 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 hover:bg-amber-100"
                }`}
                title="Lire la dernière réponse de l'IA à haute voix"
              >
                {speakingMsgId === lastAssistantMsg.id ? (
                  <Square className="w-3.5 h-3.5" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5" />
                )}
                {speakingMsgId === lastAssistantMsg.id
                  ? "Arrêter la lecture"
                  : "Écouter (haute voix)"}
              </button>
            )}
            <select
              value={matiere}
              onChange={(e) => setMatiere(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-xs font-medium"
            >
              {SUBJECTS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Messages stream */}
        <div className="flex-1 p-5 space-y-4 overflow-y-auto max-h-[460px]">
          {messages.length === 0 && (
            <div className="py-10 max-w-lg mx-auto text-center space-y-3">
              <h3 className="font-display text-xl font-semibold">
                Bonjour {user.prenom}, comment puis-je vous aider aujourd'hui ?
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Écrivez votre question, dictez avec le micro, lancez une discussion vocale directe ou envoyez une photo d'exercice pour votre classe de {user.classe}.
              </p>
              <div className="flex flex-wrap justify-center gap-2 pt-2">
                {[
                  "Explique-moi la leçon du jour simplement",
                  "Donne-moi un exercice corrigé adapté à ma classe",
                  "Explique en Wolof comment bien réviser",
                ].map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() =>
                      sendTutorMessage({
                        customText: suggestion,
                        language: suggestion.includes("Wolof") ? "wolof" : "fr",
                      })
                    }
                    className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}
            >
              <div
                className={`max-w-[85%] rounded-xl px-4 py-3 text-sm leading-relaxed ${
                  m.role === "user"
                    ? "bg-sky-600 text-white whitespace-pre-wrap"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700"
                }`}
              >
                {m.attachment_name && (
                  <div className="text-xs opacity-80 mb-1.5 font-medium">
                    Pièce jointe : {m.attachment_name}
                  </div>
                )}
                {m.role === "user" ? (
                  m.content
                ) : m.generatingImage ? (
                  <div className="inline-flex items-center gap-2 text-sky-700 dark:text-sky-300 font-medium">
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    <span>{m.content || "Création de l'image en cours..."}</span>
                  </div>
                ) : m.generatingVideo ? (
                  <div className="inline-flex items-center gap-2 text-sky-700 dark:text-sky-300 font-medium">
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    <span>{m.content || "Création de la vidéo en cours..."}</span>
                  </div>
                ) : m.generatingVoice ? (
                  <div className="inline-flex items-center gap-2 text-sky-700 dark:text-sky-300 font-medium">
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    <span>Génération vocale en cours...</span>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {m.content ? (
                      <MathText text={m.content} />
                    ) : sending ? (
                      "Réflexion en cours..."
                    ) : (
                      ""
                    )}
                    {m.generated_image_url && (
                      <div className="space-y-2.5">
                        <img
                          src={m.generated_image_url}
                          alt="Illustration créée avec Jäng AI"
                          onClick={() => downloadGeneratedImage(m.generated_image_url!)}
                          title="Cliquer pour télécharger l'image"
                          className="max-w-full max-h-80 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer hover:opacity-95 transition-opacity"
                        />
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            disabled={sending}
                            onClick={() => {
                              setDerniereImageUrl(m.generated_image_url!);
                              sendTutorMessage({
                                customText:
                                  "Reproduis cette image en créant une nouvelle variante soignée.",
                                customImageDataUrl: m.generated_image_url!,
                                customAttachmentName: "image_a_reproduire.png",
                              });
                            }}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium transition-colors"
                          >
                            <RefreshCw className="w-3.5 h-3.5 text-sky-600" />
                            Reproduire
                          </button>
                          <button
                            type="button"
                            disabled={sending}
                            onClick={() => {
                              setEditTargetImage(m.generated_image_url!);
                              setDerniereImageUrl(m.generated_image_url!);
                              setInput("Modifie cette image pour ");
                              composerTextareaRef.current?.focus();
                            }}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5 text-sky-600" />
                            Modifier
                          </button>
                          <button
                            type="button"
                            onClick={() => downloadGeneratedImage(m.generated_image_url!)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium transition-colors"
                          >
                            <Download className="w-3.5 h-3.5" />
                            Télécharger
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              shareMediaItem(
                                m.id,
                                m.content || "Image créée avec Jäng AI",
                                m.generated_image_url
                              )
                            }
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium transition-colors"
                          >
                            {sharedId === m.id ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Share2 className="w-3.5 h-3.5 text-sky-600" />
                            )}
                            {sharedId === m.id ? "Partagé !" : "Partager"}
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteMessageItem(m.id)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-red-200 dark:border-red-900/60 bg-white dark:bg-slate-900 hover:bg-red-50 dark:hover:bg-red-950/40 text-red-600 dark:text-red-400 text-xs font-medium transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Supprimer
                          </button>
                        </div>
                      </div>
                    )}
                    {m.media_creation_id && m.video_status === "rendering" && !m.generated_video_url && (
                      <div className="flex items-center gap-2.5 rounded-lg border border-sky-200 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/40 px-3 py-2.5 text-xs text-sky-800 dark:text-sky-200">
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                        <span>Création de la vidéo en cours...</span>
                      </div>
                    )}
                    {m.generated_video_url && (
                      <SyncedVideoPlayer
                        videoUrl={m.generated_video_url}
                        videoClips={m.generated_video_clips}
                        audioUrl={m.generated_audio_url}
                        shared={sharedId === m.id}
                        onShare={() =>
                          shareMediaItem(
                            m.id,
                            m.content || "Vidéo créée avec Jäng AI",
                            m.generated_video_url
                          )
                        }
                        onDelete={() => deleteMessageItem(m.id)}
                      />
                    )}
                    {m.generated_audio_url && !m.generated_video_url && (
                      <div className="space-y-2 pt-1">
                        <audio
                          controls
                          src={m.generated_audio_url}
                          className="w-full max-w-md"
                        />
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              downloadMediaAsset(
                                m.generated_audio_url!,
                                `jang-ai-vocal-${Date.now()}.wav`
                              )
                            }
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium transition-colors"
                          >
                            <Download className="w-3.5 h-3.5" />
                            Télécharger
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              shareMediaItem(
                                m.id,
                                m.content || "Message vocal Jäng AI",
                                m.generated_audio_url
                              )
                            }
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium transition-colors"
                          >
                            {sharedId === m.id ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Share2 className="w-3.5 h-3.5 text-sky-600" />
                            )}
                            {sharedId === m.id ? "Partagé !" : "Partager"}
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteMessageItem(m.id)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-red-200 dark:border-red-900/60 bg-white dark:bg-slate-900 hover:bg-red-50 dark:hover:bg-red-950/40 text-red-600 dark:text-red-400 text-xs font-medium transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Supprimer
                          </button>
                        </div>
                      </div>
                    )}
                    {m.web_sources && m.web_sources.length > 0 && (
                      <div className="pt-2 border-t border-slate-200/80 dark:border-slate-700/80 space-y-1.5">
                        <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          Sources web consultées :
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {m.web_sources
                            .filter((src) => src.uri.startsWith("https://"))
                            .map((src, idx) => (
                              <a
                                key={`${src.uri}-${idx}`}
                                href={src.uri}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-slate-800 transition-colors max-w-[240px]"
                              >
                                <ExternalLink className="w-3 h-3 shrink-0" />
                                <span className="truncate">{src.title}</span>
                              </a>
                            ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {m.role === "assistant" &&
                m.content &&
                !m.generatingImage &&
                !m.generatingVideo &&
                !m.generatingVoice && (
                <div className="flex flex-wrap items-center gap-1.5 mt-2">
                  {/* Écouter = Lire à haute voix */}
                  <button
                    type="button"
                    onClick={() => speakReply(m.id, m.content)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors ${
                      speakingMsgId === m.id
                        ? "bg-amber-600 text-white border-amber-600"
                        : "border-amber-600/30 bg-amber-50/70 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 hover:bg-amber-100"
                    }`}
                  >
                    {speakingMsgId === m.id ? (
                      <Square className="w-3.5 h-3.5" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5" />
                    )}
                    {speakingMsgId === m.id ? "Stop lecture" : "Écouter"}
                  </button>

                  {/* Copier */}
                  <button
                    type="button"
                    onClick={() => copyMessage(m.id, m.content)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-slate-600 dark:text-slate-300 hover:text-sky-600 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    {copiedId === m.id ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copiedId === m.id ? "Copié !" : "Copier"}
                  </button>

                  {/* Partager */}
                  <button
                    type="button"
                    onClick={() => shareMessage(m.id, m.content)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-slate-600 dark:text-slate-300 hover:text-sky-600 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    {sharedId === m.id ? "Prêt à partager !" : "Partager"}
                  </button>

                  <button
                    type="button"
                    disabled={sending}
                    onClick={() =>
                      sendTutorMessage({
                        customText: "Explique cette dernière notion encore plus simplement.",
                        modeAction: "plus_simple",
                      })
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-slate-600 dark:text-slate-300 hover:text-sky-600 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <HelpCircle className="w-3.5 h-3.5" />
                    Plus simple
                  </button>
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() =>
                      sendTutorMessage({
                        customText: "Donne-moi un exemple concret étape par étape.",
                        modeAction: "exemple",
                      })
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-slate-600 dark:text-slate-300 hover:text-sky-600 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Lightbulb className="w-3.5 h-3.5" />
                    Un exemple
                  </button>
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() =>
                      sendTutorMessage({
                        customText: "Explique-moi cela en Wolof simplement.",
                        language: "wolof",
                      })
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-slate-600 dark:text-slate-300 hover:text-sky-600 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Languages className="w-3.5 h-3.5" />
                    En Wolof
                  </button>
                </div>
              )}
            </div>
          ))}
          <div ref={bottomRef} />
        </div>

        {voiceBanner && (
          <div className="mx-5 mb-2 rounded-lg border border-amber-200 bg-amber-50 dark:border-amber-900/60 dark:bg-amber-950/40 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200">
            {voiceBanner}
          </div>
        )}

        {error && (
          <div className="mx-5 mb-2 rounded-lg border border-red-200 bg-red-50 dark:border-red-900/60 dark:bg-red-950/40 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {/* Composer : Import image (📎), Dictée vocale, Caméra, Mode vocal */}
        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <DocumentPicker attached={attached} onAttach={handleAttachUpdate} />

          {editTargetImage && (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-sky-200 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/40 px-3 py-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <img
                  src={editTargetImage}
                  alt="Image à modifier"
                  className="w-9 h-9 rounded object-cover border border-sky-300 dark:border-sky-700 shrink-0"
                />
                <span className="text-sky-900 dark:text-sky-200 truncate">
                  Image sélectionnée pour modification — décrivez les changements voulus
                </span>
              </div>
              <button
                type="button"
                onClick={() => setEditTargetImage(null)}
                className="p-1 text-slate-500 hover:text-red-600 shrink-0"
                aria-label="Annuler la modification d'image"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {showDictationWindow ? (
            <LiveDictationWindow
              onCancel={() => setShowDictationWindow(false)}
              onComplete={handleDictationComplete}
            />
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendTutorMessage();
              }}
              className="flex flex-wrap sm:flex-nowrap items-end gap-2"
            >
              <input
                ref={imageUploadInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="hidden"
                onChange={handleQuickImageSelect}
              />

              {/* Bouton trombone 📎 : envoyer directement une image depuis l'appareil */}
              <button
                type="button"
                disabled={sending}
                onClick={() => imageUploadInputRef.current?.click()}
                className="w-11 h-11 rounded-full border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center shrink-0 transition-colors"
                title="Envoyer une image depuis votre appareil"
                aria-label="Envoyer une image"
              >
                <Paperclip className="w-4 h-4 text-sky-600" />
              </button>

              <textarea
                ref={composerTextareaRef}
                rows={2}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Écrivez votre question, joignez une image, dictez ou demandez un audio/vidéo/code..."
                className="flex-1 min-w-[200px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm resize-none"
              />

              {/* 1. Petite icône Caméra (ouvre la caméra en direct pour que l'IA voie et réponde) */}
              <button
                type="button"
                disabled={sending}
                onClick={() => {
                  playbackRef.current?.stop();
                  setSpeakingMsgId(null);
                  setShowCameraModal(true);
                }}
                className="w-11 h-11 rounded-full border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center shrink-0 transition-colors"
                title="Caméra en direct : montrer un cahier ou exercice à l'IA"
              >
                <Camera className="w-4 h-4 text-sky-600" />
              </button>

              {/* 2. Dictée vocale (ouvre la fenêtre de transcription en direct) */}
              <button
                type="button"
                disabled={sending}
                onClick={() => {
                  playbackRef.current?.stop();
                  setSpeakingMsgId(null);
                  setShowDictationWindow(true);
                }}
                className="w-11 h-11 rounded-full border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center shrink-0 transition-colors"
                title="Dictée vocale : parler et voir le texte en direct avant d'envoyer"
              >
                <Mic className="w-4 h-4 text-sky-600" />
              </button>

              {/* 3. Mode vocal interactif (Sphère vocale : discussion orale fluide sans texte affiché) */}
              <button
                type="button"
                disabled={sending}
                onClick={openVoiceMode}
                className="w-11 h-11 rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:opacity-90 inline-flex items-center justify-center shrink-0 transition-opacity shadow-sm"
                title="Mode vocal : discuter à voix haute avec l'IA (historique retranscrit après coup)"
              >
                <AudioLines className="w-4 h-4" />
              </button>

              <button
                type="submit"
                disabled={sending}
                className="px-4 py-3 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium inline-flex items-center gap-2 transition-colors disabled:opacity-50 shrink-0"
              >
                <Send className="w-4 h-4" />
                Envoyer
              </button>
            </form>
          )}
        </div>
      </div>

      {showVoiceModal && (
        <VoiceConversationModal
          conversationId={activeConvId}
          matiere={matiere}
          studentName={user.prenom}
          classe={user.classe}
          onConversationSync={(convId) => {
            setActiveConvId(convId);
            selectConversation(convId);
            loadConversations();
          }}
          onClose={(finalConvId) => {
            setShowVoiceModal(false);
            const targetId = finalConvId ?? activeConvId;
            if (targetId) {
              setActiveConvId(targetId);
              selectConversation(targetId);
            }
            loadConversations();
          }}
        />
      )}

      {showCameraModal && (
        <LiveCameraQuickModal
          onClose={() => setShowCameraModal(false)}
          onCaptureAndAsk={(imageDataUrl, question) => {
            setShowCameraModal(false);
            sendTutorMessage({
              customText: question,
              customImageDataUrl: imageDataUrl,
              customAttachmentName: `camera_direct_${Date.now()}.jpg`,
            });
          }}
        />
      )}
    </div>
  );
};

// ==========================================
// 2. EXERCICES ET DEVOIRS (2 OPTIONS STRICTES)
// ==========================================

export const ExercisesSpace: React.FC<{ user: UserProfile }> = ({ user }) => {
  const [exercises, setExercises] = useState<ExerciseWork[]>([]);
  const [activeEx, setActiveEx] = useState<ExerciseWork | null>(null);
  const [matiere, setMatiere] = useState("Mathématiques");
  const [title, setTitle] = useState("");
  const [promptText, setPromptText] = useState("");
  const [attached, setAttached] = useState<AttachedDocumentPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Workspace controls for Option 1 ("Je vais essayer")
  const [viewMode, setViewMode] = useState<"single" | "all">("single");
  const [qIndex, setQIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [showCalc, setShowCalc] = useState(false);
  const [calcExpr, setCalcExpr] = useState("");
  const [calcResult, setCalcResult] = useState("");
  const [savingDraft, setSavingDraft] = useState(false);
  const [voiceBanner, setVoiceBanner] = useState("");

  useEffect(() => {
    loadHistory();
  }, []);

  async function loadHistory() {
    try {
      const data = await apiFetch<{ exercises: ExerciseWork[] }>("/api/exercises");
      setExercises(data.exercises);
    } catch {
      // ignore
    }
  }

  async function startOption(mode: "essayer" | "comprendre", language: "fr" | "wolof" = "fr") {
    const combinedPrompt = [promptText.trim(), attached?.extractedText?.trim()]
      .filter(Boolean)
      .join("\n\n");
    if (!combinedPrompt && !attached?.imageDataUrl) {
      setError("Écrivez l'énoncé ou importez une photo/PDF de votre exercice.");
      return;
    }

    setError("");
    setLoading(true);
    try {
      const data = await apiFetch<{ exercise: ExerciseWork }>("/api/exercises/analyze", {
        method: "POST",
        body: JSON.stringify({
          title: title.trim() || `Exercice — ${matiere}`,
          matiere,
          promptText: combinedPrompt,
          imageDataUrl: attached?.imageDataUrl,
          mode,
          language,
        }),
      });
      setActiveEx(data.exercise);
      setAnswers(data.exercise.answers || {});
      setQIndex(0);
      loadHistory();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Erreur lors de l'analyse.");
    } finally {
      setLoading(false);
    }
  }

  function updateAnswer(qId: string, val: string) {
    const next = { ...answers, [qId]: val };
    setAnswers(next);
    if (activeEx) {
      setSavingDraft(true);
      apiFetch(`/api/exercises/${activeEx.id}/draft`, {
        method: "PUT",
        body: JSON.stringify({ answers: next }),
      })
        .catch(() => {})
        .finally(() => setSavingDraft(false));
    }
  }

  async function submitForCorrection() {
    if (!activeEx) return;
    setLoading(true);
    setError("");
    try {
      const res = await apiFetch<{
        correction: ExerciseWork["correction"];
        score: number;
        maxScore: number;
      }>(`/api/exercises/${activeEx.id}/submit`, {
        method: "POST",
        body: JSON.stringify({ answers }),
      });
      setActiveEx({
        ...activeEx,
        answers,
        correction: res.correction,
        score: res.score,
        max_score: res.maxScore,
        status: "corrige",
      });
      loadHistory();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Erreur lors de la correction.");
    } finally {
      setLoading(false);
    }
  }

  function evaluateCalc() {
    try {
      const sanitized = calcExpr.replace(/[^0-9+\-*/().%\s]/g, "");
      if (!sanitized) return;
      const fn = new Function(`return (${sanitized})`);
      const val = fn();
      setCalcResult(String(val));
    } catch {
      setCalcResult("Erreur de calcul");
    }
  }

  const [isSpeakingEx, setIsSpeakingEx] = useState(false);
  const exPlaybackRef = useRef<PlaybackHandle | null>(null);

  async function speakText(text: string) {
    if (isSpeakingEx) {
      exPlaybackRef.current?.stop();
      exPlaybackRef.current = null;
      setIsSpeakingEx(false);
      return;
    }
    setVoiceBanner("");
    setIsSpeakingEx(true);
    exPlaybackRef.current = await playReadAloud(text, {
      onEnd: () => setIsSpeakingEx(false),
      onError: (msg) => {
        setIsSpeakingEx(false);
        setVoiceBanner(msg);
      },
    });
  }

  return (
    <div className="space-y-6">
      {!activeEx ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
            <div>
              <h2 className="font-display text-xl font-bold">Nouvel exercice ou devoir</h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Importez une photo, un PDF, un document Word ou collez votre énoncé, puis choisissez comment travailler.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Matière</label>
                <select
                  value={matiere}
                  onChange={(e) => setMatiere(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                >
                  {SUBJECTS.filter((s) => s !== "Général").map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Titre du devoir (optionnel)</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="ex. Devoir de géométrie n°2"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Énoncé de l'exercice</label>
              <textarea
                rows={4}
                value={promptText}
                onChange={(e) => setPromptText(e.target.value)}
                placeholder="Saisissez ou collez ici les questions de votre exercice..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm"
              />
            </div>

            <DocumentPicker attached={attached} onAttach={setAttached} />

            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 dark:border-red-900/60 dark:bg-red-950/40 px-4 py-2.5 text-xs text-red-700 dark:text-red-300">
                {error}
              </div>
            )}

            {/* Exact 2 options requested */}
            <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
              <p className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-3">
                Choisissez votre parcours d'apprentissage ({user.classe}) :
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => startOption("essayer")}
                  className="p-4 rounded-xl border border-sky-600 bg-sky-600 hover:bg-sky-700 text-white text-left transition-colors disabled:opacity-60"
                >
                  <div className="font-display font-semibold text-base">Je vais essayer</div>
                  <div className="text-xs text-sky-100 mt-1">
                    Répondez vous-même question par question, puis faites corriger votre copie.
                  </div>
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => startOption("comprendre")}
                  className="p-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-left transition-colors disabled:opacity-60"
                >
                  <div className="font-display font-semibold text-base">Je souhaite comprendre</div>
                  <div className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                    Explication complète de la consigne, des notions, étapes et méthode.
                  </div>
                </button>
              </div>
            </div>
          </div>

          {/* Past exercises */}
          <div className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h3 className="font-display text-base font-semibold">Mes travaux récents</h3>
            {exercises.length === 0 ? (
              <p className="text-xs text-slate-500">Aucun travail enregistré pour l'instant.</p>
            ) : (
              <div className="space-y-2 max-h-[440px] overflow-y-auto">
                {exercises.map((ex) => (
                  <button
                    key={ex.id}
                    type="button"
                    onClick={() => {
                      setActiveEx(ex);
                      setAnswers(ex.answers || {});
                      setQIndex(0);
                    }}
                    className="w-full text-left p-3 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                  >
                    <div className="text-sm font-medium truncate">{ex.title}</div>
                    <div className="text-xs text-slate-500 flex items-center gap-2 mt-1 tabular-nums">
                      <span>{ex.matiere}</span>
                      <span>·</span>
                      <span>{ex.mode === "essayer" ? "Essai" : "Explication"}</span>
                      {ex.score !== null && (
                        <>
                          <span>·</span>
                          <span className="font-medium text-sky-600">
                            {ex.score}/{ex.max_score}
                          </span>
                        </>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div>
              <button
                type="button"
                onClick={() => setActiveEx(null)}
                className="text-xs text-sky-600 hover:underline mb-1 inline-flex items-center gap-1"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Retour aux exercices
              </button>
              <h2 className="font-display text-xl font-bold">{activeEx.title}</h2>
              <p className="text-xs text-slate-500">
                {activeEx.matiere} · {activeEx.classe} ·{" "}
                {activeEx.mode === "essayer" ? "Mode Je vais essayer" : "Mode Je souhaite comprendre"}
                {savingDraft ? " · Sauvegarde automatique..." : ""}
              </p>
            </div>

            {activeEx.mode === "essayer" && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowCalc(!showCalc)}
                  className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 inline-flex items-center gap-1.5"
                >
                  <Calculator className="w-3.5 h-3.5 text-sky-600" />
                  Calculatrice
                </button>
                <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setViewMode("single")}
                    className={`px-2.5 py-1 text-xs rounded-md ${
                      viewMode === "single" ? "bg-white dark:bg-slate-700 font-medium shadow-sm" : ""
                    }`}
                  >
                    Une par une
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode("all")}
                    className={`px-2.5 py-1 text-xs rounded-md ${
                      viewMode === "all" ? "bg-white dark:bg-slate-700 font-medium shadow-sm" : ""
                    }`}
                  >
                    Toutes
                  </button>
                </div>
              </div>
            )}
          </div>

          {showCalc && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={calcExpr}
                onChange={(e) => setCalcExpr(e.target.value)}
                placeholder="ex. (12.5 * 4) / 2"
                className="flex-1 min-w-[200px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-sm font-mono-tabular"
              />
              <button
                type="button"
                onClick={evaluateCalc}
                className="px-3 py-1.5 rounded-md bg-sky-600 text-white text-xs font-medium"
              >
                Calculer
              </button>
              {calcResult && (
                <span className="text-sm font-mono-tabular font-semibold px-2">= {calcResult}</span>
              )}
            </div>
          )}

          {voiceBanner && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 dark:border-amber-900/60 dark:bg-amber-950/40 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-200">
              {voiceBanner}
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 dark:border-red-900/60 dark:bg-red-950/40 px-4 py-2.5 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {activeEx.mode === "comprendre" ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => speakText(activeEx.explanation_text)}
                  className={`px-3 py-2 text-xs font-medium rounded-lg border inline-flex items-center gap-1.5 ${
                    isSpeakingEx
                      ? "bg-amber-600 text-white border-amber-600"
                      : "border-slate-300 dark:border-slate-700"
                  }`}
                >
                  {isSpeakingEx ? (
                    <Square className="w-3.5 h-3.5" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5 text-sky-600" />
                  )}
                  {isSpeakingEx ? "Arrêter la lecture" : "Écouter l'explication"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPromptText(activeEx.prompt_text);
                    startOption("comprendre", "wolof");
                  }}
                  className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 inline-flex items-center gap-1.5"
                >
                  <Languages className="w-3.5 h-3.5 text-sky-600" />
                  Expliquer en Wolof
                </button>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-5 text-sm leading-relaxed">
                <MathText text={activeEx.explanation_text} />
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              {activeEx.questions.length > 0 && (
                <>
                  {(viewMode === "single"
                    ? [activeEx.questions[qIndex]].filter(Boolean)
                    : activeEx.questions
                  ).map((q, idx) => {
                    const realIdx = viewMode === "single" ? qIndex : idx;
                    return (
                      <div
                        key={q.id}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
                      >
                        <div className="text-xs font-medium text-slate-500 tabular-nums">
                          Question {realIdx + 1} sur {activeEx.questions.length}
                        </div>
                        <MathText text={q.prompt} className="text-sm font-medium" />
                        {q.hint && (
                          <MathText
                            text={`Indice : ${q.hint}`}
                            className="text-xs text-amber-700 dark:text-amber-300"
                          />
                        )}
                        <textarea
                          rows={3}
                          value={answers[q.id] || ""}
                          onChange={(e) => updateAnswer(q.id, e.target.value)}
                          placeholder="Écrivez votre réponse ici..."
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm"
                        />
                      </div>
                    );
                  })}

                  {viewMode === "single" && activeEx.questions.length > 1 && (
                    <div className="flex items-center justify-between">
                      <button
                        type="button"
                        disabled={qIndex === 0}
                        onClick={() => setQIndex((i) => Math.max(0, i - 1))}
                        className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-40 inline-flex items-center gap-1"
                      >
                        <ChevronLeft className="w-4 h-4" />
                        Question précédente
                      </button>
                      <button
                        type="button"
                        disabled={qIndex >= activeEx.questions.length - 1}
                        onClick={() =>
                          setQIndex((i) => Math.min(activeEx.questions.length - 1, i + 1))
                        }
                        className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-40 inline-flex items-center gap-1"
                      >
                        Question suivante
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  )}

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={loading}
                      onClick={submitForCorrection}
                      className="px-5 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium transition-colors disabled:opacity-60"
                    >
                      {loading ? "Correction en cours..." : "Terminé, corriger mon travail"}
                    </button>
                  </div>
                </>
              )}

              {/* Correction details */}
              {activeEx.status === "corrige" && activeEx.correction && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display text-lg font-bold inline-flex items-center gap-2">
                      <BookOpen className="w-5 h-5 text-sky-600" />
                      Correction détaillée
                    </h3>
                    {activeEx.score !== null && (
                      <div className="text-lg font-mono-tabular font-bold text-sky-600">
                        Note : {activeEx.score} / {activeEx.max_score}
                      </div>
                    )}
                  </div>
                  {activeEx.correction.bareme && (
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      {activeEx.correction.bareme}
                    </p>
                  )}
                  {activeEx.correction.feedbackGeneral && (
                    <MathText
                      text={activeEx.correction.feedbackGeneral}
                      className="text-sm"
                    />
                  )}
                  <div className="space-y-3">
                    {(activeEx.correction.items || []).map((item) => (
                      <div
                        key={item.id}
                        className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 text-sm space-y-1.5"
                      >
                        <div className="flex items-center gap-2 font-medium">
                          {item.isCorrect ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          ) : (
                            <XCircle className="w-4 h-4 text-red-600 shrink-0" />
                          )}
                          <span>
                            Question {item.id.toUpperCase()} —{" "}
                            {item.isCorrect ? "Correct" : "À revoir"}
                          </span>
                        </div>
                        <MathText
                          text={item.commentaire}
                          className="text-xs text-slate-700 dark:text-slate-300"
                        />
                        {item.reponseAttendue && (
                          <MathText
                            text={`Réponse attendue : ${item.reponseAttendue}`}
                            className="text-xs text-sky-700 dark:text-sky-300"
                          />
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
