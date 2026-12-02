import type { NextFunction, Request, Response } from "express";
import { eq } from "drizzle-orm";
import { users } from "../db/schema.ts";
import { SENEGAL_CLASSES, SENEGAL_SERIES } from "./curriculum.ts";
import { db, getDatabase } from "./db.ts";

const profileFields = {
  id: users.id,
  nom: users.nom,
  prenom: users.prenom,
  username: users.username,
  telephone: users.telephone,
  classe: users.classe,
  serie: users.serie,
  theme_pref: users.theme_pref,
  lang_pref: users.lang_pref,
};

type AuthenticatedUser = Awaited<ReturnType<typeof loadProfile>>;

declare global {
  namespace Express {
    interface Request {
      identityId?: string;
      user?: AuthenticatedUser;
    }
  }
}

export async function loadProfile(identityId: string) {
  const [profile] = await getDatabase().select(profileFields).from(users)
    .where(eq(users.identity_id, identityId)).limit(1);
  return profile ? {
    ...profile,
    serie: profile.serie ?? "",
    theme_pref: profile.theme_pref ?? "light",
    lang_pref: profile.lang_pref ?? "fr",
  } : null;
}

export async function saveProfile(req: Request, res: Response) {
  const nom = typeof req.body?.nom === "string" ? req.body.nom.trim() : "";
  const prenom = typeof req.body?.prenom === "string" ? req.body.prenom.trim() : "";
  const classe = req.body?.classe;
  const serie = req.body?.serie ?? "";
  if (!nom || !prenom || nom.length > 80 || prenom.length > 80 ||
      !SENEGAL_CLASSES.includes(classe) || (serie !== "" && !SENEGAL_SERIES.includes(serie))) {
    return res.status(400).json({ error: "Vérifiez le nom, le prénom, la classe et la série." });
  }

  await getDatabase().insert(users).values({
    identity_id: req.identityId!, nom, prenom, username: prenom, classe, serie,
  }).onConflictDoNothing({ target: users.identity_id });
  res.json({ user: await loadProfile(req.identityId!) });
}

export async function requireIdentity(req: Request, res: Response, next: NextFunction) {
  const authorization = req.headers.authorization;
  if (!authorization || !/^Bearer [A-Za-z0-9._-]+$/.test(authorization)) {
    return res.status(401).json({ error: "Authentification requise." });
  }

  const site = process.env.CONTEXT === "production" ? process.env.URL : process.env.DEPLOY_PRIME_URL ?? process.env.URL;
  if (!site) return res.status(503).json({ error: "Le service de connexion est indisponible." });

  let identityResponse: globalThis.Response;
  try {
    identityResponse = await fetch(new URL("/.netlify/identity/user", site), {
      headers: { Authorization: authorization },
      redirect: "error",
      signal: AbortSignal.timeout(5_000),
    });
  } catch {
    return res.status(503).json({ error: "Le service de connexion est indisponible." });
  }
  if (identityResponse.status === 401 || identityResponse.status === 403) {
    return res.status(401).json({ error: "Session expirée. Veuillez vous reconnecter." });
  }
  if (!identityResponse.ok) return res.status(503).json({ error: "Le service de connexion est indisponible." });

  const identity = await identityResponse.json().catch(() => null);
  if (typeof identity?.id !== "string" || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(identity.id)) {
    return res.status(401).json({ error: "Session invalide." });
  }
  req.identityId = identity.id;
  next();
}

export function requireAssetIdentity(req: Request, res: Response, next: NextFunction) {
  const access = req.headers.cookie?.match(/(?:^|;\s*)nf_jwt=([A-Za-z0-9._-]+)(?:;|$)/)?.[1];
  if (!req.headers.authorization && access) req.headers.authorization = `Bearer ${access}`;
  return requireIdentity(req, res, next);
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  return requireIdentity(req, res, (error?: unknown) => {
    if (error) return next(error);
    void loadProfile(req.identityId!).then((profile) => {
      if (!profile) return res.status(403).json({ error: "Complétez votre profil pour continuer." });
      req.user = profile;
      next();
    }).catch(next);
  });
}

export async function requireAuthOrBotSession(req: Request, res: Response, next: NextFunction) {
  const botToken = req.get("x-bot-session");
  if (!botToken) return requireAuth(req, res, next);
  if (!/^[a-f0-9]{32}$/i.test(botToken)) return res.status(401).json({ error: "Session bot invalide." });

  const profile = await db.get<NonNullable<AuthenticatedUser>>(
    `SELECT u.id, u.nom, u.prenom, u.username, u.telephone, u.classe, u.serie, u.theme_pref, u.lang_pref
     FROM whatsapp_bot_configs w JOIN users u ON u.id = w.user_id WHERE w.session_token = ?`,
    botToken,
  );
  if (!profile) return res.status(401).json({ error: "Session bot invalide." });
  req.user = profile;
  next();
}

export async function limitUsage(req: Request, res: Response, next: NextFunction) {
  const today = new Date().toISOString().slice(0, 10);
  const allowance = await db.get(
    `INSERT INTO request_limits (user_id, day, requests) VALUES (?, ?, 1)
     ON CONFLICT (user_id, day) DO UPDATE SET requests = request_limits.requests + 1
     WHERE request_limits.requests < 60 RETURNING requests`,
    req.user!.id, today,
  );
  if (!allowance) return res.status(429).json({ error: "Limite quotidienne atteinte. Réessayez demain." });
  next();
}

