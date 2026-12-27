import type { DeviceMode } from '@everlain/core';

export const API_URL_STORAGE_KEY = 'everlain_api_base_url_v1';

export function normalizeApiBaseUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  return trimmed.replace(/\/+$/, '');
}

export function getStoredApiBaseUrl(): string {
  if (typeof localStorage === 'undefined') return '';
  try {
    return normalizeApiBaseUrl(localStorage.getItem(API_URL_STORAGE_KEY) ?? '');
  } catch {
    return '';
  }
}

export function setStoredApiBaseUrl(url: string, deviceMode: DeviceMode): string {
  const normalized = normalizeApiBaseUrl(url);
  if (deviceMode === 'personal' && typeof localStorage !== 'undefined') {
    try {
      if (normalized) {
        localStorage.setItem(API_URL_STORAGE_KEY, normalized);
      } else {
        localStorage.removeItem(API_URL_STORAGE_KEY);
      }
    } catch {
      // ignore storage quota errors
    }
  }
  return normalized;
}

export function isStaticGitHubPagesHost(
  loc: Pick<Location, 'hostname'> | undefined =
    typeof window !== 'undefined' ? window.location : undefined
): boolean {
  return Boolean(loc && loc.hostname.toLowerCase().endsWith('.github.io'));
}

/**
 * Resolves the Everlain API base URL for both Web/PWA and Tauri 2 Desktop.
 * Priority:
 * 1. Explicit runtime argument (`envUrl`) or build-time `VITE_API_BASE_URL`
 * 2. User-configured self-hosted API URL persisted in personal mode (`localStorage`)
 * 3. `http://127.0.0.1:3001` when running inside Tauri (`tauri.localhost` / `tauri:`)
 * 4. `''` (same-origin / Vite dev proxy) in standard web browsers
 */
export function resolveApiBaseUrl(
  envUrl?: string,
  loc: Pick<Location, 'hostname' | 'protocol'> | undefined =
    typeof window !== 'undefined' ? window.location : undefined,
  storedUrl: string = getStoredApiBaseUrl()
): string {
  const configured = normalizeApiBaseUrl(envUrl ?? import.meta.env?.VITE_API_BASE_URL ?? '');
  if (configured) {
    return configured;
  }
  const userConfigured = normalizeApiBaseUrl(storedUrl);
  if (userConfigured) {
    return userConfigured;
  }
  if (
    loc &&
    (loc.protocol === 'tauri:' ||
      loc.hostname === 'tauri.localhost' ||
      loc.hostname.endsWith('.tauri.localhost'))
  ) {
    return 'http://127.0.0.1:3001';
  }
  return '';
}
