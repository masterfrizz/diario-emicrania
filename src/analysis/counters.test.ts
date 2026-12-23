import { describe, expect, it } from 'vitest';
import { compute30DayCounters, computeMonthlyBreakdown } from './counters';
import type { Attack, DayEntry, Intake, Medication } from '../types/diary';

describe('Contatori 30 giorni e soglie farmaci', () => {
  const meds: Medication[] = [
    { id: 'm1', name: 'Sumatriptan', class: 'triptano', dose: '50mg', preventive: false },
    { id: 'm2', name: 'Ibuprofene', class: 'FANS/aspirina', dose: '400mg', preventive: false },
    { id: 'm3', name: 'Magnesio', class: 'altro', preventive: true },
  ];

  it('conta correttamente crisi a cavallo di mezzanotte, efficacia 2h e avvisi a 8 e 12', () => {
    const ref = new Date('2026-12-20T12:00:00');
    const attacks: Attack[] = [
      {
        id: 'a1',
        start: '2026-12-05T22:00:00',
        end: '2026-12-06T08:00:00',
        intensity: [{ time: '2026-12-05T22:00:00', value: 7 }],
        location: ['sinistra'],
        quality: ['pulsante'],
        symptoms: ['nausea', 'fotofobia'],
      },
    ];

    const intakes: Intake[] = [];
    for (let d = 1; d <= 8; d++) {
      const day = String(d).padStart(2, '0');
      intakes.push({
        id: `t-${d}`,
        medicationId: 'm1',
        time: `2026-12-${day}T10:00:00`,
        relief2h: d <= 6 ? 'full' : 'none',
      });
    }
    for (let d = 1; d <= 12; d++) {
      const day = String(d).padStart(2, '0');
      intakes.push({
        id: `f-${d}`,
        medicationId: 'm2',
        time: `2026-12-${day}T15:00:00`,
        relief2h: 'partial',
      });
    }
    intakes.push({
      id: 'p-1',
      medicationId: 'm3',
      time: '2026-12-01T08:00:00',
    });

    const res = compute30DayCounters(attacks, meds, intakes, ref);
    expect(res.headacheDays).toBe(2);
    expect(res.migraineFeatureDays).toBe(2);
    expect(res.anyOveruseWarning).toBe(true);

    const trip = res.acuteDaysByClass.find((c) => c.medClass === 'triptano');
    expect(trip?.daysCount).toBe(8);
    expect(trip?.warningTriggered).toBe(true);

    const fans = res.acuteDaysByClass.find((c) => c.medClass === 'FANS/aspirina');
    expect(fans?.daysCount).toBe(12);
    expect(fans?.warningTriggered).toBe(true);

    const effTrip = res.efficacyByMed.find((e) => e.medicationId === 'm1');
    expect(effTrip?.efficacyPct).toBe(75);
    expect(effTrip?.totalRated).toBe(8);
  });

  it('calcola riepilogo mensile con intensità e durata media', () => {
    const ref = new Date('2026-12-20T12:00:00');
    const days: DayEntry[] = [
      { date: '2026-12-01', morningDone: true, eveningDone: true },
      { date: '2026-12-02', morningDone: true, eveningDone: false },
    ];
    const attacks: Attack[] = [
      {
        id: 'a1',
        start: '2026-12-01T10:00:00',
        end: '2026-12-01T14:00:00',
        intensity: [{ time: '2026-12-01T10:00:00', value: 6 }],
      },
    ];
    const rows = computeMonthlyBreakdown(days, attacks, [], meds, 1, ref);
    expect(rows[0].headacheDays).toBe(1);
    expect(rows[0].avgIntensity).toBe(6);
    expect(rows[0].avgDurationHours).toBe(4);
  });

  it('avvisa con classi diverse prese in giorni diversi', () => {
    const ref = new Date('2026-12-20T12:00:00');
    const intakes: Intake[] = Array.from({ length: 9 }, (_, i) => ({
      id: `x${i}`,
      medicationId: i < 5 ? 'm1' : 'm2',
      time: `2026-12-0${i + 1}T10:00:00`,
    }));
    const res = compute30DayCounters([], meds, intakes, ref);
    expect(res.acuteDaysByClass.some((c) => c.warningTriggered)).toBe(false);
    expect(res.mixedAcuteClassesDays).toBe(9);
    expect(res.anyOveruseWarning).toBe(true);
  });

  it('una crisi dimenticata aperta non conta per settimane', () => {
    const ref = new Date('2026-12-20T12:00:00');
    const open: Attack = { id: 'o', start: '2026-12-01T10:00:00', intensity: [] };
    expect(compute30DayCounters([open], [], [], ref).headacheDays).toBe(4);
    open.intensity = [{ time: '2026-12-06T10:00:00', value: 5 }];
    expect(compute30DayCounters([open], [], [], ref).headacheDays).toBe(9);
  });

  it('il riepilogo del report parte dal giorno dichiarato, non da inizio mese', () => {
    const attack = (d: string): Attack => ({
      id: d,
      start: `${d}T10:00:00`,
      end: `${d}T12:00:00`,
      intensity: [],
    });
    const rows = computeMonthlyBreakdown(
      [],
      ['2026-12-01', '2026-12-10', '2027-01-01'].map(attack),
      [],
      [],
      2,
      new Date('2027-01-02T12:00:00'),
      '2026-12-04'
    );
    expect(rows.map((r) => r.headacheDays)).toEqual([1, 1]);
  });
});
