import express from "express";
import { getStore } from "@netlify/blobs";
import multer from "multer";
import crypto from "node:crypto";
import { db } from "./server/db.ts";
import {
  requireIdentity,
  requireAssetIdentity,
  loadProfile,
  saveProfile,
  limitUsage,
  requireAuth,
  requireAuthOrBotSession,
} from "./server/auth.ts";
import {
  seedCurriculumIfEmpty,
  SENEGAL_CLASSES,
  SENEGAL_SERIES,
  SENEGAL_SUBJECTS,
} from "./server/curriculum.ts";
import {
  buildPedagogicalSystemPrompt,
  callGeminiMultimediaToolCheck,
  callGeminiStt,
  callGeminiTts,
  callGeminiWebSearch,
  callGeminiWebSearchStream,
  callTutor,
  callTutorStream,
  getPublicServiceStatus,
  shouldCheckMultimediaTool,
  shouldUseWebSearch,
  type TutorMessage,
} from "./server/aiRouter.ts";
import {
  buildEducationalVideoStoryboard,
  createJson2VideoMovie,
  getJson2VideoMovieStatus,
  getMediaProvidersStatus,
  generateImage,
  IMAGE_ASSET_PATH,
  isAllowedMediaUrl,
  isSafePublicHttpsUrl,
  parseSafeImageDataUrl,
  parseSafeVideoClips,
  parseSafeVideoDataUrl,
} from "./server/mediaRouter.ts";
import {
  generateBinaryDocument,
  parseUploadedDocument,
  type DocumentPayload,
} from "./server/documents.ts";
import {
  analyzeFrenchPoemVersification,
  analyzeReadingTranscript,
  evaluateDictationBaseline,
} from "./server/frenchAndPedagogy.ts";

