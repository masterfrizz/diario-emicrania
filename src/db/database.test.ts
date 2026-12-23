import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createBackupPayload,
  db,
  exportDaysCsv,
  getOrCreateSettings,
  importBackupPayload,
  patchDayEntry,
  recordIntensity,
  removeMedication,
  startCrisis,
  tagIdFromLabel,
  updateSettings,
  validateBackupPayload,
  wipeAllData,
} from './database';
import { compute30DayCounters } from '../analysis/counters';
import { syncMissingWeather } from '../services/weather';
import { toLocalDateKey } from '../utils/dates';
import type { Attack, Medication } from '../types/diary';

const triptan: Medication = { id: 'm1', name: 'Prova', class: 'triptano', preventive: false };
const night: Attack = {
  id: 'a1',
  start: '2026-12-10T22:30:00.000Z',
  end: '2026-12-11T03:15:00.000Z',
  intensity: [{ time: '2026-12-10T22:30:00.000Z', value: 7 }],
};

beforeEach(async () => {
  await wipeAllData();
});

describe('backup', () => {
  const fill = async () => {
    await patchDayEntry('2026-12-10', { stress: 0, foodTags: ['cioccolato'], eveningDone: true });
    await patchDayEntry('2026-12-11', { sleep: { hours: 5.5 }, morningDone: true });
    await db.attacks.put(night);
    await db.medications.put(triptan);
    await db.intakes.put({ id: 'i1', medicationId: 'm1', attackId: 'a1', time: night.start });
    await updateSettings({ cycleEnabled: true, onboardingDone: true });
  };

  it('esporta, cancella, ripristina: i dati sono identici', async () => {
    await fill();
    const before = await createBackupPayload();
    const file = JSON.stringify(before);
    await wipeAllData();
    expect(await db.attacks.count()).toBe(0);
    const check = validateBackupPayload(JSON.parse(file));
    expect(check.valid).toBe(true);
    await importBackupPayload(check.payload!, 'replace');
    expect((await createBackupPayload()).data).toEqual(JSON.parse(file).data);
  });

  it('unire un backup vecchio non sovrascrive giornate, crisi e impostazioni più recenti', async () => {
    await fill();
    const old = JSON.parse(JSON.stringify(await createBackupPayload()));
    await new Promise((r) => setTimeout(r, 5));
    await patchDayEntry('2026-12-10', { stress: 8 });
    await db.attacks.update('a1', { impact: 'bed' });
    await updateSettings({ cycleEnabled: false });
    await db.dayEntries.delete('2026-12-11');
    await importBackupPayload(old, 'merge');
    expect((await db.dayEntries.get('2026-12-10'))?.stress).toBe(8);
    expect((await db.dayEntries.get('2026-12-11'))?.sleep?.hours).toBe(5.5);
    expect((await db.attacks.get('a1'))?.impact).toBe('bed');
    expect((await getOrCreateSettings()).cycleEnabled).toBe(false);
  });

  it('unire tiene la sera scritta sul telefono e la notte scritta nel backup', async () => {
    await patchDayEntry('2026-12-10', { stress: 6, eveningDone: true });
    const backup = JSON.parse(JSON.stringify(await createBackupPayload()));
    backup.data.dayEntries = [
      {
        date: '2026-12-10',
        sleep: { hours: 5 },
        morningDone: true,
        eveningDone: false,
        updatedAt: '2099-01-01T00:00:00.000Z',
      },
    ];
    await importBackupPayload(backup, 'merge');
    expect(await db.dayEntries.get('2026-12-10')).toMatchObject({
      stress: 6,
      sleep: { hours: 5 },
      morningDone: true,
      eveningDone: true,
    });
  });

  it('rifiuta un backup danneggiato che bloccherebbe l’app', () => {
    const base = { app: 'diario-emicrania-pwa', schemaVersion: 2, exportedAt: '' };
    const data = { dayEntries: [], attacks: [], medications: [], intakes: [] };
    const bad = (patch: object) =>
      validateBackupPayload({ ...base, data: { ...data, ...patch } }).valid;
    expect(bad({})).toBe(true);
    expect(bad({ attacks: [{ id: 'x', start: '2026-12-10T10:00:00Z' }] })).toBe(false);
    expect(bad({ dayEntries: [{ date: 'ieri' }] })).toBe(false);
    expect(bad({ intakes: [{ id: 'i' }] })).toBe(false);
  });
});

