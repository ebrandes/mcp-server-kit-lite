import type { ToolAnnotations } from '@modelcontextprotocol/server';
import type { z } from 'zod';
import type { Config } from '../config.js';
import type { Logger } from '../logger.js';

/** What a tool handler receives besides its arguments. */
export interface ToolContext {
  config: Config;
  /** Child logger already tagged with the tool name. */
  logger: Logger;
  /** Aborted when the client cancels the call; pass it to I/O that supports it. */
  signal: AbortSignal;
}

/** One MCP tool. Create it with `defineTool` and register it in `src/server.ts`. */
export interface ToolDefinition<S extends z.ZodObject = z.ZodObject> {
  /** `snake_case` name the model calls the tool by. */
  name: string;
  title?: string;
  /** Tells the model what the tool does and when to use it. */
  description: string;
  /** A `z.object`; describe every field with `.describe()`, the model reads those too. */
  inputSchema: S;
  annotations?: ToolAnnotations;
  /** `true` when the tool can run with this config, otherwise the reason it is disabled. */
  isEnabled?(config: Config): true | string;
  /** Returns a plain JSON object; throws `KitError` for expected failures. */
  handler(args: z.infer<S>, ctx: ToolContext): Promise<Record<string, unknown>>;
}

/** Identity helper that infers handler argument types from `inputSchema`. */
export function defineTool<S extends z.ZodObject>(tool: ToolDefinition<S>): ToolDefinition<S> {
  return tool;
}
