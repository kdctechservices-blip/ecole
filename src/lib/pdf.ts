import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { PaymentRecord, ReportCard, SchoolSettings, Student } from '../types/database';

const DECISION_LABELS: Record<string, string> = {
  passage: 'Passage en classe supérieure',
  redoublement: 'Redoublement',
  orientation: 'Orientation conseillée',
  special: 'Décision spéciale du conseil',
  encours: 'En cours d’évaluation',
};

export function generateReportCardPdf(report: ReportCard, settings: SchoolSettings) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });

  doc.setFillColor(30, 58, 138);
  doc.rect(0, 0, 210, 28, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(15);
  doc.text(settings.school_name, 14, 12);
  doc.setFontSize(9);
  doc.text(`${settings.address || ''} · ${settings.city || ''} · ${settings.phone || ''}`, 14, 18);
  doc.text(settings.motto || 'Savoir · Discipline · Excellence', 14, 23);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(14);
  doc.text(`BULLETIN DE NOTES — ${report.term_name || ''}`, 14, 38);

  doc.setFontSize(10);
  doc.text(`Élève : ${report.student_name || ''}`, 14, 46);
  doc.text(`Matricule : ${report.matricule || ''}`, 14, 52);
  doc.text(`Classe : ${report.class_name || ''}`, 120, 46);
  doc.text(`Absences : ${report.absences_count} séance(s)`, 120, 52);

  const rows = (report.details_json || []).map((d) => [
    d.subjectName,
    String(d.coefficient),
    d.average !== null ? `${d.average.toFixed(2)} / ${settings.grading_scale}` : 'Non évalué',
    d.weightedPoints.toFixed(2),
    d.appreciation,
  ]);

  autoTable(doc, {
    startY: 58,
    head: [['Matière', 'Coef.', 'Moyenne', 'Points pondérés', 'Appréciation']],
    body: rows,
    theme: 'grid',
    headStyles: { fillColor: [30, 58, 138], textColor: 255, fontSize: 9 },
    styles: { fontSize: 9, cellPadding: 3 },
  });

  const finalY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;

  doc.setFillColor(248, 250, 252);
  doc.roundedRect(14, finalY, 182, 26, 2, 2, 'F');
  doc.setFontSize(11);
  doc.text(
    `Moyenne Générale : ${report.general_average !== null ? `${report.general_average.toFixed(2)} / ${settings.grading_scale}` : 'N/A'}`,
    18,
    finalY + 8
  );
  doc.text(
    `Rang : ${report.rank_position ? `${report.rank_position}e / ${report.total_students}` : 'N/A'}`,
    120,
    finalY + 8
  );
  doc.setFontSize(10);
  doc.text(
    `Moyenne de classe : ${report.class_average !== null ? `${report.class_average.toFixed(2)} / ${settings.grading_scale}` : 'N/A'}`,
    18,
    finalY + 15
  );
  doc.text(
    `Décision du conseil : ${DECISION_LABELS[report.council_decision] || report.council_decision}`,
    18,
    finalY + 22
  );

  if (report.council_observation) {
    doc.text(`Observations : ${report.council_observation}`, 14, finalY + 34);
  }

  doc.setFontSize(9);
  doc.text(`La Direction (${settings.director_name || 'Direction'})`, 140, finalY + 48);
  doc.text(`Édité le ${new Date().toLocaleDateString('fr-FR')}`, 14, finalY + 48);

  doc.save(`Bulletin_${report.matricule || report.student_id}_${report.term_name || 'T'}.pdf`);
}

export function generateReceiptPdf(payment: PaymentRecord, settings: SchoolSettings) {
  const doc = new jsPDF({ unit: 'mm', format: 'a5', orientation: 'landscape' });

  doc.setFillColor(30, 58, 138);
  doc.rect(0, 0, 210, 22, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(13);
  doc.text(`${settings.school_name} — REÇU DE PAIEMENT`, 12, 13);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10);
  doc.text(`N° Reçu : ${payment.receipt_number || payment.id.slice(0, 8)}`, 12, 32);
  doc.text(`Date : ${new Date(payment.paid_at).toLocaleString('fr-FR')}`, 130, 32);
  doc.text(`Élève : ${payment.student_name || ''}`, 12, 42);
  doc.text(`Matricule : ${payment.matricule || ''}`, 12, 49);
  doc.text(`Mode de règlement : ${payment.payment_method.toUpperCase()}`, 12, 56);
  if (payment.external_reference) {
    doc.text(`Référence : ${payment.external_reference}`, 12, 63);
  }

  doc.setFontSize(14);
  doc.text(`Montant encaissé : ${payment.amount.toLocaleString('fr-FR')} ${settings.currency}`, 12, 78);

  doc.setFontSize(9);
  doc.text(`Statut : ${payment.status === 'confirmed' ? 'VALIDÉ' : 'ANNULÉ'}`, 12, 88);
  doc.text('Signature Caisse / Comptabilité', 140, 108);

  doc.save(`Recu_${payment.receipt_number || payment.id.slice(0, 8)}.pdf`);
}

