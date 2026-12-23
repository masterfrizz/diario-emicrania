import { db, updateSettings } from '../db/database';
import type { AppSettings, DayEntry } from '../types/diary';
import { addDays, toLocalDateKey } from '../utils/dates';

export function roundCoord(value: number): number {
  return Math.round(value * 10) / 10;
}

export function getRoundedBrowserLocation(): Promise<{ lat: number; lon: number }> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Geolocalizzazione non disponibile su questo dispositivo.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          lat: roundCoord(pos.coords.latitude),
          lon: roundCoord(pos.coords.longitude),
        });
      },
      (err) => reject(new Error(err.message || 'Permesso posizione negato.')),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 3600000 }
    );
  });
}

type OpenMeteoHourlyResponse = {
  hourly?: {
    time: string[];
    temperature_2m: (number | null)[];
    relative_humidity_2m: (number | null)[];
    pressure_msl: (number | null)[];
  };
};

function aggregateDailyFromHourly(data: OpenMeteoHourlyResponse) {
  const byDay = new Map<string, { temps: number[]; hums: number[]; press: number[] }>();

  if (!data.hourly) return new Map<string, DayEntry['weather']>();

  const { time, temperature_2m, relative_humidity_2m, pressure_msl } = data.hourly;
  for (let i = 0; i < time.length; i++) {
    const dayKey = time[i].slice(0, 10);
    const bucket = byDay.get(dayKey) ?? { temps: [], hums: [], press: [] };
    const t = temperature_2m[i];
    const h = relative_humidity_2m[i];
    const p = pressure_msl[i];
    if (typeof t === 'number') bucket.temps.push(t);
    if (typeof h === 'number') bucket.hums.push(h);
    if (typeof p === 'number') bucket.press.push(p);
    byDay.set(dayKey, bucket);
  }

  const avg = (arr: number[]) =>
    arr.length ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10 : 0;

  const sortedDays = [...byDay.keys()].sort();
  const result = new Map<string, NonNullable<DayEntry['weather']>>();

  for (const d of sortedDays) {
    const b = byDay.get(d)!;
    if (!b.temps.length || !b.press.length) continue;
    const pressure = avg(b.press);
    const prevBucket = byDay.get(addDays(d, -1));
    // Senza il giorno prima la variazione è sconosciuta, non zero.
    if (!prevBucket?.press.length) continue;
    const prevPressure = avg(prevBucket.press);

    result.set(d, {
      temp: avg(b.temps),
      humidity: Math.round(avg(b.hums)),
      pressure,
      delta24h: Math.round((pressure - prevPressure) * 10) / 10,
    });
  }
  return result;
}

export async function syncMissingWeather(
  settings: AppSettings,
  targetDb: typeof db = db
): Promise<{
  updatedCount: number;
  error?: string;
}> {
  if (!settings.weatherEnabled || !navigator.onLine) {
    return { updatedCount: 0 };
  }

  let coords = settings.weatherLocation;
  if (!coords) {
    try {
      coords = await getRoundedBrowserLocation();
      await updateSettings({ weatherLocation: coords }, targetDb);
    } catch (e) {
      return {
        updatedCount: 0,
        error: e instanceof Error ? e.message : 'Posizione non disponibile.',
      };
    }
  }

  try {
    const forecastUrl =
      `https://api.open-meteo.com/v1/forecast` +
      `?latitude=${coords.lat}&longitude=${coords.lon}` +
      `&hourly=temperature_2m,relative_humidity_2m,pressure_msl` +
      `&past_days=14&forecast_days=1&timezone=auto`;

    const resp = await fetch(forecastUrl);
    if (!resp.ok) throw new Error(`Errore Open-Meteo (${resp.status})`);
    const json = (await resp.json()) as OpenMeteoHourlyResponse;
    const weatherMap = aggregateDailyFromHourly(json);

    const todayKey = toLocalDateKey(new Date());
    const minCutoff = addDays(todayKey, -90);
    const allEntries = await targetDb.dayEntries.toArray();
    const olderMissing = allEntries.filter(
      (e) =>
        e.date >= minCutoff &&
        !e.weather &&
        !weatherMap.has(e.date) &&
        (e.morningDone || e.eveningDone)
    );

    if (olderMissing.length > 0) {
      const sortedDates = olderMissing.map((x) => x.date).sort();
      const startArchive = addDays(sortedDates[0], -1);
      const endArchive = sortedDates[sortedDates.length - 1];
      const archiveUrl =
        `https://archive-api.open-meteo.com/v1/archive` +
        `?latitude=${coords.lat}&longitude=${coords.lon}` +
        `&start_date=${startArchive}&end_date=${endArchive}` +
        `&hourly=temperature_2m,relative_humidity_2m,pressure_msl&timezone=auto`;
      try {
        const archResp = await fetch(archiveUrl);
        if (archResp.ok) {
          const archJson = (await archResp.json()) as OpenMeteoHourlyResponse;
          const archMap = aggregateDailyFromHourly(archJson);
          for (const [k, v] of archMap.entries()) {
            if (!weatherMap.has(k)) weatherMap.set(k, v);
          }
        }
      } catch {}
    }

    let updatedCount = 0;

    const targetDates = new Set<string>([
      todayKey,
      ...allEntries.filter((e) => !e.weather).map((e) => e.date),
    ]);

    for (const dKey of targetDates) {
      const w = weatherMap.get(dKey);
      if (!w) continue;
      // Rilegge la giornata al momento di scrivere: potrebbe essere stata compilata intanto.
      await targetDb.transaction('rw', targetDb.dayEntries, async () => {
        const existing = await targetDb.dayEntries.get(dKey);
        if (existing?.weather) return;
        await targetDb.dayEntries.put({
          ...(existing ?? { date: dKey, morningDone: false, eveningDone: false }),
          weather: w,
        });
        updatedCount++;
      });
    }

    return { updatedCount };
  } catch (e) {
    return {
      updatedCount: 0,
      error: e instanceof Error ? e.message : 'Errore rete meteo.',
    };
  }
}
