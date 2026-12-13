import { existsSync } from 'node:fs';
import { format, inspect } from 'node:util';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { findKeyLabel } from './auth.js';
import { ConfigError, loadConfig } from './config.js';
import { createLogger, moduleLogger } from './logger.js';
import type { Logger } from './logger.js';
import { buildServer } from './server.js';

const ENV_FILE = '.env';
const SHUTDOWN_TIMEOUT_MS = 10_000;

/**
 * In stdio mode stdout carries the protocol, and a single stray byte breaks the client.
 * The console methods that print to stdout are pointed at the logger (stderr) so a
 * dependency calling `console.log` cannot corrupt the stream. (Pattern from the full kit.)
 */
function routeConsoleToLogger(logger: Logger): void {
  const log = moduleLogger(logger, 'console');
  const toLog = (...args: unknown[]): void => log.info(format(...args));
  console.log = toLog;
  console.info = toLog;
  console.debug = toLog;
  console.dirxml = toLog;
  console.dir = (value: unknown) => log.info(inspect(value));
}

async function main(): Promise<void> {
  // Variables already set in the environment win over the file, as hosting platforms expect.
  if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);
  const config = loadConfig(process.env);
  const logger = createLogger(config.logLevel);
  routeConsoleToLogger(logger);

  // API-key gate. Over stdio there is no per-request caller — the client launches this
  // process — so the key check happens once, here: unless the launching environment
  // presents a key the operator configured in API_KEYS, the server refuses to serve.
  const caller = findKeyLabel(config.auth.apiKeys, config.auth.presentedKey);
  if (caller === undefined) {
    logger.error(
      'Refusing to start: MCP_API_KEY is missing or does not match any key in API_KEYS. ' +
        'Set MCP_API_KEY in the client configuration to one of the configured keys.',
    );
    process.exit(1);
  }

  // Fail fast on a bad DATA_DIR before accepting any connection.
  buildServer(config, logger);
  const stdio = serveStdio(() => buildServer(config, logger), {
    onerror: (err) => logger.warn({ err }, 'stdio error'),
  });

  let stopping = false;
  const shutdown = (reason: string): void => {
    if (stopping) return;
    stopping = true;
    logger.info({ reason }, 'shutting down');
    setTimeout(() => process.exit(1), SHUTDOWN_TIMEOUT_MS).unref();
    stdio.close().then(
      () => {
        logger.info('stopped');
        process.exit(0);
      },
      (err: unknown) => {
        logger.error({ err }, 'shutdown failed');
        process.exit(1);
      },
    );
  };
  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  // A stdio client ends the session by closing our stdin; open handles must not keep us alive.
  process.stdin.once('end', () => shutdown('stdin closed'));

  logger.info({ transport: 'stdio', caller, tools: ['process_csv'] }, 'serving');
}

main().catch((err: unknown) => {
  // Config problems are the operator's to fix: print the list, not a stack trace.
  const text = err instanceof ConfigError ? err.message : `Fatal: ${err instanceof Error ? err.stack : String(err)}`;
  process.stderr.write(`${text}\n`);
  process.exit(1);
});
