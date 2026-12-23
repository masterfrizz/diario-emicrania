import { useState } from 'react';

export function NullableScale({
  label,
  min,
  max,
  value,
  onChange,
  hint,
}: {
  label: string;
  min: number;
  max: number;
  value: number | undefined;
  onChange: (next: number | undefined) => void;
  hint?: string;
}) {
  const nums: number[] = [];
  for (let i = min; i <= max; i++) nums.push(i);

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-medium text-zinc-200">{label}</span>
        <span className="text-xs text-zinc-400">
          {value === undefined ? 'Non registrato' : `${value}/${max}`}
        </span>
      </div>
      {hint && <p className="text-xs text-zinc-400">{hint}</p>}
      <div className="flex flex-wrap gap-1.5">
        {nums.map((n) => {
          const active = value === n;
          return (
            <button
              key={n}
              type="button"
              onClick={() => onChange(active ? undefined : n)}
              className={`min-h-[48px] min-w-[48px] flex-1 rounded-lg border text-base font-medium ${
                active
                  ? 'border-slate-400 bg-slate-700 text-zinc-100'
                  : 'border-zinc-800 bg-[#13171d] text-zinc-300'
              }`}
            >
              {n}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function TriStateToggle({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean | undefined;
  onChange: (next: boolean | undefined) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-1">
      <span className="text-sm text-zinc-200">{label}</span>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => onChange(value === true ? undefined : true)}
          className={`min-h-[48px] min-w-[60px] rounded-lg border px-3 text-sm font-medium ${
            value === true
              ? 'border-slate-400 bg-slate-700 text-zinc-100'
              : 'border-zinc-800 bg-[#13171d] text-zinc-400'
          }`}
        >
          Sì
        </button>
        <button
          type="button"
          onClick={() => onChange(value === false ? undefined : false)}
          className={`min-h-[48px] min-w-[60px] rounded-lg border px-3 text-sm font-medium ${
            value === false
              ? 'border-slate-400 bg-slate-700 text-zinc-100'
              : 'border-zinc-800 bg-[#13171d] text-zinc-400'
          }`}
        >
          No
        </button>
      </div>
    </div>
  );
}

/** Mostra subito ciò che si scrive, senza aspettare il database (che farebbe perdere lettere). */
export function LiveInput({
  initial,
  onCommit,
  ...rest
}: {
  initial: string;
  onCommit: (value: string) => void;
  type?: 'text' | 'number';
  inputMode?: 'text' | 'numeric';
  placeholder?: string;
  className?: string;
  'aria-label'?: string;
}) {
  const [text, setText] = useState(initial);
  return (
    <input
      {...rest}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        onCommit(e.target.value);
      }}
    />
  );
}

export function FormNotice({ restored, saveError }: { restored: boolean; saveError: boolean }) {
  if (saveError) {
    return (
      <p role="alert" className="text-sm text-amber-200">
        Salvataggio non riuscito. Ciò che hai scritto è ancora qui: riprova tra poco.
      </p>
    );
  }
  if (restored) {
    return <p className="text-xs text-zinc-400">Ripresa la bozza che non avevi ancora salvato.</p>;
  }
  return null;
}
