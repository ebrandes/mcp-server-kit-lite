import { z } from 'zod';

/** pino log levels accepted by `LOG_LEVEL`. */
export type LogLevel = 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent';

/** One configured API key. The label identifies the caller in logs; the key never does. */
export interface ApiKeyEntry {
  label: string;
  key: string;
}

/** Validated runtime configuration. Built once at startup by `loadConfig`. */
export interface Config {
  logLevel: LogLevel;
  auth: {
    /** Keys the server accepts, parsed from `API_KEYS` (`label:key` pairs). */
    apiKeys: ApiKeyEntry[];
    /** The key the launching client presents, from `MCP_API_KEY`; checked at startup. */
    presentedKey: string | undefined;
  };
  csv: { dataDir: string; maxBytes: number; maxRows: number };
}

/** Thrown by `loadConfig`; lists every problem by variable name and never echoes a value. */
export class ConfigError extends Error {
  override readonly name = 'ConfigError';
  readonly problems: readonly string[];

  constructor(problems: readonly string[]) {
    super(`Invalid configuration:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    this.problems = problems;
  }
}

const MIN_API_KEY_LENGTH = 32;
const LABEL_PATTERN = /^[A-Za-z0-9_.-]+$/;

const int = (fallback: number, min: number) =>
  z
    .string()
    .trim()
    .regex(/^\d+$/, { error: 'must be a whole number' })
    .transform(Number)
    .pipe(z.number().min(min, { error: `must be at least ${min}` }))
    .default(fallback);

/**
 * Parses `API_KEYS` (`label:key,label:key`). Problems are reported by position and
 * variable name only — a key value is never copied into an error message.
 */
function parseApiKeys(raw: string | undefined, problems: string[]): ApiKeyEntry[] {
  if (raw === undefined || raw.trim() === '') {
    problems.push('API_KEYS: is required (comma-separated label:key pairs)');
    return [];
  }
  const entries: ApiKeyEntry[] = [];
  const seen = new Set<string>();
  raw
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0)
    .forEach((item, index) => {
      const colon = item.indexOf(':');
      const label = colon > 0 ? item.slice(0, colon).trim() : '';
      const key = colon > 0 ? item.slice(colon + 1).trim() : '';
      if (!LABEL_PATTERN.test(label)) {
        problems.push(`API_KEYS: entry ${index + 1} has no valid label (expected label:key)`);
        return;
      }
      if (key.length < MIN_API_KEY_LENGTH) {
        problems.push(`API_KEYS: key for label "${label}" must be at least ${MIN_API_KEY_LENGTH} characters`);
        return;
      }
      if (seen.has(label)) {
        problems.push(`API_KEYS: label "${label}" is repeated`);
        return;
      }
      seen.add(label);
      entries.push({ label, key });
    });
  return entries;
}

const envSchema = z.object({
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  MCP_API_KEY: z.string().trim().min(1).optional(),
  DATA_DIR: z.string().trim().min(1).default('./examples'),
  CSV_MAX_BYTES: int(5_242_880, 1),
  CSV_MAX_ROWS: int(1000, 1),
});

/**
 * Builds the validated config from an environment map (usually `process.env`).
 * Throws `ConfigError` listing every problem found.
 */
export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const problems: string[] = [];
  const apiKeys = parseApiKeys(env.API_KEYS, problems);

  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      problems.push(`${issue.path.join('.') || 'env'}: ${issue.message}`);
    }
  }
  if (problems.length > 0) throw new ConfigError(problems);

  const valid = parsed.success ? parsed.data : undefined;
  if (valid === undefined) throw new ConfigError(problems); // unreachable; satisfies the type checker
  return {
    logLevel: valid.LOG_LEVEL,
    auth: { apiKeys, presentedKey: valid.MCP_API_KEY },
    csv: { dataDir: valid.DATA_DIR, maxBytes: valid.CSV_MAX_BYTES, maxRows: valid.CSV_MAX_ROWS },
  };
}
