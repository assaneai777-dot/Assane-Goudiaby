import React, { useRef, useState } from "react";
import { Camera, FileText, RotateCw, Trash2, Upload } from "lucide-react";
import { getAuthToken } from "../lib/api";

export interface AttachedDocumentPayload {
  filename: string;
  mimeType: string;
  imageDataUrl?: string;
  extractedText?: string;
  pages?: string[];
}

interface DocumentPickerProps {
  onAttach: (doc: AttachedDocumentPayload | null) => void;
  attached: AttachedDocumentPayload | null;
}

export const DocumentPicker: React.FC<DocumentPickerProps> = ({ onAttach, attached }) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [cameraOpen, setCameraOpen] = useState(false);
  const [rotation, setRotation] = useState(0);
  const [selectedPages, setSelectedPages] = useState<number[]>([]);
  const [streamObj, setStreamObj] = useState<MediaStream | null>(null);

  async function processFile(file: File) {
    setError("");
    setUploading(true);
    setRotation(0);
    try {
      const form = new FormData();
      form.append("file", file);
      const token = getAuthToken();
      const resp = await fetch("/api/documents/upload", {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: form,
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Erreur d'importation.");

      const pages: string[] = Array.isArray(data.pages) ? data.pages : [];
      const initialIndices = pages.map((_p, idx) => idx);
      setSelectedPages(initialIndices);

      onAttach({
        filename: data.filename,
        mimeType: data.mimeType,
        imageDataUrl: data.previewDataUrl,
        extractedText: data.extractedText,
        pages,
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Impossible d'importer ce fichier.");
    } finally {
      setUploading(false);
    }
  }

  async function openCamera() {
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      setStreamObj(stream);
      setCameraOpen(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      }, 60);
    } catch {
      setError("Caméra inaccessible. Vous pouvez importer une photo depuis votre appareil.");
    }
  }

  function closeCamera() {
    streamObj?.getTracks().forEach((t) => t.stop());
    setStreamObj(null);
    setCameraOpen(false);
  }

  function capturePhoto() {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
    closeCamera();
    setRotation(0);
    onAttach({
      filename: `photo_devoir_${Date.now()}.jpg`,
      mimeType: "image/jpeg",
      imageDataUrl: dataUrl,
    });
  }

  function rotateImage() {
    if (!attached?.imageDataUrl) return;
    const nextRot = (rotation + 90) % 360;
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = img.height;
      canvas.height = img.width;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((90 * Math.PI) / 180);
      ctx.drawImage(img, -img.width / 2, -img.height / 2);
      const rotatedUrl = canvas.toDataURL("image/jpeg", 0.88);
      setRotation(nextRot);
      onAttach({
        ...attached,
        imageDataUrl: rotatedUrl,
      });
    };
    img.src = attached.imageDataUrl;
  }

  function togglePage(idx: number) {
    if (!attached?.pages) return;
    const next = selectedPages.includes(idx)
      ? selectedPages.filter((i) => i !== idx)
      : [...selectedPages, idx].sort((a, b) => a - b);
    setSelectedPages(next);
    const filteredText = next
      .map((i) => `--- Page ${i + 1} ---\n${attached.pages![i]}`)
      .join("\n\n");
    onAttach({
      ...attached,
      extractedText: filteredText,
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,.pdf,.docx,.txt"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) processFile(f);
            e.target.value = "";
          }}
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
          className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
        >
          <Upload className="w-3.5 h-3.5 text-sky-600" />
          {uploading ? "Lecture du fichier..." : "Importer photo, PDF ou Word"}
        </button>

        <button
          type="button"
          onClick={cameraOpen ? closeCamera : openCamera}
          className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
        >
          <Camera className="w-3.5 h-3.5 text-sky-600" />
          {cameraOpen ? "Fermer la caméra" : "Prendre une photo"}
        </button>
      </div>

      {error && (
        <p className="text-xs text-red-600 dark:text-red-400">{error}</p>
      )}

      {cameraOpen && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-900 p-3 space-y-2">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            className="w-full max-h-64 rounded-lg object-contain bg-black"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={closeCamera}
              className="px-3 py-1.5 text-xs rounded-lg bg-slate-700 text-white"
            >
              Annuler
            </button>
            <button
              type="button"
              onClick={capturePhoto}
              className="px-3 py-1.5 text-xs rounded-lg bg-sky-600 text-white font-medium"
            >
              Capturer la photo
            </button>
          </div>
        </div>
      )}

      {attached && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <FileText className="w-4 h-4 text-sky-600 shrink-0" />
              <span className="text-xs font-medium truncate">{attached.filename}</span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {attached.imageDataUrl && (
                <button
                  type="button"
                  onClick={rotateImage}
                  className="p-1.5 rounded-md hover:bg-slate-200 dark:hover:bg-slate-800 text-xs inline-flex items-center gap-1"
                  title="Pivoter à 90°"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  Pivoter
                </button>
              )}
              <button
                type="button"
                onClick={() => onAttach(null)}
                className="p-1.5 rounded-md hover:bg-red-100 dark:hover:bg-red-950/50 text-red-600"
                title="Supprimer la pièce jointe"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {attached.imageDataUrl && (
            <img
              src={attached.imageDataUrl}
              alt={attached.filename}
              className="max-h-48 rounded-lg object-contain border border-slate-200 dark:border-slate-800"
            />
          )}

          {attached.pages && attached.pages.length > 1 && (
            <div className="space-y-1.5">
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Sélection des pages à envoyer ({selectedPages.length}/{attached.pages.length}) :
              </p>
              <div className="flex flex-wrap gap-1.5">
                {attached.pages.map((_p, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => togglePage(idx)}
                    className={`px-2.5 py-1 text-xs rounded-md font-medium transition-colors ${
                      selectedPages.includes(idx)
                        ? "bg-sky-600 text-white"
                        : "bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    Page {idx + 1}
                  </button>
                ))}
              </div>
            </div>
          )}

          {attached.extractedText && (
            <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-3">
              {attached.extractedText}
            </p>
          )}
        </div>
      )}
    </div>
  );
};
