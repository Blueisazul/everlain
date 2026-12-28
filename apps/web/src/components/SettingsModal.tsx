import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Cloud,
  Copy,
  CopyCheck,
  Download,
  ExternalLink,
  HardDrive,
  Info,
  Lock,
  Monitor,
  Moon,
  Palette,
  RefreshCw,
  Server,
  Settings,
  Shield,
  Sun,
  Trash2,
  Upload,
  User,
  Wrench,
  X,
} from 'lucide-react';
import {
  EVERLAIN_APP_VERSION,
  type BackupRestoreMode,
  type Category,
  type DeviceMode,
  type EverlainBackup,
  type Note,
  type Subcategory,
  type ViewMode,
} from '@everlain/core';
import type { AuthUser } from '../auth/authClient';
import type { SyncStatusSnapshot } from '../sync/syncEngine';
import { isStaticGitHubPagesHost } from '../config/apiBaseUrl';
import { EVERLAIN_BUILD_INFO } from '../config/buildInfo';
import { EverlainLogo } from './EverlainLogo';
import { GitHubSyncPanel, type GitHubSyncSessionState } from './GitHubSyncPanel';

export type SettingsTabId =
  | 'account'
  | 'display'
  | 'storage'
  | 'sync'
  | 'security'
  | 'tools'
  | 'downloads'
  | 'about';

export const DESKTOP_INSTALLER_INFO = {
  version: EVERLAIN_APP_VERSION,
  platform: 'Windows 10 / 11 (x64 · WebView2)',
  ciWorkflowUrl: 'https://github.com/Blueisazul/everlain/actions/workflows/ci.yml',
  artifactName: 'everlain-windows-installers',
  msi: {
    filename: 'Everlain_0.1.0_x64_en-US.msi',
    sizeLabel: '~4.30 MB',
    sha256: '57371B295478DC7A42A10F86C465BB58AA46A93EF5A20622D29FBD47EB94D028',
  },
  nsis: {
    filename: 'Everlain_0.1.0_x64-setup.exe',
    sizeLabel: '~2.89 MB',
    sha256: '34395042635A3D8E43F34B21EBF12D4E4C139B83E2D40F35D23174770BAC930D',
  },
} as const;

interface SettingsModalProps {
  initialTab?: SettingsTabId;
  user: AuthUser | null;
  deviceMode: DeviceMode;
  darkMode: boolean;
  viewMode: ViewMode;
  groupedView: boolean;
  isOnline: boolean;
  syncStatus: SyncStatusSnapshot;
  apiBaseUrl: string;
  hasPin: boolean;
  categories?: Category[];
  subcategories?: Subcategory[];
  notes?: Note[];
  githubSyncSession?: GitHubSyncSessionState;
  onChangeGithubSyncSession?: (
    updater: (prev: GitHubSyncSessionState) => GitHubSyncSessionState
  ) => void;
  counts: {
    categories: number;
    subcategories: number;
    notes: number;
    trash: number;
    conflicts: number;
  };
  onChangeDeviceMode: (mode: DeviceMode) => void;
  onToggleDarkMode: () => void;
  onChangeViewMode: (mode: ViewMode) => void;
  onToggleGroupedView: () => void;
  onChangeApiBaseUrl: (nextUrl: string) => void;
  onSyncNow: () => void;
  onOpenAuth: () => void;
  onOpenBackup: () => void;
  onExportBackup: () => void;
  onRestoreBackup?: (
    backup: EverlainBackup,
    options: { mode: BackupRestoreMode; confirmReplace: boolean }
  ) => Promise<void>;
  onOpenDuplicates: () => void;
  onOpenTrash: () => void;
  onOpenImporter: () => void;
  onOpenConflicts: () => void;
  onLockNow: () => void;
  onClose: () => void;
}

