import React from 'react';

export function RedFlagsModal({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#080a0d] p-5 safe-top safe-bottom overflow-y-auto">
      <div className="mx-auto w-full max-w-lg space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-semibold text-zinc-100">Segnali di allarme</h2>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[48px] rounded-xl border border-zinc-700 bg-zinc-900 px-4 text-sm font-medium text-zinc-200"
          >
            Chiudi
          </button>
        </div>

        <div className="rounded-xl border border-amber-900/60 bg-amber-950/25 p-4 space-y-3">
          <p className="text-base font-semibold text-amber-200">
            Chiama subito il 112 (o vai al Pronto Soccorso) in caso di:
          </p>
          <ul className="list-disc pl-5 space-y-1.5 text-sm text-zinc-200">
            <li>Mal di testa improvviso e violentissimo (a «colpo di tuono»).</li>
            <li>Debolezza o intorpidimento a un lato del viso o del corpo.</li>
            <li>Difficoltà a parlare o a vedere nuove o insolite.</li>
            <li>Confusione mentale o perdita di coscienza.</li>
            <li>Febbre con collo rigido.</li>
            <li>Dolore iniziato dopo un trauma alla testa.</li>
          </ul>
        </div>

        <div className="rounded-xl border border-zinc-800 bg-[#13171d] p-4 space-y-2">
          <p className="text-sm font-semibold text-zinc-200">
            Contatta presto il medico se:
          </p>
          <ul className="list-disc pl-5 space-y-1.5 text-sm text-zinc-300">
            <li>Il mal di testa cambia carattere o peggiora nettamente rispetto al solito.</li>
            <li>Compare un&apos;aura nuova oppure che dura più di un&apos;ora.</li>
          </ul>
        </div>

        <p className="text-xs text-zinc-400">
          Questa app è un diario personale: non fa diagnosi e non sostituisce il parere del medico o del neurologo.
        </p>
      </div>
    </div>
  );
}
