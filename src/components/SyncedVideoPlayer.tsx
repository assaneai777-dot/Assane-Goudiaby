import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, Download, Film, Share2, Trash2, Volume2 } from "lucide-react";

interface SyncedVideoPlayerProps {
  videoUrl: string;
  videoClips?: string[];
  audioUrl?: string;
  filePrefix?: string;
  className?: string;
  onShare?: () => void;
  onDelete?: () => void;
  shared?: boolean;
}

export async function downloadMediaAsset(url: string, filename: string) {
  try {
    let href = url;
    let shouldRevoke = false;
    if (!url.startsWith("data:")) {
      const resp = await fetch(url);
      const blob = await resp.blob();
      href = URL.createObjectURL(blob);
      shouldRevoke = true;
    }
    const a = document.createElement("a");
    a.href = href;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    if (shouldRevoke) {
      setTimeout(() => URL.revokeObjectURL(href), 1500);
    }
  } catch {
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
}

export const SyncedVideoPlayer: React.FC<SyncedVideoPlayerProps> = ({
  videoUrl,
  videoClips,
  audioUrl,
  filePrefix = "jang-ai",
  className = "w-full max-w-md",
  onShare,
  onDelete,
  shared = false,
}) => {
  const clips = useMemo(() => {
    const list = (videoClips && videoClips.length > 0 ? videoClips : [videoUrl]).filter(Boolean);
    return list.length > 0 ? list : [videoUrl];
  }, [videoUrl, videoClips]);

  const [clipIndex, setClipIndex] = useState(0);
  const activeUrl = clips[clipIndex] || clips[0] || videoUrl;
  const isMultiScene = clips.length > 1;

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    setClipIndex(0);
  }, [videoUrl, clips.length]);

  useEffect(() => {
    const video = videoRef.current;
    const audio = audioRef.current;
    if (!video || !audio || !audioUrl) return;

    const handlePlay = () => {
      audio.playbackRate = video.playbackRate;
      audio.play().catch(() => {});
    };

    const handlePause = () => {
      audio.pause();
    };

    const handleSeeked = () => {
      if (!isMultiScene && Number.isFinite(audio.duration) && audio.duration > 0) {
        const target = video.currentTime % audio.duration;
        if (Math.abs(audio.currentTime - target) > 0.25) {
          audio.currentTime = target;
        }
      }
    };

    const handleRateChange = () => {
      audio.playbackRate = video.playbackRate;
    };

    video.addEventListener("play", handlePlay);
    video.addEventListener("pause", handlePause);
    video.addEventListener("seeked", handleSeeked);
    video.addEventListener("ratechange", handleRateChange);

    return () => {
      video.removeEventListener("play", handlePlay);
      video.removeEventListener("pause", handlePause);
      video.removeEventListener("seeked", handleSeeked);
      video.removeEventListener("ratechange", handleRateChange);
    };
  }, [activeUrl, audioUrl, isMultiScene]);

  function handleVideoEnded() {
    if (isMultiScene) {
      const next = (clipIndex + 1) % clips.length;
      setClipIndex(next);
      if (next === 0 && audioRef.current) {
        audioRef.current.currentTime = 0;
      }
      setTimeout(() => {
        videoRef.current?.play().catch(() => {});
      }, 40);
    } else if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
  }

  return (
    <div className="space-y-2">
      <div className="relative inline-block w-full max-w-md">
        <video
          ref={videoRef}
          key={activeUrl}
          controls
          autoPlay
          loop={!isMultiScene}
          playsInline
          onEnded={handleVideoEnded}
          src={activeUrl}
          className={`${className} rounded-lg border border-slate-200 dark:border-slate-700 bg-black`}
        />
        {isMultiScene && (
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="font-medium text-sky-700 dark:text-sky-300">
              Vidéo longue · Scène {clipIndex + 1} / {clips.length}
            </span>
            <div className="flex items-center gap-1">
              {clips.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setClipIndex(idx);
                    setTimeout(() => videoRef.current?.play().catch(() => {}), 40);
                  }}
                  className={`px-2 py-0.5 rounded-md border text-[11px] font-medium transition-colors ${
                    idx === clipIndex
                      ? "bg-sky-600 text-white border-sky-600"
                      : "border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                  }`}
                >
                  Scène {idx + 1}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {audioUrl && (
        <div className="flex flex-col gap-1.5">
          <audio ref={audioRef} src={audioUrl} controls className="w-full max-w-md h-8" />
          <span className="text-[11px] text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
            <Volume2 className="w-3.5 h-3.5 text-sky-600" />
            Voix off synchronisée automatiquement avec la vidéo
          </span>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() =>
            downloadMediaAsset(
              activeUrl,
              `${filePrefix}-video${isMultiScene ? `-scene-${clipIndex + 1}` : ""}-${Date.now()}.mp4`
            )
          }
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium transition-colors"
        >
          <Film className="w-3.5 h-3.5" />
          Télécharger
        </button>

        {audioUrl && (
          <button
            type="button"
            onClick={() => downloadMediaAsset(audioUrl, `${filePrefix}-audio-${Date.now()}.wav`)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-sky-600" />
            Audio
          </button>
        )}

        {onShare && (
          <button
            type="button"
            onClick={onShare}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium transition-colors"
          >
            {shared ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Share2 className="w-3.5 h-3.5 text-sky-600" />
            )}
            {shared ? "Partagé !" : "Partager"}
          </button>
        )}

        {onDelete && (
          <button
            type="button"
            onClick={onDelete}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-red-200 dark:border-red-900/60 bg-white dark:bg-slate-900 hover:bg-red-50 dark:hover:bg-red-950/40 text-red-600 dark:text-red-400 text-xs font-medium transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Supprimer
          </button>
        )}
      </div>
    </div>
  );
};