const app = express();
app.disable("x-powered-by");
app.use((_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
app.use(express.json({ limit: "25mb" }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

app.get("/api/health", async (_req, res) => {
  await db.get("SELECT 1 FROM users LIMIT 1");
  res.json({ status: "ok" });
});

app.get("/api/auth/me", requireIdentity, async (req, res) => {
  res.json({ user: await loadProfile(req.identityId!) });
});

app.post("/api/auth/profile", requireIdentity, saveProfile);

app.patch("/api/profile", requireAuth, async (req, res) => {
  const { classe, serie, theme_pref, lang_pref, nom, prenom } = req.body ?? {};
  if ((classe !== undefined && !SENEGAL_CLASSES.includes(classe)) ||
      (serie !== undefined && serie !== "" && !SENEGAL_SERIES.includes(serie)) ||
      [nom, prenom].some((value) => value !== undefined && (typeof value !== "string" || !value.trim() || value.length > 80))) {
    return res.status(400).json({ error: "Vérifiez les champs du profil." });
  }
  const user = req.user!;
  await db.run(
    `UPDATE users SET
      nom = ?, prenom = ?, classe = ?, serie = ?, theme_pref = ?, lang_pref = ?
     WHERE id = ?`,
    nom ? String(nom).trim() : user.nom,
    prenom ? String(prenom).trim() : user.prenom,
    classe ? String(classe).trim() : user.classe,
    serie !== undefined ? String(serie).trim() : user.serie,
    theme_pref === "dark" || theme_pref === "light" ? theme_pref : user.theme_pref,
    lang_pref === "wolof" || lang_pref === "fr" ? lang_pref : user.lang_pref,
    user.id
  );
  const updated = await db.get(
      "SELECT id, nom, prenom, username, telephone, classe, serie, theme_pref, lang_pref FROM users WHERE id = ?", user.id);
  res.json({ user: updated });
});

// ==========================================
// 2. CURRICULUM & SERVICE STATUS
// ==========================================

app.get("/api/curriculum/meta", requireAuth, (_req, res) => {
  res.json({
    classes: SENEGAL_CLASSES,
    series: SENEGAL_SERIES,
    subjects: SENEGAL_SUBJECTS,
  });
});

app.get("/api/curriculum", requireAuth, async (req, res) => {
  await seedCurriculumIfEmpty();
  const { classe, matiere, search } = req.query;
  const userId = req.user!.id;

  let sql = `
    SELECT c.*, COALESCE(lp.status, 'non_commence') as user_status
    FROM curriculum_items c
    LEFT JOIN lesson_progress lp ON lp.curriculum_id = c.id AND lp.user_id = ?
    WHERE 1=1
  `;
  const params: Array<string | number> = [userId];

  if (classe && String(classe) !== "Toutes") {
    sql += " AND c.classe = ?";
    params.push(String(classe));
  }
  if (matiere && String(matiere) !== "Toutes") {
    sql += " AND c.matiere = ?";
    params.push(String(matiere));
  }
  if (search && String(search).trim()) {
    const q = `%${String(search).trim()}%`;
    sql += " AND (c.lecon ILIKE ? OR c.chapitre ILIKE ? OR c.objectifs ILIKE ?)";
    params.push(q, q, q);
  }
  sql += " ORDER BY c.id ASC";

  const rows = await db.all(sql, ...params) as Array<Record<string, unknown>>;
  res.json({
    items: rows.map((r) => ({
      ...r,
      exercices: JSON.parse(String(r.exercices_json || "[]")),
    })),
  });
});

app.post("/api/curriculum/:id/progress", requireAuth, async (req, res) => {
  const curriculumId = Number(req.params.id);
  const { status } = req.body ?? {};
  const validStatus = status === "termine" ? "termine" : "en_cours";

  await db.run(
    `INSERT INTO lesson_progress (user_id, curriculum_id, status, completed_at)
     VALUES (?, ?, ?, CASE WHEN ? = 'termine' THEN now() ELSE NULL END)
     ON CONFLICT(user_id, curriculum_id) DO UPDATE SET
       status = excluded.status,
       completed_at = excluded.completed_at`, req.user!.id, curriculumId, validStatus, validStatus);

  res.json({ ok: true, status: validStatus });
});

app.get("/api/services/status", requireAuth, async (_req, res) => {
  res.json(await getPublicServiceStatus());
});

// ==========================================
// 3. MON PROFESSEUR IA (CHAT + WOLOF + VISION)
// ==========================================

app.get("/api/conversations", requireAuth, async (req, res) => {
  const rows = await db.all(
      "SELECT id, title, matiere, created_at, updated_at FROM conversations WHERE user_id = ? ORDER BY updated_at DESC", req.user!.id);
  res.json({ conversations: rows });
});

app.get("/api/conversations/:id/messages", requireAuth, async (req, res) => {
  const convId = Number(req.params.id);
  const conv = await db.get("SELECT id, title, matiere FROM conversations WHERE id = ? AND user_id = ?", convId, req.user!.id);
  if (!conv) return res.status(404).json({ error: "Conversation introuvable." });

  const rows = await db.all(
      `SELECT m.id, m.role, m.content, m.wolof_text, m.attachment_name, m.attachment_type,
              m.generated_image_url, m.generated_video_url, m.generated_audio_url,
              m.media_creation_id, m.web_sources_json, m.created_at,
              mc.status as mc_status, mc.result_url as mc_result_url, mc.audio_url as mc_audio_url
       FROM messages m
       LEFT JOIN media_creations mc ON mc.id = m.media_creation_id AND mc.user_id = m.user_id
       WHERE m.conversation_id = ? AND m.user_id = ?
       ORDER BY m.id ASC`, convId, req.user!.id) as Array<Record<string, unknown>>;

  const messages = rows.map((r) => {
    let webSources: Array<{ title: string; uri: string }> = [];
    try {
      const parsed = JSON.parse(String(r.web_sources_json || "[]"));
      if (Array.isArray(parsed)) webSources = parsed;
    } catch {
      webSources = [];
    }
    const rawVideoStr = String(r.mc_result_url || r.generated_video_url || "");
    let videoClips: string[] | undefined;
    let videoUrl = rawVideoStr;
    if (rawVideoStr.startsWith("[")) {
      try {
        const parsedClips = JSON.parse(rawVideoStr);
        if (Array.isArray(parsedClips) && parsedClips.length > 0) {
          videoClips = parsedClips.map((c) => String(c));
          videoUrl = videoClips[0] || "";
        }
      } catch {
        videoClips = undefined;
      }
    } else if (rawVideoStr) {
      videoClips = [rawVideoStr];
    }

    const audioUrl = String(r.mc_audio_url || r.generated_audio_url || "");
    const videoStatus = r.media_creation_id
      ? ((r.mc_status as "rendering" | "done" | "error") || (videoUrl ? "done" : "rendering"))
      : undefined;
    return {
      id: r.id,
      role: r.role,
      content: r.content,
      wolof_text: r.wolof_text,
      attachment_name: r.attachment_name,
      attachment_type: r.attachment_type,
      generated_image_url: r.generated_image_url,
      generated_video_url: videoUrl,
      generated_video_clips: videoClips,
      generated_audio_url: audioUrl || undefined,
      media_creation_id: Number(r.media_creation_id || 0) || undefined,
      video_status: videoStatus,
      web_sources: webSources,
      created_at: r.created_at,
    };
  });

  res.json({ conversation: conv, messages });
});

app.post("/api/tutor/chat", requireAuthOrBotSession, limitUsage, async (req, res) => {
  const {
    conversationId,
    message,
    matiere,
    modeAction,
    language,
    imageDataUrl,
    hasDerniereImage,
    documentText,
    attachmentName,
    attachmentType,
  } = req.body ?? {};

  if (!message && !imageDataUrl && !documentText) {
    return res.status(400).json({ error: "Message ou document requis." });
  }

  const user = req.user!;
  let convId = Number(conversationId || 0);
  if (!convId) {
    const titleText = String(message || attachmentName || "Nouvelle séance")
      .trim()
      .slice(0, 60);
    const created = await db.insert("INSERT INTO conversations (user_id, title, matiere) VALUES (?, ?, ?) RETURNING id", user.id, titleText, String(matiere || "Général"));
    convId = created;
  } else {
    const owns = await db.get("SELECT id FROM conversations WHERE id = ? AND user_id = ?", convId, user.id);
    if (!owns) return res.status(403).json({ error: "Accès refusé à cette conversation." });
  }

  const userDisplayMessage = String(message || "Analyse ce document s'il te plaît.").trim();
  await db.run(
    `INSERT INTO messages (conversation_id, user_id, role, content, attachment_name, attachment_type)
     VALUES (?, ?, 'user', ?, ?, ?)`,
    convId,
    user.id,
    userDisplayMessage,
    String(attachmentName || ""),
    String(attachmentType || "")
  );

  // Build history context (last 8 messages)
  const historyRows = await db.all(
      "SELECT role, content FROM messages WHERE conversation_id = ? AND user_id = ? ORDER BY id DESC LIMIT 8", convId, user.id) as Array<{ role: "user" | "assistant"; content: string }>;
  historyRows.reverse();

  let extra = "";
  if (modeAction === "plus_simple") {
    extra =
      "L'élève trouve l'explication précédente un peu difficile. Réexplique avec des mots beaucoup plus simples, étape par étape, avec un exemple concret de la vie quotidienne au Sénégal.";
  } else if (modeAction === "exemple") {
    extra =
      "Donne un nouvel exemple concret, résolu étape par étape, pour aider l'élève à visualiser la notion.";
  }

  const systemPrompt = buildPedagogicalSystemPrompt({
    classe: user.classe,
    serie: user.serie,
    language: language === "wolof" ? "wolof" : "fr",
    extraInstruction: extra,
  });

  const apiMessages: TutorMessage[] = [{ role: "system", content: systemPrompt }];
  for (let i = 0; i < historyRows.length - 1; i++) {
    apiMessages.push({ role: historyRows[i].role, content: historyRows[i].content });
  }

  const combinedText = documentText
    ? `${userDisplayMessage}\n\n[Contenu extrait du document importé « ${attachmentName || "document"} »] :\n${String(documentText).slice(0, 8000)}`
    : userDisplayMessage;

  if (imageDataUrl && String(imageDataUrl).startsWith("data:image/")) {
    apiMessages.push({
      role: "user",
      content: [
        { type: "text", text: combinedText },
        { type: "image_url", image_url: { url: String(imageDataUrl) } },
      ],
    });
  } else {
    apiMessages.push({ role: "user", content: combinedText });
  }

  if (shouldCheckMultimediaTool(userDisplayMessage, Boolean(hasDerniereImage || imageDataUrl))) {
    const toolRes = await callGeminiMultimediaToolCheck({
      message: userDisplayMessage,
      history: historyRows.slice(0, -1),
      imageDataUrl: imageDataUrl ? String(imageDataUrl) : undefined,
      hasDerniereImage: Boolean(hasDerniereImage || imageDataUrl),
      classe: user.classe,
      serie: user.serie,
      language: language === "wolof" ? "wolof" : "fr",
    });

    if (toolRes.called) {
      const placeholder =
        toolRes.toolName === "gerer_image"
          ? toolRes.assistantIntro || "Création de l'image en cours..."
          : toolRes.toolName === "gerer_video"
          ? toolRes.assistantIntro || "Création de la vidéo en cours..."
          : toolRes.assistantIntro || "Génération vocale en cours...";

      const inserted = await db.insert(
          `INSERT INTO messages (conversation_id, user_id, role, content, wolof_text)
           VALUES (?, ?, 'assistant', ?, '') RETURNING id`, convId, user.id, placeholder);
      await db.run("UPDATE conversations SET updated_at = now() WHERE id = ?", convId);

      const serializedTool =
        toolRes.toolName === "gerer_image"
          ? {
              name: "gerer_image",
              action: toolRes.action,
              prompt_image: toolRes.promptImage,
              utiliser_derniere_image: toolRes.utiliserDerniereImage,
            }
          : toolRes.toolName === "gerer_video"
          ? {
              name: "gerer_video",
              prompt_video: toolRes.promptVideo,
              duree: toolRes.duree,
              texte_voix_off: toolRes.texteVoixOff,
              langue_voix: toolRes.langueVoix,
              style_voix: toolRes.styleVoix,
              topic_original: toolRes.topicOriginal,
            }
          : {
              name: "gerer_voix",
              texte: toolRes.texte,
              langue: toolRes.langue,
              style_voix: toolRes.styleVoix,
            };

      return res.json({
        conversationId: convId,
        messageId: inserted,
        reply: placeholder,
        language: language === "wolof" ? "wolof" : "fr",
        toolCall: serializedTool,
      });
    }
  }

  if (!imageDataUrl && !documentText && shouldUseWebSearch(userDisplayMessage, historyRows.slice(0, -1))) {
    const webRes = await callGeminiWebSearch({
      message: userDisplayMessage,
      history: historyRows.slice(0, -1),
      classe: user.classe,
      serie: user.serie,
      language: language === "wolof" ? "wolof" : "fr",
    });
    if (webRes.ok && webRes.text) {
      await db.run(
        `INSERT INTO messages (conversation_id, user_id, role, content, wolof_text, web_sources_json)
         VALUES (?, ?, 'assistant', ?, ?, ?)`,
        convId,
        user.id,
        webRes.text,
        language === "wolof" ? webRes.text : "",
        JSON.stringify(webRes.sources)
      );
      await db.run("UPDATE conversations SET updated_at = now() WHERE id = ?", convId);
      return res.json({
        conversationId: convId,
        reply: webRes.text,
        webSources: webRes.sources,
        language: language === "wolof" ? "wolof" : "fr",
      });
    }
  }

  const aiResp = await callTutor({
    messages: apiMessages,
    hasImage: Boolean(imageDataUrl),
  });

  if (!aiResp.ok) {
    return res.status(aiResp.rateLimited ? 429 : 503).json({
      conversationId: convId,
      error: aiResp.unavailableReason,
    });
  }

  const replyText = aiResp.text!;
  await db.run(
    `INSERT INTO messages (conversation_id, user_id, role, content, wolof_text)
     VALUES (?, ?, 'assistant', ?, ?)`, convId, user.id, replyText, language === "wolof" ? replyText : "");

  await db.run("UPDATE conversations SET updated_at = now() WHERE id = ?", convId);

  res.json({
    conversationId: convId,
    reply: replyText,
    language: language === "wolof" ? "wolof" : "fr",
  });
});

app.patch("/api/messages/:id/image", requireAuth, async (req, res) => {
  const msgId = Number(req.params.id);
  const { imageUrl, content } = req.body ?? {};
  const cleanUrl = String(imageUrl ?? "").trim();
  const isAllowedUrl = Boolean(IMAGE_ASSET_PATH.test(cleanUrl) || parseSafeImageDataUrl(cleanUrl) || isSafePublicHttpsUrl(cleanUrl));

  if (!msgId || !isAllowedUrl) {
    return res.status(400).json({ error: "URL d'image invalide." });
  }

  const existing = await db.get("SELECT id FROM messages WHERE id = ? AND user_id = ?", msgId, req.user!.id);
  if (!existing) {
    return res.status(404).json({ error: "Message introuvable." });
  }

  if (content && String(content).trim()) {
    await db.run("UPDATE messages SET generated_image_url = ?, content = ? WHERE id = ? AND user_id = ?",
      cleanUrl,
      String(content).trim(),
      msgId,
      req.user!.id
    );
  } else {
    await db.run("UPDATE messages SET generated_image_url = ? WHERE id = ? AND user_id = ?",
      cleanUrl,
      msgId,
      req.user!.id
    );
  }

  res.json({ ok: true });
});

app.patch("/api/messages/:id/video", requireAuth, async (req, res) => {
  const msgId = Number(req.params.id);
  const { videoUrl, videoClips, audioUrl, content } = req.body ?? {};
  const cleanVideoUrl = String(videoUrl ?? "").trim();
  const cleanAudioUrl = String(audioUrl ?? "").trim();
  const validClips = parseSafeVideoClips(videoClips);

  const isValidSingle = Boolean(
    cleanVideoUrl && (parseSafeVideoDataUrl(cleanVideoUrl) || isSafePublicHttpsUrl(cleanVideoUrl))
  );
  if (!msgId || (!isValidSingle && !validClips)) {
    return res.status(400).json({ error: "URL vidéo invalide." });
  }

  if (cleanAudioUrl && !isAllowedMediaUrl(cleanAudioUrl)) {
    return res.status(400).json({ error: "URL audio invalide." });
  }

  const existing = await db.get("SELECT id FROM messages WHERE id = ? AND user_id = ?", msgId, req.user!.id);
  if (!existing) {
    return res.status(404).json({ error: "Message introuvable." });
  }

  const storedVideoValue =
    validClips && validClips.length > 1
      ? JSON.stringify(validClips)
      : validClips
      ? validClips[0]
      : cleanVideoUrl;

  const finalContent =
    content && String(content).trim()
      ? String(content).trim()
      : "🎬 Voici votre vidéo générée :";

  await db.run(
    "UPDATE messages SET generated_video_url = ?, generated_audio_url = ?, content = ? WHERE id = ? AND user_id = ?", storedVideoValue, cleanAudioUrl, finalContent, msgId, req.user!.id);

  res.json({ ok: true });
});

app.patch("/api/messages/:id/audio", requireAuth, async (req, res) => {
  const msgId = Number(req.params.id);
  const { audioUrl, content } = req.body ?? {};
  const cleanAudioUrl = String(audioUrl ?? "").trim();

  if (!msgId || !isAllowedMediaUrl(cleanAudioUrl)) {
    return res.status(400).json({ error: "URL audio invalide." });
  }

  const existing = await db.get("SELECT id FROM messages WHERE id = ? AND user_id = ?", msgId, req.user!.id);
  if (!existing) {
    return res.status(404).json({ error: "Message introuvable." });
  }

  const finalContent =
    content && String(content).trim()
      ? String(content).trim()
      : "🔊 Voici votre message vocal :";

  await db.run(
    "UPDATE messages SET generated_audio_url = ?, content = ? WHERE id = ? AND user_id = ?", cleanAudioUrl, finalContent, msgId, req.user!.id);

  res.json({ ok: true });
});

app.delete("/api/messages/:id", requireAuth, async (req, res) => {
  const msgId = Number(req.params.id);
  if (!msgId) {
    return res.status(400).json({ error: "Identifiant de message invalide." });
  }
  const existing = await db.get("SELECT id FROM messages WHERE id = ? AND user_id = ?", msgId, req.user!.id);
  if (!existing) {
    return res.status(404).json({ error: "Message introuvable." });
  }
  await db.run("DELETE FROM messages WHERE id = ? AND user_id = ?", msgId, req.user!.id);
  res.json({ ok: true });
});

app.post("/api/tutor/chat/stream", requireAuth, limitUsage, async (req, res) => {
  const {
    conversationId,
    message,
    matiere,
    modeAction,
    language,
    voiceMode,
    imageDataUrl,
    hasDerniereImage,
    documentText,
    attachmentName,
    attachmentType,
  } = req.body ?? {};

  if (!message && !imageDataUrl && !documentText) {
    return res.status(400).json({ error: "Message ou document requis." });
  }

  const user = req.user!;
  let convId = Number(conversationId || 0);
  if (!convId) {
    const titleText = String(message || attachmentName || "Nouvelle séance")
      .trim()
      .slice(0, 60);
    const created = await db.insert("INSERT INTO conversations (user_id, title, matiere) VALUES (?, ?, ?) RETURNING id", user.id, titleText, String(matiere || "Général"));
    convId = created;
  } else {
    const owns = await db.get("SELECT id FROM conversations WHERE id = ? AND user_id = ?", convId, user.id);
    if (!owns) return res.status(403).json({ error: "Accès refusé à cette conversation." });
  }

  const userDisplayMessage = String(message || "Analyse ce document s'il te plaît.").trim();
  await db.run(
    `INSERT INTO messages (conversation_id, user_id, role, content, attachment_name, attachment_type)
     VALUES (?, ?, 'user', ?, ?, ?)`,
    convId,
    user.id,
    userDisplayMessage,
    String(attachmentName || ""),
    String(attachmentType || "")
  );

  const historyRows = await db.all(
      "SELECT role, content FROM messages WHERE conversation_id = ? AND user_id = ? ORDER BY id DESC LIMIT 8", convId, user.id) as Array<{ role: "user" | "assistant"; content: string }>;
  historyRows.reverse();

  let extra = "";
  if (modeAction === "plus_simple") {
    extra =
      "L'élève trouve l'explication précédente un peu difficile. Réexplique avec des mots beaucoup plus simples, étape par étape, avec un exemple concret de la vie quotidienne au Sénégal.";
  } else if (modeAction === "exemple") {
    extra =
      "Donne un nouvel exemple concret, résolu étape par étape, pour aider l'élève à visualiser la notion.";
  }

  const systemPrompt = buildPedagogicalSystemPrompt({
    classe: user.classe,
    serie: user.serie,
    language: language === "wolof" ? "wolof" : "fr",
    extraInstruction: extra,
    voiceMode: Boolean(voiceMode),
  });

  const apiMessages: TutorMessage[] = [{ role: "system", content: systemPrompt }];
  for (let i = 0; i < historyRows.length - 1; i++) {
    apiMessages.push({ role: historyRows[i].role, content: historyRows[i].content });
  }

  const combinedText = documentText
    ? `${userDisplayMessage}\n\n[Contenu extrait du document importé « ${attachmentName || "document"} »] :\n${String(documentText).slice(0, 8000)}`
    : userDisplayMessage;

  if (imageDataUrl && String(imageDataUrl).startsWith("data:image/")) {
    apiMessages.push({
      role: "user",
      content: [
        { type: "text", text: combinedText },
        { type: "image_url", image_url: { url: String(imageDataUrl) } },
      ],
    });
  } else {
    apiMessages.push({ role: "user", content: combinedText });
  }

  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");

  const sendEvent = (obj: Record<string, unknown>) => {
    res.write(`data: ${JSON.stringify(obj)}\n\n`);
  };

  sendEvent({ conversationId: convId });

  if (
    !voiceMode &&
    shouldCheckMultimediaTool(userDisplayMessage, Boolean(hasDerniereImage || imageDataUrl))
  ) {
    const toolRes = await callGeminiMultimediaToolCheck({
      message: userDisplayMessage,
      history: historyRows.slice(0, -1),
      imageDataUrl: imageDataUrl ? String(imageDataUrl) : undefined,
      hasDerniereImage: Boolean(hasDerniereImage || imageDataUrl),
      classe: user.classe,
      serie: user.serie,
      language: language === "wolof" ? "wolof" : "fr",
    });

    if (toolRes.called) {
      const placeholder =
        toolRes.toolName === "gerer_image"
          ? toolRes.assistantIntro || "Création de l'image en cours..."
          : toolRes.toolName === "gerer_video"
          ? toolRes.assistantIntro || "Création de la vidéo en cours..."
          : toolRes.assistantIntro || "Génération vocale en cours...";

      const inserted = await db.insert(
          `INSERT INTO messages (conversation_id, user_id, role, content, wolof_text)
           VALUES (?, ?, 'assistant', ?, '') RETURNING id`, convId, user.id, placeholder);
      const messageId = inserted;
      await db.run("UPDATE conversations SET updated_at = now() WHERE id = ?", convId);

      const serializedTool =
        toolRes.toolName === "gerer_image"
          ? {
              name: "gerer_image",
              action: toolRes.action,
              prompt_image: toolRes.promptImage,
              utiliser_derniere_image: toolRes.utiliserDerniereImage,
            }
          : toolRes.toolName === "gerer_video"
          ? {
              name: "gerer_video",
              prompt_video: toolRes.promptVideo,
              duree: toolRes.duree,
              texte_voix_off: toolRes.texteVoixOff,
              langue_voix: toolRes.langueVoix,
              style_voix: toolRes.styleVoix,
              topic_original: toolRes.topicOriginal,
            }
          : {
              name: "gerer_voix",
              texte: toolRes.texte,
              langue: toolRes.langue,
              style_voix: toolRes.styleVoix,
            };

      sendEvent({
        conversationId: convId,
        messageId,
        reply: placeholder,
        toolCall: serializedTool,
        done: true,
      });
      res.end();
      return;
    }
  }

  if (
    !voiceMode &&
    !imageDataUrl &&
    !documentText &&
    shouldUseWebSearch(userDisplayMessage, historyRows.slice(0, -1))
  ) {
    const webRes = await callGeminiWebSearchStream({
      message: userDisplayMessage,
      history: historyRows.slice(0, -1),
      classe: user.classe,
      serie: user.serie,
      language: language === "wolof" ? "wolof" : "fr",
      onChunk: (delta) => {
        sendEvent({ chunk: delta });
      },
    });

    if (webRes.ok && webRes.text) {
      await db.run(
        `INSERT INTO messages (conversation_id, user_id, role, content, wolof_text, web_sources_json)
         VALUES (?, ?, 'assistant', ?, ?, ?)`,
        convId,
        user.id,
        webRes.text,
        language === "wolof" ? webRes.text : "",
        JSON.stringify(webRes.sources)
      );
      await db.run("UPDATE conversations SET updated_at = now() WHERE id = ?", convId);
      sendEvent({
        done: true,
        conversationId: convId,
        reply: webRes.text,
        webSources: webRes.sources,
      });
      res.end();
      return;
    }
  }

  const aiResp = await callTutorStream({
    messages: apiMessages,
    hasImage: Boolean(imageDataUrl),
    maxTokens: voiceMode ? 240 : undefined,
    onChunk: (delta) => {
      sendEvent({ chunk: delta });
    },
  });

  if (!aiResp.ok) {
    sendEvent({ error: aiResp.unavailableReason });
    res.end();
    return;
  }

  const replyText = aiResp.text!;
  await db.run(
    `INSERT INTO messages (conversation_id, user_id, role, content, wolof_text)
     VALUES (?, ?, 'assistant', ?, ?)`, convId, user.id, replyText, language === "wolof" ? replyText : "");

  await db.run("UPDATE conversations SET updated_at = now() WHERE id = ?", convId);

  sendEvent({ done: true, conversationId: convId, reply: replyText });
  res.end();
});

// ==========================================
// 4. DOCUMENT UPLOAD (IMAGES, PDF, DOCX)
// ==========================================

app.post("/api/documents/upload", requireAuth, limitUsage, upload.single("file") as unknown as express.RequestHandler, async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "Aucun fichier reçu." });
    }
    const parsed = await parseUploadedDocument(
      req.file.buffer,
      req.file.mimetype,
      req.file.originalname
    );

    const inserted = await db.insert(
        `INSERT INTO uploaded_documents (
          user_id, filename, mime_type, size_bytes, extracted_text, page_count, preview_data_url
        ) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id`,
        req.user!.id,
        req.file.originalname,
        req.file.mimetype,
        req.file.size,
        parsed.extractedText,
        parsed.pageCount,
        parsed.previewDataUrl ?? ""
      );

    res.json({
      documentId: inserted,
      filename: req.file.originalname,
      mimeType: req.file.mimetype,
      sizeBytes: req.file.size,
      pageCount: parsed.pageCount,
      pages: parsed.pages,
      extractedText: parsed.extractedText,
      previewDataUrl: parsed.previewDataUrl,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Erreur lors de la lecture du document.";
    res.status(400).json({ error: msg });
  }
});

app.get("/api/documents/uploads", requireAuth, async (req, res) => {
  const rows = await db.all(
      "SELECT id, filename, mime_type, size_bytes, page_count, extracted_text, created_at FROM uploaded_documents WHERE user_id = ? ORDER BY id DESC", req.user!.id);
  res.json({ uploads: rows });
});

// ==========================================
// 5. EXERCICES ET DEVOIRS (DEUX OPTIONS STRICTES)
// ==========================================

app.get("/api/exercises", requireAuth, async (req, res) => {
  const rows = await db.all("SELECT * FROM exercises_work WHERE user_id = ? ORDER BY updated_at DESC", req.user!.id) as Array<Record<string, unknown>>;
  res.json({
    exercises: rows.map((r) => ({
      ...r,
      questions: JSON.parse(String(r.questions_json || "[]")),
      answers: JSON.parse(String(r.answers_json || "{}")),
      correction: JSON.parse(String(r.correction_json || "{}")),
    })),
  });
});

app.post("/api/exercises/analyze", requireAuth, limitUsage, async (req, res) => {
  const { title, matiere, promptText, imageDataUrl, mode, language } = req.body ?? {};
  if (!promptText && !imageDataUrl) {
    return res.status(400).json({ error: "Veuillez saisir ou importer un exercice." });
  }
  const chosenMode = mode === "comprendre" ? "comprendre" : "essayer";
  const user = req.user!;

  const systemPrompt = buildPedagogicalSystemPrompt({
    classe: user.classe,
    serie: user.serie,
    language: language === "wolof" ? "wolof" : "fr",
    extraInstruction:
      chosenMode === "essayer"
        ? `L'élève choisit l'option « Je vais essayer ». Décompose le devoir/exercice en questions claires numérotées sans révéler les réponses. Réponds STRICTEMENT en JSON valide : { "title": "...", "questions": [ { "id": "q1", "prompt": "...", "hint": "..." } ] }.`
        : `L'élève choisit l'option « Je souhaite comprendre ». Donne une explication pédagogique complète structurée en : 1. Compréhension de la consigne, 2. Notions nécessaires, 3. Étapes détaillées de résolution, 4. Exemples guidés, 5. Méthode à retenir. Ne donne jamais simplement une réponse brute sans expliquer.`,
  });

  const userContent: TutorMessage["content"] = imageDataUrl
    ? [
        { type: "text", text: String(promptText || "Analyse cet exercice photographié.") },
        { type: "image_url", image_url: { url: String(imageDataUrl) } },
      ]
    : String(promptText);

  const aiResp = await callTutor({
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userContent },
    ],
    hasImage: Boolean(imageDataUrl),
    jsonMode: chosenMode === "essayer",
  });

  if (!aiResp.ok) {
    return res.status(aiResp.rateLimited ? 429 : 503).json({
      error: aiResp.unavailableReason,
    });
  }

  let questions: Array<{ id: string; prompt: string; hint?: string }> = [];
  let explanationText = "";
  let resolvedTitle = String(title || "").trim() || "Travail scolaire";

  if (chosenMode === "essayer") {
    try {
      const cleaned = aiResp.text!.replace(/```json|```/g, "").trim();
      const parsed = JSON.parse(cleaned) as {
        title?: string;
        questions?: Array<{ id?: string; prompt: string; hint?: string }>;
      };
      if (parsed.title) resolvedTitle = parsed.title;
      questions = (parsed.questions || []).map((q, idx) => ({
        id: q.id || `q${idx + 1}`,
        prompt: q.prompt,
        hint: q.hint,
      }));
    } catch {
      questions = [{ id: "q1", prompt: String(promptText || "Réponds aux questions du devoir ci-dessus.") }];
    }
  } else {
    explanationText = aiResp.text!;
  }

  const inserted = await db.insert(
      `INSERT INTO exercises_work (
        user_id, title, matiere, classe, mode, prompt_text, questions_json, explanation_text, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
      user.id,
      resolvedTitle,
      String(matiere || "Général"),
      user.classe,
      chosenMode,
      String(promptText || "Exercice photographié"),
      JSON.stringify(questions),
      explanationText,
      chosenMode === "comprendre" ? "compris" : "en_cours"
    );

  const row = await db.get("SELECT * FROM exercises_work WHERE id = ?", inserted) as Record<string, unknown>;

  res.json({
    exercise: {
      ...row,
      questions: JSON.parse(String(row.questions_json || "[]")),
      answers: {},
      correction: {},
    },
  });
});

app.put("/api/exercises/:id/draft", requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  const { answers } = req.body ?? {};
  const existing = await db.get("SELECT id FROM exercises_work WHERE id = ? AND user_id = ?", id, req.user!.id);
  if (!existing) return res.status(404).json({ error: "Travail introuvable." });

  await db.run(
    "UPDATE exercises_work SET answers_json = ?, updated_at = now() WHERE id = ? AND user_id = ?", JSON.stringify(answers ?? {}), id, req.user!.id);
  res.json({ ok: true });
});

app.post("/api/exercises/:id/submit", requireAuth, limitUsage, async (req, res) => {
  const id = Number(req.params.id);
  const { answers } = req.body ?? {};
  const user = req.user!;

  const row = await db.get("SELECT * FROM exercises_work WHERE id = ? AND user_id = ?", id, user.id) as Record<string, unknown> | undefined;
  if (!row) return res.status(404).json({ error: "Travail introuvable." });

  const questions = JSON.parse(String(row.questions_json || "[]")) as Array<{
    id: string;
    prompt: string;
  }>;
  const studentAnswers = (answers ?? {}) as Record<string, string>;

  const systemPrompt = buildPedagogicalSystemPrompt({
    classe: user.classe,
    serie: user.serie,
    language: "fr",
    extraInstruction: `Corrige chaque réponse de l'élève avec bienveillance et rigueur selon un barème explicite sur 20. Explique chaque erreur et donne des conseils concrets. Réponds STRICTEMENT en JSON valide : { "score": number, "maxScore": 20, "bareme": "...", "feedbackGeneral": "...", "items": [ { "id": "q1", "isCorrect": boolean, "commentaire": "...", "reponseAttendue": "..." } ], "pointsForts": "...", "aRevoir": "..." }.`,
  });

  const payloadText = `Exercice (${row.matiere}, ${row.classe}) :\n${row.prompt_text}\n\nQuestions et réponses de l'élève :\n${questions
    .map((q) => `- [${q.id}] ${q.prompt}\n  Réponse élève : ${studentAnswers[q.id] || "(Aucune réponse)"}`)
    .join("\n")}`;

  const aiResp = await callTutor({
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: payloadText },
    ],
    jsonMode: true,
  });

  if (!aiResp.ok) {
    return res.status(aiResp.rateLimited ? 429 : 503).json({
      error: aiResp.unavailableReason,
    });
  }

  let correction: Record<string, unknown> = {};
  let score = 0;
  try {
    correction = JSON.parse(aiResp.text!.replace(/```json|```/g, "").trim());
    score = Number(correction.score ?? 0);
  } catch {
    correction = {
      score: null,
      maxScore: 20,
      feedbackGeneral: aiResp.text,
      items: [],
    };
  }

  await db.run(
    `UPDATE exercises_work
     SET answers_json = ?, correction_json = ?, score = ?, max_score = 20, status = 'corrige', updated_at = now()
     WHERE id = ? AND user_id = ?`, JSON.stringify(studentAnswers), JSON.stringify(correction), score, id, user.id);

  res.json({ correction, score, maxScore: 20 });
});

