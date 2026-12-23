import Dexie, { type Table } from 'dexie';
import type {
  AppSettings,
  Attack,
  BackupPayload,
  CustomTagItem,
  DayEntry,
  EveningSectionId,
  Intake,
  Medication,
  TagListKey,
} from '../types/diary';
import { addDays, toLocalDateKey } from '../utils/dates';
import { generateSyntheticDemoData } from '../analysis/correlations';

export const BACKUP_SCHEMA_VERSION = 2;

export const DEFAULT_EVENING_ORDER: EveningSectionId[] = [
  'mente',
  'pasti',
  'alimenti',
  'bevande',
  'abitudini',
  'ambiente',
  'salute',
  'ciclo',
];

export const DEFAULT_CUSTOM_LISTS: Record<TagListKey, CustomTagItem[]> = {
  emotions: [
    { id: 'calma', label: 'Calma', hidden: false, builtin: true },
    { id: 'tensione', label: 'Tensione', hidden: false, builtin: true },
    { id: 'irritabilita', label: 'Irritabilità', hidden: false, builtin: true },
    { id: 'tristezza', label: 'Tristezza', hidden: false, builtin: true },
    { id: 'preoccupazione', label: 'Preoccupazione', hidden: false, builtin: true },
  ],
  foodTags: [
    { id: 'cioccolato', label: 'Cioccolato', hidden: false, builtin: true },
    { id: 'formaggi_stagionati', label: 'Formaggi stagionati', hidden: false, builtin: true },
    { id: 'salumi', label: 'Salumi', hidden: false, builtin: true },
    { id: 'glutammato', label: 'Glutammato (MSG)', hidden: false, builtin: true },
    { id: 'dolcificanti', label: 'Dolcificanti', hidden: false, builtin: true },
    { id: 'agrumi', label: 'Agrumi', hidden: false, builtin: true },
    { id: 'fritti', label: 'Fritti', hidden: false, builtin: true },
    { id: 'zuccheri_alti', label: 'Cibi molto zuccherati', hidden: false, builtin: true },
  ],
  environment: [
    { id: 'luce_intensa', label: 'Luce intensa', hidden: false, builtin: true },
    { id: 'rumore', label: 'Rumore forte', hidden: false, builtin: true },
    { id: 'odori_forti', label: 'Odori forti', hidden: false, builtin: true },
    { id: 'caldo', label: 'Caldo intenso', hidden: false, builtin: true },
    { id: 'viaggio', label: 'Viaggio', hidden: false, builtin: true },
    { id: 'altitudine', label: 'Altitudine', hidden: false, builtin: true },
  ],
  symptoms: [
    { id: 'nausea', label: 'Nausea', hidden: false, builtin: true },
    { id: 'vomito', label: 'Vomito', hidden: false, builtin: true },
    { id: 'fotofobia', label: 'Fastidio per la luce', hidden: false, builtin: true },
    { id: 'fonofobia', label: 'Fastidio per i suoni', hidden: false, builtin: true },
    { id: 'osmofobia', label: 'Fastidio per gli odori', hidden: false, builtin: true },
    { id: 'vertigini', label: 'Vertigini', hidden: false, builtin: true },
  ],
  prodrome: [
    { id: 'sbadigli', label: 'Sbadigli', hidden: false, builtin: true },
    { id: 'voglia_cibi', label: 'Voglia di cibi', hidden: false, builtin: true },
    { id: 'irritabilita_pre', label: 'Irritabilità', hidden: false, builtin: true },
    { id: 'collo_rigido', label: 'Collo rigido', hidden: false, builtin: true },
    { id: 'sonnolenza', label: 'Sonnolenza', hidden: false, builtin: true },
    { id: 'concentrazione', label: 'Difficoltà concentrazione', hidden: false, builtin: true },
  ],
  auraKinds: [
    { id: 'visiva', label: 'Visiva (luci/zig-zag)', hidden: false, builtin: true },
    { id: 'formicolii', label: 'Formicolii', hidden: false, builtin: true },
    { id: 'linguaggio', label: 'Difficoltà di linguaggio', hidden: false, builtin: true },
  ],
};

export const DEFAULT_SETTINGS: AppSettings = {
  id: 'main',
  onboardingDone: false,
  cycleEnabled: false,
  weatherEnabled: false,
  eveningSectionOrder: DEFAULT_EVENING_ORDER,
  hiddenEveningSections: [],
  customLists: DEFAULT_CUSTOM_LISTS,
};

