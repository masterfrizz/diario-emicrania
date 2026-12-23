import { useEffect, useState } from 'react';

const PREFIX = 'bozza:';

function read<T>(key: string): T | undefined {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw ? (JSON.parse(raw) as T) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Stato di un modulo che sopravvive a un cambio di scheda o alla chiusura improvvisa dell'app.
 * La bozza resta fuori dal diario finché non si preme Salva.
 */
export function useDraft<T>(key: string, initial: T) {
  const [start] = useState(() => {
    const saved = read<T>(key);
    return { value: saved ?? initial, restored: saved !== undefined };
  });
  const [value, setValue] = useState<T>(start.value);

  useEffect(() => {
    if (value === start.value) return;
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(value));
    } catch {
      // Spazio esaurito: il modulo continua a funzionare, solo senza bozza.
    }
  }, [key, value, start]);

  const clearDraft = () => {
    try {
      localStorage.removeItem(PREFIX + key);
    } catch {
      // Niente da fare.
    }
  };

  return { value, setValue, restored: start.restored, clearDraft };
}

export function clearAllDrafts(): void {
  try {
    Object.keys(localStorage)
      .filter((k) => k.startsWith(PREFIX))
      .forEach((k) => localStorage.removeItem(k));
  } catch {
    // Niente da fare.
  }
}
