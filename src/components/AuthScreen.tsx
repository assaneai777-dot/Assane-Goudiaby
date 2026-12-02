import React, { useEffect, useRef, useState } from "react";
import { acceptInvite, getUser, handleAuthCallback, login, logout, requestPasswordRecovery, signup, updateUser } from "@netlify/identity";
import { apiFetch } from "../lib/api";
import type { UserProfile } from "../types";
import { BrandLogoJ } from "./BrandLogo";

const CLASSES = ["CI", "CP", "CE1", "CE2", "CM1", "CM2", "6e", "5e", "4e", "3e", "Seconde", "Première", "Terminale"];
const SERIES = ["L1", "L2", "L'", "S1", "S2", "S3", "G / STEG", "T"];
const INPUT_CLASS = "w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm focus-visible:outline-2 focus-visible:outline-sky-600";
const BUTTON_CLASS = "w-full rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-60";

type Mode = "login" | "register" | "recover" | "reset" | "invite" | "profile";
const TABS = { login: "Connexion", register: "Inscription", recover: "Récupération" } as const;
const FIELDS: Record<Mode, [string, string, string]> = {
  login: ["Content de vous revoir", "Connectez-vous avec votre adresse e-mail.", "Se connecter"],
  register: ["Créer un compte", "Un lien de confirmation sera envoyé à votre adresse e-mail.", "Créer mon compte"],
  recover: ["Mot de passe oublié ?", "Recevez un lien pour choisir un nouveau mot de passe.", "Envoyer le lien"],
  reset: ["Nouveau mot de passe", "Choisissez un nouveau mot de passe pour votre compte.", "Enregistrer le mot de passe"],
  invite: ["Accepter l’invitation", "Choisissez un mot de passe pour activer votre compte.", "Activer mon compte"],
  profile: ["Votre profil scolaire", "Indiquez votre classe pour obtenir des activités adaptées à votre niveau.", "Ouvrir mon espace"],
};

