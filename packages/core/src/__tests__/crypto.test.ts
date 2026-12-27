import { describe, expect, it } from 'vitest';
import {
  decryptPayload,
  encryptPayload,
  EVERLAIN_CRYPTO_FORMAT,
  type EncryptedEnvelope,
} from '../crypto.js';

const TEST_ITERATIONS = 10_000; // Fast KDF strictly for unit tests; production defaults to 600,000

describe('Mission 04 Bloque 5 — AES-256-GCM Authenticated Encryption', () => {
  it('encrypts and decrypts UTF-8 payloads with unique nonces per operation', async () => {
    const plaintext = 'Nota privada con acentos, ñ y símbolos: rizaga | alina.01 blue 🚀';
    const env1 = await encryptPayload(plaintext, 'ClaveCifrado#2026', {
      aad: 'everlain-enc-v1:snapshot',
      iterations: TEST_ITERATIONS,
    });
    const env2 = await encryptPayload(plaintext, 'ClaveCifrado#2026', {
      aad: 'everlain-enc-v1:snapshot',
      iterations: TEST_ITERATIONS,
    });

    expect(env1.format).toBe(EVERLAIN_CRYPTO_FORMAT);
    expect(env1.ivB64).not.toBe(env2.ivB64);
    expect(env1.saltB64).not.toBe(env2.saltB64);
    expect(env1.ciphertextB64).not.toContain('rizaga');

    const decoded = await decryptPayload(env1, 'ClaveCifrado#2026', 'everlain-enc-v1:snapshot');
    expect(decoded).toBe(plaintext);
  });

  it('rejects wrong passphrase, tampered ciphertext, AAD mismatch, truncated data, and incompatible format', async () => {
    const env = await encryptPayload('{"secret":true}', 'PassphraseValida#1', {
      aad: 'everlain-enc-v1:manifest',
      iterations: TEST_ITERATIONS,
    });

    // Wrong passphrase
    await expect(decryptPayload(env, 'PassphraseIncorrecta#2', 'everlain-enc-v1:manifest')).rejects.toThrow(
      /No se pudo descifrar/i
    );

    // Tampered ciphertext (flip character)
    const tampered: EncryptedEnvelope = {
      ...env,
      ciphertextB64:
        (env.ciphertextB64[0] === 'A' ? 'B' : 'A') + env.ciphertextB64.slice(1),
    };
    await expect(decryptPayload(tampered, 'PassphraseValida#1', 'everlain-enc-v1:manifest')).rejects.toThrow();

    // AAD mismatch (file substitution attack)
    await expect(decryptPayload(env, 'PassphraseValida#1', 'everlain-enc-v1:snapshot')).rejects.toThrow(
      /AAD inconsistente/i
    );

    // Truncated ciphertext
    const truncated: EncryptedEnvelope = { ...env, ciphertextB64: 'AAAA' };
    await expect(decryptPayload(truncated, 'PassphraseValida#1')).rejects.toThrow(/truncado/i);

    // Incompatible format version
    const badFormat = { ...env, format: 'everlain-enc-v99' } as unknown as EncryptedEnvelope;
    await expect(decryptPayload(badFormat, 'PassphraseValida#1')).rejects.toThrow(/no compatible/i);
  });
});
