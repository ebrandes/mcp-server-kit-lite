# MCP Server Kit — Lite

**A free, working slice of the [MCP Server Kit](https://682685532666.gumroad.com/l/mcp-server-kit).**
A stdio MCP server in strict TypeScript with an API-key gate and one real tool —
`process_csv` — extracted from the production kit so you can feel the code quality
before you buy anything.

> This is the free Lite edition. The full kit adds HTTP transport, three more tools,
> OAuth, rate limiting, audit log, deploy configs and the complete test suite.
> [Compare editions ↓](#lite-vs-the-full-kit)

## What it does

- **`process_csv`** — reads a CSV from a jailed data directory and returns rows as JSON:
  column selection, `equals`/`contains` filters, and `groupBy` with count or sum.
  The same tool, with the same guards, that ships in the paid kit.
- **API-key gate** — over stdio there is no per-request caller, so the server checks
  once at startup: unless the launching environment presents a key that matches
  `API_KEYS` (SHA-256 digests, constant-time comparison — the full kit's construction),
  it refuses to serve.
- **Clean protocol stream** — structured JSON logs go to stderr; stdout carries only
  JSON-RPC, even if a dependency calls `console.log`.
- **Typed errors** — callers see safe messages, never stack traces.

## Quickstart (under 5 minutes)

Requires Node.js ≥ 22.13.

```bash
git clone https://github.com/ebrandes/mcp-server-kit-lite.git
cd mcp-server-kit-lite
npm install
npm run build

# Generate a key (32+ characters) — you will use the same value twice:
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Add the server to your MCP client. Claude Desktop / Claude Code style config:

```json
{
  "mcpServers": {
    "kit-lite": {
      "command": "node",
      "args": ["/absolute/path/to/mcp-server-kit-lite/dist/index.js"],
      "env": {
        "API_KEYS": "local-dev:<your-generated-key>",
        "MCP_API_KEY": "<your-generated-key>",
        "DATA_DIR": "/absolute/path/to/mcp-server-kit-lite/examples"
      }
    }
  }
}
```

Restart the client and ask it to summarize `sample.csv` (20 orders, shipped with the
repo). A real call, captured from this exact build:

```text
tools/call process_csv {"file":"sample.csv","groupBy":{"column":"status","aggregate":"sum","sumColumn":"amount"}}
→ {"file":"sample.csv","groupBy":"status","aggregate":"sum","sumColumn":"amount",
   "matchedRows":20,"truncated":false,
   "groups":[{"group":"cancelled","count":3,"sum":635.1},
             {"group":"pending","count":5,"sum":756.1},
             {"group":"shipped","count":12,"sum":2947.5}]}
```

Run the tests any time with `npm test` (unit + a stdio integration suite that boots
the real server through the official SDK client).

## Configuration

| Variable | Default | Meaning |
|---|---|---|
| `API_KEYS` | — (required) | Comma-separated `label:key` pairs the server accepts. Keys need 32+ characters. |
| `MCP_API_KEY` | — | The key the client presents; must match one of `API_KEYS` or the server refuses to start. |
| `DATA_DIR` | `./examples` | The only directory `process_csv` may read. Paths outside it are refused, symlinks included. |
| `CSV_MAX_BYTES` | `5242880` | Largest CSV the tool will parse. |
| `CSV_MAX_ROWS` | `1000` | Cap on rows (or groups) returned per call. |
| `LOG_LEVEL` | `info` | `fatal` … `silent`. Logs are JSON on stderr. |

A `.env` file in the working directory is loaded when present; real environment
variables win over it. See `.env.example`.

## Lite vs the full kit

| | Lite (free) | Starter $149 | Pro $299 | Team $499 |
|---|---|---|---|---|
| `process_csv` tool | ✅ | ✅ | ✅ | ✅ |
| API-key auth | ✅ (stdio gate) | ✅ (+ HTTP) | ✅ | ✅ |
| Transports | stdio | HTTP + stdio | HTTP + stdio | HTTP + stdio |
| `db_query`, `http_request`, `send_webhook` | — | ✅ | ✅ | ✅ |
| OAuth 2.1 module (JWKS) | — | — | ✅ | ✅ |
| Rate limiting + audit log | — | — | ✅ | ✅ |
| Extra tools: SMTP email, JSON store | — | — | ✅ | ✅ |
| Docker / Railway / deploy guides | — | ✅ | ✅ | ✅ |
| Full test suite + all docs | mini suite | ✅ | ✅ | ✅ |
| Projects covered | personal | 1 | 5 | Unlimited (1 company) |
| Support | — | Docs | Async email, 48h | Priority + 1 written config review |
| Updates | — | v1.x | v1.x + niche-pack discounts | v1.x + first niche pack included |

**Get the full kit:** https://682685532666.gumroad.com/l/mcp-server-kit
14-day money-back guarantee on every tier.

## Why this exists

In December 2026 a single Upwork job paid **$3,000** for one custom MCP server build.
Every such build starts with the same 2–3 weeks of plumbing. The full kit is that
plumbing, done once and tested (486 tests). Lite is one honest slice of it — same
patterns, same guards, same error discipline — so you can judge the workmanship
yourself instead of trusting a sales page.

## License

Lite is MIT (see `LICENSE`). The full kit is a commercial product with per-tier
project licenses; see the Gumroad page for terms.

[![M8ven Score](https://m8ven.ai/badge/mcp/ebrandes-mcp-server-kit-lite-qtxh2q?v=9b4bd4867fd45d93eb471d867643d72c)](https://m8ven.ai/mcp/ebrandes-mcp-server-kit-lite-qtxh2q?s=readme)
