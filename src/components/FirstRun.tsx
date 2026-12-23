import { useState } from 'react';

export function FirstRun({
  onComplete,
}: {
  onComplete: (opts: { cycleEnabled: boolean; weatherEnabled: boolean }) => void;
}) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [cycleEnabled, setCycleEnabled] = useState(false);
  const [weatherEnabled, setWeatherEnabled] = useState(false);
  const inSafariTab =
    /iPhone|iPad/.test(navigator.userAgent) &&
    !window.matchMedia('(display-mode: standalone)').matches &&
    (navigator as Navigator & { standalone?: boolean }).standalone !== true;

  return (
    <div className="min-h-screen bg-[#0b0d10] p-6 safe-top safe-bottom flex flex-col justify-between">
      <div className="mx-auto w-full max-w-md space-y-6 pt-6">
        {inSafariTab && (
          <div className="rounded-xl border border-amber-900/60 bg-amber-950/25 p-4 text-sm leading-relaxed text-amber-200">
            <strong>Prima installa l&apos;app.</strong> Tocca Condividi in Safari, poi «Aggiungi alla
            schermata Home», e apri il diario dall&apos;icona. Ciò che scrivi qui in Safari non passa
            all&apos;app installata.
          </div>
        )}

        <p className="text-xs text-zinc-400">Schermata {step} di 3</p>

        {step === 1 && (
          <div className="space-y-4">
            <h1 className="text-2xl font-semibold text-zinc-100">Diario Cefalea ed Emicrania</h1>
            <p className="text-sm leading-relaxed text-zinc-300">
              Ti aiuta a registrare le crisi in pochi secondi, annotare sonno, stress, pasti e abitudini
              anche nei giorni senza dolore, e preparare la visita neurologica.
            </p>
            <p className="text-sm leading-relaxed text-zinc-400">
              Non fa diagnosi e non consiglia farmaci o dosi. Nessun campo è obbligatorio oltre a data e ora.
            </p>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <h1 className="text-2xl font-semibold text-zinc-100">I tuoi dati restano solo qui</h1>
            <p className="text-sm leading-relaxed text-zinc-300">
              Tutto viene salvato localmente sul tuo iPhone. Nessun account, nessuna pubblicità,
              nessun tracciamento.
            </p>
            <p className="text-sm leading-relaxed text-zinc-400">
              Ricorda di installare l&apos;app sulla schermata Home (Condividi → Aggiungi a Home) e di
              esportare regolarmente un backup in File o iCloud Drive.
            </p>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <h1 className="text-2xl font-semibold text-zinc-100">Moduli facoltativi</h1>
            <p className="text-sm text-zinc-300">
              Puoi attivarli o disattivarli in qualunque momento da Altro.
            </p>
            <div className="space-y-3 pt-2">
              <button
                type="button"
                onClick={() => setCycleEnabled((v) => !v)}
                className={`w-full min-h-[56px] rounded-xl border p-4 text-left flex items-center justify-between ${
                  cycleEnabled
                    ? 'border-slate-400 bg-slate-800/70 text-zinc-100'
                    : 'border-zinc-800 bg-[#13171d] text-zinc-300'
                }`}
              >
                <div>
                  <div className="text-sm font-medium">Ciclo mestruale</div>
                  <div className="text-xs text-zinc-400">Flusso, giorno del ciclo, contraccezione</div>
                </div>
                <span className="text-sm">{cycleEnabled ? 'Attivo' : 'Spento'}</span>
              </button>

              <button
                type="button"
                onClick={() => setWeatherEnabled((v) => !v)}
                className={`w-full min-h-[56px] rounded-xl border p-4 text-left flex items-center justify-between ${
                  weatherEnabled
                    ? 'border-slate-400 bg-slate-800/70 text-zinc-100'
                    : 'border-zinc-800 bg-[#13171d] text-zinc-300'
                }`}
              >
                <div>
                  <div className="text-sm font-medium">Meteo automatico (Open-Meteo)</div>
                  <div className="text-xs text-zinc-400">
                    Unica chiamata esterna opzionale, senza chiave
                  </div>
                </div>
                <span className="text-sm">{weatherEnabled ? 'Attivo' : 'Spento'}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="mx-auto w-full max-w-md flex gap-3 pb-4">
        {step > 1 && (
          <button
            type="button"
            onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
            className="min-h-[52px] flex-1 rounded-xl border border-zinc-800 bg-[#13171d] text-sm font-medium text-zinc-300"
          >
            Indietro
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            if (step < 3) setStep((s) => (s === 1 ? 2 : 3));
            else onComplete({ cycleEnabled, weatherEnabled });
          }}
          className="min-h-[52px] flex-1 rounded-xl bg-slate-700 text-sm font-semibold text-zinc-100"
        >
          {step < 3 ? 'Continua' : 'Inizia'}
        </button>
      </div>
    </div>
  );
}
