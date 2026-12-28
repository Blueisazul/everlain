import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { GitHubSyncPanel } from '../components/GitHubSyncPanel';

describe('Mission 04 Bloque 7 — GitHubSyncPanel UI & Zero-LocalStorage Secret Policy', () => {
  it('starts disabled, activates cleanly, never stores tokens in localStorage, and clears memory on disconnect', () => {
    localStorage.clear();
    render(
      <GitHubSyncPanel
        isOnline={true}
        categories={[]}
        subcategories={[]}
        notes={[]}
        onExportBackup={vi.fn()}
        onRestoreBackup={vi.fn(async () => {})}
      />
    );

    expect(screen.getByText('Desactivada')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Activar' }));
    expect(screen.getByText('No conectada')).toBeTruthy();

    const tokenInput = screen.getByPlaceholderText(/github_pat_/i) as HTMLInputElement;
    const passInput = screen.getByPlaceholderText(/Mínimo 8 caracteres/i) as HTMLInputElement;

    fireEvent.change(tokenInput, { target: { value: 'ghp_ephemeral_test_token_12345' } });
    fireEvent.change(passInput, { target: { value: 'ClaveSeparadaTest#2026' } });

    // Security invariant: ZERO plaintext tokens or passphrases persisted in localStorage
    expect(localStorage.length).toBe(0);

    // Deactivating wipes in-memory inputs immediately
    fireEvent.click(screen.getByRole('button', { name: 'Desactivar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Activar' }));
    expect((screen.getByPlaceholderText(/github_pat_/i) as HTMLInputElement).value).toBe('');
    expect((screen.getByPlaceholderText(/Mínimo 8 caracteres/i) as HTMLInputElement).value).toBe('');
  });
});
