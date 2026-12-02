import React, { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import {
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Eye,
  EyeOff,
  Loader2,
  Mic,
  Power,
  QrCode,
  RefreshCw,
  Smartphone,
} from "lucide-react";
import { apiFetch } from "../lib/api";
import type { WhatsAppBotConfig } from "../types";

function generateWhatsAppBotScript(config: WhatsAppBotConfig): string {
  const token = config.sessionToken || "jang_ai_session";
  const manualActivation = config.manualActivation ? "true" : "false";
  const voiceEnabled = config.voiceNotesEnabled ? "true" : "false";
  const devEnabled = config.devModeEnabled ? "true" : "false";

  return `// ============================================================
// Bot WhatsApp Officiel — Jäng AI
// Créateur : Assane Moussa Goudiaby (Sénégal)
// Prérequis : npm install @whiskeysockets/baileys qrcode-terminal pino
// ============================================================

import makeWASocket, {
  DisconnectReason,
  downloadMediaMessage,
  useMultiFileAuthState,
} from "@whiskeysockets/baileys";
import qrcode from "qrcode-terminal";
import pino from "pino";

const JANG_SERVER_URL = process.env.JANG_SERVER_URL || "http://localhost:3000";
const BOT_SESSION_TOKEN = "${token}";
const MANUAL_ACTIVATION = ${manualActivation}; // /start et /stop
const VOICE_NOTES_ENABLED = ${voiceEnabled}; // Transcription + réponse vocale FR/Wolof
const DEV_MODE_ENABLED = ${devEnabled}; // Mode Développeur / Code actif

// Discussions actives (par défaut silencieuses si MANUAL_ACTIVATION = true)
const activeChats = new Map();

const SYSTEM_IDENTITY = [
  "Tu es Jäng AI, créé uniquement par Assane Moussa Goudiaby au Sénégal.",
  DEV_MODE_ENABLED
    ? "Tu es expert en programmation dans tous les langages et tu réponds avec du code propre et testé."
    : "",
].filter(Boolean).join(" ");

async function askJangBrain(text, senderId) {
  const res = await fetch(\`\${JANG_SERVER_URL}/api/tutor/chat\`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Bot-Session": BOT_SESSION_TOKEN,
    },
    body: JSON.stringify({
      message: text,
      senderId,
      systemHint: SYSTEM_IDENTITY,
      devMode: DEV_MODE_ENABLED,
    }),
  });
  if (!res.ok) {
    throw new Error("Réponse indisponible pour le moment.");
  }
  const data = await res.json();
  return data.reply || "Je suis prêt à vous aider !";
}

async function transcribeVoiceNote(audioBuffer) {
  const base64 = audioBuffer.toString("base64");
  const res = await fetch(\`\${JANG_SERVER_URL}/api/voice/stt\`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Bot-Session": BOT_SESSION_TOKEN,
    },
    body: JSON.stringify({
      audioBase64: base64,
      mimeType: "audio/ogg",
      languageHint: "fr",
    }),
  });
  const data = await res.json();
  return data.transcript || "";
}

async function synthesizeVoiceReply(text) {
  const res = await fetch(\`\${JANG_SERVER_URL}/api/voice/tts\`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Bot-Session": BOT_SESSION_TOKEN,
    },
    body: JSON.stringify({ text }),
  });
  const data = await res.json();
  if (!data.audioBase64) return null;
  return Buffer.from(data.audioBase64, "base64");
}

async function startJangWhatsAppBot() {
  const { state, saveCreds } = await useMultiFileAuthState("./auth_jang_whatsapp");

  const sock = makeWASocket({
    auth: state,
    logger: pino({ level: "silent" }),
    printQRInTerminal: false,
  });

  sock.ev.on("creds.update", saveCreds);

  sock.ev.on("connection.update", ({ connection, lastDisconnect, qr }) => {
    if (qr) {
      console.log("\\n📱 Scannez ce QR Code avec WhatsApp (Appareils connectés) :");
      qrcode.generate(qr, { small: true });
    }
    if (connection === "open") {
      console.log("✅ Bot WhatsApp Jäng AI connecté et prêt !");
    }
    if (connection === "close") {
      const code = lastDisconnect?.error?.output?.statusCode;
      if (code !== DisconnectReason.loggedOut) {
        startJangWhatsAppBot();
      }
    }
  });

  sock.ev.on("messages.upsert", async ({ messages, type }) => {
    if (type !== "notify") return;

    for (const msg of messages) {
      if (!msg.message || msg.key.fromMe) continue;
      const jid = msg.key.remoteJid;
      if (!jid) continue;

      const textBody = (
        msg.message.conversation ||
        msg.message.extendedTextMessage?.text ||
        ""
      ).trim();

      const lower = textBody.toLowerCase();

      // 1. Commandes d'activation manuelle (/start et /stop)
      if (lower === "/start") {
        activeChats.set(jid, true);
        await sock.sendMessage(jid, {
          text: "👋 Jäng AI activé ! Je suis votre assistant créé par Assane Moussa Goudiaby. Envoyez /stop à tout moment pour me mettre en pause.",
        });
        continue;
      }

      if (lower === "/stop") {
        activeChats.set(jid, false);
        await sock.sendMessage(jid, {
          text: "⏸️ Jäng AI mis en pause sur cette discussion. Envoyez /start quand vous voulez reprendre.",
        });
        continue;
      }

      const isActive = MANUAL_ACTIVATION ? Boolean(activeChats.get(jid)) : true;
      if (!isActive) {
        // Mode silencieux tant que /start n'a pas été envoyé
        continue;
      }

      // 2. Traitement des notes vocales (Français & Wolof)
      const audioMsg = msg.message.audioMessage;
      if (VOICE_NOTES_ENABLED && audioMsg) {
        try {
          const buffer = await downloadMediaMessage(msg, "buffer", {});
          const transcript = await transcribeVoiceNote(buffer);
          if (!transcript) {
            await sock.sendMessage(jid, {
              text: "🎙️ Note vocale reçue, mais je n'ai pas pu la déchiffrer clairement.",
            });
            continue;
          }
          const replyText = await askJangBrain(transcript, jid);
          await sock.sendMessage(jid, { text: \`📝 "\${transcript}"\\n\\n\${replyText}\` });

          const audioReplyBuf = await synthesizeVoiceReply(replyText);
          if (audioReplyBuf) {
            await sock.sendMessage(jid, {
              audio: audioReplyBuf,
              mimetype: "audio/mpeg",
              ptt: true,
            });
          }
        } catch (err) {
          console.error("Erreur audio WhatsApp :", err);
        }
        continue;
      }

      // 3. Messages texte & Mode Développeur / Code
      if (textBody) {
        try {
          const replyText = await askJangBrain(textBody, jid);
          await sock.sendMessage(jid, { text: replyText });
        } catch (err) {
          await sock.sendMessage(jid, {
            text: "⚠️ Service momentanément occupé, réessayez dans un instant.",
          });
        }
      }
    }
  });
}

startJangWhatsAppBot();
`;
}

export const WhatsAppBotPanel: React.FC = () => {
  const [config, setConfig] = useState<WhatsAppBotConfig | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [savingRule, setSavingRule] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);
  const [showScriptPreview, setShowScriptPreview] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    loadConfig();
  }, []);

  useEffect(() => {
    if (!config?.qrPayload) return;
    QRCode.toDataURL(config.qrPayload, {
      width: 220,
      margin: 2,
      color: {
        dark: "#0f172a",
        light: "#ffffff",
      },
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(""));
  }, [config?.qrPayload]);

  async function loadConfig() {
    setLoading(true);
    setError("");
    try {
      const res = await apiFetch<{ config: WhatsAppBotConfig }>("/api/whatsapp/config");
      setConfig(res.config);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Impossible de charger la configuration WhatsApp."
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleRefreshQr() {
    setRefreshing(true);
    setError("");
    try {
      const res = await apiFetch<{ config: WhatsAppBotConfig }>("/api/whatsapp/qr", {
        method: "POST",
      });
      setConfig(res.config);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Impossible d'actualiser le QR Code.");
    } finally {
      setRefreshing(false);
    }
  }

  async function updateConfigField(patch: Partial<WhatsAppBotConfig>) {
    if (!config) return;
    setSavingRule(true);
    setError("");
    try {
      const res = await apiFetch<{ config: WhatsAppBotConfig }>("/api/whatsapp/config", {
        method: "PUT",
        body: JSON.stringify(patch),
      });
      setConfig(res.config);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Erreur de sauvegarde.");
    } finally {
      setSavingRule(false);
    }
  }

  const botScript = useMemo(
    () => (config ? generateWhatsAppBotScript(config) : ""),
    [config]
  );

  async function copyScript() {
    if (!botScript) return;
    try {
      await navigator.clipboard.writeText(botScript);
      setCopiedScript(true);
      setTimeout(() => setCopiedScript(false), 2200);
    } catch {
      setShowScriptPreview(true);
    }
  }

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Smartphone className="w-5 h-5 text-emerald-600" />
            <h3 className="font-display text-lg font-bold">
              Connecter l'IA sur WhatsApp (Mode Bot)
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            Pilotez Jäng AI directement depuis votre WhatsApp : commandes /start & /stop, notes vocales FR/Wolof et mode développeur.
          </p>
        </div>

        {config && (
          <div
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold ${
              config.connected
                ? "border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300"
                : "border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300"
            }`}
          >
            {config.connected ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <QrCode className="w-4 h-4 shrink-0" />
            )}
            <span>{config.connected ? "Connecté" : "En attente de scan"}</span>
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 dark:border-red-900/60 dark:bg-red-950/40 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {loading || !config ? (
        <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin text-sky-600" />
          Chargement du module WhatsApp...
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
          {/* QR Code & Actions */}
          <div className="md:col-span-5 flex flex-col items-center gap-3 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
            <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-sm">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt="QR Code de connexion Bot WhatsApp Jäng AI"
                  className="w-44 h-44 object-contain"
                />
              ) : (
                <div className="w-44 h-44 flex items-center justify-center text-xs text-slate-400">
                  QR indisponible
                </div>
              )}
            </div>

            <div className="text-[11px] text-center text-slate-500 dark:text-slate-400 px-2">
              Ouvrez WhatsApp &gt; Appareils connectés &gt; Connecter un appareil ou utilisez le script Node.js ci-contre.
            </div>

            <div className="w-full flex flex-col gap-2">
              <button
                type="button"
                disabled={refreshing}
                onClick={handleRefreshQr}
                className="w-full py-2 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-sky-600 ${refreshing ? "animate-spin" : ""}`} />
                Actualiser le QR Code
              </button>

              <button
                type="button"
                disabled={savingRule}
                onClick={() => updateConfigField({ connected: !config.connected })}
                className={`w-full py-2 px-3 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
                  config.connected
                    ? "border border-red-200 dark:border-red-900/60 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                    : "bg-emerald-600 hover:bg-emerald-700 text-white"
                }`}
              >
                <Power className="w-3.5 h-3.5" />
                {config.connected ? "Déconnecter la session" : "Marquer comme connecté"}
              </button>
            </div>
          </div>

          {/* Règles actives du Bot & Script */}
          <div className="md:col-span-7 space-y-3.5">
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Règles actives du Bot WhatsApp :
            </div>

            <label className="flex items-start gap-3 p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 cursor-pointer">
              <input
                type="checkbox"
                checked={config.manualActivation}
                disabled={savingRule}
                onChange={(e) => updateConfigField({ manualActivation: e.target.checked })}
                className="mt-0.5 rounded border-slate-300 text-sky-600"
              />
              <div className="space-y-0.5 text-xs">
                <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Power className="w-3.5 h-3.5 text-sky-600" />
                  Activation manuelle (/start & /stop)
                </div>
                <p className="text-slate-600 dark:text-slate-400">
                  Le bot reste silencieux par défaut. Envoyez <span className="font-mono-tabular font-semibold">/start</span> pour l'activer sur une conversation WhatsApp et <span className="font-mono-tabular font-semibold">/stop</span> pour le désactiver.
                </p>
              </div>
            </label>

            <label className="flex items-start gap-3 p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 cursor-pointer">
              <input
                type="checkbox"
                checked={config.voiceNotesEnabled}
                disabled={savingRule}
                onChange={(e) => updateConfigField({ voiceNotesEnabled: e.target.checked })}
                className="mt-0.5 rounded border-slate-300 text-sky-600"
              />
              <div className="space-y-0.5 text-xs">
                <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Mic className="w-3.5 h-3.5 text-sky-600" />
                  Messages vocaux (Transcription & Réponse audio)
                </div>
                <p className="text-slate-600 dark:text-slate-400">
                  Transcrit automatiquement vos notes vocales reçues (Français & Wolof) et renvoie des réponses audio naturelles.
                </p>
              </div>
            </label>

            <label className="flex items-start gap-3 p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 cursor-pointer">
              <input
                type="checkbox"
                checked={config.devModeEnabled}
                disabled={savingRule}
                onChange={(e) => updateConfigField({ devModeEnabled: e.target.checked })}
                className="mt-0.5 rounded border-slate-300 text-sky-600"
              />
              <div className="space-y-0.5 text-xs">
                <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Code2 className="w-3.5 h-3.5 text-sky-600" />
                  Mode Développeur / Code
                </div>
                <p className="text-slate-600 dark:text-slate-400">
                  Capable d'écrire, déboguer et envoyer du code propre dans tous les langages directement sur WhatsApp.
                </p>
              </div>
            </label>

            <div className="pt-1 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={copyScript}
                className="flex-1 py-2.5 px-4 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors"
              >
                {copiedScript ? (
                  <>
                    <Check className="w-4 h-4" />
                    Script Bot WhatsApp copié !
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    Copier le script Bot WhatsApp
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setShowScriptPreview((v) => !v)}
                className="py-2.5 px-3 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
              >
                {showScriptPreview ? (
                  <>
                    <EyeOff className="w-3.5 h-3.5" />
                    Masquer
                  </>
                ) : (
                  <>
                    <Eye className="w-3.5 h-3.5" />
                    Voir le code
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {showScriptPreview && botScript && (
        <pre className="rounded-xl bg-slate-950 text-slate-100 border border-slate-800 p-4 text-[11px] font-mono-tabular overflow-x-auto max-h-72 leading-relaxed">
          <code>{botScript}</code>
        </pre>
      )}
    </div>
  );
};
