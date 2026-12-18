import { describe, expect, it } from 'vitest';
import { maskPhone, normalizePhone, toChatId } from './phone.js';

describe('normalizePhone', () => {
  it('normalizes common Indonesian formats', () => {
    expect(normalizePhone('081234567890')).toBe('6281234567890');
    expect(normalizePhone('81234567890')).toBe('6281234567890');
    expect(normalizePhone('6281234567890')).toBe('6281234567890');
    expect(normalizePhone('+62 812-3456-7890')).toBe('6281234567890');
    expect(normalizePhone('(0812) 3456.7890')).toBe('6281234567890');
  });

  it('rejects missing, invalid, too short, or too long numbers', () => {
    expect(normalizePhone(null)).toBeNull();
    expect(normalizePhone(undefined)).toBeNull();
    expect(normalizePhone('')).toBeNull();
    expect(normalizePhone('abc')).toBeNull();
    expect(normalizePhone('021234')).toBeNull();
    expect(normalizePhone('0812')).toBeNull();
    expect(normalizePhone('6281234567890123')).toBeNull();
  });
});

describe('toChatId', () => {
  it('builds a WAHA chat id', () => {
    expect(toChatId('628123456789')).toBe('628123456789@c.us');
  });
});

describe('maskPhone', () => {
  it('masks the middle of a phone number', () => {
    expect(maskPhone('628123456789')).toBe('62****789');
    expect(maskPhone('123')).toBe('****');
  });
});
