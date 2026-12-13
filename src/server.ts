import { randomBytes } from 'node:crypto';
import { McpServer } from '@modelcontextprotocol/server';
import type { CallToolResult } from '@modelcontextprotocol/server';
import type { Config } from './config.js';
import { KitError, toToolErrorResult } from './errors.js';
import type { Logger } from './logger.js';
import { processCsv } from './tools/csv.js';
import type { ToolContext } from './tools/types.js';

/** Name and version clients see when they connect. */
export const SERVER_INFO = { name: 'mcp-server-kit-lite', version: '1.0.0' };

/**
 * Creates the Lite MCP server with its single tool registered.
 *
 * The handler wrapper is the full kit's pattern, minus the parts Lite does not have
 * (no HTTP auth info, no resource pool, no listeners): handlers only return data or
 * throw; the wrapper times the call, logs `{ tool, durationMs, status }` (never the
 * arguments), and maps errors to clean MCP error results.
 */
export function buildServer(config: Config, logger: Logger): McpServer {
  const verdict = processCsv.isEnabled?.(config) ?? true;
  if (verdict !== true) {
    throw new Error(`process_csv cannot run: ${verdict}. Set DATA_DIR to a directory with .csv files.`);
  }

  const server = new McpServer(SERVER_INFO);
  const toolLogger = logger.child({ tool: processCsv.name });

  server.registerTool(
    processCsv.name,
    {
      description: processCsv.description,
      inputSchema: processCsv.inputSchema,
      ...(processCsv.title !== undefined && { title: processCsv.title }),
      ...(processCsv.annotations !== undefined && { annotations: processCsv.annotations }),
    },
    async (args, sdkCtx): Promise<CallToolResult> => {
      const started = performance.now();
      const ctx: ToolContext = { config, logger: toolLogger, signal: sdkCtx.mcpReq.signal };

      let result: CallToolResult;
      try {
        const output = await processCsv.handler(args, ctx);
        result = { content: [{ type: 'text', text: JSON.stringify(output) }] };
      } catch (err) {
        const ref = randomBytes(4).toString('hex');
        if (err instanceof KitError) {
          toolLogger.warn({ err, ref, code: err.code }, 'tool failed');
        } else {
          toolLogger.error({ err, ref }, 'tool crashed');
        }
        result = toToolErrorResult(err, ref);
      }

      toolLogger.info(
        { durationMs: Math.round(performance.now() - started), status: result.isError === true ? 'error' : 'ok' },
        'tool call',
      );
      return result;
    },
  );
  return server;
}