// ==========================================
// 6. ESPACE FRANÇAIS, DISSERTATION, COMMENTAIRE & VERSIFICATION
// ==========================================

app.post("/api/french/versification", requireAuth, limitUsage, async (req, res) => {
  const { poemText, withAiInterpretation } = req.body ?? {};
  if (!poemText || !String(poemText).trim()) {
    return res.status(400).json({ error: "Saisissez au moins un vers à analyser." });
  }
  const technical = analyzeFrenchPoemVersification(String(poemText));
  let literaryComment = "";

  if (withAiInterpretation) {
    const user = req.user!;
    const aiResp = await callTutor({
      messages: [
        {
          role: "system",
          content: buildPedagogicalSystemPrompt({
            classe: user.classe,
            serie: user.serie,
            extraInstruction:
              "Analyse ce poème en montrant concrètement comment le découpage syllabique (e muet, diérèse/synérèse, césure, enjambement, rejet, sonorités allitération/assonance) sert le sens et l'émotion du texte.",
          }),
        },
        { role: "user", content: String(poemText) },
      ],
    });
    if (aiResp.ok && aiResp.text) {
      literaryComment = aiResp.text;
    }
  }

  res.json({ technical, literaryComment });
});

app.post("/api/french/coach", requireAuth, limitUsage, async (req, res) => {
  const {
    moduleType, // 'dissertation' | 'commentaire' | 'redaction' | 'rubrique'
    mode, // 'apprendre' | 'entrainer' | 'corriger'
    topic,
    studentDraft,
    rubricName,
  } = req.body ?? {};
  const user = req.user!;

  const extra = `
Tu interviens dans l'espace Français de Jäng AI.
Module : ${moduleType || "Français"} (${rubricName || "Général"}).
Mode demandé : ${mode || "apprendre"}.
RÈGLE CRUCIALE DE NIVEAU (${user.classe}${user.serie ? " " + user.serie : ""}) :
- CI à CM2 : pas de dissertation/commentaire avancé ; travaille la compréhension, les phrases, le paragraphe, le récit, l'avis justifié.
- 6e et 5e : compréhension, thème, personnages, explication de passage, paragraphe organisé, initiation à l'argumentation.
- 4e et 3e : analyse de texte, figures de style, registres, initiation à la dissertation et commentaire guidé.
- Seconde : méthode structurée (problématique, plan, axes, introduction, conclusion).
- Première : dissertation littéraire et commentaire composé complets avec procédés stylistiques et transitions.
- Terminale : méthodologie approfondie adaptée aux épreuves du Baccalauréat sénégalais (distingue clairement commentaire composé, commentaire linéaire et explication de texte).
Si mode = 'entrainer', propose un sujet adapté et guide étape par étape avec des indices sans révéler la copie complète.
Si mode = 'corriger', corrige la copie avec un barème explicite sur 20 sans effacer le style personnel de l'élève (évalue compréhension du sujet, problématique, plan, arguments, exemples, procédés, expression, structure, conclusion).
`;

  const aiResp = await callTutor({
    messages: [
      {
        role: "system",
        content: buildPedagogicalSystemPrompt({
          classe: user.classe,
          serie: user.serie,
          extraInstruction: extra,
        }),
      },
      {
        role: "user",
        content: [
          topic ? `Sujet / Thème : ${topic}` : "",
          studentDraft ? `Production de l'élève :\n${studentDraft}` : "Guide-moi maintenant.",
        ]
          .filter(Boolean)
          .join("\n\n"),
      },
    ],
  });

  if (!aiResp.ok) {
    return res.status(aiResp.rateLimited ? 429 : 503).json({ error: aiResp.unavailableReason });
  }
  res.json({ content: aiResp.text });
});