export function normalizeSettings(partial?: Partial<AppSettings>): AppSettings {
  const orderSet = new Set(partial?.eveningSectionOrder ?? []);
  const eveningSectionOrder = [
    ...(partial?.eveningSectionOrder ?? []),
    ...DEFAULT_EVENING_ORDER.filter((s) => !orderSet.has(s)),
  ];

  const customLists = { ...DEFAULT_CUSTOM_LISTS };
  if (partial?.customLists) {
    (Object.keys(DEFAULT_CUSTOM_LISTS) as TagListKey[]).forEach((k) => {
      const existing = partial.customLists?.[k];
      if (existing && existing.length > 0) {
        customLists[k] = existing;
      }
    });
  }

  return {
    ...DEFAULT_SETTINGS,
    ...partial,
    id: 'main',
    eveningSectionOrder,
    hiddenEveningSections: partial?.hiddenEveningSections ?? [],
    customLists,
  };
}

export class MigraineDatabase extends Dexie {
  dayEntries!: Table<DayEntry, string>;
  attacks!: Table<Attack, string>;
  medications!: Table<Medication, string>;
  intakes!: Table<Intake, string>;
  settings!: Table<AppSettings, string>;

  constructor(name = 'DiarioEmicraniaDB') {
    super(name);
    this.version(1).stores({
      dayEntries: 'date, morningDone, eveningDone',
      attacks: 'id, start, end',
      medications: 'id, name, class, preventive',
      intakes: 'id, medicationId, attackId, time',
      settings: 'id',
    });

    this.version(2)
      .stores({
        dayEntries: 'date, morningDone, eveningDone',
        attacks: 'id, start, end',
        medications: 'id, name, class, preventive',
        intakes: 'id, medicationId, attackId, time',
        settings: 'id',
      })
      .upgrade(async (tx) => {
        const s = await tx.table('settings').get('main');
        if (s) {
          await tx.table('settings').put(normalizeSettings(s));
        }
      });
  }
}

export const db = new MigraineDatabase('DiarioEmicraniaDB');
export const demoDb = new MigraineDatabase('DiarioEmicraniaDemoDB');

export async function populateDemoDatabase(): Promise<void> {
  const { dayEntries, attacks } = generateSyntheticDemoData(
    addDays(toLocalDateKey(new Date()), -89)
  );
  await demoDb.transaction(
    'rw',
    [demoDb.dayEntries, demoDb.attacks, demoDb.medications, demoDb.intakes, demoDb.settings],
    async () => {
      await Promise.all([
        demoDb.dayEntries.clear(),
        demoDb.attacks.clear(),
        demoDb.medications.clear(),
        demoDb.intakes.clear(),
      ]);
      await demoDb.dayEntries.bulkPut(dayEntries);
      await demoDb.attacks.bulkPut(attacks);
      await demoDb.medications.put({
        id: 'demo-med-1',
        name: 'Sumatriptan (Demo)',
        class: 'triptano',
        dose: '50 mg',
        preventive: false,
      });
      const sampleIntakes: Intake[] = attacks.slice(0, 10).map((a, idx) => ({
        id: `demo-int-${idx}`,
        medicationId: 'demo-med-1',
        attackId: a.id,
        time: a.start,
        dose: '50 mg',
        relief2h: idx < 7 ? 'full' : idx < 9 ? 'partial' : 'none',
      }));
      await demoDb.intakes.bulkPut(sampleIntakes);
      await demoDb.settings.put({
        ...DEFAULT_SETTINGS,
        onboardingDone: true,
      });
    }
  );
}

export async function clearDemoDatabase(): Promise<void> {
  await demoDb.transaction(
    'rw',
    [demoDb.dayEntries, demoDb.attacks, demoDb.medications, demoDb.intakes, demoDb.settings],
    async () => {
      await Promise.all([
        demoDb.dayEntries.clear(),
        demoDb.attacks.clear(),
        demoDb.medications.clear(),
        demoDb.intakes.clear(),
        demoDb.settings.clear(),
      ]);
    }
  );
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage && navigator.storage.persist) {
      return await navigator.storage.persist();
    }
  } catch {
    return false;
  }
  return false;
}

