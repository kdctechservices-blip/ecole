-- EDUGEST — Migration 0004: RLS complémentaire, bucket photos, RPC métier,
-- déclencheurs de verrouillage de trimestre et publication Realtime.
-- Complète 0002 (politiques partielles) et 0003 (triggers métier).

-- ============================================================
-- 1. Profil automatisé dès la création d'un utilisateur Auth
-- ============================================================
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$\
BEGIN
  INSERT INTO public.profiles (id, email, full_name)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', split_part(NEW.email, '@', 1))
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ============================================================
-- 2. RPC métier (SECURITY DEFINER, exposés au client via PostgREST)
-- ============================================================
CREATE OR REPLACE FUNCTION public.needs_bootstrap()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT NOT EXISTS (SELECT 1 FROM public.profiles);
$$;

CREATE OR REPLACE FUNCTION public.bootstrap_admin_assign()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  n_profiles INT;
BEGIN
  SELECT count(*) INTO n_profiles FROM public.profiles;
  IF n_profiles <= 1 THEN
    INSERT INTO public.user_roles (user_id, role_id)
    SELECT auth.uid(), r.id FROM public.roles r WHERE r.code = 'admin'
    ON CONFLICT DO NOTHING;
    RETURN TRUE;
  END IF;
  RETURN FALSE;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_my_profile()
