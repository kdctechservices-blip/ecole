/**
 * EDUGEST — Moteur de calcul pédagogique et financier
 * Règles strictes :
 * 1. Une note manquante (null) ou marquée absente (isAbsent: true) n'est JAMAIS transformée en 0.
 * 2. Normalisation sur l'échelle cible (par défaut /20) si maxScore != 20.
 * 3. Gestion exacte des ex æquo dans les classements (1, 2, 2, 4).
 */

export interface WeightedGradeInput {
  score: number | null;
  isAbsent: boolean;
  maxScore: number;
  weight: number;
}

export interface SubjectScoreInput {
  subjectId: string;
  subjectName: string;
  coefficient: number;
  grades: WeightedGradeInput[];
}

export interface StudentAverageInput {
  studentId: string;
  studentName: string;
  subjects: SubjectScoreInput[];
}

export interface CalculatedSubjectResult {
  subjectId: string;
  subjectName: string;
  coefficient: number;
  average: number | null;
  weightedPoints: number;
  appreciation: string;
}

export interface RankedStudentResult {
  studentId: string;
  studentName: string;
  generalAverage: number | null;
  rank: number | null;
  isTied: boolean;
  subjectResults: CalculatedSubjectResult[];
}

export function roundScore(value: number, precision = 2): number {
  const factor = Math.pow(10, precision);
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function getAppreciation(average: number | null, scale = 20): string {
  if (average === null) return 'Non évalué';
  const ratio = average / scale;
  if (ratio >= 0.85) return 'Excellent';
  if (ratio >= 0.75) return 'Très bien';
  if (ratio >= 0.65) return 'Bien';
  if (ratio >= 0.55) return 'Assez bien';
  if (ratio >= 0.5) return 'Passable';
  if (ratio >= 0.35) return 'Insuffisant';
  return 'Très insuffisant';
}

export function computeSubjectAverage(
  grades: WeightedGradeInput[],
  targetScale = 20,
  precision = 2
): number | null {
  let weightedSum = 0;
  let totalWeight = 0;

  for (const g of grades) {
    if (g.isAbsent || g.score === null || Number.isNaN(g.score)) {
      continue;
    }
    if (g.maxScore <= 0 || g.weight <= 0) {
      continue;
    }
    const normalized = (g.score / g.maxScore) * targetScale;
    weightedSum += normalized * g.weight;
    totalWeight += g.weight;
  }

  if (totalWeight === 0) {
    return null;
  }
  return roundScore(weightedSum / totalWeight, precision);
}

export function computeStudentGeneralAverage(
  subjects: SubjectScoreInput[],
  targetScale = 20,
  precision = 2
): {
  generalAverage: number | null;
  subjectResults: CalculatedSubjectResult[];
} {
  let totalWeightedPoints = 0;
  let totalCoefficients = 0;
  const subjectResults: CalculatedSubjectResult[] = [];

  for (const subj of subjects) {
    const avg = computeSubjectAverage(subj.grades, targetScale, precision);
    const weightedPoints = avg !== null ? roundScore(avg * subj.coefficient, precision) : 0;

    if (avg !== null && subj.coefficient > 0) {
      totalWeightedPoints += avg * subj.coefficient;
      totalCoefficients += subj.coefficient;
    }

    subjectResults.push({
      subjectId: subj.subjectId,
      subjectName: subj.subjectName,
      coefficient: subj.coefficient,
      average: avg,
      weightedPoints,
      appreciation: getAppreciation(avg, targetScale),
    });
  }

  const generalAverage =
    totalCoefficients > 0 ? roundScore(totalWeightedPoints / totalCoefficients, precision) : null;

  return { generalAverage, subjectResults };
}

export function computeClassRanking(
  students: StudentAverageInput[],
  targetScale = 20,
  precision = 2
): {
  ranked: RankedStudentResult[];
  classAverage: number | null;
} {
  const computed = students.map((st) => {
    const { generalAverage, subjectResults } = computeStudentGeneralAverage(
      st.subjects,
      targetScale,
      precision
    );
    return {
      studentId: st.studentId,
      studentName: st.studentName,
      generalAverage,
      subjectResults,
    };
  });

  const evaluated = computed
    .filter((s) => s.generalAverage !== null)
    .sort((a, b) => (b.generalAverage ?? 0) - (a.generalAverage ?? 0));

  const unevaluated = computed.filter((s) => s.generalAverage === null);

  const avgCounts = new Map<number, number>();
  for (const s of evaluated) {
    const val = s.generalAverage!;
    avgCounts.set(val, (avgCounts.get(val) ?? 0) + 1);
  }

  let currentRank = 0;
  let lastScore: number | null = null;

  const rankedEvaluated: RankedStudentResult[] = evaluated.map((s, idx) => {
    const val = s.generalAverage!;
    if (lastScore === null || val < lastScore) {
      currentRank = idx + 1;
      lastScore = val;
    }
    return {
      ...s,
      rank: currentRank,
      isTied: (avgCounts.get(val) ?? 0) > 1,
    };
  });

  const rankedUnevaluated: RankedStudentResult[] = unevaluated.map((s) => ({
    ...s,
    rank: null,
    isTied: false,
  }));

  const classAverage =
    evaluated.length > 0
      ? roundScore(
          evaluated.reduce((sum, s) => sum + (s.generalAverage ?? 0), 0) / evaluated.length,
          precision
        )
      : null;

  return {
    ranked: [...rankedEvaluated, ...rankedUnevaluated],
    classAverage,
  };
}

export function computeFeeBalance(
  grossAmount: number,
  discountAmount: number,
  confirmedPaymentsTotal: number
): {
  netDue: number;
  paid: number;
  remaining: number;
  status: 'pending' | 'partial' | 'paid' | 'waived';
} {
  const netDue = Math.max(0, grossAmount - discountAmount);
  const paid = Math.max(0, confirmedPaymentsTotal);
  const remaining = Math.max(0, netDue - paid);

  let status: 'pending' | 'partial' | 'paid' | 'waived' = 'pending';
  if (netDue === 0) {
    status = 'waived';
  } else if (remaining === 0) {
    status = 'paid';
  } else if (paid > 0) {
    status = 'partial';
  }

  return { netDue, paid, remaining, status };
}

export function hasTimeOverlap(
  startA: string,
  endA: string,
  startB: string,
  endB: string
): boolean {
  return startA < endB && endA > startB;
}