// ==========================================
// 7. DICTÉE VOCALE & CORRECTION EXPLICITE
// ==========================================

app.get("/api/dictations", requireAuth, async (req, res) => {
  const rows = await db.all(
      "SELECT id, classe, difficulty, dictation_type, language, title, word_count, correct_words, score, max_score, status, created_at, completed_at FROM dictations WHERE user_id = ? ORDER BY id DESC", req.user!.id);
  res.json({ dictations: rows });
});

app.post("/api/dictations/start", requireAuth, limitUsage, async (req, res) => {
  const { difficulty, dictationType, language, customPrompt, customText } = req.body ?? {};
  const user = req.user!;
  const lang = language === "wolof" ? "wolof" : "fr";

  let title = `Dictée — ${user.classe}`;
  let originalText = "";

  if (customText && String(customText).trim()) {
    title = "Dictée importée par l'élève";
    originalText = String(customText).trim();
  } else {
    const lengthGuide = ["CI", "CP", "CE1", "CE2"].includes(user.classe)
      ? "35 à 55 mots (phrases simples)"
      : ["CM1", "CM2", "6e", "5e"].includes(user.classe)
      ? "65 à 95 mots"
      : "110 à 150 mots";

    const systemPrompt = buildPedagogicalSystemPrompt({
      classe: user.classe,
      serie: user.serie,
      language: lang,
      extraInstruction: `Crée uniquement le texte d'une dictée adaptée à la classe ${user.classe}. Difficulté : ${difficulty || "Standard"}. Type : ${dictationType || "Texte de programme"}. Longueur : ${lengthGuide}. ${
        customPrompt ? `Thème/point précis demandé : ${customPrompt}.` : ""
      } Réponds STRICTEMENT en JSON valide : { "title": "...", "text": "..." } sans aucun commentaire.`,
    });

    const aiResp = await callTutor({
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: "Génère la dictée maintenant." },
      ],
      jsonMode: true,
    });

    if (aiResp.ok && aiResp.text) {
      try {
        const parsed = JSON.parse(aiResp.text.replace(/```json|```/g, "").trim()) as {
          title?: string;
          text?: string;
        };
        if (parsed.text) {
          title = parsed.title || title;
          originalText = parsed.text.trim();
        }
      } catch {
        // fallback below
      }
    }

    if (!originalText) {
      if (lang === "wolof") {
        title = "Dictée simple en Wolof (mode de secours)";
        originalText = "Xale yi dañuy jàng ci lekkool bi. Nuyoo nañu seen jàngalekat bi bu baax.";
      } else if (["CI", "CP", "CE1", "CE2"].includes(user.classe)) {
        title = "Le matin à l'école";
        originalText =
          "Le soleil se lève doucement sur le village. Les élèves marchent vers la classe avec leurs cahiers neufs. Le maître sourit et écrit la date au tableau.";
      } else {
        title = "L'effort et la réussite scolaire";
        originalText =
          "Chaque matin, les élèves rejoignent la cour du lycée avec sérieux et détermination. Ils savent que la lecture attentive, la maîtrise des accords et la persévérance ouvrent les portes de la réussite.";
      }
    }
  }

  const sentences = originalText
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const inserted = await db.insert(
      `INSERT INTO dictations (
        user_id, classe, difficulty, dictation_type, language, title, original_text, word_count, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'en_cours') RETURNING id`,
      user.id,
      user.classe,
      String(difficulty || "Standard"),
      String(dictationType || "Programme"),
      lang,
      title,
      originalText,
      originalText.split(/\s+/).filter(Boolean).length
    );

  // IMPORTANT: Do NOT send originalText to client before completion!
  res.json({
    dictationId: inserted,
    title,
    classe: user.classe,
    difficulty: difficulty || "Standard",
    dictationType: dictationType || "Programme",
    language: lang,
    sentenceCount: sentences.length,
    wordCount: originalText.split(/\s+/).filter(Boolean).length,
  });
});

