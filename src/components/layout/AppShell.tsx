import React, { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  UserCheck,
  Building2,
  BookOpenCheck,
  FileSpreadsheet,
  CalendarClock,
  ClipboardCheck,
  Wallet,
  Briefcase,
  Boxes,
  MessageSquare,
  FileText,
  Settings,
  LogOut,
  Moon,
  Sun,
  Menu,
  X,
  Home,
  KeyRound,
  Bell,
} from 'lucide-react';
import { useAuth } from '../../modules/auth/AuthContext';
import { apiFetch } from '../../lib/api';
import { useRealtimeUnread, isSupabaseConfigured } from '../../lib/realtime';
import { supabaseDataService } from '../../lib/supabaseServices';
import { hasPermission, ROLE_LABELS, type AppPermission } from '../../shared/rbac';
import { Modal } from '../ui/Modal';
import { PWAInstallButton } from '../../modules/pwa/PWAInstallButton';
import { OfflineSyncBanner } from '../../modules/pwa/OfflineSyncCenter';

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  permission?: AppPermission;
}

const ALL_NAV: NavItem[] = [
  { to: '/', label: 'Tableau de bord', icon: LayoutDashboard, permission: 'dashboard.view' },
  { to: '/parent', label: 'Portail Parent', icon: Home, permission: 'portal.parent' },
  { to: '/eleve', label: 'Portail Élève', icon: Home, permission: 'portal.student' },
  { to: '/eleves', label: 'Élèves', icon: Users, permission: 'students.view' },
  { to: '/parents', label: 'Parents & Tuteurs', icon: UserCheck, permission: 'guardians.manage' },
  { to: '/organisation', label: 'Organisation', icon: Building2, permission: 'organization.manage' },
  { to: '/notes', label: 'Notes & Évaluations', icon: BookOpenCheck, permission: 'grades.entry' },
  { to: '/bulletins', label: 'Bulletins & Conseils', icon: FileSpreadsheet, permission: 'reports.manage' },
  { to: '/emplois-du-temps', label: 'Emplois du temps', icon: CalendarClock, permission: 'timetables.view' },
  { to: '/absences', label: 'Absences & Discipline', icon: ClipboardCheck, permission: 'attendance.record' },
  { to: '/finances', label: 'Finances & Caisse', icon: Wallet, permission: 'finance.view' },
  { to: '/personnel', label: 'Personnel', icon: Briefcase, permission: 'staff.view' },
  { to: '/campus', label: 'Services Campus', icon: Boxes, permission: 'dashboard.view' },
  { to: '/communication', label: 'Communication', icon: MessageSquare, permission: 'dashboard.view' },
  { to: '/documents', label: 'Centre Documentaire', icon: FileText, permission: 'documents.generate' },
  { to: '/parametres', label: 'Paramètres & RBAC', icon: Settings, permission: 'settings.manage' },
];