interface AuthScreenProps {
  onAuthenticated: (user: UserProfile) => void;
}

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const started = useRef(false);
  const inviteToken = useRef<string | null>(null);
  const [mode, setMode] = useState<Mode>("login");
  const [initializing, setInitializing] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [classe, setClasse] = useState("3e");
  const highSchool = ["Seconde", "Première", "Terminale"].includes(classe);
  const credentials = mode === "login" || mode === "register" || mode === "recover";
  const [title, description, action] = FIELDS[mode];

  async function openProfile() {
    const { user } = await apiFetch<{ user: UserProfile | null }>("/api/auth/me");
    if (user) onAuthenticated(user);
    else setMode("profile");
  }

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    async function restoreSession() {
      try {
        const callback = await handleAuthCallback();
        if (callback?.type === "recovery") setMode("reset");
        else if (callback?.type === "invite" && callback.token) {
          inviteToken.current = callback.token;
          setMode("invite");
        } else if (callback?.user || await getUser()) await openProfile();
      } catch {
        setError("Impossible d’ouvrir la session. Reconnectez-vous ou demandez un nouveau lien.");
      } finally {
        setInitializing(false);
      }
    }
    void restoreSession();
  }, []);

  function switchMode(next: Mode) {
    setMode(next);
    setError("");
    setNotice("");
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    setLoading(true);
    const data = new FormData(event.currentTarget);
    const email = String(data.get("email") ?? "").trim();
    const password = String(data.get("password") ?? "");
    try {
      if (mode === "profile") {
        const { user } = await apiFetch<{ user: UserProfile }>("/api/auth/profile", {
          method: "POST",
          body: JSON.stringify({ nom: data.get("nom"), prenom: data.get("prenom"), classe, serie: highSchool ? data.get("serie") : "" }),
        });
        onAuthenticated(user);
      } else if (mode === "login") {
        await login(email, password);
        await openProfile();
      } else if (mode === "register") {
        await signup(email, password);
        if (await getUser()) await openProfile();
        else {
          setMode("login");
          setNotice("Vérifiez votre boîte mail et ouvrez le lien de confirmation pour accéder à Jäng AI.");
        }
      } else if (mode === "recover") {
        await requestPasswordRecovery(email);
        setNotice("Si un compte est associé à cette adresse, vous recevrez un lien de récupération.");
      } else if (mode === "reset") {
        await updateUser({ password });
        await openProfile();
      } else if (inviteToken.current) {
        await acceptInvite(inviteToken.current, password);
        inviteToken.current = null;
        await openProfile();
      }
    } catch (err) {
      const messages: Record<Mode, string> = {
        login: "Connexion impossible. Vérifiez vos identifiants et confirmez votre adresse e-mail.",
        register: "Inscription impossible. Vérifiez l’adresse e-mail ou essayez de vous connecter.",
        recover: "Le lien n’a pas pu être envoyé. Réessayez dans quelques instants.",
        reset: "Impossible de modifier le mot de passe. Demandez un nouveau lien si nécessaire.",
        invite: "Cette invitation n’a pas pu être acceptée.",
        profile: "Impossible d’enregistrer votre profil.",
      };
      setError(mode === "profile" && err instanceof Error ? err.message : messages[mode]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 flex flex-col lg:flex-row">
        <div className="lg:w-1/2 relative overflow-hidden bg-slate-900 text-white flex flex-col justify-between p-8 lg:p-14">
        <img
          src="/src/assets/images/hero_senegal_study_1796203051511.jpg"
          alt="Élève sénégalais étudiant avec Jäng AI"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-900/70 to-slate-900/40" />

        <div className="relative z-10 flex items-center gap-3">
          <BrandLogoJ size={40} />
          <span className="font-display text-2xl font-bold tracking-tight">Jäng AI</span>
        </div>

        <div className="relative z-10 my-10 max-w-xl">
          <p className="text-sm font-medium text-sky-300 mb-3">
            Sénégal · Du CI à la Terminale · Gratuit (0 F CFA)
          </p>
          <h1 className="font-display text-3xl lg:text-5xl font-bold tracking-tight leading-tight mb-5 text-balance">
            Apprendre, comprendre et réussir.
          </h1>
          <p className="text-slate-200 text-base leading-relaxed">
            Ton professeur particulier disponible à tout moment : explications adaptées à ta classe, dictées vocales corrigées, lecture guidée, méthodologie du français, révisions ciblées et cahier numérique.
          </p>
        </div>

        <div className="relative z-10 text-xs text-slate-300 flex flex-wrap items-center gap-4 border-t border-white/15 pt-5">
          <span>Créé par Assane Moussa Goudiaby — Sénégal</span>
          <span aria-hidden="true">·</span>
          <span>Espace personnel</span>
        </div>
      </div>

      <div className="lg:w-1/2 flex items-center justify-center p-6 sm:p-10 lg:p-14">
        <div className="w-full max-w-md">
          {initializing ? <p role="status" className="text-sm text-slate-600 dark:text-slate-300">Ouverture de votre espace…</p> : <>
            {credentials && <div className="mb-6 flex gap-1 rounded-lg bg-slate-200/70 p-1 dark:bg-slate-900">
              {Object.entries(TABS).map(([tab, label]) => (
                <button key={tab} type="button" aria-pressed={tab === mode} disabled={loading}
                  onClick={() => switchMode(tab as keyof typeof TABS)}
                  className={`flex-1 rounded-md px-3 py-2 text-sm font-medium ${tab === mode ? "bg-white shadow-sm dark:bg-slate-800" : "text-slate-600 dark:text-slate-400"}`}>
                  {label}
                </button>
              ))}
            </div>}
            <h2 className="mb-1 font-display text-2xl font-bold">{title}</h2>
            <p className="mb-5 text-sm text-slate-600 dark:text-slate-400">{description}</p>
            {error && <p role="alert" className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{error}</p>}
            {notice && <p role="status" className="mb-4 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">{notice}</p>}
            <form key={mode} onSubmit={handleSubmit} className="space-y-4">
              {credentials && <label className="block text-sm font-medium">
                <span className="mb-1 block">Adresse e-mail</span>
                <input className={INPUT_CLASS} type="email" name="email" autoComplete="email" required />
              </label>}
              {mode !== "recover" && mode !== "profile" && <label className="block text-sm font-medium">
                <span className="mb-1 block">Mot de passe</span>
                <input className={INPUT_CLASS} type="password" name="password" minLength={mode === "login" ? undefined : 8}
                  autoComplete={mode === "login" ? "current-password" : "new-password"} required />
              </label>}
              {mode === "profile" && <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block text-sm font-medium"><span className="mb-1 block">Prénom</span>
                    <input className={INPUT_CLASS} autoComplete="given-name" name="prenom" maxLength={80} required />
                  </label>
                  <label className="block text-sm font-medium"><span className="mb-1 block">Nom</span>
                    <input className={INPUT_CLASS} autoComplete="family-name" name="nom" maxLength={80} required />
                  </label>
                </div>
                <label className="block text-sm font-medium"><span className="mb-1 block">Classe</span>
                  <select className={INPUT_CLASS} name="classe" value={classe} onChange={(event) => setClasse(event.target.value)}>
                    {CLASSES.map((level) => <option key={level}>{level}</option>)}
                  </select>
                </label>
                {highSchool && <label className="block text-sm font-medium"><span className="mb-1 block">Série (facultatif)</span>
                  <select className={INPUT_CLASS} name="serie">
                    <option value="">Choisir une série</option>
                    {SERIES.map((track) => <option key={track}>{track}</option>)}
                  </select>
                </label>}
              </>}
              <button type="submit" disabled={loading} className={BUTTON_CLASS}>{loading ? "Traitement en cours…" : action}</button>
              {mode === "profile" && <button type="button" disabled={loading} className="text-sm font-medium text-sky-700 underline dark:text-sky-300"
                onClick={() => void logout().catch(() => undefined).finally(() => switchMode("login"))}>
                Se déconnecter
              </button>}
            </form>
          </>}
        </div>
      </div>
    </div>
  );
}