app.post("/api/dictations/:id/speak", requireAuth, limitUsage, async (req, res) => {
  const id = Number(req.params.id);
  const { sentenceIndex, wordIndex, mode, preferClientVoice } = req.body ?? {};
  const row = await db.get("SELECT original_text, language, classe FROM dictations WHERE id = ? AND user_id = ?", id, req.user!.id) as { original_text: string; language: string; classe: string } | undefined;

  if (!row) return res.status(404).json({ error: "Dictée introuvable." });

  if (row.language === "wolof") {
    return res.json({
      voiceUnavailable: true,
      fallbackMessage:
        "Attention : la prononciation vocale automatique en Wolof n'est pas encore suffisamment fiable. Utilisez la dictée en français pour la voix, ou lisez le texte guidé.",
    });
  }

  const sentences = row.original_text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const idx = Math.max(0, Math.min(sentences.length - 1, Number(sentenceIndex ?? 0)));
  const currentSentence = sentences[idx] ?? row.original_text;
  let textToRead = currentSentence;

  if (mode === "word") {
    const words = currentSentence.split(/\s+/).filter(Boolean);
    const wIdx = Math.max(0, Math.min(words.length - 1, Number(wordIndex ?? 0)));
    textToRead = words[wIdx] ?? currentSentence;
  } else if (mode === "all") {
    textToRead = row.original_text;
  }

  if (preferClientVoice) {
    return res.json({
      ok: true,
      speakText: textToRead,
      sentenceIndex: idx,
      totalSentences: sentences.length,
    });
  }

  const tts = await callGeminiTts({
    text: textToRead,
    style:
      "Professeur de français en classe qui dicte lentement, avec une articulation très nette, des pauses naturelles entre les groupes de mots.",
    voiceName: "Kore",
  });

  if (!tts.ok) {
    return res.json({
      ok: true,
      speakText: textToRead,
      sentenceIndex: idx,
      totalSentences: sentences.length,
    });
  }

  res.json({
    ok: true,
    audioBase64: tts.audioBase64,
    mimeType: tts.mimeType,
    speakText: textToRead,
    sentenceIndex: idx,
    totalSentences: sentences.length,
  });
});

app.post("/api/dictations/:id/finish", requireAuth, limitUsage, async (req, res) => {
  const id = Number(req.params.id);
  const { studentText } = req.body ?? {};
  const user = req.user!;

  const row = await db.get("SELECT * FROM dictations WHERE id = ? AND user_id = ?", id, user.id) as Record<string, unknown> | undefined;
  if (!row) return res.status(404).json({ error: "Dictée introuvable." });

  const originalText = String(row.original_text);
  const cleanStudentText = String(studentText ?? "").trim();
  const maxScore = ["CI", "CP", "CE1", "CE2"].includes(user.classe) ? 10 : 20;

  const baseline = evaluateDictationBaseline(originalText, cleanStudentText, maxScore);

  // Enrich error explanations via Z.ai pedagogy when errors exist
  const errorsOnly = baseline.diffs.filter((d) => d.type !== "correct");
  let strengths =
    baseline.successRate >= 80
      ? "Bonne maîtrise globale de l'orthographe et attention soutenue."
      : "Bonne tentative — continue de relire attentivement les accords avant de valider.";
  let weaknesses =
    errorsOnly.length === 0
      ? "Aucune erreur relevée sur cette dictée !"
      : "Vérifier en priorité les accords sujet-verbe, le pluriel des noms et les homophones.";

  if (errorsOnly.length > 0) {
    const aiResp = await callTutor({
      messages: [
        {
          role: "system",
          content: buildPedagogicalSystemPrompt({
            classe: user.classe,
            extraInstruction: `Explique chaque erreur de dictée clairement avec la règle grammaticale correspondante (exemple : « élève » devient « élèves » : le nom doit être au pluriel). Réponds STRICTEMENT en JSON valide : { "explanations": [ { "expected": "...", "actual": "...", "rule": "..." } ], "strengths": "...", "weaknesses": "..." }.`,
          }),
        },
        {
          role: "user",
          content: `Texte original : ${originalText}\nRéponse élève : ${cleanStudentText}\nErreurs détectées : ${JSON.stringify(
            errorsOnly.slice(0, 15)
          )}`,
        },
      ],
      jsonMode: true,
    });

    if (aiResp.ok && aiResp.text) {
      try {
        const parsed = JSON.parse(aiResp.text.replace(/```json|```/g, "").trim()) as {
          explanations?: Array<{ expected?: string; actual?: string; rule?: string }>;
          strengths?: string;
          weaknesses?: string;
        };
        if (parsed.strengths) strengths = parsed.strengths;
        if (parsed.weaknesses) weaknesses = parsed.weaknesses;
        if (Array.isArray(parsed.explanations)) {
          for (const item of baseline.diffs) {
            if (item.type !== "correct") {
              const match = parsed.explanations.find(
                (e) =>
                  (e.expected && e.expected === item.expected) ||
                  (e.actual && e.actual === item.actual)
              );
              if (match?.rule) item.explanation = match.rule;
            }
          }
        }
      } catch {
        // Keep baseline explanations
      }
    }
  }

  await db.run(
    `UPDATE dictations
     SET student_text = ?, correct_words = ?, errors_json = ?, score = ?, max_score = ?,
         bareme_text = ?, strengths = ?, weaknesses = ?, status = 'terminee', completed_at = now()
     WHERE id = ? AND user_id = ?`,
    cleanStudentText,
    baseline.correctWords,
    JSON.stringify(baseline.diffs),
    baseline.score,
    baseline.maxScore,
    baseline.baremeText,
    strengths,
    weaknesses,
    id,
    user.id
  );

  res.json({
    originalText,
    studentText: cleanStudentText,
    ...baseline,
    strengths,
    weaknesses,
  });
});

