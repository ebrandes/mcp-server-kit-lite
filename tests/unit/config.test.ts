import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from '../../src/config.js';

const KEY = 'x'.repeat(32);

describe('loadConfig', () => {
  it('parses keys and applies defaults', () => {
    const config = loadConfig({ API_KEYS: `dev:${KEY}`, MCP_API_KEY: KEY });
    expect(config.auth.apiKeys).toEqual([{ label: 'dev', key: KEY }]);
    expect(config.auth.presentedKey).toBe(KEY);
    expect(config.csv).toEqual({ dataDir: './examples', maxBytes: 5_242_880, maxRows: 1000 });
    expect(config.logLevel).toBe('info');
  });

  it('requires API_KEYS', () => {
    expect(() => loadConfig({})).toThrow(ConfigError);
  });

  it('rejects a short key without echoing it in the error', () => {
    const short = 'short-secret';
    try {
      loadConfig({ API_KEYS: `dev:${short}` });
      expect.unreachable('should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(ConfigError);
      expect((err as Error).message).toContain('at least 32 characters');
      expect((err as Error).message).not.toContain(short);
    }
  });

  it('rejects a non-numeric CSV_MAX_ROWS', () => {
    expect(() => loadConfig({ API_KEYS: `dev:${KEY}`, CSV_MAX_ROWS: 'many' })).toThrow(ConfigError);
  });
});
