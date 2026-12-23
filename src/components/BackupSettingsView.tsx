import { useState, type ChangeEvent } from 'react';
import type {
  AppSettings,
  Attack,
  BackupPayload,
  DayEntry,
  Intake,
  Medication,
  TagListKey,
} from '../types/diary';
import {
  createBackupPayload,
  db,
  exportDaysCsv,
  importBackupPayload,
  markBackupCompleted,
  tagIdFromLabel,
  updateSettings,
  validateBackupPayload,
  wipeAllData,
} from '../db/database';
import { toLocalDateKey } from '../utils/dates';
import { clearAllDrafts } from '../utils/useDraft';
import { getRoundedBrowserLocation, syncMissingWeather } from '../services/weather';

const LIST_LABELS: Record<TagListKey, string> = {
  foodTags: 'Alimenti (tag)',
  environment: 'Fattori ambientali',
  emotions: 'Emozioni',
  symptoms: 'Sintomi crisi',
  prodrome: 'Segnali premonitori',
  auraKinds: 'Tipi di aura',
};

export function BackupSettingsView({
  settings,
  dayEntries,
  attacks,
  medications,
  intakes,
  targetDb = db,
  onOpenRedFlags,
  onOpenMedications,
}: {
  settings: AppSettings;
  dayEntries: DayEntry[];
  attacks: Attack[];
  medications: Medication[];
  intakes: Intake[];
  targetDb?: typeof db;
  onOpenRedFlags: () => void;
  onOpenMedications: () => void;
}) {
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [pendingImport, setPendingImport] = useState<BackupPayload | null>(null);
  const [confirmReplaceImport, setConfirmReplaceImport] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [wipeStep, setWipeStep] = useState<0 | 1 | 2>(0);
  const [manageTagsKey, setManageTagsKey] = useState<TagListKey | null>(null);
  const [newTagText, setNewTagText] = useState('');
  const [pdfMonths, setPdfMonths] = useState<1 | 3 | 6>(3);
  const [editedQuestions, setEditedQuestions] = useState<string | null>(null);
  const questions = editedQuestions ?? settings.doctorQuestions ?? '';
  const saveQuestions = async () => {
    if (editedQuestions !== null) {
      await updateSettings({ doctorQuestions: editedQuestions }, targetDb);
    }
  };
  const [weatherLoading, setWeatherLoading] = useState(false);

  const shareOrDownloadBlob = async (filename: string, blob: Blob) => {
    const file = new File([blob], filename, { type: blob.type });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        // Senza «title»: iOS lo salverebbe come secondo file di testo.
        await navigator.share({ files: [file] });
        return true;
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return false;
        // Condivisione non riuscita: si passa allo scaricamento normale.
      }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    return true;
  };

  const handleGeneratePdf = async () => {
    await saveQuestions();
    const { generateDoctorReportPdf } = await import('../services/pdfReport');
    const blob = await generateDoctorReportPdf({
      months: pdfMonths,
      dayEntries,
      attacks,
      medications,
      intakes,
      settings,
      doctorQuestions: questions,
    });
    const stamp = toLocalDateKey(new Date());
    const ok = await shareOrDownloadBlob(`report-emicrania-${pdfMonths}m-${stamp}.pdf`, blob);
    setStatusMsg(ok ? 'Report PDF generato.' : 'Report non condiviso.');
  };

  const handleExportJson = async () => {
    const payload = await createBackupPayload(targetDb);
    const dateStamp = toLocalDateKey(new Date());
    const ok = await shareOrDownloadBlob(
      `diario-emicrania-backup-${dateStamp}.json`,
      new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    );
    if (ok) {
      await markBackupCompleted(targetDb);
      setStatusMsg('Backup JSON esportato.');
    } else {
      setStatusMsg('Backup annullato: nessuna copia salvata.');
    }
  };

  const handleExportCsv = async () => {
    const csv = await exportDaysCsv(targetDb);
    const dateStamp = toLocalDateKey(new Date());
    const ok = await shareOrDownloadBlob(
      `diario-emicrania-${dateStamp}.csv`,
      new Blob([csv], { type: 'text/csv;charset=utf-8' })
    );
    setStatusMsg(ok ? 'CSV per Excel esportato.' : 'Esportazione annullata.');
  };

  const handleFilePick = async (e: ChangeEvent<HTMLInputElement>) => {
    setImportError(null);
    setPendingImport(null);
    setConfirmReplaceImport(false);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const check = validateBackupPayload(parsed);
      if (!check.valid || !check.payload) {
        setImportError(check.error ?? 'File non valido.');
      } else {
        setPendingImport(check.payload);
      }
    } catch {
      setImportError('Impossibile leggere il file JSON.');
    }
    e.target.value = '';
  };

  const confirmImport = async (mode: 'merge' | 'replace') => {
    if (!pendingImport) return;
    try {
      await importBackupPayload(pendingImport, mode, targetDb);
    } catch {
      setImportError('Importazione non riuscita: i dati che avevi sono rimasti come prima.');
      return;
    }
    clearAllDrafts();
    setEditedQuestions(null);
    setPendingImport(null);
    setConfirmReplaceImport(false);
    setStatusMsg(
      mode === 'merge' ? 'Dati uniti con successo.' : 'Archivio sostituito con il backup.'
    );
  };

  const handleSyncWeather = async () => {
    setWeatherLoading(true);
    let nextSettings = settings;
    if (!nextSettings.weatherEnabled) {
      nextSettings = { ...nextSettings, weatherEnabled: true };
      await updateSettings({ weatherEnabled: true }, targetDb);
    }
    if (!nextSettings.weatherLocation) {
      try {
        const loc = await getRoundedBrowserLocation();
        nextSettings = { ...nextSettings, weatherLocation: loc };
        await updateSettings({ weatherLocation: loc }, targetDb);
      } catch (e) {
        setStatusMsg(e instanceof Error ? e.message : 'Posizione non concessa.');
        setWeatherLoading(false);
        return;
      }
    }
    const res = await syncMissingWeather(nextSettings, targetDb);
    setWeatherLoading(false);
    if (res.error) setStatusMsg(`Meteo: ${res.error}`);
    else setStatusMsg(`Meteo aggiornato (${res.updatedCount} giorni recuperati).`);
  };

  const toggleSetting = async (field: 'cycleEnabled' | 'weatherEnabled') => {
    await updateSettings({ [field]: !settings[field] }, targetDb);
  };

  const moveTag = async (key: TagListKey, idx: number, dir: -1 | 1) => {
    const list = [...settings.customLists[key]];
    const target = idx + dir;
    if (target < 0 || target >= list.length) return;
    [list[idx], list[target]] = [list[target], list[idx]];
    await updateSettings(
      { customLists: { ...settings.customLists, [key]: list } },
      targetDb
    );
  };

  const toggleTagHidden = async (key: TagListKey, idx: number) => {
    const list = settings.customLists[key].map((item, i) =>
      i === idx ? { ...item, hidden: !item.hidden } : item
    );
    await updateSettings(
      { customLists: { ...settings.customLists, [key]: list } },
      targetDb
    );
  };

  const addTag = async (key: TagListKey) => {
    const label = newTagText.trim();
    if (!label) return;
    const id = tagIdFromLabel(label);
    const list = settings.customLists[key];
    if (!list.some((x) => x.id === id)) {
      await updateSettings(
        {
          customLists: {
            ...settings.customLists,
            [key]: [...list, { id, label, hidden: false }],
          },
        },
        targetDb
      );
    }
    setNewTagText('');
  };

  return (
    <div className="space-y-6 pb-6">
      <h1 className="text-xl font-semibold text-zinc-100">Altro</h1>

      {statusMsg && (
        <div className="rounded-xl border border-slate-600 bg-slate-800/70 p-3 text-sm text-zinc-100">
          {statusMsg}
        </div>
      )}

      <button
        type="button"
        onClick={onOpenMedications}
        className="w-full min-h-[56px] rounded-xl border border-zinc-800 bg-[#13171d] px-4 flex items-center justify-between text-sm font-medium text-zinc-100"
      >
        <span>Farmaci (anagrafica e sollievo 2h)</span>
        <span className="text-zinc-400">{medications.filter((m) => !m.archived).length} in elenco →</span>
      </button>

      <section className="rounded-xl border border-zinc-800 bg-[#11151b] p-4 space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-400">
          Report PDF per il medico (max 3 pagine)
        </h2>
        <div className="grid grid-cols-3 gap-2">
          {([1, 3, 6] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setPdfMonths(m)}
              className={`min-h-[48px] rounded-lg border text-sm font-medium ${
                pdfMonths === m
                  ? 'border-slate-400 bg-slate-700 text-zinc-100'
                  : 'border-zinc-800 bg-[#13171d] text-zinc-300'
              }`}
            >
              {m} {m === 1 ? 'mese' : 'mesi'}
            </button>
          ))}
        </div>
        <textarea
          rows={3}
          value={questions}
          onChange={(e) => setEditedQuestions(e.target.value)}
          onBlur={() => void saveQuestions()}
          placeholder="Note e domande da portare alla visita neurologica..."
          className="w-full rounded-lg border border-zinc-800 bg-[#0b0d10] p-3 text-sm text-zinc-100"
        />
        <button
          type="button"
          onClick={handleGeneratePdf}
          className="min-h-[52px] w-full rounded-xl bg-slate-700 text-sm font-semibold text-zinc-100"
        >
          Genera e condividi PDF ({pdfMonths} {pdfMonths === 1 ? 'mese' : 'mesi'})
        </button>
      </section>

      <section className="rounded-xl border border-zinc-800 bg-[#11151b] p-4 space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-400">
          Backup e ripristino
        </h2>
        <p className="text-xs text-zinc-400 leading-relaxed">
          I dati sono legati all&apos;indirizzo dell&apos;app: esporta sempre prima di cambiare
          dominio, reinstallare o cambiare telefono.
        </p>

        <div className="grid grid-cols-1 gap-2">
          <button
            type="button"
            onClick={handleExportJson}
            className="min-h-[52px] w-full rounded-xl bg-slate-700 text-sm font-semibold text-zinc-100"
          >
            Esporta backup completo (JSON)
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="min-h-[48px] w-full rounded-xl border border-zinc-700 bg-[#13171d] text-sm text-zinc-200"
          >
            Esporta tabella per Excel (CSV)
          </button>
        </div>

        <label className="block pt-2">
          <span className="min-h-[48px] w-full rounded-xl border border-dashed border-zinc-700 bg-[#0b0d10] flex items-center justify-center text-sm text-zinc-300 cursor-pointer">
            Importa backup JSON...
          </span>
          <input type="file" accept=".json,application/json" onChange={handleFilePick} className="hidden" />
        </label>

        {importError && <p className="text-xs text-amber-300">{importError}</p>}

        {pendingImport && (
          <div className="rounded-xl border border-slate-600 bg-[#0b0d10] p-4 space-y-3">
            <p className="text-sm font-medium text-zinc-100">Anteprima backup valido</p>
            <ul className="text-xs text-zinc-300 space-y-1">
              <li>Esportato il: {new Date(pendingImport.exportedAt).toLocaleString('it-IT')}</li>
              <li>Giorni registrati: {pendingImport.data.dayEntries.length}</li>
              <li>Crisi registrate: {pendingImport.data.attacks.length}</li>
              <li>Farmaci presi: {pendingImport.data.intakes.length}</li>
            </ul>
            <p className="text-xs text-zinc-400">
              «Unisci» aggiunge ciò che manca e non cancella nulla. «Sostituisci» elimina ciò che c&apos;è
              ora.
            </p>
            {!confirmReplaceImport ? (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => confirmImport('merge')}
                  className="min-h-[48px] flex-1 rounded-lg bg-slate-700 text-xs font-semibold text-zinc-100"
                >
                  Unisci ai dati attuali
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReplaceImport(true)}
                  className="min-h-[48px] flex-1 rounded-lg border border-amber-800 bg-amber-950/40 text-xs font-semibold text-amber-200"
                >
                  Sostituisci tutto
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-xs text-amber-200">
                  Confermi di voler sovrascrivere i dati attuali con questo backup?
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmReplaceImport(false)}
                    className="min-h-[48px] flex-1 rounded-lg border border-zinc-700 text-xs text-zinc-200"
                  >
                    Annulla
                  </button>
                  <button
                    type="button"
                    onClick={() => confirmImport('replace')}
                    className="min-h-[48px] flex-1 rounded-lg bg-amber-900 text-xs font-semibold text-zinc-100"
                  >
                    Conferma sostituisci
                  </button>
                </div>
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                setPendingImport(null);
                setConfirmReplaceImport(false);
              }}
              className="min-h-[48px] w-full text-xs text-zinc-400"
            >
              Annulla importazione
            </button>
          </div>
        )}
      </section>

      <section className="rounded-xl border border-zinc-800 bg-[#11151b] p-4 space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-400">
          Ciclo e meteo
        </h2>
        <button
          type="button"
          onClick={() => toggleSetting('cycleEnabled')}
          className="min-h-[48px] w-full rounded-lg border border-zinc-800 bg-[#13171d] px-4 flex items-center justify-between text-sm text-zinc-200"
        >
          <span>Ciclo mestruale nel check-in serale</span>
          <span className="text-zinc-400">{settings.cycleEnabled ? 'Attivo' : 'Spento'}</span>
        </button>

        <button
          type="button"
          onClick={() => toggleSetting('weatherEnabled')}
          className="min-h-[48px] w-full rounded-lg border border-zinc-800 bg-[#13171d] px-4 flex items-center justify-between text-sm text-zinc-200"
        >
          <span>Meteo automatico (Open-Meteo)</span>
          <span className="text-zinc-400">{settings.weatherEnabled ? 'Attivo' : 'Spento'}</span>
        </button>

        {settings.weatherEnabled && (
          <div className="space-y-2 pt-1">
            <p className="text-xs text-zinc-400">
              Posizione arrotondata:{' '}
              {settings.weatherLocation
                ? `${settings.weatherLocation.lat}, ${settings.weatherLocation.lon}`
                : 'non ancora impostata'}
            </p>
            <button
              type="button"
              disabled={weatherLoading}
              onClick={handleSyncWeather}
              className="min-h-[48px] w-full rounded-lg border border-zinc-700 bg-[#13171d] text-xs font-medium text-zinc-200"
            >
              {weatherLoading ? 'Recupero meteo...' : 'Aggiorna meteo e recupera giorni mancanti'}
            </button>
          </div>
        )}
      </section>

      <section className="rounded-xl border border-zinc-800 bg-[#11151b] p-4 space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-400">
          Tag personalizzati (aggiungi, nascondi, riordina)
        </h2>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(LIST_LABELS) as TagListKey[]).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setManageTagsKey(manageTagsKey === key ? null : key)}
              className={`min-h-[48px] rounded-lg border px-3 text-xs ${
                manageTagsKey === key
                  ? 'border-slate-400 bg-slate-700 text-zinc-100'
                  : 'border-zinc-800 bg-[#13171d] text-zinc-300'
              }`}
            >
              {LIST_LABELS[key]}
            </button>
          ))}
        </div>

        {manageTagsKey && (
          <div className="space-y-3 pt-2 border-t border-zinc-800">
            <div className="flex gap-2">
              <input
                type="text"
                value={newTagText}
                onChange={(e) => setNewTagText(e.target.value)}
                placeholder={`Nuova voce in ${LIST_LABELS[manageTagsKey]}...`}
                className="min-h-[48px] flex-1 rounded-lg border border-zinc-800 bg-[#0b0d10] px-3 text-sm text-zinc-100"
              />
              <button
                type="button"
                onClick={() => addTag(manageTagsKey)}
                className="min-h-[48px] rounded-lg bg-slate-700 px-4 text-sm text-zinc-100"
              >
                Aggiungi
              </button>
            </div>

            <div className="space-y-2">
              {settings.customLists[manageTagsKey].map((item, idx) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-[#0d1015] px-3 py-2"
                >
                  <span
                    className={`text-sm ${
                      item.hidden ? 'line-through text-zinc-500' : 'text-zinc-200'
                    }`}
                  >
                    {item.label}
                  </span>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => moveTag(manageTagsKey, idx, -1)}
                      className="min-h-[48px] min-w-[48px] rounded border border-zinc-800 text-xs text-zinc-300"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      onClick={() => moveTag(manageTagsKey, idx, 1)}
                      className="min-h-[48px] min-w-[48px] rounded border border-zinc-800 text-xs text-zinc-300"
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleTagHidden(manageTagsKey, idx)}
                      className="min-h-[48px] rounded border border-zinc-800 px-3 text-xs text-zinc-300"
                    >
                      {item.hidden ? 'Mostra' : 'Nascondi'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      <section className="rounded-xl border border-zinc-800 bg-[#11151b] p-4 space-y-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-400">
          Informazioni mediche
        </h2>
        <p className="text-xs text-zinc-300 leading-relaxed">
          Con mal di testa frequenti conviene rivolgersi a un neurologo o a un centro cefalee senza
          aspettare di accumulare mesi di dati. Se hai l&apos;aura e usi contraccettivi con
          estrogeni, segnalalo al medico.
        </p>
        <button
          type="button"
          onClick={onOpenRedFlags}
          className="min-h-[48px] text-xs text-zinc-300 underline"
        >
          Apri segnali di allarme (112)
        </button>
      </section>

      <section className="rounded-xl border border-red-950/60 bg-[#140e10] p-4 space-y-3">
        <h2 className="text-sm font-semibold text-red-300">Zona pericolosa</h2>
        {wipeStep === 0 && (
          <button
            type="button"
            onClick={() => setWipeStep(1)}
            className="min-h-[48px] w-full rounded-lg border border-red-900/70 text-sm text-red-300"
          >
            Cancella tutti i dati
          </button>
        )}
        {wipeStep === 1 && (
          <div className="space-y-2">
            <p className="text-xs text-red-200">
              Conferma 1/2: questa azione elimina definitivamente giorni, crisi, farmaci e
              impostazioni dal dispositivo.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setWipeStep(0)}
                className="min-h-[48px] flex-1 rounded-lg border border-zinc-700 text-xs text-zinc-200"
              >
                Annulla
              </button>
              <button
                type="button"
                onClick={() => setWipeStep(2)}
                className="min-h-[48px] flex-1 rounded-lg bg-red-950 text-xs font-semibold text-red-200"
              >
                Prosegui
              </button>
            </div>
          </div>
        )}
        {wipeStep === 2 && (
          <div className="space-y-2">
            <p className="text-xs text-red-200 font-semibold">
              Conferma 2/2: tocca «Elimina definitivamente» per svuotare il database.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setWipeStep(0)}
                className="min-h-[48px] flex-1 rounded-lg border border-zinc-700 text-xs text-zinc-200"
              >
                Annulla
              </button>
              <button
                type="button"
                onClick={async () => {
                  await wipeAllData(targetDb);
                  clearAllDrafts();
                  setWipeStep(0);
                  setStatusMsg('Tutti i dati locali sono stati cancellati.');
                }}
                className="min-h-[48px] flex-1 rounded-lg bg-red-900 text-xs font-semibold text-zinc-100"
              >
                Elimina definitivamente
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
