import React, { useEffect, useState } from 'react';
import { LogOut, Shield, ShieldAlert, Trash2, X } from 'lucide-react';
import type { DeviceMode } from '@everlain/core';
import type { AuthSessionInfo, AuthUser, EverlainAuthClient } from '../auth/authClient';

interface AuthModalProps {
  authClient: EverlainAuthClient;
  user: AuthUser | null;
  currentSessionId: string | null;
  deviceMode: DeviceMode;
  onChangeDeviceMode: (mode: DeviceMode) => void;
  onAuthChanged: (user: AuthUser | null, sessionId?: string | null) => Promise<void>;
  onClose: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  authClient,
  user,
  currentSessionId,
  deviceMode,
  onChangeDeviceMode,
  onAuthChanged,
  onClose,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [sessions, setSessions] = useState<AuthSessionInfo[]>([]);

  useEffect(() => {
    if (user) {
      void authClient.listSessions().then(setSessions);
    }
  }, [user, authClient]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res =
        mode === 'register'
          ? await authClient.signUp({ email, password, name, deviceMode })
          : await authClient.signIn({ email, password, deviceMode });
      await onAuthChanged(res.user, res.session?.id ?? null);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error de autenticación.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Autenticación y sesiones"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
    >
      <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-emerald-600" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {user ? 'Cuenta y sesiones activas' : 'Sincronización y cuenta propia'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana de cuenta"
            className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-4">
          <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950">
            <div className="mb-1.5 font-semibold text-slate-700 dark:text-slate-200">
              Modalidad de dispositivo
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onChangeDeviceMode('personal')}
                className={`rounded border px-2.5 py-1.5 text-left ${
                  deviceMode === 'personal'
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200'
                    : 'border-slate-300 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                }`}
              >
                <div className="font-semibold">Personal</div>
                <div className="text-[11px] opacity-80">Offline persistente</div>
              </button>
              <button
                type="button"
                onClick={() => onChangeDeviceMode('public')}
                className={`rounded border px-2.5 py-1.5 text-left ${
                  deviceMode === 'public'
                    ? 'border-amber-600 bg-amber-50 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200'
                    : 'border-slate-300 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                }`}
              >
                <div className="font-semibold">Público / Compartido</div>
                <div className="text-[11px] opacity-80">Solo RAM, sin persistencia</div>
              </button>
            </div>
            {deviceMode === 'public' && (
              <p className="mt-2 flex items-start gap-1.5 text-[11px] text-amber-700 dark:text-amber-300">
                <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                En modo público no se guardan notas en IndexedDB ni en caché; todo se limpia al cerrar sesión.
              </p>
            )}
          </div>

          {user ? (
            <div className="space-y-3">
              <div className="rounded border border-slate-200 p-3 text-xs dark:border-slate-800">
                <div className="font-semibold text-slate-900 dark:text-slate-100">{user.name}</div>
                <div className="text-slate-500">{user.email}</div>
              </div>

              <div>
                <div className="mb-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Sesiones activas ({sessions.length})
                </div>
                <div className="max-h-40 space-y-1.5 overflow-y-auto">
                  {sessions.map((s) => (
                    <div
                      key={s.id}
                      className="flex items-center justify-between rounded border border-slate-200 px-2.5 py-1.5 text-xs dark:border-slate-800"
                    >
                      <div>
                        <span className="font-medium capitalize">{s.deviceMode}</span>
                        <span className="ml-2 text-slate-400">
                          Expira: {new Date(s.expiresAt).toLocaleDateString()}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await authClient.revokeSession(s.id);
                          if (s.id === currentSessionId) {
                            await onAuthChanged(null, null);
                            onClose();
                            return;
                          }
                          setSessions(await authClient.listSessions());
                        }}
                        aria-label="Revocar sesión"
                        className="rounded p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-slate-200 pt-3 dark:border-slate-800">
                <button
                  type="button"
                  onClick={async () => {
                    await authClient.revokeAllSessions();
                    await onAuthChanged(null);
                    onClose();
                  }}
                  className="text-xs font-medium text-rose-600 hover:underline dark:text-rose-400"
                >
                  Revocar todas las sesiones
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await authClient.signOut();
                    await onAuthChanged(null);
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Cerrar sesión
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
              <div className="flex rounded-md border border-slate-200 p-0.5 text-xs dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setMode('login')}
                  className={`flex-1 rounded py-1 font-medium ${
                    mode === 'login' ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900' : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Iniciar sesión
                </button>
                <button
                  type="button"
                  onClick={() => setMode('register')}
                  className={`flex-1 rounded py-1 font-medium ${
                    mode === 'register' ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900' : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Crear cuenta
                </button>
              </div>

              {mode === 'register' && (
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Nombre
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
              )}

              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Correo electrónico
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </label>

              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Contraseña (mín. 8 caracteres)
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </label>

              {error && (
                <p role="alert" className="rounded bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-md bg-emerald-600 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {loading
                  ? 'Verificando...'
                  : mode === 'register'
                    ? 'Registrar y conectar sincronización'
                    : 'Iniciar sesión'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