const TABS: Array<{ id: SettingsTabId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'account', label: 'Espacio personal', icon: User },
  { id: 'display', label: 'Visualización', icon: Palette },
  { id: 'storage', label: 'Almacenamiento y respaldos', icon: HardDrive },
  { id: 'sync', label: 'Sincronización (GitHub)', icon: Cloud },
  { id: 'security', label: 'Seguridad y bloqueo', icon: Shield },
  { id: 'tools', label: 'Herramientas administrativas', icon: Wrench },
  { id: 'downloads', label: 'Descargas de escritorio', icon: Monitor },
  { id: 'about', label: 'Información y versión', icon: Info },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  initialTab = 'account',
  user,
  deviceMode,
  darkMode,
  viewMode,
  groupedView,
  isOnline,
  syncStatus,
  apiBaseUrl,
  hasPin,
  categories = [],
  subcategories = [],
  notes = [],
  githubSyncSession,
  onChangeGithubSyncSession,
  counts,
  onChangeDeviceMode,
  onToggleDarkMode,
  onChangeViewMode,
  onToggleGroupedView,
  onChangeApiBaseUrl,
  onSyncNow,
  onOpenAuth,
  onOpenBackup,
  onExportBackup,
  onRestoreBackup,
  onOpenDuplicates,
  onOpenTrash,
  onOpenImporter,
  onOpenConflicts,
  onLockNow,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTabId>(initialTab);
  const [apiInput, setApiInput] = useState(apiBaseUrl);
  const [copiedHash, setCopiedHash] = useState<string | null>(null);
  const [apiSavedMessage, setApiSavedMessage] = useState<string | null>(null);

  const isTauriRuntime =
    typeof window !== 'undefined' &&
    (window.location.protocol === 'tauri:' ||
      window.location.hostname === 'tauri.localhost' ||
      window.location.hostname.endsWith('.tauri.localhost'));
  const isStaticPages = isStaticGitHubPagesHost();

  useEffect(() => {
    setApiInput(apiBaseUrl);
  }, [apiBaseUrl]);

  const copyHash = async (key: string, value: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(value);
        setCopiedHash(key);
        setTimeout(() => setCopiedHash(null), 2000);
      } catch {
        // ignore clipboard failure
      }
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Configuración de Everlain"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 sm:p-4"
    >
      <div className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <EverlainLogo size={18} decorative />
            <Settings className="h-4 w-4 text-emerald-600" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Configuración de Everlain
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar configuración"
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          {/* Navigation rail */}
          <nav
            aria-label="Secciones de configuración"
            className="flex shrink-0 gap-1 overflow-x-auto border-b border-slate-200 bg-slate-50 p-2 md:w-60 md:flex-col md:overflow-x-visible md:border-r md:border-b-0 dark:border-slate-800 dark:bg-slate-950/60"
          >
            {TABS.map(({ id, label, icon: Icon }) => {
              const active = activeTab === id;
              const badge =
                id === 'tools' && counts.trash > 0
                  ? counts.trash
                  : id === 'sync' && counts.conflicts > 0
                    ? counts.conflicts
                    : null;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex shrink-0 items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-xs font-medium transition ${
                    active
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-700 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span>{label}</span>
                  </span>
                  {badge !== null && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                        active
                          ? 'bg-white/20 text-white'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                      }`}
                    >
                      {badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Content panel */}
          <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
            {activeTab === 'account' && (
              <section className="space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Cuenta y sesión
                  </h3>
                  <p className="mt-1 text-xs text-slate-500">
                    Everlain funciona 100% offline sin cuenta obligatoria. Inicia sesión solo si deseas sincronizar con tu servidor autohospedado.
                  </p>
                </div>

                <div className="rounded-lg border border-slate-200 p-3.5 text-xs dark:border-slate-800">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {user ? user.name : 'Modo local sin cuenta'}
                      </div>
                      <div className="text-slate-500">
                        {user ? user.email : 'Tus notas se guardan en este dispositivo.'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenAuth();
                      }}
                      className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      {user ? 'Gestionar cuenta y sesiones' : 'Iniciar sesión / Crear cuenta'}
                    </button>
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 p-3.5 text-xs dark:border-slate-800">
                  <div className="mb-2 font-semibold text-slate-800 dark:text-slate-200">
                    Modalidad de dispositivo
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => onChangeDeviceMode('personal')}
                      className={`rounded-md border p-2.5 text-left ${
                        deviceMode === 'personal'
                          ? 'border-emerald-600 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200'
                          : 'border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800'
                      }`}
                    >
                      <div className="font-semibold">Dispositivo personal</div>
                      <div className="mt-0.5 text-[11px] opacity-80">
                        Persistencia local en IndexedDB y trabajo completo offline.
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeDeviceMode('public')}
                      className={`rounded-md border p-2.5 text-left ${
                        deviceMode === 'public'
                          ? 'border-amber-600 bg-amber-50 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200'
                          : 'border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800'
                      }`}
                    >
                      <div className="font-semibold">Dispositivo público / compartido</div>
                      <div className="mt-0.5 text-[11px] opacity-80">
                        Solo RAM temporal; se limpia completamente al cerrar sesión.
                      </div>
                    </button>
                  </div>
                </div>
              </section>
            )}

            {activeTab === 'display' && (
              <section className="space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Preferencias de visualización
                  </h3>
                  <p className="mt-1 text-xs text-slate-500">
                    Ajusta el tema visual, el modo de vista por defecto y la organización de listas.
                  </p>
                </div>

                <div className="flex items-center justify-between rounded-lg border border-slate-200 p-3.5 text-xs dark:border-slate-800">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-slate-100">Tema visual</div>
                    <div className="text-slate-500">
                      Actual: {darkMode ? 'Tema oscuro' : 'Tema claro (predeterminado)'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onToggleDarkMode}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-1.5 font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                  >
                    {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                    {darkMode ? 'Cambiar a claro' : 'Cambiar a oscuro'}
                  </button>
                </div>

                <div className="rounded-lg border border-slate-200 p-3.5 text-xs dark:border-slate-800">
                  <div className="mb-2 font-semibold text-slate-900 dark:text-slate-100">
                    Modo de vista activo
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {(
                      [
                        { id: 'auto', label: 'Auto', desc: 'Tags + filas' },
                        { id: 'compact', label: 'Compacto', desc: 'Solo tags' },
                        { id: 'rows', label: 'Filas', desc: 'Lista detallada' },
                        { id: 'document', label: 'Documento', desc: 'Blog / Markdown' },
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => onChangeViewMode(item.id)}
                        className={`rounded-md border p-2 text-left ${
                          viewMode === item.id
                            ? 'border-emerald-600 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200'
                            : 'border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800'
                        }`}
                      >
                        <div className="font-semibold">{item.label}</div>
                        <div className="text-[11px] opacity-80">{item.desc}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-lg border border-slate-200 p-3.5 text-xs dark:border-slate-800">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      Agrupación por subcategoría
                    </div>
                    <div className="text-slate-500">
                      Agrupa automáticamente las notas al explorar una categoría o todas las notas.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onToggleGroupedView}
                    className={`rounded-md px-3 py-1.5 font-semibold ${
                      groupedView
                        ? 'bg-emerald-600 text-white'
                        : 'border border-slate-300 text-slate-700 dark:border-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {groupedView ? 'Activado' : 'Desactivado'}
                  </button>
                </div>
              </section>
            )}

            {activeTab === 'storage' && (
              <section className="space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Almacenamiento local y respaldos
                  </h3>
                  <p className="mt-1 text-xs text-slate-500">
                    Cada navegador o instalación de escritorio mantiene su propia base IndexedDB local. Exporta respaldos estructurados v2 para migrar o resguardar tu información.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {[
                    { label: 'Categorías', value: counts.categories },
                    { label: 'Subcategorías', value: counts.subcategories },
                    { label: 'Notas activas', value: counts.notes },
                    { label: 'En papelera', value: counts.trash },
                  ].map((stat) => (
                    <div
                      key={stat.label}
                      className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-center dark:border-slate-800 dark:bg-slate-950"
                    >
                      <div className="text-lg font-bold text-slate-900 dark:text-slate-100">
                        {stat.value}
                      </div>
                      <div className="text-[11px] text-slate-500">{stat.label}</div>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={onExportBackup}
                    className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Exportar respaldo completo (v2)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenBackup();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <HardDrive className="h-3.5 w-3.5" />
                    Abrir centro de respaldo y restauración
                  </button>
                </div>
              </section>
            )}

            {activeTab === 'sync' && (
              <section className="space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Sincronización personal cifrada (GitHub opcional)
                  </h3>
                  <p className="mt-1 text-xs text-slate-500">
                    Everlain funciona 100 % offline sin servidor propio. Puedes conectar opcionalmente un repositorio privado de GitHub para respaldar y sincronizar tus notas cifradas con AES-256-GCM.
                  </p>
                </div>

                {onRestoreBackup && (
                  <GitHubSyncPanel
                    isOnline={isOnline}
                    deviceMode={deviceMode}
                    categories={categories}
                    subcategories={subcategories}
                    notes={notes}
                    session={githubSyncSession}
                    onChangeSession={onChangeGithubSyncSession}
                    onExportBackup={onExportBackup}
                    onRestoreBackup={onRestoreBackup}
                  />
                )}

                <details className="rounded-lg border border-slate-200 p-3.5 text-xs dark:border-slate-800">
                  <summary className="cursor-pointer font-semibold text-slate-800 dark:text-slate-200">
                    Avanzado: Servidor Everlain API propio (edición multiusuario / CouchDB)
                  </summary>
                  <div className="mt-3 space-y-3">
                    {isStaticPages && !apiBaseUrl && (
                      <div className="rounded-md border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
                        Este modo avanzado solo es necesario si despliegas tu propio servidor <code>apps/api</code>. Para uso personal no es obligatorio.
                      </div>
                    )}

                    <div>
                      <label className="block font-semibold text-slate-800 dark:text-slate-200">
                        URL del servidor Everlain API
                      </label>
                      <div className="mt-1.5 flex gap-2">
                        <div className="relative flex-1">
                          <Server className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-slate-400" />
                          <input
                            type="url"
                            value={apiInput}
                            onChange={(e) => setApiInput(e.target.value)}
                            placeholder="http://127.0.0.1:3001 o https://everlain.tu-dominio.tld"
                            aria-label="URL del servidor API en configuración"
                            className="w-full rounded-md border border-slate-300 bg-white py-1.5 pr-2.5 pl-8 text-xs dark:border-slate-700 dark:bg-slate-950"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            onChangeApiBaseUrl(apiInput);
                            setApiSavedMessage('URL de API actualizada.');
                            setTimeout(() => setApiSavedMessage(null), 2500);
                          }}
                          className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                        >
                          Guardar URL
                        </button>
                      </div>
                      {apiSavedMessage && (
                        <p className="mt-1.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                          {apiSavedMessage}
                        </p>
                      )}
                      <p className="mt-1.5 text-[11px] text-slate-500">
                        URL efectiva: <code>{apiBaseUrl || '(sin servidor remoto — modo local)'}</code>
                      </p>
                    </div>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      <div className="rounded border border-slate-200 p-2.5 dark:border-slate-800">
                        <div className="text-slate-500">Conectividad</div>
                        <div className="mt-0.5 font-semibold">{isOnline ? 'En línea' : 'Sin conexión'}</div>
                      </div>
                      <div className="rounded border border-slate-200 p-2.5 dark:border-slate-800">
                        <div className="text-slate-500">Cambios pendientes</div>
                        <div className="mt-0.5 font-semibold">{syncStatus.pendingCount}</div>
                      </div>
                      <div className="rounded border border-slate-200 p-2.5 dark:border-slate-800">
                        <div className="text-slate-500">Última sincronización</div>
                        <div className="mt-0.5 font-semibold">
                          {syncStatus.lastSyncedAt
                            ? new Date(syncStatus.lastSyncedAt).toLocaleString()
                            : 'Aún no sincronizado'}
                        </div>
                      </div>
                    </div>

                    {syncStatus.lastError && (
                      <p role="alert" className="rounded bg-rose-50 p-2.5 text-xs text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                        Último error: {syncStatus.lastError}
                      </p>
                    )}

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenAuth();
                        }}
                        className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                      >
                        {user ? `Sesión activa (${user.name})` : 'Iniciar sesión en servidor propio'}
                      </button>
                      <button
                        type="button"
                        onClick={onSyncNow}
                        disabled={!user || !isOnline}
                        className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40 dark:bg-slate-100 dark:text-slate-900"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Sincronizar ahora
                      </button>
                      {counts.conflicts > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenConflicts();
                          }}
                          className="inline-flex items-center gap-1.5 rounded-md bg-amber-100 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-200 dark:bg-amber-950 dark:text-amber-200"
                        >
                          <AlertTriangle className="h-3.5 w-3.5" />
                          Resolver {counts.conflicts} conflicto(s)
                        </button>
                      )}
                    </div>
                  </div>
                </details>
              </section>
            )}

            {activeTab === 'security' && (
              <section className="space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Seguridad y bloqueo de interfaz
                  </h3>
                  <p className="mt-1 text-xs text-slate-500">
                    Protege el acceso visual inmediato en tu dispositivo personal y controla los límites de privacidad local.
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3.5 text-xs dark:border-slate-800">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      Bloqueo de pantalla (PIN local)
                    </div>
                    <div className="text-slate-500">
                      Estado: {hasPin ? 'PIN configurado (SHA-256 con sal local)' : 'Sin PIN configurado aún'} · Auto-bloqueo tras 15 min de inactividad.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onLockNow();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
                  >
                    <Lock className="h-3.5 w-3.5" />
                    Bloquear ahora
                  </button>
                </div>

                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-[11px] leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                  <strong className="text-slate-800 dark:text-slate-200">Nota de privacidad:</strong> El bloqueo visual con PIN evita accesos casuales en pantalla, pero no cifra el disco del sistema operativo ni el perfil local de IndexedDB/WebView2. En equipos compartidos utiliza siempre el modo <strong>Público / Compartido</strong>.
                </div>
              </section>
            )}

            {activeTab === 'tools' && (
              <section className="space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Herramientas administrativas
                  </h3>
                  <p className="mt-1 text-xs text-slate-500">
                    Funciones de mantenimiento, recuperación e importación masiva agrupadas fuera de la barra principal.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenDuplicates();
                    }}
                    className="flex items-start gap-3 rounded-lg border border-slate-200 p-3.5 text-left transition hover:border-emerald-400 hover:bg-emerald-50/40 dark:border-slate-800 dark:hover:bg-slate-800/60"
                  >
                    <CopyCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    <div>
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        Centro de revisión de duplicados
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        Detecta duplicados exactos y similares sin borrar nada automáticamente.
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenTrash();
                    }}
                    className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 p-3.5 text-left transition hover:border-emerald-400 hover:bg-emerald-50/40 dark:border-slate-800 dark:hover:bg-slate-800/60"
                  >
                    <div className="flex items-start gap-3">
                      <Trash2 className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
                      <div>
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          Papelera y restauración
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500">
                          Recupera categorías, subcategorías o notas eliminadas.
                        </div>
                      </div>
                    </div>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                      {counts.trash}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenImporter();
                    }}
                    className="flex items-start gap-3 rounded-lg border border-slate-200 p-3.5 text-left transition hover:border-emerald-400 hover:bg-emerald-50/40 dark:border-slate-800 dark:hover:bg-slate-800/60"
                  >
                    <Upload className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    <div>
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        Importación masiva
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        Importa listas delimitadas, TXT, CSV o JSON con vista previa.
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenBackup();
                    }}
                    className="flex items-start gap-3 rounded-lg border border-slate-200 p-3.5 text-left transition hover:border-emerald-400 hover:bg-emerald-50/40 dark:border-slate-800 dark:hover:bg-slate-800/60"
                  >
                    <HardDrive className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    <div>
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        Respaldos y restauración estructural
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        Exporta o restaura el árbol completo con rollback transaccional.
                      </div>
                    </div>
                  </button>
                </div>
              </section>
            )}

            {activeTab === 'downloads' && (
              <section className="space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Descargas de escritorio (Windows)
                  </h3>
                  <p className="mt-1 text-xs text-slate-500">
                    Versión disponible: <strong>v{DESKTOP_INSTALLER_INFO.version}</strong> · {DESKTOP_INSTALLER_INFO.platform}
                  </p>
                </div>

                <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
                  <strong>Estado de distribución:</strong> Mientras no se publique una GitHub Release oficial autorizada por el propietario, los instaladores generados por CI se distribuyen mediante el artefacto{' '}
                  <code>{DESKTOP_INSTALLER_INFO.artifactName}</code> de GitHub Actions (retención de 30 días; requiere iniciar sesión en GitHub para descargar el ZIP). Si tu instalación de escritorio muestra un commit anterior al web, descarga el artefacto más reciente de <code>main</code> para mantener paridad completa; tus notas locales en Windows se conservan al actualizar.
                </div>

                <div className="space-y-2.5">
                  {[
                    { key: 'msi', title: 'Instalador MSI (Windows Installer)', ...DESKTOP_INSTALLER_INFO.msi },
                    { key: 'nsis', title: 'Instalador NSIS (.exe)', ...DESKTOP_INSTALLER_INFO.nsis },
                  ].map((pkg) => (
                    <div
                      key={pkg.key}
                      className="rounded-lg border border-slate-200 p-3.5 text-xs dark:border-slate-800"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {pkg.title}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            <code>{pkg.filename}</code> · {pkg.sizeLabel}
                          </div>
                        </div>
                        <a
                          href={DESKTOP_INSTALLER_INFO.ciWorkflowUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Abrir artefactos CI
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                      <div className="mt-2.5 flex items-center justify-between gap-2 rounded bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] text-slate-600 dark:bg-slate-950 dark:text-slate-300">
                        <span className="truncate">SHA-256: {pkg.sha256}</span>
                        <button
                          type="button"
                          onClick={() => void copyHash(pkg.key, pkg.sha256)}
                          className="inline-flex shrink-0 items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 font-sans text-[10px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                        >
                          {copiedHash === pkg.key ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-600" />
                              Copiado
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              Copiar hash
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    Instrucciones rápidas de instalación y verificación
                  </div>
                  <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-[11px]">
                    <li>Abre la ejecución verde más reciente en GitHub Actions y descarga el artefacto <code>{DESKTOP_INSTALLER_INFO.artifactName}</code>.</li>
                    <li>Verifica la integridad en PowerShell con <code>Get-FileHash .\Everlain_0.1.0_x64-setup.exe -Algorithm SHA256</code> y compáralo con el hash superior.</li>
                    <li>Ejecuta el instalador MSI o NSIS (requiere Microsoft Edge WebView2, incluido en Windows 10/11).</li>
                    <li>Para comprobar tu versión instalada, abre <strong>Configuración → Información y versión</strong> dentro de Everlain.</li>
                  </ol>
                </div>
              </section>
            )}

            {activeTab === 'about' && (
              <section className="space-y-4">
                <div className="flex items-center gap-3">
                  <EverlainLogo size={36} />
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Acerca de Everlain
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Aplicación personal de notas offline-first, autohospedable, 100% código abierto y coste operativo USD 0.
                    </p>
                  </div>
                </div>

                <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 text-xs dark:divide-slate-800 dark:border-slate-800">
                  <div className="flex justify-between px-3.5 py-2.5">
                    <span className="text-slate-500">Versión instalada</span>
                    <span className="font-mono font-semibold">
                      v{EVERLAIN_BUILD_INFO.version} ({EVERLAIN_BUILD_INFO.commit})
                    </span>
                  </div>
                  <div className="flex justify-between px-3.5 py-2.5">
                    <span className="text-slate-500">Fecha de compilación</span>
                    <span className="font-mono text-slate-700 dark:text-slate-300">
                      {EVERLAIN_BUILD_INFO.builtAt}
                    </span>
                  </div>
                  <div className="flex justify-between px-3.5 py-2.5">
                    <span className="text-slate-500">Entorno de ejecución</span>
                    <span className="font-medium">
                      {isTauriRuntime ? 'Escritorio Tauri 2 (WebView2)' : 'Aplicación Web / PWA'}
                    </span>
                  </div>
                  <div className="flex justify-between px-3.5 py-2.5">
                    <span className="text-slate-500">Motor de persistencia</span>
                    <span className="font-medium">
                      {deviceMode === 'personal' ? 'RxDB + Dexie (IndexedDB)' : 'RxDB en memoria (Modo público)'}
                    </span>
                  </div>
                  <div className="flex justify-between px-3.5 py-2.5">
                    <span className="text-slate-500">Repositorio oficial</span>
                    <a
                      href="https://github.com/Blueisazul/everlain"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-emerald-600 hover:underline dark:text-emerald-400"
                    >
                      Blueisazul/everlain
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>
              </section>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
