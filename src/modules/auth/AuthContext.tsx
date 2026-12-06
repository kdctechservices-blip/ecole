import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch, setAuthToken } from '../../lib/api';
import type { AuthUser, SchoolSettings } from '../../types/database';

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
        const status = await apiFetch<{ needsBootstrap: boolean }>('/api/auth/status');
        setNeedsBootstrap(status.needsBootstrap);
      } catch {
        // Offline or unreachable
      } finally {
        setIsLoading(false);
      }
    };
    void checkStatus();
  }, []);

  const login = async (email: string, password: string) => {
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
