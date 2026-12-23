import React, { useState } from 'react';
import type { AppSettings, Attack, Intake, Medication } from '../types/diary';
import { db } from '../db/database';
import { combineDateAndHHMM, formatTimeIt, isoToLocalDateAndHHMM } from '../utils/dates';
import { TriStateToggle } from './FormControls';

const HEAD_ZONES = [
  { id: 'fronte', label: 'Fronte', x: 75, y: 24, w: 50, h: 26 },
  { id: 'occhi', label: 'Occhi', x: 75, y: 54, w: 50, h: 24 },
  { id: 'tempia_sx', label: 'Tempia sx', x: 35, y: 42, w: 34, h: 36 },
  { id: 'tempia_dx', label: 'Tempia dx', x: 131, y: 42, w: 34, h: 36 },
  { id: 'sinistra', label: 'Sinistra', x: 25, y: 84, w: 46, h: 48 },
  { id: 'destra', label: 'Destra', x: 129, y: 84, w: 46, h: 48 },
  { id: 'nuca', label: 'Nuca', x: 75, y: 136, w: 50, h: 34 },
];

export function CrisisMode({
  attack,
  settings,
  medications,
  intakes,
  targetDb = db,
  onClose,
  onOpenRedFlags,
  onOpenMedsManager,
}: {
  attack: Attack;
  settings: AppSettings;
  medications: Medication[];
  intakes: Intake[];
  targetDb?: typeof db;
  onClose: () => void;
  onOpenRedFlags: () => void;
  onOpenMedsManager: () => void;
}) {
  const [showDetails, setShowDetails] = useState(false);
  const [showMedPicker, setShowMedPicker] = useState(false);

  const latestIntensity =
    attack.intensity.length > 0 ? attack.intensity[attack.intensity.length - 1].value : undefined;

  const attackIntakes = intakes.filter((i) => i.attackId === attack.id);
  const medMap = new Map(medications.map((m) => [m.id, m]));

  const updateAttack = async (patch: Partial<Attack>) => {
    await targetDb.attacks.update(attack.id, patch);
  };

  const handleSetIntensity = async (value: number) => {
    const next = [...attack.intensity, { time: new Date().toISOString(), value }];
    await updateAttack({ intensity: next });
  };

  const handleQuickTakeMed = async (med: Medication) => {
    const id =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `int-${Date.now()}`;
    await targetDb.intakes.put({
      id,
      medicationId: med.id,
      attackId: attack.id,
      time: new Date().toISOString(),
      dose: med.dose,
    });
    setShowMedPicker(false);
  };

  const handleEndAttack = async () => {
    await updateAttack({ end: new Date().toISOString() });
    onClose();
  };

  const toggleArrayItem = async (
    field: 'location' | 'quality' | 'symptoms' | 'prodrome',
    val: string
  ) => {
    const current = attack[field] ?? [];
    const next = current.includes(val) ? current.filter((x) => x !== val) : [...current, val];
    await updateAttack({ [field]: next });
  };

  const visibleSymptoms = settings.customLists.symptoms.filter((i) => !i.hidden);
  const visibleProdrome = settings.customLists.prodrome.filter((i) => !i.hidden);
  const visibleAura = settings.customLists.auraKinds.filter((i) => !i.hidden);

  const startLocal = isoToLocalDateAndHHMM(attack.start);
  const endLocal = attack.end ? isoToLocalDateAndHHMM(attack.end) : undefined;

  return (
    <div className="fixed inset-0 z-40 overflow-y-auto bg-[#040406] text-zinc-200 safe-top safe-bottom">
      <div className="mx-auto w-full max-w-md p-4 space-y-5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-xs text-zinc-400">
              Crisi · inizio {formatTimeIt(attack.start)}
              {attack.end ? ` · fine ${formatTimeIt(attack.end)}` : ''}
            </p>
            <h1 className="text-lg font-medium text-zinc-100">Modalità crisi</h1>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[48px] rounded-xl border border-zinc-800 bg-[#101216] px-4 text-sm text-zinc-300"
          >
            Chiudi
          </button>
        </div>

        <section className="rounded-xl border border-zinc-800/80 bg-[#0a0b0e] p-4 space-y-3">
          <div className="flex items-baseline justify-between">
            <span className="text-sm font-medium text-zinc-200">Intensità (0–10)</span>
            <span className="text-sm text-zinc-400">
              {latestIntensity === undefined ? 'Non registrata' : `Ultima: ${latestIntensity}/10`}
            </span>
          </div>
          <div className="grid grid-cols-6 gap-2">
            {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((val) => {
              const active = latestIntensity === val;
              return (
                <button
                  key={val}
                  type="button"
                  onClick={() => handleSetIntensity(val)}
                  className={`min-h-[52px] rounded-xl border text-base font-semibold ${
                    active
                      ? 'border-slate-400 bg-slate-700 text-zinc-100'
                      : 'border-zinc-800 bg-[#111318] text-zinc-300'
                  }`}
                >
                  {val}
                </button>
              );
            })}
          </div>
        </section>

        <div className="grid grid-cols-1 gap-3">
          <button
            type="button"
            onClick={() => setShowMedPicker((s) => !s)}
            className="min-h-[54px] w-full rounded-xl border border-zinc-700 bg-[#11151b] text-base font-medium text-zinc-100"
          >
            Ho preso un farmaco
          </button>

          {showMedPicker && (
            <div className="rounded-xl border border-zinc-800 bg-[#0a0b0e] p-3 space-y-2">
              {medications.filter((m) => !m.preventive).length === 0 ? (
                <div className="space-y-2">
                  <p className="text-xs text-zinc-400">
                    Nessun farmaco al bisogno ancora salvato.
                  </p>
                  <button
                    type="button"
                    onClick={onOpenMedsManager}
                    className="min-h-[48px] w-full rounded-lg bg-slate-700 text-xs font-semibold text-zinc-100"
                  >
                    Aggiungi farmaco in anagrafica
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  {medications
                    .filter((m) => !m.preventive)
                    .map((med) => (
                      <button
                        key={med.id}
                        type="button"
                        onClick={() => handleQuickTakeMed(med)}
                        className="min-h-[48px] w-full rounded-lg border border-zinc-800 bg-[#13171d] px-3 text-left text-sm text-zinc-100 flex items-center justify-between"
                      >
                        <span>{med.name}</span>
                        <span className="text-xs text-zinc-400">{med.dose ?? med.class}</span>
                      </button>
                    ))}
                </div>
              )}
            </div>
          )}

          {attackIntakes.length > 0 && (
            <div className="rounded-xl border border-zinc-800/80 bg-[#0a0b0e] p-3 space-y-1">
              <p className="text-xs text-zinc-400">Farmaci presi in questa crisi:</p>
              {attackIntakes.map((i) => (
                <p key={i.id} className="text-xs text-zinc-200">
                  • {formatTimeIt(i.time)} — {medMap.get(i.medicationId)?.name ?? 'Farmaco'}{' '}
                  {i.dose ? `(${i.dose})` : ''}
                </p>
              ))}
            </div>
          )}

          {!attack.end && (
            <button
              type="button"
              onClick={handleEndAttack}
              className="min-h-[56px] w-full rounded-xl border border-slate-600 bg-slate-800/80 text-base font-semibold text-zinc-100"
            >
              È finita
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowDetails((s) => !s)}
            className="min-h-[48px] w-full rounded-xl border border-zinc-800 bg-[#0d0f13] text-sm text-zinc-300"
          >
            {showDetails ? 'Nascondi dettagli facoltativi' : 'Aggiungi dettagli (anche dopo)'}
          </button>
        </div>

        {showDetails && (
          <div className="space-y-5 rounded-xl border border-zinc-800/80 bg-[#0a0b0e] p-4">
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="text-xs text-zinc-400 block">Ora inizio</span>
                <input
                  type="time"
                  value={startLocal.time}
                  onChange={(e) => {
                    if (!e.target.value) return;
                    const dt = combineDateAndHHMM(startLocal.date, e.target.value);
                    void updateAttack({ start: dt.toISOString() });
                  }}
                  className="min-h-[48px] w-full rounded-lg border border-zinc-800 bg-[#111318] px-2 text-sm text-zinc-100"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-zinc-400 block">Ora fine</span>
                <input
                  type="time"
                  value={endLocal?.time ?? ''}
                  onChange={(e) => {
                    if (!e.target.value) {
                      void updateAttack({ end: undefined });
                      return;
                    }
                    const refDate = endLocal?.date ?? startLocal.date;
                    const dt = combineDateAndHHMM(refDate, e.target.value);
                    void updateAttack({ end: dt.toISOString() });
                  }}
                  className="min-h-[48px] w-full rounded-lg border border-zinc-800 bg-[#111318] px-2 text-sm text-zinc-100"
                />
              </label>
            </div>

            <div className="space-y-2">
              <p className="text-sm font-medium text-zinc-200">Dove fa male? (tocca le zone)</p>
              <div className="flex justify-center">
                <svg viewBox="0 0 200 185" className="w-56 h-52">
                  <ellipse
                    cx="100"
                    cy="92"
                    rx="74"
                    ry="80"
                    fill="#11141a"
                    stroke="#3f4654"
                    strokeWidth="2"
                  />
                  {HEAD_ZONES.map((z) => {
                    const selected = (attack.location ?? []).includes(z.id);
                    return (
                      <g
                        key={z.id}
                        onClick={() => toggleArrayItem('location', z.id)}
                        className="cursor-pointer"
                      >
                        <rect
                          x={z.x}
                          y={z.y}
                          width={z.w}
                          height={z.h}
                          rx="8"
                          fill={selected ? '#475569' : '#181c24'}
                          stroke={selected ? '#cbd5e1' : '#334155'}
                          strokeWidth="1.5"
                        />
                        <text
                          x={z.x + z.w / 2}
                          y={z.y + z.h / 2 + 4}
                          textAnchor="middle"
                          fontSize="10"
                          fill="#e2e8f0"
                        >
                          {z.label}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
              <button
                type="button"
                onClick={() => toggleArrayItem('location', 'entrambe')}
                className={`min-h-[48px] w-full rounded-lg border text-sm ${
                  (attack.location ?? []).includes('entrambe')
                    ? 'border-slate-400 bg-slate-700 text-zinc-100'
                    : 'border-zinc-800 bg-[#111318] text-zinc-300'
                }`}
              >
                Entrambi i lati
              </button>
            </div>

            <div className="space-y-2">
              <p className="text-sm font-medium text-zinc-200">Tipo di dolore</p>
              <div className="flex flex-wrap gap-2">
                {['pulsante', 'costrittivo', 'trafittivo'].map((q) => {
                  const active = (attack.quality ?? []).includes(q);
                  return (
                    <button
                      key={q}
                      type="button"
                      onClick={() => toggleArrayItem('quality', q)}
                      className={`min-h-[48px] rounded-lg border px-4 text-sm capitalize ${
                        active
                          ? 'border-slate-400 bg-slate-700 text-zinc-100'
                          : 'border-zinc-800 bg-[#111318] text-zinc-300'
                      }`}
                    >
                      {q}
                    </button>
                  );
                })}
              </div>
              <TriStateToggle
                label="Peggiora con il movimento"
                value={attack.worsensWithMovement}
                onChange={(v) => updateAttack({ worsensWithMovement: v })}
              />
            </div>

            <div className="space-y-2">
              <p className="text-sm font-medium text-zinc-200">Sintomi associati</p>
              <div className="flex flex-wrap gap-2">
                {visibleSymptoms.map((s) => {
                  const active = (attack.symptoms ?? []).includes(s.id);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => toggleArrayItem('symptoms', s.id)}
                      className={`min-h-[48px] rounded-lg border px-3 text-sm ${
                        active
                          ? 'border-slate-400 bg-slate-700 text-zinc-100'
                          : 'border-zinc-800 bg-[#111318] text-zinc-300'
                      }`}
                    >
                      {s.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-sm font-medium text-zinc-200">Aura</p>
              <div className="flex flex-wrap gap-2">
                {visibleAura.map((a) => {
                  const active = (attack.aura?.kinds ?? []).includes(a.id);
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => {
                        const prev = attack.aura?.kinds ?? [];
                        const next = prev.includes(a.id)
                          ? prev.filter((x) => x !== a.id)
                          : [...prev, a.id];
                        updateAttack({ aura: { ...attack.aura, kinds: next } });
                      }}
                      className={`min-h-[48px] rounded-lg border px-3 text-sm ${
                        active
                          ? 'border-slate-400 bg-slate-700 text-zinc-100'
                          : 'border-zinc-800 bg-[#111318] text-zinc-300'
                      }`}
                    >
                      {a.label}
                    </button>
                  );
                })}
              </div>
              {(attack.aura?.kinds?.length ?? 0) > 0 && (
                <div className="flex items-center gap-3 pt-1">
                  <label className="text-xs text-zinc-400">Durata aura (minuti):</label>
                  <input
                    type="number"
                    inputMode="numeric"
                    value={attack.aura?.minutes ?? ''}
                    onChange={(e) =>
                      updateAttack({
                        aura: {
                          kinds: attack.aura?.kinds ?? [],
                          minutes: e.target.value ? Number(e.target.value) : undefined,
                        },
                      })
                    }
                    className="min-h-[48px] w-24 rounded-lg border border-zinc-800 bg-[#111318] px-3 text-sm text-zinc-100"
                    placeholder="es. 20"
                  />
                </div>
              )}
            </div>

            <div className="space-y-2">
              <p className="text-sm font-medium text-zinc-200">Segnali premonitori</p>
              <div className="flex flex-wrap gap-2">
                {visibleProdrome.map((p) => {
                  const active = (attack.prodrome ?? []).includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => toggleArrayItem('prodrome', p.id)}
                      className={`min-h-[48px] rounded-lg border px-3 text-sm ${
                        active
                          ? 'border-slate-400 bg-slate-700 text-zinc-100'
                          : 'border-zinc-800 bg-[#111318] text-zinc-300'
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-sm font-medium text-zinc-200">Impatto sulle attività</p>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    ['none', 'Nessuno'],
                    ['reduced', 'Attività ridotta'],
                    ['bed', 'A letto'],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() =>
                      updateAttack({ impact: attack.impact === val ? undefined : val })
                    }
                    className={`min-h-[48px] rounded-lg border px-2 text-sm ${
                      attack.impact === val
                        ? 'border-slate-400 bg-slate-700 text-zinc-100'
                        : 'border-zinc-800 bg-[#111318] text-zinc-300'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <TriStateToggle
                label="Lavoro o studio persi"
                value={attack.missedWorkOrStudy}
                onChange={(v) => updateAttack({ missedWorkOrStudy: v })}
              />
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium text-zinc-200 block">
                Causa sospettata da te (facoltativa)
              </label>
              <input
                type="text"
                value={attack.suspectedCause ?? ''}
                onChange={(e) =>
                  updateAttack({ suspectedCause: e.target.value || undefined })
                }
                placeholder="Es. poco sonno, vento, pranzo saltato..."
                className="min-h-[48px] w-full rounded-lg border border-zinc-800 bg-[#111318] px-3 text-sm text-zinc-100"
              />
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={onOpenRedFlags}
          className="min-h-[48px] w-full rounded-xl border border-zinc-800 bg-transparent text-xs text-zinc-400 underline"
        >
          Quando chiamare subito il 112 (segnali di allarme)
        </button>
      </div>
    </div>
  );
}
