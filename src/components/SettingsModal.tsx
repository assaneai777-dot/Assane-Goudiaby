import React, { useEffect } from "react";
import { Settings, X } from "lucide-react";
import type { UserProfile } from "../types";
import { BrandLogoJ } from "./BrandLogo";
import { SettingsSpace } from "./WorkspaceTools";

interface SettingsModalProps {
  open: boolean;
  user: UserProfile;
  onClose: () => void;
  onUserUpdated: (user: UserProfile) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  user,
  onClose,
  onUserUpdated,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-modal-title"
        className="w-full max-w-5xl max-h-[90vh] rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <BrandLogoJ size={32} />
            <div>
              <h2
                id="settings-modal-title"
                className="font-display text-lg font-bold flex items-center gap-2"
              >
                <Settings className="w-4 h-4 text-sky-600" />
                Paramètres Jäng AI & Bot WhatsApp
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Préférences scolaires, connexion WhatsApp par QR Code et état du système
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            aria-label="Fermer les paramètres"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 sm:p-6 overflow-y-auto">
          <SettingsSpace user={user} onUserUpdated={onUserUpdated} />
        </div>
      </div>
    </div>
  );
};