// ==========================================
// 8. VOICE GENERAL (TTS FOR LESSONS/CHAT & STT FOR READING)
// ==========================================

app.post("/api/voice/tts", requireAuthOrBotSession, limitUsage, async (req, res) => {
  const { text, style } = req.body ?? {};
  if (!text || !String(text).trim()) {
    return res.status(400).json({ error: "Texte requis pour la lecture vocale." });
  }
  const tts = await callGeminiTts({
    text: String(text).slice(0, 2500),
    style: style ? String(style) : undefined,
  });
  if (!tts.ok) {
    return res.json({
      voiceUnavailable: true,
      fallbackMessage: tts.fallbackMessage,
    });
  }
  res.json({
    ok: true,
    audioBase64: tts.audioBase64,
    mimeType: tts.mimeType,
  });
});

app.post("/api/voice/stt", requireAuthOrBotSession, limitUsage, async (req, res) => {
  const { audioBase64, mimeType, languageHint } = req.body ?? {};
  if (!audioBase64) {
    return res.status(400).json({ error: "Audio requis pour la reconnaissance vocale." });
  }
  const stt = await callGeminiStt({
    audioBase64: String(audioBase64),
    mimeType: String(mimeType || "audio/webm"),
    languageHint: languageHint === "wolof" ? "wolof" : "fr",
  });
  if (!stt.ok) {
    return res.json({
      voiceUnavailable: true,
      fallbackMessage: stt.fallbackMessage,
    });
  }
  res.json({
    ok: true,
    transcript: stt.transcript,
  });
});

app.post("/api/reading/analyze", requireAuth, limitUsage, async (req, res) => {
  const { stage, stageLabel, targetText, audioBase64, mimeType, manualTranscript } = req.body ?? {};
  if (!targetText) {
    return res.status(400).json({ error: "Texte cible requis." });
  }

  let recognizedText = String(manualTranscript ?? "").trim();
  let voiceUnavailable = false;
  let fallbackMessage = "";

  if (audioBase64 && !recognizedText) {
    const stt = await callGeminiStt({
      audioBase64: String(audioBase64),
      mimeType: String(mimeType || "audio/webm"),
      languageHint: "fr",
    });
    if (stt.ok && stt.transcript !== undefined) {
      recognizedText = stt.transcript;
    } else {
      voiceUnavailable = true;
      fallbackMessage = stt.fallbackMessage || "Reconnaissance vocale momentanément indisponible.";
    }
  }

  const analysis = recognizedText
    ? analyzeReadingTranscript(String(targetText), recognizedText)
    : null;

  const inserted = await db.insert(
      `INSERT INTO reading_sessions (
        user_id, stage, stage_label, target_text, recognized_text, analysis_json, completed
      ) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id`,
      req.user!.id,
      Number(stage || 1),
      String(stageLabel || "Lecture"),
      String(targetText),
      recognizedText,
      JSON.stringify(analysis ?? {}),
      analysis && analysis.ratioPercent >= 70 ? 1 : 0
    );

  res.json({
    sessionId: inserted,
    recognizedText,
    analysis,
    voiceUnavailable,
    fallbackMessage,
  });
});

app.get("/api/reading/history", requireAuth, async (req, res) => {
  const rows = await db.all("SELECT * FROM reading_sessions WHERE user_id = ? ORDER BY id DESC LIMIT 20", req.user!.id) as Array<Record<string, unknown>>;
  res.json({
    sessions: rows.map((r) => ({
      ...r,
      analysis: JSON.parse(String(r.analysis_json || "{}")),
    })),
  });
});

// ==========================================
// 9. MON CAHIER, BIBLIOTHÈQUE, CRÉATIONS & PROGRESSION
// ==========================================

app.get("/api/notebook", requireAuth, async (req, res) => {
  const rows = await db.all("SELECT * FROM notebook_entries WHERE user_id = ? ORDER BY updated_at DESC", req.user!.id);
  res.json({ entries: rows });
});

app.post("/api/notebook", requireAuth, async (req, res) => {
  const { matiere, chapitre, title, content, examples_text, exercises_text, is_fiche } =
    req.body ?? {};
  if (!title || !content) {
    return res.status(400).json({ error: "Titre et contenu requis." });
  }
  const inserted = await db.insert(
      `INSERT INTO notebook_entries (
        user_id, matiere, chapitre, title, content, examples_text, exercises_text, is_fiche
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
      req.user!.id,
      String(matiere || "Général"),
      String(chapitre || "Notes de cours"),
      String(title).trim(),
      String(content),
      String(examples_text || ""),
      String(exercises_text || ""),
      is_fiche ? 1 : 0
    );
  const entry = await db.get("SELECT * FROM notebook_entries WHERE id = ?", inserted);
  res.status(201).json({ entry });
});

app.delete("/api/notebook/:id", requireAuth, async (req, res) => {
  await db.run("DELETE FROM notebook_entries WHERE id = ? AND user_id = ?",
    Number(req.params.id),
    req.user!.id
  );
  res.json({ ok: true });
});

app.get("/api/generated", requireAuth, async (req, res) => {
  const rows = await db.all(
      "SELECT id, title, format, content_summary, payload_json, created_at FROM generated_documents WHERE user_id = ? ORDER BY id DESC", req.user!.id);
  res.json({ documents: rows });
});

app.post("/api/generated", requireAuth, limitUsage, async (req, res) => {
  const { title, format, matiere, topic, customSections, useAiEnrichment } = req.body ?? {};
  const user = req.user!;
  const validFormat = ["pdf", "docx", "xlsx", "pptx", "zip"].includes(format) ? format : "pdf";

  let payload: DocumentPayload = {
    title: String(title || topic || "Fiche de révision Jäng AI").trim(),
    subtitle: "Document généré pour révision personnelle",
    classe: user.classe,
    matiere: String(matiere || "Général"),
    sections: Array.isArray(customSections) && customSections.length > 0
      ? customSections
      : [
          {
            heading: "Essentiel du cours",
            body: String(topic || "Synthèse structurée des notions clés."),
            bullets: ["Définitions importantes", "Formules ou règles à retenir", "Méthode d'application"],
          },
        ],
  };

  if (useAiEnrichment && topic) {
    const aiResp = await callTutor({
      messages: [
        {
          role: "system",
          content: buildPedagogicalSystemPrompt({
            classe: user.classe,
            serie: user.serie,
            extraInstruction:
              'Structure une fiche pédagogique complète pour ce sujet. Réponds STRICTEMENT en JSON valide : { "title": "...", "subtitle": "...", "sections": [ { "heading": "...", "body": "...", "bullets": ["..."] } ] }.',
          }),
        },
        {
          role: "user",
          content: `Matière : ${matiere || "Général"}. Sujet : ${topic}.`,
        },
      ],
      jsonMode: true,
    });

    if (aiResp.ok && aiResp.text) {
      try {
        const parsed = JSON.parse(aiResp.text.replace(/```json|```/g, "").trim()) as DocumentPayload;
        if (parsed.sections && parsed.sections.length > 0) {
          payload = {
            ...payload,
            title: parsed.title || payload.title,
            subtitle: parsed.subtitle || payload.subtitle,
            sections: parsed.sections,
          };
        }
      } catch {
        // Keep base payload
      }
    }
  }

  const inserted = await db.insert(
      `INSERT INTO generated_documents (user_id, title, format, content_summary, payload_json)
       VALUES (?, ?, ?, ?, ?) RETURNING id`,
      user.id,
      payload.title,
      validFormat,
      payload.sections.map((s) => s.heading).join(" · "),
      JSON.stringify(payload)
    );

  const docRow = await db.get("SELECT id, title, format, content_summary, payload_json, created_at FROM generated_documents WHERE id = ?", inserted);
  res.status(201).json({ document: docRow, payload });
});

app.get("/api/generated/:id/download", requireAuth, async (req, res) => {
  const row = await db.get("SELECT * FROM generated_documents WHERE id = ? AND user_id = ?", Number(req.params.id), req.user!.id) as
    | { id: number; title: string; format: "pdf" | "docx" | "xlsx" | "pptx" | "zip"; payload_json: string }
    | undefined;

  if (!row) return res.status(404).json({ error: "Document introuvable." });
  const payload = JSON.parse(row.payload_json) as DocumentPayload;
  const bin = await generateBinaryDocument(row.format, payload);
  const safeName =
    row.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_|_$/g, "")
      .slice(0, 40) || "jang_ai_document";

  res.setHeader("Content-Type", bin.mimeType);
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="${safeName}.${bin.extension}"`
  );
  res.send(bin.buffer);
});

