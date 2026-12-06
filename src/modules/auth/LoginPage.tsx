import React, { useState } from 'react';
import { Lock, Mail, UserCheck, AlertCircle, CheckCircle2, ArrowRight } from 'lucide-react';
import { useAuth } from './AuthContext';
import { apiFetch } from '../../lib/api';
import { PWAInstallButton } from '../pwa/PWAInstallButton';

export const LoginPage: React.FC = () => {
  const { needsBootstrap, login, bootstrap } = useAuth();
  const [mode, setMode] = useState<'login' | 'forgot'>('login');
  const [email, setEmail] = useState(needsBootstrap ? 'admin@edugest.edu' : '');
  const [fullName, setFullName] = useState('Administrateur Principal');
  const [password, setPassword] = useState('');
  const [provisionSamples, setProvisionSamples] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await bootstrap({ email, fullName, password, provisionSamplePasswords: provisionSamples });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(email, password);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/reset-request', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      setInfo(res.message);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-slate-50 dark:bg-slate-950">
      <div className="lg:col-span-6 flex flex-col justify-between p-6 sm:p-10 lg:p-14 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img
              src="/src/assets/images/edugest_school_crest_1796586704528.jpg"
              alt="Emblème EDUGEST"
              referrerPolicy="no-referrer"
              className="h-10 w-10 rounded-lg object-cover border border-slate-200 dark:border-slate-700"
            />
            <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
              EDUGEST
            </span>
          </div>
          <PWAInstallButton />
        </div>

        <div className="mx-auto w-full max-w-md py-10">
          {needsBootstrap ? (
            <div>
              <p className="text-xs font-medium text-blue-800 dark:text-blue-400">
                Premier démarrage · Configuration de l’établissement
              </p>
              <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                Initialiser le compte Administrateur Principal
              </h1>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                Définissez les identifiants du premier administrateur pour sécuriser votre établissement et débloquer l’accès aux modules.
              </p>

              <form onSubmit={handleBootstrap} className="mt-6 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Nom complet
                  </label>
                  <div className="relative">
                    <UserCheck className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-3 py-2.5 text-sm text-slate-900 dark:text-white focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Adresse e-mail professionnelle
                  </label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-3 py-2.5 text-sm text-slate-900 dark:text-white focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Mot de passe administrateur (6 caractères min.)
                  </label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Choisissez un mot de passe"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-3 py-2.5 text-sm text-slate-900 dark:text-white focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                    />
                  </div>
                </div>

                <label className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-400 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={provisionSamples}
                    onChange={(e) => setProvisionSamples(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-blue-900 focus:ring-blue-800"
                  />
                  <span>
                    Appliquer aussi ce mot de passe initial aux comptes de test pré-créés (secrétariat, enseignants, comptabilité, infirmerie, parent, élève) pour tester chaque rôle immédiatement.
                  </span>
                </label>

                {error && (
                  <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 dark:border-red-900/50 dark:bg-red-950/40 px-3 py-2.5 text-xs text-red-700 dark:text-red-300">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {submitting ? 'Initialisation…' : 'Activer l’établissement'}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>
            </div>
          ) : mode === 'login' ? (
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Espace Direction · Personnel · Parents · Élèves
              </p>
              <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                Connexion à EDUGEST
              </h1>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                Accédez à votre environnement selon vos autorisations.
              </p>

              <form onSubmit={handleLogin} className="mt-6 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Adresse e-mail
                  </label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="nom@edugest.edu"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-3 py-2.5 text-sm text-slate-900 dark:text-white focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Mot de passe
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('forgot');
                        setError(null);
                      }}
                      className="text-xs font-medium text-blue-800 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      Mot de passe oublié ?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-3 py-2.5 text-sm text-slate-900 dark:text-white focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                    />
                  </div>
                </div>

                {error && (
                  <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 dark:border-red-900/50 dark:bg-red-950/40 px-3 py-2.5 text-xs text-red-700 dark:text-red-300">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {submitting ? 'Connexion…' : 'Se connecter'}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>

              <div className="mt-6 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 text-xs text-slate-600 dark:text-slate-400 space-y-1">
                <p className="font-medium text-slate-800 dark:text-slate-200">Comptes multi-rôles disponibles :</p>
                <p>Secrétariat : secretariat@edugest.edu · Enseignant : m.ndiaye@edugest.edu</p>
                <p>Comptabilité : comptabilite@edugest.edu · Infirmerie : infirmerie@edugest.edu</p>
                <p>Parent : parent.diallo@edugest.edu · Élève : aissatou.diallo@edugest.edu</p>
              </div>
            </div>
          ) : (
            <div>
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                Réinitialiser le mot de passe
              </h1>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                Saisissez votre adresse e-mail pour transmettre une demande de réinitialisation sécurisée.
              </p>

              <form onSubmit={handleForgot} className="mt-6 space-y-4">
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nom@edugest.edu"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:border-blue-700 focus:outline-none"
                />
                {info && (
                  <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-800">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>{info}</span>
                  </div>
                )}
                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setMode('login')}
                    className="text-xs font-medium text-slate-600 dark:text-slate-400 hover:underline cursor-pointer"
                  >
                    Retour à la connexion
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer"
                  >
                    Envoyer la demande
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400">
          EDUGEST · Maternelle · Primaire · Collège · Lycée
        </p>
      </div>

      <div className="hidden lg:col-span-6 lg:relative lg:block">
        <img
          src="/src/assets/images/campus_architecture_hero_1796586705025.jpg"
          alt="Campus scolaire EDUGEST"
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/35 to-transparent flex flex-col justify-end p-12 text-white">
          <p className="text-xs font-medium tracking-wide text-slate-200">
            Plateforme de pilotage scolaire unifiée
          </p>
          <h2 className="mt-2 text-3xl font-bold leading-tight max-w-lg">
            Pédagogie, scolarité, finances et portail familles dans un seul outil.
          </h2>
          <p className="mt-3 text-sm text-slate-200 max-w-md">
            Données historisées par année scolaire, bulletins PDF certifiés, contrôle d’accès par rôle et fonctionnement PWA sur poste et mobile.
          </p>
        </div>
      </div>
    </div>
  );
};
