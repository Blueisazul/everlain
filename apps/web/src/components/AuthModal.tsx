import React, { useEffect, useState } from 'react';
import { LogOut, Server, Shield, ShieldAlert, Trash2, X } from 'lucide-react';
import type { DeviceMode } from '@everlain/core';
import type { AuthSessionInfo, AuthUser, EverlainAuthClient } from '../auth/authClient';
import { isStaticGitHubPagesHost } from '../config/apiBaseUrl';
import { EverlainLogo } from './EverlainLogo';

interface AuthModalProps {
  authClient: EverlainAuthClient;
  user: AuthUser | null;
  currentSessionId: string | null;
  deviceMode: DeviceMode;
  apiBaseUrl: string;
  onChangeApiBaseUrl?: (nextUrl: string) => void;
  onChangeDeviceMode: (mode: DeviceMode) => void;
  onAuthChanged: (user: AuthUser | null, sessionId?: string | null) => Promise<void>;
  onClose: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  authClient,
  user,
  currentSessionId,
  deviceMode,
  apiBaseUrl,
  onChangeApiBaseUrl,
  onChangeDeviceMode,
  onAuthChanged,
  onClose,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [apiInput, setApiInput] = useState(apiBaseUrl);
  const [healthStatus, setHealthStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [sessions, setSessions] = useState<AuthSessionInfo[]>([]);

  const isStaticPagesWithoutApi = isStaticGitHubPagesHost() && !apiBaseUrl;

  const handleTestApiHealth = async () => {
    setHealthStatus('Comprobando /api/health...');
    const target = (apiInput.trim().replace(/\/+$/, '') || apiBaseUrl) + '/api/health';
    try {
      const res = await fetch(target, { method: 'GET', cache: 'no-store' });
      const contentType = (res.headers.get('content-type') ?? '').toLowerCase();
      if (!res.ok || !contentType.includes('application/json')) {
        setHealthStatus(
          `Sin API válida en ${target} (HTTP ${res.status}). Everlain sigue funcionando 100 % en modo local.`
        );
        return;
      }
      setHealthStatus(`API Everlain accesible y operativa en ${target}.`);
    } catch {
      setHealthStatus(
        `No se pudo contactar ${target}. Comprueba si apps/api está encendido o usa el modo local sin cuenta.`
      );
    }
  };

  useEffect(() => {
    setApiInput(apiBaseUrl);
  }, [apiBaseUrl]);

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
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <EverlainLogo size={20} decorative />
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
          {isStaticPagesWithoutApi && (
            <div
              role="status"
              className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200"
            >
              <div className="font-semibold">Alojamiento estático (GitHub Pages · sin backend)</div>
              <p className="mt-1 text-[11px] leading-relaxed">
                GitHub Pages solo sirve archivos estáticos y responderá HTTP 405 si intentas autenticar sin API. Puedes usar Everlain <strong>100 % en modo local offline sin cuenta</strong>, o indicar abajo la URL HTTPS de tu servidor Everlain API autohospedado.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="mt-2 rounded border border-amber-400 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-700 dark:bg-slate-900 dark:text-amber-200"
              >
                Continuar en modo local (sin cuenta)
              </button>
            </div>
          )}

          {onChangeApiBaseUrl && (
            <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950">
              <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
                <Server className="h-3.5 w-3.5 text-emerald-600" />
                Servidor API autohospedado
              </div>
              <div className="flex gap-1.5">
                <input
                  type="url"
                  value={apiInput}
                  onChange={(e) => setApiInput(e.target.value)}
                  placeholder="http://127.0.0.1:3001 o https://api.tu-dominio.tld"
                  aria-label="URL de la API de Everlain"
                  className="min-w-0 flex-1 rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
                />
                <button
                  type="button"
                  onClick={() => {
                    onChangeApiBaseUrl(apiInput);
                    setError(null);
                    setHealthStatus(null);
                  }}
                  className="rounded bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
                >
                  Aplicar
                </button>
                <button
                  type="button"
                  onClick={() => void handleTestApiHealth()}
                  className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  Probar
                </button>
              </div>
              <p className="mt-1 text-[11px] text-slate-500">
                Endpoint actual: <code>{apiBaseUrl || '(mismo origen / proxy local)'}</code>
              </p>
              {healthStatus && (
                <p role="status" className="mt-1 text-[11px] text-slate-700 dark:text-slate-300">
                  {healthStatus}
                </p>
              )}
              <p className="mt-1.5 text-[11px] text-slate-500">
                <strong>Tres modos independientes:</strong> (A) Modo local sin cuenta ya activo · (B) Cuenta personal en tu API Everlain (ej. <code>Santi</code>) · (C) Sincronización GitHub cifrada opcional en <em>Configuración → Sincronización</em>.
              </p>
            </div>
          )}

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
                {user.mustChangePassword && (
                  <p className="mt-1.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                    Recomendación de seguridad: actualiza tu contraseña inicial desde el servidor autohospedado.
                  </p>
                )}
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
                  onClick={() => {
                    setMode('login');
                    setError(null);
                  }}
                  className={`flex-1 rounded py-1 font-medium ${
                    mode === 'login'
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Iniciar sesión
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setError(null);
                  }}
                  className={`flex-1 rounded py-1 font-medium ${
                    mode === 'register'
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Crear cuenta
                </button>
              </div>

              {mode === 'register' && (
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Nombre visible
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Santi"
                    className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
              )}

              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Usuario o correo electrónico
                <input
                  type="text"
                  required
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Santi o usuario@dominio.com"
                  className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </label>

              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Contraseña (mín. 8 caracteres)
                <input
                  type="password"
                  required
                  minLength={8}
                  autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </label>

              {error && (
                <p
                  role="alert"
                  className="rounded bg-rose-50 px-3 py-2 text-xs leading-relaxed text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
                >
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
