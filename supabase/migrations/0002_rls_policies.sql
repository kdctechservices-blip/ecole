-- EDUGEST — Migration 0002: Politiques RLS (Row Level Security) & Storage privé

-- Fonctions utilitaires de sécurité
CREATE OR REPLACE FUNCTION public.has_role(required_role TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM user_roles ur
    JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid()
      AND r.code = required_role
  );
$$;

CREATE OR REPLACE FUNCTION public.has_any_role(required_roles TEXT[])
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM user_roles ur
    JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid()
      AND r.code = ANY(required_roles)
  );
$$;

CREATE OR REPLACE FUNCTION public.is_parent_of(target_student_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM student_guardians sg
    JOIN guardians g ON g.id = sg.guardian_id
    WHERE sg.student_id = target_student_id
      AND g.profile_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_teacher_of_class(target_class_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM teacher_assignments ta
    JOIN staff s ON s.id = ta.staff_id
    WHERE ta.class_id = target_class_id
      AND s.profile_id = auth.uid()
  );
$$;

-- Activation RLS sur toutes les tables exposées
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOR tbl IN
    SELECT tablename FROM pg_tables WHERE schemaname = 'public'
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
  END LOOP;
END $$;

-- Politiques par défaut direction / admin
CREATE POLICY "admin_director_all_school_settings" ON school_settings
  FOR ALL USING (public.has_any_role(ARRAY['admin', 'director']));
CREATE POLICY "authenticated_read_school_settings" ON school_settings
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "authenticated_read_academic_years" ON academic_years
  FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "admin_write_academic_years" ON academic_years
  FOR ALL USING (public.has_any_role(ARRAY['admin', 'director']));

CREATE POLICY "authenticated_read_org" ON cycles FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "admin_write_cycles" ON cycles FOR ALL USING (public.has_any_role(ARRAY['admin', 'director', 'pedagogic_lead']));

CREATE POLICY "authenticated_read_levels" ON levels FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "admin_write_levels" ON levels FOR ALL USING (public.has_any_role(ARRAY['admin', 'director', 'pedagogic_lead']));

CREATE POLICY "authenticated_read_classes" ON classes FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "admin_write_classes" ON classes FOR ALL USING (public.has_any_role(ARRAY['admin', 'director', 'secretary', 'pedagogic_lead']));

CREATE POLICY "authenticated_read_subjects" ON subjects FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "admin_write_subjects" ON subjects FOR ALL USING (public.has_any_role(ARRAY['admin', 'director', 'pedagogic_lead']));

-- Élèves : admin/direction/secrétariat, enseignants de la classe, parent rattaché, ou élève lui-même
CREATE POLICY "students_select_authorized" ON students
  FOR SELECT USING (
    public.has_any_role(ARRAY['admin', 'director', 'secretary', 'pedagogic_lead', 'supervisor', 'accountant', 'cashier', 'librarian', 'medical_staff'])
    OR profile_id = auth.uid()
    OR public.is_parent_of(id)
    OR EXISTS (
      SELECT 1 FROM enrollments e
      WHERE e.student_id = students.id AND public.is_teacher_of_class(e.class_id)
    )
  );

CREATE POLICY "students_write_admin_secretary" ON students
  FOR ALL USING (public.has_any_role(ARRAY['admin', 'director', 'secretary']));

-- Notes : enseignants pour leurs classes/matières, direction/pédagogie, parents/élèves uniquement si publiées
CREATE POLICY "grades_select_policy" ON grades
  FOR SELECT USING (
    public.has_any_role(ARRAY['admin', 'director', 'pedagogic_lead', 'secretary'])
    OR EXISTS (
      SELECT 1 FROM evaluations ev
      JOIN teacher_assignments ta ON ta.class_id = ev.class_id AND ta.subject_id = ev.subject_id
      JOIN staff s ON s.id = ta.staff_id
      WHERE ev.id = grades.evaluation_id AND s.profile_id = auth.uid()
    )
    OR (
      grades.status = 'published' AND (
        EXISTS (SELECT 1 FROM students st WHERE st.id = grades.student_id AND st.profile_id = auth.uid())
        OR public.is_parent_of(grades.student_id)
      )
    )
  );

CREATE POLICY "grades_write_teacher_admin" ON grades
  FOR ALL USING (
    public.has_any_role(ARRAY['admin', 'director', 'pedagogic_lead'])
    OR EXISTS (
      SELECT 1 FROM evaluations ev
      JOIN teacher_assignments ta ON ta.class_id = ev.class_id AND ta.subject_id = ev.subject_id
      JOIN staff s ON s.id = ta.staff_id
      WHERE ev.id = grades.evaluation_id AND s.profile_id = auth.uid() AND grades.status IN ('draft', 'submitted')
    )
  );

-- Bulletins publiés visibles par les parents et l'élève concerné
CREATE POLICY "report_cards_select" ON report_cards
  FOR SELECT USING (
    public.has_any_role(ARRAY['admin', 'director', 'pedagogic_lead', 'secretary'])
    OR (
      EXISTS (SELECT 1 FROM report_card_publications rcp WHERE rcp.report_card_id = report_cards.id AND rcp.is_visible_to_parents = TRUE)
      AND (
        EXISTS (SELECT 1 FROM students st WHERE st.id = report_cards.student_id AND st.profile_id = auth.uid())
        OR public.is_parent_of(report_cards.student_id)
      )
    )
  );

-- Finances : comptable, caissier, direction, et parents pour leurs enfants uniquement
CREATE POLICY "finance_fees_select" ON student_fees
  FOR SELECT USING (
    public.has_any_role(ARRAY['admin', 'director', 'accountant', 'cashier', 'secretary'])
    OR public.is_parent_of(student_id)
  );
CREATE POLICY "finance_fees_write" ON student_fees
  FOR ALL USING (public.has_any_role(ARRAY['admin', 'director', 'accountant']));

CREATE POLICY "finance_payments_select" ON payments
  FOR SELECT USING (
    public.has_any_role(ARRAY['admin', 'director', 'accountant', 'cashier'])
    OR public.is_parent_of(student_id)
  );
CREATE POLICY "finance_payments_insert" ON payments
  FOR INSERT WITH CHECK (public.has_any_role(ARRAY['admin', 'director', 'accountant', 'cashier']));

-- Infirmerie : confidentialité renforcée (strictement personnel médical, direction, admin)
CREATE POLICY "medical_visits_restricted" ON medical_visits
  FOR ALL USING (public.has_any_role(ARRAY['admin', 'director', 'medical_staff']));

-- Audit logs : lecture admin/direction uniquement
CREATE POLICY "audit_logs_read_admin" ON audit_logs
  FOR SELECT USING (public.has_any_role(ARRAY['admin', 'director']));
CREATE POLICY "audit_logs_insert_authenticated" ON audit_logs
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

-- Buckets privés Supabase Storage pour documents confidentiels
INSERT INTO storage.buckets (id, name, public)
VALUES ('student-documents', 'student-documents', FALSE),
       ('staff-documents', 'staff-documents', FALSE)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "private_docs_admin_secretary" ON storage.objects
  FOR ALL USING (
    bucket_id = 'student-documents'
    AND public.has_any_role(ARRAY['admin', 'director', 'secretary'])
  );
