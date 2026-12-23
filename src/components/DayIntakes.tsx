import { useState } from 'react';
import type { Intake, Medication } from '../types/diary';
import { db, newId } from '../db/database';
import { combineDateAndHHMM, formatTimeIt } from '../utils/dates';
import { LiveInput } from './FormControls';

const RELIEF = [
  ['none', 'Nessuno'],
  ['partial', 'Parziale'],
  ['full', 'Scomparso'],
] as const;

export function DayIntakes({
  date,
  intakes,
  medications,
  targetDb = db,
}: {
  date: string;
  intakes: Intake[];
  medications: Medication[];
  targetDb?: typeof db;
}) {
  const [adding, setAdding] = useState(false);
  const [medId, setMedId] = useState('');
  const [time, setTime] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const medMap = new Map(medications.map((m) => [m.id, m]));
  const listed = medications.filter((m) => !m.archived);

  const handleAdd = async () => {
    const med = medMap.get(medId);
    if (!med || !time) {
      setError("Scegli il farmaco e l'ora.");
      return;
    }
    const when = combineDateAndHHMM(date, time);
    if (when.getTime() > Date.now()) {
      setError('Orario nel futuro.');
      return;
    }
    await targetDb.intakes.put({
      id: newId('int'),
      medicationId: med.id,
      time: when.toISOString(),
      dose: med.dose,
    });
    setError(null);
    setMedId('');
    setTime('');
    setAdding(false);
  };

  return (
    <section className="rounded-xl border border-zinc-800 bg-[#11151b] p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-zinc-200">Farmaci del giorno</h3>
        {listed.length > 0 && (
          <button
            type="button"
            onClick={() => setAdding((v) => !v)}
            className="min-h-[48px] px-3 text-xs text-zinc-300 underline"
          >
            {adding ? 'Chiudi' : '+ Aggiungi farmaco preso'}
          </button>
        )}
      </div>

      {adding && (
        <div className="rounded-lg border border-zinc-700 bg-[#0b0d10] p-3 space-y-3">
          <select
            aria-label="Farmaco"
            value={medId}
            onChange={(e) => setMedId(e.target.value)}
            className="min-h-[48px] w-full rounded-lg border border-zinc-800 bg-[#13171d] px-3 text-sm text-zinc-100"
          >
            <option value="">Seleziona farmaco...</option>
            {listed.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
          <input
            type="time"
            aria-label="Ora"
            value={time}
            onChange={(e) => setTime(e.target.value)}
            className="min-h-[48px] w-full rounded-lg border border-zinc-800 bg-[#13171d] px-3 text-sm text-zinc-100"
          />
          {error && (
            <p role="alert" className="text-sm text-amber-200">
              {error}
            </p>
          )}
          <button
            type="button"
            onClick={handleAdd}
            className="min-h-[48px] w-full rounded-lg bg-slate-700 text-sm font-semibold text-zinc-100"
          >
            Salva farmaco preso
          </button>
        </div>
      )}

      {intakes.length === 0 && (
        <p className="text-xs text-zinc-400">Nessun farmaco registrato in questa data.</p>
      )}

      {intakes.map((i) => {
        const med = medMap.get(i.medicationId);
        return (
          <div key={i.id} className="rounded-lg border border-zinc-800 bg-[#0d1015] p-3 space-y-2">
            <p className="text-sm text-zinc-200">
              {formatTimeIt(i.time)} · {med?.name ?? 'Farmaco'} {i.dose ? `(${i.dose})` : ''}
            </p>
            {!med?.preventive && (
              <>
                <p className="text-xs text-zinc-400">Sollievo dopo 2 ore</p>
                <div className="grid grid-cols-3 gap-2">
                  {RELIEF.map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      aria-pressed={i.relief2h === val}
                      onClick={() =>
                        targetDb.intakes.update(i.id, {
                          relief2h: i.relief2h === val ? undefined : val,
                        })
                      }
                      className={`min-h-[48px] rounded-lg border text-xs font-medium ${
                        i.relief2h === val
                          ? 'border-slate-400 bg-slate-700 text-zinc-100'
                          : 'border-zinc-800 bg-[#13171d] text-zinc-300'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </>
            )}
            <LiveInput
              type="text"
              aria-label="Effetti collaterali"
              placeholder="Effetti collaterali (facoltativo)"
              initial={i.sideEffects ?? ''}
              onCommit={(v) => targetDb.intakes.update(i.id, { sideEffects: v.trim() || undefined })}
              className="min-h-[48px] w-full rounded-lg border border-zinc-800 bg-[#13171d] px-3 text-sm text-zinc-200"
            />
            {confirmId === i.id ? (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmId(null)}
                  className="min-h-[48px] flex-1 rounded border border-zinc-700 text-xs text-zinc-300"
                >
                  Annulla
                </button>
                <button
                  type="button"
                  onClick={() => targetDb.intakes.delete(i.id)}
                  className="min-h-[48px] flex-1 rounded bg-red-950 text-xs text-red-200"
                >
                  Conferma elimina
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmId(i.id)}
                className="min-h-[48px] px-1 text-xs text-zinc-400 underline"
              >
                Elimina assunzione
              </button>
            )}
          </div>
        );
      })}
    </section>
  );
}
