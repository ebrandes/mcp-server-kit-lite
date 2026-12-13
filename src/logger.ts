import { pino } from 'pino';
import type { DestinationStream, Logger } from 'pino';
import type { LogLevel } from './config.js';

export type { Logger } from 'pino';

const SECRET_FIELDS = ['authorization', '["x-api-key"]', 'token', 'password', 'secret', 'apiKey'];

/**
 * Fields replaced with `[redacted]` wherever they appear at the top level or one level
 * down (e.g. `token`, `auth.token`), plus credential headers of a request-shaped object
 * (`req.headers.authorization`). A safety net, not a licence: code still logs
 * identifiers, never credentials.
 */
export const REDACT_PATHS: readonly string[] = [
  ...SECRET_FIELDS,
  ...SECRET_FIELDS.map((field) => (field.startsWith('[') ? `*${field}` : `*.${field}`)),
  '*.headers.authorization',
  '*.headers["x-api-key"]',
];

/**
 * Creates the root JSON logger.
 *
 * Writes to stderr by default because stdout carries the MCP stdio protocol. The write is
 * synchronous and no pino transport is used, so log lines cannot interleave with or
 * outlive protocol output.
 */
export function createLogger(
  level: LogLevel,
  destination: DestinationStream = pino.destination({ fd: 2, sync: true }),
): Logger {
  return pino(
    {
      level,
      redact: { paths: [...REDACT_PATHS], censor: '[redacted]' },
      timestamp: pino.stdTimeFunctions.isoTime,
    },
    destination,
  );
}

/** Returns a child logger tagged with the module name, e.g. `moduleLogger(root, 'auth')`. */
export function moduleLogger(parent: Logger, module: string): Logger {
  return parent.child({ module });
}
