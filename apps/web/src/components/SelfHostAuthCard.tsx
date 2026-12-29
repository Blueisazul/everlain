import React, { useState } from 'react';
import { Check, Lock, LogOut, RefreshCw, Server, User } from 'lucide-react';
import type { DeviceMode } from '@everlain/core';
import type { AuthUser, EverlainAuthClient } from '../auth/authClient';

interface SelfHostAuthCardProps {
  authClient: EverlainAuthClient;
  user: AuthUser | null;
  deviceMode: DeviceMode;
  isOnline: boolean;
  onAuthUpdated: (nextUser: AuthUser | null) => void;
  onSyncNow: () => void;
}

/**
 * Pure ID + Password authentication card rendered ONLY when Everlain detects
 * a live self-hosted Everlain API server on the same origin (zero PATs, zero portable codes).
 */
export const SelfHostAuthCard: React.FC<SelfHostAuthCardProps> = ({
  authClient,
  user,
  deviceMode,
  isOnline,
  onAuthUpdated,
  onSyncNow,
}) => {
  const [identifier, setIdentifier] = useState('Santi');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await authClient.signIn({
        email: identifier.trim(),
        password,
        deviceMode,
      });
      setPassword('');
      onAuthUpdated(res.user);
      setNotice(`Sesión iniciada como ${res.user?.name ?? identifier.trim()}. Sincronizando tus notas...`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Credenciales inválidas.');
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    setBusy(true);
    try {
      await authClient.signOut();
      onAuthUpdated(null);
      setNotice('Sesión cerrada correctamente en el servidor.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3 rounded-lg border border-emerald-200 bg-emerald-50/40 p-3.5 text-xs dark:border-emerald-900 dark:bg-emerald-950/30">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Server className="h-4 w-4 text-emerald-600" />
          <div>
            <div className="font-semibold text-slate-900 dark:text-slate-100">
              Servidor Propio Everlain (ID + Contraseña)
            </div>
            <div className="text-[11px] text-slate-500">
              Inicia sesión desde cualquier dispositivo solo con tu usuario y contraseña. Sin tokens ni códigos portátiles.
            </div>
          </div>
        </div>
        <span
          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
            user
              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200'
              : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
          }`}
        >
          {user ? 'Conectado' : 'Sin sesión'}
        </span>
      </div>

      {user ? (
        <div className="space-y-2.5 border-t border-emerald-200/60 pt-2.5 dark:border-emerald-900/60">
          <div className="flex items-center gap-2 text-emerald-900 dark:text-emerald-200">
            <Check className="h-3.5 w-3.5" />
            <span>
              Sesión activa: <strong>{user.name}</strong> ({user.email})
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!isOnline || busy}
              onClick={onSyncNow}
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Sincronizar ahora
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleLogout()}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <LogOut className="h-3.5 w-3.5" />
              Cerrar sesión
            </button>
          </div>
        </div>
      ) : (
        <form
          onSubmit={(e) => void handleLogin(e)}
          className="space-y-2.5 border-t border-emerald-200/60 pt-2.5 dark:border-emerald-900/60"
        >
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">
              <span className="inline-flex items-center gap-1">
                <User className="h-3 w-3" /> ID de usuario
              </span>
              <input
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="Santi"
                className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </label>
            <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">
              <span className="inline-flex items-center gap-1">
                <Lock className="h-3 w-3" /> Contraseña
              </span>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Tu contraseña"
                className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </label>
          </div>
          <button
            type="submit"
            disabled={busy || !isOnline}
            className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
          >
            Iniciar sesión
          </button>
        </form>
      )}

      {notice && (
        <p className="rounded bg-emerald-100/80 p-2 text-[11px] text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded bg-rose-50 p-2 text-[11px] text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
          {error}
        </p>
      )}
    </div>
  );
};
