import { useState } from 'react';
import type {
  AppSettings,
  DayEntry,
  EveningSectionId,
  MealEntry,
  MealType,
  TagListKey,
} from '../types/diary';
import { db, patchDayEntry, tagIdFromLabel, updateSettings } from '../db/database';
import { formatDateIt } from '../utils/dates';
import { useDraft } from '../utils/useDraft';
import { FormNotice, NullableScale, TriStateToggle } from './FormControls';

const MEAL_LABELS: Record<MealType, string> = {
  colazione: 'Colazione',
  pranzo: 'Pranzo',
  cena: 'Cena',
  spuntini: 'Spuntini',
};

const MEAL_ORDER: MealType[] = ['colazione', 'pranzo', 'cena', 'spuntini'];

const SECTION_LABELS: Record<EveningSectionId, string> = {
  mente: 'Mente (stress, umore, ansia, stanchezza)',
  pasti: 'Pasti e orari',
  alimenti: 'Alimenti (tag) e alcol',
  bevande: 'Bevande (caffè e acqua)',
  abitudini: 'Abitudini (sport, schermo, fumo)',
  ambiente: 'Ambiente',
  salute: 'Salute e prevenzione',
  ciclo: 'Ciclo mestruale',
};

/** Solo i campi di questo modulo: sonno e meteo della stessa giornata non vengono toccati. */
function eveningFields(e: DayEntry): Partial<Omit<DayEntry, 'date'>> {
  return {
    stress: e.stress,
    mood: e.mood,
    anxiety: e.anxiety,
    fatigue: e.fatigue,
    emotions: e.emotions,
    stressfulEvent: e.stressfulEvent,
    meals: e.meals,
    foodTags: e.foodTags,
    alcohol: e.alcohol,
    caffeine: e.caffeine,
    water: e.water,
    exercise: e.exercise,
    screenHours: e.screenHours,
    smoking: e.smoking,
    factors: e.factors,
    health: e.health,
    cycle: e.cycle,
    note: e.note,
  };
}

