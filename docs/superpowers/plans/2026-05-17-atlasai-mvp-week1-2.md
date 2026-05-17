# AtlasAI MCP Bridge — Week 1–2 MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship a Forge app on a staging Atlassian site where Claude Desktop can connect via a pasted URL and read real Jira issues + Confluence pages through 4 MCP tools.

**Architecture:** Forge serverless Node.js 22 app. A single web trigger implements the MCP HTTP/JSON-RPC protocol (`initialize`, `tools/list`, `tools/call`). Auth is a HMAC-SHA256 signed personal token embedded in the URL; rate limiting and token lookup use Forge KVS; user records persist in Forge SQL. Tools call Jira REST v3 and Confluence v2 via `@forge/api`. Admin UI is a React Custom UI panel exposing a "Connect User → copy URL" flow.

**Tech Stack:** Forge CLI, Node.js 22, TypeScript 5, `@forge/api`, `@forge/kvs`, `@forge/sql`, `@forge/bridge`, `@forge/resolver`, React 18, `@atlaskit/*`, Jest + ts-jest.

**Out of scope for this plan (deferred to later plans):** write tools, JSM, custom tools, audit log UI, team profiles, Bitbucket, scheduled triggers, billing enforcement (plan tier hardcoded to `free` until Week 3 plan).

---

## File Structure

**New files (all paths relative to repo root `/Volumes/SSD/Apoorva/AtlassionApps/JiraLink_AI/`):**

- `manifest.yml` — Forge app declaration (web trigger, custom UI module, scopes, storage)
- `package.json` + `tsconfig.json` + `jest.config.js` — toolchain
- `src/webtrigger/mcpEndpoint.ts` — MCP JSON-RPC handler (one entry point)
- `src/webtrigger/mcpProtocol.ts` — pure helpers: parse request, build response/error envelopes
- `src/auth/tokenManager.ts` — sign/verify HMAC tokens; no I/O, pure
- `src/auth/userContext.ts` — resolve token → `UserContext { id, installationId, plan }` from KVS
- `src/storage/rateLimiter.ts` — KVS-backed per-user-per-hour counter
- `src/storage/userConnections.ts` — Forge SQL CRUD for `user_connections`
- `src/storage/schema.ts` — TypeScript types mirroring SQL schema
- `src/tools/registry.ts` — built-in tool list + `getToolsForUser`
- `src/tools/types.ts` — `ToolDefinition`, `ToolResult`, `UserContext` types
- `src/tools/jira/search.ts` — `jira_search` handler
- `src/tools/jira/getIssue.ts` — `jira_get_issue` handler
- `src/tools/confluence/search.ts` — `confluence_search` handler
- `src/tools/confluence/getPage.ts` — `confluence_get_page` handler
- `src/resolvers/index.ts` — admin UI ↔ backend resolver (list/create user connections)
- `forge-sql/migrations/001_create_user_connections.sql`
- `forge-sql/migrations/002_create_audit_log.sql` (table created now even though writes start in Week 5)
- `static/admin-ui/` — Vite + React 18 app
  - `static/admin-ui/src/App.tsx` — router shell
  - `static/admin-ui/src/pages/Dashboard.tsx`
  - `static/admin-ui/src/pages/ConnectUser.tsx`
  - `static/admin-ui/src/api.ts` — thin `invoke` wrapper
  - `static/admin-ui/package.json`, `vite.config.ts`, `index.html`
- `tests/` — Jest tests mirroring `src/` tree
- `.gitignore`, `README.md`

