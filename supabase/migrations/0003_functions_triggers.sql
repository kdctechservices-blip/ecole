-- EDUGEST — Migration 0003: Fonctions métier, déclencheurs & protection historique

-- 1. Protection des années scolaires clôturées (les données historiques ne doivent jamais être écrasées)
CREATE OR REPLACE FUNCTION public.prevent_closed_year_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  year_status TEXT;
BEGIN
  SELECT status INTO year_status FROM academic_years WHERE id = OLD.academic_year_id;
  IF year_status = 'closed' THEN
    RAISE EXCEPTION 'Modification interdite : l''année scolaire est clôturée.';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_protect_closed_enrollments
  BEFORE UPDATE OR DELETE ON enrollments
  FOR EACH ROW EXECUTE FUNCTION public.prevent_closed_year_mutation();

CREATE TRIGGER trg_protect_closed_evaluations
  BEFORE UPDATE OR DELETE ON evaluations
  FOR EACH ROW EXECUTE FUNCTION public.prevent_closed_year_mutation();

CREATE TRIGGER trg_protect_closed_payments
  BEFORE DELETE ON payments
  FOR EACH ROW EXECUTE FUNCTION public.prevent_closed_year_mutation();

-- 2. Interdire la suppression directe d'un paiement validé (annulation/remboursement traçable uniquement)
CREATE OR REPLACE FUNCTION public.prevent_payment_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Suppression d''une transaction financière interdite. Utilisez une annulation ou un remboursement traçable.';
END;
$$;

CREATE TRIGGER trg_no_delete_payments
  BEFORE DELETE ON payments
  FOR EACH ROW EXECUTE FUNCTION public.prevent_payment_delete();

-- 3. Génération atomique du matricule élève (EDG-YYYY-XXXX)
CREATE OR REPLACE FUNCTION public.generate_student_matricule()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  prefix TEXT;
  yr TEXT;
  seq_num INT;
BEGIN
  IF NEW.matricule IS NULL OR NEW.matricule = '' THEN
    SELECT COALESCE(matricule_prefix, 'EDG') INTO prefix FROM school_settings LIMIT 1;
    yr := to_char(CURRENT_DATE, 'YYYY');
    SELECT COUNT(*) + 1 INTO seq_num FROM students WHERE matricule LIKE prefix || '-' || yr || '-%';
    NEW.matricule := prefix || '-' || yr || '-' || lpad(seq_num::TEXT, 4, '0');
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_student_matricule
  BEFORE INSERT ON students
  FOR EACH ROW EXECUTE FUNCTION public.generate_student_matricule();

-- 4. Détection des chevauchements d'emploi du temps (enseignant ou salle)
CREATE OR REPLACE FUNCTION public.check_timetable_conflict()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM timetable_slots ts
    WHERE ts.id <> COALESCE(NEW.id, gen_random_uuid())
      AND ts.day_of_week = NEW.day_of_week
      AND ts.teacher_staff_id = NEW.teacher_staff_id
      AND ts.start_time < NEW.end_time
      AND ts.end_time > NEW.start_time
  ) THEN
    RAISE EXCEPTION 'Conflit horaire : cet enseignant a déjà un cours sur ce créneau.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM timetable_slots ts
    WHERE ts.id <> COALESCE(NEW.id, gen_random_uuid())
      AND ts.day_of_week = NEW.day_of_week
      AND ts.room_id = NEW.room_id
      AND ts.start_time < NEW.end_time
      AND ts.end_time > NEW.start_time
  ) THEN
    RAISE EXCEPTION 'Conflit de salle : cette salle est déjà occupée sur ce créneau.';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_timetable_conflict
  BEFORE INSERT OR UPDATE ON timetable_slots
  FOR EACH ROW EXECUTE FUNCTION public.check_timetable_conflict();
