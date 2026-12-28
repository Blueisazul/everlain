import { describe, expect, it } from 'vitest';
import {
  clearStoredEncryptedVault,
  createEncryptedVault,
  decodePortableVaultCode,
  encodePortableVaultCode,
  GITHUB_VAULT_STORAGE_KEY,
  readStoredEncryptedVault,
  saveStoredEncryptedVault,
  unlockEncryptedVault,
} from '../config/githubVault';

describe('GitHub Encrypted Personal Vault (AES-256-GCM + ID/Password)', () => {
  it('encrypts token with zero plaintext leak and unlocks with matching ID and password', async () => {
    localStorage.clear();
    const secretToken = 'github_pat_synthetic_secret_value_998877';
    const vault = await createEncryptedVault(
      {
        userId: 'Santi',
        repoSlug: 'Blueisazul/everlain-private-data',
        branch: 'main',
        token: secretToken,
      },
      'ClavePersonalPrueba#2026',
      10_000
    );

    const serialized = JSON.stringify(vault);
    expect(serialized).not.toContain(secretToken);
    expect(serialized).not.toContain('ClavePersonalPrueba');

    saveStoredEncryptedVault(vault, 'personal');
    const persistedRaw = localStorage.getItem(GITHUB_VAULT_STORAGE_KEY) ?? '';
    expect(persistedRaw).not.toContain(secretToken);

    const loaded = readStoredEncryptedVault();
    expect(loaded).not.toBeNull();

    const unlocked = await unlockEncryptedVault(loaded!, 'santi', 'ClavePersonalPrueba#2026');
    expect(unlocked.token).toBe(secretToken);
    expect(unlocked.repoSlug).toBe('Blueisazul/everlain-private-data');
  });

  it('rejects wrong password or wrong user ID', async () => {
    const vault = await createEncryptedVault(
      {
        userId: 'Santi',
        repoSlug: 'Blueisazul/everlain-private-data',
        branch: 'main',
        token: 'ghp_test_token',
      },
      'CorrectPass#2026',
      10_000
    );

    await expect(unlockEncryptedVault(vault, 'OtroUsuario', 'CorrectPass#2026')).rejects.toThrow(
      /no coincide/i
    );
    await expect(unlockEncryptedVault(vault, 'Santi', 'WrongPass#2026')).rejects.toThrow();
  });

  it('never writes vault to localStorage in public device mode', async () => {
    localStorage.clear();
    const vault = await createEncryptedVault(
      {
        userId: 'Santi',
        repoSlug: 'Blueisazul/everlain-private-data',
        branch: 'main',
        token: 'ghp_public_mode_token',
      },
      'PublicTest#2026',
      10_000
    );
    saveStoredEncryptedVault(vault, 'public');
    expect(localStorage.getItem(GITHUB_VAULT_STORAGE_KEY)).toBeNull();
    clearStoredEncryptedVault();
  });

  it('roundtrips portable encrypted vault codes safely without leaking token', async () => {
    const secretToken = 'github_pat_portable_secret_445566';
    const vault = await createEncryptedVault(
      {
        userId: 'Santi',
        repoSlug: 'Blueisazul/everlain-private-data',
        branch: 'main',
        token: secretToken,
      },
      'PortablePass#2026',
      10_000
    );

    const code = encodePortableVaultCode(vault);
    expect(code.startsWith('everlain-vault-v1:')).toBe(true);
    expect(code).not.toContain(secretToken);

    const decoded = decodePortableVaultCode(code);
    const unlocked = await unlockEncryptedVault(decoded, 'Santi', 'PortablePass#2026');
    expect(unlocked.token).toBe(secretToken);
  });
});
