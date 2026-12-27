import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Cloud,
  CloudOff,
  Download,
  Edit3,
  LayoutGrid,
  List,
  Lock,
  Menu,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Sun,
  Upload,
  User,
} from 'lucide-react';
import {
  createBackupBundle,
  EverlainSearchIndex,
  formatCommentDisplay,
  getSubcategoriesForCategory,
  parseBackupBundle,
  resolveNoteRepresentation,
  type Category,
  type DeviceMode,
  type Note,
  type Subcategory,
  type SyncConflict,
  type ViewMode,
} from '@everlain/core';
import {
  closeEverlainDatabase,
  destroyEverlainDatabase,
  openEverlainDatabase,
  type EverlainDatabase,
} from './db/database';
import { EverlainRepository } from './db/repository';
import { EverlainSyncEngine, HttpSyncTransport, type SyncStatusSnapshot } from './sync/syncEngine';
import { EverlainAuthClient, type AuthUser } from './auth/authClient';
import { resolveApiBaseUrl } from './config/apiBaseUrl';
import { Sidebar } from './components/Sidebar';
import { NoteEditorModal } from './components/NoteEditorModal';
import { CollectionEditor } from './components/CollectionEditor';
import { ImporterModal } from './components/ImporterModal';
import { ConflictModal } from './components/ConflictModal';
import { AuthModal } from './components/AuthModal';
import { LockScreen, type StoredPinRecord } from './components/LockScreen';

const INACTIVITY_LOCK_MS = 15 * 60 * 1000;
const PIN_STORAGE_KEY = 'everlain_lock_pin_v1';
const THEME_STORAGE_KEY = 'everlain_theme_v1';

function readStoredPin(): StoredPinRecord | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(PIN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredPinRecord>;
    return parsed.salt && parsed.hash ? { salt: parsed.salt, hash: parsed.hash } : null;
  } catch {
    return null;
  }
}