describe('registrazione', () => {
  it('un doppio tocco apre una sola crisi', async () => {
    const [a, b] = await Promise.all([startCrisis(), startCrisis()]);
    expect(a).toBe(b);
    expect(await db.attacks.count()).toBe(1);
  });

  it('un tocco sbagliato si corregge, una misura successiva si aggiunge', async () => {
    const id = await startCrisis();
    const t0 = new Date('2026-12-10T10:00:00Z');
    await recordIntensity(id, 9, db, t0);
    await recordIntensity(id, 6, db, new Date(t0.getTime() + 20_000));
    await recordIntensity(id, 7, db, new Date(t0.getTime() + 3_600_000));
    expect((await db.attacks.get(id))?.intensity.map((i) => i.value)).toEqual([6, 7]);
  });

  it('salvare la sera non tocca il sonno della stessa giornata', async () => {
    await patchDayEntry('2026-12-10', { sleep: { hours: 7 }, morningDone: true });
    await patchDayEntry('2026-12-10', { stress: 3, eveningDone: true });
    expect(await db.dayEntries.get('2026-12-10')).toMatchObject({
      sleep: { hours: 7 },
      stress: 3,
      morningDone: true,
      eveningDone: true,
    });
  });

  it('togliere un farmaco già usato non cambia i conteggi', async () => {
    await db.medications.put(triptan);
    const now = new Date();
    await db.intakes.put({ id: 'i1', medicationId: 'm1', time: now.toISOString() });
    const count = async () =>
      compute30DayCounters([], await db.medications.toArray(), await db.intakes.toArray(), now)
        .acuteDaysByClass[0]?.daysCount;
    expect(await count()).toBe(1);
    await removeMedication('m1');
    expect(await count()).toBe(1);
    await db.medications.put({ ...triptan, id: 'm2' });
    await removeMedication('m2');
    expect(await db.medications.get('m2')).toBeUndefined();
  });

  it('il meteo non cancella una giornata compilata mentre lo scarica', async () => {
    const today = toLocalDateKey(new Date());
    const yesterday = toLocalDateKey(new Date(Date.now() - 86400000));
    vi.stubGlobal('navigator', { onLine: true });
    vi.stubGlobal('fetch', async () => {
      await patchDayEntry(today, { stress: 9, eveningDone: true });
      return new Response(
        JSON.stringify({
          hourly: {
            time: [`${yesterday}T12:00`, `${today}T12:00`],
            temperature_2m: [10, 12],
            relative_humidity_2m: [50, 60],
            pressure_msl: [1010, 1003],
          },
        })
      );
    });
    const settings = await getOrCreateSettings();
    const res = await syncMissingWeather({
      ...settings,
      weatherEnabled: true,
      weatherLocation: { lat: 45, lon: 9 },
    });
    vi.unstubAllGlobals();
    expect(res.updatedCount).toBe(1);
    expect(await db.dayEntries.get(today)).toMatchObject({
      stress: 9,
      eveningDone: true,
      weather: { delta24h: -7 },
    });
  });
});

describe('esportazioni', () => {
  it('CSV leggibile da Excel italiano', async () => {
    await patchDayEntry('2026-12-10', { sleep: { hours: 7.5 }, note: 'a; "b"', morningDone: true });
    const csv = await exportDaysCsv();
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain('"7,5"');
    expect(csv).toContain('"a; ""b"""');
  });

  it('CSV con le crisi dei giorni senza check-in', async () => {
    await db.attacks.put(night);
    const rows = (await exportDaysCsv()).split('\r\n');
    expect(rows).toHaveLength(2);
    expect(rows[1]).toContain(toLocalDateKey(night.start));
  });

  it('voci personalizzate con accenti o emoji hanno sempre un nome interno', () => {
    expect(tagIdFromLabel('Caffè lungo')).toBe('caffe_lungo');
    expect(tagIdFromLabel('🍕')).not.toBe('');
  });
});