export async function getOrCreateSettings(targetDb: MigraineDatabase = db): Promise<AppSettings> {
  const existing = await targetDb.settings.get('main');
  if (existing) {
    const normalized = normalizeSettings(existing);
    if (JSON.stringify(normalized) !== JSON.stringify(existing)) {
      await targetDb.settings.put(normalized);
    }
    return normalized;
  }
  await targetDb.settings.put(DEFAULT_SETTINGS);
  return DEFAULT_SETTINGS;
}

/** Aggiorna solo i campi indicati: non riscrive impostazioni cambiate nel frattempo. */
export async function updateSettings(
  patch: Partial<Omit<AppSettings, 'id'>>,
  targetDb: MigraineDatabase = db
): Promise<void> {
  await targetDb.transaction('rw', targetDb.settings, async () => {
    const current = (await targetDb.settings.get('main')) ?? DEFAULT_SETTINGS;
    await targetDb.settings.put({ ...current, ...patch });
  });
}

/** Modifica una giornata partendo da ciò che è salvato adesso, non da una copia vecchia. */
export async function patchDayEntry(
  date: string,
  patch: Partial<Omit<DayEntry, 'date'>>,
  targetDb: MigraineDatabase = db
): Promise<void> {
  await targetDb.transaction('rw', targetDb.dayEntries, async () => {
    const current = await targetDb.dayEntries.get(date);
    await targetDb.dayEntries.put({
      morningDone: false,
      eveningDone: false,
      ...current,
      ...patch,
      date,
      updatedAt: new Date().toISOString(),
    });
  });
}

