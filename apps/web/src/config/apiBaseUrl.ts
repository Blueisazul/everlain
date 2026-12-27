/**
 * Resolves the Everlain API base URL for both Web/PWA and Tauri 2 Desktop.
 * - Honors `VITE_API_BASE_URL` when explicitly configured.
 * - Defaults to `http://127.0.0.1:3001` when running inside Tauri (`tauri.localhost` / `tauri:`).
 * - Defaults to `''` (same-origin / Vite dev proxy) in standard web browsers.
 */
export function resolveApiBaseUrl(
  envUrl?: string,
  loc: Pick<Location, 'hostname' | 'protocol'> | undefined =
    typeof window !== 'undefined' ? window.location : undefined
): string {
  const configured = (envUrl ?? import.meta.env?.VITE_API_BASE_URL ?? '').trim();
  if (configured) {
    return configured.replace(/\/$/, '');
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