export const AppShell: React.FC = () => {
  const { user, settings, logout } = useAuth();
  const [dark, setDark] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwMsg, setPwMsg] = useState<string | null>(null);
  const [pwErr, setPwErr] = useState<string | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<
    Array<{ id: string; title: string; body: string; created_at: string; link?: string | null }>
  >([]);
  const location = useLocation();

  // Compteur non lu en temps réel (Supabase Realtime) ; repli neutre si non configuré
  const { notifications: unreadNotifications } = useRealtimeUnread(user?.id ?? null);

  const loadNotifications = async () => {
    if (!user) return;
    try {
      const rows = await supabaseDataService.select<{
        id: string;
        title: string;
        body: string;
        created_at: string;
        link: string | null;
      }>('notifications', { user_id: user.id }, { order: 'created_at', ascending: false, limit: 10 });
      setNotifications(rows);
    } catch {
      setNotifications([]);
    }
  };

  const markAllRead = async () => {
    if (!user) return;
    try {
      await supabaseDataService.update('notifications', { user_id: user.id }, { is_read: true });
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true } as never)));
      void loadNotifications();
    } catch {
      // Ignore
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwMsg(null);
    setPwErr(null);
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setPwMsg('Votre mot de passe a été modifié.');
      setCurrentPassword('');
      setNewPassword('');
    } catch (err) {
      setPwErr((err as Error).message);
    }
  };

  const toggleTheme = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle('dark', next);
  };

  const visibleNav = ALL_NAV.filter((item) => {
    if (!item.permission) return true;
    return hasPermission(user?.roles, item.permission);
  });

  const mobileQuickNav = visibleNav.slice(0, 4);
  const roleSummary = (user?.roles || []).map((r) => ROLE_LABELS[r]).join(' · ');

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="flex items-center gap-3 px-5 h-16 border-b border-slate-200 dark:border-slate-800">
          <img
            src="/src/assets/images/edugest_school_crest_1796586704528.jpg"
            alt="Logo EDUGEST"
            referrerPolicy="no-referrer"
            className="h-8 w-8 rounded-md object-cover border border-slate-200 dark:border-slate-700"
          />
          <div className="min-w-0">
            <p className="font-display text-sm font-bold tracking-tight truncate">EDUGEST</p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {settings?.school_name || 'Établissement Scolaire'}
            </p>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-blue-900 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div className="text-xs">
            <p className="font-semibold text-slate-900 dark:text-white truncate">{user?.fullName}</p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{roleSummary}</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {dark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              {dark ? 'Clair' : 'Sombre'}
            </button>
            <button
              type="button"
              onClick={() => {
                setPwMsg(null);
                setPwErr(null);
                setPwOpen(true);
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              title="Changer mon mot de passe"
            >
              <KeyRound className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
              title="Déconnexion"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 lg:pl-64 flex flex-col min-h-screen">
        <header className="no-print sticky top-0 z-30 h-14 flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur px-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden rounded-lg p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="Ouvrir le menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
              {visibleNav.find((n) => n.to === location.pathname)?.label || 'EDUGEST'}
            </span>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {isSupabaseConfigured && user && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    const next = !notifOpen;
                    setNotifOpen(next);
                    if (next) void loadNotifications();
                  }}
                  className="relative rounded-lg p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  aria-label="Notifications"
                >
                  <Bell className="h-4 w-4" />
                  {unreadNotifications > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-bold grid place-items-center">
                      {unreadNotifications}
                    </span>
                  )}
                </button>
                {notifOpen && (
                  <div className="absolute right-0 mt-2 w-80 max-w-[90vw] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg shadow-lg z-50 overflow-hidden">
                    <div className="flex items-center justify-between px-3 py-2 border-b border-slate-100 dark:border-slate-800">
                      <p className="text-xs font-semibold">Notifications</p>
                      <button
                        type="button"
                        onClick={() => void markAllRead()}
                        className="text-[11px] font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        Tout lire
                      </button>
                    </div>
                    <div className="max-h-72 overflow-y-auto">
                      {notifications.length === 0 ? (
                        <p className="px-3 py-4 text-xs text-slate-500 dark:text-slate-400">
                          Aucune notification pour le moment
                        </p>
                      ) : (
                        notifications.map((n) => (
                          <div
                            key={n.id}
                            className="px-3 py-2 border-b border-slate-100 dark:border-slate-800 last:border-0"
                          >
                            <p className="text-xs font-semibold">{n.title}</p>
                            <p className="text-[11px] text-slate-600 dark:text-slate-300 break-words">{n.body}</p>
                            <p className="text-[10px] text-slate-400 mt-0.5">
                              {new Date(n.created_at).toLocaleString('fr-FR')}
                            </p>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
            <PWAInstallButton />
            <button
              type="button"
              onClick={toggleTheme}
              className="lg:hidden rounded-lg p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="Changer de thème"
            >
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        <OfflineSyncBanner />

        <main className="flex-1 p-4 sm:p-6 lg:p-8 pb-24 lg:pb-10 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-950/50" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative w-72 max-w-[85vw] bg-white dark:bg-slate-900 h-full flex flex-col border-r border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between px-4 h-14 border-b border-slate-200 dark:border-slate-800">
              <span className="font-display font-bold text-sm">Navigation EDUGEST</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 text-slate-500 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {visibleNav.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/'}
                    onClick={() => setMobileMenuOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium ${
                        isActive
                          ? 'bg-blue-900 text-white'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`
                    }
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={logout}
                className="w-full flex items-center justify-center gap-2 rounded-lg border border-red-200 dark:border-red-900/50 py-2.5 text-xs font-semibold text-red-700 dark:text-red-400"
              >
                <LogOut className="h-4 w-4" />
                Déconnexion
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Nav */}
      <nav className="no-print lg:hidden fixed bottom-0 left-0 right-0 z-30 h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-t border-slate-200 dark:border-slate-800 grid grid-cols-4">
        {mobileQuickNav.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center gap-1 text-[10px] font-medium px-1 ${
                  isActive ? 'text-blue-900 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400'
                }`
              }
            >
              <Icon className="h-5 w-5" />
              <span className="truncate max-w-full">{item.label.split(' ')[0]}</span>
            </NavLink>
          );
        })}
      </nav>

      <Modal open={pwOpen} onClose={() => setPwOpen(false)} title="Changer mon mot de passe">
        <form onSubmit={(e) => void handleChangePassword(e)} className="space-y-4 text-sm">
          <div>
            <label className="block text-xs font-medium mb-1">Mot de passe actuel</label>
            <input type="password" required value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Nouveau mot de passe (6 caractères min.)</label>
            <input type="password" required minLength={6} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" />
          </div>
          {pwErr && <p className="text-xs text-red-600">{pwErr}</p>}
          {pwMsg && <p className="text-xs text-emerald-700">{pwMsg}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPwOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs cursor-pointer">Fermer</button>
            <button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white cursor-pointer">Mettre à jour</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
