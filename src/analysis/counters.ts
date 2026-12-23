import type { Attack, DayEntry, Intake, Medication } from '../types/diary';
import { addDays, getAttackCoveredDays, toLocalDateKey } from '../utils/dates';

export type MedicationClassCounter = {
  medClass: string;
  daysCount: number;
  limit3m: 10 | 15;
  warnAt: 8 | 12;
  warningTriggered: boolean;
};

export type MedicationEfficacy = {
  medicationId: string;
  name: string;
  medClass: string;
  totalRated: number;
  reliefCount: number;
  fullCount: number;
  efficacyPct: number;
};

export type Counters30Days = {
  headacheDays: number;
  migraineFeatureDays: number;
  chronicPattern3Months: boolean;
  acuteDaysByClass: MedicationClassCounter[];
  mixedAcuteClassesDays: number;
  mixedAcuteWarning: boolean;
  anyOveruseWarning: boolean;
  efficacyByMed: MedicationEfficacy[];
};

export type MonthlySummaryRow = {
  monthKey: string;
  label: string;
  headacheDays: number;
  migraineDays: number;
  avgIntensity: number | null;
  avgDurationHours: number | null;
  acuteMedDays: number;
  compiledPct: number;
};

const TEN_DAY_CLASSES = new Set([
  'triptano',
  'combinazione',
  'oppioide',
  'ergotaminico',
  'gepante',
  'ditano',
]);

export function hasMigraineFeatures(attack: Attack): boolean {
  if ((attack.aura?.kinds?.length ?? 0) > 0) return true;

  const durationHours = attack.end
    ? (new Date(attack.end).getTime() - new Date(attack.start).getTime()) / 3600000
    : undefined;

  const maxInt =
    attack.intensity.length > 0
      ? Math.max(...attack.intensity.map((i) => i.value))
      : 0;

  const unilateral =
    (attack.location ?? []).some((l) =>
      ['sinistra', 'destra', 'tempia_sx', 'tempia_dx'].includes(l)
    ) && !(attack.location ?? []).includes('entrambe');

  const pulsating = (attack.quality ?? []).includes('pulsante');
  const modOrSevere = maxInt >= 4;
  const movement = attack.worsensWithMovement === true;

  const painCriteriaCount = [unilateral, pulsating, modOrSevere, movement].filter(
    Boolean
  ).length;

  const symptoms = attack.symptoms ?? [];
  const nauseaOrVomit =
    symptoms.includes('nausea') || symptoms.includes('vomito');
  const photoAndPhono =
    symptoms.includes('fotofobia') && symptoms.includes('fonofobia');

  const longOrUntreated = durationHours === undefined || durationHours >= 4;

  return (
    longOrUntreated &&
    painCriteriaCount >= 2 &&
    (nauseaOrVomit || photoAndPhono)
  );
}

function countWindowStats(
  endDateKey: string,
  daysCount: number,
  attacks: Attack[],
  referenceNow: Date
): { headacheDays: number; migraineDays: number } {
  const startKey = addDays(endDateKey, -(daysCount - 1));
  const headacheSet = new Set<string>();
  const migraineSet = new Set<string>();

  for (const a of attacks) {
    const covered = getAttackCoveredDays(a, referenceNow);
    const isMig = hasMigraineFeatures(a);
    for (const d of covered) {
      if (d >= startKey && d <= endDateKey) {
        headacheSet.add(d);
        if (isMig) migraineSet.add(d);
      }
    }
  }
  return { headacheDays: headacheSet.size, migraineDays: migraineSet.size };
}

