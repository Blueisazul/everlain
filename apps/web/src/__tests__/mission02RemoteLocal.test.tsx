import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { EverlainApiError, parseApiJsonResponse } from '../auth/authClient';
import {
  API_URL_STORAGE_KEY,
  getStoredApiBaseUrl,
  setStoredApiBaseUrl,
} from '../config/apiBaseUrl';
import { EVERLAIN_BUILD_INFO } from '../config/buildInfo';
import { SettingsModal } from '../components/SettingsModal';

describe('Mission 02 — HTTP 405 Pages Diagnosis, Local-First Privacy & Desktop Parity Metadata', () => {
  it('explains HTTP 405 HTML responses from GitHub Pages without hiding the error', async () => {
    const res405 = new Response('<html><head><title>405 Not Allowed</title></head><body>405</body></html>', {
      status: 405,
      headers: { 'Content-Type': 'text/html' },
    });

    await expect(
      parseApiJsonResponse(res405, '/api/auth/login', 'Credenciales inválidas.')
    ).rejects.toMatchObject({
      name: 'EverlainApiError',
      code: 'HTML_RESPONSE',
      status: 405,
    });

    try {
      await parseApiJsonResponse(
        new Response('<html><body>405</body></html>', { status: 405, headers: { 'Content-Type': 'text/html' } }),
        '/api/auth/login',
        'Error'
      );
    } catch (err) {
      expect(err).toBeInstanceOf(EverlainApiError);
      expect((err as Error).message).toContain('HTTP 405');
      expect((err as Error).message).toContain('modo local');
    }
  });

  it('persists self-hosted API URL in personal mode only and never writes to localStorage in public mode', () => {
    localStorage.removeItem(API_URL_STORAGE_KEY);
    setStoredApiBaseUrl('https://api.everlain.mi-dominio.tld/', 'public');
    expect(getStoredApiBaseUrl()).toBe('');

    setStoredApiBaseUrl('https://api.everlain.mi-dominio.tld/', 'personal');
    expect(getStoredApiBaseUrl()).toBe('https://api.everlain.mi-dominio.tld');
    localStorage.removeItem(API_URL_STORAGE_KEY);
  });

  it('displays build version and commit parity info inside Settings -> Información y versión', () => {
    render(
      <SettingsModal
        initialTab="about"
        user={null}
        deviceMode="personal"
        darkMode={false}
        viewMode="auto"
        groupedView={true}
        isOnline={true}
        syncStatus={{ state: 'idle', lastSyncedAt: null, pendingCount: 0, conflictCount: 0, lastError: null }}
        apiBaseUrl=""
        hasPin={false}
        counts={{ categories: 1, subcategories: 1, notes: 2, trash: 0, conflicts: 0 }}
        onChangeDeviceMode={vi.fn()}
        onToggleDarkMode={vi.fn()}
        onChangeViewMode={vi.fn()}
        onToggleGroupedView={vi.fn()}
        onChangeApiBaseUrl={vi.fn()}
        onSyncNow={vi.fn()}
        onOpenAuth={vi.fn()}
        onOpenBackup={vi.fn()}
        onExportBackup={vi.fn()}
        onOpenDuplicates={vi.fn()}
        onOpenTrash={vi.fn()}
        onOpenImporter={vi.fn()}
        onOpenConflicts={vi.fn()}
        onLockNow={vi.fn()}
        onClose={vi.fn()}
      />
    );

    expect(
      screen.getByText(`v${EVERLAIN_BUILD_INFO.version} (${EVERLAIN_BUILD_INFO.commit})`)
    ).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Descargas de escritorio/i }));
    expect(screen.getByText(/retención de 30 días/i)).toBeTruthy();
  });
});