export function generateCertificatePdf(student: Student, settings: SchoolSettings, yearLabel: string) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  doc.setFillColor(30, 58, 138);
  doc.rect(0, 0, 210, 26, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(15);
  doc.text(settings.school_name, 14, 12);
  doc.setFontSize(9);
  doc.text(`${settings.address || ''} · ${settings.city || ''} · ${settings.phone || ''}`, 14, 19);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(18);
  doc.text('CERTIFICAT DE SCOLARITÉ', 105, 50, { align: 'center' });

  doc.setFontSize(11);
  const lines = [
    `Je soussigné(e), ${settings.director_name || 'Le Chef d’établissement'}, Directeur/Directrice du`,
    `${settings.school_name}, certifie que l’élève :`,
    '',
    `Nom et Prénoms : ${student.last_name.toUpperCase()} ${student.first_name}`,
    `Matricule : ${student.matricule}`,
    `Né(e) le : ${student.date_of_birth} à ${student.place_of_birth || 'N/A'}`,
    `Classe : ${student.class_name || 'Non affecté(e)'} (${student.cycle_name || ''})`,
    `Année scolaire : ${yearLabel}`,
    '',
    'Est régulièrement inscrit(e) et fréquente assidûment notre établissement.',
    'En foi de quoi le présent certificat lui est délivré pour servir et valoir ce que de droit.',
  ];
  doc.text(lines, 20, 72, { lineHeightFactor: 1.7 });

  doc.text(`Fait à ${settings.city || 'Dakar'}, le ${new Date().toLocaleDateString('fr-FR')}`, 125, 185);
  doc.text('Signature et Cachet de la Direction', 125, 195);

  doc.save(`Certificat_${student.matricule}.pdf`);
}

export function generateStudentStatementPdf(
  student: Student,
  fees: Array<{ label: string; gross_amount: number; discount_amount: number; due_date?: string; status: string }>,
  payments: Array<{ receipt_number?: string | null; amount: number; payment_method: string; paid_at: string; status: string }>,
  settings: SchoolSettings,
  yearLabel: string
) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  doc.setFillColor(30, 58, 138);
  doc.rect(0, 0, 210, 26, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.text(`${settings.school_name} — RELEVÉ FINANCIER ÉLÈVE`, 14, 12);
  doc.setFontSize(9);
  doc.text(`Année scolaire : ${yearLabel} · Édité le ${new Date().toLocaleDateString('fr-FR')}`, 14, 19);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(11);
  doc.text(`Élève : ${student.last_name.toUpperCase()} ${student.first_name} (${student.matricule})`, 14, 36);
  doc.text(`Classe : ${student.class_name || 'N/A'}`, 14, 42);

  const feeRows = fees.map((f) => [
    f.label,
    f.due_date || '—',
    `${f.gross_amount.toLocaleString('fr-FR')} ${settings.currency}`,
    `${f.discount_amount.toLocaleString('fr-FR')} ${settings.currency}`,
    `${Math.max(0, f.gross_amount - f.discount_amount).toLocaleString('fr-FR')} ${settings.currency}`,
    f.status,
  ]);

  autoTable(doc, {
    startY: 48,
    head: [['Frais facturé', 'Échéance', 'Brut', 'Remise', 'Net dû', 'Statut']],
    body: feeRows.length ? feeRows : [['Aucun frais facturé', '—', '0', '0', '0', '—']],
    theme: 'grid',
    headStyles: { fillColor: [30, 58, 138], textColor: 255, fontSize: 8.5 },
    styles: { fontSize: 8.5, cellPadding: 2.5 },
  });

  const yAfterFees = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  const payRows = payments.map((p) => [
    p.receipt_number || '—',
    new Date(p.paid_at).toLocaleDateString('fr-FR'),
    p.payment_method.toUpperCase(),
    `${p.amount.toLocaleString('fr-FR')} ${settings.currency}`,
    p.status === 'confirmed' ? 'Confirmé' : 'Annulé',
  ]);

  autoTable(doc, {
    startY: yAfterFees,
    head: [['N° Reçu', 'Date', 'Mode', 'Montant', 'Statut']],
    body: payRows.length ? payRows : [['Aucun paiement enregistré', '—', '—', '0', '—']],
    theme: 'grid',
    headStyles: { fillColor: [15, 118, 110], textColor: 255, fontSize: 8.5 },
    styles: { fontSize: 8.5, cellPadding: 2.5 },
  });

  const totalNet = fees.reduce((s, f) => s + Math.max(0, f.gross_amount - f.discount_amount), 0);
  const totalPaid = payments.filter((p) => p.status === 'confirmed').reduce((s, p) => s + p.amount, 0);
  const finalY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;

  doc.setFontSize(11);
  doc.text(`Total Net Facturé : ${totalNet.toLocaleString('fr-FR')} ${settings.currency}`, 14, finalY);
  doc.text(`Total Encaissé : ${totalPaid.toLocaleString('fr-FR')} ${settings.currency}`, 14, finalY + 6);
  doc.text(`Reste à payer : ${Math.max(0, totalNet - totalPaid).toLocaleString('fr-FR')} ${settings.currency}`, 14, finalY + 12);

  doc.save(`Releve_Financier_${student.matricule}.pdf`);
}

export function exportToCsv(filename: string, headers: string[], rows: Array<Array<string | number | null | undefined>>) {
  const escape = (val: string | number | null | undefined) => {
    const str = String(val ?? '').replace(/"/g, '""');
    return `"${str}"`;
  };
  const csvContent = [headers.map(escape).join(';'), ...rows.map((r) => r.map(escape).join(';'))].join('\n');
  const blob = new Blob(['\ufeff' + csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
