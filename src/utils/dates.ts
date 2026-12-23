import type { Attack } from '../types/diary';

const pad2 = (n: number): string => String(n).padStart(2, '0');

export function toLocalDateKey(input: Date | string): string {
  const d = typeof input === 'string' ? new Date(input) : input;
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function parseLocalDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0, 0);
}

export function addDays(dateKey: string, delta: number): string {
  const d = parseLocalDateKey(dateKey);
  d.setDate(d.getDate() + delta);
  return toLocalDateKey(d);
}

export function getIsoTimeHHMM(date: Date = new Date()): string {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function combineDateAndHHMM(dateKey: string, hhmm: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  const [hh, mm] = hhmm.split(':').map(Number);
  return new Date(y, m - 1, d, hh, mm, 0, 0);
}

export function isoToLocalDateAndHHMM(iso: string): { date: string; time: string } {
  const d = new Date(iso);
  return { date: toLocalDateKey(d), time: getIsoTimeHHMM(d) };
}

export function calculateSleepHours(bed?: string, wake?: string): number | undefined {
  if (!bed || !wake) return undefined;
  const [bh, bm] = bed.split(':').map(Number);
  const [wh, wm] = wake.split(':').map(Number);
  if ([bh, bm, wh, wm].some((v) => Number.isNaN(v))) return undefined;
  const bedMin = bh * 60 + bm;
  let wakeMin = wh * 60 + wm;
  if (wakeMin <= bedMin) {
    wakeMin += 24 * 60;
  }
  const diffHours = (wakeMin - bedMin) / 60;
  return Math.round(diffHours * 10) / 10;
}

export function wakeTimeToMinutes(wake?: string): number | undefined {
  if (!wake) return undefined;
  const [h, m] = wake.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return undefined;
  return h * 60 + m;
}

export function circularMinutesDiff(a: number, b: number): number {
  const diff = Math.abs(a - b);
  return Math.min(diff, 1440 - diff);
}

const OPEN_ATTACK_LIMIT_MS = 72 * 3600 * 1000;

/**
 * Una crisi mai chiusa vale fino a 72 ore dall'inizio o dall'ultima intensità segnata:
 * se ci si dimentica «È finita», i conteggi non crescono all'infinito.
 */
function openAttackEnd(attack: Attack, now: Date): Date {
  const last = attack.intensity[attack.intensity.length - 1]?.time ?? attack.start;
  return new Date(Math.min(now.getTime(), new Date(last).getTime() + OPEN_ATTACK_LIMIT_MS));
}

export function getAttackCoveredDays(attack: Attack, referenceNow: Date = new Date()): string[] {
  const startKey = toLocalDateKey(attack.start);
  const endDate = attack.end ? new Date(attack.end) : openAttackEnd(attack, referenceNow);
  const endKey = toLocalDateKey(endDate);
  const days: string[] = [];
  let cursor = startKey;
  let guard = 0;
  while (cursor <= endKey && guard < 60) {
    days.push(cursor);
    cursor = addDays(cursor, 1);
    guard++;
  }
  return days;
}

export function formatDateIt(dateKey: string): string {
  const d = parseLocalDateKey(dateKey);
  return d.toLocaleDateString('it-IT', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

export function formatTimeIt(iso: string): string {
  return new Date(iso).toLocaleTimeString('it-IT', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Valore per <input type="datetime-local">, in ora locale. */
export function isoToLocalInput(iso?: string): string {
  if (!iso) return '';
  const { date, time } = isoToLocalDateAndHHMM(iso);
  return `${date}T${time}`;
}

export function localInputToIso(value: string): string | undefined {
  const d = new Date(value);
  return value && !Number.isNaN(d.getTime()) ? d.toISOString() : undefined;
}
