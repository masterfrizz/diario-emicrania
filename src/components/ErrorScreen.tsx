import { Component, type ReactNode } from 'react';

export class ErrorScreen extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="min-h-screen bg-[#0b0d10] p-6 safe-top flex flex-col justify-center gap-4">
        <h1 className="text-lg font-semibold text-zinc-100">Qualcosa non ha funzionato</h1>
        <p className="text-sm text-zinc-300">
          I dati già salvati non sono stati cancellati. Riapri il diario; se succede ancora, non
          eliminare l&apos;app dalla schermata Home: perderesti i dati.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="min-h-[52px] rounded-xl bg-slate-700 text-sm font-semibold text-zinc-100"
        >
          Riapri
        </button>
      </div>
    );
  }
}
