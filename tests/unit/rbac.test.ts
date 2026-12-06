import { describe, it, expect } from 'vitest';
import { getUserPermissions, hasPermission } from '../../src/shared/rbac';

describe('EDUGEST — Contrôle d’accès RBAC multi-rôles', () => {
  it('restreint strictement les données médicales au personnel habilité', () => {
    expect(hasPermission(['teacher'], 'medical.view')).toBe(false);
    expect(hasPermission(['parent'], 'medical.view')).toBe(false);
    expect(hasPermission(['accountant'], 'medical.view')).toBe(false);
    expect(hasPermission(['medical_staff'], 'medical.view')).toBe(true);
    expect(hasPermission(['director'], 'medical.view')).toBe(true);
  });

  it('permet le cumul de plusieurs rôles', () => {
    const perms = getUserPermissions(['teacher', 'librarian']);
    expect(perms.has('grades.entry')).toBe(true);
    expect(perms.has('library.manage')).toBe(true);
    expect(perms.has('finance.manage')).toBe(false);
  });

  it('isole les portails parent et élève des fonctions administratives', () => {
    expect(hasPermission(['parent'], 'portal.parent')).toBe(true);
    expect(hasPermission(['parent'], 'students.write')).toBe(false);
    expect(hasPermission(['student'], 'portal.student')).toBe(true);
    expect(hasPermission(['student'], 'grades.validate')).toBe(false);
  });
});
