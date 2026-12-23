import React, { useState } from 'react';
import type { DayEntry } from '../types/diary';
import { db, saveDayEntry } from '../db/database';
import { calculateSleepHours } from '../utils/dates';
import { NullableScale, TriStateToggle } from './FormControls';

export function MorningCheckIn({
  date,
  initialEntry,
  yesterdayEntry,
  targetDb = db,
  onDone,
}: {
  date: string;
  initialEntry?: DayEntry;
  yesterdayEntry?: DayEntry;
  targetDb?: typeof db;
  onDone: () => void;
}) {
  const [sleep, setSleep] = useState<NonNullable<DayEntry['sleep']>>(
    initialEntry?.sleep ?? {}
  );

  const updateSleep = (patch: Partial<NonNullable<DayEntry['sleep']>>) => {
    setSleep((prev) => {
      const next = { ...prev, ...patch };
      if (patch.bed !== undefined || patch.wake !== undefined) {
        const auto = calculateSleepHours(next.bed, next.wake);
        if (auto !== undefined) next.hours = auto;
      }
      return next;
    });
  };

  const applyYesterday = () => {
    if (!yesterdayEntry?.sleep) return;
    setSleep({
      bed: yesterdayEntry.sleep.bed,
      wake: yesterdayEntry.sleep.wake,
      hours: yesterdayEntry.sleep.hours,
    });
  };

  const handleSave = async () => {
    const base: DayEntry = initialEntry ?? {
      date,
      morningDone: true,
      eveningDone: false,
    };
    await saveDayEntry(
      {
        ...base,
        sleep,
        morningDone: true,
      },
      targetDb
    );
    onDone();
  };

  return (
    <div className="space-y-5 pb-6">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-zinc-100">Com&apos;è andata la notte</h2>
        {yesterdayEntry?.sleep && (
          <button
            type="button"
            onClick={applyYesterday}
            className="min-h-[48px] rounded-xl border border-zinc-700 bg-[#13171d] px-3 text-xs font-medium text-zinc-200"
          >
            Orari come ieri
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label className="space-y-1.5">
          <span className="text-xs text-zinc-400 block">Addormentamento</span>
          <input
            type="time"
            value={sleep.bed ?? ''}
            onChange={(e) => updateSleep({ bed: e.target.value || undefined })}
            className="min-h-[48px] w-full rounded-lg border border-zinc-800 bg-[#13171d] px-3 text-base text-zinc-100"
          />
        </label>
        <label className="space-y-1.5">
          <span className="text-xs text-zinc-400 block">Sveglia</span>
          <input
            type="time"
            value={sleep.wake ?? ''}
            onChange={(e) => updateSleep({ wake: e.target.value || undefined })}
            className="min-h-[48px] w-full rounded-lg border border-zinc-800 bg-[#13171d] px-3 text-base text-zinc-100"
          />
        </label>
      </div>

      <label className="block space-y-1.5">
        <span className="text-sm text-zinc-200 block">
          Ore di sonno (calcolate automaticamente, modificabili)
        </span>
        <input
          type="number"
          step="0.5"
          min="0"
          max="24"
          inputMode="decimal"
          value={sleep.hours ?? ''}
          onChange={(e) =>
            setSleep((p) => ({
              ...p,
              hours: e.target.value === '' ? undefined : Number(e.target.value),
            }))
          }
          placeholder="Non registrato"
          className="min-h-[48px] w-full rounded-lg border border-zinc-800 bg-[#13171d] px-3 text-base text-zinc-100"
        />
      </label>

      <NullableScale
        label="Qualità del sonno"
        min={1}
        max={5}
        value={sleep.quality}
        onChange={(v) => setSleep((p) => ({ ...p, quality: v }))}
      />

      <div className="space-y-2">
        <span className="text-sm text-zinc-200 block">Numero di risvegli</span>
        <div className="flex gap-2">
          {[0, 1, 2, 3, 4].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() =>
                setSleep((p) => ({ ...p, awakenings: p.awakenings === n ? undefined : n }))
              }
              className={`min-h-[48px] flex-1 rounded-lg border text-sm font-medium ${
                sleep.awakenings === n
                  ? 'border-slate-400 bg-slate-700 text-zinc-100'
                  : 'border-zinc-800 bg-[#13171d] text-zinc-300'
              }`}
            >
              {n === 4 ? '4+' : n}
            </button>
          ))}
        </div>
      </div>

      <TriStateToggle
        label="Sonnellini durante il giorno"
        value={sleep.napsTaken}
        onChange={(v) => setSleep((p) => ({ ...p, napsTaken: v }))}
      />

      {sleep.napsTaken && (
        <label className="block space-y-1.5">
          <span className="text-xs text-zinc-400 block">Durata sonnellini (minuti)</span>
          <input
            type="number"
            inputMode="numeric"
            value={sleep.napMinutes ?? ''}
            onChange={(e) =>
              setSleep((p) => ({
                ...p,
                napMinutes: e.target.value ? Number(e.target.value) : undefined,
              }))
            }
            className="min-h-[48px] w-full rounded-lg border border-zinc-800 bg-[#13171d] px-3 text-sm text-zinc-100"
          />
        </label>
      )}

      <div className="flex gap-3 pt-2">
        <button
          type="button"
          onClick={onDone}
          className="min-h-[52px] flex-1 rounded-xl border border-zinc-800 bg-[#13171d] text-sm text-zinc-300"
        >
          Annulla
        </button>
        <button
          type="button"
          onClick={handleSave}
          className="min-h-[52px] flex-1 rounded-xl bg-slate-700 text-sm font-semibold text-zinc-100"
        >
          Salva notte
        </button>
      </div>
    </div>
  );
}
