export type RoleCode =
  | 'admin'
  | 'director'
  | 'secretary'
  | 'pedagogic_lead'
  | 'teacher'
  | 'supervisor'
  | 'accountant'
  | 'cashier'
  | 'librarian'
  | 'transport_lead'
  | 'canteen_lead'
  | 'medical_staff'
  | 'parent'
  | 'student';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  phone?: string | null;
  roles: RoleCode[];
  isActive: boolean;
  mustChangePassword?: boolean;
  staffId?: string | null;
  guardianId?: string | null;
  studentId?: string | null;
}

export interface SchoolSettings {
  id: string;
  school_name: string;
  motto: string | null;
  address: string | null;
  city: string | null;
  country: string;
  phone: string | null;
  email: string | null;
  website: string | null;
  director_name: string | null;
  currency: string;
  default_passing_average: number;
  grading_scale: number;
  matricule_prefix: string;
}

export interface AcademicYear {
  id: string;
  label: string;
  start_date: string;
  end_date: string;
  status: 'draft' | 'active' | 'closed';
  closed_at?: string | null;
}

export interface Term {
  id: string;
  academic_year_id: string;
  name: string;
  code: string;
  order_index: number;
  start_date: string;
  end_date: string;
  is_locked: boolean;
}

export interface Cycle {
  id: string;
  code: string;
  name: string;
  order_index: number;
}

export interface Level {
  id: string;
  cycle_id: string;
  cycle_name?: string;
  code: string;
  name: string;
  order_index: number;
}

export interface Room {
  id: string;
  code: string;
  name: string;
  capacity: number;
  building: string | null;
  room_type: string;
}

export interface SchoolClass {
  id: string;
  academic_year_id: string;
  level_id: string;
  level_name?: string;
  cycle_name?: string;
  room_id: string | null;
  room_name?: string | null;
  name: string;
  capacity: number;
  student_count?: number;
  main_teacher_id?: string | null;
}

export interface Subject {
  id: string;
  code: string;
  name: string;
  category: string;
  default_coefficient: number;
}

export interface StaffMember {
  id: string;
  profile_id?: string | null;
  employee_code: string;
  full_name: string;
  staff_type: 'teacher' | 'admin' | 'support' | 'medical';
  function_title: string;
  contract_type: string;
  hire_date: string;
  base_salary: number;
  phone: string | null;
  email: string | null;
  status: 'active' | 'on_leave' | 'terminated';
}

export interface Student {
  id: string;
  profile_id?: string | null;
  matricule: string;
  first_name: string;
  last_name: string;
  date_of_birth: string;
  place_of_birth: string | null;
  gender: 'M' | 'F';
  address: string | null;
  photo_url?: string | null;
  blood_group?: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  status: 'active' | 'transferred' | 'graduated' | 'archived';
  class_id?: string | null;
  class_name?: string | null;
  level_name?: string | null;
  cycle_name?: string | null;
  balance_due?: number;
}

export interface Guardian {
  id: string;
  profile_id?: string | null;
  full_name: string;
  relationship: string;
  phone: string;
  email: string | null;
  profession: string | null;
  address: string | null;
  is_emergency_contact: boolean;
  children_names?: string[];
  children_ids?: string[];
}

export interface Evaluation {
  id: string;
  academic_year_id: string;
  term_id: string;
  term_name?: string;
  class_id: string;
  class_name?: string;
  subject_id: string;
  subject_name?: string;
  teacher_staff_id?: string | null;
  title: string;
  eval_type: 'devoir' | 'composition' | 'interrogation' | 'tp' | 'oral';
  max_score: number;
  weight: number;
  eval_date: string;
  status: 'draft' | 'submitted' | 'validated' | 'published';
}

export interface GradeRecord {
  id: string;
  evaluation_id: string;
  student_id: string;
  student_name?: string;
  matricule?: string;
  score: number | null;
  is_absent: boolean;
  appreciation: string | null;
  status: 'draft' | 'submitted' | 'validated' | 'published';
}

