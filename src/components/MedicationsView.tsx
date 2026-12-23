import React, { useState } from 'react';
import type { Intake, Medication } from '../types/diary';
import { db } from '../db/database';
import { formatDateIt, formatTimeIt, toLocalDateKey } from '../utils/dates';

const MED_CLASSES: Medication['class'][] = [
  'triptano',
  'FANS/aspirina',
  'paracetamolo',
  'combinazione',
  'gepante',
  'ditano',
  'ergotaminico',
  'oppioide',
  'altro',
];

export function MedicationsView({
  medications,
  intakes,
  targetDb = db,
  onClose,
}: {
  medications: Medication[];
  intakes: Intake[];
  targetDb?: typeof db;
  onClose?: () => void;
}) {
  const [name, setName] = useState('');
  const [medClass, setMedClass] = useState<Medication['class']>('triptano');
  const [dose, setDose] = useState('');
  const [preventive, setPreventive] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [logMedId, setLogMedId] = useState('');
  const [logDose, setLogDose] = useState('');

  const handleAddMed = async () => {
    const clean = name.trim();
    if (!clean) return;
    const id =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `med-${Date.now()}`;
    await targetDb.medications.put({
      id,
      name: clean,
      class: medClass,
      dose: dose.trim() || undefined,
      preventive,
    });
    setName('');
    setDose('');
  };

  const handleLogIntake = async () => {
    const med = medications.find((m) => m.id === logMedId);
    if (!med) return;
    const id =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `int-${Date.now()}`;
    await targetDb.intakes.put({
      id,
      medicationId: med.id,
      time: new Date().toISOString(),
      dose: logDose.trim() || med.dose,
    });
    setLogMedId('');
    setLogDose('');
  };

  const twoHoursAgo = Date.now() - 2 * 3600 * 1000;
  const pendingRelief = intakes
    .filter((i) => !i.relief2h && new Date(i.time).getTime() <= twoHoursAgo)
    .sort((a, b) => b.time.localeCompare(a.time));

  const medMap = new Map(medications.map((m) => [m.id, m]));

  return (
    <div className="space-y-5 pb-6">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold text-zinc-100">Farmaci</h2>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="min-h-[48px] rounded-xl border border-zinc-700 bg-[#13171d] px-4 text-sm text-zinc-200"
          >
            Chiudi
          </button>
        )}
      </div>

      {pendingRelief.length > 0 && (
        <section className="rounded-xl border border-slate-600 bg-slate-900/50 p-4 space-y-3">
          <h3 className="text-sm font-semibold text-zinc-100">
            Controllo dopo 2 ore ({pendingRelief.length})
          </h3>
          {pendingRelief.slice(0, 5).map((intake) => {
            const med = medMap.get(intake.medicationId);
            return (
              <div
                key={intake.id}
                className="rounded-lg border border-zinc-800 bg-[#0b0d10] p-3 space-y-2"
              >
                <p className="text-xs text-zinc-300">
                  <strong>{med?.name ?? 'Farmaco'}</strong> ({formatDateIt(toLocalDateKey(intake.time))}{' '}
                  alle {formatTimeIt(intake.time)})
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      ['none', 'Nessuno'],
                      ['partial', 'Parziale'],
                      ['full', 'Scomparso'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => targetDb.intakes.update(intake.id, { relief2h: val })}
                      className="min-h-[48px] rounded-lg border border-zinc-700 bg-[#13171d] text-xs font-medium text-zinc-200"
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  placeholder="Eventuali effetti collaterali..."
                  defaultValue={intake.sideEffects ?? ''}
                  onBlur={(e) =>
                    targetDb.intakes.update(intake.id, {
                      sideEffects: e.target.value.trim() || undefined,
                    })
                  }
                  className="min-h-[48px] w-full rounded-lg border border-zinc-800 bg-[#13171d] px-3 text-xs text-zinc-200"
                />
              </div>
            );
          })}
        </section>
      )}

      {medications.length > 0 && (
        <section className="rounded-xl border border-zinc-800 bg-[#11151b] p-4 space-y-3">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-zinc-400">
            Registra assunzione adesso
          </h3>
          <select
            value={logMedId}
            onChange={(e) => {
              setLogMedId(e.target.value);
              const m = medMap.get(e.target.value);
              setLogDose(m?.dose ?? '');
            }}
            className="min-h-[48px] w-full rounded-lg border border-zinc-800 bg-[#0b0d10] px-3 text-sm text-zinc-100"
          >
            <option value="">Seleziona farmaco...</option>
            {medications.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} ({m.class})
              </option>
            ))}
          </select>
          {logMedId && (
            <div className="flex gap-2">
              <input
                type="text"
                value={logDose}
                onChange={(e) => setLogDose(e.target.value)}
                placeholder="Dose (es. 50 mg)"
                className="min-h-[48px] flex-1 rounded-lg border border-zinc-800 bg-[#0b0d10] px-3 text-sm text-zinc-100"
              />
              <button
                type="button"
                onClick={handleLogIntake}
                className="min-h-[48px] rounded-lg bg-slate-700 px-4 text-sm font-semibold text-zinc-100"
              >
                Salva
              </button>
            </div>
          )}
        </section>
      )}

      <section className="rounded-xl border border-zinc-800 bg-[#11151b] p-4 space-y-3">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-zinc-400">
          Anagrafica farmaci
        </h3>

        {medications.length === 0 ? (
          <p className="text-xs text-zinc-400">
            Nessun farmaco in elenco. Aggiungi qui i tuoi farmaci al bisogno o di prevenzione.
          </p>
        ) : (
          <div className="space-y-2">
            {medications.map((m) => (
              <div
                key={m.id}
                className="rounded-lg border border-zinc-800 bg-[#0d1015] p-3 flex items-center justify-between gap-2"
              >
                <div>
                  <div className="text-sm font-medium text-zinc-100">
                    {m.name} {m.dose ? `· ${m.dose}` : ''}
                  </div>
                  <div className="text-xs text-zinc-400">
                    {m.class} · {m.preventive ? 'Prevenzione' : 'Al bisogno'}
                  </div>
                </div>

                {confirmDeleteId === m.id ? (
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="min-h-[48px] rounded border border-zinc-700 px-3 text-xs text-zinc-300"
                    >
                      Annulla
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await targetDb.medications.delete(m.id);
                        setConfirmDeleteId(null);
                      }}
                      className="min-h-[48px] rounded bg-red-950 px-3 text-xs text-red-200"
                    >
                      Elimina
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(m.id)}
                    className="min-h-[48px] px-3 text-xs text-zinc-400 underline"
                  >
                    Rimuovi
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        <div className="pt-3 border-t border-zinc-800 space-y-2">
          <p className="text-xs font-medium text-zinc-300">Aggiungi farmaco</p>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nome commerciale o principio attivo"
            className="min-h-[48px] w-full rounded-lg border border-zinc-800 bg-[#0b0d10] px-3 text-sm text-zinc-100"
          />
          <div className="grid grid-cols-2 gap-2">
            <select
              value={medClass}
              onChange={(e) => setMedClass(e.target.value as Medication['class'])}
              className="min-h-[48px] rounded-lg border border-zinc-800 bg-[#0b0d10] px-2 text-sm text-zinc-100"
            >
              {MED_CLASSES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={dose}
              onChange={(e) => setDose(e.target.value)}
              placeholder="Dose abituale"
              className="min-h-[48px] rounded-lg border border-zinc-800 bg-[#0b0d10] px-3 text-sm text-zinc-100"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setPreventive(false)}
              className={`min-h-[48px] rounded-lg border text-xs font-medium ${
                !preventive
                  ? 'border-slate-400 bg-slate-700 text-zinc-100'
                  : 'border-zinc-800 bg-[#0b0d10] text-zinc-400'
              }`}
            >
              Al bisogno
            </button>
            <button
              type="button"
              onClick={() => setPreventive(true)}
              className={`min-h-[48px] rounded-lg border text-xs font-medium ${
                preventive
                  ? 'border-slate-400 bg-slate-700 text-zinc-100'
                  : 'border-zinc-800 bg-[#0b0d10] text-zinc-400'
              }`}
            >
              Di prevenzione
            </button>
          </div>
          <button
            type="button"
            onClick={handleAddMed}
            className="min-h-[48px] w-full rounded-xl bg-slate-700 text-sm font-semibold text-zinc-100"
          >
            Aggiungi all&apos;elenco
          </button>
        </div>
      </section>
    </div>
  );
}
