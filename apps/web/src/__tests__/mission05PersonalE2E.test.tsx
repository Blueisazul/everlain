import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createBackupBundle } from '@everlain/core';
import { App } from '../App';
import { ImporterModal } from '../components/ImporterModal';

describe('Mission 05 — Personal Edition End-to-End UI Flows (No Server, Categories, JSON Backup Import)', () => {
  it('Flow 1 & 2: opens personal space without any server, creates a category and subcategory from Sidebar, and adds a note', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockRejectedValue(new TypeError('Failed to fetch (no backend)'));

    try {
      render(<App />);

      // Personal DB initializes immediately without waiting on any backend server
      const catInput = await screen.findByLabelText('Nombre de nueva categoría');
      await waitFor(() => expect((catInput as HTMLInputElement).disabled).toBe(false));

      // Create new category from Sidebar
      fireEvent.change(catInput, { target: { value: 'Proyectos Personal' } });
      fireEvent.click(screen.getByRole('button', { name: 'Crear categoría' }));

      expect(await screen.findByText(/Categoría "Proyectos Personal" creada/i)).toBeTruthy();

      // Add a subcategory inside the new category
      fireEvent.click(screen.getByRole('button', { name: 'Añadir subcategoría a Proyectos Personal' }));
      const subInput = await screen.findByPlaceholderText('Nueva subcategoría...');
      fireEvent.change(subInput, { target: { value: 'Ideas 2026' } });
      fireEvent.click(screen.getByRole('button', { name: 'OK' }));

      expect(await screen.findByText(/Subcategoría "Ideas 2026" creada/i)).toBeTruthy();

      // Add a note preserving exact spaces
      const noteInput = screen.getByLabelText('Contenido de nueva nota');
      fireEvent.change(noteInput, { target: { value: 'alina.01 blue' } });
      fireEvent.click(screen.getByRole('button', { name: /^Añadir$/i }));

      expect(await screen.findByText('alina.01 blue')).toBeTruthy();
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('Flow 3: ImporterModal automatically detects UTF-8 BOM everlain-backup v2 JSON and restores full hierarchy', async () => {
    const now = '2026-12-27T21:00:00.000Z';
    const bundle = createBackupBundle({
      categories: [
        { id: 'c-imp', ownerId: 'local', name: 'Importada', sortOrder: 0, revision: 1, createdAt: now, updatedAt: now, _deleted: false },
      ],
      subcategories: [
        { id: 's-imp', ownerId: 'local', categoryId: 'c-imp', name: 'Sub Importada', sortOrder: 0, revision: 1, createdAt: now, updatedAt: now, _deleted: false },
      ],
      notes: [
        { id: 'n-imp', ownerId: 'local', categoryId: 'c-imp', subcategoryId: 's-imp', content: 'Ñandú | alina.01 blue', comment: 'preservado', sortOrder: 0, revision: 1, createdAt: now, updatedAt: now, _deleted: false },
      ],
    });

    const onRestoreBackup = vi.fn(async () => {});
    const onClose = vi.fn();

    render(
      <ImporterModal
        categories={[]}
        subcategories={[]}
        existingNotes={[]}
        initialCategoryId={null}
        initialSubcategoryId={null}
        onImport={vi.fn(async () => {})}
        onRestoreBackup={onRestoreBackup}
        onClose={onClose}
      />
    );

    const textarea = screen.getByPlaceholderText(/rizaga \| miyoshi/i);
    // Prefix with UTF-8 BOM to verify BOM-safe JSON parsing
    fireEvent.change(textarea, { target: { value: '\uFEFF' + JSON.stringify(bundle) } });

    expect(await screen.findByText(/Respaldo estructural Everlain detectado/i)).toBeTruthy();

    const restoreBtn = screen.getByRole('button', { name: /Restaurar respaldo/i });
    fireEvent.click(restoreBtn);

    await waitFor(() => expect(onRestoreBackup).toHaveBeenCalledTimes(1));
    const [restoredBundle] = onRestoreBackup.mock.calls[0] as unknown as [typeof bundle];
    expect(restoredBundle.categories[0].name).toBe('Importada');
    expect(restoredBundle.notes[0].content).toBe('Ñandú | alina.01 blue');
    expect(restoredBundle.notes[0].comment).toBe('preservado');
  });
});
