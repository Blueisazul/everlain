import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { GitHubSyncPanel } from '../components/GitHubSyncPanel';

describe('GitHub-Only Auth & Zero-LocalStorage Plaintext Secret Policy', () => {
  it('shows unified GitHub setup immediately, never stores plaintext tokens in localStorage, and offers dedicated portable code + recovery flows', () => {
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

    expect(screen.getByText('Sin iniciar sesión')).toBeTruthy();

    const tokenInput = screen.getByPlaceholderText(/github_pat_/i) as HTMLInputElement;
    const passInput = screen.getByPlaceholderText(/Mínimo 8 caracteres/i) as HTMLInputElement;

    fireEvent.change(tokenInput, { target: { value: 'ghp_ephemeral_test_token_12345' } });
    fireEvent.change(passInput, { target: { value: 'ClaveSeparadaTest#2026' } });

    // Security invariant: ZERO plaintext tokens or passphrases persisted in localStorage
    expect(localStorage.length).toBe(0);

    // Switching to portable code tab provides dedicated code + user + password inputs
    fireEvent.click(screen.getByRole('button', { name: /Usar código portátil/i }));
    expect(screen.getByPlaceholderText(/everlain-vault-v1:/i)).toBeTruthy();
    expect(screen.getByPlaceholderText(/La misma contraseña de tu otro navegador/i)).toBeTruthy();

    // Switching back and opening password recovery flow works cleanly
    fireEvent.click(screen.getByRole('button', { name: /Conectar repositorio privado/i }));
    fireEvent.click(screen.getByRole('button', { name: /¿Olvidaste tu contraseña\?/i }));
    expect(screen.getByText(/Recuperar acceso desde tu repositorio privado/i)).toBeTruthy();
    expect(screen.getByPlaceholderText(/EVRL-XXXX-XXXX-XXXX-XXXX/i)).toBeTruthy();
  });
});