export function EveningCheckIn({
  date,
  initialEntry,
  yesterdayEntry,
  settings,
  targetDb = db,
  onDone,
}: {
  date: string;
  initialEntry?: DayEntry;
  yesterdayEntry?: DayEntry;
  settings: AppSettings;
  targetDb?: typeof db;
  onDone: () => void;
}) {
  const {
    value: entry,
    setValue: setEntry,
    restored,
    clearDraft,
  } = useDraft<DayEntry>(
    `sera:${targetDb.name}:${date}`,
    initialEntry ?? {
      date,
      morningDone: false,
      eveningDone: false,
    }
  );
  const [saveError, setSaveError] = useState(false);
  const [openSection, setOpenSection] = useState<EveningSectionId | null>('mente');
  const [customizingSections, setCustomizingSections] = useState(false);
  const [quickAddTarget, setQuickAddTarget] = useState<TagListKey | null>(null);
  const [quickAddLabel, setQuickAddLabel] = useState('');

  const applyYesterdayHabits = () => {
    if (!yesterdayEntry) return;
    setEntry((prev) => ({
      ...prev,
      meals: yesterdayEntry.meals ? yesterdayEntry.meals.map((m) => ({ ...m })) : prev.meals,
      caffeine: yesterdayEntry.caffeine ? { ...yesterdayEntry.caffeine } : prev.caffeine,
      water: yesterdayEntry.water ?? prev.water,
      exercise: yesterdayEntry.exercise ? { ...yesterdayEntry.exercise } : prev.exercise,
      screenHours: yesterdayEntry.screenHours ?? prev.screenHours,
      smoking: yesterdayEntry.smoking ?? prev.smoking,
    }));
  };

  const toggleTag = (field: 'emotions' | 'foodTags' | 'factors', id: string) => {
    const current = entry[field] ?? [];
    const next = current.includes(id) ? current.filter((x) => x !== id) : [...current, id];
    setEntry((prev) => ({ ...prev, [field]: next }));
  };

  const getMeal = (type: MealType): MealEntry =>
    (entry.meals ?? []).find((m) => m.type === type) ?? { type };

  const updateMeal = (type: MealType, patch: Partial<MealEntry>) => {
    const existing = entry.meals ?? [];
    const found = existing.some((m) => m.type === type);
    const next = found
      ? existing.map((m) => (m.type === type ? { ...m, ...patch } : m))
      : [...existing, { type, ...patch }];
    setEntry((prev) => ({ ...prev, meals: next }));
  };

  const handleAddQuickTag = async (listKey: TagListKey) => {
    const label = quickAddLabel.trim();
    if (!label) return;
    const id = tagIdFromLabel(label);
    const currentList = settings.customLists[listKey];
    if (!currentList.some((x) => x.id === id)) {
      await updateSettings(
        {
          customLists: {
            ...settings.customLists,
            [listKey]: [...currentList, { id, label, hidden: false }],
          },
        },
        targetDb
      );
    }
    setQuickAddLabel('');
    setQuickAddTarget(null);
  };

  const moveSection = async (idx: number, dir: -1 | 1) => {
    const order = [...settings.eveningSectionOrder];
    const target = idx + dir;
    if (target < 0 || target >= order.length) return;
    [order[idx], order[target]] = [order[target], order[idx]];
    await updateSettings({ eveningSectionOrder: order }, targetDb);
  };

  const toggleHideSection = async (sec: EveningSectionId) => {
    const hidden = settings.hiddenEveningSections.includes(sec)
      ? settings.hiddenEveningSections.filter((s) => s !== sec)
      : [...settings.hiddenEveningSections, sec];
    await updateSettings({ hiddenEveningSections: hidden }, targetDb);
  };

  const handleSave = async () => {
    try {
      await patchDayEntry(date, { ...eveningFields(entry), eveningDone: true }, targetDb);
    } catch {
      setSaveError(true);
      return;
    }
    clearDraft();
    onDone();
  };

  const handleCancel = () => {
    clearDraft();
    onDone();
  };

  const renderTagBlock = (
    title: string,
    field: 'emotions' | 'foodTags' | 'factors',
    listKey: TagListKey
  ) => {
    const visible = settings.customLists[listKey].filter((i) => !i.hidden);
    const selected = entry[field] ?? [];
    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium text-zinc-200">{title}</span>
          <button
            type="button"
            onClick={() => setQuickAddTarget(quickAddTarget === listKey ? null : listKey)}
            className="min-h-[48px] px-3 text-xs text-zinc-300 underline"
          >
            + Aggiungi voce
          </button>
        </div>

        {quickAddTarget === listKey && (
          <div className="flex gap-2">
            <input
              type="text"
              value={quickAddLabel}
              onChange={(e) => setQuickAddLabel(e.target.value)}
              placeholder="Nuova voce..."
              className="min-h-[48px] flex-1 rounded-lg border border-zinc-700 bg-[#0b0d10] px-3 text-sm text-zinc-100"
            />
            <button
              type="button"
              onClick={() => handleAddQuickTag(listKey)}
              className="min-h-[48px] rounded-lg bg-slate-700 px-4 text-sm text-zinc-100"
            >
              Salva
            </button>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          {visible.map((item) => {
            const active = selected.includes(item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => toggleTag(field, item.id)}
                className={`min-h-[48px] rounded-lg border px-3 text-sm ${
                  active
                    ? 'border-slate-400 bg-slate-700 text-zinc-100'
                    : 'border-zinc-800 bg-[#13171d] text-zinc-300'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  const sectionSummary = (sec: EveningSectionId): string => {
    switch (sec) {
      case 'mente':
        return entry.stress !== undefined ? `Stress ${entry.stress}/10` : 'Da compilare';
      case 'pasti':
        return (entry.meals ?? []).length > 0 ? `${entry.meals?.length} pasti` : 'Facoltativo';
      case 'alimenti':
        return (entry.foodTags ?? []).length > 0
          ? `${entry.foodTags?.length} selezionati`
          : 'Nessun tag';
      case 'bevande':
        return entry.caffeine?.count !== undefined
          ? `${entry.caffeine.count} caffè · ${entry.water ?? '—'} acqua`
          : 'Caffè e acqua';
      case 'abitudini':
        return entry.exercise?.minutes ? `${entry.exercise.minutes} min sport` : 'Sport, schermi';
      case 'ambiente':
        return (entry.factors ?? []).length > 0 ? `${entry.factors?.length} fattori` : 'Luce, rumore';
      case 'salute':
        return entry.health?.neckPain ? 'Dolore collo' : 'Salute';
      case 'ciclo':
        return entry.cycle?.flow ? 'Flusso attivo' : 'Ciclo';
    }
  };

  const visibleSections = settings.eveningSectionOrder.filter((sec) => {
    if (sec === 'ciclo' && !settings.cycleEnabled) return false;
    return !settings.hiddenEveningSections.includes(sec);
  });

  return (
    <div className="space-y-4 pb-6">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-xs text-zinc-400">{formatDateIt(date)}</p>
          <h2 className="text-lg font-semibold text-zinc-100">Com&apos;è andata la giornata</h2>
        </div>
        <div className="flex gap-2">
          {yesterdayEntry && (
            <button
              type="button"
              onClick={applyYesterdayHabits}
              className="min-h-[48px] rounded-xl border border-zinc-700 bg-[#13171d] px-3 text-xs font-medium text-zinc-200"
            >
              Come ieri
            </button>
          )}
          <button
            type="button"
            onClick={() => setCustomizingSections((v) => !v)}
            className="min-h-[48px] rounded-xl border border-zinc-800 bg-[#13171d] px-3 text-xs text-zinc-300"
          >
            {customizingSections ? 'Fine' : 'Ordina'}
          </button>
        </div>
      </div>

      {customizingSections && (
        <div className="rounded-xl border border-slate-700 bg-[#11151b] p-4 space-y-2">
          <p className="text-xs text-zinc-300">
            Riordina o nascondi le aree del check-in serale per compilare in meno di 60 secondi:
          </p>
          {settings.eveningSectionOrder.map((sec, idx) => {
            if (sec === 'ciclo' && !settings.cycleEnabled) return null;
            const hidden = settings.hiddenEveningSections.includes(sec);
            return (
              <div
                key={sec}
                className="flex items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-[#0b0d10] px-3 py-2"
              >
                <span className={`text-xs ${hidden ? 'line-through text-zinc-500' : 'text-zinc-200'}`}>
                  {SECTION_LABELS[sec]}
                </span>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => moveSection(idx, -1)}
                    className="min-h-[48px] min-w-[48px] rounded border border-zinc-800 text-xs text-zinc-200"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    onClick={() => moveSection(idx, 1)}
                    className="min-h-[48px] min-w-[48px] rounded border border-zinc-800 text-xs text-zinc-200"
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleHideSection(sec)}
                    className="min-h-[48px] rounded border border-zinc-800 px-3 text-xs text-zinc-200"
                  >
                    {hidden ? 'Mostra' : 'Nascondi'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {visibleSections.map((sec) => {
        const isOpen = openSection === sec;
        return (
          <section key={sec} className="rounded-xl border border-zinc-800 bg-[#11151b]">
            <button
              type="button"
              onClick={() => setOpenSection(isOpen ? null : sec)}
              className="w-full min-h-[56px] px-4 flex items-center justify-between text-left"
            >
              <span className="text-sm font-semibold text-zinc-100">{SECTION_LABELS[sec]}</span>
              <span className="text-xs text-zinc-400">
                {sectionSummary(sec)} {isOpen ? '▲' : '▼'}
              </span>
            </button>

            {isOpen && (
              <div className="px-4 pb-4 pt-2 border-t border-zinc-800/80 space-y-4">
                {sec === 'mente' && (
                  <>
                    <NullableScale
                      label="Stress percepito"
                      min={0}
                      max={10}
                      value={entry.stress}
                      onChange={(v) => setEntry((p) => ({ ...p, stress: v }))}
                    />
                    <NullableScale
                      label="Umore"
                      min={1}
                      max={5}
                      value={entry.mood}
                      onChange={(v) => setEntry((p) => ({ ...p, mood: v }))}
                    />
                    <NullableScale
                      label="Ansia"
                      min={0}
                      max={10}
                      value={entry.anxiety}
                      onChange={(v) => setEntry((p) => ({ ...p, anxiety: v }))}
                    />
                    <NullableScale
                      label="Stanchezza"
                      min={0}
                      max={10}
                      value={entry.fatigue}
                      onChange={(v) => setEntry((p) => ({ ...p, fatigue: v }))}
                    />
                    {renderTagBlock('Emozioni', 'emotions', 'emotions')}
                    <TriStateToggle
                      label="Evento stressante oggi"
                      value={entry.stressfulEvent?.occurred}
                      onChange={(v) =>
                        setEntry((p) => ({
                          ...p,
                          stressfulEvent: { ...p.stressfulEvent, occurred: v },
                        }))
                      }
                    />
                    {entry.stressfulEvent?.occurred && (
                      <input
                        type="text"
                        value={entry.stressfulEvent?.note ?? ''}
                        onChange={(e) =>
                          setEntry((p) => ({
                            ...p,
                            stressfulEvent: {
                              ...p.stressfulEvent,
                              note: e.target.value || undefined,
                            },
                          }))
                        }
                        placeholder="Nota breve (facoltativa)..."
                        className="min-h-[48px] w-full rounded-lg border border-zinc-800 bg-[#0b0d10] px-3 text-sm text-zinc-100"
                      />
                    )}
                  </>
                )}

                {sec === 'pasti' &&
                  MEAL_ORDER.map((type) => {
                    const meal = getMeal(type);
                    return (
                      <div
                        key={type}
                        className="rounded-lg border border-zinc-800/80 bg-[#0d1015] p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-medium text-zinc-200">
                            {MEAL_LABELS[type]}
                          </span>
                          <div className="flex items-center gap-2">
                            <input
                              type="time"
                              disabled={Boolean(meal.skipped)}
                              value={meal.time ?? ''}
                              onChange={(e) =>
                                updateMeal(type, {
                                  time: e.target.value || undefined,
                                  skipped: false,
                                })
                              }
                              className="min-h-[48px] rounded-lg border border-zinc-800 bg-[#13171d] px-2 text-sm text-zinc-100 disabled:opacity-40"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                updateMeal(type, { skipped: !meal.skipped, time: undefined })
                              }
                              className={`min-h-[48px] rounded-lg border px-3 text-xs font-medium ${
                                meal.skipped
                                  ? 'border-slate-400 bg-slate-700 text-zinc-100'
                                  : 'border-zinc-800 bg-[#13171d] text-zinc-300'
                              }`}
                            >
                              Saltato
                            </button>
                          </div>
                        </div>
                        {!meal.skipped && (
                          <input
                            type="text"
                            value={meal.text ?? ''}
                            onChange={(e) =>
                              updateMeal(type, { text: e.target.value || undefined })
                            }
                            placeholder="Cosa hai mangiato (facoltativo)"
                            className="min-h-[48px] w-full rounded-lg border border-zinc-800 bg-[#13171d] px-3 text-sm text-zinc-200"
                          />
                        )}
                      </div>
                    );
                  })}

                {sec === 'alimenti' && (
                  <>
                    {renderTagBlock('Alimenti potenzialmente rilevanti', 'foodTags', 'foodTags')}
                    <TriStateToggle
                      label="Alcol oggi"
                      value={entry.alcohol?.consumed}
                      onChange={(v) =>
                        setEntry((p) => ({ ...p, alcohol: { ...p.alcohol, consumed: v } }))
                      }
                    />
                    {entry.alcohol?.consumed && (
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={entry.alcohol?.kind ?? ''}
                          onChange={(e) =>
                            setEntry((p) => ({
                              ...p,
                              alcohol: { ...p.alcohol, kind: e.target.value || undefined },
                            }))
                          }
                          placeholder="Tipo (es. vino)"
                          className="min-h-[48px] rounded-lg border border-zinc-800 bg-[#0b0d10] px-3 text-sm text-zinc-100"
                        />
                        <input
                          type="text"
                          value={entry.alcohol?.amount ?? ''}
                          onChange={(e) =>
                            setEntry((p) => ({
                              ...p,
                              alcohol: { ...p.alcohol, amount: e.target.value || undefined },
                            }))
                          }
                          placeholder="Quantità"
                          className="min-h-[48px] rounded-lg border border-zinc-800 bg-[#0b0d10] px-3 text-sm text-zinc-100"
                        />
                      </div>
                    )}
                  </>
                )}

                {sec === 'bevande' && (
                  <>
                    <div className="grid grid-cols-2 gap-3">
                      <label className="space-y-1">
                        <span className="text-xs text-zinc-400 block">
                          Caffè / tè / energy (n°)
                        </span>
                        <input
                          type="number"
                          min="0"
                          inputMode="numeric"
                          value={entry.caffeine?.count ?? ''}
                          onChange={(e) =>
                            setEntry((p) => ({
                              ...p,
                              caffeine: {
                                ...p.caffeine,
                                count: e.target.value === '' ? undefined : Number(e.target.value),
                              },
                            }))
                          }
                          placeholder="Non registrato"
                          className="min-h-[48px] w-full rounded-lg border border-zinc-800 bg-[#0b0d10] px-3 text-sm text-zinc-100"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-xs text-zinc-400 block">Ora dell&apos;ultimo</span>
                        <input
                          type="time"
                          value={entry.caffeine?.lastTime ?? ''}
                          onChange={(e) =>
                            setEntry((p) => ({
                              ...p,
                              caffeine: { ...p.caffeine, lastTime: e.target.value || undefined },
                            }))
                          }
                          className="min-h-[48px] w-full rounded-lg border border-zinc-800 bg-[#0b0d10] px-3 text-sm text-zinc-100"
                        />
                      </label>
                    </div>
                    <label className="block space-y-1">
                      <span className="text-xs text-zinc-400 block">Bicchieri d&apos;acqua</span>
                      <input
                        type="number"
                        min="0"
                        inputMode="numeric"
                        value={entry.water ?? ''}
                        onChange={(e) =>
                          setEntry((p) => ({
                            ...p,
                            water: e.target.value === '' ? undefined : Number(e.target.value),
                          }))
                        }
                        placeholder="Non registrato"
                        className="min-h-[48px] w-full rounded-lg border border-zinc-800 bg-[#0b0d10] px-3 text-sm text-zinc-100"
                      />
                    </label>
                  </>
                )}

                {sec === 'abitudini' && (
                  <>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={entry.exercise?.kind ?? ''}
                        onChange={(e) =>
                          setEntry((p) => ({
                            ...p,
                            exercise: { ...p.exercise, kind: e.target.value || undefined },
                          }))
                        }
                        placeholder="Attività (tipo)"
                        className="min-h-[48px] rounded-lg border border-zinc-800 bg-[#0b0d10] px-3 text-sm text-zinc-100"
                      />
                      <input
                        type="number"
                        min="0"
                        inputMode="numeric"
                        value={entry.exercise?.minutes ?? ''}
                        onChange={(e) =>
                          setEntry((p) => ({
                            ...p,
                            exercise: {
                              ...p.exercise,
                              minutes: e.target.value === '' ? undefined : Number(e.target.value),
                            },
                          }))
                        }
                        placeholder="Minuti"
                        className="min-h-[48px] rounded-lg border border-zinc-800 bg-[#0b0d10] px-3 text-sm text-zinc-100"
                      />
                    </div>
                    <NullableScale
                      label="Intensità attività fisica"
                      min={1}
                      max={5}
                      value={entry.exercise?.intensity}
                      onChange={(v) =>
                        setEntry((p) => ({ ...p, exercise: { ...p.exercise, intensity: v } }))
                      }
                    />
                    <label className="block space-y-1">
                      <span className="text-xs text-zinc-400 block">Ore di schermo oggi</span>
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        max="24"
                        inputMode="decimal"
                        value={entry.screenHours ?? ''}
                        onChange={(e) =>
                          setEntry((p) => ({
                            ...p,
                            screenHours:
                              e.target.value === '' ? undefined : Number(e.target.value),
                          }))
                        }
                        placeholder="Non registrato"
                        className="min-h-[48px] w-full rounded-lg border border-zinc-800 bg-[#0b0d10] px-3 text-sm text-zinc-100"
                      />
                    </label>
                    <TriStateToggle
                      label="Fumo oggi"
                      value={entry.smoking}
                      onChange={(v) => setEntry((p) => ({ ...p, smoking: v }))}
                    />
                  </>
                )}

                {sec === 'ambiente' &&
                  renderTagBlock('Fattori ambientali', 'factors', 'environment')}

                {sec === 'salute' && (
                  <>
                    <TriStateToggle
                      label="Altri malanni oggi"
                      value={entry.health?.otherIllness}
                      onChange={(v) =>
                        setEntry((p) => ({ ...p, health: { ...p.health, otherIllness: v } }))
                      }
                    />
                    <TriStateToggle
                      label="Dolore al collo"
                      value={entry.health?.neckPain}
                      onChange={(v) =>
                        setEntry((p) => ({ ...p, health: { ...p.health, neckPain: v } }))
                      }
                    />
                    <TriStateToggle
                      label="Farmaco di prevenzione preso"
                      value={entry.health?.preventiveTaken}
                      onChange={(v) =>
                        setEntry((p) => ({ ...p, health: { ...p.health, preventiveTaken: v } }))
                      }
                    />
                  </>
                )}

                {sec === 'ciclo' && (
                  <>
                    <TriStateToggle
                      label="Flusso oggi"
                      value={entry.cycle?.flow}
                      onChange={(v) =>
                        setEntry((p) => ({ ...p, cycle: { ...p.cycle, flow: v } }))
                      }
                    />
                    <label className="block space-y-1">
                      <span className="text-xs text-zinc-400 block">Giorno del ciclo</span>
                      <input
                        type="number"
                        min="1"
                        inputMode="numeric"
                        value={entry.cycle?.day ?? ''}
                        onChange={(e) =>
                          setEntry((p) => ({
                            ...p,
                            cycle: {
                              ...p.cycle,
                              day: e.target.value === '' ? undefined : Number(e.target.value),
                            },
                          }))
                        }
                        className="min-h-[48px] w-full rounded-lg border border-zinc-800 bg-[#0b0d10] px-3 text-sm text-zinc-100"
                      />
                    </label>
                    <TriStateToggle
                      label="Contraccezione ormonale in uso"
                      value={entry.cycle?.hormonalContraception}
                      onChange={(v) =>
                        setEntry((p) => ({
                          ...p,
                          cycle: { ...p.cycle, hormonalContraception: v },
                        }))
                      }
                    />
                    <TriStateToggle
                      label="Giorno di pausa contraccettiva"
                      value={entry.cycle?.hormonalPause}
                      onChange={(v) =>
                        setEntry((p) => ({ ...p, cycle: { ...p.cycle, hormonalPause: v } }))
                      }
                    />
                  </>
                )}
              </div>
            )}
          </section>
        );
      })}

      <label className="block space-y-1">
        <span className="text-sm font-medium text-zinc-200 block">Nota libera della giornata</span>
        <textarea
          rows={2}
          value={entry.note ?? ''}
          onChange={(e) => setEntry((p) => ({ ...p, note: e.target.value || undefined }))}
          className="w-full rounded-lg border border-zinc-800 bg-[#11151b] p-3 text-sm text-zinc-100"
          placeholder="Qualsiasi dettaglio utile..."
        />
      </label>

      <FormNotice restored={restored} saveError={saveError} />

      <div className="flex gap-3">
        <button
          type="button"
          onClick={handleCancel}
          className="min-h-[52px] flex-1 rounded-xl border border-zinc-800 bg-[#13171d] text-sm text-zinc-300"
        >
          Annulla
        </button>
        <button
          type="button"
          onClick={handleSave}
          className="min-h-[52px] flex-1 rounded-xl bg-slate-700 text-sm font-semibold text-zinc-100"
        >
          Salva giornata
        </button>
      </div>
    </div>
  );
}
