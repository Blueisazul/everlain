import {
  decryptPayload,
  encryptPayload,
  type DeviceMode,
  type EncryptedEnvelope,
} from '@everlain/core';

export const GITHUB_VAULT_STORAGE_KEY = 'everlain_cloud_vault_v1';

export interface GitHubVaultSecretPayload {
  userId: string;
  repoSlug: string;
  branch: string;
  token: string;
}

export interface StoredEncryptedVault {
  format: 'everlain-cloud-vault-v1';
  userId: string;
  repoSlug: string;
  branch: string;
  envelope: EncryptedEnvelope;
}

function vaultAad(userId: string): string {
  return `everlain-enc-v1:vault:${userId.trim().toLowerCase()}`;
}

export async function createEncryptedVault(
  payload: GitHubVaultSecretPayload,
  password: string,
  iterations?: number
): Promise<StoredEncryptedVault> {
  const normalizedUser = payload.userId.trim();
  if (!normalizedUser) {
    throw new Error('El ID de usuario es obligatorio (ej. Santi).');
  }
  const envelope = await encryptPayload(JSON.stringify(payload), password, {
    aad: vaultAad(normalizedUser),
    iterations,
  });
  return {
    format: 'everlain-cloud-vault-v1',
    userId: normalizedUser,
    repoSlug: payload.repoSlug.trim(),
    branch: payload.branch.trim() || 'main',
    envelope,
  };
}

export async function unlockEncryptedVault(
  vault: StoredEncryptedVault,
  userId: string,
  password: string
): Promise<GitHubVaultSecretPayload> {
  const normalizedInput = userId.trim().toLowerCase();
  if (!normalizedInput || normalizedInput !== vault.userId.trim().toLowerCase()) {
    throw new Error('El ID de usuario no coincide con la bóveda guardada en este dispositivo.');
  }
  const plain = await decryptPayload(vault.envelope, password, vaultAad(vault.userId));
  return JSON.parse(plain) as GitHubVaultSecretPayload;
}

export function readStoredEncryptedVault(): StoredEncryptedVault | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(GITHUB_VAULT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredEncryptedVault>;
    if (parsed.format === 'everlain-cloud-vault-v1' && parsed.userId && parsed.envelope) {
      return parsed as StoredEncryptedVault;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveStoredEncryptedVault(
  vault: StoredEncryptedVault,
  deviceMode: DeviceMode
): void {
  if (deviceMode !== 'personal' || typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(GITHUB_VAULT_STORAGE_KEY, JSON.stringify(vault));
  } catch {
    // ignore storage quota errors
  }
}

export function clearStoredEncryptedVault(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(GITHUB_VAULT_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function encodePortableVaultCode(vault: StoredEncryptedVault): string {
  const json = JSON.stringify(vault);
  const b64 =
    typeof Buffer !== 'undefined'
      ? Buffer.from(json, 'utf-8').toString('base64')
      : btoa(unescape(encodeURIComponent(json)));
  return `everlain-vault-v1:${b64}`;
}

export function decodePortableVaultCode(code: string): StoredEncryptedVault {
  const trimmed = code.trim();
  if (!trimmed.startsWith('everlain-vault-v1:')) {
    throw new Error('Código portátil inválido (debe iniciar con "everlain-vault-v1:").');
  }
  const b64 = trimmed.slice('everlain-vault-v1:'.length);
  const json =
    typeof Buffer !== 'undefined'
      ? Buffer.from(b64, 'base64').toString('utf-8')
      : decodeURIComponent(escape(atob(b64)));
  const parsed = JSON.parse(json) as Partial<StoredEncryptedVault>;
  if (parsed.format !== 'everlain-cloud-vault-v1' || !parsed.userId || !parsed.envelope) {
    throw new Error('Código portátil corrupto o incompatible.');
  }
  return parsed as StoredEncryptedVault;
}