RETURNS TABLE (
  id UUID, email TEXT, full_name TEXT, phone TEXT,
  avatar_url TEXT, is_active BOOLEAN, must_change_password BOOLEAN
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.id, p.email, p.full_name, p.phone, p.avatar_url, p.is_active, p.must_change_password
  FROM public.profiles p WHERE p.id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.get_my_roles()
RETURNS TABLE (code TEXT, label TEXT)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT r.code, r.label
  FROM public.user_roles ur
  JOIN public.roles r ON r.id = ur.role_id
  WHERE ur.user_id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.get_my_children()
RETURNS TABLE (id UUID, matricule TEXT, first_name TEXT, last_name TEXT, status TEXT)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT s.id, s.matricule, s.first_name, s.last_name, s.status
  FROM public.students s
  JOIN public.student_guardians sg ON sg.student_id = s.id
  JOIN public.guardians g ON g.id = sg.guardian_id
  WHERE g.profile_id = auth.uid();
$$;

-- ============================================================
-- 3. Bucket photos élèves + politiques Storage
-- ============================================================
INSERT INTO storage.buckets (id, name, public)
VALUES ('photos', 'photos', FALSE)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "photos_read_authenticated" ON storage.objects
  FOR SELECT USING (bucket_id = 'photos' AND auth.uid() IS NOT NULL);

CREATE POLICY "photos_write_staff" ON storage.objects
  FOR ALL USING (
    bucket_id = 'photos'
    AND public.has_any_role(ARRAY['admin', 'director', 'secretary', 'pedagogic_lead'])
  );

CREATE POLICY "staff_documents_staff_admin" ON storage.objects
  FOR ALL USING (
    bucket_id = 'staff-documents'
    AND public.has_any_role(ARRAY['admin', 'director'])
  );

-- ============================================================
-- 4. Politiques RLS complémentaires (tables sans politique dans 0002)
-- ============================================================
-- Paramétrage & RBAC
CREATE POLICY "profiles_select_own_or_staff" ON profiles
  FOR SELECT USING (id = auth.uid() OR public.has_any_role(ARRAY['admin', 'director', 'secretary']));
CREATE POLICY "profiles_insert_own" ON profiles
  FOR INSERT WITH CHECK (id = auth.uid());
CREATE POLICY "profiles_update_own_or_staff" ON profiles
  FOR UPDATE USING (id = auth.uid() OR public.has_any_role(ARRAY['admin', 'director', 'secretary']))
  WITH CHECK (id = auth.uid() OR public.has_any_role(ARRAY['admin', 'director', 'secretary']));

CREATE POLICY "roles_select_authenticated" ON roles
  FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "roles_write_admin" ON roles
  FOR ALL USING (public.has_any_role(ARRAY['admin', 'director']));

CREATE POLICY "permissions_select_authenticated" ON permissions
  FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "permissions_write_admin" ON permissions
  FOR ALL USING (public.has_any_role(ARRAY['admin', 'director']));

CREATE POLICY "role_permissions_select_authenticated" ON role_permissions
  FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "role_permissions_write_admin" ON role_permissions
  FOR ALL USING (public.has_any_role(ARRAY['admin', 'director']));

CREATE POLICY "user_roles_select_own_or_admin" ON user_roles
  FOR SELECT USING (user_id = auth.uid() OR public.has_any_role(ARRAY['admin', 'director']));
CREATE POLICY "user_roles_write_admin" ON user_roles
  FOR ALL USING (public.has_any_role(ARRAY['admin', 'director']));

-- Organisation
CREATE POLICY "terms_select_authenticated" ON terms
  FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "terms_write_admin" ON terms
  FOR ALL USING (public.has_any_role(ARRAY['admin', 'director', 'pedagogic_lead']));

CREATE POLICY "rooms_select_authenticated" ON rooms
  FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "rooms_write_admin" ON rooms
  FOR ALL USING (public.has_any_role(ARRAY['admin', 'director', 'pedagogic_lead']));

CREATE POLICY "class_subjects_select_authenticated" ON class_subjects
  FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "class_subjects_write_admin" ON class_subjects
  FOR ALL USING (public.has_any_role(ARRAY['admin', 'director', 'pedagogic_lead']));

CREATE POLICY "staff_select_authenticated" ON staff
  FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "staff_write_admin" ON staff
  FOR ALL USING (public.has_any_role(ARRAY['admin', 'director']));

CREATE POLICY "teacher_assignments_select_authenticated" ON teacher_assignments
  FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "teacher_assignments_write_admin" ON teacher_assignments
  FOR ALL USING (public.has_any_role(ARRAY['admin', 'director', 'pedagogic_lead']));

-- Parents & liens
CREATE POLICY "guardians_select_own_or_staff" ON guardians
  FOR SELECT USING (profile_id = auth.uid() OR public.has_any_role(ARRAY['admin', 'director', 'secretary']));
CREATE POLICY "guardians_insert_own_or_staff" ON guardians
  FOR INSERT WITH CHECK (profile_id = auth.uid() OR public.has_any_role(ARRAY['admin', 'director', 'secretary']));
CREATE POLICY "guardians_update_own_or_staff" ON guardians
  FOR UPDATE USING (profile_id = auth.uid() OR public.has_any_role(ARRAY['admin', 'director', 'secretary']))
  WITH CHECK (profile_id = auth.uid() OR public.has_any_role(ARRAY['admin', 'director', 'secretary']));

CREATE POLICY "student_guardians_select_related" ON student_guardians
  FOR SELECT USING (
    public.has_any_role(ARRAY['admin', 'director', 'secretary'])
    OR EXISTS (
      SELECT 1 FROM public.guardians g WHERE g.id = student_guardians.guardian_id AND g.profile_id = auth.uid()
    )
  );
CREATE POLICY "student_guardians_insert_own_guardian" ON student_guardians
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.guardians g WHERE g.id = student_guardians.guardian_id AND g.profile_id = auth.uid()
    )
    OR public.has_any_role(ARRAY['admin', 'director', 'secretary'])
  );
CREATE POLICY "student_guardians_delete_own_or_admin" ON student_guardians
  FOR DELETE USING (
    EXISTS (
      SELECT 1 FROM public.guardians g WHERE g.id = student_guardians.guardian_id AND g.profile_id = auth.uid()
    )
    OR public.has_any_role(ARRAY['admin', 'director', 'secretary'])
  );

CREATE POLICY "student_documents_select_related" ON student_documents
  FOR SELECT USING (
    public.has_any_role(ARRAY['admin', 'director', 'secretary'])
    OR public.is_parent_of(student_id)
  );
CREATE POLICY "student_documents_insert_related" ON student_documents
  FOR INSERT WITH CHECK (
    public.has_any_role(ARRAY['admin', 'director', 'secretary'])
    OR public.is_parent_of(student_id)
  );
CREATE POLICY "student_documents_delete_admin" ON student_documents
  FOR DELETE USING (public.has_any_role(ARRAY['admin', 'director', 'secretary']));

