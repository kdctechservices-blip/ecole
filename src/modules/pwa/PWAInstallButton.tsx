import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from './usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="inline-flex items-center gap-2 rounded-lg bg-blue-900 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="h-3.5 w-3.5" />
        Installer l’app
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Smartphone className="h-3.5 w-3.5" />
        {isIOS ? 'Installer sur iOS' : 'Guide PWA'}
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl">
            <div className="flex items-center justify-between gap-4">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Installer EDUGEST sur votre appareil
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="Fermer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-sm text-slate-600 dark:text-slate-300">
              {isIOS ? (
                <>
                  <p>Sur iPhone ou iPad (Safari) :</p>
                  <ol className="list-decimal pl-5 space-y-1.5">
                    <li>Touchez le bouton <strong>Partager</strong> dans la barre Safari.</li>
                    <li>Faites défiler et touchez <strong>Sur l’écran d’accueil</strong>.</li>
                    <li>Confirmez en appuyant sur <strong>Ajouter</strong>.</li>
                  </ol>
                </>
              ) : (
                <>
                  <p>Sur ordinateur (Windows, macOS, Linux) ou Android :</p>
                  <ol className="list-decimal pl-5 space-y-1.5">
                    <li>Ouvrez EDUGEST dans Chrome, Edge ou un navigateur compatible PWA.</li>
                    <li>Cliquez sur l’icône <strong>Installer</strong> dans la barre d’adresse ou dans le menu du navigateur.</li>
                    <li>L’application s’ouvrira en fenêtre autonome (mode standalone).</li>
                  </ol>
                </>
              )}
              <p className="text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
                Note hors ligne : la préparation des appels et les brouillons de notes sont sauvegardés localement ; les paiements et publications officielles nécessitent une confirmation serveur.
              </p>
            </div>
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer"
              >
                Compris
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
