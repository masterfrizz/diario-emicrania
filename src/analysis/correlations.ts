import type {
  Attack,
  CorrelationResult,
  CorrelationStrength,
  CorrelationSummary,
  DayEntry,
  SecondaryIntensityResult,
} from '../types/diary';
import {
  addDays,
  circularMinutesDiff,
  combineDateAndHHMM,
  getAttackCoveredDays,
  parseLocalDateKey,
  toLocalDateKey,
  wakeTimeToMinutes,
} from '../utils/dates';

const MIN_COMPILED_DAYS = 30;
const MIN_ATTACK_STARTS = 8;
const MIN_GROUP_SIZE = 5;

function logFactorial(n: number): number {
  let res = 0;
  for (let i = 2; i <= n; i++) res += Math.log(i);
  return res;
}

function hypergeometricProb(a: number, b: number, c: number, d: number): number {
  const n = a + b + c + d;
  return Math.exp(
    logFactorial(a + b) +
      logFactorial(c + d) +
      logFactorial(a + c) +
      logFactorial(b + d) -
      logFactorial(n) -
      logFactorial(a) -
      logFactorial(b) -
      logFactorial(c) -
      logFactorial(d)
  );
}

export function fisherExactTwoTailed(a: number, b: number, c: number, d: number): number {
  const r1 = a + b;
  const c1 = a + c;
  const n = r1 + c + d;
  if (n === 0 || r1 === 0 || c1 === 0 || r1 === n || c1 === n) return 1;

  const pObs = hypergeometricProb(a, b, c, d);
  const minA = Math.max(0, r1 + c1 - n);
  const maxA = Math.min(r1, c1);

  let pSum = 0;
  for (let x = minA; x <= maxA; x++) {
    const xb = r1 - x;
    const xc = c1 - x;
    const xd = n - r1 - xc;
    const p = hypergeometricProb(x, xb, xc, xd);
    if (p <= pObs + 1e-12) {
      pSum += p;
    }
  }
  return Math.min(1, pSum);
}