CREATE POLICY "enrollments_select_related" ON enrollments
  FOR SELECT USING (
    public.has_any_role(ARRAY['admin', 'director', 'secretary', 'teacher', 'pedagogic_lead'])
    OR public.is_parent_of(student_id)
  );
CREATE POLICY "enrollments_write_admin" ON enrollments
  FOR ALL USING (public.has_any_role(ARRAY['admin', 'director', 'secretary']));

-- Pédagogie
CREATE POLICY "grading_schemes_select_authenticated" ON grading_schemes
  FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "grading_schemes_write_admin" ON grading_schemes
  FOR ALL USING (public.has_any_role(ARRAY['admin', 'director', 'pedagogic_lead']));

CREATE POLICY "evaluations_select_related" ON evaluations
  FOR SELECT USING (
    public.has_any_role(ARRAY['admin', 'director', 'secretary', 'pedagogic_lead'])
    OR public.is_teacher_of_class(class_id)
  );
CREATE POLICY "evaluations_write_related" ON evaluations
  FOR ALL USING (
    public.has_any_role(ARRAY['admin', 'director', 'pedagogic_lead'])
    OR public.is_teacher_of_class(class_id)
  );

CREATE POLICY "report_card_publications_select_admin" ON report_card_publications
  FOR SELECT USING (public.has_any_role(ARRAY['admin', 'director', 'secretary', 'pedagogic_lead']));
CREATE POLICY "report_card_publications_insert_admin" ON report_card_publications
  FOR INSERT WITH CHECK (public.has_any_role(ARRAY['admin', 'director', 'pedagogic_lead']));

CREATE POLICY "timetables_select_authenticated" ON timetables
  FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "timetables_write_admin" ON timetables
  FOR ALL USING (public.has_any_role(ARRAY['admin', 'director', 'pedagogic_lead']));

CREATE POLICY "timetable_slots_select_authenticated" ON timetable_slots
  FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "timetable_slots_write_admin" ON timetable_slots
  FOR ALL USING (public.has_any_role(ARRAY['admin', 'director', 'pedagogic_lead']));

-- Vie scolaire
CREATE POLICY "attendance_select_related" ON attendance_records
  FOR SELECT USING (
    public.has_any_role(ARRAY['admin', 'director', 'secretary', 'supervisor', 'pedagogic_lead'])
    OR public.is_teacher_of_class(class_id)
    OR public.is_parent_of(student_id)
  );
CREATE POLICY "attendance_insert_related" ON attendance_records
  FOR INSERT WITH CHECK (
    public.has_any_role(ARRAY['admin', 'director', 'secretary', 'supervisor'])
    OR public.is_teacher_of_class(class_id)
  );
CREATE POLICY "attendance_update_admin" ON attendance_records
  FOR UPDATE USING (public.has_any_role(ARRAY['admin', 'director', 'secretary', 'supervisor']))
  WITH CHECK (public.has_any_role(ARRAY['admin', 'director', 'secretary', 'supervisor']));

CREATE POLICY "absence_justifications_select_related" ON absence_justifications
  FOR SELECT USING (
    submitted_by = auth.uid()
    OR public.has_any_role(ARRAY['admin', 'director', 'supervisor'])
  );
CREATE POLICY "absence_justifications_insert_own" ON absence_justifications
  FOR INSERT WITH CHECK (submitted_by = auth.uid());
CREATE POLICY "absence_justifications_update_admin" ON absence_justifications
  FOR UPDATE USING (public.has_any_role(ARRAY['admin', 'director', 'supervisor']))
  WITH CHECK (public.has_any_role(ARRAY['admin', 'director', 'supervisor']));

CREATE POLICY "disciplinary_actions_select_related" ON disciplinary_actions
  FOR SELECT USING (
    public.has_any_role(ARRAY['admin', 'director', 'supervisor'])
    OR public.is_teacher_of_class((SELECT class_id FROM enrollments e WHERE e.student_id = disciplinary_actions.student_id AND e.status = 'active' LIMIT 1))
    OR public.is_parent_of(student_id)
  );
CREATE POLICY "disciplinary_actions_write_admin" ON disciplinary_actions
  FOR ALL USING (public.has_any_role(ARRAY['admin', 'director', 'supervisor']));

