import React, { useState } from 'react';
import { Lock, Unlock } from 'lucide-react';

interface LockScreenProps {
  pin: string;
  onUnlock: () => void;
}

export const LockScreen: React.FC<LockScreenProps> = ({ pin, onUnlock }) => {
  const [input, setInput] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pin || input === pin) {
      setError(null);
      onUnlock();
    } else {
      setError('PIN incorrecto.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Interfaz bloqueada"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/95 p-4 text-slate-100"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm space-y-4 rounded-xl border border-slate-800 bg-slate-900 p-6 shadow-2xl"
      >
        <div className="flex flex-col items-center gap-2 text-center">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-950 text-emerald-400">
            <Lock className="h-5 w-5" />
          </div>
          <h2 className="text-base font-semibold">Everlain bloqueado</h2>
          <p className="text-xs text-slate-400">
            Bloqueo visual de interfaz por privacidad. Nota: el bloqueo visual no sustituye el cifrado de disco del sistema operativo.
          </p>
        </div>

        {pin && (
          <input
            autoFocus
            type="password"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ingresa tu PIN local..."
            aria-label="PIN de desbloqueo"
            className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-center text-sm tracking-widest text-white"
          />
        )}

        {error && <p className="text-center text-xs text-rose-400">{error}</p>}

        <button
          type="submit"
          className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-emerald-600 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
        >
          <Unlock className="h-4 w-4" />
          Desbloquear interfaz
        </button>
      </form>
    </div>
  );
};