export function compute30DayCounters(
  attacks: Attack[],
  medications: Medication[],
  intakes: Intake[],
  referenceNow: Date = new Date()
): Counters30Days {
  const todayKey = toLocalDateKey(referenceNow);
  const startKey = addDays(todayKey, -29);

  const w1 = countWindowStats(todayKey, 30, attacks, referenceNow);
  const w2 = countWindowStats(addDays(todayKey, -30), 30, attacks, referenceNow);
  const w3 = countWindowStats(addDays(todayKey, -60), 30, attacks, referenceNow);
  const w4 = countWindowStats(addDays(todayKey, -90), 30, attacks, referenceNow);

  const chronicBlocks = [w1, w2, w3, w4].filter(
    (w) => w.headacheDays >= 15 && w.migraineDays >= 8
  ).length;
  const chronicPattern3Months = chronicBlocks >= 4;

  const medById = new Map(medications.map((m) => [m.id, m]));

  const daysByClass = new Map<string, Set<string>>();
  const classesByDay = new Map<string, Set<string>>();

  for (const intake of intakes) {
    const med = medById.get(intake.medicationId);
    if (!med || med.preventive) continue;
    const dKey = toLocalDateKey(intake.time);
    if (dKey < startKey || dKey > todayKey) continue;

    const cSet = daysByClass.get(med.class) ?? new Set<string>();
    cSet.add(dKey);
    daysByClass.set(med.class, cSet);

    const dayCls = classesByDay.get(dKey) ?? new Set<string>();
    dayCls.add(med.class);
    classesByDay.set(dKey, dayCls);
  }

  const acuteDaysByClass: MedicationClassCounter[] = [];
  for (const [medClass, dSet] of daysByClass.entries()) {
    const isTenDayGroup = TEN_DAY_CLASSES.has(medClass);
    const limit3m: 10 | 15 = isTenDayGroup ? 10 : 15;
    const warnAt: 8 | 12 = isTenDayGroup ? 8 : 12;
    acuteDaysByClass.push({
      medClass,
      daysCount: dSet.size,
      limit3m,
      warnAt,
      warningTriggered: dSet.size >= warnAt,
    });
  }
  acuteDaysByClass.sort((a, b) => b.daysCount - a.daysCount);

  // Con più classi nello stesso mese conta il totale dei giorni, anche se prese in giorni diversi.
  const mixedAcuteClassesDays = daysByClass.size >= 2 ? classesByDay.size : 0;
  const mixedAcuteWarning = mixedAcuteClassesDays >= 8;

  const anyOveruseWarning =
    mixedAcuteWarning || acuteDaysByClass.some((c) => c.warningTriggered);

  const effMap = new Map<string, { total: number; relief: number; full: number }>();
  for (const intake of intakes) {
    if (!intake.relief2h) continue;
    const prev = effMap.get(intake.medicationId) ?? { total: 0, relief: 0, full: 0 };
    prev.total++;
    if (intake.relief2h === 'partial' || intake.relief2h === 'full') prev.relief++;
    if (intake.relief2h === 'full') prev.full++;
    effMap.set(intake.medicationId, prev);
  }

  const efficacyByMed: MedicationEfficacy[] = [];
  for (const [medicationId, st] of effMap.entries()) {
    const med = medById.get(medicationId);
    if (!med) continue;
    efficacyByMed.push({
      medicationId,
      name: med.name,
      medClass: med.class,
      totalRated: st.total,
      reliefCount: st.relief,
      fullCount: st.full,
      efficacyPct: Math.round((st.relief / st.total) * 100),
    });
  }
  efficacyByMed.sort((a, b) => b.totalRated - a.totalRated);

  return {
    headacheDays: w1.headacheDays,
    migraineFeatureDays: w1.migraineDays,
    chronicPattern3Months,
    acuteDaysByClass,
    mixedAcuteClassesDays,
    mixedAcuteWarning,
    anyOveruseWarning,
    efficacyByMed,
  };
}

export function computeMonthlyBreakdown(
  dayEntries: DayEntry[],
  attacks: Attack[],
  intakes: Intake[],
  medications: Medication[],
  monthsBack: number,
  referenceNow: Date = new Date(),
  /** Primo giorno da contare: serve al report, che parte a metà mese. */
  fromKey = ''
): MonthlySummaryRow[] {
  const medById = new Map(medications.map((m) => [m.id, m]));
  const rows: MonthlySummaryRow[] = [];

  for (let offset = monthsBack - 1; offset >= 0; offset--) {
    const d = new Date(
      referenceNow.getFullYear(),
      referenceNow.getMonth() - offset,
      1
    );
    const year = d.getFullYear();
    const month = d.getMonth();
    const monthKey = `${year}-${String(month + 1).padStart(2, '0')}`;
    const lastDay = new Date(year, month + 1, 0).getDate();
    const inRange = (key: string) => key.startsWith(monthKey) && key >= fromKey;
    const daysInMonth = Array.from({ length: lastDay }, (_, i) => i + 1).filter((n) =>
      inRange(`${monthKey}-${String(n).padStart(2, '0')}`)
    ).length;
    const label = d.toLocaleDateString('it-IT', {
      month: 'short',
      year: '2-digit',
    });

    const compiledInMonth = dayEntries.filter(
      (e) => inRange(e.date) && (e.morningDone || e.eveningDone)
    ).length;

    const headacheSet = new Set<string>();
    const migraineSet = new Set<string>();
    const intensities: number[] = [];
    const durations: number[] = [];

    for (const a of attacks) {
      const covered = getAttackCoveredDays(a, referenceNow);
      const inMonth = covered.filter(inRange);
      if (inMonth.length === 0) continue;

      const isMig = hasMigraineFeatures(a);
      for (const c of inMonth) {
        headacheSet.add(c);
        if (isMig) migraineSet.add(c);
      }

      if (inRange(toLocalDateKey(a.start))) {
        if (a.intensity.length > 0) {
          intensities.push(Math.max(...a.intensity.map((i) => i.value)));
        }
        if (a.end) {
          const hrs =
            (new Date(a.end).getTime() - new Date(a.start).getTime()) / 3600000;
          if (hrs >= 0) durations.push(hrs);
        }
      }
    }

    const acuteMedSet = new Set<string>();
    for (const i of intakes) {
      const med = medById.get(i.medicationId);
      if (!med || med.preventive) continue;
      const dKey = toLocalDateKey(i.time);
      if (inRange(dKey)) acuteMedSet.add(dKey);
    }

    rows.push({
      monthKey,
      label,
      headacheDays: headacheSet.size,
      migraineDays: migraineSet.size,
      avgIntensity: intensities.length
        ? Math.round(
            (intensities.reduce((a, b) => a + b, 0) / intensities.length) * 10
          ) / 10
        : null,
      avgDurationHours: durations.length
        ? Math.round(
            (durations.reduce((a, b) => a + b, 0) / durations.length) * 10
          ) / 10
        : null,
      acuteMedDays: acuteMedSet.size,
      compiledPct: Math.round((compiledInMonth / daysInMonth) * 100),
    });
  }

  return rows;
}
