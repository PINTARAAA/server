import { createHash } from 'node:crypto';
import { generateFamilyId, generateOpaqueToken, hashToken } from './token.util.js';

describe('auth token util', () => {
  it('generates opaque tokens with 32 random bytes', () => {
    const token = generateOpaqueToken();
    expect(token).toMatch(/^[a-f0-9]{64}$/);
    expect(generateOpaqueToken()).not.toBe(token);
  });

  it('hashes tokens with sha256', () => {
    const token = 'example-token';
    expect(hashToken(token)).toBe(createHash('sha256').update(token).digest('hex'));
    expect(hashToken(token)).toHaveLength(64);
  });

  it('generates unique family ids', () => {
    const familyId = generateFamilyId();
    expect(familyId).toMatch(/^[0-9a-f-]{36}$/);
    expect(generateFamilyId()).not.toBe(familyId);
  });
});
