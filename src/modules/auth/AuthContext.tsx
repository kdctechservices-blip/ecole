import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch, setAuthToken } from '../../lib/api';
import {
  isSupabaseConfigured,
  supabaseAuthService,
  fetchMyProfile,
} from '../../lib/supabaseServices';
import type { AuthUser, RoleCode, SchoolSettings } from '../../types/database';

interface AuthContextValue {
  user: AuthUser | null;
  settings: SchoolSettings | null;
  needsBootstrap: boolean;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  bootstrap: (payload: {
    email: string;
    fullName: string;
    password: string;
    provisionSamplePasswords: boolean;
  }) => Promise<void>;
  logout: () => void;
  refreshSettings: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/** Pont Express : valide un token Supabase et renvoie un token de session local + l'utilisateur. */
async function bridgeSupabaseSession(supabaseToken: string): Promise<{ token: string; user: AuthUser }> {
  return apiFetch<{ token: string; user: AuthUser }>('/api/auth/supabase-bridge', {
    method: 'POST',
    body: JSON.stringify({ supabaseToken }),
  });
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [settings, setSettings] = useState<SchoolSettings | null>(null);
  const [needsBootstrap, setNeedsBootstrap] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  const refreshSettings = useCallback(async () => {
    try {
      const s = await apiFetch<SchoolSettings>('/api/settings');
      setSettings(s);
    } catch {
      // Ignore before auth
    }
  }, []);

  useEffect(() => {
    const checkStatus = async () => {
      try {
        if (isSupabaseConfigured) {
          // Mode Supabase : récupération de la session + état de bootstrap
          const { session } = await supabaseAuthService.getSession();
          if (session?.access_token) {
            try {
              const bridged = await bridgeSupabaseSession(session.access_token);
              setAuthToken(bridged.token);
              setUser(bridged.user);
            } catch {
              setUser(null);
            }
          }
          try {
            setNeedsBootstrap(await supabaseAuthService.needsBootstrap());
          } catch {
            setNeedsBootstrap(false);
          }
        } else {
          // Mode SQLite local : repli sur l'API Express existante
          const status = await apiFetch<{ needsBootstrap: boolean }>('/api/auth/status');
          setNeedsBootstrap(status.needsBootstrap);
        }
      } catch {
        // Offline or unreachable
      } finally {
        setIsLoading(false);
      }
    };
    void checkStatus();
  }, []);

  // Synchronisation des changements de session (refresh token, déconnexion elsewhere…)
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const unsubscribe = supabaseAuthService.onAuthStateChange(async (_event, session) => {
      if (session?.access_token) {
        try {
          const bridged = await bridgeSupabaseSession(session.access_token);
          setAuthToken(bridged.token);
          setUser(bridged.user);
        } catch {
          setAuthToken(null);
          setUser(null);
        }
      } else {
        setAuthToken(null);
        setUser(null);
      }
    });
    return unsubscribe;
  }, []);

  const login = async (email: string, password: string) => {
    if (isSupabaseConfigured) {
      const result = await supabaseAuthService.signIn(email, password);
      const bridged = await bridgeSupabaseSession(result.accessToken);
      setAuthToken(bridged.token);
      setUser(bridged.user);
      setNeedsBootstrap(false);
      await refreshSettings();
      return;
    }
    const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setAuthToken(res.token);
    setUser(res.user);
    setNeedsBootstrap(false);
    await refreshSettings();
  };

  const bootstrap = async (payload: {
    email: string;
    fullName: string;
    password: string;
    provisionSamplePasswords: boolean;
  }) => {
    if (isSupabaseConfigured) {
      await supabaseAuthService.signUp(payload.email, payload.password, payload.fullName);
      // L'utilisateur est créé : on attitre le rôle admin si l'établissement est vierge
      await supabaseAuthService.assignBootstrapAdmin();
      // La session est déjà active après signUp (autoconfirm activé sur le projet)
      const session = await supabaseAuthService.getSession();
      if (session.session?.access_token) {
        const bridged = await bridgeSupabaseSession(session.session.access_token);
        setAuthToken(bridged.token);
        let finalUser = bridged.user;
        try {
          const profile = await fetchMyProfile();
          if (profile) finalUser = { ...finalUser, roles: profile.roles };
        } catch {
          // Garde le profil du pont
        }
        setUser(finalUser);
      }
      setNeedsBootstrap(false);
      await refreshSettings();
      return;
    }
    const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/bootstrap', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setAuthToken(res.token);
    setUser(res.user);
    setNeedsBootstrap(false);
    await refreshSettings();
  };

  const logout = () => {
    if (isSupabaseConfigured) {
      void supabaseAuthService.signOut();
    }
    setAuthToken(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{ user, settings, needsBootstrap, isLoading, login, bootstrap, logout, refreshSettings }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

export type { RoleCode };
