import { jsPDF } from 'jspdf';
import type { AppSettings, Attack, DayEntry, Intake, Medication } from '../types/diary';
import { computeMonthlyBreakdown } from '../analysis/counters';
import { computeCorrelations } from '../analysis/correlations';
import { addDays, getAttackCoveredDays, toLocalDateKey } from '../utils/dates';

/** I caratteri base del PDF non hanno simboli come ≥ o emoji: uno solo rovina tutta la riga. */
export function pdfSafe(text: string): string {
  return text
    .replace(/≥\s*/g, 'almeno ')
    .replace(/≤\s*/g, 'al massimo ')
    .replace(/→/g, '->')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^\n\x20-\x7E\u00A0-\u00FF\u2022\u2013\u2014\u2026\u20AC]/gu, '');
}

export async function generateDoctorReportPdf(params: {
  months: 1 | 3 | 6;
  dayEntries: DayEntry[];
  attacks: Attack[];
  medications: Medication[];
  intakes: Intake[];
  settings: AppSettings;
  doctorQuestions: string;
}): Promise<Blob> {
  const { months, dayEntries, attacks, medications, intakes, settings, doctorQuestions } = params;

  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const now = new Date();
  const todayKey = toLocalDateKey(now);
  const startCutoff = addDays(todayKey, -(months * 30 - 1));

  const periodEntries = dayEntries.filter((d) => d.date >= startCutoff && d.date <= todayKey);
  const periodAttacks = attacks.filter((a) => toLocalDateKey(a.start) >= startCutoff);
  const periodIntakes = intakes.filter((i) => toLocalDateKey(i.time) >= startCutoff);

  const compiledCount = periodEntries.filter((d) => d.morningDone || d.eveningDone).length;
  const compiledPct = Math.round((compiledCount / (months * 30)) * 100);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(25, 35, 45);
  doc.text('Diario Cefalea ed Emicrania — Riepilogo per il medico', 14, 18);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(80, 90, 100);
  doc.text(
    `Periodo: ultimi ${months} mesi (${startCutoff} -> ${todayKey})   |   Giorni compilati: ${compiledCount} su ${months * 30} (${compiledPct}%)`,
    14,
    25
  );

  const [fromYear, fromMonth] = startCutoff.split('-').map(Number);
  const monthRows = (now.getFullYear() - fromYear) * 12 + now.getMonth() + 1 - fromMonth + 1;
  const monthly = computeMonthlyBreakdown(
    dayEntries,
    attacks,
    intakes,
    medications,
    monthRows,
    now,
    startCutoff
  );

  let y = 34;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(25, 35, 45);
  doc.text('1. Riepilogo mensile', 14, y);
  y += 5;

  doc.setFillColor(235, 240, 245);
  doc.rect(14, y, 182, 7, 'F');
  doc.setFontSize(8.5);
  doc.text('Mese', 16, y + 5);
  doc.text('Gg mal di testa', 46, y + 5);
  doc.text('Gg caratt. emicr.', 78, y + 5);
  doc.text('Intensità media', 112, y + 5);
  doc.text('Durata media', 142, y + 5);
  doc.text('Gg farmaci acuti', 168, y + 5);
  y += 7;

  doc.setFont('helvetica', 'normal');
  for (const row of monthly) {
    doc.setDrawColor(220, 225, 230);
    doc.line(14, y + 6, 196, y + 6);
    const partial = startCutoff.startsWith(row.monthKey) && !startCutoff.endsWith('-01');
    doc.text(partial ? `${row.label} (dal ${startCutoff.slice(8)})` : row.label, 16, y + 4.5);
    doc.text(String(row.headacheDays), 54, y + 4.5);
    doc.text(String(row.migraineDays), 86, y + 4.5);
    doc.text(row.avgIntensity !== null ? `${row.avgIntensity}/10` : '-', 118, y + 4.5);
    doc.text(row.avgDurationHours !== null ? `${row.avgDurationHours} h` : '-', 147, y + 4.5);
    doc.text(String(row.acuteMedDays), 178, y + 4.5);
    y += 6.5;
  }

  y += 10;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('2. Farmaci al bisogno: giorni per classe ed efficacia a 2 ore', 14, y);
  y += 6;

  const medById = new Map(medications.map((m) => [m.id, m]));
  const classDays = new Map<string, Set<string>>();
  const medEff = new Map<string, { name: string; cls: string; total: number; relief: number; full: number }>();

  for (const i of periodIntakes) {
    const m = medById.get(i.medicationId);
    if (!m || m.preventive) continue;
    const dKey = toLocalDateKey(i.time);
    const set = classDays.get(m.class) ?? new Set<string>();
    set.add(dKey);
    classDays.set(m.class, set);

    if (i.relief2h) {
      const prev = medEff.get(m.id) ?? { name: m.name, cls: m.class, total: 0, relief: 0, full: 0 };
      prev.total++;
      if (i.relief2h === 'partial' || i.relief2h === 'full') prev.relief++;
      if (i.relief2h === 'full') prev.full++;
      medEff.set(m.id, prev);
    }
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  if (classDays.size === 0) {
    doc.text('Nessun farmaco al bisogno registrato nel periodo.', 16, y);
    y += 6;
  } else {
    for (const [cls, set] of classDays.entries()) {
      doc.text(`• Classe ${cls}: ${set.size} giorni nel periodo`, 16, y);
      y += 5;
    }
  }

  y += 4;
  if (medEff.size > 0) {
    doc.setFont('helvetica', 'bold');
    doc.text('Efficacia riferita a 2 ore:', 16, y);
    y += 5;
    doc.setFont('helvetica', 'normal');
    for (const st of medEff.values()) {
      const pct = Math.round((st.relief / st.total) * 100);
      doc.text(
        pdfSafe(`• ${st.name} (${st.cls}): sollievo nel ${pct}% dei casi (${st.relief}/${st.total}, scomparso ${st.full})`),
        16,
        y
      );
      y += 5;
    }
  }

  const preventiveMeds = medications.filter((m) => m.preventive && !m.archived);
  if (preventiveMeds.length > 0) {
    y += 4;
    doc.setFont('helvetica', 'bold');
    doc.text('Terapie di prevenzione registrate:', 16, y);
    y += 5;
    doc.setFont('helvetica', 'normal');
    for (const pm of preventiveMeds) {
      doc.text(pdfSafe(`• ${pm.name}${pm.dose ? ` (${pm.dose})` : ''}`), 16, y);
      y += 5;
    }
  }

  doc.addPage();
  y = 18;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(25, 35, 45);
  doc.text('3. Calendario visivo, sintomi e impatto', 14, y);
  y += 7;

  const entryMap = new Map(dayEntries.map((e) => [e.date, e]));
  const maxIntensityByDay = new Map<string, number>();
  for (const a of attacks) {
    const val = a.intensity.length ? Math.max(...a.intensity.map((i) => i.value)) : -1;
    for (const dKey of getAttackCoveredDays(a, now)) {
      maxIntensityByDay.set(dKey, Math.max(maxIntensityByDay.get(dKey) ?? -1, val));
    }
  }

  for (const row of monthly) {
    const [yy, mm] = row.monthKey.split('-').map(Number);
    const daysInMonth = new Date(yy, mm, 0).getDate();
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(40, 50, 60);
    doc.text(row.label, 14, y + 4);

    let x = 36;
    for (let day = 1; day <= daysInMonth; day++) {
      const dKey = `${row.monthKey}-${String(day).padStart(2, '0')}`;
      if (dKey < startCutoff || dKey > todayKey) {
        x += 5;
        continue;
      }
      const intVal = maxIntensityByDay.get(dKey);
      const entry = entryMap.get(dKey);
      const compiled = Boolean(entry && (entry.morningDone || entry.eveningDone));

      if (intVal !== undefined) {
        if (intVal < 0) doc.setFillColor(150, 160, 175);
        else if (intVal >= 7) doc.setFillColor(185, 65, 65);
        else if (intVal >= 4) doc.setFillColor(215, 130, 60);
        else doc.setFillColor(220, 185, 80);
      } else if (compiled) {
        doc.setFillColor(180, 210, 195);
      } else {
        doc.setFillColor(238, 240, 242);
      }
      doc.rect(x, y, 4.4, 5, 'F');
      x += 5;
    }
    y += 8;
  }

  y += 2;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(90, 95, 105);
  doc.text(
    'Legenda: Grigio chiaro = non compilato | Verde tenue = senza dolore | Giallo = lieve (0-3) | Arancio = moderato (4-6) | Rosso = forte (7-10) | Grigio-blu = crisi senza intensità',
    14,
    y
  );

  y += 12;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(25, 35, 45);
  doc.text('Sintomi, aura e impatto sulle attività', 14, y);
  y += 6;

  const symptomCounts = new Map<string, number>();
  const auraCounts = new Map<string, number>();
  let impactBed = 0;
  let impactReduced = 0;
  let missedWork = 0;

  const symLabelMap = Object.fromEntries(settings.customLists.symptoms.map((s) => [s.id, s.label]));
  const auraLabelMap = Object.fromEntries(settings.customLists.auraKinds.map((a) => [a.id, a.label]));

  for (const a of periodAttacks) {
    for (const s of a.symptoms ?? []) symptomCounts.set(s, (symptomCounts.get(s) ?? 0) + 1);
    for (const ak of a.aura?.kinds ?? []) auraCounts.set(ak, (auraCounts.get(ak) ?? 0) + 1);
    if (a.impact === 'bed') impactBed++;
    if (a.impact === 'reduced') impactReduced++;
    if (a.missedWorkOrStudy) missedWork++;
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  const topSymptoms = [...symptomCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([id, c]) => `${symLabelMap[id] ?? id} (${c})`)
    .join(', ');

  const topAura = [...auraCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([id, c]) => `${auraLabelMap[id] ?? id} (${c})`)
    .join(', ');

  doc.text(`• Crisi totali nel periodo: ${periodAttacks.length}`, 16, y);
  y += 5.5;
  const symLines = doc.splitTextToSize(
    pdfSafe(`• Sintomi più frequenti: ${topSymptoms || 'nessuno registrato'}`),
    178
  );
  doc.text(symLines, 16, y);
  y += symLines.length * 4.5 + 1;
  doc.text(pdfSafe(`• Aura riferita: ${topAura || 'nessuna registrata'}`), 16, y);
  y += 5.5;
  doc.text(
    `• Impatto: ${impactReduced} crisi con attività ridotta, ${impactBed} a letto, ${missedWork} con lavoro/studio persi`,
    16,
    y
  );

  doc.addPage();
  y = 18;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(25, 35, 45);
  doc.text('4. Possibili fattori osservati (indizi statistici, non cause)', 14, y);
  y += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text('Calcolati su tutto il diario, non solo sul periodo del report.', 14, y);
  y += 6;

  const foodLabels = Object.fromEntries(settings.customLists.foodTags.map((i) => [i.id, i.label]));
  const envLabels = Object.fromEntries(settings.customLists.environment.map((i) => [i.id, i.label]));
  const corr = computeCorrelations(dayEntries, attacks, foodLabels, envLabels);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  if (!corr.ready) {
    doc.text(
      `Dati ancora insufficienti per il calcolo statistico (compilati ${corr.compiledDays}/${corr.requiredDays} giorni, ${corr.attackStartDays}/${corr.requiredAttacks} inizi di crisi).`,
      16,
      y
    );
    y += 10;
  } else {
    const relevant = corr.results.filter((r) => r.strength !== 'nessun indizio').slice(0, 8);
    if (relevant.length === 0) {
      doc.text('Nessun fattore mostra al momento una differenza statisticamente rilevante.', 16, y);
      y += 8;
    } else {
      for (const r of relevant) {
        const lines = doc.splitTextToSize(pdfSafe(`• [${r.strength}] ${r.summaryText}`), 178);
        doc.text(lines, 16, y);
        y += lines.length * 4.5 + 2;
      }
    }
  }

  y += 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('5. Note e domande per la visita neurologica', 14, y);
  y += 6;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  const notesText =
    doctorQuestions.trim() ||
    'Nessuna nota aggiuntiva inserita prima della generazione del report.';
  const noteLines: string[] = doc.splitTextToSize(pdfSafe(notesText), 180);
  const maxLines = Math.max(1, Math.floor((278 - y) / 4.2));
  doc.text(
    noteLines.length > maxLines
      ? [...noteLines.slice(0, maxLines - 1), '(testo troppo lungo: il resto è nell\'app)']
      : noteLines,
    14,
    y
  );

  doc.setFontSize(8);
  doc.setTextColor(110, 115, 125);
  doc.text(
    'Nota: report generato localmente dal diario personale. Non costituisce diagnosi né prescrizione.',
    14,
    285
  );

  return doc.output('blob');
}