export interface SubjectAverageDetail {
  subjectId: string;
  subjectName: string;
  coefficient: number;
  average: number | null;
  weightedPoints: number;
  appreciation: string;
}

export interface ReportCard {
  id: string;
  student_id: string;
  student_name?: string;
  matricule?: string;
  academic_year_id: string;
  term_id: string;
  term_name?: string;
  class_id: string;
  class_name?: string;
  general_average: number | null;
  class_average: number | null;
  rank_position: number | null;
  total_students: number;
  absences_count: number;
  council_decision: 'passage' | 'redoublement' | 'orientation' | 'special' | 'encours';
  council_observation: string | null;
  details_json: SubjectAverageDetail[];
  is_published?: boolean;
  generated_at: string;
}

export interface TimetableSlot {
  id: string;
  timetable_id: string;
  class_id?: string;
  class_name?: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  subject_id: string;
  subject_name?: string;
  teacher_staff_id: string;
  teacher_name?: string;
  room_id: string;
  room_name?: string;
}

export interface AttendanceRecord {
  id: string;
  academic_year_id: string;
  student_id: string;
  student_name?: string;
  matricule?: string;
  class_id: string;
  class_name?: string;
  attendance_date: string;
  period_label: string;
  status: 'present' | 'absent' | 'late' | 'excused';
  minutes_late: number;
  notes: string | null;
  justification_status?: 'pending' | 'approved' | 'rejected' | null;
  justification_reason?: string | null;
}

export interface DisciplinaryAction {
  id: string;
  academic_year_id: string;
  student_id: string;
  student_name?: string;
  class_name?: string;
  incident_date: string;
  category: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  description: string;
  sanction: string | null;
  parent_notified: boolean;
}

export interface StudentFee {
  id: string;
  academic_year_id: string;
  student_id: string;
  student_name?: string;
  matricule?: string;
  class_name?: string;
  fee_type_id: string;
  fee_type_name?: string;
  label: string;
  gross_amount: number;
  discount_amount: number;
  paid_amount: number;
  remaining_amount: number;
  due_date: string;
  status: 'pending' | 'partial' | 'paid' | 'waived';
}

export interface PaymentRecord {
  id: string;
  academic_year_id: string;
  student_id: string;
  student_name?: string;
  matricule?: string;
  amount: number;
  payment_method: 'especes' | 'virement' | 'cheque' | 'wave' | 'orange_money' | 'autre';
  external_reference: string | null;
  status: 'confirmed' | 'cancelled' | 'refunded';
  cancelled_reason: string | null;
  paid_at: string;
  receipt_number?: string | null;
}

export interface ExpenseRecord {
  id: string;
  academic_year_id: string;
  category: string;
  description: string;
  amount: number;
  expense_date: string;
  payment_method: string;
}

export interface CashSession {
  id: string;
  cashier_id: string;
  cashier_name?: string;
  opened_at: string;
  closed_at: string | null;
  opening_balance: number;
  closing_balance: number | null;
  status: 'open' | 'closed';
  notes: string | null;
}

export interface Announcement {
  id: string;
  title: string;
  body: string;
  audience: 'all' | 'staff' | 'parents' | 'students';
  category: string;
  event_date: string | null;
  created_at: string;
}

export interface InternalMessage {
  id: string;
  sender_id: string;
  sender_name?: string;
  sender_email?: string;
  recipient_id: string;
  recipient_name?: string;
  recipient_email?: string;
  subject: string;
  body: string;
  is_read: boolean;
  created_at: string;
}

export interface Database {
  public: {
    Tables: {
      school_settings: { Row: SchoolSettings };
      academic_years: { Row: AcademicYear };
      terms: { Row: Term };
      students: { Row: Student };
      guardians: { Row: Guardian };
      evaluations: { Row: Evaluation };
      grades: { Row: GradeRecord };
      report_cards: { Row: ReportCard };
      attendance_records: { Row: AttendanceRecord };
      student_fees: { Row: StudentFee };
      payments: { Row: PaymentRecord };
    };
  };
}