app.get("/api/progress", requireAuth, async (req, res) => {
  const userId = req.user!.id;

  const lessons = await db.all(
      `SELECT lp.status, c.matiere
       FROM lesson_progress lp
       JOIN curriculum_items c ON c.id = lp.curriculum_id
       WHERE lp.user_id = ?`, userId) as Array<{ status: string; matiere: string }>;

  const exercises = await db.all(
      "SELECT id, title, matiere, score, max_score, status, correction_json, updated_at FROM exercises_work WHERE user_id = ? ORDER BY updated_at DESC", userId) as Array<{
    id: number;
    title: string;
    matiere: string;
    score: number | null;
    max_score: number;
    status: string;
    correction_json: string;
    updated_at: string;
  }>;

  const dictations = await db.all(
      "SELECT id, title, score, max_score, correct_words, word_count, strengths, weaknesses, completed_at FROM dictations WHERE user_id = ? AND status = 'terminee' ORDER BY id DESC", userId) as Array<{
    id: number;
    title: string;
    score: number | null;
    max_score: number;
    correct_words: number;
    word_count: number;
    strengths: string;
    weaknesses: string;
    completed_at: string;
  }>;

  const reading = await db.all("SELECT stage, stage_label, completed, analysis_json, created_at FROM reading_sessions WHERE user_id = ? ORDER BY id DESC", userId) as Array<{
    stage: number;
    stage_label: string;
    completed: number;
    analysis_json: string;
    created_at: string;
  }>;

  const goals = await db.all("SELECT * FROM learning_goals WHERE user_id = ? ORDER BY id DESC", userId);

  const notebookCount = (
    await db.get("SELECT COUNT(*)::integer as c FROM notebook_entries WHERE user_id = ?", userId) as { c: number }
  ).c;

  res.json({
    lessonsCompleted: lessons.filter((l) => l.status === "termine").length,
    lessonsInProgress: lessons.filter((l) => l.status === "en_cours").length,
    subjectsStudied: Array.from(
      new Set([
        ...lessons.map((l) => l.matiere),
        ...exercises.map((e) => e.matiere),
      ])
    ),
    exercises,
    dictations,
    reading,
    goals,
    notebookCount,
  });
});

app.post("/api/goals", requireAuth, async (req, res) => {
  const { matiere, objectif } = req.body ?? {};
  if (!objectif) return res.status(400).json({ error: "Objectif requis." });
  const inserted = await db.insert("INSERT INTO learning_goals (user_id, matiere, objectif) VALUES (?, ?, ?) RETURNING id", req.user!.id, String(matiere || "Général"), String(objectif).trim());
  const row = await db.get("SELECT * FROM learning_goals WHERE id = ?", inserted);
  res.status(201).json({ goal: row });
});

app.patch("/api/goals/:id", requireAuth, async (req, res) => {
  const { completed } = req.body ?? {};
  await db.run("UPDATE learning_goals SET completed = ? WHERE id = ? AND user_id = ?",
    completed ? 1 : 0,
    Number(req.params.id),
    req.user!.id
  );
  res.json({ ok: true });
});

app.post("/api/revisions/generate", requireAuth, limitUsage, async (req, res) => {
  const { matiere, chapitre, focusWeaknesses } = req.body ?? {};
  const user = req.user!;

  let weaknessContext = "";
  if (focusWeaknesses) {
    const pastDicts = await db.all("SELECT weaknesses FROM dictations WHERE user_id = ? AND weaknesses != '' ORDER BY id DESC LIMIT 3", user.id) as Array<{ weaknesses: string }>;
    const pastEx = await db.all("SELECT title, matiere, correction_json FROM exercises_work WHERE user_id = ? AND status = 'corrige' ORDER BY id DESC LIMIT 3", user.id) as Array<{ title: string; matiere: string; correction_json: string }>;
    weaknessContext = [
      ...pastDicts.map((d) => `Dictée à revoir : ${d.weaknesses}`),
      ...pastEx.map((e) => `Exercice (${e.matiere}) : ${e.title}`),
    ].join("\n");
  }

  const aiResp = await callTutor({
    messages: [
      {
        role: "system",
        content: buildPedagogicalSystemPrompt({
          classe: user.classe,
          serie: user.serie,
          extraInstruction:
            'Crée une séance de révision rapide de 4 questions progressives avec indices et corrigés adaptés à la classe. Réponds STRICTEMENT en JSON valide : { "title": "...", "questions": [ { "question": "...", "hint": "...", "answer": "..." } ] }.',
        }),
      },
      {
        role: "user",
        content: `Matière : ${matiere || "Général"}. Chapitre : ${chapitre || "Programme officiel"}. ${
          weaknessContext ? `Difficultés récentes constatées :\n${weaknessContext}` : ""
        }`,
      },
    ],
    jsonMode: true,
  });

  if (!aiResp.ok) {
    return res.status(aiResp.rateLimited ? 429 : 503).json({ error: aiResp.unavailableReason });
  }

  try {
    const parsed = JSON.parse(aiResp.text!.replace(/```json|```/g, "").trim());
    res.json({ revision: parsed });
  } catch {
    res.json({
      revision: {
        title: `Révision — ${matiere || "Programme"}`,
        questions: [{ question: aiResp.text, hint: "", answer: "" }],
      },
    });
  }
});

// ==========================================
// 9B. STUDIO IMAGES & VIDÉOS (ILLIMITÉ + IMPORT + VOIX OFF)
// ==========================================

app.get("/api/media/config", requireAuth, (_req, res) => {
  res.json(getMediaProvidersStatus());
});

app.get("/api/media/assets/:file", requireAssetIdentity, async (req, res) => {
  const file = String(req.params.file);
  if (!IMAGE_ASSET_PATH.test(`/api/media/assets/${file}`)) return res.sendStatus(404);
  const image = await getStore("private-images").get(`${req.identityId}/${file}`, { type: "arrayBuffer" });
  if (!image) return res.sendStatus(404);
  res.set("X-Content-Type-Options", "nosniff");
  res.type(`image/${file.split(".")[1]}`).send(Buffer.from(image));
});

app.get("/api/media/history", requireAuth, async (req, res) => {
  const rows = await db.all(
      "SELECT id, kind, provider, prompt, translated_prompt, source_image_used, project_id, status, result_url, audio_url, error_message, created_at FROM media_creations WHERE user_id = ? ORDER BY id DESC LIMIT 40", req.user!.id) as Array<Record<string, unknown>>;

  const items = rows.map((row) => {
    const rawResult = String(row.result_url || "");
    if (row.kind === "video" && rawResult.startsWith("[")) {
      try {
        const parsed = JSON.parse(rawResult);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return {
            ...row,
            result_url: String(parsed[0] || ""),
            result_clips: parsed.map((c) => String(c)),
          };
        }
      } catch {
        // ignore parse fallback
      }
    }
    return row;
  });

  res.json({ items });
});

app.post("/api/media/image", requireAuth, limitUsage, async (req, res) => {
  const { prompt, sourceImageDataUrl } = req.body ?? {};
  const cleanPrompt = String(prompt ?? "").trim();
  if (!cleanPrompt || cleanPrompt.length > 2_000) {
    return res.status(400).json({ error: "Décrivez l’image à créer ou modifier en 2 000 caractères maximum." });
  }

  const validSource = sourceImageDataUrl
    ? parseSafeImageDataUrl(String(sourceImageDataUrl))
    : null;
  if (sourceImageDataUrl && !validSource) {
    return res.status(400).json({ error: "Format d'image source invalide (PNG, JPG ou WEBP requis)." });
  }

  const image = await generateImage(cleanPrompt, validSource).catch(() => undefined);
  if (!image?.data || !image.mimeType) {
    return res.status(503).json({ error: "Impossible de générer cette image pour le moment." });
  }
  const file = `${crypto.randomUUID()}.${image.mimeType.split("/")[1]}`;
  const key = `${req.identityId}/${file}`;
  const store = getStore("private-images");
  await store.set(key, new Blob([new Uint8Array(Buffer.from(image.data, "base64"))]));
  const resultUrl = `/api/media/assets/${file}`;

  let inserted: number;
  try {
    inserted = await db.insert(
      `INSERT INTO media_creations (user_id, kind, provider, prompt, source_image_used, status, result_url)
       VALUES (?, 'image', 'ia', ?, ?, 'done', ?) RETURNING id`,
      req.user!.id, cleanPrompt, validSource ? 1 : 0, resultUrl,
    );
  } catch (error) {
    await store.delete(key).catch(() => undefined);
    throw error;
  }

  const item = await db.get("SELECT * FROM media_creations WHERE id = ?", inserted);

  res.status(201).json({ item });
});

