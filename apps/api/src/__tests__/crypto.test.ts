import { describe, expect, it } from 'vitest';
import { decryptSecret, encryptSecret } from '../utils/crypto.js';

describe('AES-256-GCM crypto utility', () => {
  it('encrypts and decrypts OAuth refresh tokens losslessly', () => {
    const token = '1//0gFakeGoogleRefreshToken_987654321';
    const encrypted = encryptSecret(token);

    expect(encrypted).not.toContain(token);
    expect(encrypted.split(':')).toHaveLength(3);
    expect(decryptSecret(encrypted)).toBe(token);
  });

  it('uses a unique random IV for each encryption', () => {
    const token = 'same-secret-value';
    const first = encryptSecret(token);
    const second = encryptSecret(token);

    expect(first).not.toBe(second);
    expect(decryptSecret(first)).toBe(token);
    expect(decryptSecret(second)).toBe(token);
  });

  it('rejects tampered ciphertext via GCM auth tag verification', () => {
    const encrypted = encryptSecret('sensitive-token');
    const [iv, tag, data] = encrypted.split(':');
    const tampered = `${iv}:${tag}:${data.slice(0, -2)}AA`;

    expect(() => decryptSecret(tampered)).toThrow();
  });
});
