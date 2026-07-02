# AtlasAI — MCP Bridge for Jira & Confluence

Bring your Jira, Confluence, and Jira Service Management into any AI client that
speaks the [Model Context Protocol](https://modelcontextprotocol.io) — Claude
Desktop, Cursor, Windsurf, VS Code. Your team's real issues, pages, and requests
become first-class context for the AI, and every action runs through Atlassian's
own auth and permissions.

Built as an [Atlassian Forge](https://developer.atlassian.com/platform/forge/)
app, so it runs entirely inside Atlassian's infrastructure. Nothing self-hosted,
nothing leaves the tenant.

## What it does

Exposes 14 MCP tools over an authenticated Forge web trigger:

- **Jira** — create, get, search, update, transition issues; add comments; read/write custom fields.
- **Confluence** — create page, get page, search.
- **Jira Service Management** — create request, get request(s), add comment.

An AI client connects to the MCP endpoint, authenticates the user with OAuth, and
can then read and act on Jira/Confluence on that user's behalf.

## Architecture

Five layers, all inside Atlassian:

| Layer | Role |
|-------|------|
| **Forge app** | Control plane — config, auth, storage. Runs on Forge serverless. |
| **MCP endpoint** | A Forge web trigger AI clients connect to (streamable HTTP MCP). |
| **Tool engine** | Translates MCP tool calls into Jira/Confluence/JSM REST calls via `@forge/api`. |
| **Storage** | Forge SQL (per-install MySQL) for audit log, custom tools, team profiles; Forge KVS for fast lookups. |
| **Admin UI** | React panel (`@forge/react`) inside Jira for connection + config. |

### Security & auth
- **OAuth 2.1** — 3-legged OAuth with **PKCE** and **dynamic client registration** (RFC 7591), so MCP clients register and authorize per user.
- **Encrypted token storage** and per-user connection records in Forge SQL.
- **Audit log** of every tool call, **rate limiting**, and **license/plan gating** for billing.

## Tech stack

Node.js 22 (Forge functions) · TypeScript · React 18 + `@forge/react` (admin UI) ·
Forge SQL + KVS · Jest for tests.

## Development

> Requires the [Forge CLI](https://developer.atlassian.com/platform/forge/getting-started/)
> and an Atlassian developer site.

```bash
npm install
npm run typecheck      # tsc --noEmit
npm test               # jest
npm run build          # compile TS
npm run build:ui       # build the React admin UI
```

Deploy / run against a dev site:

```bash
forge install          # npm run install:app
forge deploy           # npm run deploy
forge tunnel           # local dev with live logs
```

### OAuth setup
The app authenticates MCP clients via Atlassian 3LO OAuth. Local credentials live
in gitignored `*.local` files (see `.oauth-client-secret.local.example`). **Never
commit them** — `.gitignore` blocks `*.local` for exactly this reason.

## Project layout

```
manifest.yml              Forge modules: MCP web trigger, OAuth endpoints, SQL, admin page
src/webtrigger/           MCP endpoint + OAuth (discovery, register, authorize, callback, token, revoke)
src/tools/                Jira / Confluence / JSM tool implementations + registry
src/oauth/                Atlassian 3LO, PKCE, scopes, auth codes
src/storage/              Forge SQL/KVS: tokens, connections, audit log, rate limiter, custom tools
src/billing/              License + plan cache
static/admin-ui/          React admin panel
forge-sql/migrations/     SQL migrations
docs/                     Architecture, plan, marketplace listing
```

## License

MIT © Apoorva Verma