**Boundaries:**
- Pure logic (token signing, MCP envelope helpers, registry filtering) → unit-tested with no mocks.
- Tool handlers → mock `@forge/api` (we don't own it) per the user's CLAUDE.md rule.
- Forge SQL/KVS → tested via integration tests against the local Forge tunnel in Task 16 (smoke); unit tests stub the modules.

---

## Task 1: Repository scaffold and toolchain

**Files:**
- Create: `package.json`, `tsconfig.json`, `jest.config.js`, `.gitignore`, `README.md`

- [ ] **Step 1: Initialize git and create `.gitignore`**

Run:
```bash
cd /Volumes/SSD/Apoorva/AtlassionApps/JiraLink_AI
git init
```

Create `.gitignore`:
```
node_modules/
dist/
.forge/
*.log
.DS_Store
static/admin-ui/dist/
coverage/
```

- [ ] **Step 2: Create `package.json`**

```json
{
  "name": "atlasai-mcp-bridge",
  "version": "0.1.0",
  "private": true,
  "engines": { "node": ">=22" },
  "scripts": {
    "build": "tsc -p tsconfig.json",
    "build:ui": "cd static/admin-ui && npm install && npm run build",
    "test": "jest",
    "test:watch": "jest --watch",
    "lint": "tsc --noEmit",
    "deploy": "forge deploy",
    "install:app": "forge install",
    "tunnel": "forge tunnel"
  },
  "dependencies": {
    "@forge/api": "^4.0.0",
    "@forge/bridge": "^4.0.0",
    "@forge/kvs": "^1.0.0",
    "@forge/resolver": "^1.6.0",
    "@forge/sql": "^3.0.0"
  },
  "devDependencies": {
    "@types/jest": "^29.5.0",
    "@types/node": "^22.0.0",
    "jest": "^29.7.0",
    "ts-jest": "^29.1.0",
    "typescript": "^5.4.0"
  }
}
```

- [ ] **Step 3: Create `tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "CommonJS",
    "lib": ["ES2022"],
    "outDir": "dist",
    "rootDir": "src",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "resolveJsonModule": true,
    "declaration": false,
    "sourceMap": true
  },
  "include": ["src/**/*"],
  "exclude": ["node_modules", "dist", "tests", "static"]
}
```

- [ ] **Step 4: Create `jest.config.js`**

```javascript
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/tests'],
  testMatch: ['**/*.test.ts'],
  collectCoverageFrom: ['src/**/*.ts'],
  moduleNameMapper: {
    '^@forge/(.*)$': '<rootDir>/tests/__mocks__/@forge/$1.ts'
  }
};
```

- [ ] **Step 5: Install dependencies and verify**

Run:
```bash
npm install
npx tsc --version
npx jest --version
```
Expected: TypeScript 5.4.x and Jest 29.7.x print versions.

- [ ] **Step 6: Commit**

```bash
git add package.json tsconfig.json jest.config.js .gitignore
git commit -m "chore: bootstrap toolchain (ts, jest, forge deps)"
```

---

## Task 2: Forge manifest

**Files:**
- Create: `manifest.yml`

- [ ] **Step 1: Verify Forge CLI is installed**

Run: `forge --version`
Expected: prints `>=10.0.0`. If missing, install: `npm install -g @forge/cli` and run `forge login`.

- [ ] **Step 2: Create `manifest.yml`**

```yaml
modules:
  webtrigger:
    - key: mcp-endpoint
      function: mcpEndpoint
  jira:globalPage:
    - key: atlasai-admin
      resource: admin-ui
      resolver:
        function: adminResolver
      title: AtlasAI MCP Bridge
  function:
    - key: mcpEndpoint
      handler: webtrigger/mcpEndpoint.handler
    - key: adminResolver
      handler: resolvers/index.handler
resources:
  - key: admin-ui
    path: static/admin-ui/dist
app:
  runtime:
    name: nodejs22.x
  id: ari:cloud:ecosystem::app/REPLACE_WITH_APP_ID_FROM_FORGE_REGISTER
permissions:
  scopes:
    - read:jira-work
    - read:jira-user
    - read:board-scope:jira-software
    - read:page:confluence
    - read:space:confluence
    - storage:app
  external:
    fetch:
      backend: []
```

- [ ] **Step 3: Register the app to get a real `app.id`**

Run:
```bash
forge register
```
When prompted, name it `atlasai-mcp-bridge`. Forge writes the real `app.id` into the manifest. Verify:
```bash
grep "app/" manifest.yml
```
Expected: a line like `id: ari:cloud:ecosystem::app/<uuid>`.

- [ ] **Step 4: Commit**

```bash
git add manifest.yml
git commit -m "feat: forge manifest with mcp web trigger and admin global page"
```

---

## Task 3: Forge SQL migrations

**Files:**
- Create: `forge-sql/migrations/001_create_user_connections.sql`
- Create: `forge-sql/migrations/002_create_audit_log.sql`

- [ ] **Step 1: Write `001_create_user_connections.sql`**

```sql
CREATE TABLE user_connections (
  id              VARCHAR(36)  PRIMARY KEY,
  atlassian_id    VARCHAR(128) NOT NULL UNIQUE,
  display_name    VARCHAR(256),
  email           VARCHAR(256),
  token_hash      VARCHAR(64)  NOT NULL,
  token_expiry    BIGINT       NOT NULL,
  plan_tier       VARCHAR(16)  NOT NULL DEFAULT 'free',
  team_id         VARCHAR(36),
  is_active       BOOLEAN      NOT NULL DEFAULT TRUE,
  created_at      BIGINT       NOT NULL,
  last_active     BIGINT,
  INDEX idx_token_hash (token_hash),
  INDEX idx_active (is_active)
);
```

- [ ] **Step 2: Write `002_create_audit_log.sql`**

(Schema is created in MVP so Week 5 can start writing without a migration step; nothing reads it yet.)

```sql
CREATE TABLE audit_log (
  id             VARCHAR(36)  PRIMARY KEY,
  user_id        VARCHAR(128) NOT NULL,
  tool_name      VARCHAR(128),
  mcp_method     VARCHAR(64)  NOT NULL,
  input_summary  TEXT,
  result_status  VARCHAR(16),
  duration_ms    INT,
  created_at     BIGINT       NOT NULL,
  INDEX idx_user_created (user_id, created_at),
  INDEX idx_created (created_at)
);
```

- [ ] **Step 3: Commit**

```bash
git add forge-sql/migrations/
git commit -m "feat: sql migrations for user_connections and audit_log"
```

---

## Task 4: Token manager (HMAC sign/verify) — TDD

**Files:**
- Test: `tests/auth/tokenManager.test.ts`
- Create: `src/auth/tokenManager.ts`

The token manager is pure crypto. We own this code, so test it directly with no mocks.

- [ ] **Step 1: Create `tests/__mocks__/@forge/api.ts` stub**

(Required by `jest.config.js` so test files that transitively import `@forge/api` don't blow up.)

```typescript
export default {
  asApp: () => ({
    requestJira: jest.fn(),
    requestConfluence: jest.fn()
  }),
  asUser: () => ({
    requestJira: jest.fn(),
    requestConfluence: jest.fn()
  }),
  route: (strings: TemplateStringsArray, ...values: any[]) =>
    strings.reduce((acc, s, i) => acc + s + (values[i] ?? ''), '')
};
```

Also create stubs:

`tests/__mocks__/@forge/kvs.ts`:
```typescript
export const kvs = {
  get: jest.fn(),
  set: jest.fn(),
  delete: jest.fn(),
  getMany: jest.fn()
};
```

`tests/__mocks__/@forge/sql.ts`:
```typescript
const sql = jest.fn();
(sql as any).executeRaw = jest.fn();
export default sql;
```

`tests/__mocks__/@forge/resolver.ts`:
```typescript
export default class Resolver {
  define = jest.fn();
  getDefinitions = jest.fn(() => ({}));
}
```

- [ ] **Step 2: Write failing test `tests/auth/tokenManager.test.ts`**

```typescript
import { signToken, verifyToken, TokenPayload } from '../../src/auth/tokenManager';

const SECRET = 'test-secret-do-not-use-in-prod';

describe('tokenManager', () => {
  test('signs and verifies a round-trip token', () => {
    const payload: TokenPayload = {
      userId: 'acc-123',
      installationId: 'inst-456',
      plan: 'free',
      expiry: Date.now() + 60_000
    };
    const token = signToken(payload, SECRET);
    expect(typeof token).toBe('string');
    expect(token.split('.').length).toBe(2); // base64url(payload).signature

    const verified = verifyToken(token, SECRET);
    expect(verified).toEqual(payload);
  });

  test('rejects token with bad signature', () => {
    const payload: TokenPayload = {
      userId: 'acc-123', installationId: 'inst-456', plan: 'free',
      expiry: Date.now() + 60_000
    };
    const token = signToken(payload, SECRET);
    const tampered = token.slice(0, -2) + 'XX';
    expect(verifyToken(tampered, SECRET)).toBeNull();
  });

  test('rejects expired token', () => {
    const payload: TokenPayload = {
      userId: 'acc-123', installationId: 'inst-456', plan: 'free',
      expiry: Date.now() - 1000
    };
    const token = signToken(payload, SECRET);
    expect(verifyToken(token, SECRET)).toBeNull();
  });

  test('rejects token signed with different secret', () => {
    const payload: TokenPayload = {
      userId: 'acc-123', installationId: 'inst-456', plan: 'free',
      expiry: Date.now() + 60_000
    };
    const token = signToken(payload, SECRET);
    expect(verifyToken(token, 'other-secret')).toBeNull();
  });

  test('hashToken returns deterministic sha256 hex of 64 chars', () => {
    const { hashToken } = require('../../src/auth/tokenManager');
    const h1 = hashToken('abc.def');
    const h2 = hashToken('abc.def');
    expect(h1).toBe(h2);
    expect(h1).toHaveLength(64);
    expect(h1).toMatch(/^[0-9a-f]{64}$/);
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npx jest tests/auth/tokenManager.test.ts`
Expected: FAIL — `Cannot find module '../../src/auth/tokenManager'`.

- [ ] **Step 4: Implement `src/auth/tokenManager.ts`**

```typescript
import { createHmac, createHash, timingSafeEqual } from 'crypto';

export interface TokenPayload {
  userId: string;
  installationId: string;
  plan: 'free' | 'standard' | 'pro' | 'enterprise';
  expiry: number;
}

function b64urlEncode(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlDecode(str: string): Buffer {
  const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4));
  return Buffer.from(str.replace(/-/g, '+').replace(/_/g, '/') + pad, 'base64');
}

export function signToken(payload: TokenPayload, secret: string): string {
  const body = b64urlEncode(Buffer.from(JSON.stringify(payload), 'utf8'));
  const sig = b64urlEncode(createHmac('sha256', secret).update(body).digest());
  return `${body}.${sig}`;
}

export function verifyToken(token: string, secret: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = b64urlEncode(createHmac('sha256', secret).update(body).digest());
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  let payload: TokenPayload;
  try {
    payload = JSON.parse(b64urlDecode(body).toString('utf8'));
  } catch {
    return null;
  }
  if (typeof payload.expiry !== 'number' || payload.expiry < Date.now()) return null;
  return payload;
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx jest tests/auth/tokenManager.test.ts`
Expected: all 5 tests pass.

- [ ] **Step 6: Commit**

```bash
git add src/auth/tokenManager.ts tests/auth/tokenManager.test.ts tests/__mocks__/
git commit -m "feat(auth): hmac-sha256 token sign/verify with timing-safe compare"
```

---

## Task 5: MCP protocol helpers — TDD

**Files:**
- Test: `tests/webtrigger/mcpProtocol.test.ts`
- Create: `src/webtrigger/mcpProtocol.ts`

- [ ] **Step 1: Write failing test**

```typescript
import { mcpResult, mcpError, parseRequest } from '../../src/webtrigger/mcpProtocol';

describe('mcpProtocol', () => {
  test('mcpResult wraps payload as JSON-RPC 2.0 success', () => {
    const env = mcpResult(7, { ok: true });
    expect(env).toEqual({
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 7, result: { ok: true } })
    });
  });

  test('mcpError returns http status and JSON-RPC error', () => {
    const env = mcpError(401, 'Unauthorized', 'req-1');
    expect(env.statusCode).toBe(401);
    const body = JSON.parse(env.body);
    expect(body).toEqual({
      jsonrpc: '2.0',
      id: 'req-1',
      error: { code: 401, message: 'Unauthorized' }
    });
  });

  test('parseRequest returns method, params, id on valid body', () => {
    const raw = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} });
    expect(parseRequest(raw)).toEqual({ method: 'tools/list', params: {}, id: 1 });
  });

  test('parseRequest returns null on malformed json', () => {
    expect(parseRequest('not json')).toBeNull();
  });

  test('parseRequest returns null when method missing', () => {
    expect(parseRequest('{"jsonrpc":"2.0","id":1}')).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest tests/webtrigger/mcpProtocol.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `src/webtrigger/mcpProtocol.ts`**

```typescript
export interface McpRequest {
  method: string;
  params: any;
  id: string | number | null;
}

export interface HttpResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

export function parseRequest(raw: string): McpRequest | null {
  try {
    const obj = JSON.parse(raw);
    if (typeof obj.method !== 'string') return null;
    return { method: obj.method, params: obj.params ?? {}, id: obj.id ?? null };
  } catch {
    return null;
  }
}

export function mcpResult(id: string | number | null, result: unknown): HttpResponse {
  return {
    statusCode: 200,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id, result })
  };
}

