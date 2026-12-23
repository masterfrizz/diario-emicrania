import { useMemo, useState } from 'react';
import type {
  AppSettings,
  Attack,
  DayEntry,
  Intake,
  Medication,
} from '../types/diary';
import { db, newId } from '../db/database';
import {
  addDays,
  combineDateAndHHMM,
  formatDateIt,
  formatTimeIt,
  getAttackCoveredDays,
  toLocalDateKey,
} from '../utils/dates';
import { MorningCheckIn } from './MorningCheckIn';
import { EveningCheckIn } from './EveningCheckIn';
import { NullableScale } from './FormControls';
import { DayIntakes } from './DayIntakes';

const WEEKDAYS = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];

export function CalendarView({
  dayEntries,
  attacks,
  medications,
  intakes,
  settings,
  targetDb = db,
  onOpenCrisis,
}: {
  dayEntries: DayEntry[];
  attacks: Attack[];
  medications: Medication[];
  intakes: Intake[];
  settings: AppSettings;
  targetDb?: typeof db;
  onOpenCrisis: (attack: Attack) => void;
}) {
  const now = new Date();
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth());
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [editingPart, setEditingPart] = useState<'none' | 'morning' | 'evening'>('none');

  const [addingAttack, setAddingAttack] = useState(false);
  const [retroStart, setRetroStart] = useState('10:00');
  const [retroEnd, setRetroEnd] = useState('15:00');
  const [retroIntensity, setRetroIntensity] = useState<number | undefined>(undefined);
  const [retroError, setRetroError] = useState<string | null>(null);
  const [confirmDeleteAttackId, setConfirmDeleteAttackId] = useState<string | null>(null);

  const entryMap = useMemo(() => new Map(dayEntries.map((d) => [d.date, d])), [dayEntries]);
  const medMap = useMemo(() => new Map(medications.map((m) => [m.id, m])), [medications]);

  const { maxIntensityMap, attacksByDayMap, medDaysSet } = useMemo(() => {
    const intMap = new Map<string, number>();
    const byDay = new Map<string, Attack[]>();
    for (const a of attacks) {
      const val = a.intensity.length ? Math.max(...a.intensity.map((i) => i.value)) : -1;
      for (const d of getAttackCoveredDays(a)) {
        intMap.set(d, Math.max(intMap.get(d) ?? -1, val));
        const list = byDay.get(d) ?? [];
        list.push(a);
        byDay.set(d, list);
      }
    }
    const mSet = new Set<string>();
    for (const i of intakes) {
      const m = medMap.get(i.medicationId);
      if (m && !m.preventive) mSet.add(toLocalDateKey(i.time));
    }
    return { maxIntensityMap: intMap, attacksByDayMap: byDay, medDaysSet: mSet };
  }, [attacks, intakes, medMap]);

  const monthLabel = new Date(viewYear, viewMonth, 1).toLocaleDateString('it-IT', {
    month: 'long',
    year: 'numeric',
  });

  const shiftMonth = (delta: number) => {
    const d = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
    setSelectedDay(null);
    setEditingPart('none');
  };

  const firstDayOfMonth = new Date(viewYear, viewMonth, 1);
  const startOffset = (firstDayOfMonth.getDay() + 6) % 7;
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}`;

  if (selectedDay && editingPart === 'morning') {
    return (
      <MorningCheckIn
        date={selectedDay}
        initialEntry={entryMap.get(selectedDay)}
        yesterdayEntry={entryMap.get(addDays(selectedDay, -1))}
        targetDb={targetDb}
        onDone={() => setEditingPart('none')}
      />
    );
  }

  if (selectedDay && editingPart === 'evening') {
    return (
      <EveningCheckIn
        date={selectedDay}
        initialEntry={entryMap.get(selectedDay)}
        yesterdayEntry={entryMap.get(addDays(selectedDay, -1))}
        settings={settings}
        targetDb={targetDb}
        onDone={() => setEditingPart('none')}
      />
    );
  }

  if (selectedDay) {
    const entry = entryMap.get(selectedDay);
    const dayAttacks = attacksByDayMap.get(selectedDay) ?? [];
    const dayIntakes = intakes.filter((i) => toLocalDateKey(i.time) === selectedDay);

    const handleSaveRetroAttack = async () => {
      if (!retroStart || !retroEnd) {
        setRetroError('Servono ora di inizio e di fine.');
        return;
      }
      const startDt = combineDateAndHHMM(selectedDay, retroStart);
      let endDt = combineDateAndHHMM(selectedDay, retroEnd);
      if (endDt.getTime() <= startDt.getTime()) {
        endDt = combineDateAndHHMM(addDays(selectedDay, 1), retroEnd);
      }
      if (endDt.getTime() > Date.now()) {
        setRetroError('La fine è nel futuro. Se la crisi è in corso, avviala dalla schermata Oggi.');
        return;
      }
      setRetroError(null);
      await targetDb.attacks.put({
        id: newId('crisi'),
        start: startDt.toISOString(),
        end: endDt.toISOString(),
        intensity:
          retroIntensity !== undefined
            ? [{ time: startDt.toISOString(), value: retroIntensity }]
            : [],
      });
      setRetroIntensity(undefined);
      setAddingAttack(false);
    };

    return (
      <div className="space-y-5 pb-6">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-xs text-zinc-400">Modifica giorno</p>
            <h2 className="text-xl font-semibold text-zinc-100">
              {formatDateIt(selectedDay)}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setSelectedDay(null)}
            className="min-h-[48px] rounded-xl border border-zinc-700 bg-[#13171d] px-4 text-sm text-zinc-200"
          >
            Torna al mese
          </button>
        </div>

        <div className="space-y-3">
          <button
            type="button"
            onClick={() => setEditingPart('morning')}
            className="w-full min-h-[60px] rounded-xl border border-zinc-800 bg-[#13171d] p-4 flex items-center justify-between text-left"
          >
            <div>
              <div className="text-sm font-medium text-zinc-100">Notte (sonno)</div>
              <div className="text-xs text-zinc-400">
                {entry?.sleep?.hours !== undefined
                  ? `${entry.sleep.hours} ore · qualità ${entry.sleep.quality ?? '—'}/5`
                  : 'Non registrato'}
              </div>
            </div>
            <span className="text-xs text-zinc-300 underline">Modifica</span>
          </button>

          <button
            type="button"
            onClick={() => setEditingPart('evening')}
            className="w-full min-h-[60px] rounded-xl border border-zinc-800 bg-[#13171d] p-4 flex items-center justify-between text-left"
          >
            <div>
              <div className="text-sm font-medium text-zinc-100">
                Giornata (dieta, stress, attività)
              </div>
              <div className="text-xs text-zinc-400">
                {entry?.eveningDone
                  ? `Stress ${entry.stress ?? '—'}/10 · ${(entry.foodTags ?? []).length} tag alimenti`
                  : 'Non registrato'}
              </div>
            </div>
            <span className="text-xs text-zinc-300 underline">Modifica</span>
          </button>
        </div>

        <section className="rounded-xl border border-zinc-800 bg-[#11151b] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-zinc-200">Crisi in questo giorno</h3>
            <button
              type="button"
              onClick={() => setAddingAttack((v) => !v)}
              className="min-h-[48px] px-3 text-xs text-zinc-300 underline"
            >
              {addingAttack ? 'Chiudi' : '+ Aggiungi crisi'}
            </button>
          </div>

          {addingAttack && (
            <div className="rounded-lg border border-zinc-700 bg-[#0b0d10] p-3 space-y-4">
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-xs text-zinc-400 block">Ora inizio</span>
                  <input
                    type="time"
                    value={retroStart}
                    onChange={(e) => setRetroStart(e.target.value)}
                    className="min-h-[48px] w-full rounded border border-zinc-800 bg-[#13171d] px-2 text-sm text-zinc-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs text-zinc-400 block">Ora fine</span>
                  <input
                    type="time"
                    value={retroEnd}
                    onChange={(e) => setRetroEnd(e.target.value)}
                    className="min-h-[48px] w-full rounded border border-zinc-800 bg-[#13171d] px-2 text-sm text-zinc-100"
                  />
                </label>
              </div>
              <NullableScale
                label="Intensità (facoltativa)"
                min={0}
                max={10}
                value={retroIntensity}
                onChange={setRetroIntensity}
              />
              <p className="text-xs text-zinc-400">
                Se la fine è prima dell&apos;inizio, vale per il giorno dopo.
              </p>
              {retroError && (
                <p role="alert" className="text-sm text-amber-200">
                  {retroError}
                </p>
              )}
              <button
                type="button"
                onClick={handleSaveRetroAttack}
                className="min-h-[48px] w-full rounded-lg bg-slate-700 text-sm font-semibold text-zinc-100"
              >
                Salva crisi retroattiva
              </button>
            </div>
          )}

          {dayAttacks.length === 0 ? (
            <p className="text-xs text-zinc-400">Nessuna crisi registrata in questa data.</p>
          ) : (
            <div className="space-y-2">
              {dayAttacks.map((a) => {
                const maxVal = a.intensity.length
                  ? Math.max(...a.intensity.map((i) => i.value))
                  : '—';
                return (
                  <div
                    key={a.id}
                    className="rounded-lg border border-zinc-800 bg-[#0d1015] p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm text-zinc-200">
                        {formatTimeIt(a.start)} → {a.end ? formatTimeIt(a.end) : 'aperta'} · max{' '}
                        {maxVal}/10
                      </span>
                      <button
                        type="button"
                        onClick={() => onOpenCrisis(a)}
                        className="min-h-[48px] px-3 text-xs text-zinc-200 underline"
                      >
                        Dettagli
                      </button>
                    </div>
                    {confirmDeleteAttackId === a.id ? (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteAttackId(null)}
                          className="min-h-[48px] flex-1 rounded border border-zinc-700 text-xs text-zinc-300"
                        >
                          Annulla
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await targetDb.attacks.delete(a.id);
                            setConfirmDeleteAttackId(null);
                          }}
                          className="min-h-[48px] flex-1 rounded bg-red-950 text-xs text-red-200"
                        >
                          Conferma elimina
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteAttackId(a.id)}
                        className="min-h-[48px] px-1 text-xs text-zinc-400 underline"
                      >
                        Elimina crisi
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <DayIntakes
          key={selectedDay}
          date={selectedDay}
          intakes={dayIntakes}
          medications={medications}
          targetDb={targetDb}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => shiftMonth(-1)}
          className="min-h-[48px] min-w-[48px] rounded-xl border border-zinc-800 bg-[#13171d] text-zinc-200"
        >
          ←
        </button>
        <h1 className="text-lg font-semibold capitalize text-zinc-100">{monthLabel}</h1>
        <button
          type="button"
          onClick={() => shiftMonth(1)}
          className="min-h-[48px] min-w-[48px] rounded-xl border border-zinc-800 bg-[#13171d] text-zinc-200"
        >
          →
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1.5 text-center text-xs text-zinc-400">
        {WEEKDAYS.map((w) => (
          <div key={w}>{w}</div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1.5">
        {Array.from({ length: startOffset }).map((_, idx) => (
          <div key={`empty-${idx}`} />
        ))}

        {Array.from({ length: daysInMonth }).map((_, idx) => {
          const day = idx + 1;
          const dKey = `${monthPrefix}-${String(day).padStart(2, '0')}`;
          const entry = entryMap.get(dKey);
          const compiled = Boolean(entry && (entry.morningDone || entry.eveningDone));
          const maxInt = maxIntensityMap.get(dKey);
          const hasMed = medDaysSet.has(dKey);

          let cellStyle = 'border-dashed border-zinc-800 bg-[#0b0d10] text-zinc-500';
          if (maxInt !== undefined) {
            if (maxInt < 0) {
              cellStyle = 'border-slate-500 bg-slate-800/70 text-zinc-100';
            } else if (maxInt >= 7) {
              cellStyle = 'border-red-900/70 bg-red-950/55 text-zinc-100';
            } else if (maxInt >= 4) {
              cellStyle = 'border-amber-800/70 bg-amber-950/45 text-zinc-100';
            } else {
              cellStyle = 'border-yellow-900/60 bg-yellow-950/30 text-zinc-200';
            }
          } else if (compiled) {
            cellStyle = 'border-emerald-900/60 bg-emerald-950/30 text-zinc-200';
          }

          return (
            <button
              key={dKey}
              type="button"
              disabled={dKey > toLocalDateKey(now)}
              onClick={() => setSelectedDay(dKey)}
              className={`min-h-[48px] rounded-lg border flex flex-col items-center justify-center relative text-sm font-medium disabled:opacity-40 ${cellStyle}`}
            >
              <span>{day}</span>
              {hasMed && (
                <span aria-label="Farmaco assunto" className="text-[11px] leading-none text-slate-300">
                  ●
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="rounded-xl border border-zinc-800 bg-[#11151b] p-3 grid grid-cols-2 gap-2 text-xs text-zinc-300">
        <div className="flex items-center gap-2">
          <span className="w-4 h-4 rounded border border-dashed border-zinc-700 bg-[#0b0d10]" />
          <span>Non compilato</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-4 h-4 rounded border border-emerald-900 bg-emerald-950/40" />
          <span>Senza dolore</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-4 h-4 rounded border border-yellow-900 bg-yellow-950/35" />
          <span>Lieve (0–3)</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-4 h-4 rounded border border-amber-800 bg-amber-950/45" />
          <span>Moderato (4–6)</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-4 h-4 rounded border border-red-900 bg-red-950/55" />
          <span>Forte (7–10)</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-4 h-4 rounded border border-slate-500 bg-slate-800/70" />
          <span>Crisi, intensità non indicata</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-4 text-center text-slate-300">●</span>
          <span>Farmaco assunto</span>
        </div>
      </div>
    </div>
  );
}