-- Finances
CREATE POLICY "fee_types_select_authenticated" ON fee_types
  FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "fee_types_write_admin" ON fee_types
  FOR ALL USING (public.has_any_role(ARRAY['admin', 'director', 'accountant']));

CREATE POLICY "cash_sessions_select_related" ON cash_sessions
  FOR SELECT USING (
    cashier_id = auth.uid()
    OR public.has_any_role(ARRAY['admin', 'director', 'accountant'])
  );
CREATE POLICY "cash_sessions_insert_admin" ON cash_sessions
  FOR INSERT WITH CHECK (public.has_any_role(ARRAY['admin', 'director', 'accountant']));
CREATE POLICY "cash_sessions_update_admin" ON cash_sessions
  FOR UPDATE USING (public.has_any_role(ARRAY['admin', 'director', 'accountant']))
  WITH CHECK (public.has_any_role(ARRAY['admin', 'director', 'accountant']));

CREATE POLICY "payment_allocations_select_related" ON payment_allocations
  FOR SELECT USING (
    public.has_any_role(ARRAY['admin', 'director', 'accountant', 'cashier'])
    OR public.is_parent_of(
      (SELECT student_id FROM payments p WHERE p.id = payment_allocations.payment_id)
    )
  );
CREATE POLICY "payment_allocations_insert_admin" ON payment_allocations
  FOR INSERT WITH CHECK (public.has_any_role(ARRAY['admin', 'director', 'accountant', 'cashier']));

CREATE POLICY "receipts_select_related" ON receipts
  FOR SELECT USING (
    public.has_any_role(ARRAY['admin', 'director', 'accountant', 'cashier'])
    OR public.is_parent_of(
      (SELECT student_id FROM payments p WHERE p.id = receipts.payment_id)
    )
  );
CREATE POLICY "receipts_insert_admin" ON receipts
  FOR INSERT WITH CHECK (public.has_any_role(ARRAY['admin', 'director', 'accountant', 'cashier']));

CREATE POLICY "expenses_select_admin" ON expenses
  FOR SELECT USING (public.has_any_role(ARRAY['admin', 'director', 'accountant']));
CREATE POLICY "expenses_write_admin" ON expenses
  FOR ALL USING (public.has_any_role(ARRAY['admin', 'director', 'accountant']));

-- Services campus
CREATE POLICY "library_books_select_authenticated" ON library_books
  FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "library_books_write_librarian" ON library_books
  FOR ALL USING (public.has_any_role(ARRAY['admin', 'director', 'librarian']));

CREATE POLICY "book_copies_select_authenticated" ON book_copies
  FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "book_copies_write_librarian" ON book_copies
  FOR ALL USING (public.has_any_role(ARRAY['admin', 'director', 'librarian']));

CREATE POLICY "book_loans_select_related" ON book_loans
  FOR SELECT USING (
    public.has_any_role(ARRAY['admin', 'director', 'librarian'])
    OR public.is_parent_of(student_id)
  );
CREATE POLICY "book_loans_write_librarian" ON book_loans
  FOR ALL USING (public.has_any_role(ARRAY['admin', 'director', 'librarian']));

CREATE POLICY "vehicles_select_authenticated" ON vehicles
  FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "vehicles_write_transport" ON vehicles
  FOR ALL USING (public.has_any_role(ARRAY['admin', 'director', 'transport_lead']));

CREATE POLICY "transport_routes_select_authenticated" ON transport_routes
  FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "transport_routes_write_transport" ON transport_routes
  FOR ALL USING (public.has_any_role(ARRAY['admin', 'director', 'transport_lead']));

CREATE POLICY "transport_assignments_select_related" ON transport_assignments
  FOR SELECT USING (
    public.has_any_role(ARRAY['admin', 'director', 'transport_lead'])
    OR public.is_parent_of(student_id)
  );
CREATE POLICY "transport_assignments_write_transport" ON transport_assignments
  FOR ALL USING (public.has_any_role(ARRAY['admin', 'director', 'transport_lead']));

CREATE POLICY "canteen_menus_select_authenticated" ON canteen_menus
  FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "canteen_menus_write_canteen" ON canteen_menus
  FOR ALL USING (public.has_any_role(ARRAY['admin', 'director', 'canteen_lead']));

