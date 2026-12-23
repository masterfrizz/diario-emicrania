import { useState } from 'react';
import type { AppSettings, Attack, DayEntry, Intake, Medication } from '../types/diary';
import { db } from '../db/database';
import { addDays, formatDateIt, formatTimeIt, toLocalDateKey } from '../utils/dates';
import { MorningCheckIn } from './MorningCheckIn';
import { EveningCheckIn } from './EveningCheckIn';

export function TodayView({
  todayKey,
  dayEntries,
  todayEntry,
  yesterdayEntry,
  openAttack,
  medications,
  intakes,
  settings,
  targetDb = db,
  onStartCrisis,
  onOpenCrisis,
  onOpenRedFlags,
  onGoToBackup,
  onOpenMedications,
}: {
  todayKey: string;
  dayEntries: DayEntry[];
  todayEntry?: DayEntry;
  yesterdayEntry?: DayEntry;
  openAttack?: Attack;
  medications: Medication[];
  intakes: Intake[];
  settings: AppSettings;
  targetDb?: typeof db;
  onStartCrisis: () => void;
  onOpenCrisis: (attack: Attack) => void;
  onOpenRedFlags: () => void;
  onGoToBackup: () => void;
  onOpenMedications: () => void;
}) {
  const [editing, setEditing] = useState<{ kind: 'morning' | 'evening'; date: string } | null>(null);
  const yesterdayKey = addDays(todayKey, -1);
  const openHours = openAttack
    ? (Date.now() - new Date(openAttack.start).getTime()) / 3600000
    : 0;

  const backupOverdue = (() => {
    if (dayEntries.length === 0) return false;
    if (!settings.lastBackupAt) return true;
    const diffDays =
      (Date.now() - new Date(settings.lastBackupAt).getTime()) / (1000 * 60 * 60 * 24);
    return diffDays >= 14;
  })();

  const medMap = new Map(medications.map((m) => [m.id, m]));
  const twoHoursAgo = Date.now() - 2 * 3600 * 1000;
  const pendingRelief = intakes.filter(
    (i) =>
      !i.relief2h &&
      !medMap.get(i.medicationId)?.preventive &&
      new Date(i.time).getTime() <= twoHoursAgo
  );

  if (editing) {
    // La data è quella di quando il modulo è stato aperto: a mezzanotte non cambia sotto le dita.
    const Form = editing.kind === 'morning' ? MorningCheckIn : EveningCheckIn;
    return (
      <Form
        key={`${editing.kind}-${editing.date}`}
        date={editing.date}
        initialEntry={dayEntries.find((d) => d.date === editing.date)}
        yesterdayEntry={dayEntries.find((d) => d.date === addDays(editing.date, -1))}
        settings={settings}
        targetDb={targetDb}
        onDone={() => setEditing(null)}
      />
    );
  }

  return (
    <div className="space-y-4">
      <header className="flex items-baseline justify-between">
        <div>
          <p className="text-xs text-zinc-400">{formatDateIt(todayKey)}</p>
          <h1 className="text-xl font-semibold text-zinc-100">Oggi</h1>
        </div>
        <button
          type="button"
          onClick={onOpenRedFlags}
          className="min-h-[48px] px-2 text-xs text-zinc-400 underline"
        >
          Segnali 112
        </button>
      </header>

      {backupOverdue && (
        <button
          type="button"
          onClick={onGoToBackup}
          className="w-full min-h-[48px] rounded-xl border border-zinc-700 bg-[#141920] px-4 py-3 text-left text-xs text-zinc-300"
        >
          {settings.lastBackupAt
            ? 'Ultimo backup eseguito oltre 14 giorni fa. Tocca per salvare una copia.'
            : 'Nessun backup esportato finora. Tocca qui quando vuoi salvare i dati in File.'}
        </button>
      )}

      {pendingRelief.slice(0, 2).map((intake) => (
        <div
          key={intake.id}
          className="rounded-xl border border-slate-700 bg-[#131820] p-3 space-y-2"
        >
          <p className="text-xs text-zinc-200">
            Sono passate 2 ore da{' '}
            <strong>{medMap.get(intake.medicationId)?.name ?? 'farmaco'}</strong> (
            {formatTimeIt(intake.time)}). Come va il dolore?
          </p>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                ['none', 'Nessun sollievo'],
                ['partial', 'Parziale'],
                ['full', 'Scomparso'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => targetDb.intakes.update(intake.id, { relief2h: val })}
                className="min-h-[48px] rounded-lg border border-zinc-700 bg-[#0b0d10] px-2 text-xs font-medium text-zinc-200"
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      ))}

      {openAttack ? (
        <button
          type="button"
          onClick={() => onOpenCrisis(openAttack)}
          className="w-full min-h-[76px] rounded-2xl border border-slate-500 bg-slate-800/80 p-5 text-left space-y-1"
        >
          <div className="text-base font-semibold text-zinc-100">
            Crisi aperta (inizio{' '}
            {toLocalDateKey(openAttack.start) !== todayKey &&
              `${formatDateIt(toLocalDateKey(openAttack.start))} `}
            {formatTimeIt(openAttack.start)})
          </div>
          <div className="text-sm text-zinc-300">
            {openHours >= 24
              ? "Risulta aperta da più di un giorno. Se è già passata, tocca e scrivi quando è finita."
              : 'Tocca per intensità, farmaci o per segnare che è finita'}
          </div>
        </button>
      ) : (
        <button
          type="button"
          onClick={onStartCrisis}
          className="w-full min-h-[76px] rounded-2xl border border-slate-600 bg-[#17202b] p-5 text-center"
        >
          <span className="text-lg font-semibold text-zinc-100">
            Mi sta venendo mal di testa
          </span>
          <span className="block text-xs text-zinc-400 mt-1">
            Salva subito ora attuale e apre l&apos;intensità
          </span>
        </button>
      )}

      <div className="space-y-3 pt-1">
        <button
          type="button"
          onClick={() => setEditing({ kind: 'morning', date: todayKey })}
          className="w-full min-h-[68px] rounded-xl border border-zinc-800 bg-[#13171d] p-4 flex items-center justify-between text-left"
        >
          <div>
            <div className="text-base font-medium text-zinc-100">Com&apos;è andata la notte</div>
            <div className="text-xs text-zinc-400">
              {todayEntry?.sleep?.hours !== undefined
                ? `${todayEntry.sleep.hours} ore registrate`
                : 'Orari di sonno, risvegli, qualità'}
            </div>
          </div>
          <span
            className={`rounded-lg px-2.5 py-1 text-xs font-medium ${
              todayEntry?.morningDone
                ? 'bg-slate-800 text-slate-200'
                : 'bg-zinc-900 text-zinc-400'
            }`}
          >
            {todayEntry?.morningDone ? 'Compilato' : 'Da compilare'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setEditing({ kind: 'evening', date: todayKey })}
          className="w-full min-h-[68px] rounded-xl border border-zinc-800 bg-[#13171d] p-4 flex items-center justify-between text-left"
        >
          <div>
            <div className="text-base font-medium text-zinc-100">Com&apos;è andata oggi</div>
            <div className="text-xs text-zinc-400">
              Stress, pasti, alimenti, caffeina, attività
            </div>
          </div>
          <span
            className={`rounded-lg px-2.5 py-1 text-xs font-medium ${
              todayEntry?.eveningDone
                ? 'bg-slate-800 text-slate-200'
                : 'bg-zinc-900 text-zinc-400'
            }`}
          >
            {todayEntry?.eveningDone ? 'Compilato' : 'Da compilare'}
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenMedications}
          className="w-full min-h-[52px] rounded-xl border border-zinc-800 bg-[#11151b] px-4 flex items-center justify-between text-sm text-zinc-300"
        >
          <span>Farmaci (registra assunzione o gestisci elenco)</span>
          <span>→</span>
        </button>
      </div>

      {todayEntry?.weather && (
        <p className="text-xs text-zinc-400">
          Meteo oggi: {todayEntry.weather.temp}°C · {todayEntry.weather.humidity}% umidità ·{' '}
          {todayEntry.weather.pressure} hPa (Δ24h: {todayEntry.weather.delta24h > 0 ? '+' : ''}
          {todayEntry.weather.delta24h} hPa)
        </p>
      )}

      {yesterdayEntry?.eveningDone ? (
        <p className="text-xs text-zinc-400">
          Ieri ({formatDateIt(yesterdayKey)}): giornata registrata.
        </p>
      ) : (
        <button
          type="button"
          onClick={() => setEditing({ kind: 'evening', date: yesterdayKey })}
          className="w-full min-h-[48px] rounded-xl border border-zinc-800 bg-[#11151b] px-4 flex items-center justify-between text-sm text-zinc-300"
        >
          <span>Ieri ({formatDateIt(yesterdayKey)}) non è compilato</span>
          <span className="underline">Compila</span>
        </button>
      )}
    </div>
  );
}
