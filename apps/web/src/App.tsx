import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Cloud,
  CloudOff,
  Copy,
  Download,
  Edit3,
  FolderInput,
  Layers,
  LayoutGrid,
  List,
  Lock,
  Menu,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import {
  createBackupBundle,
  EverlainSearchIndex,
  FetchGitHubApiAdapter,
  formatCommentDisplay,
  getSubcategoriesForCategory,
  GitHubEncryptedSyncClient,
  resolveNoteRepresentation,
  type BackupRestoreMode,
  type Category,
  type DeviceMode,
  type EverlainBackup,
  type Note,
  type Subcategory,
  type SyncConflict,
  type ViewMode,
} from '@everlain/core';
import {
  closeEverlainDatabase,
  openEverlainDatabase,
  type EverlainDatabase,
} from './db/database';
import { EverlainRepository } from './db/repository';
import { EverlainSyncEngine, HttpSyncTransport, type SyncStatusSnapshot } from './sync/syncEngine';
import { EverlainAuthClient, type AuthUser } from './auth/authClient';
import {
  getStoredApiBaseUrl,
  isStaticGitHubPagesHost,
  resolveApiBaseUrl,
  setStoredApiBaseUrl,
} from './config/apiBaseUrl';
import { Sidebar } from './components/Sidebar';
import { NoteEditorModal } from './components/NoteEditorModal';
import { CollectionEditor } from './components/CollectionEditor';
import { ImporterModal } from './components/ImporterModal';
import { ConflictModal } from './components/ConflictModal';
import { LockScreen, type StoredPinRecord } from './components/LockScreen';
import { ConfirmDialog, type ConfirmDialogState } from './components/ConfirmDialog';
import { TrashModal } from './components/TrashModal';
import { BackupRestoreModal } from './components/BackupRestoreModal';
import { DuplicatesModal } from './components/DuplicatesModal';
import { EverlainLogo } from './components/EverlainLogo';
import {
  INITIAL_GITHUB_SYNC_SESSION,
  type GitHubSyncSessionState,
} from './components/GitHubSyncPanel';
import type { SettingsTabId } from './components/SettingsModal';

const LazySettingsModal = React.lazy(() =>
  import('./components/SettingsModal').then((m) => ({ default: m.SettingsModal }))
);
const LazyDocumentView = React.lazy(() =>
  import('./components/DocumentView').then((m) => ({ default: m.DocumentView }))
);

const INACTIVITY_LOCK_MS = 15 * 60 * 1000;
const PIN_STORAGE_KEY = 'everlain_lock_pin_v1';
const THEME_STORAGE_KEY = 'everlain_theme_v1';
const GITHUB_REPO_CONFIG_KEY = 'everlain_github_repo_v1';

function readStoredGithubRepoConfig(): Pick<GitHubSyncSessionState, 'enabled' | 'repoSlug' | 'branch'> {
  if (typeof localStorage === 'undefined') {
    return { enabled: false, repoSlug: '', branch: 'main' };
  }
  try {
    const raw = localStorage.getItem(GITHUB_REPO_CONFIG_KEY);
    if (!raw) return { enabled: false, repoSlug: '', branch: 'main' };
    const parsed = JSON.parse(raw) as Partial<Pick<GitHubSyncSessionState, 'enabled' | 'repoSlug' | 'branch'>>;
    return {
      enabled: Boolean(parsed.enabled),
      repoSlug: typeof parsed.repoSlug === 'string' ? parsed.repoSlug : '',
      branch: typeof parsed.branch === 'string' && parsed.branch.trim() ? parsed.branch : 'main',
    };
  } catch {
    return { enabled: false, repoSlug: '', branch: 'main' };
  }
}