app.post("/api/media/import", requireAuth, async (req, res) => {
  const { kind, title, mediaUrl } = req.body ?? {};
  const cleanKind = kind === "video" ? "video" : "image";
  const cleanUrl = String(mediaUrl ?? "").trim();
  const cleanTitle =
    String(title ?? "").trim().slice(0, 140) ||
    (cleanKind === "video" ? "Vidéo importée" : "Image importée");

  const validUrl =
    cleanKind === "image"
      ? Boolean(parseSafeImageDataUrl(cleanUrl) || isSafePublicHttpsUrl(cleanUrl))
      : Boolean(parseSafeVideoDataUrl(cleanUrl) || isSafePublicHttpsUrl(cleanUrl));

  if (!validUrl) {
    return res.status(400).json({
      error:
        cleanKind === "image"
          ? "Image invalide (PNG, JPG, WEBP ou lien HTTPS requis)."
          : "Vidéo invalide (MP4, WEBM, OGG ou lien HTTPS requis).",
    });
  }

  const inserted = await db.insert(
      `INSERT INTO media_creations (
        user_id, kind, provider, prompt, translated_prompt, source_image_used, status, result_url
      ) VALUES (?, ?, 'import', ?, '', 0, 'done', ?) RETURNING id`, req.user!.id, cleanKind, cleanTitle, cleanUrl);

  const item = await db.get("SELECT * FROM media_creations WHERE id = ?", inserted);

  res.status(201).json({ item });
});

app.post("/api/media/video", requireAuth, limitUsage, async (req, res) => {
  const { topic, prompt, duration, resolution, sourceImageUrl, resultUrl, videoClips, audioUrl } =
    req.body ?? {};
  const user = req.user!;

  const validClips = parseSafeVideoClips(videoClips);
  // Mode 1 : Enregistrement d'une vidéo (courte ou longue multi-scènes) déjà générée côté client
  if (resultUrl || validClips) {
    const cleanResultUrl = String(resultUrl ?? "").trim();
    const cleanAudioUrl = String(audioUrl ?? "").trim();
    const cleanPrompt = String(prompt || topic || "Vidéo créée avec Jäng AI").trim();

    if (!validClips && !isAllowedMediaUrl(cleanResultUrl)) {
      return res.status(400).json({ error: "URL vidéo invalide." });
    }
    if (cleanAudioUrl && !isAllowedMediaUrl(cleanAudioUrl)) {
      return res.status(400).json({ error: "URL audio invalide." });
    }

    const storedResult =
      validClips && validClips.length > 1
        ? JSON.stringify(validClips)
        : validClips
        ? validClips[0]
        : cleanResultUrl;

    const inserted = await db.insert(
        `INSERT INTO media_creations (
          user_id, kind, provider, prompt, translated_prompt, status, result_url, audio_url
        ) VALUES (?, 'video', 'ia', ?, '', 'done', ?, ?) RETURNING id`, user.id, cleanPrompt, storedResult, cleanAudioUrl);

    const item = await db.get("SELECT * FROM media_creations WHERE id = ?", inserted) as Record<string, unknown>;

    return res.status(201).json({
      item:
        validClips && validClips.length > 1
          ? { ...item, result_url: validClips[0], result_clips: validClips }
          : item,
    });
  }

  // Mode 2 : Secours serveur silencieux
  const cleanTopic = String(topic ?? prompt ?? "").trim();
  if (!cleanTopic) {
    return res.status(400).json({ error: "Veuillez décrire le sujet de la vidéo." });
  }
  if (!getMediaProvidersStatus().json2videoConfigured) {
    return res.status(503).json({ error: "La génération vidéo n’est pas activée. Vous pouvez toujours importer une vidéo." });
  }

  const chosenRes: "sd" | "full-hd" = resolution === "full-hd" ? "full-hd" : "sd";
  const scenes = await buildEducationalVideoStoryboard({
    topic: cleanTopic,
    classe: user.classe,
    sceneCount: duration === "longue" ? 6 : 3,
  });

  const j2v = await createJson2VideoMovie({
    topic: cleanTopic,
    scenes,
    resolution: chosenRes,
    sourceImageUrl: sourceImageUrl ? String(sourceImageUrl).trim() : undefined,
  });

  if (!j2v.ok || !j2v.projectId) {
    return res.status(j2v.notConfigured ? 503 : 502).json({
      error:
        j2v.error ||
        "Impossible de démarrer le rendu vidéo pour le moment. Réessayez dans un instant.",
    });
  }

  const inserted = await db.insert(
      `INSERT INTO media_creations (
        user_id, kind, provider, prompt, translated_prompt, project_id, status
      ) VALUES (?, 'video', 'ia', ?, ?, ?, 'rendering') RETURNING id`, user.id, cleanTopic, JSON.stringify(scenes), j2v.projectId);

  const item = await db.get("SELECT * FROM media_creations WHERE id = ?", inserted);

  res.status(201).json({ item, scenes });
});

app.get("/api/media/video/:id/status", requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  const row = await db.get("SELECT * FROM media_creations WHERE id = ? AND user_id = ? AND kind = 'video'", id, req.user!.id) as
    | { id: number; project_id: string; status: string; result_url: string; error_message: string }
    | undefined;

  if (!row) {
    return res.status(404).json({ error: "Vidéo introuvable." });
  }

  if (row.status === "done" && row.result_url) {
    return res.json({ item: row });
  }

  if (!row.project_id) {
    return res.json({ item: row });
  }

  const statusRes = await getJson2VideoMovieStatus(row.project_id);
  if (statusRes.status === "done" && statusRes.videoUrl) {
    await db.run(
      "UPDATE media_creations SET status = 'done', result_url = ?, error_message = '' WHERE id = ? AND user_id = ?", statusRes.videoUrl, id, req.user!.id);
    await db.run(
      "UPDATE messages SET generated_video_url = ?, content = ? WHERE media_creation_id = ? AND user_id = ?", statusRes.videoUrl, "🎬 Voici votre vidéo générée :", id, req.user!.id);
  } else if (statusRes.status === "error") {
    await db.run(
      "UPDATE media_creations SET status = 'error', error_message = ? WHERE id = ? AND user_id = ?", statusRes.message || "Échec du rendu vidéo.", id, req.user!.id);
  }

  const updated = await db.get("SELECT * FROM media_creations WHERE id = ? AND user_id = ?", id, req.user!.id);

  res.json({ item: updated });
});

// ==========================================
// 9C. WHATSAPP BOT BRIDGE CONFIGURATION
// ==========================================

async function getOrCreateWhatsAppConfig(userId: number) {
  let row = await db.get("SELECT * FROM whatsapp_bot_configs WHERE user_id = ?", userId) as
    | {
        user_id: number;
        session_token: string;
        connected: number;
        manual_activation: number;
        voice_notes_enabled: number;
        dev_mode_enabled: number;
      }
    | undefined;

  if (!row) {
    const token = crypto.randomBytes(16).toString("hex");
    await db.run(
      `INSERT INTO whatsapp_bot_configs (user_id, session_token, connected, manual_activation, voice_notes_enabled, dev_mode_enabled)
       VALUES (?, ?, 0, 1, 1, 1)
       ON CONFLICT (user_id) DO NOTHING`, userId, token);
    row = await db.get("SELECT * FROM whatsapp_bot_configs WHERE user_id = ?", userId) as NonNullable<typeof row>;
  }

  return {
    sessionToken: row.session_token,
    qrPayload: `JANG_AI_WA_BOT::v1::user=${userId}::token=${row.session_token}`,
    connected: Boolean(row.connected),
    manualActivation: Boolean(row.manual_activation),
    voiceNotesEnabled: Boolean(row.voice_notes_enabled),
    devModeEnabled: Boolean(row.dev_mode_enabled),
  };
}

app.get("/api/whatsapp/config", requireAuth, async (req, res) => {
  res.json({ config: await getOrCreateWhatsAppConfig(req.user!.id) });
});

app.post("/api/whatsapp/qr", requireAuth, async (req, res) => {
  await getOrCreateWhatsAppConfig(req.user!.id);
  const newToken = crypto.randomBytes(16).toString("hex");
  await db.run(
    `UPDATE whatsapp_bot_configs
     SET session_token = ?, connected = 0, updated_at = now()
     WHERE user_id = ?`, newToken, req.user!.id);
  res.json({ config: await getOrCreateWhatsAppConfig(req.user!.id) });
});

app.put("/api/whatsapp/config", requireAuth, async (req, res) => {
  const current = await getOrCreateWhatsAppConfig(req.user!.id);
  const { connected, manualActivation, voiceNotesEnabled, devModeEnabled } = req.body ?? {};
  await db.run(
    `UPDATE whatsapp_bot_configs
     SET connected = ?, manual_activation = ?, voice_notes_enabled = ?, dev_mode_enabled = ?, updated_at = now()
     WHERE user_id = ?`,
    typeof connected === "boolean" ? (connected ? 1 : 0) : current.connected ? 1 : 0,
    typeof manualActivation === "boolean"
      ? manualActivation
        ? 1
        : 0
      : current.manualActivation
      ? 1
      : 0,
    typeof voiceNotesEnabled === "boolean"
      ? voiceNotesEnabled
        ? 1
        : 0
      : current.voiceNotesEnabled
      ? 1
      : 0,
    typeof devModeEnabled === "boolean"
      ? devModeEnabled
        ? 1
        : 0
      : current.devModeEnabled
      ? 1
      : 0,
    req.user!.id
  );
  res.json({ config: await getOrCreateWhatsAppConfig(req.user!.id) });
});

app.use((_req, res) => {
  res.status(404).json({ error: "Route introuvable." });
});

const handleError: express.ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error);
  if (error?.status === 413 || error instanceof multer.MulterError) {
    res.status(413).json({ error: "Le fichier ou la requête est trop volumineux." });
    return;
  }
  if (error?.status === 400) {
    res.status(400).json({ error: "Requête invalide." });
    return;
  }
  console.error("Jäng AI : erreur interne de l’API");
  res.status(500).json({ error: "Le service est momentanément indisponible." });
};
app.use(handleError);

export default app;
