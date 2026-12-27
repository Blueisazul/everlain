import React, { useState } from 'react';
import { KeyRound, Lock, Unlock } from 'lucide-react';

export interface StoredPinRecord {
  salt: string;
  hash: string;
}

export async function hashLocalPin(pin: string, salt: string): Promise<string> {
  const input = `${salt}:${pin}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const bytes = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Deterministic fallback for environments without Web Crypto subtle
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export async function createPinRecord(pin: string): Promise<StoredPinRecord> {
  const salt =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const hash = await hashLocalPin(pin, salt);
  return { salt, hash };
}

export async function verifyPinRecord(
  pin: string,
  record: StoredPinRecord
): Promise<boolean> {
  const candidate = await hashLocalPin(pin, record.salt);
  return candidate === record.hash;
}

interface LockScreenProps {
  pinRecord: StoredPinRecord | null;
  onSetPinRecord: (record: StoredPinRecord | null) => void;
  onUnlock: () => void;
}

export const LockScreen: React.FC<LockScreenProps> = ({
  pinRecord,
  onSetPinRecord,
  onUnlock,
}) => {
  const [input, setInput] = useState('');
  const [newPin, setNewPin] = useState('');
  const [configuringPin, setConfiguringPin] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinRecord) {
      setError(null);
      onUnlock();
      return;
    }
    const ok = await verifyPinRecord(input, pinRecord);
    if (ok) {
      setError(null);
      setInput('');
      onUnlock();
    } else {
      setError('PIN incorrecto.');
    }
  };

  const handleConfigurePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPin.trim().length < 4) {
      setError('El PIN debe tener al menos 4 caracteres.');
      return;
    }
    const rec = await createPinRecord(newPin.trim());
    onSetPinRecord(rec);
    setNewPin('');
    setConfiguringPin(false);
    setError(null);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Interfaz bloqueada"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/95 p-4 text-slate-100"
    >
      <div className="w-full max-w-sm space-y-4 rounded-xl border border-slate-800 bg-slate-900 p-6 shadow-2xl">
        <div className="flex flex-col items-center gap-2 text-center">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-950 text-emerald-400">
            <Lock className="h-5 w-5" />
          </div>
          <h2 className="text-base font-semibold">Everlain bloqueado</h2>
          <p className="text-xs text-slate-400">
            Bloqueo visual de interfaz por privacidad. Nota: el bloqueo visual no sustituye el cifrado de disco del sistema operativo.
          </p>
        </div>

        {configuringPin ? (
          <form onSubmit={(e) => void handleConfigurePin(e)} className="space-y-3">
            <input
              autoFocus
              type="password"
              value={newPin}
              onChange={(e) => setNewPin(e.target.value)}
              placeholder="Nuevo PIN local (mín. 4 caracteres)..."
              aria-label="Nuevo PIN local"
              className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-center text-sm tracking-widest text-white"
            />
            {error && (
              <p role="alert" className="text-center text-xs text-rose-400">
                {error}
              </p>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setConfiguringPin(false);
                  setError(null);
                }}
                className="flex-1 rounded-md border border-slate-700 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="flex-1 rounded-md bg-emerald-600 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                Guardar PIN
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
            {pinRecord && (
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

            {error && (
              <p role="alert" className="text-center text-xs text-rose-400">
                {error}
              </p>
            )}

            <button
              type="submit"
              className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-emerald-600 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <Unlock className="h-4 w-4" />
              Desbloquear interfaz
            </button>

            {!pinRecord && (
              <button
                type="button"
                onClick={() => setConfiguringPin(true)}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-700 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
              >
                <KeyRound className="h-3.5 w-3.5" />
                Configurar PIN local
              </button>
            )}
          </form>
        )}
      </div>
    </div>
  );
};