type SortOrderMode = 'manual' | 'alpha' | 'recent';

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

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function App() {
  const [deviceMode, setDeviceMode] = useState<DeviceMode>('personal');
  const [darkMode, setDarkMode] = useState(() => {
    if (typeof localStorage === 'undefined') return false;
    return localStorage.getItem(THEME_STORAGE_KEY) === 'dark';
  });
  const [viewMode, setViewMode] = useState<ViewMode>('auto');
  const [groupedView, setGroupedView] = useState(true);
  const [sortMode, setSortMode] = useState<SortOrderMode>('manual');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [categories, setCategories] = useState<Category[]>([]);
  const [subcategories, setSubcategories] = useState<Subcategory[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [trash, setTrash] = useState<{
    categories: Category[];
    subcategories: Subcategory[];
    notes: Note[];
  }>({ categories: [], subcategories: [], notes: [] });
  const [conflicts, setConflicts] = useState<SyncConflict[]>([]);

  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [selectedSubcategoryId, setSelectedSubcategoryId] = useState<string | null>(null);

  const [globalQuery, setGlobalQuery] = useState('');
  const [contextQuery, setContextQuery] = useState('');

  const [quickContent, setQuickContent] = useState('');
  const [quickComment, setQuickComment] = useState('');
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [undoAction, setUndoAction] = useState<{ label: string; run: () => Promise<void> } | null>(
    null
  );
  const [savedIndicator, setSavedIndicator] = useState<string | null>(null);

  // UX-03 Multi-select & Context Menu
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedNoteIds, setSelectedNoteIds] = useState<Set<string>>(new Set());
  const [moveTargetSubId, setMoveTargetSubId] = useState('');
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    note: Note;
  } | null>(null);

  // Modals
  const [editingNote, setEditingNote] = useState<Note | null>(null);
  const [collectionEditorOpen, setCollectionEditorOpen] = useState(false);
  const [importerOpen, setImporterOpen] = useState(false);
  const [conflictsOpen, setConflictsOpen] = useState(false);
  const [trashOpen, setTrashOpen] = useState(false);
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [duplicatesOpen, setDuplicatesOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTabId>('account');
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);

  const [locked, setLocked] = useState(false);
  const [dbReady, setDbReady] = useState(false);
  const [pinRecord, setPinRecord] = useState<StoredPinRecord | null>(() => readStoredPin());
  const [customApiUrl, setCustomApiUrl] = useState<string>(() => getStoredApiBaseUrl());
  const [githubSyncSession, setGithubSyncSession] = useState<GitHubSyncSessionState>(() => {
    const stored = readStoredGithubRepoConfig();
    return {
      ...INITIAL_GITHUB_SYNC_SESSION,
      ...stored,
      syncState: stored.enabled ? 'disconnected' : 'disabled',
    };
  });

  const handleUpdateGithubSyncSession = useCallback(
    (updater: (prev: GitHubSyncSessionState) => GitHubSyncSessionState) => {
      setGithubSyncSession((prev) => {
        const next = updater(prev);
        // Keep ref synchronously up to date so rapid edits NEVER push a stale headSha!
        githubSessionRef.current = next;
        // Persist ONLY non-secret repo coordinates in personal mode; NEVER write token or passphrase!
        if (deviceMode === 'personal' && typeof localStorage !== 'undefined') {
          try {
            localStorage.setItem(
              GITHUB_REPO_CONFIG_KEY,
              JSON.stringify({
                enabled: next.enabled,
                repoSlug: next.repoSlug,
                branch: next.branch,
              })
            );
          } catch {
            // ignore storage quota errors
          }
        }
        return next;
      });
    },
    [deviceMode]
  );

  const [user, setUser] = useState<AuthUser | null>(null);
  const [selfHostDetected, setSelfHostDetected] = useState(false);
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
  const githubSessionRef = useRef<GitHubSyncSessionState>(githubSyncSession);
  const githubAutoSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const githubAutoSyncInFlightRef = useRef(false);
  const githubAutoSyncDirtyRef = useRef(false);
  const apiBaseUrl = useMemo(
    () => resolveApiBaseUrl(undefined, undefined, customApiUrl),
    [customApiUrl]
  );
  const authClient = useMemo(() => new EverlainAuthClient(apiBaseUrl), [apiBaseUrl]);
  const globalSearchRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isStaticGitHubPagesHost()) return;
    let active = true;
    const probe = async () => {
      try {
        const res = await fetch(`${apiBaseUrl}/api/health`, { cache: 'no-store' });
        if (!res.ok) return;
        const json = (await res.json()) as { status?: string; service?: string };
        if (active && json.status === 'ok' && json.service === 'everlain-api') {
          setSelfHostDetected(true);
          const sessionInfo = await authClient.getSession();
          if (active && sessionInfo.authenticated && sessionInfo.user) {
            setUser(sessionInfo.user);
            repoRef.current?.setOwnerId(sessionInfo.user.id);
            void syncRef.current?.syncOnce();
          }
        }
      } catch {
        // Offline or no local API server running -> stay 100% local-first silently
      }
    };
    void probe();
    return () => {
      active = false;
    };
  }, [apiBaseUrl, authClient]);

  useEffect(() => {
    githubSessionRef.current = githubSyncSession;
  }, [githubSyncSession]);

  const runSerializedGithubPush = useCallback(async () => {
    const current = githubSessionRef.current;
    const repo = repoRef.current;
    if (
      !repo ||
      !current.enabled ||
      !current.token ||
      !current.passphrase ||
      (current.syncState !== 'connected' && current.syncState !== 'syncing')
    ) {
      return;
    }
    if (githubAutoSyncInFlightRef.current) {
      githubAutoSyncDirtyRef.current = true;
      return;
    }

    const parts = current.repoSlug.trim().split('/').filter(Boolean);
    if (parts.length !== 2) return;

    githubAutoSyncInFlightRef.current = true;
    githubAutoSyncDirtyRef.current = false;
    handleUpdateGithubSyncSession((p) => ({ ...p, syncState: 'syncing' }));

    try {
      const fullExport = await repo.exportAllForSync();
      const client = new GitHubEncryptedSyncClient(
        new FetchGitHubApiAdapter(current.token.trim()),
        { owner: parts[0], repo: parts[1], branch: current.branch.trim() || 'main' },
        `everlain-${current.userId || 'personal'}`
      );
      let res = await client.pushEncryptedSnapshot({
        dataset: fullExport,
        passphrase: current.passphrase,
        expectedHeadSha: githubSessionRef.current.headSha,
      });

      // If remote advanced with ZERO conflicting note edits, auto-merge and retry once cleanly!
      if (res.status === 'conflict' && res.remoteBackup && (res.conflicts?.length ?? 0) === 0) {
        await repo.restoreBackup(res.remoteBackup, {
          mode: 'merge',
          confirmReplace: false,
          preferNewerByTimestamp: true,
        });
        await refreshData();
        const mergedExport = await repo.exportAllForSync();
        res = await client.pushEncryptedSnapshot({
          dataset: mergedExport,
          passphrase: current.passphrase,
          expectedHeadSha: res.headCommitSha,
        });
      }

      if (res.status === 'conflict') {
        handleUpdateGithubSyncSession((p) => ({
          ...p,
          syncState: 'conflict',
          lastResult: `Conflicto detectado con revisión #${res.revision}. Abre Cuenta y GitHub para fusionar.`,
        }));
        return;
      }
      handleUpdateGithubSyncSession((p) => ({
        ...p,
        headSha: res.headCommitSha,
        syncState: 'connected',
        lastResult: `Auto-sincronizado con GitHub (revisión #${res.revision}).`,
      }));
      setSavedIndicator('Sincronizado con GitHub');
    } catch (err) {
      // NEVER close the session on transient network/API errors!
      handleUpdateGithubSyncSession((p) => ({
        ...p,
        syncState: 'connected',
        lastResult: `Guardado localmente (reintento GitHub pendiente: ${err instanceof Error ? err.message : 'red'}).`,
      }));
    } finally {
      githubAutoSyncInFlightRef.current = false;
      // Drain any edits made while this push was in flight!
      if (
        githubAutoSyncDirtyRef.current &&
        githubSessionRef.current.syncState === 'connected' &&
        githubSessionRef.current.token
      ) {
        void runSerializedGithubPush();
      }
    }
  }, [handleUpdateGithubSyncSession]);

  const scheduleGithubAutoSync = useCallback(() => {
    const sess = githubSessionRef.current;
    if (
      !sess.enabled ||
      !sess.autoSync ||
      (sess.syncState !== 'connected' && sess.syncState !== 'syncing') ||
      !sess.token ||
      !sess.passphrase ||
      (typeof navigator !== 'undefined' && navigator.onLine === false)
    ) {
      return;
    }
    githubAutoSyncDirtyRef.current = true;
    if (githubAutoSyncInFlightRef.current) {
      return;
    }
    if (githubAutoSyncTimerRef.current) {
      clearTimeout(githubAutoSyncTimerRef.current);
    }
    githubAutoSyncTimerRef.current = setTimeout(() => {
      githubAutoSyncTimerRef.current = null;
      void runSerializedGithubPush();
    }, 900);
  }, [runSerializedGithubPush]);

  const handleChangeApiBaseUrl = useCallback(
    (nextUrl: string) => {
      const normalized = setStoredApiBaseUrl(nextUrl, deviceMode);
      setCustomApiUrl(normalized);
    },
    [deviceMode]
  );

  const markSaved = useCallback(() => {
    setSavedIndicator('Guardado localmente');
    scheduleGithubAutoSync();
  }, [scheduleGithubAutoSync]);

  const refreshData = useCallback(async () => {
    const repo = repoRef.current;
    if (!repo) return;
    const [cats, subs, allNotes, trashItems, openConflicts, pending] = await Promise.all([
      repo.listCategories(),
      repo.listSubcategories(),
      repo.listNotes(),
      repo.listTrash(),
      repo.listConflicts(),
      repo.listPendingMutations(),
    ]);
    setCategories(cats);
    setSubcategories(subs);
    setNotes(allNotes);
    setTrash(trashItems);
    setConflicts(openConflicts);
    setSyncStatus((prev) => ({
      ...prev,
      pendingCount: pending.length,
      conflictCount: openConflicts.length,
    }));
  }, []);

  // Initialize local DB IMMEDIATELY (Personal Edition is 100% local-first and NEVER blocks on a remote API)
  useEffect(() => {
    let active = true;
    setDbReady(false);

    const init = async () => {
      try {
        if (syncRef.current) {
          syncRef.current.dispose();
          syncRef.current = null;
        }
        if (dbRef.current) {
          await closeEverlainDatabase(dbRef.current);
          dbRef.current = null;
        }

        // Only query optional remote server session BEFORE opening DB if the user explicitly configured a custom API URL
        const hasExplicitCustomApi = Boolean(customApiUrl.trim());
        const sessionInfo = hasExplicitCustomApi
          ? await authClient.getSession()
          : { authenticated: false, user: null, session: null };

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
        if (active) setDbReady(true);

        if (active && sessionInfo.authenticated && sessionInfo.user) {
          setUser(sessionInfo.user);
          repo.setOwnerId(sessionInfo.user.id);
          void syncEngine.syncOnce();
        }
      } catch (err) {
        if (active) {
          setStatusBanner(
            `Error al inicializar almacenamiento local: ${err instanceof Error ? err.message : String(err)}`
          );
        }
      }
    };

    void init();

    return () => {
      active = false;
      syncRef.current?.dispose();
    };
  }, [deviceMode, authClient, apiBaseUrl, customApiUrl, refreshData]);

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

  // Close context menu on outside click / Escape
  useEffect(() => {
    const close = () => setContextMenu(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, []);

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

  const indexedSearch = useMemo(() => {
    const idx = new EverlainSearchIndex();
    idx.rebuild(notes);
    return idx;
  }, [notes]);

  const availableSubcategories = useMemo(
    () => getSubcategoriesForCategory(subcategories, selectedCategoryId),
    [subcategories, selectedCategoryId]
  );

  const activeSubcategory = useMemo(
    () => subcategories.find((s) => s.id === selectedSubcategoryId) ?? null,
    [subcategories, selectedSubcategoryId]
  );

  const visibleNotes = useMemo(() => {
    const combinedQuery = [globalQuery.trim(), contextQuery.trim()].filter(Boolean).join(' ');
    const list = indexedSearch.search(combinedQuery, {
      categoryId: selectedCategoryId,
      subcategoryId: selectedSubcategoryId,
    });
    if (sortMode === 'alpha') {
      return [...list].sort((a, b) => a.content.localeCompare(b.content));
    }
    if (sortMode === 'recent') {
      return [...list].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    }
    return [...list].sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt));
  }, [indexedSearch, globalQuery, contextQuery, selectedCategoryId, selectedSubcategoryId, sortMode]);

  // Keyboard shortcuts: Ctrl+K (search) and Ctrl+C / Cmd+C (copy selected notes)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        globalSearchRef.current?.focus();
      }
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === 'c' &&
        selectedNoteIds.size > 0 &&
        !(document.activeElement instanceof HTMLInputElement) &&
        !(document.activeElement instanceof HTMLTextAreaElement)
      ) {
        const selected = visibleNotes.filter((n) => selectedNoteIds.has(n.id));
        if (selected.length > 0) {
          e.preventDefault();
          const joined = selected
            .map((n) => (n.comment ? `${n.content} (${n.comment})` : n.content))
            .join('\n');
          void copyTextToClipboard(joined).then(() => {
            setStatusBanner(`Copiadas ${selected.length} notas al portapapeles.`);
          });
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedNoteIds, visibleNotes]);

  const categoryNameById = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories]
  );
  const subcategoryNameById = useMemo(
    () => new Map(subcategories.map((s) => [s.id, s.name])),
    [subcategories]
  );

  // UX-04 Subcategory grouping when viewing a category or all notes
  const groupedNoteSections = useMemo(() => {
    const map = new Map<string, { id: string; title: string; notes: Note[] }>();
    for (const note of visibleNotes) {
      const subName = subcategoryNameById.get(note.subcategoryId);
      const groupId = subName ? note.subcategoryId : '__unassigned__';
      const title = subName ?? 'Sin subcategoría';
      const existing = map.get(groupId);
      if (existing) {
        existing.notes.push(note);
      } else {
        map.set(groupId, { id: groupId, title, notes: [note] });
      }
    }
    return Array.from(map.values()).sort((a, b) => {
      if (a.id === '__unassigned__') return 1;
      if (b.id === '__unassigned__') return -1;
      return a.title.localeCompare(b.title);
    });
  }, [visibleNotes, subcategoryNameById]);

  const showGroupedLayout = groupedView && !selectedSubcategoryId && groupedNoteSections.length > 0;

  const trashCount = trash.categories.length + trash.subcategories.length + trash.notes.length;

  const triggerSyncIfAuthenticated = useCallback(() => {
    if (user && isOnline) {
      void syncRef.current?.syncOnce();
    }
  }, [user, isOnline]);

  // Hierarchy selection coupling
  const handleSelectCategory = (catId: string | null) => {
    setSelectedCategoryId(catId);
    setSelectedNoteIds(new Set());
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
    setSelectedNoteIds(new Set());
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
    markSaved();
    await refreshData();
    triggerSyncIfAuthenticated();
  };

  // UX-01 Confirmed deletion handlers with Undo & Trash
  const requestDeleteNote = (note: Note) => {
    setConfirmDialog({
      title: 'Enviar nota a la papelera',
      message: `¿Deseas eliminar la nota "${note.content.slice(0, 80)}"?`,
      consequence: 'La nota se moverá a la papelera y podrás restaurarla o deshacer esta acción.',
      confirmLabel: 'Enviar a papelera',
      onConfirm: async () => {
        await repoRef.current?.deleteNote(note.id);
        setSelectedNoteIds((prev) => {
          const next = new Set(prev);
          next.delete(note.id);
          return next;
        });
        markSaved();
        await refreshData();
        setStatusBanner('Nota enviada a la papelera.');
        setUndoAction({
          label: 'Deshacer eliminación',
          run: async () => {
            await repoRef.current?.restoreNote(note.id);
            await refreshData();
            setStatusBanner('Nota restaurada.');
            setUndoAction(null);
          },
        });
        triggerSyncIfAuthenticated();
      },
    });
  };

  const requestDeleteCategory = async (catId: string) => {
    const repo = repoRef.current;
    if (!repo) return;
    const cat = categories.find((c) => c.id === catId);
    const impact = await repo.getDeleteImpact('category', catId);
    setConfirmDialog({
      title: `Eliminar categoría "${cat?.name ?? ''}"`,
      message: 'Esta acción enviará la categoría y todo su contenido a la papelera.',
      consequence: `Impacto: ${impact.subcategoriesAffected} subcategoría(s) y ${impact.notesAffected} nota(s) serán movidas a la papelera.`,
      confirmLabel: 'Eliminar categoría',
      onConfirm: async () => {
        await repo.deleteCategory(catId);
        if (selectedCategoryId === catId) {
          setSelectedCategoryId(null);
          setSelectedSubcategoryId(null);
        }
        markSaved();
        await refreshData();
        setStatusBanner('Categoría movida a la papelera.');
        setUndoAction({
          label: 'Deshacer eliminación',
          run: async () => {
            await repo.restoreCategory(catId, true);
            await refreshData();
            setStatusBanner('Categoría y contenido restaurados.');
            setUndoAction(null);
          },
        });
        triggerSyncIfAuthenticated();
      },
    });
  };

  const requestDeleteSubcategory = async (subId: string) => {
    const repo = repoRef.current;
    if (!repo) return;
    const sub = subcategories.find((s) => s.id === subId);
    const impact = await repo.getDeleteImpact('subcategory', subId);
    setConfirmDialog({
      title: `Eliminar subcategoría "${sub?.name ?? ''}"`,
      message: 'Esta acción enviará la subcategoría y sus notas a la papelera.',
      consequence: `Impacto: ${impact.notesAffected} nota(s) serán movidas a la papelera.`,
      confirmLabel: 'Eliminar subcategoría',
      onConfirm: async () => {
        await repo.deleteSubcategory(subId);
        if (selectedSubcategoryId === subId) {
          setSelectedSubcategoryId(null);
        }
        markSaved();
        await refreshData();
        setStatusBanner('Subcategoría movida a la papelera.');
        setUndoAction({
          label: 'Deshacer eliminación',
          run: async () => {
            await repo.restoreSubcategory(subId, true);
            await refreshData();
            setStatusBanner('Subcategoría y notas restauradas.');
            setUndoAction(null);
          },
        });
        triggerSyncIfAuthenticated();
      },
    });
  };

  const handleCopySingleNote = async (note: Note) => {
    const text = note.comment ? `${note.content} (${note.comment})` : note.content;
    await copyTextToClipboard(text);
    setStatusBanner('Nota copiada al portapapeles.');
  };

  const toggleNoteSelection = (noteId: string) => {
    setSelectedNoteIds((prev) => {
      const next = new Set(prev);
      if (next.has(noteId)) next.delete(noteId);
      else next.add(noteId);
      return next;
    });
  };

  const handleBulkCopy = async () => {
    const selected = visibleNotes.filter((n) => selectedNoteIds.has(n.id));
    if (selected.length === 0) return;
    const text = selected
      .map((n) => (n.comment ? `${n.content} (${n.comment})` : n.content))
      .join('\n');
    await copyTextToClipboard(text);
    setStatusBanner(`Copiadas ${selected.length} notas seleccionadas.`);
  };

  const handleBulkExport = () => {
    const selected = visibleNotes.filter((n) => selectedNoteIds.has(n.id));
    if (selected.length === 0) return;
    const selectedSubIds = new Set(selected.map((n) => n.subcategoryId));
    const selectedCatIds = new Set(selected.map((n) => n.categoryId));
    const bundle = createBackupBundle({
      categories: categories.filter((c) => selectedCatIds.has(c.id)),
      subcategories: subcategories.filter((s) => selectedSubIds.has(s.id)),
      notes: selected,
    });
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `everlain-seleccion-${selected.length}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusBanner(`Exportadas ${selected.length} notas seleccionadas con su estructura.`);
  };

  const handleBulkMove = async () => {
    if (!moveTargetSubId || selectedNoteIds.size === 0 || !repoRef.current) return;
    const ids = Array.from(selectedNoteIds);
    await repoRef.current.moveNotes(ids, moveTargetSubId);
    setSelectedNoteIds(new Set());
    markSaved();
    await refreshData();
    setStatusBanner(`Movidas ${ids.length} notas.`);
    triggerSyncIfAuthenticated();
  };

  const requestBulkDelete = () => {
    const ids = Array.from(selectedNoteIds);
    if (ids.length === 0) return;
    setConfirmDialog({
      title: `Eliminar ${ids.length} notas seleccionadas`,
      message: `¿Confirmas enviar ${ids.length} notas seleccionadas a la papelera?`,
      consequence: 'Todas las notas seleccionadas podrán restaurarse desde la papelera o mediante Deshacer.',
      confirmLabel: `Eliminar ${ids.length} notas`,
      onConfirm: async () => {
        const repo = repoRef.current;
        if (!repo) return;
        for (const id of ids) {
          await repo.deleteNote(id);
        }
        setSelectedNoteIds(new Set());
        markSaved();
        await refreshData();
        setStatusBanner(`${ids.length} notas enviadas a la papelera.`);
        setUndoAction({
          label: 'Deshacer eliminación masiva',
          run: async () => {
            for (const id of ids) {
              await repo.restoreNote(id);
            }
            await refreshData();
            setStatusBanner(`${ids.length} notas restauradas.`);
            setUndoAction(null);
          },
        });
        triggerSyncIfAuthenticated();
      },
    });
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
    setStatusBanner(
      `Respaldo estructural v2 exportado (${bundle.manifest.counts.categories} cat, ${bundle.manifest.counts.subcategories} sub, ${bundle.manifest.counts.notes} notas).`
    );
  };

  const handleRestoreBackup = async (
    backup: EverlainBackup,
    options: {
      mode: BackupRestoreMode;
      confirmReplace: boolean;
      preferNewerByTimestamp?: boolean;
      skipAutoSync?: boolean;
    }
  ) => {
    const repo = repoRef.current;
    if (!repo) return;
    const summary = await repo.restoreBackup(backup, options);
    if (!options.skipAutoSync) {
      markSaved();
    } else {
      setSavedIndicator('Sincronizado con GitHub');
    }
    await refreshData();
    setStatusBanner(
      `Datos actualizados: ${summary.addedCategories} cat, ${summary.addedSubcategories} sub, ${summary.addedNotes} notas.`
    );
    if (!options.skipAutoSync) {
      triggerSyncIfAuthenticated();
    }
  };

  const renderNoteCollection = (list: Note[]) => {
    const tagNotes = list.filter((n) => resolveNoteRepresentation(n, viewMode) === 'tag');
    const rowNotes = list.filter((n) => resolveNoteRepresentation(n, viewMode) === 'row');

    return (
      <div className="space-y-2.5">
        {tagNotes.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {tagNotes.map((note) => {
              const commentDisplay = formatCommentDisplay(note.comment);
              const isSelected = selectedNoteIds.has(note.id);
              return (
                <div
                  key={note.id}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setContextMenu({ x: e.clientX, y: e.clientY, note });
                  }}
                  className={`group inline-flex max-w-full items-center gap-1 rounded-md border px-2 py-1 text-xs shadow-2xs transition ${
                    isSelected
                      ? 'border-emerald-500 bg-emerald-50 dark:border-emerald-500 dark:bg-emerald-950/60'
                      : 'border-slate-200 bg-white hover:border-emerald-400 hover:bg-emerald-50/40 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-emerald-700'
                  }`}
                >
                  {selectionMode && (
                    <button
                      type="button"
                      aria-label={`Seleccionar nota ${note.content}`}
                      onClick={() => toggleNoteSelection(note.id)}
                      className="text-emerald-600"
                    >
                      {isSelected ? <CheckSquare className="h-3.5 w-3.5" /> : <Square className="h-3.5 w-3.5 text-slate-400" />}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      selectionMode ? toggleNoteSelection(note.id) : setEditingNote(note)
                    }
                    className="inline-flex items-baseline gap-1.5 text-left"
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
                  <button
                    type="button"
                    title="Copiar nota"
                    aria-label={`Copiar nota ${note.content}`}
                    onClick={() => void handleCopySingleNote(note)}
                    className="ml-0.5 hidden rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 group-hover:inline-flex group-focus-within:inline-flex dark:hover:bg-slate-800"
                  >
                    <Copy className="h-3 w-3" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {rowNotes.length > 0 && (
          <div className="divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
            {rowNotes.map((note) => {
              const commentDisplay = formatCommentDisplay(note.comment);
              const isSelected = selectedNoteIds.has(note.id);
              return (
                <div
                  key={note.id}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setContextMenu({ x: e.clientX, y: e.clientY, note });
                  }}
                  className={`group flex w-full items-start justify-between gap-2 px-3 py-2 transition ${
                    isSelected
                      ? 'bg-emerald-50/70 dark:bg-emerald-950/40'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  }`}
                >
                  {selectionMode && (
                    <button
                      type="button"
                      aria-label={`Seleccionar nota ${note.content}`}
                      onClick={() => toggleNoteSelection(note.id)}
                      className="mt-0.5 text-emerald-600"
                    >
                      {isSelected ? <CheckSquare className="h-3.5 w-3.5" /> : <Square className="h-3.5 w-3.5 text-slate-400" />}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      selectionMode ? toggleNoteSelection(note.id) : setEditingNote(note)
                    }
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="font-mono text-xs whitespace-pre-wrap text-slate-900 dark:text-slate-100">
                      {note.content}
                      {commentDisplay && (
                        <span className="ml-2 font-sans text-xs text-slate-500 dark:text-slate-400">
                          {commentDisplay}
                        </span>
                      )}
                    </div>
                  </button>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      title="Copiar nota"
                      aria-label={`Copiar nota ${note.content}`}
                      onClick={() => void handleCopySingleNote(note)}
                      className="hidden rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700 group-hover:inline-flex group-focus-within:inline-flex dark:hover:bg-slate-700"
                    >
                      <Copy className="h-3 w-3" />
                    </button>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                      {subcategoryNameById.get(note.subcategoryId) ?? 'Sin subcategoría'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const syncLabel = !isOnline
    ? 'Offline'
    : githubSyncSession.syncState === 'syncing'
      ? 'Sincronizando...'
      : githubSyncSession.syncState === 'connected'
        ? `${githubSyncSession.userId || 'Santi'} · GitHub`
        : 'Iniciar sesión (GitHub)';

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
          <span className="flex items-center gap-2 text-sm font-bold tracking-tight">
            <EverlainLogo size={20} decorative />
            Everlain
          </span>
          {deviceMode === 'public' && (
            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
              PÚBLICO
            </span>
          )}
          {savedIndicator && (
            <span className="hidden items-center gap-1 text-[11px] text-emerald-600 lg:inline-flex dark:text-emerald-400">
              <Check className="h-3 w-3" />
              {savedIndicator}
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
            onClick={() => {
              setSettingsInitialTab('account');
              setSettingsOpen(true);
            }}
            title={
              !isOnline
                ? 'Sin conexión (modo offline local activo)'
                : githubSyncSession.syncState === 'connected'
                  ? `Conectado a ${githubSyncSession.repoSlug} (sincronización automática activa)`
                  : 'Iniciar sesión y conectar tu repositorio privado de GitHub'
            }
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {!isOnline ? (
              <CloudOff className="h-3.5 w-3.5 text-amber-500" />
            ) : githubSyncSession.syncState === 'syncing' ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin text-emerald-600" />
            ) : (
              <Cloud className="h-3.5 w-3.5 text-emerald-600" />
            )}
            <span className="hidden sm:inline">{syncLabel}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSettingsInitialTab('account');
              setSettingsOpen(true);
            }}
            title="Configuración, sincronización GitHub, respaldos y herramientas"
            aria-label="Abrir configuración"
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Settings className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Configuración</span>
            {trashCount > 0 && (
              <span
                title={`${trashCount} elemento(s) en papelera`}
                className="rounded-full bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-slate-700 dark:text-slate-200"
              >
                {trashCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setLocked(true)}
            title="Bloquear espacio personal (PIN local)"
            aria-label="Bloquear espacio personal"
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Lock className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Bloquear</span>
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
            const repo = repoRef.current;
            if (!repo) throw new Error('Base de datos local aún inicializándose.');
            const created = await repo.createCategory(name);
            markSaved();
            await refreshData();
            setSelectedCategoryId(created.id);
            setSelectedSubcategoryId(null);
            setStatusBanner(`Categoría "${created.name}" creada.`);
            triggerSyncIfAuthenticated();
          }}
          onUpdateCategory={async (id, name) => {
            const repo = repoRef.current;
            if (!repo) return;
            await repo.updateCategory(id, name);
            markSaved();
            await refreshData();
            setStatusBanner(`Categoría renombrada a "${name}".`);
            triggerSyncIfAuthenticated();
          }}
          onDeleteCategory={requestDeleteCategory}
          onCreateSubcategory={async (categoryId, name) => {
            const repo = repoRef.current;
            if (!repo) throw new Error('Base de datos local aún inicializándose.');
            const created = await repo.createSubcategory(categoryId, name);
            markSaved();
            await refreshData();
            setSelectedCategoryId(categoryId);
            setSelectedSubcategoryId(created.id);
            setStatusBanner(`Subcategoría "${created.name}" creada.`);
            triggerSyncIfAuthenticated();
          }}
          onUpdateSubcategory={async (id, name) => {
            const repo = repoRef.current;
            if (!repo) return;
            await repo.updateSubcategory(id, { name });
            markSaved();
            await refreshData();
            triggerSyncIfAuthenticated();
          }}
          onDeleteSubcategory={requestDeleteSubcategory}
          dbReady={dbReady}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
        />

        <main className="flex min-w-0 flex-1 flex-col overflow-y-auto p-4">
          {statusBanner && (
            <div
              role="status"
              aria-live="polite"
              className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200"
            >
              <span>{statusBanner}</span>
              <div className="flex items-center gap-3">
                {undoAction && (
                  <button
                    type="button"
                    onClick={() => void undoAction.run()}
                    className="inline-flex items-center gap-1 font-semibold text-emerald-700 underline dark:text-emerald-300"
                  >
                    <RotateCcw className="h-3 w-3" />
                    {undoAction.label}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setStatusBanner(null);
                    setUndoAction(null);
                  }}
                  className="font-semibold hover:underline"
                >
                  Cerrar
                </button>
              </div>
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
                        { id: 'document', label: 'Documento', icon: BookOpen },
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

          {/* UX-03 & UX-04 Toolbar */}
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Mostrando <strong className="text-slate-900 dark:text-slate-100">{visibleNotes.length}</strong>{' '}
              {visibleNotes.length === 1 ? 'nota' : 'notas'}
              {selectedCategoryId && ` en ${categoryNameById.get(selectedCategoryId) ?? ''}`}
              {selectedSubcategoryId && ` / ${subcategoryNameById.get(selectedSubcategoryId) ?? ''}`}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <select
                aria-label="Orden de notas"
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as SortOrderMode)}
                className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-900"
              >
                <option value="manual">Orden original</option>
                <option value="alpha">Alfabético (A–Z)</option>
                <option value="recent">Más recientes</option>
              </select>

              {!selectedSubcategoryId && (
                <button
                  type="button"
                  onClick={() => setGroupedView((g) => !g)}
                  className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium ${
                    groupedView
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : 'border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  <Layers className="h-3 w-3" />
                  {groupedView ? 'Agrupado por subcategoría' : 'Lista tradicional'}
                </button>
              )}

              {showGroupedLayout && (
                <>
                  <button
                    type="button"
                    onClick={() => setCollapsedGroups({})}
                    className="rounded border border-slate-200 px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    Expandir todos
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next: Record<string, boolean> = {};
                      for (const g of groupedNoteSections) next[g.id] = true;
                      setCollapsedGroups(next);
                    }}
                    className="rounded border border-slate-200 px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    Contraer todos
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => {
                  setSelectionMode((m) => {
                    if (m) setSelectedNoteIds(new Set());
                    return !m;
                  });
                }}
                className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium ${
                  selectionMode
                    ? 'border-emerald-600 bg-emerald-600 text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                }`}
              >
                <CheckSquare className="h-3 w-3" />
                Selección múltiple
              </button>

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
          </div>

          {/* UX-03 Bulk Selection Action Bar */}
          {selectionMode && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-emerald-950/40">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-emerald-900 dark:text-emerald-200">
                  {selectedNoteIds.size} seleccionada(s)
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedNoteIds(new Set(visibleNotes.map((n) => n.id)))}
                  className="text-emerald-700 underline dark:text-emerald-300"
                >
                  Seleccionar todas ({visibleNotes.length})
                </button>
                {selectedNoteIds.size > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedNoteIds(new Set())}
                    className="text-slate-600 underline dark:text-slate-300"
                  >
                    Limpiar
                  </button>
                )}
              </div>

              {selectedNoteIds.size > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleBulkCopy()}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900"
                  >
                    <Copy className="h-3 w-3" />
                    Copiar
                  </button>
                  <button
                    type="button"
                    onClick={handleBulkExport}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900"
                  >
                    <Download className="h-3 w-3" />
                    Exportar selección
                  </button>
                  <select
                    aria-label="Mover selección a subcategoría"
                    value={moveTargetSubId}
                    onChange={(e) => setMoveTargetSubId(e.target.value)}
                    className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-900"
                  >
                    <option value="">Mover a...</option>
                    {subcategories.map((s) => (
                      <option key={s.id} value={s.id}>
                        {categoryNameById.get(s.categoryId) ?? ''} / {s.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!moveTargetSubId}
                    onClick={() => void handleBulkMove()}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900"
                  >
                    <FolderInput className="h-3 w-3" />
                    Mover
                  </button>
                  <button
                    type="button"
                    onClick={requestBulkDelete}
                    className="inline-flex items-center gap-1 rounded bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-700"
                  >
                    <Trash2 className="h-3 w-3" />
                    Eliminar
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Collection Editor OR Document View OR Grouped / Flat Intelligent Note List */}
          {collectionEditorOpen && activeSubcategory ? (
            <CollectionEditor
              subcategory={activeSubcategory}
              notes={notes.filter((n) => n.subcategoryId === activeSubcategory.id)}
              onCreateNote={async (input) => {
                await repoRef.current?.createNote(input);
                markSaved();
                await refreshData();
                triggerSyncIfAuthenticated();
              }}
              onUpdateNote={async (id, patch) => {
                await repoRef.current?.updateNote(id, patch);
                markSaved();
                await refreshData();
                triggerSyncIfAuthenticated();
              }}
              onDeleteNote={async (id) => {
                await repoRef.current?.deleteNote(id);
                markSaved();
                await refreshData();
                triggerSyncIfAuthenticated();
              }}
              onClose={() => setCollectionEditorOpen(false)}
            />
          ) : viewMode === 'document' ? (
            <Suspense
              fallback={
                <div className="p-6 text-center text-xs text-slate-400">
                  Cargando vista Documento...
                </div>
              }
            >
              <LazyDocumentView
                title={
                  selectedSubcategoryId
                    ? `${categoryNameById.get(selectedCategoryId ?? '') ?? ''} / ${subcategoryNameById.get(selectedSubcategoryId) ?? ''}`
                    : selectedCategoryId
                      ? categoryNameById.get(selectedCategoryId) ?? 'Documento Everlain'
                      : 'Documento Everlain'
                }
                notes={visibleNotes}
                allNotes={notes}
                subcategories={subcategories}
                defaultSubcategoryId={
                  selectedSubcategoryId ?? availableSubcategories[0]?.id ?? subcategories[0]?.id ?? null
                }
                subcategoryNameById={subcategoryNameById}
                onCreateBlock={async (input) => {
                  await repoRef.current?.createNote(input);
                  markSaved();
                  await refreshData();
                  triggerSyncIfAuthenticated();
                }}
                onUpdateBlock={async (noteId, patch) => {
                  await repoRef.current?.updateNote(noteId, patch);
                  markSaved();
                  await refreshData();
                  triggerSyncIfAuthenticated();
                }}
                onReorderBlocks={async (patches) => {
                  await repoRef.current?.updateNoteSortOrders(patches);
                  markSaved();
                  await refreshData();
                  triggerSyncIfAuthenticated();
                }}
                onInsertExistingNote={async (noteId, targetSubId) => {
                  await repoRef.current?.updateNote(noteId, { subcategoryId: targetSubId });
                  markSaved();
                  await refreshData();
                  triggerSyncIfAuthenticated();
                }}
                onDeleteBlock={(note) => requestDeleteNote(note)}
              />
            </Suspense>
          ) : visibleNotes.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white/60 p-8 text-center dark:border-slate-800 dark:bg-slate-900/40">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                No hay notas que coincidan con el filtro actual.
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Crea una nota arriba o usa el importador masivo para añadir varias a la vez.
              </p>
            </div>
          ) : showGroupedLayout ? (
            <div className="space-y-3">
              {groupedNoteSections.map((group) => {
                const isCollapsed = Boolean(collapsedGroups[group.id]);
                return (
                  <section
                    key={group.id}
                    aria-label={`Grupo ${group.title}`}
                    className="rounded-lg border border-slate-200 bg-white/80 dark:border-slate-800 dark:bg-slate-900/60"
                  >
                    <button
                      type="button"
                      aria-expanded={!isCollapsed}
                      onClick={() =>
                        setCollapsedGroups((prev) => ({
                          ...prev,
                          [group.id]: !isCollapsed,
                        }))
                      }
                      className="flex w-full items-center justify-between px-3 py-2 text-left text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800/50"
                    >
                      <span className="flex items-center gap-1.5">
                        {isCollapsed ? (
                          <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                        )}
                        {group.title}
                      </span>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                        {group.notes.length}
                      </span>
                    </button>
                    {!isCollapsed && (
                      <div className="border-t border-slate-100 p-3 dark:border-slate-800">
                        {renderNoteCollection(group.notes)}
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          ) : (
            renderNoteCollection(visibleNotes)
          )}
        </main>
      </div>

      {/* UX-03 Context Menu */}
      {contextMenu && (
        <div
          role="menu"
          style={{ top: contextMenu.y, left: contextMenu.x }}
          className="fixed z-50 w-44 rounded-md border border-slate-200 bg-white py-1 text-xs shadow-lg dark:border-slate-700 dark:bg-slate-900"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => void handleCopySingleNote(contextMenu.note)}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Copy className="h-3.5 w-3.5" />
            Copiar nota
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => setEditingNote(contextMenu.note)}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Edit3 className="h-3.5 w-3.5" />
            Editar nota
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setSelectionMode(true);
              toggleNoteSelection(contextMenu.note.id);
            }}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <CheckSquare className="h-3.5 w-3.5" />
            Seleccionar
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => requestDeleteNote(contextMenu.note)}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/60"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Enviar a papelera
          </button>
        </div>
      )}

      {/* Modals */}
      {editingNote && (
        <NoteEditorModal
          note={editingNote}
          categories={categories}
          subcategories={subcategories}
          onSave={async (id, patch) => {
            await repoRef.current?.updateNote(id, patch);
            markSaved();
            await refreshData();
            triggerSyncIfAuthenticated();
          }}
          onDelete={async () => {
            const target = editingNote;
            setEditingNote(null);
            requestDeleteNote(target);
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
            markSaved();
            await refreshData();
            setStatusBanner(`Importadas ${items.length} notas correctamente.`);
            triggerSyncIfAuthenticated();
          }}
          onRestoreBackup={handleRestoreBackup}
          onClose={() => setImporterOpen(false)}
        />
      )}

      {conflictsOpen && (
        <ConflictModal
          conflicts={conflicts}
          onResolve={async (conflictId, resolution, mergedFields) => {
            await repoRef.current?.resolveConflict(conflictId, resolution, mergedFields);
            markSaved();
            await refreshData();
            triggerSyncIfAuthenticated();
          }}
          onClose={() => setConflictsOpen(false)}
        />
      )}

      {settingsOpen && (
        <Suspense fallback={null}>
          <LazySettingsModal
            initialTab={settingsInitialTab}
            user={user}
            deviceMode={deviceMode}
            darkMode={darkMode}
            viewMode={viewMode}
            groupedView={groupedView}
            isOnline={isOnline}
            syncStatus={syncStatus}
            apiBaseUrl={apiBaseUrl}
            hasPin={Boolean(pinRecord)}
            categories={categories}
            subcategories={subcategories}
            notes={notes}
            githubSyncSession={githubSyncSession}
            onChangeGithubSyncSession={handleUpdateGithubSyncSession}
            selfHostDetected={selfHostDetected}
            authClient={authClient}
            onSelfHostAuthUpdated={(nextUser) => {
              setUser(nextUser);
              if (nextUser && repoRef.current) {
                repoRef.current.setOwnerId(nextUser.id);
                void syncRef.current?.syncOnce();
              }
            }}
            counts={{
              categories: categories.length,
              subcategories: subcategories.length,
              notes: notes.length,
              trash: trashCount,
              conflicts: conflicts.length,
            }}
            onChangeDeviceMode={(mode) => setDeviceMode(mode)}
            onToggleDarkMode={() => setDarkMode((d) => !d)}
            onChangeViewMode={(mode) => setViewMode(mode)}
            onToggleGroupedView={() => setGroupedView((g) => !g)}
            onChangeApiBaseUrl={handleChangeApiBaseUrl}
            onSyncNow={() => {
              if (user && isOnline) {
                void syncRef.current?.syncOnce();
              } else {
                setSettingsInitialTab('account');
                setSettingsOpen(true);
              }
            }}
            onOpenAuth={() => {
              setSettingsInitialTab('account');
              setSettingsOpen(true);
            }}
            onOpenBackup={() => setBackupModalOpen(true)}
            onExportBackup={handleExportBackup}
            onRestoreBackup={handleRestoreBackup}
            onOpenDuplicates={() => setDuplicatesOpen(true)}
            onOpenTrash={() => setTrashOpen(true)}
            onOpenImporter={() => setImporterOpen(true)}
            onOpenConflicts={() => setConflictsOpen(true)}
            onLockNow={() => setLocked(true)}
            onClose={() => setSettingsOpen(false)}
          />
        </Suspense>
      )}

      {trashOpen && (
        <TrashModal
          trash={trash}
          onRestoreCategory={async (id) => {
            await repoRef.current?.restoreCategory(id, true);
            await refreshData();
            setStatusBanner('Categoría restaurada desde la papelera.');
            triggerSyncIfAuthenticated();
          }}
          onRestoreSubcategory={async (id) => {
            await repoRef.current?.restoreSubcategory(id, true);
            await refreshData();
            setStatusBanner('Subcategoría restaurada desde la papelera.');
            triggerSyncIfAuthenticated();
          }}
          onRestoreNote={async (id) => {
            await repoRef.current?.restoreNote(id);
            await refreshData();
            setStatusBanner('Nota restaurada desde la papelera.');
            triggerSyncIfAuthenticated();
          }}
          onEmptyTrash={async () => {
            setConfirmDialog({
              title: 'Vaciar papelera permanentemente',
              message: '¿Deseas eliminar de forma irreversible todos los elementos de la papelera?',
              consequence: `Se eliminarán permanentemente ${trashCount} elemento(s). Esta acción no se puede deshacer.`,
              confirmLabel: 'Vaciar papelera',
              onConfirm: async () => {
                await repoRef.current?.emptyTrash();
                await refreshData();
                setStatusBanner('Papelera vaciada.');
              },
            });
          }}
          onClose={() => setTrashOpen(false)}
        />
      )}

      {backupModalOpen && (
        <BackupRestoreModal
          deviceMode={deviceMode}
          categories={categories}
          subcategories={subcategories}
          notes={notes}
          trashCount={trashCount}
          lastSyncedAt={syncStatus.lastSyncedAt}
          syncLabel={syncLabel}
          onExportBackup={handleExportBackup}
          onRestoreBackup={handleRestoreBackup}
          onClose={() => setBackupModalOpen(false)}
        />
      )}

      {duplicatesOpen && (
        <DuplicatesModal
          notes={notes}
          categories={categories}
          subcategories={subcategories}
          onDeleteNote={(note) => requestDeleteNote(note)}
          onClose={() => setDuplicatesOpen(false)}
        />
      )}

      {confirmDialog && (
        <ConfirmDialog dialog={confirmDialog} onClose={() => setConfirmDialog(null)} />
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