export function newId(prefix: string): string {
  return typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/** Avvia una crisi. Con un doppio tocco restituisce quella già aperta, non ne crea due. */
export async function startCrisis(targetDb: MigraineDatabase = db): Promise<string> {
  return targetDb.transaction('rw', targetDb.attacks, async () => {
    const open = (await targetDb.attacks.toArray()).find((a) => !a.end);
    if (open) return open.id;
    const id = newId('crisi');
    await targetDb.attacks.put({ id, start: new Date().toISOString(), intensity: [] });
    return id;
  });
}

/** Un tocco entro 2 minuti dal precedente corregge il valore, non aggiunge una misura. */
export async function recordIntensity(
  attackId: string,
  value: number,
  targetDb: MigraineDatabase = db,
  now: Date = new Date()
): Promise<void> {
  await targetDb.attacks
    .where('id')
    .equals(attackId)
    .modify((a) => {
      const last = a.intensity[a.intensity.length - 1];
      const correcting =
        last && (Boolean(a.end) || now.getTime() - new Date(last.time).getTime() < 2 * 60 * 1000);
      if (correcting) {
        a.intensity = [...a.intensity.slice(0, -1), { ...last, value }];
      } else {
        a.intensity = [...a.intensity, { time: a.end ? a.start : now.toISOString(), value }];
      }
    });
}

/** Un farmaco già usato si archivia: cancellarlo farebbe sparire le assunzioni dai conteggi. */
export async function removeMedication(id: string, targetDb: MigraineDatabase = db): Promise<void> {
  await targetDb.transaction('rw', targetDb.medications, targetDb.intakes, async () => {
    const used = await targetDb.intakes.where('medicationId').equals(id).count();
    if (used > 0) await targetDb.medications.update(id, { archived: true });
    else await targetDb.medications.delete(id);
  });
}

export function tagIdFromLabel(label: string): string {
  const id = label
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return id || newId('voce');
}

export async function createBackupPayload(
  targetDb: MigraineDatabase = db
): Promise<BackupPayload> {
  const [dayEntries, attacks, medications, intakes, settings] = await Promise.all([
    targetDb.dayEntries.toArray(),
    targetDb.attacks.toArray(),
    targetDb.medications.toArray(),
    targetDb.intakes.toArray(),
    targetDb.settings.get('main'),
  ]);
  return {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    app: 'diario-emicrania-pwa',
    data: {
      dayEntries,
      attacks,
      medications,
      intakes,
      settings,
    },
  };
}

function isDateKey(v: unknown): boolean {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
}

function isIsoDate(v: unknown): boolean {
  return typeof v === 'string' && !Number.isNaN(new Date(v).getTime());
}

export function validateBackupPayload(raw: unknown): {
  valid: boolean;
  error?: string;
  payload?: BackupPayload;
} {
  if (!raw || typeof raw !== 'object') {
    return { valid: false, error: 'Il file non contiene un oggetto JSON valido.' };
  }
  const obj = raw as Record<string, unknown>;
  if (obj.app !== 'diario-emicrania-pwa') {
    return { valid: false, error: 'File non riconosciuto come backup di Diario Emicrania.' };
  }
  if (typeof obj.schemaVersion !== 'number' || obj.schemaVersion > BACKUP_SCHEMA_VERSION) {
    return { valid: false, error: 'Versione dello schema non supportata.' };
  }
  const data = obj.data as Record<string, unknown> | undefined;
  if (
    !data ||
    !Array.isArray(data.dayEntries) ||
    !Array.isArray(data.attacks) ||
    !Array.isArray(data.medications) ||
    !Array.isArray(data.intakes)
  ) {
    return { valid: false, error: 'Struttura dei dati incompleta o danneggiata.' };
  }
  for (const d of data.dayEntries) {
    if (!d || typeof d !== 'object' || !isDateKey((d as DayEntry).date)) {
      return { valid: false, error: 'Una voce giornaliera è priva di data valida.' };
    }
  }
  for (const a of data.attacks) {
    if (
      !a ||
      typeof a !== 'object' ||
      typeof (a as Attack).id !== 'string' ||
      !isIsoDate((a as Attack).start) ||
      ((a as Attack).end !== undefined && !isIsoDate((a as Attack).end)) ||
      !Array.isArray((a as Attack).intensity)
    ) {
      return { valid: false, error: 'Una crisi registrata ha campi obbligatori mancanti.' };
    }
  }
  for (const m of data.medications) {
    if (!m || typeof (m as Medication).id !== 'string' || typeof (m as Medication).name !== 'string') {
      return { valid: false, error: 'Un farmaco in elenco ha campi obbligatori mancanti.' };
    }
  }
  for (const i of data.intakes) {
    if (!i || typeof (i as Intake).id !== 'string' || !isIsoDate((i as Intake).time)) {
      return { valid: false, error: "Un'assunzione di farmaco ha campi obbligatori mancanti." };
    }
  }
  return { valid: true, payload: obj as unknown as BackupPayload };
}

function mergeSettings(current: AppSettings, incoming: Partial<AppSettings>): AppSettings {
  const customLists = { ...current.customLists };
  (Object.keys(customLists) as TagListKey[]).forEach((k) => {
    const known = new Set(customLists[k].map((t) => t.id));
    const extra = (incoming.customLists?.[k] ?? []).filter((t) => !known.has(t.id));
    customLists[k] = [...customLists[k], ...extra];
  });
  return {
    ...current,
    doctorQuestions: current.doctorQuestions || incoming.doctorQuestions,
    weatherLocation: current.weatherLocation ?? incoming.weatherLocation,
    customLists,
  };
}

const dropUndefined = <T extends object>(o: T): T =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

/** Tiene i campi compilati in almeno una delle due; se ci sono in entrambe, vale la più recente. */
function mergeDay(mine: DayEntry, incoming: DayEntry): DayEntry {
  const incomingNewer = (incoming.updatedAt ?? '') > (mine.updatedAt ?? '');
  const [older, newer] = incomingNewer ? [mine, incoming] : [incoming, mine];
  return {
    ...older,
    ...dropUndefined(newer),
    morningDone: mine.morningDone || incoming.morningDone,
    eveningDone: mine.eveningDone || incoming.eveningDone,
  };
}

/**
 * «Unisci» non perde nulla di ciò che c'è sul telefono: aggiunge ciò che manca e,
 * per la stessa giornata, combina i campi delle due versioni.
 */
export async function importBackupPayload(
  payload: BackupPayload,
  mode: 'merge' | 'replace',
  targetDb: MigraineDatabase = db
): Promise<void> {
  await targetDb.transaction(
    'rw',
    [targetDb.dayEntries, targetDb.attacks, targetDb.medications, targetDb.intakes, targetDb.settings],
    async () => {
      if (mode === 'replace') {
        await Promise.all([
          targetDb.dayEntries.clear(),
          targetDb.attacks.clear(),
          targetDb.medications.clear(),
          targetDb.intakes.clear(),
        ]);
      }
      if (mode === 'merge') {
        for (const incoming of payload.data.dayEntries) {
          const mine = await targetDb.dayEntries.get(incoming.date);
          await targetDb.dayEntries.put(mine ? mergeDay(mine, incoming) : incoming);
        }
        const addMissing = async <T extends { id: string }>(table: Table<T, string>, rows: T[]) => {
          const have = new Set(await table.toCollection().primaryKeys());
          await table.bulkPut(rows.filter((r) => !have.has(r.id)));
        };
        await addMissing(targetDb.attacks, payload.data.attacks);
        await addMissing(targetDb.medications, payload.data.medications);
        await addMissing(targetDb.intakes, payload.data.intakes);
        if (payload.data.settings) {
          const current = normalizeSettings(await targetDb.settings.get('main'));
          await targetDb.settings.put(mergeSettings(current, payload.data.settings));
        }
        return;
      }
      if (payload.data.dayEntries.length) {
        await targetDb.dayEntries.bulkPut(payload.data.dayEntries);
      }
      if (payload.data.attacks.length) {
        await targetDb.attacks.bulkPut(payload.data.attacks);
      }
      if (payload.data.medications.length) {
        await targetDb.medications.bulkPut(payload.data.medications);
      }
      if (payload.data.intakes.length) {
        await targetDb.intakes.bulkPut(payload.data.intakes);
      }
      if (payload.data.settings) {
        await targetDb.settings.put(normalizeSettings(payload.data.settings));
      }
    }
  );
}

export async function markBackupCompleted(targetDb: MigraineDatabase = db): Promise<void> {
  await updateSettings({ lastBackupAt: new Date().toISOString() }, targetDb);
}

export async function wipeAllData(targetDb: MigraineDatabase = db): Promise<void> {
  await targetDb.transaction(
    'rw',
    [targetDb.dayEntries, targetDb.attacks, targetDb.medications, targetDb.intakes, targetDb.settings],
    async () => {
      await Promise.all([
        targetDb.dayEntries.clear(),
        targetDb.attacks.clear(),
        targetDb.medications.clear(),
        targetDb.intakes.clear(),
        targetDb.settings.clear(),
      ]);
      await targetDb.settings.put(DEFAULT_SETTINGS);
    }
  );
}

export async function exportDaysCsv(targetDb: MigraineDatabase = db): Promise<string> {
  const [days, attacks] = await Promise.all([
    targetDb.dayEntries.orderBy('date').toArray(),
    targetDb.attacks.toArray(),
  ]);
  const esc = (v: unknown) => {
    // Excel italiano: decimali con la virgola, altrimenti 7.5 diventa una data.
    const s =
      v === undefined || v === null
        ? ''
        : typeof v === 'number'
          ? String(v).replace('.', ',')
          : String(v);
    return `"${s.replace(/"/g, '""')}"`;
  };
  const header = [
    'Data',
    'MattinaCompilata',
    'SeraCompilata',
    'OreSonno',
    'QualitaSonno',
    'Stress',
    'Umore',
    'Ansia',
    'Stanchezza',
    'CaffeNumero',
    'AcquaBicchieri',
    'AttivitaMinuti',
    'OreSchermo',
    'AlimentiTag',
    'AmbienteTag',
    'CrisiIniziate',
    'IntensitaMax',
    'Nota',
  ].join(';');

  // Anche i giorni con una crisi ma senza check-in.
  const byDate = new Map<string, DayEntry>(days.map((d) => [d.date, d]));
  for (const a of attacks) {
    const date = toLocalDateKey(a.start);
    if (!byDate.has(date)) byDate.set(date, { date, morningDone: false, eveningDone: false });
  }
  const allDays = [...byDate.values()].sort((x, y) => x.date.localeCompare(y.date));

  const rows = allDays.map((d) => {
    const dayAttacks = attacks.filter((a) => toLocalDateKey(a.start) === d.date);
    const maxInt = dayAttacks.flatMap((a) => a.intensity.map((i) => i.value));
    return [
      d.date,
      d.morningDone ? 'Si' : 'No',
      d.eveningDone ? 'Si' : 'No',
      d.sleep?.hours ?? '',
      d.sleep?.quality ?? '',
      d.stress ?? '',
      d.mood ?? '',
      d.anxiety ?? '',
      d.fatigue ?? '',
      d.caffeine?.count ?? '',
      d.water ?? '',
      d.exercise?.minutes ?? '',
      d.screenHours ?? '',
      (d.foodTags ?? []).join('; '),
      (d.factors ?? []).join('; '),
      dayAttacks.length,
      maxInt.length ? Math.max(...maxInt) : '',
      d.note ?? '',
    ]
      .map(esc)
      .join(';');
  });

  return '\uFEFF' + [header, ...rows].join('\r\n');
}
