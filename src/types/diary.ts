export type MealType = 'colazione' | 'pranzo' | 'cena' | 'spuntini';

export type MealEntry = {
  type: MealType;
  time?: string;
  skipped?: boolean;
  text?: string;
};

export type EveningSectionId =
  | 'mente'
  | 'pasti'
  | 'alimenti'
  | 'bevande'
  | 'abitudini'
  | 'ambiente'
  | 'salute'
  | 'ciclo';

export type DayEntry = {
  date: string;
  sleep?: {
    bed?: string;
    wake?: string;
    hours?: number;
    quality?: number;
    awakenings?: number;
    napsTaken?: boolean;
    napMinutes?: number;
  };
  stress?: number;
  mood?: number;
  anxiety?: number;
  fatigue?: number;
  emotions?: string[];
  stressfulEvent?: { occurred?: boolean; note?: string };
  meals?: MealEntry[];
  foodTags?: string[];
  alcohol?: { consumed?: boolean; kind?: string; amount?: string };
  caffeine?: { count?: number; lastTime?: string };
  water?: number;
  exercise?: { kind?: string; minutes?: number; intensity?: number };
  screenHours?: number;
  smoking?: boolean;
  factors?: string[];
  health?: {
    otherIllness?: boolean;
    neckPain?: boolean;
    preventiveTaken?: boolean;
  };
  cycle?: {
    flow?: boolean;
    day?: number;
    hormonalContraception?: boolean;
    hormonalPause?: boolean;
  };
  weather?: {
    temp: number;
    humidity: number;
    pressure: number;
    delta24h: number;
  };
  morningDone: boolean;
  eveningDone: boolean;
  note?: string;
  updatedAt?: string;
};

export type Attack = {
  id: string;
  start: string;
  end?: string;
  intensity: { time: string; value: number }[];
  location?: string[];
  quality?: string[];
  worsensWithMovement?: boolean;
  symptoms?: string[];
  prodrome?: string[];
  aura?: { kinds: string[]; minutes?: number };
  impact?: 'none' | 'reduced' | 'bed';
  missedWorkOrStudy?: boolean;
  suspectedCause?: string;
};

export type Medication = {
  id: string;
  name: string;
  class:
    | 'paracetamolo'
    | 'FANS/aspirina'
    | 'triptano'
    | 'combinazione'
    | 'oppioide'
    | 'ergotaminico'
    | 'gepante'
    | 'ditano'
    | 'altro';
  dose?: string;
  preventive: boolean;
  /** Tolto dall'elenco ma conservato: le assunzioni passate restano nei conteggi. */
  archived?: boolean;
};

export type Intake = {
  id: string;
  medicationId: string;
  attackId?: string;
  time: string;
  dose?: string;
  relief2h?: 'none' | 'partial' | 'full';
  sideEffects?: string;
};

export type TagListKey =
  | 'emotions'
  | 'foodTags'
  | 'environment'
  | 'symptoms'
  | 'prodrome'
  | 'auraKinds';

export type CustomTagItem = {
  id: string;
  label: string;
  hidden: boolean;
  builtin?: boolean;
};

export type AppSettings = {
  id: 'main';
  onboardingDone: boolean;
  cycleEnabled: boolean;
  weatherEnabled: boolean;
  weatherLocation?: { lat: number; lon: number };
  doctorQuestions?: string;
  lastBackupAt?: string;
  eveningSectionOrder: EveningSectionId[];
  hiddenEveningSections: EveningSectionId[];
  customLists: Record<TagListKey, CustomTagItem[]>;
};

export type BackupPayload = {
  schemaVersion: number;
  exportedAt: string;
  app: 'diario-emicrania-pwa';
  data: {
    dayEntries: DayEntry[];
    attacks: Attack[];
    medications: Medication[];
    intakes: Intake[];
    settings?: Partial<AppSettings>;
  };
};

export type CorrelationStrength =
  | 'nessun indizio'
  | 'indizio debole'
  | 'indizio moderato'
  | 'indizio più solido';

export type CorrelationResult = {
  factorId: string;
  label: string;
  category: string;
  lagDays: 0 | 1 | 2;
  withFactorAttacks: number;
  withFactorTotal: number;
  withFactorPct: number;
  withoutFactorAttacks: number;
  withoutFactorTotal: number;
  withoutFactorPct: number;
  contingencyCounts: { a: number; b: number; c: number; d: number };
  pValue: number;
  fdrAdjustedP: number;
  strength: CorrelationStrength;
  possiblePremonitory: boolean;
  summaryText: string;
};

export type SecondaryIntensityResult = {
  factorId: string;
  label: string;
  category: string;
  lagDays: 0 | 1 | 2;
  withMeanIntensity: number;
  withCount: number;
  withoutMeanIntensity: number;
  withoutCount: number;
  diffMean: number;
  pValue: number;
  summaryText: string;
};

export type CorrelationSummary = {
  ready: boolean;
  compiledDays: number;
  attackStartDays: number;
  requiredDays: number;
  requiredAttacks: number;
  results: CorrelationResult[];
  intensityResults: SecondaryIntensityResult[];
  unlinkedFactorsCount: number;
};
