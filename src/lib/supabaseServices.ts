/**
 * EDUGEST — Couche de services Supabase dédiée
 *
 * Exposé lorsque VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY sont configurés :
 *  - Auth : gestion de session via Supabase Auth
 *  - Data : requêtes PostgREST (RLS) + appels RPC
 *  - Profile : récupération du profil courant et de ses rôles
 *
 * Lorsque Supabase n'est pas configuré, toutes ces fonctions renvoient un repli
 * indiquant que le mode SQLite local (API Express) reste en vigueur.
 */
import { supabase, isSupabaseConfigured } from './supabase';
import type { Session, AuthChangeEvent } from '@supabase/supabase-js';
import type { AuthUser, RoleCode } from '../types/database';

export { isSupabaseConfigured };

interface AuthErrorLike {
  message: string;
}

export interface SupabaseSignInResult {
  accessToken: string;
  userId: string;
  email: string;
}

export interface SupabaseBootstrapResult {
  accessToken: string;
  userId: string;
  adminAssigned: boolean;
}

/** ---- Auth (Supabase Auth) ---- */
export const supabaseAuthService = {
  isConfigured: () => isSupabaseConfigured,

  async signIn(email: string, password: string): Promise<SupabaseSignInResult> {
    if (!supabase) throw new Error('Supabase non configuré.');
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error || !data.session) {
      throw new Error(error?.message || 'Identifiants invalides.');
    }
    return {
      accessToken: data.session.access_token,
      userId: data.session.user.id,
      email: data.session.user.email ?? email,
    };
  },

  async signUp(email: string, password: string, fullName: string): Promise<void> {
    if (!supabase) throw new Error('Supabase non configuré.');
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName } },
    });
    if (error) throw new Error(error.message);
  },

  async signOut(): Promise<void> {
    if (!supabase) return;
    await supabase.auth.signOut();
  },

  async getSession(): Promise<{ session: Session | null; error: AuthErrorLike | null }> {
    if (!supabase) return { session: null, error: null };
    const { data, error } = await supabase.auth.getSession();
    return { session: data.session, error: error ?? null };
  },

  onAuthStateChange(callback: (event: AuthChangeEvent, session: Session | null) => void) {
    if (!supabase) return () => {};
    const { data } = supabase.auth.onAuthStateChange(callback);
    return () => data.subscription.unsubscribe();
  },

  /** Attribue le rôle admin au premier utilisateur si l'établissement est vierge. */
  async assignBootstrapAdmin(): Promise<boolean> {
    if (!supabase) return false;
    const { data, error } = await supabase.rpc('bootstrap_admin_assign');
    if (error) throw new Error(error.message);
    return Boolean(data) as boolean;
  },

  /** Vrai tant qu'aucun profil n'existe (premier lancement). */
  async needsBootstrap(): Promise<boolean> {
    if (!supabase) return false;
    const { data, error } = await supabase.rpc('needs_bootstrap');
    if (error) throw new Error(error.message);
    return Boolean(data) as boolean;
  },
};

/** ---- Data : PostgREST (RLS) + RPC ---- */
export interface QueryFilters {
  [column: string]: unknown;
}

export const supabaseDataService = {
  isConfigured: () => isSupabaseConfigured,

  async select<T = Record<string, unknown>>(
    table: string,
    filters: QueryFilters = {},
    options: { limit?: number; order?: string; ascending?: boolean } = {}
  ): Promise<T[]> {
    if (!supabase) return [];
    let query = supabase.from(table).select('*');
    for (const [column, value] of Object.entries(filters)) {
      query = query.eq(column, value as never);
    }
    if (options.limit) query = query.limit(options.limit);
    if (options.order) query = query.order(options.order, { ascending: options.ascending ?? true });
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return (data ?? []) as T[];
  },

  async insert<T = Record<string, unknown>>(table: string, rows: T | T[]): Promise<T[]> {
    if (!supabase) return [];
    const { data, error } = await supabase.from(table).insert(rows as never).select();
    if (error) throw new Error(error.message);
    return (data ?? []) as T[];
  },

  async update<T = Record<string, unknown>>(
    table: string,
    filters: QueryFilters,
    patch: Partial<T>
  ): Promise<T[]> {
    if (!supabase) return [];
    let query = supabase.from(table).update(patch as never);
    for (const [column, value] of Object.entries(filters)) {
      query = query.eq(column, value as never);
    }
    const { data, error } = await query.select();
    if (error) throw new Error(error.message);
    return (data ?? []) as T[];
  },

  async remove(table: string, filters: QueryFilters): Promise<void> {
    if (!supabase) return;
    let query = supabase.from(table).delete();
    for (const [column, value] of Object.entries(filters)) {
      query = query.eq(column, value as never);
    }
    const { error } = await query;
    if (error) throw new Error(error.message);
  },

  async rpc<T>(fn: string, params: Record<string, unknown> = {}): Promise<T> {
    if (!supabase) throw new Error('Supabase non configuré.');
    const { data, error } = await supabase.rpc(fn as never, params as never);
    if (error) throw new Error(error.message);
    return data as T;
  },
};

/** ---- Profil & rôles courants (via RPC sécurisés) ---- */
interface ProfileRow {
  id: string;
  email: string;
  full_name: string;
  phone: string | null;
  avatar_url: string | null;
  is_active: boolean;
  must_change_password: boolean;
}

interface RolesRow {
  code: string;
  label: string;
}

/** Récupère le profil complet courant (id, email, nom, rôles) depuis Supabase. */
export async function fetchMyProfile(): Promise<AuthUser | null> {
  if (!supabase) return null;
  const profileRes = (await supabase.rpc('get_my_profile' as never)) as unknown as {
    data: ProfileRow[] | null;
    error: AuthErrorLike | null;
  };
  const rolesRes = (await supabase.rpc('get_my_roles' as never)) as unknown as {
    data: RolesRow[] | null;
    error: AuthErrorLike | null;
  };
  if (profileRes.error || !profileRes.data) return null;
  const profile = profileRes.data[0];
  if (!profile) return null;
  const roles = (rolesRes.data ?? []).map((r) => r.code as RoleCode);
  return {
    id: profile.id,
    email: profile.email,
    fullName: profile.full_name,
    phone: profile.phone ?? null,
    roles,
    isActive: profile.is_active,
    mustChangePassword: profile.must_change_password,
    staffId: null,
    guardianId: null,
    studentId: null,
  };
}

/** Liste les enfants rattachés au parent authentifié (portail parent). */
export async function fetchMyChildren(): Promise<
  { id: string; matricule: string; first_name: string; last_name: string; status: string }[]
> {
  if (!supabase) return [];
  const { data, error } = await supabase.rpc('get_my_children');
  if (error) throw new Error(error.message);
  return (data ?? []) as {
    id: string;
    matricule: string;
    first_name: string;
    last_name: string;
    status: string;
  }[];
}
