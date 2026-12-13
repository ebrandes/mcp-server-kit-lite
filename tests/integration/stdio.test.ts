import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { describe, expect, it } from 'vitest';

const ENTRY = fileURLToPath(new URL('../../src/index.ts', import.meta.url));
const EXAMPLES = fileURLToPath(new URL('../../examples', import.meta.url));
// Absolute, because the spawned server resolves `tsx` from its own module tree.
const TSX = pathToFileURL(createRequire(import.meta.url).resolve('tsx')).href;
// Spawning tsx costs about a second per process.
const TIMEOUT = 30_000;

const KEY = 'test-key-0123456789abcdef01234567'; // 33 chars, test-only

function toolJson(result: Awaited<ReturnType<Client['callTool']>>): Record<string, unknown> {
  const [first] = (result.content ?? []) as { type: string; text?: string }[];
  if (first?.type !== 'text' || first.text === undefined) throw new Error('expected a text result');
  return JSON.parse(first.text) as Record<string, unknown>;
}

describe('stdio server (Lite)', () => {
  it(
    'lists only process_csv and answers a real call through the official stdio client',
    async () => {
      const transport = new StdioClientTransport({
        command: process.execPath,
        args: ['--import', TSX, ENTRY],
        env: { API_KEYS: `test:${KEY}`, MCP_API_KEY: KEY, DATA_DIR: EXAMPLES, LOG_LEVEL: 'silent' },
        stderr: 'ignore',
      });
      const client = new Client({ name: 'lite-test', version: '0.0.0' }, { versionNegotiation: { mode: 'auto' } });
      await client.connect(transport);
      try {
        expect((await client.listTools()).tools.map((tool) => tool.name)).toEqual(['process_csv']);

        const grouped = await client.callTool({
          name: 'process_csv',
          arguments: { file: 'sample.csv', groupBy: { column: 'status', aggregate: 'count' } },
        });
        expect(toolJson(grouped).groups).toEqual([
          { group: 'cancelled', count: 3 },
          { group: 'pending', count: 5 },
          { group: 'shipped', count: 12 },
        ]);

        const filtered = await client.callTool({
          name: 'process_csv',
          arguments: {
            file: 'sample.csv',
            select: ['customer', 'amount'],
            filters: [{ column: 'region', op: 'equals', value: 'North' }],
            limit: 2,
          },
        });
        const payload = toolJson(filtered);
        expect(payload.matchedRows).toBe(5);
        expect(payload.rows).toEqual([
          { customer: 'Acme Corp', amount: '250.00' },
          { customer: 'Stark, Wayne & Partners', amount: '421.20' },
        ]);
      } finally {
        await client.close();
      }
    },
    TIMEOUT,
  );

  it(
    'refuses to start when MCP_API_KEY does not match a configured key',
    async () => {
      const child = spawn(process.execPath, ['--import', TSX, ENTRY], {
        env: {
          ...process.env,
          API_KEYS: `test:${KEY}`,
          MCP_API_KEY: 'wrong-key-0123456789abcdef0123456',
          DATA_DIR: EXAMPLES,
          LOG_LEVEL: 'info',
        },
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      let stderr = '';
      child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
      const [code] = (await once(child, 'exit')) as [number | null];
      expect(code).toBe(1);
      expect(stderr).toContain('Refusing to start');
      expect(stderr).not.toContain(KEY);
    },
    TIMEOUT,
  );
});
