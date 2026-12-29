/**
 * AES-256-GCM encryption for sensitive user secrets (registrar API keys).
 *
 * Storage format: `<iv_hex>:<authTag_hex>:<ciphertext_hex>`
 * All three parts are required for decryption — tampering any part causes
 * decryption to fail (GCM provides authenticated encryption).
 *
 * Requires ENCRYPTION_KEY env var: exactly 32 bytes encoded as 64 hex chars.
 * Generate with: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
 */

import crypto from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;   // GCM standard: 96-bit IV
const TAG_BYTES = 16;  // GCM auth tag length

function getKey(): Buffer {
    const hex = process.env.ENCRYPTION_KEY;
    if (!hex) {
        throw new Error('ENCRYPTION_KEY environment variable is not set. Cannot encrypt/decrypt secrets.');
    }
    const buf = Buffer.from(hex, 'hex');
    if (buf.length !== 32) {
        throw new Error('ENCRYPTION_KEY must be 32 bytes (64 hex characters).');
    }
    return buf;
}

/**
 * Encrypts a plaintext secret. Returns `iv:authTag:ciphertext` (all hex).
 * A fresh random IV is used every call so identical inputs produce different ciphertext.
 */
export function encryptSecret(plaintext: string): string {
    const key = getKey();
    const iv = crypto.randomBytes(IV_BYTES);
    const cipher = crypto.createCipheriv(ALGORITHM, key, iv, { authTagLength: TAG_BYTES });

    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();

    return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

/**
 * Decrypts a value produced by encryptSecret.
 * Throws if the format is wrong or the auth tag doesn't match (tampered data).
 */
export function decryptSecret(stored: string): string {
    const key = getKey();
    const parts = stored.split(':');
    if (parts.length !== 3) {
        throw new Error('Invalid encrypted secret format.');
    }
    const [ivHex, authTagHex, ciphertextHex] = parts;
    const iv = Buffer.from(ivHex, 'hex');
    const authTag = Buffer.from(authTagHex, 'hex');
    const ciphertext = Buffer.from(ciphertextHex, 'hex');

    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv, { authTagLength: TAG_BYTES });
    decipher.setAuthTag(authTag);

    return decipher.update(ciphertext).toString('utf8') + decipher.final('utf8');
}

/**
 * Returns true if the value looks like an encrypted secret produced by encryptSecret.
 * Used to distinguish legacy plaintext keys from freshly-encrypted ones during migration.
 */
export function isEncrypted(value: string): boolean {
    const parts = value.split(':');
    if (parts.length !== 3) return false;
    // iv (24 hex), authTag (32 hex), ciphertext (variable hex)
    return parts.every(p => p.length > 0 && /^[0-9a-f]+$/i.test(p));
}

/**
 * Safe decrypt: handles both newly-encrypted values and legacy plaintext values
 * that existed before encryption was introduced. Returns null for null/empty.
 *
 * @param value The raw database value
 * @returns The plaintext secret, or null
 */
export function safeDecrypt(value: string | null | undefined): string | null {
    if (!value) return null;
    try {
        if (isEncrypted(value)) {
            return decryptSecret(value);
        }
        // Pre-migration plaintext — return as-is; it will be encrypted on next save.
        return value;
    } catch {
        return null;
    }
}
