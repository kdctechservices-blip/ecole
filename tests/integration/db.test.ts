import { describe, it, expect } from 'vitest';
import { initSchemaAndSeed, sqlite, hashPassword, verifyPassword } from '../../server/db';

describe('EDUGEST — Intégration Base SQLite & Sécurité', () => {
  it('initialise le schéma relationnel et les données de référence', () => {
    initSchemaAndSeed();
    const cycles = sqlite.prepare('SELECT COUNT(*) as c FROM cycles').get() as { c: number };
    const students = sqlite.prepare('SELECT COUNT(*) as c FROM students').get() as { c: number };
    const roles = sqlite.prepare('SELECT COUNT(*) as c FROM roles').get() as { c: number };
    expect(cycles.c).toBe(4);
    expect(students.c).toBeGreaterThanOrEqual(10);
    expect(roles.c).toBe(14);
  });

  it('hache et vérifie les mots de passe via scrypt avec sel aléatoire', () => {
    const h1 = hashPassword('MotDePasseTest2026!');
    const h2 = hashPassword('MotDePasseTest2026!');
    expect(h1).not.toBe(h2);
    expect(verifyPassword('MotDePasseTest2026!', h1)).toBe(true);
    expect(verifyPassword('MauvaisMotDePasse', h1)).toBe(false);
  });
});
