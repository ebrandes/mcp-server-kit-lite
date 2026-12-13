import type { CallToolResult } from '@modelcontextprotocol/server';

/** Machine-readable category of an expected tool failure. */
export type KitErrorCode =
  | 'invalid_input'
  | 'not_configured'
  | 'forbidden'
  | 'upstream_error'
  | 'timeout'
  | 'internal';

/**
 * An expected failure whose message is safe to show the caller.
 *
 * The SDK forwards a thrown error's message verbatim to the client, so only `KitError`
 * messages ever leave the process; the underlying cause stays in the log.
 */
export class KitError extends Error {
  override readonly name = 'KitError';
  readonly code: KitErrorCode;

  constructor(code: KitErrorCode, publicMessage: string, options?: { cause?: unknown }) {
    super(publicMessage, options);
    this.code = code;
  }

  /** The caller-facing text; identical to `message`, named for intent at call sites. */
  get publicMessage(): string {
    return this.message;
  }
}

/**
 * Maps any thrown value to an MCP tool error result.
 *
 * A `KitError` surfaces its public message. Anything else is unexpected and could carry
 * paths, SQL or driver internals, so the caller sees only a reference that the operator
 * can find in the log next to the full error.
 */
export function toToolErrorResult(err: unknown, ref: string): CallToolResult {
  const text = err instanceof KitError ? err.publicMessage : `Internal error (ref ${ref})`;
  return { content: [{ type: 'text', text }], isError: true };
}
