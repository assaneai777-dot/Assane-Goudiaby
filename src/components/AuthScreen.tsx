import React, { useState } from "react";
import { Eye, EyeOff, KeyRound, ShieldCheck, UserPlus } from "lucide-react";
import { apiFetch, setAuthToken } from "../lib/api";
import type { UserProfile } from "../types";
import { BrandLogoJ } from "./BrandLogo";

const CLASSES = [
  "CI",
  "CP",
  "CE1",
  "CE2",
  "CM1",
  "CM2",
  "6e",
  "5e",
  "4e",
  "3e",
  "Seconde",
  "Première",
  "Terminale",
];

const SERIES = ["", "L1", "L2", "L'", "S1", "S2", "S3", "G / STEG", "T"];

const SECRET_QUESTIONS = [
  "Quel est le prénom de votre meilleur ami d'enfance ?",
  "Dans quelle ville ou quel quartier avez-vous commencé l'école ?",
  "Quelle est votre matière scolaire préférée ?",
  "Quel est le nom de votre premier établissement scolaire ?",
];

interface AuthScreenProps {
  onAuthenticated: (user: UserProfile) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ onAuthenticated }) => {
  const [mode, setMode] = useState<"login" | "register" | "recover">("login");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [showPwd, setShowPwd] = useState(false);

  // Login fields
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");

  // Register fields
  const [nom, setNom] = useState("");
  const [prenom, setPrenom] = useState("");
  const [username, setUsername] = useState("");
  const [telephone, setTelephone] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [secretQuestion, setSecretQuestion] = useState(SECRET_QUESTIONS[0]);
  const [secretAnswer, setSecretAnswer] = useState("");
  const [classe, setClasse] = useState("3e");
  const [serie, setSerie] = useState("");

  // Recovery fields
  const [recIdentifier, setRecIdentifier] = useState("");
  const [recQuestion, setRecQuestion] = useState("");
  const [recAnswer, setRecAnswer] = useState("");
  const [recNewPassword, setRecNewPassword] = useState("");
  const [recConfirmPassword, setRecConfirmPassword] = useState("");

  const isLycee = ["Seconde", "Première", "Terminale"].includes(classe);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSuccessMsg("");
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: UserProfile }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ identifier, password }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Erreur de connexion.");
    } finally {
      setLoading(false);
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSuccessMsg("");
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: UserProfile }>("/api/auth/register", {
        method: "POST",
        body: JSON.stringify({
          nom,
          prenom,
          username,
          telephone,
          password: regPassword,
          confirmPassword,
          secretQuestion,
          secretAnswer,
          classe,
          serie: isLycee ? serie : "",
        }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Erreur lors de l'inscription.");
    } finally {
      setLoading(false);
    }
  }

  async function handleLookupQuestion(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await apiFetch<{ secretQuestion: string }>("/api/auth/recovery/question", {
        method: "POST",
        body: JSON.stringify({ identifier: recIdentifier }),
      });
      setRecQuestion(res.secretQuestion);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Compte introuvable.");
    } finally {
      setLoading(false);
    }
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await apiFetch<{ message: string }>("/api/auth/recovery/reset", {
        method: "POST",
        body: JSON.stringify({
          identifier: recIdentifier,
          secretAnswer: recAnswer,
          newPassword: recNewPassword,
          confirmPassword: recConfirmPassword,
        }),
      });
      setSuccessMsg(res.message);
      setMode("login");
      setRecQuestion("");
      setRecAnswer("");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Impossible de réinitialiser.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 flex flex-col lg:flex-row">
      {/* Left editorial presentation */}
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
          <span>Données privées et protégées</span>
        </div>
      </div>

      {/* Right form panel */}
      <div className="lg:w-1/2 flex items-center justify-center p-6 sm:p-10 lg:p-14">
        <div className="w-full max-w-md">
          {/* Segmented switcher */}
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-900 rounded-lg mb-6">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError("");
              }}
              className={`flex-1 py-2 px-3 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === "login"
                  ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900"
              }`}
            >
              Connexion
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setError("");
              }}
              className={`flex-1 py-2 px-3 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === "register"
                  ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900"
              }`}
            >
              Inscription
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("recover");
                setError("");
              }}
              className={`flex-1 py-2 px-3 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === "recover"
                  ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900"
              }`}
            >
              Récupération
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-4 rounded-lg border border-red-200 bg-red-50 dark:border-red-900/60 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300"
            >
              {error}
            </div>
          )}

          {successMsg && (
            <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 dark:border-emerald-900/60 dark:bg-emerald-950/40 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300">
              {successMsg}
            </div>
          )}

          {mode === "login" && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <h2 className="font-display text-2xl font-bold mb-1">Content de vous revoir</h2>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Connectez-vous avec votre nom d'utilisateur ou votre numéro de téléphone.
                </p>
              </div>

              <div>
                <label className="block text-sm font-medium mb-1.5">
                  Nom d'utilisateur ou téléphone
                </label>
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="ex. moussa_3e ou 771234567"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1.5">Mot de passe</label>
                <div className="relative">
                  <input
                    type={showPwd ? "text" : "password"}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Votre mot de passe"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 pr-10 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwd(!showPwd)}
                    className="absolute right-3 top-2.5 text-slate-500 hover:text-slate-700"
                    aria-label="Afficher le mot de passe"
                  >
                    {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-medium text-sm transition-colors disabled:opacity-60"
              >
                {loading ? "Connexion..." : "Se connecter"}
              </button>
            </form>
          )}

          {mode === "register" && (
            <form onSubmit={handleRegister} className="space-y-3.5">
              <div>
                <h2 className="font-display text-2xl font-bold mb-1 flex items-center gap-2">
                  <UserPlus className="w-5 h-5 text-sky-600" />
                  Créer votre compte élève
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Sans vérification par SMS ni e-mail. Vos cours et progrès restent privés.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Prénom</label>
                  <input
                    type="text"
                    required
                    value={prenom}
                    onChange={(e) => setPrenom(e.target.value)}
                    placeholder="Awa"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Nom</label>
                  <input
                    type="text"
                    required
                    value={nom}
                    onChange={(e) => setNom(e.target.value)}
                    placeholder="Diop"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Nom d'utilisateur</label>
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="awa_diop"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Téléphone</label>
                  <input
                    type="tel"
                    required
                    value={telephone}
                    onChange={(e) => setTelephone(e.target.value)}
                    placeholder="77 000 00 00"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Classe</label>
                  <select
                    value={classe}
                    onChange={(e) => setClasse(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
                  >
                    {CLASSES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                {isLycee && (
                  <div>
                    <label className="block text-xs font-medium mb-1">Série</label>
                    <select
                      value={serie}
                      onChange={(e) => setSerie(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
                    >
                      {SERIES.map((s) => (
                        <option key={s || "none"} value={s}>
                          {s || "Choisir..."}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Mot de passe (6+ car.)</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Confirmation</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">
                  Question secrète de récupération
                </label>
                <select
                  value={secretQuestion}
                  onChange={(e) => setSecretQuestion(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
                >
                  {SECRET_QUESTIONS.map((q) => (
                    <option key={q} value={q}>
                      {q}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Réponse secrète</label>
                <input
                  type="text"
                  required
                  value={secretAnswer}
                  onChange={(e) => setSecretAnswer(e.target.value)}
                  placeholder="À retenir en cas d'oubli du mot de passe"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-medium text-sm transition-colors disabled:opacity-60"
              >
                {loading ? "Création du compte..." : "Commencer à étudier"}
              </button>
            </form>
          )}

          {mode === "recover" && (
            <div className="space-y-4">
              <div>
                <h2 className="font-display text-2xl font-bold mb-1 flex items-center gap-2">
                  <KeyRound className="w-5 h-5 text-sky-600" />
                  Récupérer votre accès
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Vérifiez votre identité grâce à votre question secrète personnelle.
                </p>
              </div>

              {!recQuestion ? (
                <form onSubmit={handleLookupQuestion} className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium mb-1.5">
                      Nom d'utilisateur ou téléphone
                    </label>
                    <input
                      type="text"
                      required
                      value={recIdentifier}
                      onChange={(e) => setRecIdentifier(e.target.value)}
                      placeholder="Votre identifiant"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-medium text-sm"
                  >
                    Afficher ma question secrète
                  </button>
                </form>
              ) : (
                <form onSubmit={handleResetPassword} className="space-y-3.5">
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 p-3 text-sm">
                    <span className="font-medium block text-xs text-slate-500 mb-1">
                      Question secrète :
                    </span>
                    {recQuestion}
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Votre réponse secrète</label>
                    <input
                      type="text"
                      required
                      value={recAnswer}
                      onChange={(e) => setRecAnswer(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Nouveau mot de passe</label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={recNewPassword}
                      onChange={(e) => setRecNewPassword(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Confirmer le mot de passe</label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={recConfirmPassword}
                      onChange={(e) => setRecConfirmPassword(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-medium text-sm"
                  >
                    Réinitialiser le mot de passe
                  </button>
                </form>
              )}

              <div className="flex items-center gap-2 text-xs text-slate-500 pt-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Protection des comptes mineurs · Mots de passe chiffrés sur le serveur</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
