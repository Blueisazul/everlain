import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Category, Note, Subcategory, SyncConflict } from '@everlain/core';
import { resolveApiBaseUrl } from '../config/apiBaseUrl';
import { LockScreen, createPinRecord } from '../components/LockScreen';
import { ImporterModal } from '../components/ImporterModal';
import { CollectionEditor } from '../components/CollectionEditor';
import { ConflictModal } from '../components/ConflictModal';

const baseMeta = {
  ownerId: 'local',
  revision: 1,
  createdAt: '2026-12-26T00:00:00.000Z',
  updatedAt: '2026-12-26T00:00:00.000Z',
  _deleted: false,
};

describe('API baseUrl resolution for Web vs Tauri 2 Desktop', () => {
  it('resolves Tauri origin to http://127.0.0.1:3001 and standard web to empty string', () => {
    expect(resolveApiBaseUrl('', { hostname: 'tauri.localhost', protocol: 'http:' })).toBe(
      'http://127.0.0.1:3001'
    );
    expect(resolveApiBaseUrl('', { hostname: 'localhost', protocol: 'tauri:' })).toBe(
      'http://127.0.0.1:3001'
    );
    expect(resolveApiBaseUrl('', { hostname: 'localhost', protocol: 'http:' })).toBe('');
    expect(resolveApiBaseUrl('https://notes.example.com/', { hostname: 'localhost', protocol: 'http:' })).toBe(
      'https://notes.example.com'
    );
  });
});

describe('LockScreen — salted hash PIN verification', () => {
  it('rejects wrong PIN and unlocks on matching PIN', async () => {
    const record = await createPinRecord('2468');
    const onUnlock = vi.fn();

    render(
      <LockScreen
        pinRecord={record}
        onSetPinRecord={vi.fn()}
        onUnlock={onUnlock}
      />
    );

    const input = screen.getByLabelText('PIN de desbloqueo');
    fireEvent.change(input, { target: { value: '0000' } });
    fireEvent.submit(input.closest('form')!);

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('PIN incorrecto.');
    });
    expect(onUnlock).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: '2468' } });
    fireEvent.submit(input.closest('form')!);

    await waitFor(() => {
      expect(onUnlock).toHaveBeenCalledTimes(1);
    });
  });
});

describe('ImporterModal, CollectionEditor & ConflictModal UI flows', () => {
  const categories: Category[] = [{ ...baseMeta, id: 'cat-1', name: 'General', sortOrder: 0 }];
  const subcategories: Subcategory[] = [
    { ...baseMeta, id: 'sub-1', categoryId: 'cat-1', name: 'Colores', sortOrder: 0 },
  ];
  const notes: Note[] = [
    {
      ...baseMeta,
      id: 'n-1',
      categoryId: 'cat-1',
      subcategoryId: 'sub-1',
      content: 'red',
      comment: 'base',
      sortOrder: 0,
    },
  ];

  it('ImporterModal previews 5 delimited notes preserving spaces and flags duplicates without deleting', async () => {
    const onImport = vi.fn(async () => {});
    const onClose = vi.fn();

    render(
      <ImporterModal
        categories={categories}
        subcategories={subcategories}
        existingNotes={notes}
        initialCategoryId="cat-1"
        initialSubcategoryId="sub-1"
        onImport={onImport}
        onClose={onClose}
      />
    );

    const textarea = screen.getByPlaceholderText(/rizaga \| miyoshi/i);
    fireEvent.change(textarea, {
      target: { value: 'rizaga | miyoshi | marset | alina.01 blue | red' },
    });

    expect(screen.getByText('Vista previa (5 notas)')).toBeInTheDocument();
    expect(screen.getByText('alina.01 blue')).toBeInTheDocument();
    expect(screen.getByText(/Duplicados detectados: 1/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Importar 5 notas/i }));
    await waitFor(() => {
      expect(onImport).toHaveBeenCalledWith('sub-1', [
        { content: 'rizaga', comment: '' },
        { content: 'miyoshi', comment: '' },
        { content: 'marset', comment: '' },
        { content: 'alina.01 blue', comment: '' },
        { content: 'red', comment: '' },
      ]);
    });
  });

  it('CollectionEditor updates existing record and adds a new row on save', async () => {
    const onCreateNote = vi.fn(async () => {});
    const onUpdateNote = vi.fn(async () => {});
    const onDeleteNote = vi.fn(async () => {});
    const onClose = vi.fn();

    render(
      <CollectionEditor
        subcategory={subcategories[0]}
        notes={notes}
        onCreateNote={onCreateNote}
        onUpdateNote={onUpdateNote}
        onDeleteNote={onDeleteNote}
        onClose={onClose}
      />
    );

    fireEvent.change(screen.getByLabelText('Contenido de nota 1'), {
      target: { value: 'red updated' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Añadir fila/i }));
    fireEvent.change(screen.getByLabelText('Contenido de nota 2'), {
      target: { value: 'alina.01 blue' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Guardar colección/i }));

    await waitFor(() => {
      expect(onUpdateNote).toHaveBeenCalledWith('n-1', { content: 'red updated', comment: 'base' });
      expect(onCreateNote).toHaveBeenCalledWith({
        subcategoryId: 'sub-1',
        content: 'alina.01 blue',
        comment: '',
      });
    });
  });

  it('ConflictModal allows choosing keep_local, keep_remote, or merge', async () => {
    const onResolve = vi.fn(async () => {});
    const conflict: SyncConflict = {
      id: 'notes:n-1',
      entityType: 'notes',
      entityId: 'n-1',
      localDoc: { ...notes[0], content: 'local edit', revision: 1 },
      remoteDoc: { ...notes[0], content: 'remote edit', revision: 2 },
      detectedAt: '2026-12-26T00:00:00.000Z',
      resolved: false,
    };

    render(
      <ConflictModal conflicts={[conflict]} onResolve={onResolve} onClose={vi.fn()} />
    );

    expect(screen.getByText('local edit')).toBeInTheDocument();
    expect(screen.getByText('remote edit')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Conservar remota/i }));
    await waitFor(() => {
      expect(onResolve).toHaveBeenCalledWith('notes:n-1', 'keep_remote');
    });
  });
});