CREATE POLICY "meal_subscriptions_select_related" ON meal_subscriptions
  FOR SELECT USING (
    public.has_any_role(ARRAY['admin', 'director', 'canteen_lead'])
    OR public.is_parent_of(student_id)
  );
CREATE POLICY "meal_subscriptions_write_canteen" ON meal_subscriptions
  FOR ALL USING (public.has_any_role(ARRAY['admin', 'director', 'canteen_lead']));

CREATE POLICY "inventory_items_select_authenticated" ON inventory_items
  FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "inventory_items_write_admin" ON inventory_items
  FOR ALL USING (public.has_any_role(ARRAY['admin', 'director']));

CREATE POLICY "stock_movements_select_admin" ON stock_movements
  FOR SELECT USING (public.has_any_role(ARRAY['admin', 'director']));
CREATE POLICY "stock_movements_insert_admin" ON stock_movements
  FOR INSERT WITH CHECK (public.has_any_role(ARRAY['admin', 'director']));

-- Communication & notifications
CREATE POLICY "announcements_select_authenticated" ON announcements
  FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "announcements_write_admin" ON announcements
  FOR ALL USING (public.has_any_role(ARRAY['admin', 'director']));

CREATE POLICY "messages_select_participant" ON messages
  FOR SELECT USING (sender_id = auth.uid() OR recipient_id = auth.uid());
CREATE POLICY "messages_insert_sender" ON messages
  FOR INSERT WITH CHECK (sender_id = auth.uid());
CREATE POLICY "messages_update_recipient" ON messages
  FOR UPDATE USING (recipient_id = auth.uid()) WITH CHECK (recipient_id = auth.uid());
CREATE POLICY "messages_delete_sender" ON messages
  FOR DELETE USING (sender_id = auth.uid());

CREATE POLICY "notifications_select_own" ON notifications
  FOR SELECT USING (user_id = auth.uid());
CREATE POLICY "notifications_insert_own" ON notifications
  FOR INSERT WITH CHECK (user_id = auth.uid());
CREATE POLICY "notifications_update_own" ON notifications
  FOR UPDATE USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- ============================================================
-- 5. Verrouillage effectif des trimestres (saisie de notes)
-- ============================================================
CREATE OR REPLACE FUNCTION public.check_term_not_locked()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$\
DECLARE
  locked BOOLEAN;
BEGIN
  IF TG_TABLE_NAME = 'grades' THEN
    SELECT t.is_locked INTO locked
    FROM public.evaluations ev
    JOIN public.terms t ON t.id = ev.term_id
    WHERE ev.id = NEW.evaluation_id;
  ELSIF TG_TABLE_NAME = 'evaluations' THEN
    SELECT t.is_locked INTO locked
    FROM public.terms t WHERE t.id = NEW.term_id;
  END IF;
  IF locked IS TRUE THEN
    RAISE EXCEPTION 'Trimestre verrouillé : saisie des notes interdite.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_grades_term_lock ON grades;
CREATE TRIGGER trg_grades_term_lock
  BEFORE INSERT OR UPDATE ON grades
  FOR EACH ROW EXECUTE FUNCTION public.check_term_not_locked();

DROP TRIGGER IF EXISTS trg_evaluations_term_lock ON evaluations;
CREATE TRIGGER trg_evaluations_term_lock
  BEFORE INSERT OR UPDATE ON evaluations
  FOR EACH ROW EXECUTE FUNCTION public.check_term_not_locked();

-- ============================================================
-- 6. Publication Realtime (messagerie, notifications, appels en cours)
-- ============================================================
DO $$
DECLARE
  published BOOLEAN;
BEGIN
  SELECT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
  INTO published;
  IF published THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.messages, public.notifications, public.attendance_records;';
  END IF;
END $$;

-- Index utiles pour les requêtes critiques côté client
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON notifications(user_id, is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_messages_recipient_unread ON messages(recipient_id, is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_roles_user ON user_roles(user_id);
CREATE INDEX IF NOT EXISTS idx_student_guardians_guardian ON student_guardians(guardian_id);
CREATE INDEX IF NOT EXISTS idx_student_documents_student ON student_documents(student_id);
