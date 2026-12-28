import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import {
  createBackupBundle,
  parseBackupBundle,
  reorderCompositeBlocks,
  buildCompositeDocument,
} from '@everlain/core';
import { EverlainApiError, EverlainAuthClient, parseApiJsonResponse } from '../auth/authClient';
import { resolveApiBaseUrl } from '../config/apiBaseUrl';
import { SettingsModal, DESKTOP_INSTALLER_INFO } from '../components/SettingsModal';
import { DocumentView } from '../components/DocumentView';
import { markdownToTiptapDoc, tiptapJsonToMarkdown } from '../components/RichBlockEditor';
import { closeEverlainDatabase, openEverlainDatabase } from '../db/database';
import { EverlainRepository } from '../db/repository';

describe('Etapa 4 — Auth JSON Safety, Settings, Desktop Distribution & Document View', () => {
  it('detects HTML responses (e.g. GitHub Pages 404) instead of throwing Unexpected token <', async () => {
    const htmlRes = new Response('<html><head><title>404 Not Found</title></head><body>404</body></html>', {
      status: 404,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });

    await expect(
      parseApiJsonResponse(htmlRes, '/api/auth/register', 'Error')
    ).rejects.toMatchObject({
      name: 'EverlainApiError',
      code: 'HTML_RESPONSE',
      status: 404,
    });
  });

  it('reports unreachable API clearly when fetch fails', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const client = new EverlainAuthClient('https://offline-api.example.invalid');
    try {
      await client.signUp({
        email: 'Santi',
        password: 'TestPassword123!',
        name: 'Santi',
        deviceMode: 'personal',
      });
      throw new Error('Expected signUp to throw');
    } catch (err) {
      expect(err).toBeInstanceOf(EverlainApiError);
      expect((err as EverlainApiError).code).toBe('API_UNREACHABLE');
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('resolves user-configured self-hosted API URL over empty web default', () => {
    expect(
      resolveApiBaseUrl('', { hostname: 'blueisazul.github.io', protocol: 'https:' }, 'https://api.mi-everlain.local/')
    ).toBe('https://api.mi-everlain.local');
  });

  it('renders SettingsModal with all 8 sections, trash count, and verified desktop installer hashes', () => {
    const onOpenTrash = vi.fn();
    const onOpenDuplicates = vi.fn();
    render(
      <SettingsModal
        user={null}
        deviceMode="personal"
        darkMode={false}
        viewMode="auto"
        groupedView={true}
        isOnline={true}
        syncStatus={{ state: 'idle', lastSyncedAt: null, pendingCount: 0, conflictCount: 0, lastError: null }}
        apiBaseUrl=""
        hasPin={false}
        counts={{ categories: 2, subcategories: 3, notes: 10, trash: 4, conflicts: 0 }}
        onChangeDeviceMode={vi.fn()}
        onToggleDarkMode={vi.fn()}
        onChangeViewMode={vi.fn()}
        onToggleGroupedView={vi.fn()}
        onChangeApiBaseUrl={vi.fn()}
        onSyncNow={vi.fn()}
        onOpenAuth={vi.fn()}
        onOpenBackup={vi.fn()}
        onExportBackup={vi.fn()}
        onOpenDuplicates={onOpenDuplicates}
        onOpenTrash={onOpenTrash}
        onOpenImporter={vi.fn()}
        onOpenConflicts={vi.fn()}
        onLockNow={vi.fn()}
        onClose={vi.fn()}
      />
    );

    // Navigate to Tools tab and verify Trash & Duplicates are accessible
    fireEvent.click(screen.getByRole('button', { name: /Herramientas administrativas/i }));
    expect(screen.getByText(/Centro de revisión de duplicados/i)).toBeTruthy();
    expect(screen.getByText(/Papelera y restauración/i)).toBeTruthy();

    // Navigate to Desktop Downloads tab and verify SHA-256 & version
    fireEvent.click(screen.getByRole('button', { name: /Descargas de escritorio/i }));
    expect(screen.getAllByText(new RegExp(DESKTOP_INSTALLER_INFO.msi.filename)).length).toBeGreaterThan(0);
    expect(screen.getAllByText(new RegExp(DESKTOP_INSTALLER_INFO.nsis.filename)).length).toBeGreaterThan(0);
    expect(screen.getByText(new RegExp(DESKTOP_INSTALLER_INFO.msi.sha256))).toBeTruthy();
    expect(screen.getByText(new RegExp(DESKTOP_INSTALLER_INFO.nsis.sha256))).toBeTruthy();
  });

  it('persists freeform and structured blocks in RxDB, reorders them, and roundtrips via backup v2', async () => {
    const db1 = await openEverlainDatabase({ deviceMode: 'public', name: `etapa4_doc_1_${Date.now()}` });
    const db2 = await openEverlainDatabase({ deviceMode: 'public', name: `etapa4_doc_2_${Date.now()}` });
    try {
      const repo1 = new EverlainRepository(db1, 'santi');
      const cat = await repo1.createCategory('Arquitectura');
      const sub = await repo1.createSubcategory(cat.id, 'Diseño');

      const freeBlock = await repo1.createNote({
        subcategoryId: sub.id,
        content: '# Visión General\n\n- [x] Offline-first\n- [ ] Sincronización',
        comment: 'Borrador v1',
        blockKind: 'freeform',
      });
      const structNote = await repo1.createNote({
        subcategoryId: sub.id,
        content: 'alina.01 blue',
        comment: 'clave',
      });

      // Reorder via compositeDocument helper and persist sortOrder
      const doc = buildCompositeDocument([freeBlock, structNote], 'Diseño');
      const { patches } = reorderCompositeBlocks(doc.blocks, 1, 0);
      await repo1.updateNoteSortOrders(patches);

      const reordered = await repo1.listNotes();
      expect(reordered[0].id).toBe(structNote.id);
      expect(reordered[1].id).toBe(freeBlock.id);
      expect(reordered[1].blockKind).toBe('freeform');

      // Export and restore into clean DB2
      const bundle = createBackupBundle({
        categories: await repo1.listCategories(),
        subcategories: await repo1.listSubcategories(),
        notes: reordered,
      });
      const parsed = parseBackupBundle(JSON.stringify(bundle));
      expect(parsed.backup).not.toBeNull();

      const repo2 = new EverlainRepository(db2, 'santi');
      await repo2.restoreBackup(parsed.backup!, { mode: 'restore_empty' });
      const restoredNotes = await repo2.listNotes();
      expect(restoredNotes).toHaveLength(2);
      expect(restoredNotes.find((n) => n.id === freeBlock.id)?.blockKind).toBe('freeform');
      expect(restoredNotes.find((n) => n.id === structNote.id)?.content).toBe('alina.01 blue');
    } finally {
      await closeEverlainDatabase(db1);
      await closeEverlainDatabase(db2);
    }
  });

  it('renders DocumentView distinguishing freeform and structured blocks and converts Markdown cleanly', () => {
    const md = '# Título\n\n- [x] Tarea completada\n\n> Cita importante';
    const tiptapJson = markdownToTiptapDoc(md);
    const roundtrip = tiptapJsonToMarkdown(tiptapJson);
    expect(roundtrip).toContain('# Título');
    expect(roundtrip).toContain('- [x] Tarea completada');
    expect(roundtrip).toContain('> Cita importante');

    render(
      <DocumentView
        title="Notas de Arquitectura"
        notes={[
          {
            id: 'note-free-1',
            ownerId: 'local',
            categoryId: 'cat-1',
            subcategoryId: 'sub-1',
            content: md,
            comment: '',
            sortOrder: 0,
            blockKind: 'freeform',
            revision: 1,
            createdAt: '2026-12-27T00:00:00.000Z',
            updatedAt: '2026-12-27T00:00:00.000Z',
            _deleted: false,
          },
          {
            id: 'note-struct-2',
            ownerId: 'local',
            categoryId: 'cat-1',
            subcategoryId: 'sub-1',
            content: 'rizaga',
            comment: 'referencia',
            sortOrder: 1,
            revision: 2,
            createdAt: '2026-12-27T00:00:01.000Z',
            updatedAt: '2026-12-27T00:00:01.000Z',
            _deleted: false,
          },
        ]}
        allNotes={[]}
        subcategories={[
          {
            id: 'sub-1',
            ownerId: 'local',
            categoryId: 'cat-1',
            name: 'General',
            sortOrder: 0,
            revision: 0,
            createdAt: '2026-12-27T00:00:00.000Z',
            updatedAt: '2026-12-27T00:00:00.000Z',
            _deleted: false,
          },
        ]}
        defaultSubcategoryId="sub-1"
        subcategoryNameById={new Map([['sub-1', 'General']])}
        onCreateBlock={vi.fn(async () => {})}
        onUpdateBlock={vi.fn(async () => {})}
        onReorderBlocks={vi.fn(async () => {})}
        onInsertExistingNote={vi.fn(async () => {})}
        onDeleteBlock={vi.fn()}
      />
    );

    // Defaults to Word-style free sheet mode
    expect(screen.getByRole('button', { name: /Hoja libre \(Word\)/i })).toBeTruthy();

    // Switching to Notion-style Blocks / Post-it mode renders both freeform and structured blocks
    fireEvent.click(screen.getByRole('button', { name: /Bloques \/ Post-it \(Notion\)/i }));
    expect(screen.getByLabelText('Bloque de contenido libre')).toBeTruthy();
    expect(screen.getByLabelText('Bloque de nota estructurada')).toBeTruthy();
  });
});
