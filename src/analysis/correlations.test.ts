import { describe, expect, it } from 'vitest';
import { computeCorrelations, generateSyntheticDemoData } from './correlations';
import { validateBackupPayload, BACKUP_SCHEMA_VERSION } from '../db/database';
import { addDays, getAttackCoveredDays } from '../utils/dates';
import type { Attack, BackupPayload, DayEntry } from '../types/diary';

describe('Crisi a cavallo della mezzanotte e cambio ora legale', () => {
  it('copre sia la data di inizio che quella di fine locale', () => {
    const attack: Attack = {
      id: 'a1',
      start: '2026-12-10T23:30:00',
      end: '2026-12-11T04:15:00',
      intensity: [{ time: '2026-12-10T23:30:00', value: 7 }],
    };
    expect(getAttackCoveredDays(attack)).toEqual(['2026-12-10', '2026-12-11']);
  });

  it('non salta né duplica giorni al passaggio ora legale di marzo e ottobre', () => {
    expect(addDays('2026-03-28', 1)).toBe('2026-03-29');
    expect(addDays('2026-03-29', 1)).toBe('2026-03-30');
    expect(addDays('2026-10-24', 1)).toBe('2026-10-25');
    expect(addDays('2026-10-25', 1)).toBe('2026-10-26');
  });
});

describe('Validazione export/import JSON', () => {
  it('valida correttamente un payload versionato completo', () => {
    const payload: BackupPayload = {
      schemaVersion: BACKUP_SCHEMA_VERSION,
      exportedAt: '2026-12-14T12:00:00.000Z',
      app: 'diario-emicrania-pwa',
      data: {
        dayEntries: [{ date: '2026-12-14', morningDone: true, eveningDone: false }],
        attacks: [
          {
            id: 'x1',
            start: '2026-12-14T09:00:00.000Z',
            intensity: [{ time: '2026-12-14T09:00:00.000Z', value: 5 }],
          },
        ],
        medications: [],
        intakes: [],
      },
    };
    const res = validateBackupPayload(JSON.parse(JSON.stringify(payload)));
    expect(res.valid).toBe(true);
    expect(res.payload?.data.dayEntries[0].date).toBe('2026-12-14');
  });

  it('rifiuta un file non valido', () => {
    expect(validateBackupPayload({ foo: 'bar' }).valid).toBe(false);
  });
});

describe('Motore correlazioni (90 giorni sintetici, ciclo e intensità secondaria)', () => {
  it('rileva sonno <6 ore, mostra conteggi 2x2 e scarta cioccolato neutro', () => {
    const { dayEntries, attacks } = generateSyntheticDemoData();
    const summary = computeCorrelations(dayEntries, attacks, { cioccolato: 'Cioccolato' });

    expect(summary.ready).toBe(true);

    const sleepLt6 = summary.results.find(
      (r) => r.factorId === 'sleep_lt6' && r.lagDays === 0
    );
    expect(sleepLt6).toBeDefined();
    expect(sleepLt6!.contingencyCounts.a + sleepLt6!.contingencyCounts.b).toBe(18);
    expect(sleepLt6!.withFactorPct).toBeGreaterThan(sleepLt6!.withoutFactorPct * 1.5);
    expect(sleepLt6!.strength).not.toBe('nessun indizio');

    const chocolateLag1 = summary.results.find(
      (r) => r.factorId === 'food_cioccolato' && r.lagDays === 1
    );
    expect(chocolateLag1).toBeDefined();
    expect(chocolateLag1!.strength).toBe('nessun indizio');

    const sleepInt = summary.intensityResults.find(
      (r) => r.factorId === 'sleep_lt6' && r.lagDays === 0
    );
    expect(sleepInt).toBeDefined();
    expect(sleepInt!.withMeanIntensity).toBeGreaterThan(sleepInt!.withoutMeanIntensity);
  });

  it('identifica correttamente la finestra mestruale -2/+3 giorni', () => {
    const days: DayEntry[] = [];
    const attacks: Attack[] = [];
    for (let i = 0; i < 40; i++) {
      const date = addDays('2026-08-01', i);
      const isFlow = i >= 10 && i <= 14;
      days.push({
        date,
        cycle: { flow: isFlow },
        morningDone: true,
        eveningDone: true,
      });
      const inCycleWindow = i >= 8 && i <= 13;
      if (inCycleWindow || i === 25 || i === 35) {
        attacks.push({
          id: `c-${i}`,
          start: `${date}T11:00:00`,
          end: `${date}T15:00:00`,
          intensity: [{ time: `${date}T11:00:00`, value: 6 }],
        });
      }
    }
    const res = computeCorrelations(days, attacks);
    const cycleRes = res.results.find(
      (r) => r.factorId === 'cycle_window' && r.lagDays === 0
    );
    expect(cycleRes).toBeDefined();
    expect(cycleRes!.withFactorAttacks).toBe(6);
    expect(cycleRes!.withFactorTotal).toBe(6);
    expect(cycleRes!.strength).not.toBe('nessun indizio');
  });

  const month = (fill: (i: number, attack: boolean) => Partial<DayEntry>) => {
    const days: DayEntry[] = [];
    const attacks: Attack[] = [];
    for (let i = 0; i < 40; i++) {
      const date = addDays('2026-08-01', i);
      const attack = i % 4 === 0;
      days.push({ date, morningDone: true, eveningDone: true, ...fill(i, attack) });
      if (attack) {
        attacks.push({ id: `x${i}`, start: `${date}T16:00:00`, end: `${date}T19:00:00`, intensity: [] });
      }
    }
    return computeCorrelations(days, attacks);
  };

  it('un pranzo saltato prima della crisi viene contato come presente', () => {
    const res = month((_, attack) => ({ meals: [{ type: 'pranzo', skipped: attack }] }));
    const meal = res.results.find((r) => r.factorId === 'skipped_meal' && r.lagDays === 0)!;
    expect(meal.contingencyCounts).toEqual({ a: 10, b: 0, c: 0, d: 30 });
    expect(meal.strength).toBe('indizio più solido');
  });

  it('una cena saltata dopo l’inizio della crisi non conta come causa', () => {
    const res = month((_, attack) => ({ meals: [{ type: 'cena', skipped: attack }] }));
    expect(res.results.find((r) => r.factorId === 'skipped_meal' && r.lagDays === 0)).toBeUndefined();
  });

  it('uno spuntino saltato non è un pasto saltato', () => {
    const res = month(() => ({ meals: [{ type: 'spuntini', skipped: true }] }));
    expect(res.results.some((r) => r.factorId === 'skipped_meal')).toBe(false);
  });
});
