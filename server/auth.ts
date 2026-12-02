import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { db } from "./db.ts";

export interface AuthenticatedUser {
  id: number;
  nom: string;
  prenom: string;
  username: string;
  telephone: string;
  classe: string;
  serie: string;
  theme_pref: string;
  lang_pref: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
      sessionTokenHash?: string;
    }
  }
}

export function hashSecret(value: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(value, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifySecret(value: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, originalHex] = parts;
  const derived = crypto.scryptSync(value, salt, 64);
  const original = Buffer.from(originalHex, "hex");
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

export function generateSessionToken(): { rawToken: string; tokenHash: string } {
  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  return { rawToken, tokenHash };
}

export function hashToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export function createSessionForUser(userId: number): string {
  const { rawToken, tokenHash } = generateSessionToken();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const stmt = db.prepare(
    "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)"
  );
  stmt.run(tokenHash, userId, expiresAt);
  return rawToken;
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Authentification requise." });
  }
  const rawToken = authHeader.slice(7).trim();
  if (!rawToken) {
    return res.status(401).json({ error: "Jeton de session invalide." });
  }

  const tokenHash = hashToken(rawToken);
  const row = db
    .prepare(
      `SELECT u.id, u.nom, u.prenom, u.username, u.telephone, u.classe, u.serie, u.theme_pref, u.lang_pref, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as (AuthenticatedUser & { expires_at: string }) | undefined;

  if (!row) {
    return res.status(401).json({ error: "Session expirée ou introuvable." });
  }

  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash);
    return res.status(401).json({ error: "Session expirée. Veuillez vous reconnecter." });
  }

  req.user = {
    id: row.id,
    nom: row.nom,
    prenom: row.prenom,
    username: row.username,
    telephone: row.telephone,
    classe: row.classe,
    serie: row.serie,
    theme_pref: row.theme_pref,
    lang_pref: row.lang_pref,
  };
  req.sessionTokenHash = tokenHash;
  next();
}

export function requireAuthOrBotSession(req: Request, res: Response, next: NextFunction) {
  const botToken = String(req.headers["x-bot-session"] ?? "").trim();
  if (botToken) {
    const row = db
      .prepare(
        `SELECT u.id, u.nom, u.prenom, u.username, u.telephone, u.classe, u.serie, u.theme_pref, u.lang_pref
         FROM whatsapp_bot_configs w
         JOIN users u ON u.id = w.user_id
         WHERE w.session_token = ?`
      )
      .get(botToken) as AuthenticatedUser | undefined;
    if (row) {
      req.user = {
        id: row.id,
        nom: row.nom,
        prenom: row.prenom,
        username: row.username,
        telephone: row.telephone,
        classe: row.classe,
        serie: row.serie,
        theme_pref: row.theme_pref,
        lang_pref: row.lang_pref,
      };
      return next();
    }
    return res.status(401).json({ error: "Session Bot WhatsApp invalide." });
  }
  return requireAuth(req, res, next);
}