export function mcpError(
  status: number,
  message: string,
  id: string | number | null = null
): HttpResponse {
  return {
    statusCode: status,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id, error: { code: status, message } })
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx jest tests/webtrigger/mcpProtocol.test.ts`
Expected: all 5 tests pass.

- [ ] **Step 5: Commit**

```bash
git add src/webtrigger/mcpProtocol.ts tests/webtrigger/mcpProtocol.test.ts
git commit -m "feat(mcp): json-rpc 2.0 request/response helpers"
```

---

## Task 6: Rate limiter (KVS-backed) — TDD

**Files:**
- Test: `tests/storage/rateLimiter.test.ts`
- Create: `src/storage/rateLimiter.ts`

- [ ] **Step 1: Write failing test**

```typescript
import { checkRateLimit, LIMITS } from '../../src/storage/rateLimiter';
import { kvs } from '@forge/kvs';

describe('rateLimiter', () => {
  beforeEach(() => jest.clearAllMocks());

  test('LIMITS table matches plan tiers', () => {
    expect(LIMITS.free).toBe(100);
    expect(LIMITS.standard).toBe(1000);
    expect(LIMITS.pro).toBe(Infinity);
    expect(LIMITS.enterprise).toBe(Infinity);
  });

  test('allows request when under limit, increments counter', async () => {
    (kvs.get as jest.Mock).mockResolvedValue(5);
    (kvs.set as jest.Mock).mockResolvedValue(undefined);

    const ok = await checkRateLimit('user-1', 'free');
    expect(ok).toBe(true);
    expect(kvs.set).toHaveBeenCalledWith(
      expect.stringMatching(/^rate_limit:user-1:/),
      6,
      { ttlSeconds: 3600 }
    );
  });

  test('rejects when over limit', async () => {
    (kvs.get as jest.Mock).mockResolvedValue(100);
    const ok = await checkRateLimit('user-1', 'free');
    expect(ok).toBe(false);
    expect(kvs.set).not.toHaveBeenCalled();
  });

  test('treats missing counter as 0', async () => {
    (kvs.get as jest.Mock).mockResolvedValue(undefined);
    const ok = await checkRateLimit('user-1', 'free');
    expect(ok).toBe(true);
    expect(kvs.set).toHaveBeenCalledWith(expect.any(String), 1, { ttlSeconds: 3600 });
  });

  test('pro plan never rate-limits', async () => {
    (kvs.get as jest.Mock).mockResolvedValue(999_999);
    const ok = await checkRateLimit('user-1', 'pro');
    expect(ok).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest tests/storage/rateLimiter.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `src/storage/rateLimiter.ts`**

```typescript
import { kvs } from '@forge/kvs';

export const LIMITS: Record<string, number> = {
  free: 100,
  standard: 1000,
  pro: Infinity,
  enterprise: Infinity
};

export async function checkRateLimit(userId: string, plan: string): Promise<boolean> {
  const limit = LIMITS[plan] ?? LIMITS.free;
  if (limit === Infinity) return true;

  const hourBucket = Math.floor(Date.now() / 3_600_000);
  const key = `rate_limit:${userId}:${hourBucket}`;
  const current = (await kvs.get<number>(key)) ?? 0;

  if (current >= limit) return false;
  await kvs.set(key, current + 1, { ttlSeconds: 3600 });
  return true;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx jest tests/storage/rateLimiter.test.ts`
Expected: all 5 tests pass.

- [ ] **Step 5: Commit**

```bash
git add src/storage/rateLimiter.ts tests/storage/rateLimiter.test.ts
git commit -m "feat(storage): kvs-backed per-hour rate limiter"
```

---

## Task 7: User context resolver — TDD

**Files:**
- Test: `tests/auth/userContext.test.ts`
- Create: `src/auth/userContext.ts`

- [ ] **Step 1: Write failing test**

```typescript
import { resolveUserFromToken } from '../../src/auth/userContext';
import { signToken } from '../../src/auth/tokenManager';
import { kvs } from '@forge/kvs';

const SECRET = 'test-secret';

describe('userContext.resolveUserFromToken', () => {
  beforeEach(() => jest.clearAllMocks());

  test('returns user when token is valid and active', async () => {
    const payload = {
      userId: 'acc-1', installationId: 'inst-1', plan: 'free' as const,
      expiry: Date.now() + 60_000
    };
    const token = signToken(payload, SECRET);
    (kvs.get as jest.Mock).mockResolvedValue({ active: true });

    const user = await resolveUserFromToken(token, SECRET);
    expect(user).toEqual({
      id: 'acc-1', installationId: 'inst-1', plan: 'free'
    });
  });

  test('returns null when token signature invalid', async () => {
    const user = await resolveUserFromToken('garbage.token', SECRET);
    expect(user).toBeNull();
  });

  test('returns null when token revoked in KVS', async () => {
    const token = signToken({
      userId: 'acc-1', installationId: 'inst-1', plan: 'free',
      expiry: Date.now() + 60_000
    }, SECRET);
    (kvs.get as jest.Mock).mockResolvedValue({ active: false });
    expect(await resolveUserFromToken(token, SECRET)).toBeNull();
  });

  test('returns null when no KVS record exists', async () => {
    const token = signToken({
      userId: 'acc-1', installationId: 'inst-1', plan: 'free',
      expiry: Date.now() + 60_000
    }, SECRET);
    (kvs.get as jest.Mock).mockResolvedValue(undefined);
    expect(await resolveUserFromToken(token, SECRET)).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest tests/auth/userContext.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `src/auth/userContext.ts`**

```typescript
import { kvs } from '@forge/kvs';
import { verifyToken, hashToken } from './tokenManager';

export interface UserContext {
  id: string;
  installationId: string;
  plan: 'free' | 'standard' | 'pro' | 'enterprise';
}

export async function resolveUserFromToken(
  token: string,
  secret: string
): Promise<UserContext | null> {
  const payload = verifyToken(token, secret);
  if (!payload) return null;

  const record = await kvs.get<{ active: boolean }>(`user_token:${hashToken(token)}`);
  if (!record || !record.active) return null;

  return {
    id: payload.userId,
    installationId: payload.installationId,
    plan: payload.plan
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx jest tests/auth/userContext.test.ts`
Expected: all 4 tests pass.

- [ ] **Step 5: Commit**

```bash
git add src/auth/userContext.ts tests/auth/userContext.test.ts
git commit -m "feat(auth): resolve user context from signed token + kvs lookup"
```

---

## Task 8: Tool types and registry foundation — TDD

**Files:**
- Test: `tests/tools/registry.test.ts`
- Create: `src/tools/types.ts`
- Create: `src/tools/registry.ts`

- [ ] **Step 1: Write failing test**

```typescript
import { getToolsForUser, BUILT_IN_TOOLS } from '../../src/tools/registry';
import { UserContext } from '../../src/auth/userContext';

describe('tools/registry', () => {
  const freeUser: UserContext = { id: 'u', installationId: 'i', plan: 'free' };

  test('BUILT_IN_TOOLS includes the 4 MVP tools', () => {
    const names = BUILT_IN_TOOLS.map(t => t.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'jira_search', 'jira_get_issue',
        'confluence_search', 'confluence_get_page'
      ])
    );
  });

  test('every tool has name, description, inputSchema, handler, requiredPlan', () => {
    for (const t of BUILT_IN_TOOLS) {
      expect(typeof t.name).toBe('string');
      expect(t.description.length).toBeGreaterThan(20);
      expect(t.description.length).toBeLessThanOrEqual(512);
      expect(t.inputSchema.type).toBe('object');
      expect(typeof t.handler).toBe('function');
      expect(['free', 'standard', 'pro', 'enterprise']).toContain(t.requiredPlan);
    }
  });

  test('getToolsForUser returns all free-tier tools for free user', async () => {
    const tools = await getToolsForUser(freeUser);
    const names = tools.map(t => t.name);
    expect(names).toContain('jira_search');
    expect(names).toContain('confluence_search');
  });

  test('returns the MCP-protocol-shaped descriptor (name, description, inputSchema)', async () => {
    const tools = await getToolsForUser(freeUser);
    const t = tools[0];
    expect(t).toHaveProperty('name');
    expect(t).toHaveProperty('description');
    expect(t).toHaveProperty('inputSchema');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest tests/tools/registry.test.ts`
Expected: FAIL — modules not found.

- [ ] **Step 3: Implement `src/tools/types.ts`**

```typescript
import { UserContext } from '../auth/userContext';

export interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: { type: 'object'; properties: Record<string, any>; required?: string[] };
  handler: ToolHandler;
  requiredPlan: 'free' | 'standard' | 'pro' | 'enterprise';
}

export type ToolHandler = (input: any, user: UserContext) => Promise<ToolResult>;

export interface ToolResult {
  content: Array<{ type: 'text'; text: string }>;
  isError?: boolean;
}
```

- [ ] **Step 4: Implement `src/tools/registry.ts`**

```typescript
import { ToolDefinition } from './types';
import { UserContext } from '../auth/userContext';
import { jiraSearch, jiraSearchTool } from './jira/search';
import { jiraGetIssue, jiraGetIssueTool } from './jira/getIssue';
import { confluenceSearch, confluenceSearchTool } from './confluence/search';
import { confluenceGetPage, confluenceGetPageTool } from './confluence/getPage';

export const BUILT_IN_TOOLS: ToolDefinition[] = [
  jiraSearchTool,
  jiraGetIssueTool,
  confluenceSearchTool,
  confluenceGetPageTool
];

const PLAN_ORDER = ['free', 'standard', 'pro', 'enterprise'];

function planAllows(userPlan: string, requiredPlan: string): boolean {
  return PLAN_ORDER.indexOf(userPlan) >= PLAN_ORDER.indexOf(requiredPlan);
}

export async function getToolsForUser(user: UserContext): Promise<ToolDefinition[]> {
  return BUILT_IN_TOOLS.filter(t => planAllows(user.plan, t.requiredPlan));
}

export function findTool(name: string): ToolDefinition | undefined {
  return BUILT_IN_TOOLS.find(t => t.name === name);
}
```

(Implementation depends on Tasks 9–12 for the tool handlers. **Don't run the test yet.** Proceed to Task 9; the registry test will pass at the end of Task 12.)

- [ ] **Step 5: Commit**

```bash
git add src/tools/types.ts src/tools/registry.ts tests/tools/registry.test.ts
git commit -m "feat(tools): registry shell + ToolDefinition types"
```

---

## Task 9: `jira_search` tool — TDD

**Files:**
- Test: `tests/tools/jira/search.test.ts`
- Create: `src/tools/jira/search.ts`

- [ ] **Step 1: Write failing test**

```typescript
import api from '@forge/api';
import { jiraSearch, jiraSearchTool } from '../../../src/tools/jira/search';

describe('jira_search', () => {
  const user = { id: 'u', installationId: 'i', plan: 'free' as const };

  beforeEach(() => jest.clearAllMocks());

  test('tool descriptor has expected shape', () => {
    expect(jiraSearchTool.name).toBe('jira_search');
    expect(jiraSearchTool.requiredPlan).toBe('free');
    expect(jiraSearchTool.inputSchema.required).toEqual(['query']);
  });

  test('treats input as JQL when it contains "="', async () => {
    const mockRequest = jest.fn().mockResolvedValue({
      json: () => Promise.resolve({ issues: [
        { key: 'AUTH-1', fields: { summary: 'Login bug', status: { name: 'Open' }, assignee: null, priority: { name: 'High' } } }
      ]})
    });
    (api.asApp as jest.Mock).mockReturnValue({ requestJira: mockRequest });

    const result = await jiraSearch({ query: 'project = AUTH AND status = Open' }, user);

    const calledUrl = mockRequest.mock.calls[0][0];
    expect(calledUrl).toContain('jql=project%20%3D%20AUTH%20AND%20status%20%3D%20Open');
    expect(result.content[0].text).toContain('AUTH-1');
    expect(result.content[0].text).toContain('Login bug');
  });

  test('wraps natural-language query in text search JQL', async () => {
    const mockRequest = jest.fn().mockResolvedValue({
      json: () => Promise.resolve({ issues: [] })
    });
    (api.asApp as jest.Mock).mockReturnValue({ requestJira: mockRequest });

    await jiraSearch({ query: 'login timeout' }, user);

    const calledUrl = mockRequest.mock.calls[0][0];
    expect(decodeURIComponent(calledUrl)).toContain('text ~ "login timeout" ORDER BY updated DESC');
  });

  test('caps maxResults at 20', async () => {
    const mockRequest = jest.fn().mockResolvedValue({
      json: () => Promise.resolve({ issues: [] })
    });
    (api.asApp as jest.Mock).mockReturnValue({ requestJira: mockRequest });

    await jiraSearch({ query: 'x', maxResults: 500 }, user);
    expect(mockRequest.mock.calls[0][0]).toContain('maxResults=20');
  });

  test('returns isError when Jira returns no issues array', async () => {
    const mockRequest = jest.fn().mockResolvedValue({
      json: () => Promise.resolve({ errorMessages: ['bad jql'] })
    });
    (api.asApp as jest.Mock).mockReturnValue({ requestJira: mockRequest });

    const result = await jiraSearch({ query: 'project = NOPE' }, user);
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('bad jql');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest tests/tools/jira/search.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `src/tools/jira/search.ts`**

```typescript
import api, { route } from '@forge/api';
import { ToolDefinition, ToolResult } from '../types';
import { UserContext } from '../../auth/userContext';

function looksLikeJql(q: string): boolean {
  return /=|ORDER BY/i.test(q);
}

export async function jiraSearch(
  input: { query: string; projectKey?: string; maxResults?: number },
  _user: UserContext
): Promise<ToolResult> {
  const max = Math.min(input.maxResults ?? 10, 20);
  let jql = looksLikeJql(input.query)
    ? input.query
    : `text ~ "${input.query.replace(/"/g, '\\"')}" ORDER BY updated DESC`;
  if (input.projectKey && !looksLikeJql(input.query)) {
    jql = `project = ${input.projectKey} AND ${jql}`;
  }

  const url = `/rest/api/3/search?jql=${encodeURIComponent(jql)}&maxResults=${max}&fields=summary,status,assignee,priority`;
  const res = await api.asApp().requestJira(route`${url}` as any);
  const data: any = await res.json();

  if (!Array.isArray(data.issues)) {
    return {
      isError: true,
      content: [{ type: 'text', text: `Jira error: ${JSON.stringify(data.errorMessages ?? data)}` }]
    };
  }

  const lines = data.issues.map((i: any) => {
    const assignee = i.fields.assignee?.displayName ?? 'Unassigned';
    const priority = i.fields.priority?.name ?? '—';
    return `${i.key}  [${i.fields.status.name}]  ${i.fields.summary}  (assignee: ${assignee}, priority: ${priority})`;
  });
  const text = lines.length === 0 ? 'No issues found.' : lines.join('\n');

  return { content: [{ type: 'text', text }] };
}

export const jiraSearchTool: ToolDefinition = {
  name: 'jira_search',
  description: 'Search Jira issues using natural language or JQL. Use when the user asks about tasks, bugs, stories, epics, or any Jira work items. Returns a list with issue key, status, summary, assignee, and priority.',
  inputSchema: {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'Natural language query or raw JQL' },
      projectKey: { type: 'string', description: 'Optional: limit to a project key like AUTH' },
      maxResults: { type: 'number', description: 'Max issues to return (default 10, hard cap 20)' }
    },
    required: ['query']
  },
  handler: jiraSearch,
  requiredPlan: 'free'
};
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx jest tests/tools/jira/search.test.ts`
Expected: all 5 tests pass.

- [ ] **Step 5: Commit**

```bash
git add src/tools/jira/search.ts tests/tools/jira/search.test.ts
git commit -m "feat(tools): jira_search with jql detection and 20-result cap"
```

---

## Task 10: `jira_get_issue` tool — TDD

**Files:**
- Test: `tests/tools/jira/getIssue.test.ts`
- Create: `src/tools/jira/getIssue.ts`

- [ ] **Step 1: Write failing test**

```typescript
import api from '@forge/api';
import { jiraGetIssue, jiraGetIssueTool } from '../../../src/tools/jira/getIssue';

describe('jira_get_issue', () => {
  const user = { id: 'u', installationId: 'i', plan: 'free' as const };
  beforeEach(() => jest.clearAllMocks());

  test('tool descriptor', () => {
    expect(jiraGetIssueTool.name).toBe('jira_get_issue');
    expect(jiraGetIssueTool.inputSchema.required).toEqual(['issueKey']);
  });

  test('calls correct endpoint with expand=renderedFields,changelog', async () => {
    const mockRequest = jest.fn().mockResolvedValue({
      json: () => Promise.resolve({
        key: 'AUTH-1',
        fields: {
          summary: 'Login bug',
          description: 'desc text',
          status: { name: 'Open' },
          assignee: { displayName: 'Jane' },
          reporter: { displayName: 'John' },
          priority: { name: 'High' },
          comment: { comments: [] }
        }
      })
    });
    (api.asApp as jest.Mock).mockReturnValue({ requestJira: mockRequest });

    const result = await jiraGetIssue({ issueKey: 'AUTH-1' }, user);

    expect(mockRequest.mock.calls[0][0]).toContain('/rest/api/3/issue/AUTH-1');
    expect(mockRequest.mock.calls[0][0]).toContain('expand=renderedFields%2Cchangelog');
    expect(result.content[0].text).toContain('AUTH-1');
    expect(result.content[0].text).toContain('Jane');
  });

  test('includes last 10 comments', async () => {
    const comments = Array.from({ length: 15 }, (_, i) => ({
      author: { displayName: `u${i}` },
      body: `comment ${i}`,
      created: '2026-05-17T00:00:00Z'
    }));
    const mockRequest = jest.fn().mockResolvedValue({
      json: () => Promise.resolve({
        key: 'AUTH-1',
        fields: {
          summary: 's', description: '', status: { name: 'Open' },
          assignee: null, reporter: { displayName: 'r' }, priority: null,
          comment: { comments }
        }
      })
    });
    (api.asApp as jest.Mock).mockReturnValue({ requestJira: mockRequest });

    const result = await jiraGetIssue({ issueKey: 'AUTH-1' }, user);
    expect(result.content[0].text).toContain('comment 14');
    expect(result.content[0].text).toContain('comment 5');
    expect(result.content[0].text).not.toContain('comment 4');
  });

  test('returns isError on 404', async () => {
    const mockRequest = jest.fn().mockResolvedValue({
      json: () => Promise.resolve({ errorMessages: ['Issue does not exist'] })
    });
    (api.asApp as jest.Mock).mockReturnValue({ requestJira: mockRequest });

    const result = await jiraGetIssue({ issueKey: 'NOPE-1' }, user);
    expect(result.isError).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest tests/tools/jira/getIssue.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `src/tools/jira/getIssue.ts`**

```typescript
import api, { route } from '@forge/api';
import { ToolDefinition, ToolResult } from '../types';
import { UserContext } from '../../auth/userContext';

export async function jiraGetIssue(
  input: { issueKey: string },
  _user: UserContext
): Promise<ToolResult> {
  const url = `/rest/api/3/issue/${encodeURIComponent(input.issueKey)}?expand=${encodeURIComponent('renderedFields,changelog')}`;
  const res = await api.asApp().requestJira(route`${url}` as any);
  const data: any = await res.json();

  if (!data.key) {
    return {
      isError: true,
      content: [{ type: 'text', text: `Jira error: ${JSON.stringify(data.errorMessages ?? data)}` }]
    };
  }

  const f = data.fields;
  const comments = (f.comment?.comments ?? []).slice(-10).map((c: any) =>
    `  - [${c.created}] ${c.author?.displayName ?? '?'}: ${typeof c.body === 'string' ? c.body : JSON.stringify(c.body)}`
  );

  const text = [
    `${data.key}: ${f.summary}`,
    `Status: ${f.status?.name ?? '—'}`,
    `Assignee: ${f.assignee?.displayName ?? 'Unassigned'}`,
    `Reporter: ${f.reporter?.displayName ?? '—'}`,
    `Priority: ${f.priority?.name ?? '—'}`,
    '',
    'Description:',
    typeof f.description === 'string' ? f.description : JSON.stringify(f.description ?? ''),
    '',
    `Comments (last ${comments.length}):`,
    ...comments
  ].join('\n');

  return { content: [{ type: 'text', text }] };
}

export const jiraGetIssueTool: ToolDefinition = {
  name: 'jira_get_issue',
  description: 'Fetch full details for a single Jira issue by its key (e.g. AUTH-123). Returns summary, status, assignee, reporter, priority, description, and the last 10 comments. Use when the user references a specific ticket.',
  inputSchema: {
    type: 'object',
    properties: { issueKey: { type: 'string', description: 'Jira issue key like AUTH-123' } },
    required: ['issueKey']
  },
  handler: jiraGetIssue,
  requiredPlan: 'free'
};
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx jest tests/tools/jira/getIssue.test.ts`
Expected: all 4 tests pass.

- [ ] **Step 5: Commit**

```bash
git add src/tools/jira/getIssue.ts tests/tools/jira/getIssue.test.ts
git commit -m "feat(tools): jira_get_issue with last-10 comments"
```

---

## Task 11: `confluence_search` tool — TDD

**Files:**
- Test: `tests/tools/confluence/search.test.ts`
- Create: `src/tools/confluence/search.ts`

- [ ] **Step 1: Write failing test**

```typescript
import api from '@forge/api';
import { confluenceSearch, confluenceSearchTool } from '../../../src/tools/confluence/search';

describe('confluence_search', () => {
  const user = { id: 'u', installationId: 'i', plan: 'free' as const };
  beforeEach(() => jest.clearAllMocks());

  test('tool descriptor', () => {
    expect(confluenceSearchTool.name).toBe('confluence_search');
    expect(confluenceSearchTool.inputSchema.required).toEqual(['query']);
  });

  test('builds CQL with text and type=page filter', async () => {
    const mockRequest = jest.fn().mockResolvedValue({
      json: () => Promise.resolve({ results: [
        {
          title: 'Onboarding',
          space: { name: 'Engineering' },
          history: { lastUpdated: { when: '2026-05-01T00:00:00Z', by: { displayName: 'Alice' } } },
          excerpt: 'VPN setup instructions...'
        }
      ]})
    });
    (api.asApp as jest.Mock).mockReturnValue({ requestConfluence: mockRequest });

    const result = await confluenceSearch({ query: 'VPN setup' }, user);

    const url = mockRequest.mock.calls[0][0];
    expect(decodeURIComponent(url)).toContain('text~"VPN setup"');
    expect(decodeURIComponent(url)).toContain('AND type=page');
    expect(result.content[0].text).toContain('Onboarding');
    expect(result.content[0].text).toContain('Engineering');
  });

  test('returns "No pages found" on empty results', async () => {
    const mockRequest = jest.fn().mockResolvedValue({
      json: () => Promise.resolve({ results: [] })
    });
    (api.asApp as jest.Mock).mockReturnValue({ requestConfluence: mockRequest });

    const result = await confluenceSearch({ query: 'x' }, user);
    expect(result.content[0].text).toContain('No pages found');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest tests/tools/confluence/search.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `src/tools/confluence/search.ts`**

```typescript
import api, { route } from '@forge/api';
import { ToolDefinition, ToolResult } from '../types';
import { UserContext } from '../../auth/userContext';

export async function confluenceSearch(
  input: { query: string; maxResults?: number },
  _user: UserContext
): Promise<ToolResult> {
  const max = Math.min(input.maxResults ?? 10, 20);
  const escaped = input.query.replace(/"/g, '\\"');
  const cql = `text~"${escaped}" AND type=page`;
  const url = `/wiki/rest/api/content/search?cql=${encodeURIComponent(cql)}&limit=${max}&expand=space,history.lastUpdated`;
  const res = await api.asApp().requestConfluence(route`${url}` as any);
  const data: any = await res.json();

  if (!Array.isArray(data.results) || data.results.length === 0) {
    return { content: [{ type: 'text', text: 'No pages found.' }] };
  }

  const lines = data.results.map((r: any) => {
    const space = r.space?.name ?? '—';
    const upd = r.history?.lastUpdated?.when ?? '?';
    const by = r.history?.lastUpdated?.by?.displayName ?? '?';
    const excerpt = (r.excerpt ?? '').slice(0, 200);
    return `[${space}] ${r.title}  (updated ${upd} by ${by})\n  ${excerpt}`;
  });
  return { content: [{ type: 'text', text: lines.join('\n\n') }] };
}

export const confluenceSearchTool: ToolDefinition = {
  name: 'confluence_search',
  description: 'Search Confluence pages by keyword. Returns up to 20 pages with title, space, last-updated info, and a 200-char excerpt. Use when the user asks about documentation, guides, runbooks, or any written content.',
  inputSchema: {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'Keyword or phrase to search for' },
      maxResults: { type: 'number', description: 'Max pages to return (default 10, cap 20)' }
    },
    required: ['query']
  },
  handler: confluenceSearch,
  requiredPlan: 'free'
};
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx jest tests/tools/confluence/search.test.ts`
Expected: all 3 tests pass.

- [ ] **Step 5: Commit**

```bash
git add src/tools/confluence/search.ts tests/tools/confluence/search.test.ts
git commit -m "feat(tools): confluence_search via CQL with excerpts"
```

---

## Task 12: `confluence_get_page` tool — TDD

**Files:**
- Test: `tests/tools/confluence/getPage.test.ts`
- Create: `src/tools/confluence/getPage.ts`

- [ ] **Step 1: Write failing test**

```typescript
import api from '@forge/api';
import { confluenceGetPage, confluenceGetPageTool } from '../../../src/tools/confluence/getPage';

describe('confluence_get_page', () => {
  const user = { id: 'u', installationId: 'i', plan: 'free' as const };
  beforeEach(() => jest.clearAllMocks());

  test('tool descriptor', () => {
    expect(confluenceGetPageTool.name).toBe('confluence_get_page');
    expect(confluenceGetPageTool.inputSchema.required).toEqual(['pageId']);
  });

  test('fetches page with body-format=storage and renders text', async () => {
    const mockRequest = jest.fn().mockResolvedValue({
      json: () => Promise.resolve({
        id: '123',
        title: 'Onboarding',
        spaceId: 'sp1',
        version: { number: 4, authorId: 'alice' },
        body: { storage: { value: '<p>Hello <b>world</b></p>' } }
      })
    });
    (api.asApp as jest.Mock).mockReturnValue({ requestConfluence: mockRequest });

    const result = await confluenceGetPage({ pageId: '123' }, user);

    expect(mockRequest.mock.calls[0][0]).toContain('/wiki/api/v2/pages/123');
    expect(mockRequest.mock.calls[0][0]).toContain('body-format=storage');
    expect(result.content[0].text).toContain('Onboarding');
    expect(result.content[0].text).toContain('Hello world');
    expect(result.content[0].text).not.toContain('<b>');
  });

  test('returns isError when page not found', async () => {
    const mockRequest = jest.fn().mockResolvedValue({
      json: () => Promise.resolve({ errors: [{ title: 'Not Found' }] })
    });
    (api.asApp as jest.Mock).mockReturnValue({ requestConfluence: mockRequest });

    const result = await confluenceGetPage({ pageId: 'nope' }, user);
    expect(result.isError).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest tests/tools/confluence/getPage.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `src/tools/confluence/getPage.ts`**

```typescript
import api, { route } from '@forge/api';
import { ToolDefinition, ToolResult } from '../types';
import { UserContext } from '../../auth/userContext';

function stripHtml(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function confluenceGetPage(
  input: { pageId: string },
  _user: UserContext
): Promise<ToolResult> {
  const url = `/wiki/api/v2/pages/${encodeURIComponent(input.pageId)}?body-format=storage`;
  const res = await api.asApp().requestConfluence(route`${url}` as any);
  const data: any = await res.json();

  if (!data.id) {
    return {
      isError: true,
      content: [{ type: 'text', text: `Confluence error: ${JSON.stringify(data.errors ?? data)}` }]
    };
  }

  const body = stripHtml(data.body?.storage?.value ?? '');
  const text = [
    `${data.title}`,
    `Page ID: ${data.id}   Version: ${data.version?.number ?? '?'}`,
    '',
    body
  ].join('\n');

  return { content: [{ type: 'text', text }] };
}

export const confluenceGetPageTool: ToolDefinition = {
  name: 'confluence_get_page',
  description: 'Fetch a single Confluence page by its ID. Returns title, version, and the page body as readable text. Use when the user references a specific page or follow-up after confluence_search.',
  inputSchema: {
    type: 'object',
    properties: { pageId: { type: 'string', description: 'Confluence page ID (numeric string)' } },
    required: ['pageId']
  },
  handler: confluenceGetPage,
  requiredPlan: 'free'
};
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx jest tests/tools/confluence/getPage.test.ts`
Expected: all 3 tests pass.

- [ ] **Step 5: Run the registry test from Task 8 — should now pass**

Run: `npx jest tests/tools/registry.test.ts`
Expected: all 4 tests pass.

- [ ] **Step 6: Commit**

```bash
git add src/tools/confluence/getPage.ts tests/tools/confluence/getPage.test.ts
git commit -m "feat(tools): confluence_get_page with html→text stripping"
```

---

## Task 13: MCP endpoint handler — TDD

**Files:**
- Test: `tests/webtrigger/mcpEndpoint.test.ts`
- Create: `src/webtrigger/mcpEndpoint.ts`

- [ ] **Step 1: Write failing test**

```typescript
import { handler } from '../../src/webtrigger/mcpEndpoint';
import { kvs } from '@forge/kvs';
import { signToken } from '../../src/auth/tokenManager';

const SECRET = 'test-secret';
process.env.MCP_TOKEN_SECRET = SECRET;

function makeEvent(body: any, token?: string, queryToken?: string) {
  return {
    headers: token ? { authorization: `Bearer ${token}` } : {},
    queryParameters: queryToken ? { token: [queryToken] } : {},
    body: typeof body === 'string' ? body : JSON.stringify(body)
  };
}

describe('mcpEndpoint.handler', () => {
  beforeEach(() => jest.clearAllMocks());

  test('returns 401 when no token provided', async () => {
    const res = await handler(makeEvent({ jsonrpc: '2.0', id: 1, method: 'tools/list' }));
    expect(res.statusCode).toBe(401);
  });

  test('returns 401 when token invalid', async () => {
    const res = await handler(makeEvent({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, 'bogus'));
    expect(res.statusCode).toBe(401);
  });

  test('accepts token from query parameter as well as bearer', async () => {
    const token = signToken({
      userId: 'u', installationId: 'i', plan: 'free',
      expiry: Date.now() + 60_000
    }, SECRET);
    (kvs.get as jest.Mock)
      .mockResolvedValueOnce({ active: true })   // user_token lookup
      .mockResolvedValueOnce(0);                  // rate_limit lookup

    const res = await handler(makeEvent(
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} },
      undefined, token
    ));
    expect(res.statusCode).toBe(200);
  });

  test('initialize returns serverInfo and protocolVersion', async () => {
    const token = signToken({
      userId: 'u', installationId: 'i', plan: 'free',
      expiry: Date.now() + 60_000
    }, SECRET);
    (kvs.get as jest.Mock)
      .mockResolvedValueOnce({ active: true })
      .mockResolvedValueOnce(0);

    const res = await handler(makeEvent(
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }, token
    ));
    const body = JSON.parse(res.body);
    expect(body.result.protocolVersion).toBe('2024-11-05');
    expect(body.result.serverInfo.name).toBe('atlasai-mcp-bridge');
    expect(body.result.capabilities.tools).toBeDefined();
  });

  test('tools/list returns the 4 MVP tools', async () => {
    const token = signToken({
      userId: 'u', installationId: 'i', plan: 'free',
      expiry: Date.now() + 60_000
    }, SECRET);
    (kvs.get as jest.Mock)
      .mockResolvedValueOnce({ active: true })
      .mockResolvedValueOnce(0);

    const res = await handler(makeEvent(
      { jsonrpc: '2.0', id: 2, method: 'tools/list' }, token
    ));
    const body = JSON.parse(res.body);
    const names = body.result.tools.map((t: any) => t.name);
    expect(names).toEqual(
      expect.arrayContaining(['jira_search', 'jira_get_issue', 'confluence_search', 'confluence_get_page'])
    );
  });

  test('returns 429 when rate-limited', async () => {
    const token = signToken({
      userId: 'u', installationId: 'i', plan: 'free',
      expiry: Date.now() + 60_000
    }, SECRET);
    (kvs.get as jest.Mock)
      .mockResolvedValueOnce({ active: true })
      .mockResolvedValueOnce(100);  // at limit

    const res = await handler(makeEvent(
      { jsonrpc: '2.0', id: 3, method: 'tools/list' }, token
    ));
    expect(res.statusCode).toBe(429);
  });

  test('tools/call routes to registered handler', async () => {
    const token = signToken({
      userId: 'u', installationId: 'i', plan: 'free',
      expiry: Date.now() + 60_000
    }, SECRET);
    (kvs.get as jest.Mock)
      .mockResolvedValueOnce({ active: true })
      .mockResolvedValueOnce(0);

    // Stub the underlying jira API call
    const api = require('@forge/api').default;
    (api.asApp as jest.Mock).mockReturnValue({
      requestJira: jest.fn().mockResolvedValue({
        json: () => Promise.resolve({ issues: [] })
      })
    });

    const res = await handler(makeEvent(
      { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'jira_search', arguments: { query: 'foo' } } },
      token
    ));
    const body = JSON.parse(res.body);
    expect(body.result.content[0].text).toContain('No issues found');
  });

  test('tools/call returns -32601 error for unknown tool', async () => {
    const token = signToken({
      userId: 'u', installationId: 'i', plan: 'free',
      expiry: Date.now() + 60_000
    }, SECRET);
    (kvs.get as jest.Mock)
      .mockResolvedValueOnce({ active: true })
      .mockResolvedValueOnce(0);

    const res = await handler(makeEvent(
      { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'nope', arguments: {} } },
      token
    ));
    const body = JSON.parse(res.body);
    expect(body.error.message).toMatch(/unknown tool/i);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest tests/webtrigger/mcpEndpoint.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `src/webtrigger/mcpEndpoint.ts`**

```typescript
import { resolveUserFromToken } from '../auth/userContext';
import { checkRateLimit } from '../storage/rateLimiter';
import { findTool, getToolsForUser } from '../tools/registry';
import { mcpResult, mcpError, parseRequest, HttpResponse } from './mcpProtocol';

const SECRET = process.env.MCP_TOKEN_SECRET ?? 'unset-secret-fail-closed';

interface WebtriggerEvent {
  headers: Record<string, string | string[] | undefined>;
  queryParameters?: Record<string, string[] | undefined>;
  body: string;
}

function extractToken(event: WebtriggerEvent): string | null {
  const auth = event.headers.authorization ?? event.headers.Authorization;
  const authStr = Array.isArray(auth) ? auth[0] : auth;
  if (authStr && authStr.toLowerCase().startsWith('bearer ')) {
    return authStr.slice(7).trim();
  }
  const q = event.queryParameters?.token?.[0];
  return q ?? null;
}

export async function handler(event: WebtriggerEvent): Promise<HttpResponse> {
  const token = extractToken(event);
  if (!token) return mcpError(401, 'Missing token');

  const user = await resolveUserFromToken(token, SECRET);
  if (!user) return mcpError(401, 'Invalid or expired token');

  const allowed = await checkRateLimit(user.id, user.plan);
  if (!allowed) return mcpError(429, 'Rate limit exceeded');

  const req = parseRequest(event.body);
  if (!req) return mcpError(400, 'Malformed JSON-RPC request');

  switch (req.method) {
    case 'initialize':
      return mcpResult(req.id, {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'atlasai-mcp-bridge', version: '0.1.0' }
      });

    case 'tools/list': {
      const tools = await getToolsForUser(user);
      return mcpResult(req.id, {
        tools: tools.map(t => ({
          name: t.name,
          description: t.description,
          inputSchema: t.inputSchema
        }))
      });
    }

    case 'tools/call': {
      const name = req.params?.name;
      const args = req.params?.arguments ?? {};
      const tool = findTool(name);
      if (!tool) return mcpError(404, `Unknown tool: ${name}`, req.id);
      try {
        const result = await tool.handler(args, user);
        return mcpResult(req.id, result);
      } catch (err: any) {
        return mcpError(500, `Tool execution error: ${err.message}`, req.id);
      }
    }

    default:
      return mcpError(404, `Unknown method: ${req.method}`, req.id);
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx jest tests/webtrigger/mcpEndpoint.test.ts`
Expected: all 8 tests pass.

- [ ] **Step 5: Run the full test suite**

Run: `npx jest`
Expected: all tests across all files pass. Run `npx tsc --noEmit` and confirm no type errors.

- [ ] **Step 6: Commit**

```bash
git add src/webtrigger/mcpEndpoint.ts tests/webtrigger/mcpEndpoint.test.ts
git commit -m "feat(mcp): web trigger handler — initialize/tools/list/tools/call routing"
```

---

## Task 14: User connections storage (Forge SQL)

**Files:**
- Create: `src/storage/userConnections.ts`
- Create: `src/storage/schema.ts`

This module talks to Forge SQL. We don't unit-test it with mocks (would be tautological per CLAUDE.md). It gets exercised end-to-end in Task 16's smoke test.

- [ ] **Step 1: Create `src/storage/schema.ts`**

```typescript
export interface UserConnectionRow {
  id: string;
  atlassian_id: string;
  display_name: string | null;
  email: string | null;
  token_hash: string;
  token_expiry: number;
  plan_tier: 'free' | 'standard' | 'pro' | 'enterprise';
  team_id: string | null;
  is_active: boolean;
  created_at: number;
  last_active: number | null;
}
```

- [ ] **Step 2: Create `src/storage/userConnections.ts`**

```typescript
import sql from '@forge/sql';
import { randomUUID } from 'crypto';
import { UserConnectionRow } from './schema';

export async function createUserConnection(args: {
  atlassianId: string;
  displayName: string;
  email: string;
  tokenHash: string;
  tokenExpiry: number;
  planTier?: 'free' | 'standard' | 'pro' | 'enterprise';
}): Promise<UserConnectionRow> {
  const row: UserConnectionRow = {
    id: randomUUID(),
    atlassian_id: args.atlassianId,
    display_name: args.displayName,
    email: args.email,
    token_hash: args.tokenHash,
    token_expiry: args.tokenExpiry,
    plan_tier: args.planTier ?? 'free',
    team_id: null,
    is_active: true,
    created_at: Date.now(),
    last_active: null
  };

  await sql`
    INSERT INTO user_connections
      (id, atlassian_id, display_name, email, token_hash, token_expiry, plan_tier, is_active, created_at)
    VALUES
      (${row.id}, ${row.atlassian_id}, ${row.display_name}, ${row.email},
       ${row.token_hash}, ${row.token_expiry}, ${row.plan_tier}, ${row.is_active}, ${row.created_at})
    ON DUPLICATE KEY UPDATE
      token_hash = VALUES(token_hash),
      token_expiry = VALUES(token_expiry),
      is_active = TRUE
  `.execute();

  return row;
}

export async function listUserConnections(): Promise<UserConnectionRow[]> {
  const { rows } = await sql`
    SELECT id, atlassian_id, display_name, email, token_hash, token_expiry,
           plan_tier, team_id, is_active, created_at, last_active
    FROM user_connections
    WHERE is_active = TRUE
    ORDER BY created_at DESC
  `.execute<UserConnectionRow>();
  return rows;
}

export async function deactivateUserConnection(atlassianId: string): Promise<void> {
  await sql`
    UPDATE user_connections SET is_active = FALSE
    WHERE atlassian_id = ${atlassianId}
  `.execute();
}
```

- [ ] **Step 3: Type-check**

Run: `npx tsc --noEmit`
Expected: clean.

- [ ] **Step 4: Commit**

```bash
git add src/storage/userConnections.ts src/storage/schema.ts
git commit -m "feat(storage): user_connections crud via forge sql"
```

---

## Task 15: Admin UI resolver + React panel

**Files:**
- Create: `src/resolvers/index.ts`
- Create: `static/admin-ui/package.json`
- Create: `static/admin-ui/vite.config.ts`
- Create: `static/admin-ui/index.html`
- Create: `static/admin-ui/src/main.tsx`
- Create: `static/admin-ui/src/App.tsx`
- Create: `static/admin-ui/src/api.ts`
- Create: `static/admin-ui/src/pages/Dashboard.tsx`
- Create: `static/admin-ui/src/pages/ConnectUser.tsx`

- [ ] **Step 1: Create `src/resolvers/index.ts`**

```typescript
import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';
import { signToken, hashToken } from '../auth/tokenManager';
import {
  createUserConnection,
  listUserConnections
} from '../storage/userConnections';

const resolver = new Resolver();
const SECRET = process.env.MCP_TOKEN_SECRET ?? 'unset-secret-fail-closed';
const TOKEN_TTL_MS = 30 * 24 * 3_600_000;

resolver.define('listConnections', async () => {
  return await listUserConnections();
});

resolver.define('searchJiraUsers', async ({ payload }) => {
  const q = (payload as any).query ?? '';
  const res = await api.asApp().requestJira(
    route`/rest/api/3/user/search?query=${encodeURIComponent(q)}&maxResults=10` as any
  );
  return await res.json();
});

resolver.define('connectUser', async ({ payload, context }) => {
  const { atlassianId, displayName, email } = payload as any;
  const installationId = context.installContext?.replace('ari:cloud:jira::site/', '') ?? 'unknown';

  const expiry = Date.now() + TOKEN_TTL_MS;
  const token = signToken({ userId: atlassianId, installationId, plan: 'free', expiry }, SECRET);
  const tokenHash = hashToken(token);

  await createUserConnection({ atlassianId, displayName, email, tokenHash, tokenExpiry: expiry });
  await kvs.set(`user_token:${tokenHash}`, { active: true }, { ttl: { value: 30, unit: 'DAYS' } });

  // Build the MCP URL — Forge prints the trigger URL after deploy; the admin UI displays it
  const triggerUrl = await api.asApp().getWebTriggerUrl?.('mcp-endpoint') ?? '<run `forge webtrigger` to retrieve>';
  const mcpUrl = `${triggerUrl}?token=${encodeURIComponent(token)}`;

  return { mcpUrl, expiry };
});

export const handler = resolver.getDefinitions();
```

> **Note:** `getWebTriggerUrl` is the documented Forge API on recent versions; if your installed `@forge/api` predates it, swap to reading the URL via `forge webtrigger -f mcpEndpoint` once and storing in app properties. The resolver above degrades gracefully.

- [ ] **Step 2: Create `static/admin-ui/package.json`**

```json
{
  "name": "atlasai-admin-ui",
  "version": "0.1.0",
  "private": true,
  "scripts": {
    "build": "vite build",
    "dev": "vite"
  },
  "dependencies": {
    "@atlaskit/button": "^20.0.0",
    "@atlaskit/textfield": "^6.0.0",
    "@atlaskit/spinner": "^16.0.0",
    "@forge/bridge": "^4.0.0",
    "react": "^18.3.0",
    "react-dom": "^18.3.0"
  },
  "devDependencies": {
    "@types/react": "^18.3.0",
    "@types/react-dom": "^18.3.0",
    "@vitejs/plugin-react": "^4.3.0",
    "typescript": "^5.4.0",
    "vite": "^5.4.0"
  }
}
```

- [ ] **Step 3: Create `static/admin-ui/vite.config.ts`**

```typescript
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: { outDir: 'dist', emptyOutDir: true }
});
```

- [ ] **Step 4: Create `static/admin-ui/index.html`**

```html
<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>AtlasAI</title></head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

- [ ] **Step 5: Create `static/admin-ui/src/main.tsx`**

```tsx
import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';

createRoot(document.getElementById('root')!).render(<App />);
```

- [ ] **Step 6: Create `static/admin-ui/src/api.ts`**

```typescript
import { invoke } from '@forge/bridge';

export const api = {
  listConnections: () => invoke<any[]>('listConnections'),
  searchJiraUsers: (query: string) => invoke<any>('searchJiraUsers', { query }),
  connectUser: (atlassianId: string, displayName: string, email: string) =>
    invoke<{ mcpUrl: string; expiry: number }>('connectUser', { atlassianId, displayName, email })
};
```

- [ ] **Step 7: Create `static/admin-ui/src/App.tsx`**

```tsx
import React, { useState } from 'react';
import Dashboard from './pages/Dashboard';
import ConnectUser from './pages/ConnectUser';

export default function App() {
  const [tab, setTab] = useState<'dashboard' | 'connect'>('dashboard');
  return (
    <div style={{ padding: 24, fontFamily: 'sans-serif' }}>
      <h1>AtlasAI — MCP Bridge</h1>
      <nav style={{ marginBottom: 24 }}>
        <button onClick={() => setTab('dashboard')} disabled={tab === 'dashboard'}>Dashboard</button>{' '}
        <button onClick={() => setTab('connect')} disabled={tab === 'connect'}>Connect User</button>
      </nav>
      {tab === 'dashboard' ? <Dashboard /> : <ConnectUser />}
    </div>
  );
}
```

- [ ] **Step 8: Create `static/admin-ui/src/pages/Dashboard.tsx`**

```tsx
import React, { useEffect, useState } from 'react';
import { api } from '../api';

export default function Dashboard() {
  const [conns, setConns] = useState<any[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    api.listConnections().then(setConns).catch(e => setErr(String(e)));
  }, []);

  if (err) return <p style={{ color: 'crimson' }}>Failed to load: {err}</p>;
  if (!conns) return <p>Loading…</p>;
  if (conns.length === 0) return <p>No users connected yet. Go to “Connect User” to add one.</p>;

  return (
    <div>
      <h2>Connected Users ({conns.length})</h2>
      <table border={1} cellPadding={6} style={{ borderCollapse: 'collapse' }}>
        <thead><tr><th>User</th><th>Email</th><th>Plan</th><th>Connected</th></tr></thead>
        <tbody>
          {conns.map(c => (
            <tr key={c.id}>
              <td>{c.display_name ?? c.atlassian_id}</td>
              <td>{c.email ?? '—'}</td>
              <td>{c.plan_tier}</td>
              <td>{new Date(c.created_at).toLocaleString()}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
```

- [ ] **Step 9: Create `static/admin-ui/src/pages/ConnectUser.tsx`**

```tsx
import React, { useState } from 'react';
import { api } from '../api';

export default function ConnectUser() {
  const [query, setQuery] = useState('');
  const [users, setUsers] = useState<any[]>([]);
  const [searching, setSearching] = useState(false);
  const [mcpUrl, setMcpUrl] = useState<string | null>(null);

  async function search() {
    setSearching(true);
    try {
      const res = await api.searchJiraUsers(query);
      setUsers(Array.isArray(res) ? res : []);
    } finally {
      setSearching(false);
    }
  }

  async function connect(u: any) {
    const { mcpUrl } = await api.connectUser(u.accountId, u.displayName, u.emailAddress ?? '');
    setMcpUrl(mcpUrl);
  }

  return (
    <div>
      <h2>Connect a user</h2>
      <input
        value={query}
        onChange={e => setQuery(e.target.value)}
        placeholder="Search Jira users by name"
        style={{ width: 320 }}
      />{' '}
      <button onClick={search} disabled={searching || !query}>Search</button>

      <ul>
        {users.map(u => (
          <li key={u.accountId}>
            {u.displayName} ({u.emailAddress ?? 'no email'}){' '}
            <button onClick={() => connect(u)}>Generate MCP URL</button>
          </li>
        ))}
      </ul>

      {mcpUrl && (
        <div style={{ marginTop: 24, padding: 16, background: '#f4f5f7' }}>
          <h3>Personal MCP URL</h3>
          <code style={{ wordBreak: 'break-all', display: 'block', padding: 8, background: 'white' }}>
            {mcpUrl}
          </code>
          <p>Paste this into your Claude Desktop config under <code>mcpServers</code>:</p>
          <pre style={{ background: 'white', padding: 8 }}>{`{
  "mcpServers": {
    "atlasai": { "url": "${mcpUrl}" }
  }
}`}</pre>
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 10: Build the admin UI bundle**

Run:
```bash
cd static/admin-ui && npm install && npm run build && cd ../..
ls static/admin-ui/dist/index.html
```
Expected: `static/admin-ui/dist/index.html` exists.

- [ ] **Step 11: Type-check backend**

Run: `npx tsc --noEmit`
Expected: clean.

- [ ] **Step 12: Commit**

```bash
git add src/resolvers/index.ts static/admin-ui/
git commit -m "feat(ui): admin panel with connect-user flow and dashboard"
```

---

## Task 16: End-to-end smoke test on staging

This task is **manual**. Don't run it under subagent autonomy — it requires a human to paste the URL into Claude Desktop and visually confirm. Run before declaring the plan done.

- [ ] **Step 1: Set the MCP token secret**

Run:
```bash
openssl rand -hex 32 | xargs forge variables set --encrypt MCP_TOKEN_SECRET
```

- [ ] **Step 2: Deploy and install on a staging Atlassian site**

Run:
```bash
forge deploy --environment development
forge install --environment development --site <your-staging-site>.atlassian.net --product jira
```

When prompted, confirm scopes. Note the install completes with no errors.

- [ ] **Step 3: Run the Forge SQL migrations**

Run:
```bash
forge sql migrate --environment development
```
Expected: both migrations apply. Confirm with `forge sql query --environment development "SHOW TABLES"` — `user_connections` and `audit_log` both listed.

- [ ] **Step 4: Retrieve the MCP web trigger URL**

Run:
```bash
forge webtrigger --environment development -f mcpEndpoint
```
Expected: prints `https://<region>.atlassian.com/forge/webtrigger/<install>/<trigger>`. Copy it.

- [ ] **Step 5: Open the admin UI in Jira and connect yourself**

Open `https://<your-staging-site>.atlassian.net/jira/apps/atlasai-mcp-bridge`. Click "Connect User," search for your own user, click "Generate MCP URL." Copy the displayed URL.

- [ ] **Step 6: Paste into Claude Desktop and verify**

Edit `~/Library/Application Support/Claude/claude_desktop_config.json`:
```json
{
  "mcpServers": {
    "atlasai": { "url": "<paste the personal MCP URL here>" }
  }
}
```
Restart Claude Desktop. In a new chat, ask: "What Jira tools do you have available?"

Expected: Claude lists `jira_search`, `jira_get_issue`, `confluence_search`, `confluence_get_page`.

Then ask: "Search Jira for issues containing 'test'."

Expected: Claude calls `jira_search`, the endpoint hits real Jira, and Claude reports issue keys + summaries from the staging site.

- [ ] **Step 7: Tail Forge logs while testing**

In a second terminal:
```bash
forge logs --environment development --follow
```
Confirm no errors. Confirm one log line per Claude tool call.

- [ ] **Step 8: Commit deployment metadata and tag**

```bash
git add -A
git commit -m "chore: week 1-2 mvp deployed to staging" --allow-empty
git tag v0.1.0-mvp
```

---

## Done definition

Week 1–2 MVP ships when:
1. `npx jest` is green (all unit tests pass).
2. `npx tsc --noEmit` is clean.
3. The Forge app is installed on a staging site.
4. Claude Desktop, via a single pasted URL, can list the 4 MVP tools and execute `jira_search` returning real data.
5. The admin UI lists at least one connected user.
6. No errors in `forge logs` during 10 minutes of demo use.

Next plans (separate documents):
- **Week 3 — Writes & billing:** `jira_create_issue` (with custom-field validation), `jira_update_issue`, `jira_transition_issue`, `confluence_create_page`, plan-tier enforcement, Marketplace submission.
- **Week 4 — JSM & custom tools:** JSM tools, custom tool engine + admin UI, team profiles.
- **Week 5 — Audit log, Bitbucket, scheduled triggers.**
- **Week 6 — Hardening, load test, launch.**
