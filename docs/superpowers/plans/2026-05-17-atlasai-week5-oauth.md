# Week 5 — OAuth 2.1 + PKCE + DCR Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add OAuth 2.1 authorization-server endpoints (with PKCE and Dynamic Client Registration) to JiraLink AI MCP Bridge so it qualifies for listing as a Claude.ai Connector and a ChatGPT Connector.

**Architecture:** Forge web triggers host all OAuth endpoints. Atlassian 3LO is the upstream identity provider — `/oauth/authorize` redirects the user to Atlassian's OAuth, then mints our own authorization code. Access and refresh tokens are opaque 32-byte hex strings stored hashed in `@forge/sql`. Authorization codes and PKCE challenges live in `@forge/kvs` with 60-second TTL. The existing personal-token bearer flow keeps working in parallel.

**Tech Stack:** Forge web triggers (Node 22), `@forge/sql`, `@forge/kvs`, `@forge/api` for Atlassian outbound calls, Jest + ts-jest for unit tests, `crypto` for PKCE/hashing.

---

## File structure

**New files:**

- `src/oauth/scopes.ts` — scope identifiers + plan-tier compatibility matrix
- `src/oauth/pkce.ts` — S256 PKCE challenge verifier
- `src/oauth/authCodes.ts` — short-lived authorization-code store (KVS)
- `src/storage/oauthClients.ts` — SQL CRUD for registered clients
- `src/storage/oauthTokens.ts` — SQL CRUD for access + refresh tokens
- `src/oauth/atlassian3lo.ts` — upstream Atlassian OAuth helper
- `src/webtrigger/oauth/discovery.ts` — `/.well-known/oauth-authorization-server`
- `src/webtrigger/oauth/register.ts` — RFC 7591 client registration
- `src/webtrigger/oauth/authorize.ts` — `/oauth/authorize` entry point (redirects to Atlassian)
- `src/webtrigger/oauth/callback.ts` — Atlassian callback receiver + consent + code mint
- `src/webtrigger/oauth/token.ts` — `/oauth/token` (code + refresh grants)
- `src/webtrigger/oauth/revoke.ts` — `/oauth/revoke`
- `tests/oauth/scopes.test.ts`
- `tests/oauth/pkce.test.ts`
- `tests/oauth/authCodes.test.ts`
- `tests/storage/oauthTokens.test.ts`
- `tests/oauth/atlassian3lo.test.ts`
- `tests/webtrigger/oauth/token.test.ts`
- `docs/oauth-smoke-test.md` — curl walkthrough

**Modified files:**

- `manifest.yml` — 6 new web triggers, `external.fetch.backend` allowlist for `auth.atlassian.com` + `api.atlassian.com`, environment variable for `OAUTH_BASE_URL`
- `src/storage/userConnections.ts` — append v009 (`oauth_clients`) and v010 (`oauth_tokens`) migrations to `ensureTables()`
- `src/auth/userContext.ts` — add `scopes: string[]` to `UserContext`; add `resolveUserFromOAuth(token)`
- `src/webtrigger/mcpEndpoint.ts` — try OAuth resolver first, fall back to personal-token resolver; pass `user.scopes` into tool filtering
- `src/tools/types.ts` — add `requiredScopes: string[]` to `ToolDefinition`
- `src/tools/registry.ts` — `getToolsForUser` filters by scope intersection
- `src/tools/{jira,confluence,jsm}/*.ts` — annotate each of 13 built-in tools with `requiredScopes`

---

## Task 1: Scope definitions + plan compatibility matrix

**Files:**
- Create: `src/oauth/scopes.ts`
- Test: `tests/oauth/scopes.test.ts`

- [ ] **Step 1: Write the failing test**

Create `tests/oauth/scopes.test.ts`:

```ts
import {
  ALL_SCOPES,
  isValidScope,
  scopesAllowedForPlan,
  parseScopeString,
  scopeStringFor,
} from '../../src/oauth/scopes';

describe('scopes', () => {
  test('ALL_SCOPES contains the seven MCP scopes', () => {
    expect(ALL_SCOPES.sort()).toEqual([
      'confluence.read', 'confluence.write',
      'custom_tools.use',
      'jira.read', 'jira.write',
      'jsm.read', 'jsm.write',
    ]);
  });

  test('isValidScope rejects unknown scope', () => {
    expect(isValidScope('jira.read')).toBe(true);
    expect(isValidScope('jira.admin')).toBe(false);
  });

  test('free plan only allows read scopes', () => {
    expect(scopesAllowedForPlan('free').sort()).toEqual([
      'confluence.read', 'jira.read', 'jsm.read',
    ]);
  });

  test('standard plan adds write scopes', () => {
    expect(scopesAllowedForPlan('standard')).toContain('jira.write');
    expect(scopesAllowedForPlan('standard')).not.toContain('custom_tools.use');
  });

  test('pro plan adds custom_tools.use', () => {
    expect(scopesAllowedForPlan('pro')).toContain('custom_tools.use');
  });

  test('parseScopeString splits and trims, dropping unknown', () => {
    expect(parseScopeString('jira.read jira.admin  confluence.read')).toEqual([
      'jira.read', 'confluence.read',
    ]);
  });

  test('parseScopeString returns empty array for empty input', () => {
    expect(parseScopeString('')).toEqual([]);
    expect(parseScopeString('   ')).toEqual([]);
  });

  test('scopeStringFor formats array space-separated', () => {
    expect(scopeStringFor(['jira.read', 'confluence.read'])).toBe('jira.read confluence.read');
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx jest tests/oauth/scopes.test.ts`
Expected: `Cannot find module '../../src/oauth/scopes'`

- [ ] **Step 3: Write the implementation**

Create `src/oauth/scopes.ts`:

```ts
import { PlanTier } from '../billing/planCache';

export const ALL_SCOPES = [
  'jira.read', 'jira.write',
  'confluence.read', 'confluence.write',
  'jsm.read', 'jsm.write',
  'custom_tools.use',
] as const;

export type Scope = typeof ALL_SCOPES[number];

const PLAN_SCOPE_ALLOWLIST: Record<PlanTier, Scope[]> = {
  free:       ['jira.read', 'confluence.read', 'jsm.read'],
  standard:   ['jira.read', 'jira.write', 'confluence.read', 'confluence.write', 'jsm.read', 'jsm.write'],
  pro:        [...ALL_SCOPES],
  enterprise: [...ALL_SCOPES],
};

export function isValidScope(s: string): s is Scope {
  return (ALL_SCOPES as readonly string[]).includes(s);
}

export function scopesAllowedForPlan(plan: PlanTier): Scope[] {
  return PLAN_SCOPE_ALLOWLIST[plan] ?? [];
}

export function parseScopeString(raw: string): Scope[] {
  return raw
    .split(/\s+/)
    .map((s) => s.trim())
    .filter(isValidScope);
}

export function scopeStringFor(scopes: readonly string[]): string {
  return scopes.join(' ');
}
```

- [ ] **Step 4: Run tests to verify pass**

Run: `npx jest tests/oauth/scopes.test.ts`
Expected: all 8 tests pass.

- [ ] **Step 5: Commit**

```bash
git add src/oauth/scopes.ts tests/oauth/scopes.test.ts
git commit -m "feat(oauth): MCP scope definitions and plan compatibility"
```

---

## Task 2: PKCE S256 verifier

**Files:**
- Create: `src/oauth/pkce.ts`
- Test: `tests/oauth/pkce.test.ts`

- [ ] **Step 1: Write the failing test**

Create `tests/oauth/pkce.test.ts`:

```ts
import { createHash } from 'crypto';
import { verifyPkceS256 } from '../../src/oauth/pkce';

function challengeFor(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64')
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

describe('verifyPkceS256', () => {
  test('matches a correct verifier', () => {
    const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
    expect(verifyPkceS256(verifier, challengeFor(verifier))).toBe(true);
  });

  test('rejects a wrong verifier', () => {
    const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
    expect(verifyPkceS256('different-verifier-different', challengeFor(verifier))).toBe(false);
  });

  test('rejects empty verifier', () => {
    expect(verifyPkceS256('', 'whatever')).toBe(false);
  });

  test('rejects verifier shorter than 43 chars (RFC 7636)', () => {
    expect(verifyPkceS256('short', 'whatever')).toBe(false);
  });

  test('rejects verifier longer than 128 chars (RFC 7636)', () => {
    expect(verifyPkceS256('x'.repeat(129), 'whatever')).toBe(false);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx jest tests/oauth/pkce.test.ts`
Expected: `Cannot find module '../../src/oauth/pkce'`

- [ ] **Step 3: Write the implementation**

Create `src/oauth/pkce.ts`:

```ts
import { createHash, timingSafeEqual } from 'crypto';

export function verifyPkceS256(verifier: string, challenge: string): boolean {
  if (typeof verifier !== 'string' || typeof challenge !== 'string') return false;
  if (verifier.length < 43 || verifier.length > 128) return false;
  if (challenge.length === 0) return false;

  const computed = createHash('sha256').update(verifier).digest('base64')
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

  const a = Buffer.from(computed);
  const b = Buffer.from(challenge);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
```

- [ ] **Step 4: Run tests to verify pass**

Run: `npx jest tests/oauth/pkce.test.ts`
Expected: all 5 tests pass.

- [ ] **Step 5: Commit**

```bash
git add src/oauth/pkce.ts tests/oauth/pkce.test.ts
git commit -m "feat(oauth): PKCE S256 challenge verifier"
```

---

## Task 3: Authorization code store (KVS-backed)

**Files:**
- Create: `src/oauth/authCodes.ts`
- Test: `tests/oauth/authCodes.test.ts`

- [ ] **Step 1: Write the failing test**

Create `tests/oauth/authCodes.test.ts`:

```ts
import {
  mintAuthCode, consumeAuthCode, AuthCodeRecord,
} from '../../src/oauth/authCodes';

jest.mock('@forge/kvs');

describe('authCodes', () => {
  beforeEach(() => {
    const { kvs } = require('@forge/kvs');
    kvs.__reset?.();
  });

  test('mintAuthCode returns 32-byte hex string', async () => {
    const rec: Omit<AuthCodeRecord, 'createdAt'> = {
      clientId: 'client-1', userId: 'acc-1', installationId: 'inst-1',
      scopes: ['jira.read'], redirectUri: 'https://x/cb',
      pkceChallenge: 'abc', pkceMethod: 'S256',
    };
    const code = await mintAuthCode(rec);
    expect(code).toMatch(/^[a-f0-9]{64}$/);
  });

  test('consumeAuthCode returns record and prevents re-use', async () => {
    const rec: Omit<AuthCodeRecord, 'createdAt'> = {
      clientId: 'client-1', userId: 'acc-1', installationId: 'inst-1',
      scopes: ['jira.read'], redirectUri: 'https://x/cb',
      pkceChallenge: 'abc', pkceMethod: 'S256',
    };
    const code = await mintAuthCode(rec);
    const first = await consumeAuthCode(code);
    expect(first?.userId).toBe('acc-1');
    const second = await consumeAuthCode(code);
    expect(second).toBeNull();
  });

  test('consumeAuthCode returns null for unknown code', async () => {
    expect(await consumeAuthCode('deadbeef')).toBeNull();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx jest tests/oauth/authCodes.test.ts`
Expected: `Cannot find module '../../src/oauth/authCodes'`

- [ ] **Step 3: Write the implementation**

Create `src/oauth/authCodes.ts`:

```ts
import { kvs } from '@forge/kvs';
import { randomBytes } from 'crypto';

export interface AuthCodeRecord {
  clientId: string;
  userId: string;
  installationId: string;
  scopes: string[];
  redirectUri: string;
  pkceChallenge: string;
  pkceMethod: 'S256';
  createdAt: number;
}

const CODE_TTL_SECONDS = 60;

export async function mintAuthCode(
  partial: Omit<AuthCodeRecord, 'createdAt'>,
): Promise<string> {
  const code = randomBytes(32).toString('hex');
  const record: AuthCodeRecord = { ...partial, createdAt: Date.now() };
  await kvs.set(`oauth_code:${code}`, record, {
    ttl: { value: CODE_TTL_SECONDS, unit: 'SECONDS' },
  });
  return code;
}

export async function consumeAuthCode(code: string): Promise<AuthCodeRecord | null> {
  const key = `oauth_code:${code}`;
  const record = await kvs.get<AuthCodeRecord>(key);
  if (!record) return null;
  await kvs.delete(key);
  return record;
}
```

- [ ] **Step 4: Verify the KVS mock supports __reset and basic set/get/delete**

Run: `cat tests/__mocks__/@forge/kvs.ts`

If the mock lacks `set`, `get`, `delete`, or a `__reset` helper, edit it now to be backed by a `Map` with TTL ignored for tests. If it already has them, do nothing.

- [ ] **Step 5: Run tests to verify pass**

Run: `npx jest tests/oauth/authCodes.test.ts`
Expected: 3 tests pass.

- [ ] **Step 6: Commit**

```bash
git add src/oauth/authCodes.ts tests/oauth/authCodes.test.ts tests/__mocks__/@forge/kvs.ts
git commit -m "feat(oauth): short-lived authorization code store"
```

---

## Task 4: OAuth client store (SQL v009 migration + CRUD)

**Files:**
- Create: `src/storage/oauthClients.ts`
- Test: `tests/storage/oauthClients.test.ts`
- Modify: `src/storage/userConnections.ts` — append v009 migration

- [ ] **Step 1: Append v009 migration to userConnections.ts**

In `src/storage/userConnections.ts`, immediately before `.run();` inside `ensureTables`, add:

```ts
    .enqueue('v009_create_oauth_clients', `
      CREATE TABLE IF NOT EXISTS oauth_clients (
        client_id          VARCHAR(64)  PRIMARY KEY,
        client_secret_hash VARCHAR(64),
        client_name        VARCHAR(256) NOT NULL,
        redirect_uris_json TEXT         NOT NULL,
        installation_id    VARCHAR(64)  NOT NULL,
        created_at         BIGINT       NOT NULL,
        INDEX (installation_id)
      )
    `)
```

- [ ] **Step 2: Write the failing test**

Create `tests/storage/oauthClients.test.ts`:

```ts
import {
  registerClient, getClient, OauthClientRow,
} from '../../src/storage/oauthClients';

jest.mock('@forge/sql');

describe('oauthClients', () => {
  beforeEach(() => {
    const sql = require('@forge/sql').default;
    sql.__reset?.();
  });

  test('registerClient stores name + redirect URIs', async () => {
    const { clientId, clientSecret } = await registerClient({
      clientName: 'Claude Connectors',
      redirectUris: ['https://claude.ai/cb', 'https://claude.ai/cb2'],
      installationId: 'inst-1',
    });
    expect(clientId).toMatch(/^[a-f0-9]{32}$/);
    expect(clientSecret).toMatch(/^[a-f0-9]{64}$/);

    const row = await getClient(clientId);
    expect(row?.client_name).toBe('Claude Connectors');
    expect(JSON.parse(row!.redirect_uris_json)).toEqual([
      'https://claude.ai/cb', 'https://claude.ai/cb2',
    ]);
  });

  test('getClient returns null for unknown id', async () => {
    expect(await getClient('nope')).toBeNull();
  });
});
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `npx jest tests/storage/oauthClients.test.ts`
Expected: `Cannot find module '../../src/storage/oauthClients'`

- [ ] **Step 4: Write the implementation**

Create `src/storage/oauthClients.ts`:

```ts
import sql from '@forge/sql';
import { randomBytes, createHash } from 'crypto';

export interface OauthClientRow {
  client_id: string;
  client_secret_hash: string | null;
  client_name: string;
  redirect_uris_json: string;
  installation_id: string;
  created_at: number;
}