export function App() {
  const [deviceMode, setDeviceMode] = useState<DeviceMode>('personal');
  const [darkMode, setDarkMode] = useState(() => {
    if (typeof localStorage === 'undefined') return false;
    return localStorage.getItem(THEME_STORAGE_KEY) === 'dark';
  });
  const [viewMode, setViewMode] = useState<ViewMode>('auto');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [categories, setCategories] = useState<Category[]>([]);
  const [subcategories, setSubcategories] = useState<Subcategory[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [conflicts, setConflicts] = useState<SyncConflict[]>([]);

  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [selectedSubcategoryId, setSelectedSubcategoryId] = useState<string | null>(null);

  const [globalQuery, setGlobalQuery] = useState('');
  const [contextQuery, setContextQuery] = useState('');

  const [quickContent, setQuickContent] = useState('');
  const [quickComment, setQuickComment] = useState('');
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const [editingNote, setEditingNote] = useState<Note | null>(null);
  const [collectionEditorOpen, setCollectionEditorOpen] = useState(false);
  const [importerOpen, setImporterOpen] = useState(false);
  const [conflictsOpen, setConflictsOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [locked, setLocked] = useState(false);
  const [pinRecord, setPinRecord] = useState<StoredPinRecord | null>(() => readStoredPin());

  const [user, setUser] = useState<AuthUser | null>(null);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [syncStatus, setSyncStatus] = useState<SyncStatusSnapshot>({
    state: 'idle',
    lastSyncedAt: null,
    pendingCount: 0,
    conflictCount: 0,
    lastError: null,
  });

  const dbRef = useRef<EverlainDatabase | null>(null);
  const repoRef = useRef<EverlainRepository | null>(null);
  const syncRef = useRef<EverlainSyncEngine | null>(null);
  const apiBaseUrl = useMemo(() => resolveApiBaseUrl(), []);
  const authClient = useMemo(() => new EverlainAuthClient(apiBaseUrl), [apiBaseUrl]);
  const globalSearchRef = useRef<HTMLInputElement | null>(null);

  const refreshData = useCallback(async () => {
    const repo = repoRef.current;
    if (!repo) return;
    const [cats, subs, allNotes, openConflicts, pending] = await Promise.all([
      repo.listCategories(),
      repo.listSubcategories(),
      repo.listNotes(),
      repo.listConflicts(),
      repo.listPendingMutations(),
    ]);
    setCategories(cats);
    setSubcategories(subs);
    setNotes(allNotes);
    setConflicts(openConflicts);
    setSyncStatus((prev) => ({
      ...prev,
      pendingCount: pending.length,
      conflictCount: openConflicts.length,
    }));
  }, []);

  // Initialize DB according to deviceMode (Dexie for personal, Memory for public)
  useEffect(() => {
    let active = true;

    const init = async () => {
      if (syncRef.current) {
        syncRef.current.dispose();
        syncRef.current = null;
      }
      if (dbRef.current) {
        await closeEverlainDatabase(dbRef.current);
        dbRef.current = null;
      }

      // Check server session FIRST so a public-mode session NEVER syncs into personal IndexedDB (Rule 5)
      const sessionInfo = await authClient.getSession();
      if (!active) return;
      if (
        sessionInfo.authenticated &&
        sessionInfo.session?.deviceMode === 'public' &&
        deviceMode !== 'public'
      ) {
        setDeviceMode('public');
        return;
      }

      const db = await openEverlainDatabase({ deviceMode });
      if (!active) {
        await closeEverlainDatabase(db);
        return;
      }

      const effectiveUser = sessionInfo.authenticated ? sessionInfo.user : null;
      const repo = new EverlainRepository(db, effectiveUser?.id ?? 'local');
      dbRef.current = db;
      repoRef.current = repo;

      // Seed initial hierarchy only if DB is brand new & empty
      const existingCats = await repo.listCategories();
      if (existingCats.length === 0) {
        const cat = await repo.createCategory('General');
        await repo.createSubcategory(cat.id, 'Notas rápidas');
      }

      const syncEngine = new EverlainSyncEngine(
        repo,
        new HttpSyncTransport(apiBaseUrl),
        deviceMode
      );
      syncRef.current = syncEngine;
      syncEngine.subscribe((snapshot) => {
        setSyncStatus(snapshot);
        void refreshData();
      });

      await refreshData();

      if (active && sessionInfo.authenticated && sessionInfo.user) {
        setUser(sessionInfo.user);
        setCurrentSessionId(sessionInfo.session?.id ?? null);
        repo.setOwnerId(sessionInfo.user.id);
        void syncEngine.syncOnce();
      }
    };

    void init();

    return () => {
      active = false;
      syncRef.current?.dispose();
    };
  }, [deviceMode, authClient, apiBaseUrl, refreshData]);

  // Theme class management (persisted ONLY in personal mode)
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    if (deviceMode === 'personal' && typeof localStorage !== 'undefined') {
      localStorage.setItem(THEME_STORAGE_KEY, darkMode ? 'dark' : 'light');
    }
  }, [darkMode, deviceMode]);

  const handleSetPinRecord = useCallback(
    (next: StoredPinRecord | null) => {
      setPinRecord(next);
      if (deviceMode === 'personal' && typeof localStorage !== 'undefined') {
        if (next) {
          localStorage.setItem(PIN_STORAGE_KEY, JSON.stringify(next));
        } else {
          localStorage.removeItem(PIN_STORAGE_KEY);
        }
      }
    },
    [deviceMode]
  );

  // Online / Offline listeners + auto sync on reconnect
  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      if (user) void syncRef.current?.syncOnce();
    };
    const onOffline = () => {
      setIsOnline(false);
      setSyncStatus((prev) => ({ ...prev, state: 'offline' }));
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [user]);

  // Keyboard shortcut Ctrl+K for global search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        globalSearchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Automatic inactivity lock
  useEffect(() => {
    let timer = setTimeout(() => setLocked(true), INACTIVITY_LOCK_MS);
    const reset = () => {
      clearTimeout(timer);
      timer = setTimeout(() => setLocked(true), INACTIVITY_LOCK_MS);
    };
    window.addEventListener('pointerdown', reset);
    window.addEventListener('keydown', reset);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pointerdown', reset);
      window.removeEventListener('keydown', reset);
    };
  }, []);

  // Rebuild MiniSearch synchronously when notes change so search results never lag a render
  const indexedSearch = useMemo(() => {
    const idx = new EverlainSearchIndex();
    idx.rebuild(notes);
    return idx;
  }, [notes]);

  // Available subcategories coupled to selected category
  const availableSubcategories = useMemo(
    () => getSubcategoriesForCategory(subcategories, selectedCategoryId),
    [subcategories, selectedCategoryId]
  );

  const activeSubcategory = useMemo(
    () => subcategories.find((s) => s.id === selectedSubcategoryId) ?? null,
    [subcategories, selectedSubcategoryId]
  );

  // Filtered + searched notes (global + contextual)
  const visibleNotes = useMemo(() => {
    const combinedQuery = [globalQuery.trim(), contextQuery.trim()].filter(Boolean).join(' ');
    return indexedSearch.search(combinedQuery, {
      categoryId: selectedCategoryId,
      subcategoryId: selectedSubcategoryId,
    });
  }, [indexedSearch, globalQuery, contextQuery, selectedCategoryId, selectedSubcategoryId]);

  const categoryNameById = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories]
  );
  const subcategoryNameById = useMemo(
    () => new Map(subcategories.map((s) => [s.id, s.name])),
    [subcategories]
  );

  const triggerSyncIfAuthenticated = useCallback(() => {
    if (user && isOnline) {
      void syncRef.current?.syncOnce();
    }
  }, [user, isOnline]);

  // Hierarchy selection coupling
  const handleSelectCategory = (catId: string | null) => {
    setSelectedCategoryId(catId);
    if (!catId) {
      setSelectedSubcategoryId(null);
      setCollectionEditorOpen(false);
      return;
    }
    const currentSub = subcategories.find((s) => s.id === selectedSubcategoryId);
    if (currentSub && currentSub.categoryId !== catId) {
      setSelectedSubcategoryId(null);
      setCollectionEditorOpen(false);
    }
  };

  const handleSelectSubcategory = (catId: string, subId: string | null) => {
    if (subId) {
      const sub = subcategories.find((s) => s.id === subId);
      setSelectedCategoryId(sub?.categoryId ?? catId);
      setSelectedSubcategoryId(subId);
    } else {
      setSelectedSubcategoryId(null);
      setCollectionEditorOpen(false);
    }
  };

  const handleQuickCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const repo = repoRef.current;
    if (!repo || !quickContent.trim()) return;

    const targetSubId =
      selectedSubcategoryId ?? availableSubcategories[0]?.id ?? subcategories[0]?.id;
    if (!targetSubId) {
      setStatusBanner('Crea primero una categoría y una subcategoría para añadir notas.');
      return;
    }

    await repo.createNote({
      subcategoryId: targetSubId,
      content: quickContent,
      comment: quickComment.trim(),
    });
    setQuickContent('');
    setQuickComment('');
    setStatusBanner(null);
    await refreshData();
    triggerSyncIfAuthenticated();
  };

  const handleExportBackup = () => {
    const bundle = createBackupBundle({ categories, subcategories, notes });
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `everlain-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusBanner('Respaldo JSON exportado correctamente.');
  };

  const handleRestoreBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const repo = repoRef.current;
    if (!file || !repo) return;
    const text = await file.text();
    const parsed = parseBackupBundle(text);
    if (!parsed.backup) {
      setStatusBanner(parsed.errors.join(' '));
      return;
    }
    await repo.restoreBackup(parsed.backup);
    await refreshData();
    setStatusBanner(
      `Respaldo restaurado: ${parsed.backup.categories.length} categorías, ${parsed.backup.notes.length} notas.`
    );
    triggerSyncIfAuthenticated();
  };

  const handleAuthChanged = async (
    nextUser: AuthUser | null,
    nextSessionId: string | null = null
  ) => {
    setUser(nextUser);
    setCurrentSessionId(nextSessionId);
    if (!nextUser && deviceMode === 'public' && dbRef.current) {
      // Public mode logout / self-revocation: wipe ephemeral RAM DB, rebind syncRef, clear UI state
      syncRef.current?.dispose();
      await destroyEverlainDatabase(dbRef.current);
      dbRef.current = null;
      sessionStorage.clear();
      setQuickContent('');
      setQuickComment('');
      setGlobalQuery('');
      setContextQuery('');
      setEditingNote(null);
      setCollectionEditorOpen(false);

      const freshDb = await openEverlainDatabase({ deviceMode: 'public' });
      const freshRepo = new EverlainRepository(freshDb, 'local');
      const freshSync = new EverlainSyncEngine(
        freshRepo,
        new HttpSyncTransport(apiBaseUrl),
        'public'
      );
      freshSync.subscribe((snapshot) => {
        setSyncStatus(snapshot);
        void refreshData();
      });
      dbRef.current = freshDb;
      repoRef.current = freshRepo;
      syncRef.current = freshSync;
      await refreshData();
      setStatusBanner('Sesión cerrada y datos temporales eliminados.');
      return;
    }
    if (nextUser && repoRef.current) {
      repoRef.current.setOwnerId(nextUser.id);
      void syncRef.current?.syncOnce();
    }
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Topbar */}
      <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Abrir navegación"
            className="rounded p-1.5 text-slate-600 hover:bg-slate-100 md:hidden dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Menu className="h-4 w-4" />
          </button>
          <span className="flex items-center gap-1.5 text-sm font-bold tracking-tight">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-emerald-500" />
            Everlain
          </span>
          {deviceMode === 'public' && (
            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
              PÚBLICO
            </span>
          )}
        </div>

        {/* Global Search */}
        <div className="relative flex max-w-md flex-1 items-center">
          <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            ref={globalSearchRef}
            type="search"
            value={globalQuery}
            onChange={(e) => setGlobalQuery(e.target.value)}
            placeholder="Buscar en todas las notas y comentarios... (Ctrl+K)"
            aria-label="Buscador global"
            className="w-full rounded-md border border-slate-200 bg-slate-50 py-1 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </div>

        {/* Actions */}
        <div className="flex items-center gap-1">
          {conflicts.length > 0 && (
            <button
              type="button"
              onClick={() => setConflictsOpen(true)}
              className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-200 dark:bg-amber-950 dark:text-amber-200"
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              {conflicts.length}
            </button>
          )}

          <button
            type="button"
            onClick={() => (user ? void syncRef.current?.syncOnce() : setAuthModalOpen(true))}
            title={
              !isOnline
                ? 'Sin conexión (modo offline activo)'
                : user
                  ? `Sincronizar (${syncStatus.pendingCount} pendientes)`
                  : 'Conectar sincronización'
            }
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {!isOnline ? (
              <CloudOff className="h-3.5 w-3.5 text-amber-500" />
            ) : syncStatus.state === 'syncing' ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin text-emerald-600" />
            ) : (
              <Cloud className="h-3.5 w-3.5 text-emerald-600" />
            )}
            <span className="hidden sm:inline">
              {!isOnline ? 'Offline' : user ? 'Sincronizado' : 'Local'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setImporterOpen(true)}
            title="Importación masiva"
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Upload className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Importar</span>
          </button>

          <button
            type="button"
            onClick={handleExportBackup}
            title="Exportar respaldo JSON"
            aria-label="Exportar respaldo JSON"
            className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" />
          </button>

          <label
            title="Restaurar respaldo JSON"
            className="cursor-pointer rounded-md px-1.5 py-1 text-[11px] font-medium text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <span className="hidden xl:inline">Restaurar</span>
            <input
              type="file"
              accept=".json"
              onChange={(e) => void handleRestoreBackupFile(e)}
              className="sr-only"
            />
          </label>

          <button
            type="button"
            onClick={() => setLocked(true)}
            title="Bloquear interfaz"
            aria-label="Bloquear interfaz"
            className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Lock className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setDarkMode((d) => !d)}
            title={darkMode ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
            aria-label="Alternar tema"
            className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => setAuthModalOpen(true)}
            title="Cuenta y modo de dispositivo"
            aria-label="Cuenta y modo de dispositivo"
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <User className="h-3.5 w-3.5" />
            <span className="hidden md:inline">{user ? user.name : 'Cuenta'}</span>
          </button>
        </div>
      </header>

      {/* Main layout */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <Sidebar
          categories={categories}
          subcategories={subcategories}
          notes={notes}
          selectedCategoryId={selectedCategoryId}
          selectedSubcategoryId={selectedSubcategoryId}
          onSelectAll={() => handleSelectCategory(null)}
          onSelectCategory={(catId) => handleSelectCategory(catId)}
          onSelectSubcategory={(catId, subId) => handleSelectSubcategory(catId, subId)}
          onCreateCategory={async (name) => {
            await repoRef.current?.createCategory(name);
            await refreshData();
            triggerSyncIfAuthenticated();
          }}
          onUpdateCategory={async (id, name) => {
            await repoRef.current?.updateCategory(id, name);
            await refreshData();
            triggerSyncIfAuthenticated();
          }}
          onDeleteCategory={async (id) => {
            await repoRef.current?.deleteCategory(id);
            if (selectedCategoryId === id) {
              setSelectedCategoryId(null);
              setSelectedSubcategoryId(null);
            }
            await refreshData();
            triggerSyncIfAuthenticated();
          }}
          onCreateSubcategory={async (categoryId, name) => {
            await repoRef.current?.createSubcategory(categoryId, name);
            await refreshData();
            triggerSyncIfAuthenticated();
          }}
          onUpdateSubcategory={async (id, name) => {
            await repoRef.current?.updateSubcategory(id, { name });
            await refreshData();
            triggerSyncIfAuthenticated();
          }}
          onDeleteSubcategory={async (id) => {
            await repoRef.current?.deleteSubcategory(id);
            if (selectedSubcategoryId === id) {
              setSelectedSubcategoryId(null);
            }
            await refreshData();
            triggerSyncIfAuthenticated();
          }}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
        />

        <main className="flex min-w-0 flex-1 flex-col overflow-y-auto p-4">
          {statusBanner && (
            <div
              role="status"
              aria-live="polite"
              className="mb-3 flex items-center justify-between rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200"
            >
              <span>{statusBanner}</span>
              <button
                type="button"
                onClick={() => setStatusBanner(null)}
                className="font-semibold hover:underline"
              >
                Cerrar
              </button>
            </div>
          )}

          {/* Quick Create & Coupled Filters */}
          <section className="mb-4 rounded-lg border border-slate-200 bg-white p-3 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <form onSubmit={(e) => void handleQuickCreate(e)} className="space-y-2.5">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                <select
                  aria-label="Filtrar por categoría"
                  value={selectedCategoryId ?? ''}
                  onChange={(e) => handleSelectCategory(e.target.value || null)}
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="">Todas las categorías</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filtrar por subcategoría"
                  value={selectedSubcategoryId ?? ''}
                  onChange={(e) => {
                    const subId = e.target.value || null;
                    if (!subId) {
                      setSelectedSubcategoryId(null);
                      setCollectionEditorOpen(false);
                    } else {
                      const sub = subcategories.find((s) => s.id === subId);
                      if (sub) handleSelectSubcategory(sub.categoryId, sub.id);
                    }
                  }}
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="">Todas las subcategorías</option>
                  {availableSubcategories.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>

                <input
                  type="search"
                  value={contextQuery}
                  onChange={(e) => setContextQuery(e.target.value)}
                  placeholder="Filtrar lista actual..."
                  aria-label="Búsqueda contextual"
                  className="rounded-md border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs focus:bg-white dark:border-slate-700 dark:bg-slate-950"
                />

                <div className="flex items-center justify-end gap-1">
                  <div
                    role="group"
                    aria-label="Modo de visualización"
                    className="inline-flex rounded-md border border-slate-200 p-0.5 dark:border-slate-700"
                  >
                    {(
                      [
                        { id: 'auto', label: 'Auto', icon: Sparkles },
                        { id: 'compact', label: 'Compacto', icon: LayoutGrid },
                        { id: 'rows', label: 'Filas', icon: List },
                      ] as const
                    ).map(({ id, label, icon: Icon }) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setViewMode(id)}
                        className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium ${
                          viewMode === id
                            ? 'bg-emerald-600 text-white'
                            : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                        }`}
                      >
                        <Icon className="h-3 w-3" />
                        <span className="hidden xl:inline">{label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_0.6fr_auto]">
                <input
                  type="text"
                  value={quickContent}
                  onChange={(e) => setQuickContent(e.target.value)}
                  placeholder="Nueva nota (conserva espacios exactos)..."
                  aria-label="Contenido de nueva nota"
                  className="rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
                <input
                  type="text"
                  value={quickComment}
                  onChange={(e) => setQuickComment(e.target.value)}
                  placeholder="Comentario opcional..."
                  aria-label="Comentario opcional de nueva nota"
                  className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
                />
                <button
                  type="submit"
                  disabled={!quickContent.trim()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-md bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Añadir
                </button>
              </div>
            </form>
          </section>

          {/* Header bar for active list */}
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Mostrando <strong className="text-slate-900 dark:text-slate-100">{visibleNotes.length}</strong>{' '}
              {visibleNotes.length === 1 ? 'nota' : 'notas'}
              {selectedCategoryId && ` en ${categoryNameById.get(selectedCategoryId) ?? ''}`}
              {selectedSubcategoryId && ` / ${subcategoryNameById.get(selectedSubcategoryId) ?? ''}`}
            </div>

            {activeSubcategory && (
              <button
                type="button"
                onClick={() => setCollectionEditorOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Edit3 className="h-3.5 w-3.5" />
                {collectionEditorOpen ? 'Volver a vista de lista' : 'Editor de colección'}
              </button>
            )}
          </div>

          {/* Collection Editor OR Intelligent Note List */}
          {collectionEditorOpen && activeSubcategory ? (
            <CollectionEditor
              subcategory={activeSubcategory}
              notes={notes.filter((n) => n.subcategoryId === activeSubcategory.id)}
              onCreateNote={async (input) => {
                await repoRef.current?.createNote(input);
                await refreshData();
                triggerSyncIfAuthenticated();
              }}
              onUpdateNote={async (id, patch) => {
                await repoRef.current?.updateNote(id, patch);
                await refreshData();
                triggerSyncIfAuthenticated();
              }}
              onDeleteNote={async (id) => {
                await repoRef.current?.deleteNote(id);
                await refreshData();
                triggerSyncIfAuthenticated();
              }}
              onClose={() => setCollectionEditorOpen(false)}
            />
          ) : visibleNotes.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white/60 p-8 text-center dark:border-slate-800 dark:bg-slate-900/40">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                No hay notas que coincidan con el filtro actual.
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Crea una nota arriba o usa el importador masivo para añadir varias a la vez.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Tag-represented notes */}
              {visibleNotes.some((n) => resolveNoteRepresentation(n, viewMode) === 'tag') && (
                <div className="flex flex-wrap gap-1.5">
                  {visibleNotes
                    .filter((n) => resolveNoteRepresentation(n, viewMode) === 'tag')
                    .map((note) => {
                      const commentDisplay = formatCommentDisplay(note.comment);
                      return (
                        <button
                          key={note.id}
                          type="button"
                          onClick={() => setEditingNote(note)}
                          className="group inline-flex max-w-full items-baseline gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-left text-xs shadow-2xs transition hover:border-emerald-400 hover:bg-emerald-50/40 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-emerald-700"
                        >
                          <span className="font-mono whitespace-pre-wrap text-slate-900 dark:text-slate-100">
                            {note.content}
                          </span>
                          {commentDisplay && (
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              {commentDisplay}
                            </span>
                          )}
                        </button>
                      );
                    })}
                </div>
              )}

              {/* Row-represented notes */}
              {visibleNotes.some((n) => resolveNoteRepresentation(n, viewMode) === 'row') && (
                <div className="divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
                  {visibleNotes
                    .filter((n) => resolveNoteRepresentation(n, viewMode) === 'row')
                    .map((note) => {
                      const commentDisplay = formatCommentDisplay(note.comment);
                      return (
                        <button
                          key={note.id}
                          type="button"
                          onClick={() => setEditingNote(note)}
                          className="flex w-full items-start justify-between gap-3 px-3.5 py-2.5 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/60"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="font-mono text-xs whitespace-pre-wrap text-slate-900 dark:text-slate-100">
                              {note.content}
                              {commentDisplay && (
                                <span className="ml-2 font-sans text-xs text-slate-500 dark:text-slate-400">
                                  {commentDisplay}
                                </span>
                              )}
                            </div>
                          </div>
                          <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                            {subcategoryNameById.get(note.subcategoryId) ?? ''}
                          </span>
                        </button>
                      );
                    })}
                </div>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Modals */}
      {editingNote && (
        <NoteEditorModal
          note={editingNote}
          categories={categories}
          subcategories={subcategories}
          onSave={async (id, patch) => {
            await repoRef.current?.updateNote(id, patch);
            await refreshData();
            triggerSyncIfAuthenticated();
          }}
          onDelete={async (id) => {
            await repoRef.current?.deleteNote(id);
            await refreshData();
            triggerSyncIfAuthenticated();
          }}
          onClose={() => setEditingNote(null)}
        />
      )}

      {importerOpen && (
        <ImporterModal
          categories={categories}
          subcategories={subcategories}
          existingNotes={notes}
          initialCategoryId={selectedCategoryId}
          initialSubcategoryId={selectedSubcategoryId}
          onImport={async (subcategoryId, items) => {
            const repo = repoRef.current;
            if (!repo) return;
            for (const item of items) {
              await repo.createNote({
                subcategoryId,
                content: item.content,
                comment: item.comment,
              });
            }
            await refreshData();
            setStatusBanner(`Importadas ${items.length} notas correctamente.`);
            triggerSyncIfAuthenticated();
          }}
          onClose={() => setImporterOpen(false)}
        />
      )}

      {conflictsOpen && (
        <ConflictModal
          conflicts={conflicts}
          onResolve={async (conflictId, resolution, mergedFields) => {
            await repoRef.current?.resolveConflict(conflictId, resolution, mergedFields);
            await refreshData();
            triggerSyncIfAuthenticated();
          }}
          onClose={() => setConflictsOpen(false)}
        />
      )}

      {authModalOpen && (
        <AuthModal
          authClient={authClient}
          user={user}
          currentSessionId={currentSessionId}
          deviceMode={deviceMode}
          onChangeDeviceMode={(mode) => setDeviceMode(mode)}
          onAuthChanged={handleAuthChanged}
          onClose={() => setAuthModalOpen(false)}
        />
      )}

      {locked && (
        <LockScreen
          pinRecord={deviceMode === 'personal' ? pinRecord : null}
          onSetPinRecord={handleSetPinRecord}
          onUnlock={() => setLocked(false)}
        />
      )}
    </div>
  );
}

export default App;
