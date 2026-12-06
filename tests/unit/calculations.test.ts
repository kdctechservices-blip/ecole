import { describe, it, expect } from 'vitest';
import {
  computeSubjectAverage,
  computeStudentGeneralAverage,
  computeClassRanking,
  computeFeeBalance,
  hasTimeOverlap,
} from '../../src/shared/calculations';

describe('EDUGEST — Moteur de calcul pédagogique et financier', () => {
  it('ne transforme jamais une note manquante ou absente en zéro', () => {
    const avg = computeSubjectAverage([
      { score: 16, isAbsent: false, maxScore: 20, weight: 1 },
      { score: null, isAbsent: true, maxScore: 20, weight: 2 },
      { score: null, isAbsent: false, maxScore: 20, weight: 1 },
    ]);
    expect(avg).toBe(16);
  });

  it('retourne null si toutes les évaluations sont absentes ou non notées', () => {
    const avg = computeSubjectAverage([
      { score: null, isAbsent: true, maxScore: 20, weight: 1 },
    ]);
    expect(avg).toBeNull();
  });

  it('normalise les notes sur /20 et applique les pondérations', () => {
    const avg = computeSubjectAverage([
      { score: 8, isAbsent: false, maxScore: 10, weight: 1 }, // 16/20 * 1
      { score: 14, isAbsent: false, maxScore: 20, weight: 2 }, // 14/20 * 2
    ]);
    // (16 + 28) / 3 = 14.67
    expect(avg).toBe(14.67);
  });

  it('calcule la moyenne générale pondérée par les coefficients des matières', () => {
    const res = computeStudentGeneralAverage([
      {
        subjectId: 'math',
        subjectName: 'Mathématiques',
        coefficient: 4,
        grades: [{ score: 15, isAbsent: false, maxScore: 20, weight: 1 }],
      },
      {
        subjectId: 'fr',
        subjectName: 'Français',
        coefficient: 2,
        grades: [{ score: 12, isAbsent: false, maxScore: 20, weight: 1 }],
      },
      {
        subjectId: 'eps',
        subjectName: 'EPS',
        coefficient: 1,
        grades: [{ score: null, isAbsent: true, maxScore: 20, weight: 1 }],
      },
    ]);
    // (15*4 + 12*2) / (4+2) = 84 / 6 = 14
    expect(res.generalAverage).toBe(14);
  });

  it('gère exactement les ex æquo dans les classements (1, 1, 3)', () => {
    const { ranked, classAverage } = computeClassRanking([
      {
        studentId: 's1',
        studentName: 'Aïssatou',
        subjects: [{ subjectId: 'm', subjectName: 'Maths', coefficient: 1, grades: [{ score: 16, isAbsent: false, maxScore: 20, weight: 1 }] }],
      },
      {
        studentId: 's2',
        studentName: 'Khadija',
        subjects: [{ subjectId: 'm', subjectName: 'Maths', coefficient: 1, grades: [{ score: 16, isAbsent: false, maxScore: 20, weight: 1 }] }],
      },
      {
        studentId: 's3',
        studentName: 'Ousmane',
        subjects: [{ subjectId: 'm', subjectName: 'Maths', coefficient: 1, grades: [{ score: 13, isAbsent: false, maxScore: 20, weight: 1 }] }],
      },
    ]);
    expect(ranked[0].rank).toBe(1);
    expect(ranked[0].isTied).toBe(true);
    expect(ranked[1].rank).toBe(1);
    expect(ranked[1].isTied).toBe(true);
    expect(ranked[2].rank).toBe(3);
    expect(ranked[2].isTied).toBe(false);
    expect(classAverage).toBe(15);
  });

  it('calcule correctement les soldes et statuts financiers', () => {
    expect(computeFeeBalance(120000, 20000, 0)).toEqual({ netDue: 100000, paid: 0, remaining: 100000, status: 'pending' });
    expect(computeFeeBalance(120000, 20000, 40000)).toEqual({ netDue: 100000, paid: 40000, remaining: 60000, status: 'partial' });
    expect(computeFeeBalance(120000, 20000, 100000)).toEqual({ netDue: 100000, paid: 100000, remaining: 0, status: 'paid' });
  });

  it('détecte les chevauchements horaires', () => {
    expect(hasTimeOverlap('08:00', '10:00', '09:30', '11:30')).toBe(true);
    expect(hasTimeOverlap('08:00', '10:00', '10:00', '12:00')).toBe(false);
  });
});
