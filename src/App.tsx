import { Fragment, useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  clearDemoDatabase,
  db,
  demoDb,
  getOrCreateSettings,
  populateDemoDatabase,
  requestPersistentStorage,
  startCrisis,
  updateSettings,
} from './db/database';
import { addDays, toLocalDateKey } from './utils/dates';
import { syncMissingWeather } from './services/weather';
import { FirstRun } from './components/FirstRun';
import { TodayView } from './components/TodayView';
import { CrisisMode } from './components/CrisisMode';
import { CalendarView } from './components/CalendarView';
import { AnalysisView } from './components/AnalysisView';
import { BackupSettingsView } from './components/BackupSettingsView';
import { MedicationsView } from './components/MedicationsView';
import { RedFlagsModal } from './components/RedFlagsModal';

type Tab = 'oggi' | 'calendario' | 'analisi' | 'altro';

export function App() {
  const [tab, setTab] = useState<Tab>('oggi');
  const [demoMode, setDemoMode] = useState(false);
  const [activeCrisisId, setActiveCrisisId] = useState<string | null>(null);
  const [showRedFlags, setShowRedFlags] = useState(false);
  const [showMedications, setShowMedications] = useState(false);

  const [todayKey, setTodayKey] = useState(() => toLocalDateKey(new Date()));
  const [initError, setInitError] = useState<unknown>(null);

  const activeDb = demoMode ? demoDb : db;

  // L'app resta aperta per giorni: al ritorno in primo piano «oggi» va ricalcolato,
  // altrimenti la notte di oggi finirebbe scritta sulla giornata di ieri.
  useEffect(() => {
    const refresh = () => setTodayKey(toLocalDateKey(new Date()));
    const timer = window.setInterval(refresh, 30000);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    window.addEventListener('pageshow', refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('pageshow', refresh);
    };
  }, []);

  useEffect(() => {
    void (async () => {
      const s = await getOrCreateSettings(db);
      await requestPersistentStorage();
      if (s.onboardingDone && s.weatherEnabled && navigator.onLine) {
        await syncMissingWeather(s);
      }
    })().catch(setInitError);

    const onOnline = async () => {
      const s = await db.settings.get('main');
      if (s?.onboardingDone && s.weatherEnabled) {
        await syncMissingWeather(s);
      }
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, []);

  const settings = useLiveQuery(() => activeDb.settings.get('main'), [demoMode]);
  const dayEntries = useLiveQuery(() => activeDb.dayEntries.toArray(), [demoMode]) ?? [];
  const attacks = useLiveQuery(() => activeDb.attacks.toArray(), [demoMode]) ?? [];
  const medications = useLiveQuery(() => activeDb.medications.toArray(), [demoMode]) ?? [];
  const intakes = useLiveQuery(() => activeDb.intakes.toArray(), [demoMode]) ?? [];

  const handleToggleDemo = async () => {
    if (!demoMode) {
      await populateDemoDatabase();
      setActiveCrisisId(null);
      setShowMedications(false);
      setDemoMode(true);
    } else {
      await clearDemoDatabase();
      setActiveCrisisId(null);
      setShowMedications(false);
      setDemoMode(false);
    }
  };

  const yesterdayKey = addDays(todayKey, -1);
  const todayEntry = dayEntries.find((d) => d.date === todayKey);
  const yesterdayEntry = dayEntries.find((d) => d.date === yesterdayKey);

  const openAttack = attacks.find((a) => !a.end);
  const crisisToRender = activeCrisisId
    ? attacks.find((a) => a.id === activeCrisisId)
    : undefined;

  if (initError) throw initError;

  if (!settings) {
    return (
      <div className="min-h-screen bg-[#0b0d10] flex items-center justify-center text-sm text-zinc-400">
        Caricamento diario...
      </div>
    );
  }

  if (!demoMode && !settings.onboardingDone) {
    return (
      <FirstRun
        onComplete={async ({ cycleEnabled, weatherEnabled }) => {
          const updated = {
            ...settings,
            onboardingDone: true,
            cycleEnabled,
            weatherEnabled,
          };
          await updateSettings({ onboardingDone: true, cycleEnabled, weatherEnabled });
          if (weatherEnabled && navigator.onLine) {
            void syncMissingWeather(updated);
          }
        }}
      />
    );
  }

  const handleStartCrisis = async () => {
    // Una crisi vera non deve mai finire nella demo, che si svuota all'uscita.
    if (demoMode) await handleToggleDemo();
    setActiveCrisisId(await startCrisis(db));
  };

  return (
    <div className="min-h-screen bg-[#0b0d10] text-zinc-200 flex flex-col">
      <main className="flex-1 mx-auto w-full max-w-md px-4 pt-4 pb-28 safe-top">
        {demoMode && (
          <div className="mb-4 rounded-xl border border-slate-600 bg-slate-900/70 p-3 flex items-center justify-between gap-2">
            <span className="text-xs text-zinc-200">
              Modalità demo attiva (database separato, 90 giorni finti)
            </span>
            <button
              type="button"
              onClick={handleToggleDemo}
              className="min-h-[48px] rounded-lg border border-zinc-600 bg-[#0b0d10] px-3 text-xs font-medium text-zinc-100"
            >
              Esci
            </button>
          </div>
        )}

        <Fragment key={demoMode ? 'demo' : 'diario'}>
        {showMedications ? (
          <MedicationsView
            medications={medications}
            intakes={intakes}
            targetDb={activeDb}
            onClose={() => setShowMedications(false)}
          />
        ) : (
          <>
            {tab === 'oggi' && (
              <TodayView
                todayKey={todayKey}
                dayEntries={dayEntries}
                todayEntry={todayEntry}
                yesterdayEntry={yesterdayEntry}
                openAttack={openAttack}
                medications={medications}
                intakes={intakes}
                settings={settings}
                targetDb={activeDb}
                onStartCrisis={handleStartCrisis}
                onOpenCrisis={(a) => setActiveCrisisId(a.id)}
                onOpenRedFlags={() => setShowRedFlags(true)}
                onGoToBackup={() => setTab('altro')}
                onOpenMedications={() => setShowMedications(true)}
              />
            )}

            {tab === 'calendario' && (
              <CalendarView
                dayEntries={dayEntries}
                attacks={attacks}
                medications={medications}
                intakes={intakes}
                settings={settings}
                targetDb={activeDb}
                onOpenCrisis={(a) => setActiveCrisisId(a.id)}
              />
            )}

            {tab === 'analisi' && (
              <AnalysisView
                dayEntries={dayEntries}
                attacks={attacks}
                medications={medications}
                intakes={intakes}
                settings={settings}
                demoMode={demoMode}
                onToggleDemo={handleToggleDemo}
              />
            )}

            {tab === 'altro' && (
              <BackupSettingsView
                settings={settings}
                dayEntries={dayEntries}
                attacks={attacks}
                medications={medications}
                intakes={intakes}
                targetDb={activeDb}
                onOpenRedFlags={() => setShowRedFlags(true)}
                onOpenMedications={() => setShowMedications(true)}
              />
            )}
          </>
        )}
        </Fragment>
      </main>

      <nav className="fixed bottom-0 inset-x-0 z-30 border-t border-zinc-800 bg-[#0d1015]/95 safe-bottom">
        <div className="mx-auto max-w-md grid grid-cols-4">
          {(
            [
              ['oggi', 'Oggi'],
              ['calendario', 'Calendario'],
              ['analisi', 'Analisi'],
              ['altro', 'Altro'],
            ] as const
          ).map(([id, label]) => {
            const active = !showMedications && tab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setShowMedications(false);
                  setTab(id);
                }}
                className={`min-h-[56px] text-xs font-medium flex items-center justify-center ${
                  active ? 'text-zinc-100 bg-zinc-900/70' : 'text-zinc-400'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </nav>

      {crisisToRender && (
        <CrisisMode
          key={crisisToRender.id}
          attack={crisisToRender}
          settings={settings}
          medications={medications}
          intakes={intakes}
          targetDb={activeDb}
          onClose={() => setActiveCrisisId(null)}
          onOpenRedFlags={() => setShowRedFlags(true)}
          onOpenMedsManager={() => {
            setActiveCrisisId(null);
            setShowMedications(true);
          }}
        />
      )}

      {showRedFlags && <RedFlagsModal onClose={() => setShowRedFlags(false)} />}
    </div>
  );
}

export default App;
