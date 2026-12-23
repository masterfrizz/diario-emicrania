import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  AppSettings,
  Attack,
  DayEntry,
  Intake,
  Medication,
} from '../types/diary';
import { computeCorrelations } from '../analysis/correlations';
import { compute30DayCounters, computeMonthlyBreakdown } from '../analysis/counters';

export function AnalysisView({
  dayEntries,
  attacks,
  medications,
  intakes,
  settings,
  demoMode,
  onToggleDemo,
}: {
  dayEntries: DayEntry[];
  attacks: Attack[];
  medications: Medication[];
  intakes: Intake[];
  settings: AppSettings;
  demoMode: boolean;
  onToggleDemo: () => void;
}) {
  const foodLabels = useMemo(
    () => Object.fromEntries(settings.customLists.foodTags.map((i) => [i.id, i.label])),
    [settings.customLists.foodTags]
  );
  const envLabels = useMemo(
    () => Object.fromEntries(settings.customLists.environment.map((i) => [i.id, i.label])),
    [settings.customLists.environment]
  );

  const counters = useMemo(
    () => compute30DayCounters(attacks, medications, intakes),
    [attacks, medications, intakes]
  );

  const monthlyChartData = useMemo(
    () => computeMonthlyBreakdown(dayEntries, attacks, intakes, medications, 4),
    [dayEntries, attacks, intakes, medications]
  );

  const summary = useMemo(
    () => computeCorrelations(dayEntries, attacks, foodLabels, envLabels),
    [dayEntries, attacks, foodLabels, envLabels]
  );

  const linked = summary.results.filter((r) => r.strength !== 'nessun indizio');
  const unlinked = summary.results.filter((r) => r.strength === 'nessun indizio');

  return (
    <div className="space-y-6 pb-6">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-semibold text-zinc-100">Analisi</h1>
        <button
          type="button"
          onClick={onToggleDemo}
          className={`min-h-[48px] rounded-xl border px-3 text-xs font-medium ${
            demoMode
              ? 'border-slate-400 bg-slate-700 text-zinc-100'
              : 'border-zinc-800 bg-[#13171d] text-zinc-300'
          }`}
        >
          {demoMode ? 'Esci da demo 90 gg' : 'Modalità demo 90 gg'}
        </button>
      </div>

      {/* CONTATORI SEMPRE VISIBILI (ULTIMI 30 GIORNI) */}
      <section className="rounded-xl border border-zinc-800 bg-[#11151b] p-4 space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-400">
          Ultimi 30 giorni
        </h2>
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-lg border border-zinc-800 bg-[#0d1015] p-3">
            <div className="text-2xl font-semibold text-zinc-100">{counters.headacheDays}</div>
            <div className="text-xs text-zinc-400">Giorni con mal di testa</div>
          </div>
          <div className="rounded-lg border border-zinc-800 bg-[#0d1015] p-3">
            <div className="text-2xl font-semibold text-zinc-100">
              {counters.migraineFeatureDays}
            </div>
            <div className="text-xs text-zinc-400">Con caratteri di emicrania</div>
          </div>
        </div>

        {counters.chronicPattern3Months && (
          <div className="rounded-lg border border-amber-900/60 bg-amber-950/25 p-3 text-xs text-amber-200 leading-relaxed">
            Negli ultimi mesi risultano almeno 15 giorni di mal di testa al mese (di cui 8 con
            caratteristiche di emicrania) per oltre 3 mesi: è un dato utile da portare al medico
            (non è una diagnosi).
          </div>
        )}

        <div className="space-y-1.5 pt-1">
          <p className="text-xs font-medium text-zinc-300">
            Giorni con farmaci al bisogno (ultimi 30 gg)
          </p>
          {counters.acuteDaysByClass.length === 0 ? (
            <p className="text-xs text-zinc-400">Nessun farmaco al bisogno registrato.</p>
          ) : (
            counters.acuteDaysByClass.map((c) => (
              <div
                key={c.medClass}
                className="flex items-center justify-between text-xs text-zinc-300"
              >
                <span className="capitalize">{c.medClass}</span>
                <span>
                  <strong>{c.daysCount}</strong> gg (soglia {c.limit3m}/mese oltre 3 mesi)
                </span>
              </div>
            ))
          )}
          {counters.mixedAcuteClassesDays > 0 && (
            <div className="flex items-center justify-between text-xs text-zinc-300">
              <span>Tutte le classi insieme</span>
              <span>
                <strong>{counters.mixedAcuteClassesDays}</strong> gg (soglia 10/mese oltre 3 mesi)
              </span>
            </div>
          )}
          {counters.anyOveruseWarning && (
            <p className="text-xs text-amber-200 bg-amber-950/30 border border-amber-900/50 rounded-lg p-2.5 mt-2">
              Frequenza elevata di farmaci al bisogno (raggiunta soglia di attenzione a 8 o 12
              giorni): «Parlane con il medico. Non cambiare terapia da sola».
            </p>
          )}
        </div>

        {counters.efficacyByMed.length > 0 && (
          <div className="space-y-1.5 pt-2 border-t border-zinc-800">
            <p className="text-xs font-medium text-zinc-300">Efficacia farmaci a 2 ore</p>
            {counters.efficacyByMed.map((e) => (
              <div
                key={e.medicationId}
                className="flex items-center justify-between text-xs text-zinc-300"
              >
                <span>{e.name}</span>
                <span>
                  {e.efficacyPct}% con sollievo ({e.reliefCount}/{e.totalRated} casi)
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* ANDAMENTO ULTIMI 4 MESI (NESSUNA ANIMAZIONE) */}
      <section className="rounded-xl border border-zinc-800 bg-[#11151b] p-4 space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-400">
          Andamento mensile
        </h2>
        <div className="h-44 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={monthlyChartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#232933" />
              <XAxis dataKey="label" stroke="#9ca3af" fontSize={11} />
              <YAxis stroke="#9ca3af" fontSize={11} allowDecimals={false} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0b0d10',
                  borderColor: '#334155',
                  fontSize: '12px',
                  color: '#e5e7eb',
                }}
              />
              <Bar
                dataKey="headacheDays"
                name="Gg mal di testa"
                fill="#64748b"
                isAnimationActive={false}
              />
              <Bar
                dataKey="acuteMedDays"
                name="Gg farmaci acuti"
                fill="#475569"
                isAnimationActive={false}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* CORRELAZIONI */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-zinc-100">Possibili fattori</h2>

        {!summary.ready ? (
          <div className="rounded-xl border border-zinc-800 bg-[#13171d] p-4 space-y-2">
            <p className="text-sm font-medium text-zinc-200">
              Dati ancora insufficienti per confrontare i fattori
            </p>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Servono almeno {summary.requiredDays} giorni compilati e {summary.requiredAttacks}{' '}
              inizi di crisi (con almeno 5 giorni con il fattore e 5 senza).
            </p>
            <div className="pt-1 text-xs text-zinc-300 space-y-1">
              <div>
                Giorni compilati: <strong>{summary.compiledDays}</strong> / {summary.requiredDays}
              </div>
              <div>
                Inizi di crisi: <strong>{summary.attackStartDays}</strong> /{' '}
                {summary.requiredAttacks}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="rounded-xl border border-zinc-800 bg-[#11151b] p-3 text-xs text-zinc-400 leading-relaxed">
              L&apos;app mostra <strong>indizi, non cause</strong>. Provando molti fattori alcuni
              risultano per caso (correzione di Benjamini-Hochberg sul test esatto di Fisher).
            </div>

            {linked.length === 0 ? (
              <p className="text-sm text-zinc-400">
                Nessun fattore mostra al momento una differenza rilevante rispetto agli altri giorni.
              </p>
            ) : (
              linked.map((r) => (
                <div
                  key={`${r.factorId}-${r.lagDays}`}
                  className="rounded-xl border border-zinc-800 bg-[#13171d] p-4 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-zinc-400">{r.category}</span>
                    <span className="rounded-md bg-slate-800 px-2 py-0.5 text-xs font-medium text-slate-200 capitalize">
                      {r.strength}
                    </span>
                  </div>
                  <p className="text-sm text-zinc-100 leading-snug">{r.summaryText}</p>
                  <p className="text-xs text-zinc-400">
                    Conteggi 2×2: con fattore {r.contingencyCounts.a} crisi /{' '}
                    {r.contingencyCounts.b} no · senza fattore {r.contingencyCounts.c} crisi /{' '}
                    {r.contingencyCounts.d} no (p={r.pValue.toFixed(3)})
                  </p>
                  {r.possiblePremonitory && (
                    <p className="text-xs text-amber-200/90 bg-amber-950/30 border border-amber-900/50 rounded-lg p-2">
                      Cautela premonitore: voglia di cioccolato, irritabilità o stanchezza nelle 24
                      ore prima possono essere l&apos;inizio della crisi e non la causa.
                    </p>
                  )}
                </div>
              ))
            )}

            {/* Esito secondario: intensità massima giornaliera */}
            {summary.intensityResults.length > 0 && (
              <div className="rounded-xl border border-zinc-800 bg-[#11151b] p-4 space-y-2">
                <h3 className="text-sm font-medium text-zinc-200">
                  Intensità media giornaliera (utile se il dolore è quasi quotidiano)
                </h3>
                {summary.intensityResults.slice(0, 5).map((ir) => (
                  <p key={`int-${ir.factorId}-${ir.lagDays}`} className="text-xs text-zinc-300">
                    • {ir.summaryText}
                  </p>
                ))}
              </div>
            )}

            {unlinked.length > 0 && (
              <details className="rounded-xl border border-zinc-800 bg-[#11151b] p-4">
                <summary className="min-h-[48px] flex items-center cursor-pointer text-sm font-medium text-zinc-300">
                  Fattori che non sembrano collegati ({unlinked.length})
                </summary>
                <div className="mt-2 space-y-2">
                  {unlinked.map((r) => (
                    <p key={`${r.factorId}-${r.lagDays}`} className="text-xs text-zinc-400">
                      {r.summaryText} (2×2: {r.contingencyCounts.a}/{r.contingencyCounts.b} vs{' '}
                      {r.contingencyCounts.c}/{r.contingencyCounts.d})
                    </p>
                  ))}
                </div>
              </details>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