export async function registerClient(args: {
  clientName: string;
  redirectUris: string[];
  installationId: string;
}): Promise<{ clientId: string; clientSecret: string }> {
  const clientId = randomBytes(16).toString('hex');
  const clientSecret = randomBytes(32).toString('hex');
  const hash = createHash('sha256').update(clientSecret).digest('hex');

  await sql.prepare(
    `INSERT INTO oauth_clients
       (client_id, client_secret_hash, client_name, redirect_uris_json, installation_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).bindParams(
    clientId, hash, args.clientName,
    JSON.stringify(args.redirectUris), args.installationId, Date.now(),
  ).execute();

  return { clientId, clientSecret };
}

export async function getClient(clientId: string): Promise<OauthClientRow | null> {
  const result = await sql.prepare<OauthClientRow>(
    `SELECT client_id, client_secret_hash, client_name, redirect_uris_json, installation_id, created_at
       FROM oauth_clients WHERE client_id = ?`
  ).bindParams(clientId).execute();
  return result.rows[0] ?? null;
}

export function verifyClientSecret(provided: string, storedHash: string): boolean {
  const computed = createHash('sha256').update(provided).digest('hex');
  return computed === storedHash;
}
```

- [ ] **Step 5: Run tests to verify pass**

Run: `npx jest tests/storage/oauthClients.test.ts`
Expected: 2 tests pass.

- [ ] **Step 6: Commit**

```bash
git add src/storage/oauthClients.ts tests/storage/oauthClients.test.ts src/storage/userConnections.ts
git commit -m "feat(oauth): oauth_clients table + Dynamic Client Registration store"
```

---

## Task 5: OAuth token store (SQL v010 migration + CRUD + refresh rotation)

**Files:**
- Create: `src/storage/oauthTokens.ts`
- Test: `tests/storage/oauthTokens.test.ts`
- Modify: `src/storage/userConnections.ts` — append v010 migration

- [ ] **Step 1: Append v010 migration to userConnections.ts**

In `src/storage/userConnections.ts`, immediately before `.run();` inside `ensureTables`, add:

```ts
    .enqueue('v010_create_oauth_tokens', `
      CREATE TABLE IF NOT EXISTS oauth_tokens (
        id                VARCHAR(36)  PRIMARY KEY,
        access_token_hash VARCHAR(64)  NOT NULL UNIQUE,
        refresh_token_hash VARCHAR(64) UNIQUE,
        client_id         VARCHAR(64)  NOT NULL,
        user_id           VARCHAR(128) NOT NULL,
        installation_id   VARCHAR(64)  NOT NULL,
        scopes_json       TEXT         NOT NULL,
        access_expires_at BIGINT       NOT NULL,
        refresh_expires_at BIGINT,
        revoked           TINYINT(1)   NOT NULL DEFAULT 0,
        created_at        BIGINT       NOT NULL,
        INDEX (access_token_hash),
        INDEX (refresh_token_hash),
        INDEX (user_id)
      )
    `)
```

- [ ] **Step 2: Write the failing test**

Create `tests/storage/oauthTokens.test.ts`:

```ts
import {
  issueTokens, findByAccessToken, findByRefreshToken,
  rotateRefreshToken, revokeByAccessToken, OauthTokenRow,
} from '../../src/storage/oauthTokens';

jest.mock('@forge/sql');

describe('oauthTokens', () => {
  beforeEach(() => {
    const sql = require('@forge/sql').default;
    sql.__reset?.();
  });

  test('issueTokens returns 64-char access + refresh tokens', async () => {
    const r = await issueTokens({
      clientId: 'c-1', userId: 'acc-1', installationId: 'inst-1',
      scopes: ['jira.read'], accessTtlSeconds: 3600, refreshTtlSeconds: 86400 * 30,
    });
    expect(r.accessToken).toMatch(/^[a-f0-9]{64}$/);
    expect(r.refreshToken).toMatch(/^[a-f0-9]{64}$/);
    expect(r.expiresIn).toBe(3600);
  });

  test('findByAccessToken returns row with scopes', async () => {
    const r = await issueTokens({
      clientId: 'c-1', userId: 'acc-1', installationId: 'inst-1',
      scopes: ['jira.read', 'confluence.read'],
      accessTtlSeconds: 3600, refreshTtlSeconds: 86400 * 30,
    });
    const row = await findByAccessToken(r.accessToken);
    expect(row?.user_id).toBe('acc-1');
    expect(JSON.parse(row!.scopes_json)).toEqual(['jira.read', 'confluence.read']);
  });

  test('findByAccessToken returns null when revoked', async () => {
    const r = await issueTokens({
      clientId: 'c-1', userId: 'acc-1', installationId: 'inst-1',
      scopes: ['jira.read'], accessTtlSeconds: 3600, refreshTtlSeconds: 86400 * 30,
    });
    await revokeByAccessToken(r.accessToken);
    expect(await findByAccessToken(r.accessToken)).toBeNull();
  });

  test('findByAccessToken returns null when expired', async () => {
    const r = await issueTokens({
      clientId: 'c-1', userId: 'acc-1', installationId: 'inst-1',
      scopes: ['jira.read'], accessTtlSeconds: -10, refreshTtlSeconds: 86400 * 30,
    });
    expect(await findByAccessToken(r.accessToken)).toBeNull();
  });

  test('rotateRefreshToken issues new pair and invalidates the old refresh', async () => {
    const first = await issueTokens({
      clientId: 'c-1', userId: 'acc-1', installationId: 'inst-1',
      scopes: ['jira.read'], accessTtlSeconds: 3600, refreshTtlSeconds: 86400 * 30,
    });
    const second = await rotateRefreshToken(first.refreshToken);
    expect(second?.accessToken).not.toBe(first.accessToken);
    expect(second?.refreshToken).not.toBe(first.refreshToken);
    expect(await findByRefreshToken(first.refreshToken)).toBeNull();
  });
});
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `npx jest tests/storage/oauthTokens.test.ts`
Expected: `Cannot find module '../../src/storage/oauthTokens'`

- [ ] **Step 4: Write the implementation**

Create `src/storage/oauthTokens.ts`:

```ts
import sql from '@forge/sql';
import { randomBytes, createHash } from 'crypto';
import { randomUUID } from 'crypto';

export interface OauthTokenRow {
  id: string;
  access_token_hash: string;
  refresh_token_hash: string | null;
  client_id: string;
  user_id: string;
  installation_id: string;
  scopes_json: string;
  access_expires_at: number;
  refresh_expires_at: number | null;
  revoked: number;
  created_at: number;
}

function hash(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export async function issueTokens(args: {
  clientId: string;
  userId: string;
  installationId: string;
  scopes: string[];
  accessTtlSeconds: number;
  refreshTtlSeconds: number;
}): Promise<{ accessToken: string; refreshToken: string; expiresIn: number }> {
  const accessToken = randomBytes(32).toString('hex');
  const refreshToken = randomBytes(32).toString('hex');
  const now = Date.now();
  await sql.prepare(
    `INSERT INTO oauth_tokens
       (id, access_token_hash, refresh_token_hash, client_id, user_id, installation_id,
        scopes_json, access_expires_at, refresh_expires_at, revoked, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
  ).bindParams(
    randomUUID(), hash(accessToken), hash(refreshToken),
    args.clientId, args.userId, args.installationId,
    JSON.stringify(args.scopes),
    now + args.accessTtlSeconds * 1000,
    now + args.refreshTtlSeconds * 1000,
    now,
  ).execute();
  return { accessToken, refreshToken, expiresIn: args.accessTtlSeconds };
}

export async function findByAccessToken(token: string): Promise<OauthTokenRow | null> {
  const result = await sql.prepare<OauthTokenRow>(
    `SELECT * FROM oauth_tokens WHERE access_token_hash = ?`
  ).bindParams(hash(token)).execute();
  const row = result.rows[0];
  if (!row) return null;
  if (row.revoked) return null;
  if (row.access_expires_at < Date.now()) return null;
  return row;
}

export async function findByRefreshToken(token: string): Promise<OauthTokenRow | null> {
  const result = await sql.prepare<OauthTokenRow>(
    `SELECT * FROM oauth_tokens WHERE refresh_token_hash = ?`
  ).bindParams(hash(token)).execute();
  const row = result.rows[0];
  if (!row) return null;
  if (row.revoked) return null;
  if (row.refresh_expires_at && row.refresh_expires_at < Date.now()) return null;
  return row;
}

export async function rotateRefreshToken(oldRefresh: string): Promise<
  { accessToken: string; refreshToken: string; expiresIn: number } | null
> {
  const old = await findByRefreshToken(oldRefresh);
  if (!old) return null;
  await sql.prepare(`UPDATE oauth_tokens SET revoked = 1 WHERE id = ?`)
    .bindParams(old.id).execute();
  return await issueTokens({
    clientId: old.client_id,
    userId: old.user_id,
    installationId: old.installation_id,
    scopes: JSON.parse(old.scopes_json),
    accessTtlSeconds: 3600,
    refreshTtlSeconds: 86400 * 30,
  });
}

export async function revokeByAccessToken(token: string): Promise<void> {
  await sql.prepare(`UPDATE oauth_tokens SET revoked = 1 WHERE access_token_hash = ?`)
    .bindParams(hash(token)).execute();
}
```

- [ ] **Step 5: Run tests to verify pass**

Run: `npx jest tests/storage/oauthTokens.test.ts`
Expected: 5 tests pass.

- [ ] **Step 6: Commit**

```bash
git add src/storage/oauthTokens.ts tests/storage/oauthTokens.test.ts src/storage/userConnections.ts
git commit -m "feat(oauth): oauth_tokens table with refresh-rotation support"
```

---

## Task 6: Atlassian 3LO upstream helper

**Files:**
- Create: `src/oauth/atlassian3lo.ts`
- Test: `tests/oauth/atlassian3lo.test.ts`

- [ ] **Step 1: Write the failing test**

Create `tests/oauth/atlassian3lo.test.ts`:

```ts
import { buildAtlassianAuthorizeUrl, parseStateParam } from '../../src/oauth/atlassian3lo';

describe('atlassian3lo', () => {
  test('buildAtlassianAuthorizeUrl includes audience, scopes, state, redirect_uri', () => {
    const url = buildAtlassianAuthorizeUrl({
      clientId: 'atl-client',
      redirectUri: 'https://my-app/callback',
      state: 'state-abc',
    });
    expect(url).toContain('https://auth.atlassian.com/authorize?');
    expect(url).toContain('audience=api.atlassian.com');
    expect(url).toContain('client_id=atl-client');
    expect(url).toContain(encodeURIComponent('https://my-app/callback'));
    expect(url).toContain('scope=read%3Ame');
    expect(url).toContain('state=state-abc');
    expect(url).toContain('response_type=code');
    expect(url).toContain('prompt=consent');
  });

  test('parseStateParam round-trips JSON', () => {
    const state = { sid: 'session-1', requestedScopes: ['jira.read'] };
    const encoded = Buffer.from(JSON.stringify(state)).toString('base64url');
    expect(parseStateParam(encoded)).toEqual(state);
  });

  test('parseStateParam returns null on garbage', () => {
    expect(parseStateParam('not-base64-not-json')).toBeNull();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx jest tests/oauth/atlassian3lo.test.ts`
Expected: `Cannot find module '../../src/oauth/atlassian3lo'`

- [ ] **Step 3: Write the implementation**

Create `src/oauth/atlassian3lo.ts`:

```ts
import { fetch } from '@forge/api';

export interface UpstreamState {
  sid: string;
  requestedScopes: string[];
}

export function buildAtlassianAuthorizeUrl(args: {
  clientId: string;
  redirectUri: string;
  state: string;
}): string {
  const u = new URL('https://auth.atlassian.com/authorize');
  u.searchParams.set('audience', 'api.atlassian.com');
  u.searchParams.set('client_id', args.clientId);
  u.searchParams.set('scope', 'read:me');
  u.searchParams.set('redirect_uri', args.redirectUri);
  u.searchParams.set('state', args.state);
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('prompt', 'consent');
  return u.toString();
}

export function parseStateParam(raw: string): UpstreamState | null {
  try {
    const json = Buffer.from(raw, 'base64url').toString('utf8');
    const parsed = JSON.parse(json);
    if (typeof parsed?.sid !== 'string') return null;
    if (!Array.isArray(parsed?.requestedScopes)) return null;
    return parsed as UpstreamState;
  } catch {
    return null;
  }
}

export async function exchangeCodeForAtlassianAccountId(args: {
  clientId: string;
  clientSecret: string;
  code: string;
  redirectUri: string;
}): Promise<{ accountId: string; displayName: string; email: string | null }> {
  const tokenRes = await fetch('https://auth.atlassian.com/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      grant_type: 'authorization_code',
      client_id: args.clientId,
      client_secret: args.clientSecret,
      code: args.code,
      redirect_uri: args.redirectUri,
    }),
  });
  if (!tokenRes.ok) throw new Error(`Atlassian token exchange failed (HTTP ${tokenRes.status})`);
  const tokenJson: any = await tokenRes.json();
  const access = tokenJson.access_token;
  if (typeof access !== 'string') throw new Error('Atlassian returned no access_token');

  const meRes = await fetch('https://api.atlassian.com/me', {
    headers: { Authorization: `Bearer ${access}` },
  });
  if (!meRes.ok) throw new Error(`Atlassian /me failed (HTTP ${meRes.status})`);
  const me: any = await meRes.json();
  if (typeof me?.account_id !== 'string') throw new Error('Atlassian /me missing account_id');
  return {
    accountId: me.account_id,
    displayName: me.name ?? me.nickname ?? me.account_id,
    email: typeof me.email === 'string' ? me.email : null,
  };
}
```

- [ ] **Step 4: Run tests to verify pass**

Run: `npx jest tests/oauth/atlassian3lo.test.ts`
Expected: 3 tests pass.

- [ ] **Step 5: Commit**

```bash
git add src/oauth/atlassian3lo.ts tests/oauth/atlassian3lo.test.ts
git commit -m "feat(oauth): Atlassian 3LO authorize URL + /me account lookup"
```

---

## Task 7: Annotate built-in tools with required scopes + scope-filter in registry

**Files:**
- Modify: `src/tools/types.ts`
- Modify: `src/tools/registry.ts`
- Modify: `src/tools/jira/search.ts`, `getIssue.ts`, `createIssue.ts`, `updateIssue.ts`, `transitionIssue.ts`, `addComment.ts`
- Modify: `src/tools/confluence/search.ts`, `getPage.ts`, `createPage.ts`
- Modify: `src/tools/jsm/getRequests.ts`, `getRequest.ts`, `createRequest.ts`, `addComment.ts`
- Modify: `src/customTools/registry.ts` — set `requiredScopes: ['custom_tools.use']`
- Test: `tests/tools/registry.test.ts` — add scope-filter case

- [ ] **Step 1: Add `requiredScopes` field to `ToolDefinition`**

Edit `src/tools/types.ts`. Find the `ToolDefinition` interface and add:

```ts
  requiredScopes: string[];
```

After this change, every existing import-site will fail to typecheck until each tool annotates the field.

- [ ] **Step 2: Annotate every built-in tool**

For each of the 13 built-in tool files, add a `requiredScopes:` field to the exported tool object. Scope-per-tool mapping:

| File                                    | requiredScopes              |
|-----------------------------------------|-----------------------------|
| `src/tools/jira/search.ts`              | `['jira.read']`             |
| `src/tools/jira/getIssue.ts`            | `['jira.read']`             |
| `src/tools/jira/createIssue.ts`         | `['jira.write']`            |
| `src/tools/jira/updateIssue.ts`         | `['jira.write']`            |
| `src/tools/jira/transitionIssue.ts`     | `['jira.write']`            |
| `src/tools/jira/addComment.ts`          | `['jira.write']`            |
| `src/tools/confluence/search.ts`        | `['confluence.read']`       |
| `src/tools/confluence/getPage.ts`       | `['confluence.read']`       |
| `src/tools/confluence/createPage.ts`    | `['confluence.write']`      |
| `src/tools/jsm/getRequests.ts`          | `['jsm.read']`              |
| `src/tools/jsm/getRequest.ts`           | `['jsm.read']`              |
| `src/tools/jsm/createRequest.ts`        | `['jsm.write']`             |
| `src/tools/jsm/addComment.ts`           | `['jsm.write']`             |

Open each file and add the field on the exported tool, e.g. in `src/tools/jira/search.ts`:

```ts
export const jiraSearchTool: ToolDefinition = {
  name: 'jira_search',
  description: '...',
  inputSchema: { /* ... */ },
  requiredPlan: 'free',
  requiredScopes: ['jira.read'],
  handler: async (args, user) => { /* ... */ },
};
```

- [ ] **Step 3: Annotate custom-tool registry**

Open `src/customTools/registry.ts`. Wherever `rowToToolDefinition` builds the `ToolDefinition`, add:

```ts
requiredScopes: ['custom_tools.use'],
```

- [ ] **Step 4: Add `scopes` argument to `getToolsForUser` and filter on it**

Open `src/tools/registry.ts`. Change the signature and body of `getToolsForUser` to:

```ts
export async function getToolsForUser(
  user: UserContext,
  scopes?: string[],
): Promise<ToolDefinition[]> {
  const planFiltered = BUILT_IN_TOOLS.filter(t => planAllows(user.plan, t.requiredPlan));

  let custom: ToolDefinition[] = [];
  if (planAllows(user.plan, 'pro')) {
    custom = (await loadCustomTools(user.installationId))
      .filter(t => planAllows(user.plan, t.requiredPlan));
  }

  let merged = [...planFiltered, ...custom];

  if (scopes !== undefined) {
    merged = merged.filter(t => t.requiredScopes.every(rs => scopes.includes(rs)));
  }

  if (user.teamId) {
    const team = await getTeamProfile(user.installationId, user.teamId);
    if (team && team.allowedToolNames.length > 0) {
      return merged.filter(t => team.allowedToolNames.includes(t.name));
    }
  }
  return merged;
}
```

- [ ] **Step 5: Add scope-filter test case**

Append to `tests/tools/registry.test.ts`:

```ts
test('getToolsForUser filters by scopes when provided', async () => {
  const user = { id: 'u', installationId: 'inst', plan: 'pro' as const, teamId: null };
  const readOnly = await getToolsForUser(user, ['jira.read']);
  expect(readOnly.map(t => t.name)).toContain('jira_search');
  expect(readOnly.map(t => t.name)).not.toContain('jira_create_issue');
});

test('getToolsForUser without scopes returns all plan-allowed tools (backwards compatibility)', async () => {
  const user = { id: 'u', installationId: 'inst', plan: 'pro' as const, teamId: null };
  const all = await getToolsForUser(user);
  expect(all.map(t => t.name)).toContain('jira_search');
  expect(all.map(t => t.name)).toContain('jira_create_issue');
});
```

- [ ] **Step 6: Run the full test suite**

Run: `npm test`
Expected: all suites pass, new tests included. `npm run build` must also succeed.

- [ ] **Step 7: Commit**

```bash
git add -A
git commit -m "feat(tools): per-tool requiredScopes and scope-aware getToolsForUser"
```

---

## Task 8: MCP endpoint accepts OAuth bearer; extend UserContext with scopes

**Files:**
- Modify: `src/auth/userContext.ts`
- Modify: `src/webtrigger/mcpEndpoint.ts`
- Test: `tests/webtrigger/mcpEndpoint.test.ts`

- [ ] **Step 1: Add `scopes` to UserContext and add `resolveUserFromOAuth`**

Open `src/auth/userContext.ts`. Change `UserContext` and add the new resolver. Replace the file's body with:

```ts
import { kvs } from '@forge/kvs';
import { verifyToken, hashToken } from './tokenManager';
import { getCachedPlan, PlanTier } from '../billing/planCache';
import { findUserConnectionByAtlassianId } from '../storage/userConnections';
import { findByAccessToken } from '../storage/oauthTokens';

export interface UserContext {
  id: string;
  installationId: string;
  plan: PlanTier;
  teamId: string | null;
  scopes: string[] | null; // null = personal token (no scope filter)
}

export async function resolveUserFromToken(
  token: string,
  secret: string,
): Promise<UserContext | null> {
  const payload = verifyToken(token, secret);
  if (!payload) return null;

  const record = await kvs.get<{ active: boolean }>(`user_token:${hashToken(token)}`);
  if (!record || !record.active) return null;

  const installationPlan = await getCachedPlan(payload.installationId);
  const conn = await findUserConnectionByAtlassianId(payload.userId);

  return {
    id: payload.userId,
    installationId: payload.installationId,
    plan: installationPlan ?? payload.plan,
    teamId: conn?.team_id ?? null,
    scopes: null,
  };
}

export async function resolveUserFromOAuth(token: string): Promise<UserContext | null> {
  const row = await findByAccessToken(token);
  if (!row) return null;

  const installationPlan = await getCachedPlan(row.installation_id);
  const conn = await findUserConnectionByAtlassianId(row.user_id);

  return {
    id: row.user_id,
    installationId: row.installation_id,
    plan: installationPlan ?? 'free',
    teamId: conn?.team_id ?? null,
    scopes: JSON.parse(row.scopes_json),
  };
}
```

- [ ] **Step 2: Update MCP endpoint to try OAuth first, fall back to personal token, and thread scopes**

Open `src/webtrigger/mcpEndpoint.ts`. Replace the imports and the top of `handler` so the auth section reads:

```ts
import { resolveUserFromToken, resolveUserFromOAuth } from '../auth/userContext';
// ... other imports unchanged ...

export async function handler(event: WebtriggerEvent): Promise<HttpResponse> {
  const secret = getTokenSecret();
  const token = extractToken(event);
  if (!token) return mcpError(401, 'Missing token');

  let user = await resolveUserFromOAuth(token);
  if (!user) user = await resolveUserFromToken(token, secret);
  if (!user) return mcpError(401, 'Invalid or expired token');

  // ... rest unchanged until tools/list ...
}
```

Then replace the `case 'tools/list'` body with:

```ts
    case 'tools/list': {
      const tools = await getToolsForUser(user, user.scopes ?? undefined);
      return mcpResult(req.id, {
        tools: tools.map(t => ({
          name: t.name,
          description: t.description,
          inputSchema: t.inputSchema
        }))
      });
    }
```

And in `case 'tools/call'`, add a scope check **after** the plan check:

```ts
      if (user.scopes !== null) {
        const missing = tool.requiredScopes.filter((s) => !user.scopes!.includes(s));
        if (missing.length > 0) {
          await writeAuditRow({
            userId: user.id, toolName: name, mcpMethod: 'tools/call',
            inputSummary: '', resultStatus: 'denied', durationMs: 0,
          });
          return mcpError(403, `Tool '${name}' requires scope(s): ${missing.join(', ')}`, req.id);
        }
      }
```

- [ ] **Step 3: Add tests for OAuth-token path and scope-deny path**

Append to `tests/webtrigger/mcpEndpoint.test.ts`:

```ts
import { issueTokens } from '../../src/storage/oauthTokens';

test('accepts a valid OAuth bearer and exposes only scoped tools', async () => {
  const { accessToken } = await issueTokens({
    clientId: 'c-1', userId: 'acc-1', installationId: 'inst-1',
    scopes: ['jira.read'], accessTtlSeconds: 3600, refreshTtlSeconds: 86400,
  });
  const res = await handler({
    headers: { authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
  } as any);
  expect(res.statusCode).toBe(200);
  const body = JSON.parse(res.body);
  const names = body.result.tools.map((t: any) => t.name);
  expect(names).toContain('jira_search');
  expect(names).not.toContain('jira_create_issue');
});

test('denies tools/call when scope is missing', async () => {
  const { accessToken } = await issueTokens({
    clientId: 'c-1', userId: 'acc-1', installationId: 'inst-1',
    scopes: ['jira.read'], accessTtlSeconds: 3600, refreshTtlSeconds: 86400,
  });
  const res = await handler({
    headers: { authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({
      jsonrpc: '2.0', id: 2, method: 'tools/call',
      params: { name: 'jira_create_issue', arguments: {} },
    }),
  } as any);
  expect(res.statusCode).toBe(403);
});
```

- [ ] **Step 4: Run tests**

Run: `npm test`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat(mcp): accept OAuth bearer; gate tools by scope"
```

---

## Task 9: `/.well-known/oauth-authorization-server` discovery endpoint

**Files:**
- Create: `src/webtrigger/oauth/discovery.ts`
- Modify: `manifest.yml`

- [ ] **Step 1: Add the web trigger to manifest.yml**

Open `manifest.yml`. Under `modules.webtrigger`, add:

```yaml
    - key: oauth-discovery
      function: oauthDiscovery
```

Under `modules.function`, add:

```yaml
    - key: oauthDiscovery
      handler: webtrigger/oauth/discovery.handler
```

Under `permissions`, change `external.fetch.backend` from `[]` to:

```yaml
      backend:
        - 'https://auth.atlassian.com'
        - 'https://api.atlassian.com'
```

Add (top-level, sibling to `permissions`):

```yaml
environment:
  variables:
    - key: OAUTH_BASE_URL
      description: Public base URL of the deployed JiraLink AI OAuth endpoints (e.g. https://abc.atlassian-dev.net)
    - key: ATLASSIAN_3LO_CLIENT_ID
      description: Client ID from developer.atlassian.com 3LO app
    - key: ATLASSIAN_3LO_CLIENT_SECRET
      description: Client secret from developer.atlassian.com 3LO app
```

- [ ] **Step 2: Write the handler**

Create `src/webtrigger/oauth/discovery.ts`:

```ts
import { HttpResponse } from '../mcpProtocol';
import { ALL_SCOPES } from '../../oauth/scopes';

export async function handler(): Promise<HttpResponse> {
  const base = process.env.OAUTH_BASE_URL;
  if (!base) {
    return {
      statusCode: 500,
      headers: { 'Content-Type': ['application/json'] },
      body: JSON.stringify({ error: 'OAUTH_BASE_URL not configured' }),
    };
  }

  const body = {
    issuer: base,
    authorization_endpoint: `${base}/oauth/authorize`,
    token_endpoint: `${base}/oauth/token`,
    registration_endpoint: `${base}/oauth/register`,
    revocation_endpoint: `${base}/oauth/revoke`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['client_secret_post', 'none'],
    scopes_supported: [...ALL_SCOPES],
  };

  return {
    statusCode: 200,
    headers: {
      'Content-Type': ['application/json'],
      'Cache-Control': ['public, max-age=300'],
    },
    body: JSON.stringify(body, null, 2),
  };
}
```

- [ ] **Step 3: Commit**

```bash
git add manifest.yml src/webtrigger/oauth/discovery.ts
git commit -m "feat(oauth): /.well-known/oauth-authorization-server discovery endpoint"
```

---

## Task 10: `/oauth/register` Dynamic Client Registration endpoint

**Files:**
- Create: `src/webtrigger/oauth/register.ts`
- Modify: `manifest.yml`

- [ ] **Step 1: Add the trigger to manifest.yml**

Under `modules.webtrigger`:

```yaml
    - key: oauth-register
      function: oauthRegister
```

Under `modules.function`:

```yaml
    - key: oauthRegister
      handler: webtrigger/oauth/register.handler
```

- [ ] **Step 2: Write the handler**

Create `src/webtrigger/oauth/register.ts`:

```ts
import { HttpResponse } from '../mcpProtocol';
import { registerClient } from '../../storage/oauthClients';
import { ensureTables } from '../../storage/userConnections';

interface RegisterEvent {
  body: string;
  context?: { installContext?: string };
}

export async function handler(event: RegisterEvent): Promise<HttpResponse> {
  await ensureTables();

  let req: any;
  try { req = JSON.parse(event.body ?? '{}'); }
  catch { return json(400, { error: 'invalid_client_metadata', error_description: 'Body must be JSON' }); }

  const clientName = typeof req.client_name === 'string' ? req.client_name : 'Unnamed Client';
  const redirectUris = Array.isArray(req.redirect_uris) ? req.redirect_uris : [];
  if (redirectUris.length === 0 || !redirectUris.every((u: unknown) => typeof u === 'string')) {
    return json(400, { error: 'invalid_redirect_uri', error_description: 'redirect_uris must be a non-empty string array' });
  }
  for (const u of redirectUris as string[]) {
    if (!/^https:\/\//.test(u) && !u.startsWith('http://localhost')) {
      return json(400, { error: 'invalid_redirect_uri', error_description: `redirect_uri must use https or http://localhost: ${u}` });
    }
  }

  const ari = event.context?.installContext;
  if (typeof ari !== 'string' || !ari.startsWith('ari:cloud:jira::site/')) {
    return json(500, { error: 'server_error', error_description: 'Missing installContext' });
  }
  const installationId = ari.replace('ari:cloud:jira::site/', '');

  const { clientId, clientSecret } = await registerClient({
    clientName,
    redirectUris,
    installationId,
  });

  return json(201, {
    client_id: clientId,
    client_secret: clientSecret,
    client_name: clientName,
    redirect_uris: redirectUris,
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'client_secret_post',
  });
}

function json(statusCode: number, body: object): HttpResponse {
  return {
    statusCode,
    headers: { 'Content-Type': ['application/json'] },
    body: JSON.stringify(body),
  };
}
```

- [ ] **Step 3: Commit**

```bash
git add manifest.yml src/webtrigger/oauth/register.ts
git commit -m "feat(oauth): RFC 7591 Dynamic Client Registration endpoint"
```

---

## Task 11: `/oauth/authorize` + Atlassian callback + consent screen

**Files:**
- Create: `src/webtrigger/oauth/authorize.ts`
- Create: `src/webtrigger/oauth/callback.ts`
- Modify: `manifest.yml`

- [ ] **Step 1: Add both triggers to manifest.yml**

Under `modules.webtrigger`:

```yaml
    - key: oauth-authorize
      function: oauthAuthorize
    - key: oauth-callback
      function: oauthCallback
```

Under `modules.function`:

```yaml
    - key: oauthAuthorize
      handler: webtrigger/oauth/authorize.handler
    - key: oauthCallback
      handler: webtrigger/oauth/callback.handler
```

- [ ] **Step 2: Write the `/oauth/authorize` handler**

Create `src/webtrigger/oauth/authorize.ts`:

```ts
import { HttpResponse } from '../mcpProtocol';
import { kvs } from '@forge/kvs';
import { getClient } from '../../storage/oauthClients';
import { parseScopeString, scopesAllowedForPlan } from '../../oauth/scopes';
import { getCachedPlan } from '../../billing/planCache';
import { buildAtlassianAuthorizeUrl } from '../../oauth/atlassian3lo';
import { randomBytes } from 'crypto';
import { ensureTables } from '../../storage/userConnections';

interface AuthorizeEvent {
  queryParameters?: Record<string, string[] | undefined>;
  context?: { installContext?: string };
}

export interface PendingAuthorize {
  clientId: string;
  redirectUri: string;
  state: string;
  scopes: string[];
  pkceChallenge: string;
  pkceMethod: 'S256';
  installationId: string;
  createdAt: number;
}

export async function handler(event: AuthorizeEvent): Promise<HttpResponse> {
  await ensureTables();

  const q = event.queryParameters ?? {};
  const clientId = q.client_id?.[0];
  const redirectUri = q.redirect_uri?.[0];
  const state = q.state?.[0] ?? '';
  const scopeRaw = q.scope?.[0] ?? '';
  const codeChallenge = q.code_challenge?.[0];
  const codeChallengeMethod = q.code_challenge_method?.[0];

  if (!clientId || !redirectUri || !codeChallenge) {
    return htmlError('Missing required parameter');
  }
  if (codeChallengeMethod !== 'S256') {
    return htmlError('code_challenge_method must be S256');
  }

  const client = await getClient(clientId);
  if (!client) return htmlError(`Unknown client_id: ${clientId}`);
  const allowedUris = JSON.parse(client.redirect_uris_json) as string[];
  if (!allowedUris.includes(redirectUri)) {
    return htmlError('redirect_uri not registered for this client');
  }

  const ari = event.context?.installContext;
  if (typeof ari !== 'string' || !ari.startsWith('ari:cloud:jira::site/')) {
    return htmlError('Missing installContext');
  }
  const installationId = ari.replace('ari:cloud:jira::site/', '');

  const requested = parseScopeString(scopeRaw);
  const plan = (await getCachedPlan(installationId)) ?? 'free';
  const allowedScopes = scopesAllowedForPlan(plan);
  const grantable = requested.filter((s) => allowedScopes.includes(s));
  if (grantable.length === 0) {
    return htmlError('No requested scopes are allowed on the current plan.');
  }

  const sid = randomBytes(16).toString('hex');
  const pending: PendingAuthorize = {
    clientId, redirectUri, state,
    scopes: grantable, pkceChallenge: codeChallenge, pkceMethod: 'S256',
    installationId, createdAt: Date.now(),
  };
  await kvs.set(`oauth_pending:${sid}`, pending, { ttl: { value: 600, unit: 'SECONDS' } });

  const atlClientId = process.env.ATLASSIAN_3LO_CLIENT_ID ?? '';
  const base = process.env.OAUTH_BASE_URL ?? '';
  const upstreamState = Buffer.from(JSON.stringify({ sid, requestedScopes: grantable }))
    .toString('base64url');
  const upstreamUrl = buildAtlassianAuthorizeUrl({
    clientId: atlClientId,
    redirectUri: `${base}/oauth/callback`,
    state: upstreamState,
  });

  return {
    statusCode: 302,
    headers: { Location: [upstreamUrl] },
    body: '',
  };
}

function htmlError(msg: string): HttpResponse {
  return {
    statusCode: 400,
    headers: { 'Content-Type': ['text/html; charset=utf-8'] },
    body: `<!doctype html><html><body><h1>OAuth error</h1><p>${escapeHtml(msg)}</p></body></html>`,
  };
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}
```

- [ ] **Step 3: Write the `/oauth/callback` handler**

Create `src/webtrigger/oauth/callback.ts`:

```ts
import { HttpResponse } from '../mcpProtocol';
import { kvs } from '@forge/kvs';
import {
  parseStateParam, exchangeCodeForAtlassianAccountId,
} from '../../oauth/atlassian3lo';
import { mintAuthCode } from '../../oauth/authCodes';
import type { PendingAuthorize } from './authorize';

interface CallbackEvent {
  queryParameters?: Record<string, string[] | undefined>;
}

export async function handler(event: CallbackEvent): Promise<HttpResponse> {
  const q = event.queryParameters ?? {};
  const upstreamCode = q.code?.[0];
  const stateParam = q.state?.[0] ?? '';
  const errorParam = q.error?.[0];

  if (errorParam) {
    return htmlError(`Atlassian denied authorization: ${errorParam}`);
  }
  if (!upstreamCode) return htmlError('Missing code parameter');

  const state = parseStateParam(stateParam);
  if (!state) return htmlError('Invalid state parameter');

  const pending = await kvs.get<PendingAuthorize>(`oauth_pending:${state.sid}`);
  if (!pending) return htmlError('Authorization session expired or unknown');
  await kvs.delete(`oauth_pending:${state.sid}`);

  const atlClientId = process.env.ATLASSIAN_3LO_CLIENT_ID ?? '';
  const atlClientSecret = process.env.ATLASSIAN_3LO_CLIENT_SECRET ?? '';
  const base = process.env.OAUTH_BASE_URL ?? '';

  let me: { accountId: string; displayName: string; email: string | null };
  try {
    me = await exchangeCodeForAtlassianAccountId({
      clientId: atlClientId,
      clientSecret: atlClientSecret,
      code: upstreamCode,
      redirectUri: `${base}/oauth/callback`,
    });
  } catch (err: any) {
    return htmlError(`Atlassian exchange failed: ${err?.message ?? err}`);
  }

  const ourCode = await mintAuthCode({
    clientId: pending.clientId,
    userId: me.accountId,
    installationId: pending.installationId,
    scopes: pending.scopes,
    redirectUri: pending.redirectUri,
    pkceChallenge: pending.pkceChallenge,
    pkceMethod: pending.pkceMethod,
  });

  const redirect = new URL(pending.redirectUri);
  redirect.searchParams.set('code', ourCode);
  if (pending.state) redirect.searchParams.set('state', pending.state);

  return {
    statusCode: 302,
    headers: { Location: [redirect.toString()] },
    body: '',
  };
}

function htmlError(msg: string): HttpResponse {
  return {
    statusCode: 400,
    headers: { 'Content-Type': ['text/html; charset=utf-8'] },
    body: `<!doctype html><html><body><h1>OAuth error</h1><p>${msg.replace(/</g, '&lt;')}</p></body></html>`,
  };
}
```

- [ ] **Step 4: Commit**

```bash
git add manifest.yml src/webtrigger/oauth/authorize.ts src/webtrigger/oauth/callback.ts
git commit -m "feat(oauth): /oauth/authorize + Atlassian 3LO callback flow"
```

---

## Task 12: `/oauth/token` + `/oauth/revoke` + wire everything in manifest

**Files:**
- Create: `src/webtrigger/oauth/token.ts`
- Create: `src/webtrigger/oauth/revoke.ts`
- Modify: `manifest.yml`
- Test: `tests/webtrigger/oauth/token.test.ts`

- [ ] **Step 1: Add the triggers to manifest.yml**

Under `modules.webtrigger`:

```yaml
    - key: oauth-token
      function: oauthToken
    - key: oauth-revoke
      function: oauthRevoke
```

Under `modules.function`:

```yaml
    - key: oauthToken
      handler: webtrigger/oauth/token.handler
    - key: oauthRevoke
      handler: webtrigger/oauth/revoke.handler
```

- [ ] **Step 2: Write the failing test**

Create `tests/webtrigger/oauth/token.test.ts`:

```ts
import { handler as tokenHandler } from '../../../src/webtrigger/oauth/token';
import { registerClient } from '../../../src/storage/oauthClients';
import { mintAuthCode } from '../../../src/oauth/authCodes';
import { createHash } from 'crypto';

jest.mock('@forge/sql');
jest.mock('@forge/kvs');

function pkceVerifierAndChallenge() {
  const verifier = 'a'.repeat(64);
  const challenge = createHash('sha256').update(verifier).digest('base64')
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return { verifier, challenge };
}

function formBody(obj: Record<string, string>): string {
  return Object.entries(obj).map(([k, v]) =>
    `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
}

describe('/oauth/token', () => {
  beforeEach(() => {
    require('@forge/sql').default.__reset?.();
    require('@forge/kvs').kvs.__reset?.();
  });

  test('authorization_code grant returns access + refresh tokens', async () => {
    const { clientId, clientSecret } = await registerClient({
      clientName: 'Test', redirectUris: ['https://x/cb'], installationId: 'inst-1',
    });
    const { verifier, challenge } = pkceVerifierAndChallenge();
    const code = await mintAuthCode({
      clientId, userId: 'acc-1', installationId: 'inst-1',
      scopes: ['jira.read'], redirectUri: 'https://x/cb',
      pkceChallenge: challenge, pkceMethod: 'S256',
    });

    const res = await tokenHandler({
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: formBody({
        grant_type: 'authorization_code',
        client_id: clientId,
        client_secret: clientSecret,
        code,
        redirect_uri: 'https://x/cb',
        code_verifier: verifier,
      }),
    } as any);

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.access_token).toMatch(/^[a-f0-9]{64}$/);
    expect(body.refresh_token).toMatch(/^[a-f0-9]{64}$/);
    expect(body.token_type).toBe('Bearer');
    expect(body.scope).toBe('jira.read');
  });

  test('authorization_code grant rejects wrong PKCE verifier', async () => {
    const { clientId, clientSecret } = await registerClient({
      clientName: 'Test', redirectUris: ['https://x/cb'], installationId: 'inst-1',
    });
    const { challenge } = pkceVerifierAndChallenge();
    const code = await mintAuthCode({
      clientId, userId: 'acc-1', installationId: 'inst-1',
      scopes: ['jira.read'], redirectUri: 'https://x/cb',
      pkceChallenge: challenge, pkceMethod: 'S256',
    });

    const res = await tokenHandler({
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: formBody({
        grant_type: 'authorization_code',
        client_id: clientId,
        client_secret: clientSecret,
        code,
        redirect_uri: 'https://x/cb',
        code_verifier: 'wrong-verifier-' + 'x'.repeat(50),
      }),
    } as any);

    expect(res.statusCode).toBe(400);
    expect(JSON.parse(res.body).error).toBe('invalid_grant');
  });
});
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `npx jest tests/webtrigger/oauth/token.test.ts`
Expected: `Cannot find module '../../../src/webtrigger/oauth/token'`

- [ ] **Step 4: Write the `/oauth/token` handler**

Create `src/webtrigger/oauth/token.ts`:

```ts
import { HttpResponse } from '../mcpProtocol';
import { consumeAuthCode } from '../../oauth/authCodes';
import { verifyPkceS256 } from '../../oauth/pkce';
import { getClient, verifyClientSecret } from '../../storage/oauthClients';
import { issueTokens, rotateRefreshToken } from '../../storage/oauthTokens';
import { ensureTables } from '../../storage/userConnections';

interface TokenEvent { body: string; headers?: Record<string, string | string[] | undefined> }

export async function handler(event: TokenEvent): Promise<HttpResponse> {
  await ensureTables();
  const form = parseForm(event.body ?? '');
  const grantType = form.grant_type;

  if (grantType === 'authorization_code') {
    return await handleCodeGrant(form);
  } else if (grantType === 'refresh_token') {
    return await handleRefreshGrant(form);
  } else {
    return error('unsupported_grant_type', `grant_type must be authorization_code or refresh_token`);
  }
}

async function handleCodeGrant(form: Record<string, string>): Promise<HttpResponse> {
  const required = ['client_id', 'code', 'redirect_uri', 'code_verifier'] as const;
  for (const k of required) {
    if (!form[k]) return error('invalid_request', `Missing ${k}`);
  }

  const client = await getClient(form.client_id);
  if (!client) return error('invalid_client', 'Unknown client_id');
  if (client.client_secret_hash) {
    if (!form.client_secret) return error('invalid_client', 'client_secret required');
    if (!verifyClientSecret(form.client_secret, client.client_secret_hash)) {
      return error('invalid_client', 'Bad client_secret');
    }
  }

  const codeRec = await consumeAuthCode(form.code);
  if (!codeRec) return error('invalid_grant', 'Authorization code is expired or already used');
  if (codeRec.clientId !== form.client_id) return error('invalid_grant', 'Code/client mismatch');
  if (codeRec.redirectUri !== form.redirect_uri) return error('invalid_grant', 'redirect_uri mismatch');
  if (!verifyPkceS256(form.code_verifier, codeRec.pkceChallenge)) {
    return error('invalid_grant', 'PKCE verification failed');
  }

  const tokens = await issueTokens({
    clientId: codeRec.clientId,
    userId: codeRec.userId,
    installationId: codeRec.installationId,
    scopes: codeRec.scopes,
    accessTtlSeconds: 3600,
    refreshTtlSeconds: 86400 * 30,
  });

  return json(200, {
    access_token: tokens.accessToken,
    refresh_token: tokens.refreshToken,
    token_type: 'Bearer',
    expires_in: tokens.expiresIn,
    scope: codeRec.scopes.join(' '),
  });
}

async function handleRefreshGrant(form: Record<string, string>): Promise<HttpResponse> {
  if (!form.client_id || !form.refresh_token) {
    return error('invalid_request', 'Missing client_id or refresh_token');
  }
  const client = await getClient(form.client_id);
  if (!client) return error('invalid_client', 'Unknown client_id');
  if (client.client_secret_hash) {
    if (!form.client_secret) return error('invalid_client', 'client_secret required');
    if (!verifyClientSecret(form.client_secret, client.client_secret_hash)) {
      return error('invalid_client', 'Bad client_secret');
    }
  }
  const rotated = await rotateRefreshToken(form.refresh_token);
  if (!rotated) return error('invalid_grant', 'Refresh token expired or revoked');
  return json(200, {
    access_token: rotated.accessToken,
    refresh_token: rotated.refreshToken,
    token_type: 'Bearer',
    expires_in: rotated.expiresIn,
  });
}

function parseForm(body: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const pair of body.split('&')) {
    if (!pair) continue;
    const [k, v = ''] = pair.split('=');
    out[decodeURIComponent(k)] = decodeURIComponent(v.replace(/\+/g, ' '));
  }
  return out;
}

function error(code: string, description: string): HttpResponse {
  return json(400, { error: code, error_description: description });
}

function json(statusCode: number, body: object): HttpResponse {
  return {
    statusCode,
    headers: {
      'Content-Type': ['application/json'],
      'Cache-Control': ['no-store'],
      'Pragma': ['no-cache'],
    },
    body: JSON.stringify(body),
  };
}
```

- [ ] **Step 5: Write the `/oauth/revoke` handler**

Create `src/webtrigger/oauth/revoke.ts`:

```ts
import { HttpResponse } from '../mcpProtocol';
import { revokeByAccessToken } from '../../storage/oauthTokens';
import { ensureTables } from '../../storage/userConnections';

interface RevokeEvent { body: string }

export async function handler(event: RevokeEvent): Promise<HttpResponse> {
  await ensureTables();
  const form: Record<string, string> = {};
  for (const pair of (event.body ?? '').split('&')) {
    if (!pair) continue;
    const [k, v = ''] = pair.split('=');
    form[decodeURIComponent(k)] = decodeURIComponent(v.replace(/\+/g, ' '));
  }
  if (form.token) {
    await revokeByAccessToken(form.token);
  }
  // RFC 7009: respond 200 regardless of whether the token existed.
  return { statusCode: 200, headers: {}, body: '' };
}
```

- [ ] **Step 6: Run tests**

Run: `npm test`
Expected: all pass including the two new token tests.

- [ ] **Step 7: Commit**

```bash
git add -A
git commit -m "feat(oauth): /oauth/token (code + refresh grants) and /oauth/revoke"
```

---

## Task 13: Smoke test docs, manual deploy, end-to-end verification

**Files:**
- Create: `docs/oauth-smoke-test.md`

- [ ] **Step 1: Write the smoke test doc**

Create `docs/oauth-smoke-test.md`:

```markdown
# OAuth smoke test

## Prerequisites

1. Deploy: `npx forge deploy --environment production`
2. Create web triggers (interactive):
   ```
   npx forge webtrigger create --environment production
   ```
   Pick each of: `oauth-discovery`, `oauth-register`, `oauth-authorize`, `oauth-callback`, `oauth-token`, `oauth-revoke`. Note all 6 URLs.
3. Set env vars:
   ```
   forge variables set --environment production OAUTH_BASE_URL "<base-of-deployed-app>"
   forge variables set --environment production ATLASSIAN_3LO_CLIENT_ID "<from developer.atlassian.com>"
   forge variables set --environment production --encrypt ATLASSIAN_3LO_CLIENT_SECRET "<from developer.atlassian.com>"
   npx forge deploy --environment production
   ```

## 1. Discovery

```
curl -s <OAUTH_BASE_URL>/.well-known/oauth-authorization-server | jq
```
Expect: JSON with `issuer`, `authorization_endpoint`, `token_endpoint`, `scopes_supported`.

## 2. Dynamic Client Registration

```
curl -s -X POST <REGISTER_URL> \
  -H 'Content-Type: application/json' \
  -d '{"client_name":"Smoke Test","redirect_uris":["http://localhost:9999/cb"]}' | jq
```
Expect: `client_id` (32 hex chars) and `client_secret` (64 hex chars). Save both.

## 3. Authorize (browser)

Generate PKCE verifier + challenge:
```
VERIFIER=$(openssl rand -base64 32 | tr -d '=+/' | head -c 64)
CHALLENGE=$(echo -n "$VERIFIER" | openssl dgst -sha256 -binary | openssl base64 | tr -d '=+/' | tr '/+' '_-')
echo "Verifier: $VERIFIER"
echo "Challenge: $CHALLENGE"
```

Open this URL in a browser:
```
<AUTHORIZE_URL>?response_type=code&client_id=<CLIENT_ID>&redirect_uri=http://localhost:9999/cb&scope=jira.read+confluence.read&state=test&code_challenge=$CHALLENGE&code_challenge_method=S256
```
Atlassian login → consent → redirect to `http://localhost:9999/cb?code=...`. Copy the `code` value.

## 4. Token exchange

```
curl -s -X POST <TOKEN_URL> \
  -H 'Content-Type: application/x-www-form-urlencoded' \
  -d "grant_type=authorization_code&client_id=<CLIENT_ID>&client_secret=<CLIENT_SECRET>&code=<CODE>&redirect_uri=http://localhost:9999/cb&code_verifier=$VERIFIER" | jq
```
Expect: `access_token`, `refresh_token`, `expires_in: 3600`, `scope: "jira.read confluence.read"`.

## 5. Call MCP with the OAuth token

```
curl -s -X POST <MCP_URL> \
  -H "Authorization: Bearer <ACCESS_TOKEN>" \
  -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | jq '.result.tools | map(.name)'
```
Expect: only read tools (`jira_search`, `jira_get_issue`, `confluence_search`, `confluence_get_page`).

Confirm write is denied:
```
curl -s -X POST <MCP_URL> \
  -H "Authorization: Bearer <ACCESS_TOKEN>" \
  -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"jira_create_issue","arguments":{}}}' | jq
```
Expect: HTTP 403, `Tool 'jira_create_issue' requires scope(s): jira.write`.

## 6. Refresh

```
curl -s -X POST <TOKEN_URL> \
  -H 'Content-Type: application/x-www-form-urlencoded' \
  -d "grant_type=refresh_token&client_id=<CLIENT_ID>&client_secret=<CLIENT_SECRET>&refresh_token=<REFRESH_TOKEN>" | jq
```
Expect: new `access_token`, new `refresh_token`. Old refresh_token should now fail with `invalid_grant` if reused.

## 7. Revoke

```
curl -s -X POST <REVOKE_URL> \
  -H 'Content-Type: application/x-www-form-urlencoded' \
  -d "token=<NEW_ACCESS_TOKEN>"
```
Expect: HTTP 200, empty body. Subsequent MCP calls with that token now return 401.

## 8. Personal-token fallback still works

```
curl -s -X POST <MCP_URL> \
  -H "Authorization: Bearer <PERSONAL_TOKEN_FROM_ADMIN_UI>" \
  -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | jq '.result.tools | length'
```
Expect: full tool list (no scope filter because personal tokens have `scopes: null`).
```

- [ ] **Step 2: Build, deploy, tag**

```
npm test
npm run build
git add docs/oauth-smoke-test.md
git commit -m "docs(oauth): end-to-end smoke test walkthrough"
git tag -a v0.5.0-week5-oauth -m "Week 5: OAuth 2.1 + PKCE + DCR shipped"
npx forge deploy --environment production
npx forge install --upgrade --site apoorvaverma.atlassian.net --product jira --environment production
```

- [ ] **Step 3: Execute the smoke test**

Walk through every step in `docs/oauth-smoke-test.md`. If any step fails, fix forward — do not skip.

---

## Self-review

**Spec coverage:**
- OAuth 2.1 server ✓ (T8–T12)
- PKCE S256 ✓ (T2, enforced in T12 code grant)
- Dynamic Client Registration ✓ (T10)
- Discovery metadata ✓ (T9)
- Atlassian 3LO upstream identity ✓ (T6, T11)
- MCP-domain scopes + plan-tier compatibility ✓ (T1, T7)
- Opaque random tokens in SQL ✓ (T5)
- Personal-token fallback preserved ✓ (T8: OAuth tried first, falls back)
- Refresh token rotation ✓ (T5, T12)
- Revocation ✓ (T5, T12)

**Placeholder scan:** No "TBD", no "similar to", no "add error handling" — every step has either explicit code or an explicit edit instruction.

**Type consistency:**
- `UserContext.scopes: string[] | null` defined T8, consumed in T7's `getToolsForUser(user, user.scopes ?? undefined)` and T8's MCP endpoint scope check.
- `ToolDefinition.requiredScopes: string[]` defined T7, populated for all 13 built-in tools T7 and 1 custom-tool path T7.
- `PendingAuthorize` exported from T11's `authorize.ts`, imported by T11's `callback.ts`.
- `AuthCodeRecord` shape consistent between T3 (`mintAuthCode`) and T12 (`consumeAuthCode` usage).
- SQL row shapes (`OauthClientRow`, `OauthTokenRow`) consistent between T4/T5 storage modules and T12 handlers.

---

**Plan complete and saved to `docs/superpowers/plans/2026-05-17-atlasai-week5-oauth.md`.**

Two execution options:

1. **Subagent-Driven (recommended)** — fresh subagent per task, two-stage review between tasks, fast iteration.
2. **Inline Execution** — execute tasks in this session with checkpoints.

**Which approach?**