function welchApproxPValue(x: number[], y: number[]): number {
  if (x.length < 2 || y.length < 2) return 1;
  const mean = (arr: number[]) => arr.reduce((s, v) => s + v, 0) / arr.length;
  const mx = mean(x);
  const my = mean(y);
  const vx = x.reduce((s, v) => s + (v - mx) ** 2, 0) / (x.length - 1);
  const vy = y.reduce((s, v) => s + (v - my) ** 2, 0) / (y.length - 1);
  const se = Math.sqrt(vx / x.length + vy / y.length);
  if (se === 0) return 1;
  const z = Math.abs(mx - my) / se;
  const t = 1 / (1 + 0.3275911 * (z / Math.SQRT2));
  const erfc =
    t *
    (0.254829592 +
      t *
        (-0.284496736 +
          t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) *
    Math.exp(-(z * z) / 2);
  return Math.min(1, Math.max(0, erfc));
}

export function benjaminiHochberg(pValues: number[]): number[] {
  const m = pValues.length;
  if (m === 0) return [];
  const indexed = pValues.map((p, idx) => ({ p, idx })).sort((x, y) => x.p - y.p);
  const adjusted = new Array<number>(m);
  let prevMin = 1;
  for (let i = m - 1; i >= 0; i--) {
    const rank = i + 1;
    const raw = (indexed[i].p * m) / rank;
    prevMin = Math.min(prevMin, raw, 1);
    adjusted[indexed[i].idx] = prevMin;
  }
  return adjusted;
}

function median(values: number[]): number | undefined {
  if (!values.length) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

type FactorDef = {
  id: string;
  label: string;
  category: string;
  allowLag0: boolean;
  premonitoryCandidate?: boolean;
  evaluate: (ctx: {
    targetDate: string;
    factorDate: string;
    entry: DayEntry | undefined;
    prevEntry: DayEntry | undefined;
    medianWakeMinutes: number | undefined;
    cycleStartDates: Set<string>;
    firstAttackStartToday: Date | undefined;
    lag: 0 | 1 | 2;
  }) => boolean | undefined;
};

/** Un pasto saltato non ha un orario: si usa quello in cui di solito sarebbe finito. */
const USUAL_MEAL_END: Record<string, string> = { colazione: '10:00', pranzo: '14:30', cena: '21:30' };

function isBeforeAttack(dateKey: string, hhmm: string, attackStart: Date): boolean {
  return combineDateAndHHMM(dateKey, hhmm).getTime() < attackStart.getTime();
}

export function computeCorrelations(
  dayEntries: DayEntry[],
  attacks: Attack[],
  customFoodLabels: Record<string, string> = {},
  customEnvLabels: Record<string, string> = {}
): CorrelationSummary {
  const dayMap = new Map<string, DayEntry>();
  for (const d of dayEntries) {
    dayMap.set(d.date, d);
  }

  const startsByDay = new Map<string, Attack[]>();
  const ongoingFromPriorDay = new Set<string>();
  const maxIntensityByDay = new Map<string, number>();

  for (const a of attacks) {
    const startKey = toLocalDateKey(a.start);
    const list = startsByDay.get(startKey) ?? [];
    list.push(a);
    startsByDay.set(startKey, list);

    const maxInt = a.intensity.length
      ? Math.max(...a.intensity.map((i) => i.value))
      : undefined;

    const covered = getAttackCoveredDays(a);
    for (const day of covered) {
      if (day !== startKey) {
        ongoingFromPriorDay.add(day);
      }
      if (maxInt !== undefined) {
        maxIntensityByDay.set(day, Math.max(maxIntensityByDay.get(day) ?? 0, maxInt));
      }
    }
  }

  const compiledDaysList = dayEntries.filter((d) => d.morningDone || d.eveningDone);
  const eligibleOutcomeDays = compiledDaysList.filter((d) => !ongoingFromPriorDay.has(d.date));
  const attackStartDaysCount = eligibleOutcomeDays.filter((d) => startsByDay.has(d.date)).length;

  const ready =
    compiledDaysList.length >= MIN_COMPILED_DAYS && attackStartDaysCount >= MIN_ATTACK_STARTS;

  if (!ready) {
    return {
      ready: false,
      compiledDays: compiledDaysList.length,
      attackStartDays: attackStartDaysCount,
      requiredDays: MIN_COMPILED_DAYS,
      requiredAttacks: MIN_ATTACK_STARTS,
      results: [],
      intensityResults: [],
      unlinkedFactorsCount: 0,
    };
  }

  const wakeMinutesAll = dayEntries
    .map((d) => wakeTimeToMinutes(d.sleep?.wake))
    .filter((v): v is number => v !== undefined);
  const medianWakeMinutes = median(wakeMinutesAll);

  const cycleStartDates = new Set<string>();
  for (const d of dayEntries) {
    if (d.cycle?.flow) {
      const prev = dayMap.get(addDays(d.date, -1));
      if (!prev?.cycle?.flow) {
        cycleStartDates.add(d.date);
      }
    }
  }

  const foodIds = new Set<string>();
  const envIds = new Set<string>();
  for (const d of dayEntries) {
    for (const t of d.foodTags ?? []) foodIds.add(t);
    for (const e of d.factors ?? []) envIds.add(e);
  }

  const factorDefs: FactorDef[] = [
    {
      id: 'sleep_lt6',
      label: 'Sonno sotto le 6 ore',
      category: 'Sonno',
      allowLag0: true,
      evaluate: ({ entry }) =>
        entry?.sleep?.hours === undefined ? undefined : entry.sleep.hours < 6,
    },
    {
      id: 'sleep_6_75',
      label: 'Sonno tra 6 e 7,5 ore',
      category: 'Sonno',
      allowLag0: true,
      evaluate: ({ entry }) =>
        entry?.sleep?.hours === undefined
          ? undefined
          : entry.sleep.hours >= 6 && entry.sleep.hours < 7.5,
    },
    {
      id: 'sleep_75_9',
      label: 'Sonno tra 7,5 e 9 ore',
      category: 'Sonno',
      allowLag0: true,
      evaluate: ({ entry }) =>
        entry?.sleep?.hours === undefined
          ? undefined
          : entry.sleep.hours >= 7.5 && entry.sleep.hours <= 9,
    },
    {
      id: 'sleep_gt9',
      label: 'Sonno oltre le 9 ore',
      category: 'Sonno',
      allowLag0: true,
      evaluate: ({ entry }) =>
        entry?.sleep?.hours === undefined ? undefined : entry.sleep.hours > 9,
    },
    {
      id: 'wake_shift_90',
      label: 'Orario di sveglia spostato >90 min',
      category: 'Sonno',
      allowLag0: true,
      evaluate: ({ entry, medianWakeMinutes: med }) => {
        const wm = wakeTimeToMinutes(entry?.sleep?.wake);
        if (wm === undefined || med === undefined) return undefined;
        return circularMinutesDiff(wm, med) > 90;
      },
    },
    {
      id: 'stress_low',
      label: 'Stress basso (0–3)',
      category: 'Mente',
      allowLag0: false,
      evaluate: ({ entry }) =>
        entry?.stress === undefined ? undefined : entry.stress <= 3,
    },
    {
      id: 'stress_mid',
      label: 'Stress medio (4–6)',
      category: 'Mente',
      allowLag0: false,
      evaluate: ({ entry }) =>
        entry?.stress === undefined ? undefined : entry.stress >= 4 && entry.stress <= 6,
    },
    {
      id: 'stress_high',
      label: 'Stress alto (7–10)',
      category: 'Mente',
      allowLag0: false,
      evaluate: ({ entry }) =>
        entry?.stress === undefined ? undefined : entry.stress >= 7,
    },
    {
      id: 'stress_drop_3',
      label: 'Calo di stress ≥3 punti rispetto al giorno prima',
      category: 'Mente',
      allowLag0: false,
      evaluate: ({ entry, prevEntry }) => {
        if (entry?.stress === undefined || prevEntry?.stress === undefined) return undefined;
        return prevEntry.stress - entry.stress >= 3;
      },
    },
    {
      id: 'fatigue_high',
      label: 'Stanchezza alta (7–10)',
      category: 'Mente',
      allowLag0: false,
      premonitoryCandidate: true,
      evaluate: ({ entry }) =>
        entry?.fatigue === undefined ? undefined : entry.fatigue >= 7,
    },
    {
      id: 'skipped_meal',
      label: 'Pasto principale saltato',
      category: 'Dieta',
      allowLag0: true,
      evaluate: ({ factorDate, entry, firstAttackStartToday }) => {
        const mainMeals = (entry?.meals ?? []).filter((m) => m.type !== 'spuntini');
        if (mainMeals.length === 0) return undefined;
        const skipped = mainMeals.filter((m) => m.skipped);
        if (skipped.length === 0) return false;
        if (!firstAttackStartToday) return true;
        // Saltato solo dopo l'inizio della crisi: può esserne l'effetto, quindi non si conta.
        return skipped.some((m) =>
          isBeforeAttack(factorDate, USUAL_MEAL_END[m.type], firstAttackStartToday)
        )
          ? true
          : undefined;
      },
    },
    {
      id: 'alcohol',
      label: 'Consumo di alcol',
      category: 'Dieta',
      allowLag0: false,
      evaluate: ({ entry }) => entry?.alcohol?.consumed,
    },
    {
      id: 'caffeine_high',
      label: '3 o più caffè/tè/energy drink',
      category: 'Bevande',
      allowLag0: true,
      evaluate: ({ factorDate, entry, firstAttackStartToday, lag }) => {
        if (entry?.caffeine?.count === undefined) return undefined;
        if (entry.caffeine.count < 3) return false;
        if (lag !== 0) return true;
        // Nello stesso giorno serve l'ora, con o senza crisi: altrimenti il confronto è falsato.
        if (!entry.caffeine.lastTime) return undefined;
        if (!firstAttackStartToday) return true;
        return isBeforeAttack(factorDate, entry.caffeine.lastTime, firstAttackStartToday)
          ? true
          : undefined;
      },
    },
    {
      id: 'low_water',
      label: 'Poca acqua (<4 bicchieri)',
      category: 'Bevande',
      allowLag0: false,
      evaluate: ({ entry }) =>
        entry?.water === undefined ? undefined : entry.water < 4,
    },
    {
      id: 'exercise_any',
      label: 'Attività fisica svolta',
      category: 'Attività',
      allowLag0: false,
      evaluate: ({ entry }) => {
        if (entry?.exercise?.minutes === undefined) return undefined;
        return entry.exercise.minutes > 0;
      },
    },
    {
      id: 'high_screen',
      label: 'Molte ore di schermo (≥6 ore)',
      category: 'Attività',
      allowLag0: false,
      evaluate: ({ entry }) =>
        entry?.screenHours === undefined ? undefined : entry.screenHours >= 6,
    },
    {
      id: 'weekend',
      label: 'Fine settimana (sabato o domenica)',
      category: 'Calendario',
      allowLag0: true,
      evaluate: ({ factorDate }) => {
        const wd = parseLocalDateKey(factorDate).getDay();
        return wd === 0 || wd === 6;
      },
    },
    {
      id: 'pressure_drop',
      label: 'Variazione pressione ≥5 hPa in 24h',
      category: 'Meteo',
      allowLag0: true,
      evaluate: ({ entry }) => {
        if (entry?.weather?.delta24h === undefined) return undefined;
        return Math.abs(entry.weather.delta24h) >= 5;
      },
    },
    {
      id: 'cycle_window',
      label: 'Finestra mestruale (-2 / +3 giorni)',
      category: 'Ciclo',
      allowLag0: true,
      evaluate: ({ factorDate, entry, cycleStartDates: starts }) => {
        if (entry?.cycle?.flow === undefined && starts.size === 0) return undefined;
        for (let offset = -3; offset <= 2; offset++) {
          if (starts.has(addDays(factorDate, offset))) return true;
        }
        return false;
      },
    },
  ];

  for (const id of foodIds) {
    const label = customFoodLabels[id] ?? id;
    factorDefs.push({
      id: `food_${id}`,
      label,
      category: 'Dieta',
      allowLag0: false,
      premonitoryCandidate: id === 'cioccolato',
      evaluate: ({ entry }) => {
        if (!entry?.eveningDone) return undefined;
        return (entry.foodTags ?? []).includes(id);
      },
    });
  }

  for (const id of envIds) {
    const label = customEnvLabels[id] ?? id;
    factorDefs.push({
      id: `env_${id}`,
      label,
      category: 'Ambiente',
      allowLag0: false,
      evaluate: ({ entry }) => {
        if (!entry?.eveningDone) return undefined;
        return (entry.factors ?? []).includes(id);
      },
    });
  }

  type RawEval = Omit<CorrelationResult, 'fdrAdjustedP' | 'strength'>;
  const rawResults: RawEval[] = [];
  const intensityResults: SecondaryIntensityResult[] = [];

  for (const factor of factorDefs) {
    const lags: (0 | 1 | 2)[] = factor.allowLag0 ? [0, 1, 2] : [1, 2];

    for (const lag of lags) {
      let a = 0;
      let b = 0;
      let c = 0;
      let d = 0;

      const withInt: number[] = [];
      const withoutInt: number[] = [];

      for (const day of compiledDaysList) {
        const targetDate = day.date;
        const factorDate = addDays(targetDate, -lag);
        const factorEntry = dayMap.get(factorDate);
        const prevFactorEntry = dayMap.get(addDays(factorDate, -1));
        const dayAttacks = startsByDay.get(targetDate);
        const earliestAttack =
          lag === 0 && dayAttacks && dayAttacks.length > 0
            ? new Date(Math.min(...dayAttacks.map((x) => new Date(x.start).getTime())))
            : undefined;

        const present = factor.evaluate({
          targetDate,
          factorDate,
          entry: factorEntry,
          prevEntry: prevFactorEntry,
          medianWakeMinutes,
          cycleStartDates,
          firstAttackStartToday: earliestAttack,
          lag,
        });

        if (present === undefined) continue;

        const dailyMax = maxIntensityByDay.get(targetDate) ?? 0;
        if (present) withInt.push(dailyMax);
        else withoutInt.push(dailyMax);

        if (!ongoingFromPriorDay.has(targetDate)) {
          const hasAttackStart = Boolean(dayAttacks && dayAttacks.length > 0);
          if (present) {
            if (hasAttackStart) a++;
            else b++;
          } else {
            if (hasAttackStart) c++;
            else d++;
          }
        }
      }

      if (withInt.length >= MIN_GROUP_SIZE && withoutInt.length >= MIN_GROUP_SIZE) {
        const mWith = withInt.reduce((s, v) => s + v, 0) / withInt.length;
        const mWithout = withoutInt.reduce((s, v) => s + v, 0) / withoutInt.length;
        const pInt = welchApproxPValue(withInt, withoutInt);
        const diff = Math.round((mWith - mWithout) * 10) / 10;
        if (diff >= 0.8 && pInt < 0.05) {
          const lagLabel =
            lag === 0 ? 'Stesso giorno' : lag === 1 ? 'Giorno prima' : 'Due giorni prima';
          intensityResults.push({
            factorId: factor.id,
            label: factor.label,
            category: factor.category,
            lagDays: lag,
            withMeanIntensity: Math.round(mWith * 10) / 10,
            withCount: withInt.length,
            withoutMeanIntensity: Math.round(mWithout * 10) / 10,
            withoutCount: withoutInt.length,
            diffMean: diff,
            pValue: pInt,
            summaryText: `${lagLabel} (${factor.label}): intensità media ${
              Math.round(mWith * 10) / 10
            }/10 su ${withInt.length} gg vs ${
              Math.round(mWithout * 10) / 10
            }/10 negli altri ${withoutInt.length} gg.`,
          });
        }
      }

      const withTotal = a + b;
      const withoutTotal = c + d;
      if (withTotal < MIN_GROUP_SIZE || withoutTotal < MIN_GROUP_SIZE) {
        continue;
      }

      const withPct = Math.round((a / withTotal) * 100);
      const withoutPct = Math.round((c / withoutTotal) * 100);
      const pValue = fisherExactTwoTailed(a, b, c, d);

      const lagLabel =
        lag === 0
          ? 'Nello stesso giorno'
          : lag === 1
          ? 'Il giorno precedente'
          : 'Due giorni prima';

      const summaryText = `${lagLabel} (${factor.label}): crisi ${a} volte su ${withTotal} (${withPct}%). Negli altri giorni: ${c} su ${withoutTotal} (${withoutPct}%).`;

      rawResults.push({
        factorId: factor.id,
        label: factor.label,
        category: factor.category,
        lagDays: lag,
        withFactorAttacks: a,
        withFactorTotal: withTotal,
        withFactorPct: withPct,
        withoutFactorAttacks: c,
        withoutFactorTotal: withoutTotal,
        withoutFactorPct: withoutPct,
        contingencyCounts: { a, b, c, d },
        pValue,
        possiblePremonitory: Boolean(factor.premonitoryCandidate && lag <= 1 && withPct > withoutPct),
        summaryText,
      });
    }
  }

  const adjustedList = benjaminiHochberg(rawResults.map((r) => r.pValue));

  const results: CorrelationResult[] = rawResults.map((r, idx) => {
    const fdr = adjustedList[idx];
    const diff = r.withFactorPct - r.withoutFactorPct;
    const absDiff = Math.abs(diff);

    let strength: CorrelationStrength = 'nessun indizio';
    if (diff > 8) {
      if (fdr < 0.1 && r.withFactorTotal >= 10) {
        strength = 'indizio più solido';
      } else if (r.pValue < 0.05 || (absDiff >= 20 && r.withFactorTotal >= 8)) {
        strength = 'indizio moderato';
      } else if (absDiff >= 12) {
        strength = 'indizio debole';
      }
    }

    return {
      ...r,
      fdrAdjustedP: fdr,
      strength,
    };
  });

  results.sort((x, y) => {
    const rank = (s: CorrelationStrength) =>
      s === 'indizio più solido' ? 3 : s === 'indizio moderato' ? 2 : s === 'indizio debole' ? 1 : 0;
    const dr = rank(y.strength) - rank(x.strength);
    if (dr !== 0) return dr;
    return x.pValue - y.pValue;
  });

  intensityResults.sort((x, y) => x.pValue - y.pValue);

  const unlinkedFactorsCount = results.filter((r) => r.strength === 'nessun indizio').length;

  return {
    ready: true,
    compiledDays: compiledDaysList.length,
    attackStartDays: attackStartDaysCount,
    requiredDays: MIN_COMPILED_DAYS,
    requiredAttacks: MIN_ATTACK_STARTS,
    results,
    intensityResults,
    unlinkedFactorsCount,
  };
}

export function generateSyntheticDemoData(baseDate = '2026-06-01'): {
  dayEntries: DayEntry[];
  attacks: Attack[];
} {
  const dayEntries: DayEntry[] = [];
  const attacks: Attack[] = [];
  let seed = 421337;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  for (let i = 0; i < 90; i++) {
    const date = addDays(baseDate, i);
    const shortSleep = i % 5 === 0;
    const hours = shortSleep ? 5.0 : 7.5;
    const hadChocolate = rand() < 0.35;

    dayEntries.push({
      date,
      sleep: {
        bed: shortSleep ? '01:30' : '23:15',
        wake: shortSleep ? '06:30' : '06:45',
        hours,
        quality: shortSleep ? 2 : 4,
      },
      stress: Math.floor(rand() * 8),
      foodTags: hadChocolate ? ['cioccolato'] : [],
      factors: [],
      morningDone: true,
      eveningDone: true,
    });

    const pCrisis = shortSleep ? 0.56 : 0.2;
    if (rand() < pCrisis) {
      attacks.push({
        id: `demo-${date}`,
        start: `${date}T14:00:00`,
        end: `${date}T18:30:00`,
        intensity: [{ time: `${date}T14:00:00`, value: shortSleep ? 7 : 5 }],
      });
    }
  }

  return { dayEntries, attacks };
}
