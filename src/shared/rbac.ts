import type { RoleCode } from '../types/database';

export type AppPermission =
  | 'dashboard.view'
  | 'organization.manage'
  | 'students.view'
  | 'students.write'
  | 'guardians.manage'
  | 'staff.view'
  | 'staff.manage'
  | 'grades.entry'
  | 'grades.validate'
  | 'grades.publish_override'
  | 'reports.manage'
  | 'timetables.view'
  | 'timetables.manage'
  | 'attendance.record'
  | 'attendance.justify'
  | 'discipline.manage'
  | 'finance.view'
  | 'finance.collect'
  | 'finance.manage'
  | 'library.manage'
  | 'transport.manage'
  | 'canteen.manage'
  | 'medical.view'
  | 'inventory.manage'
  | 'communication.manage'
  | 'documents.generate'
  | 'settings.manage'
  | 'portal.parent'
  | 'portal.student';

export const ROLE_LABELS: Record<RoleCode, string> = {
  admin: 'Administrateur principal',
  director: 'Directeur',
  secretary: 'Secrétaire',
  pedagogic_lead: 'Responsable pédagogique',
  teacher: 'Enseignant',
  supervisor: 'Surveillant général',
  accountant: 'Comptable',
  cashier: 'Caissier',
  librarian: 'Bibliothécaire',
  transport_lead: 'Responsable transport',
  canteen_lead: 'Responsable cantine',
  medical_staff: 'Personnel médical',
  parent: 'Parent',
  student: 'Élève',
};

export const ROLE_PERMISSIONS: Record<RoleCode, AppPermission[]> = {
  admin: [
    'dashboard.view', 'organization.manage', 'students.view', 'students.write', 'guardians.manage',
    'staff.view', 'staff.manage', 'grades.entry', 'grades.validate', 'grades.publish_override',
    'reports.manage', 'timetables.view', 'timetables.manage', 'attendance.record',
    'attendance.justify', 'discipline.manage', 'finance.view', 'finance.collect', 'finance.manage',
    'library.manage', 'transport.manage', 'canteen.manage', 'medical.view', 'inventory.manage',
    'communication.manage', 'documents.generate', 'settings.manage',
  ],
  director: [
    'dashboard.view', 'organization.manage', 'students.view', 'students.write', 'guardians.manage',
    'staff.view', 'staff.manage', 'grades.entry', 'grades.validate', 'grades.publish_override',
    'reports.manage', 'timetables.view', 'timetables.manage', 'attendance.record',
    'attendance.justify', 'discipline.manage', 'finance.view', 'finance.manage',
    'library.manage', 'transport.manage', 'canteen.manage', 'medical.view', 'inventory.manage',
    'communication.manage', 'documents.generate', 'settings.manage',
  ],
  secretary: [
    'dashboard.view', 'students.view', 'students.write', 'guardians.manage', 'staff.view',
    'timetables.view', 'attendance.record', 'attendance.justify', 'finance.view',
    'communication.manage', 'documents.generate',
  ],
  pedagogic_lead: [
    'dashboard.view', 'organization.manage', 'students.view', 'staff.view',
    'grades.entry', 'grades.validate', 'grades.publish_override', 'reports.manage',
    'timetables.view', 'timetables.manage', 'attendance.record', 'discipline.manage',
    'communication.manage', 'documents.generate',
  ],
  teacher: [
    'dashboard.view', 'students.view', 'grades.entry', 'timetables.view', 'attendance.record',
  ],
  supervisor: [
    'dashboard.view', 'students.view', 'timetables.view', 'attendance.record',
    'attendance.justify', 'discipline.manage', 'communication.manage',
  ],
  accountant: [
    'dashboard.view', 'students.view', 'finance.view', 'finance.collect', 'finance.manage',
    'inventory.manage', 'documents.generate',
  ],
  cashier: [
    'dashboard.view', 'students.view', 'finance.view', 'finance.collect', 'documents.generate',
  ],
  librarian: ['dashboard.view', 'students.view', 'library.manage'],
  transport_lead: ['dashboard.view', 'students.view', 'transport.manage'],
  canteen_lead: ['dashboard.view', 'students.view', 'canteen.manage', 'inventory.manage'],
  medical_staff: ['dashboard.view', 'students.view', 'medical.view'],
  parent: ['portal.parent'],
  student: ['portal.student'],
};

export function getUserPermissions(roles: RoleCode[]): Set<AppPermission> {
  const perms = new Set<AppPermission>();
  for (const role of roles) {
    const list = ROLE_PERMISSIONS[role] ?? [];
    for (const p of list) {
      perms.add(p);
    }
  }
  return perms;
}

export function hasPermission(roles: RoleCode[] | undefined, permission: AppPermission): boolean {
  if (!roles || roles.length === 0) return false;
  return getUserPermissions(roles).has(permission);
}

export function hasAnyRole(userRoles: RoleCode[] | undefined, allowed: RoleCode[]): boolean {
  if (!userRoles) return false;
  return userRoles.some((r) => allowed.includes(r));
}
