/**
 * Everlain Authenticated Encryption Module (ADR-008).
 * Uses exclusively the standard Web Crypto API (zero external crypto dependencies, USD 0):
 * - Key Derivation: PBKDF2-HMAC-SHA256 (600,000 iterations, 16-byte random salt)
 * - Authenticated Cipher: AES-256-GCM (12-byte random IV per operation + AAD binding)
 */

export const EVERLAIN_CRYPTO_FORMAT = 'everlain-enc-v1' as const;
export const EVERLAIN_DEFAULT_PBKDF2_ITERATIONS = 600_000;

export interface EncryptedEnvelope {
  format: typeof EVERLAIN_CRYPTO_FORMAT;
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  saltB64: string;
  cipher: 'AES-256-GCM';
  ivB64: string;
  aad: string;
  ciphertextB64: string;
}

export interface EncryptOptions {
  aad?: string;
  /** Allows faster iterations strictly in isolated unit tests; production always defaults to 600,000. */
  iterations?: number;
}

function getSubtle(): SubtleCrypto {
  if (typeof globalThis.crypto === 'undefined' || !globalThis.crypto.subtle) {
    throw new Error('Web Crypto API (crypto.subtle) no disponible en este entorno.');
  }
  return globalThis.crypto.subtle;
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

async function deriveAesGcmKey(
  passphrase: string,
  salt: Uint8Array,
  iterations: number
): Promise<CryptoKey> {
  if (!passphrase || passphrase.length < 8) {
    throw new Error('La clave de cifrado debe tener al menos 8 caracteres.');
  }
  const subtle = getSubtle();
  const enc = new TextEncoder();
  const baseKey = await subtle.importKey(
    'raw',
    toArrayBuffer(enc.encode(passphrase)),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );
  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptPayload(
  plaintext: string,
  passphrase: string,
  options: EncryptOptions = {}
): Promise<EncryptedEnvelope> {
  const iterations = options.iterations ?? EVERLAIN_DEFAULT_PBKDF2_ITERATIONS;
  if (!Number.isInteger(iterations) || iterations < 10_000) {
    throw new Error('El parámetro de iteraciones PBKDF2 debe ser un entero >= 10,000.');
  }

  const salt = new Uint8Array(16);
  const iv = new Uint8Array(12);
  globalThis.crypto.getRandomValues(salt);
  globalThis.crypto.getRandomValues(iv);

  const aad = options.aad ?? `${EVERLAIN_CRYPTO_FORMAT}:payload`;
  const key = await deriveAesGcmKey(passphrase, salt, iterations);
  const enc = new TextEncoder();
  const encryptedBuf = await getSubtle().encrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(iv),
      additionalData: toArrayBuffer(enc.encode(aad)),
      tagLength: 128,
    },
    key,
    toArrayBuffer(enc.encode(plaintext))
  );

  return {
    format: EVERLAIN_CRYPTO_FORMAT,
    kdf: 'PBKDF2-SHA256',
    iterations,
    saltB64: bytesToBase64(salt),
    cipher: 'AES-256-GCM',
    ivB64: bytesToBase64(iv),
    aad,
    ciphertextB64: bytesToBase64(new Uint8Array(encryptedBuf)),
  };
}

export async function decryptPayload(
  envelope: EncryptedEnvelope,
  passphrase: string,
  expectedAad?: string
): Promise<string> {
  if (!envelope || typeof envelope !== 'object') {
    throw new Error('Sobre cifrado inválido.');
  }
  if (envelope.format !== EVERLAIN_CRYPTO_FORMAT) {
    throw new Error(`Formato de cifrado no compatible: "${String((envelope as { format?: unknown }).format)}".`);
  }
  if (envelope.kdf !== 'PBKDF2-SHA256' || envelope.cipher !== 'AES-256-GCM') {
    throw new Error('Algoritmo criptográfico no soportado en el sobre cifrado.');
  }
  if (!Number.isInteger(envelope.iterations) || envelope.iterations < 10_000) {
    throw new Error('Parámetros KDF inválidos en el sobre cifrado.');
  }
  if (expectedAad !== undefined && envelope.aad !== expectedAad) {
    throw new Error('Metadato AAD inconsistente: posible sustitución de archivo cifrado.');
  }

  const salt = base64ToBytes(envelope.saltB64);
  const iv = base64ToBytes(envelope.ivB64);
  const ciphertext = base64ToBytes(envelope.ciphertextB64);

  if (salt.length !== 16 || iv.length !== 12 || ciphertext.length < 16) {
    throw new Error('Sobre cifrado truncado o corrupto.');
  }

  const key = await deriveAesGcmKey(passphrase, salt, envelope.iterations);
  const enc = new TextEncoder();
  try {
    const plainBuf = await getSubtle().decrypt(
      {
        name: 'AES-GCM',
        iv: toArrayBuffer(iv),
        additionalData: toArrayBuffer(enc.encode(envelope.aad)),
        tagLength: 128,
      },
      key,
      toArrayBuffer(ciphertext)
    );
    return new TextDecoder().decode(plainBuf);
  } catch {
    throw new Error(
      'No se pudo descifrar el contenido: clave de cifrado incorrecta o datos alterados/corruptos.'
    );
  }
}

export async function sha256Hex(input: string): Promise<string> {
  const digest = await getSubtle().digest('SHA-256', toArrayBuffer(new TextEncoder().encode(input)));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
