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
import { toLocalDateKey } from '../utils/dates';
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
  const { dayEntries, attacks } = generateSyntheticDemoData();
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

export async function saveDayEntry(
  entry: DayEntry,
  targetDb: MigraineDatabase = db
): Promise<void> {
  await targetDb.dayEntries.put({
    ...entry,
    updatedAt: new Date().toISOString(),
  });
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
    if (!d || typeof d !== 'object' || typeof (d as DayEntry).date !== 'string') {
      return { valid: false, error: 'Una voce giornaliera è priva di data valida.' };
    }
  }
  for (const a of data.attacks) {
    if (
      !a ||
      typeof a !== 'object' ||
      typeof (a as Attack).id !== 'string' ||
      typeof (a as Attack).start !== 'string'
    ) {
      return { valid: false, error: 'Una crisi registrata ha campi obbligatori mancanti.' };
    }
  }
  return { valid: true, payload: obj as unknown as BackupPayload };
}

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
  const settings = await getOrCreateSettings(targetDb);
  await targetDb.settings.put({
    ...settings,
    lastBackupAt: new Date().toISOString(),
  });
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
    const s = v === undefined || v === null ? '' : String(v);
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
  ].join(',');

  const rows = days.map((d) => {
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
      .join(',');
  });

  return [header, ...rows].join('\n');
}
