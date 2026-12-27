import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Category, Note, Subcategory } from '@everlain/core';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { TrashModal } from '../components/TrashModal';
import { DuplicatesModal } from '../components/DuplicatesModal';
import { BackupRestoreModal } from '../components/BackupRestoreModal';

const meta = {
  ownerId: 'local',
  revision: 1,
  createdAt: '2026-12-27T00:00:00.000Z',
  updatedAt: '2026-12-27T00:00:00.000Z',
  _deleted: false,
};

const categories: Category[] = [{ ...meta, id: 'c1', name: 'Diseño', sortOrder: 0 }];
const subcategories: Subcategory[] = [
  { ...meta, id: 's1', categoryId: 'c1', name: 'Paletas', sortOrder: 0 },
];
const notes: Note[] = [
  { ...meta, id: 'n1', categoryId: 'c1', subcategoryId: 's1', content: 'alina.01 blue', comment: '', sortOrder: 0 },
  { ...meta, id: 'n2', categoryId: 'c1', subcategoryId: 's1', content: 'Alina.01 BLUE', comment: 'copia', sortOrder: 1 },
];

describe('Mission 07/08/09 UI — ConfirmDialog, TrashModal, DuplicatesModal & BackupRestoreModal', () => {
  it('ConfirmDialog displays consequences and invokes onConfirm only when confirmed', async () => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    render(
      <ConfirmDialog
        dialog={{
          title: 'Eliminar categoría',
          message: '¿Confirmas?',
          consequence: 'Impacto: 1 subcategoría y 2 notas.',
          confirmLabel: 'Eliminar categoría',
          onConfirm,
        }}
        onClose={onClose}
      />
    );
    expect(screen.getByText('Impacto: 1 subcategoría y 2 notas.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar categoría' }));
    await waitFor(() => {
      expect(onConfirm).toHaveBeenCalledTimes(1);
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  it('TrashModal lists deleted notes and calls onRestoreNote', async () => {
    const onRestoreNote = vi.fn(async () => {});
    render(
      <TrashModal
        trash={{ categories: [], subcategories: [], notes: [{ ...notes[0], _deleted: true }] }}
        onRestoreCategory={vi.fn(async () => {})}
        onRestoreSubcategory={vi.fn(async () => {})}
        onRestoreNote={onRestoreNote}
        onEmptyTrash={vi.fn(async () => {})}
        onClose={vi.fn()}
      />
    );
    expect(screen.getByText('alina.01 blue')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Restaurar/i }));
    await waitFor(() => {
      expect(onRestoreNote).toHaveBeenCalledWith('n1');
    });
  });

  it('DuplicatesModal displays exact duplicates and lets user keep both or send one to trash', () => {
    const onDeleteNote = vi.fn();
    render(
      <DuplicatesModal
        notes={notes}
        categories={categories}
        subcategories={subcategories}
        onDeleteNote={onDeleteNote}
        onClose={vi.fn()}
      />
    );
    expect(screen.getByText(/Duplicado exacto \(2\)/i)).toBeInTheDocument();
    const trashButtons = screen.getAllByRole('button', { name: /Enviar a papelera/i });
    fireEvent.click(trashButtons[1]);
    expect(onDeleteNote).toHaveBeenCalledWith(notes[1]);
  });

  it('BackupRestoreModal shows UX-05 storage transparency info and triggers full export', () => {
    const onExportBackup = vi.fn();
    render(
      <BackupRestoreModal
        deviceMode="personal"
        categories={categories}
        subcategories={subcategories}
        notes={notes}
        trashCount={0}
        lastSyncedAt={null}
        syncLabel="Local"
        onExportBackup={onExportBackup}
        onRestoreBackup={vi.fn(async () => {})}
        onClose={vi.fn()}
      />
    );
    expect(screen.getByText('IndexedDB local')).toBeInTheDocument();
    expect(screen.getByText(/Uso sin cuenta/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Exportar respaldo completo/i }));
    expect(onExportBackup).toHaveBeenCalledTimes(1);
  });
});
