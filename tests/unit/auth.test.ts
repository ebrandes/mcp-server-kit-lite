import { describe, expect, it } from 'vitest';
import { findKeyLabel } from '../../src/auth.js';

const KEYS = [
  { label: 'alice', key: 'a'.repeat(32) },
  { label: 'bob', key: 'b'.repeat(32) },
];

describe('findKeyLabel', () => {
  it('returns the label of the matching key', () => {
    expect(findKeyLabel(KEYS, 'a'.repeat(32))).toBe('alice');
    expect(findKeyLabel(KEYS, 'b'.repeat(32))).toBe('bob');
  });

  it('rejects unknown, empty and missing keys', () => {
    expect(findKeyLabel(KEYS, 'c'.repeat(32))).toBeUndefined();
    expect(findKeyLabel(KEYS, '')).toBeUndefined();
    expect(findKeyLabel(KEYS, undefined)).toBeUndefined();
  });

  it('does not match on a prefix of a key', () => {
    expect(findKeyLabel(KEYS, 'a'.repeat(31))).toBeUndefined();
  });
});
