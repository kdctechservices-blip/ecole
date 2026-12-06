-- EDUGEST — Migration 0005: RPC de contexte utilisateur (pont serveur ↔ Supabase Auth)
-- Exposé au serveur Express (service_role) pour mapper un utilisateur Supabase
-- vers le contexte complet attendu par l'API (profil, rôles, liens staff/parent/élève).

CREATE OR REPLACE FUNCTION public.get_user_context(target_user_id UUID)
RETURNS TABLE (
  id UUID,
  email TEXT,
  full_name TEXT,
  phone TEXT,
  roles TEXT[],
  is_active BOOLEAN,
  must_change_password BOOLEAN,
  staff_id UUID,
  guardian_id UUID,
  student_id UUID
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    p.id,
    p.email,
    p.full_name,
    p.phone,
    ARRAY(
      SELECT r.code
      FROM public.user_roles ur
      JOIN public.roles r ON r.id = ur.role_id
      WHERE ur.user_id = target_user_id
    ),
    p.is_active,
    p.must_change_password,
    s.id,
    g.id,
    st.id
  FROM public.profiles p
  LEFT JOIN public.staff s ON s.profile_id = target_user_id
  LEFT JOIN public.guardians g ON g.profile_id = target_user_id
  LEFT JOIN public.students st ON st.profile_id = target_user_id
  WHERE p.id = target_user_id;
$$;
