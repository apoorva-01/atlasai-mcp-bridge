# AtlasAI MCP Bridge — Week 4 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the Pro tier of AtlasAI: 4 Jira Service Management tools, a custom-tool engine (admin-defined tools backed by Confluence pages or saved Jira filters), team profiles that gate which tools a user sees, and the matching admin UI tabs.

**Architecture:**
- **JSM tools** follow the same `ToolDefinition` shape registered in `src/tools/registry.ts` and reuse `@forge/api`'s `requestJira` helper (JSM API is under `/rest/servicedeskapi/*`).
- **Custom-tool engine**: per-installation tool definitions live in a new `custom_tools` SQL table; a `loadCustomTools(installationId)` function returns them as `ToolDefinition` objects whose `handler` is dispatched by `handler_type` to one of two pure handlers (`confluence_page`, `jira_filter`). A third handler type, `webhook`, is intentionally deferred to W5/6 because it needs manifest egress changes + security review.
- **Team profiles**: `team_profiles` SQL table stores `{ name, allowed_tool_names_json }` per installation. A user connection optionally references a team; `getToolsForUser` filters by that team's allowed list after the plan filter.
- **Registry surface change**: `getToolsForUser` was already async; `findTool` becomes async too because custom tools require a DB lookup. The MCP endpoint adapts to the new signature.
- **Admin UI**: two new tabs (`Custom Tools`, `Team Profiles`) added to `src/ui/admin-page.tsx`. Both are gated to Pro-and-up in the UI; the resolvers re-enforce on the backend.

**Tech Stack:** Forge nodejs22.x, TypeScript 5, `@forge/api` (JSM + Jira filters), `@forge/sql` (custom_tools, team_profiles), `@forge/kvs`, `@forge/react` (UI Kit 2), Jest + ts-jest.

**Out of scope for this plan (deferred):**
- Webhook custom-tool handler (needs manifest `external.fetch.backend` allowlist + SSRF protection) → W5
- Audit-log viewer UI, scheduled token rotation, Bitbucket PRs → W5
- `src/billing/license.ts` refactor to read `license.type` / `isEvaluation` so the Billing tab shows the right tier (UI Kit's license shape differs from the legacy one) → W5

---

## File Structure

**New files (paths relative to `/Volumes/SSD/Apoorva/AtlassionApps/JiraLink_AI/`):**

- `src/tools/jsm/getRequests.ts` — `jsm_get_requests` handler + tool def
- `src/tools/jsm/getRequest.ts` — `jsm_get_request_details` handler + tool def
- `src/tools/jsm/createRequest.ts` — `jsm_create_request` handler + tool def
- `src/tools/jsm/addComment.ts` — `jsm_add_comment_to_request` handler + tool def
- `src/customTools/types.ts` — `CustomToolRow`, `CustomToolHandlerType`, `CustomToolConfig` discriminated union
- `src/customTools/registry.ts` — `loadCustomTools(installationId)`, `loadCustomTool(installationId, name)`, `customRowToDefinition(row)`
- `src/customTools/handlers/confluencePage.ts` — handler implementation for `handler_type='confluence_page'`
- `src/customTools/handlers/jiraFilter.ts` — handler implementation for `handler_type='jira_filter'`
- `src/storage/customTools.ts` — SQL CRUD for `custom_tools`
- `src/storage/teamProfiles.ts` — SQL CRUD for `team_profiles`
- `forge-sql/migrations/004_create_custom_tools.sql`
- `forge-sql/migrations/005_create_team_profiles.sql`
- `tests/tools/jsm/getRequests.test.ts`
- `tests/tools/jsm/getRequest.test.ts`
- `tests/tools/jsm/createRequest.test.ts`
- `tests/tools/jsm/addComment.test.ts`
- `tests/customTools/handlers/confluencePage.test.ts`
- `tests/customTools/handlers/jiraFilter.test.ts`
- `tests/customTools/registry.test.ts`
- `tests/storage/customTools.test.ts`
- `tests/storage/teamProfiles.test.ts`

**Modified files:**

- `manifest.yml` — add scopes `read:servicedesk-request`, `write:servicedesk-request`; declare a new SQL migration enqueue (handled in `ensureTables`, no manifest change required for SQL itself)
- `src/storage/userConnections.ts` — `ensureTables` enqueues migrations 004 + 005; `createUserConnection` accepts optional `teamId`; expose `setUserTeam(atlassianId, teamId|null)`
- `src/storage/schema.ts` — extend interfaces with optional `team_id`
- `src/auth/userContext.ts` — `UserContext` gains `teamId?: string`; `resolveUserFromToken` reads `team_id` from the connection record (one extra `SELECT` per request, cached implicitly by Forge)
- `src/auth/tokenManager.ts` — `TokenPayload` gains optional `teamId` (kept for forward compat; current behavior reads from DB)
- `src/tools/registry.ts` — `getToolsForUser` merges built-in + custom tools, then filters by team profile; `findTool` becomes async and takes `installationId`
- `src/webtrigger/mcpEndpoint.ts` — `tools/call` awaits `findTool` and passes `user.installationId`
- `src/resolvers/index.ts` — add resolvers: `listCustomTools`, `createCustomTool`, `updateCustomTool`, `deleteCustomTool`, `listTeamProfiles`, `createTeamProfile`, `deleteTeamProfile`, `assignUserToTeam`
- `src/ui/admin-page.tsx` — add `CustomToolsTab` and `TeamProfilesTab`; extend `Tabs` to 5 entries

**Boundaries:**

- JSM handlers, custom-tool handlers → mock `@forge/api` per test (we don't own it).
- SQL CRUD modules → mocks under `tests/__mocks__/@forge/sql.ts` already exist; mirror the auditLog test pattern.
- Registry merge logic → pure once `loadCustomTools` and `getTeamProfile` are injected as dependencies; tests inject fakes.

---

## Plan-tier guard (constants used across tasks)

| Feature | Required tier |
|---|---|
| JSM read tools (`jsm_get_requests`, `jsm_get_request_details`) | `standard` |
| JSM write tools (`jsm_create_request`, `jsm_add_comment_to_request`) | `standard` |
| Custom tools (any) | `pro` |
| Team profiles (admin can create + assign) | `pro` |

The `PLAN_ORDER` constant in `src/tools/registry.ts` already exists — reuse it.

---

## Task 1: Add JSM scopes to manifest

**Files:**
- Modify: `manifest.yml`

- [ ] **Step 1: Read current manifest**

Run: `cat manifest.yml`

- [ ] **Step 2: Add JSM scopes**

Replace the `permissions:` block with:

```yaml
permissions:
  scopes:
    - read:jira-work
    - read:jira-user
    - write:jira-work
    - read:board-scope:jira-software
    - read:page:confluence
    - read:space:confluence
    - write:page:confluence
    - read:servicedesk-request
    - write:servicedesk-request
    - storage:app
  external:
    fetch:
      backend: []
```

- [ ] **Step 3: Commit**

```bash
git checkout -b week4-implementation
git add manifest.yml
git commit -m "feat(manifest): add jira service management scopes"
```

(Note: deploy + install --upgrade are the human's step at the end of the plan.)

---

## Task 2: SQL migrations 004 + 005

**Files:**
- Create: `forge-sql/migrations/004_create_custom_tools.sql`
- Create: `forge-sql/migrations/005_create_team_profiles.sql`
- Modify: `src/storage/userConnections.ts` (extend `ensureTables` with two new `.enqueue(...)` calls)

- [ ] **Step 1: Write migration 004**

Create `forge-sql/migrations/004_create_custom_tools.sql`:

```sql
CREATE TABLE custom_tools (
  id              VARCHAR(36)  PRIMARY KEY,
  installation_id VARCHAR(64)  NOT NULL,
  name            VARCHAR(64)  NOT NULL,
  description     TEXT,
  handler_type    VARCHAR(32)  NOT NULL,
  config_json     TEXT         NOT NULL,
  required_plan   VARCHAR(16)  NOT NULL DEFAULT 'pro',
  enabled         TINYINT(1)   NOT NULL DEFAULT 1,
  created_by      VARCHAR(128),
  created_at      BIGINT       NOT NULL,
  UNIQUE (installation_id, name)
);

CREATE INDEX idx_install_enabled ON custom_tools (installation_id, enabled);
```

- [ ] **Step 2: Write migration 005**

Create `forge-sql/migrations/005_create_team_profiles.sql`:

```sql
CREATE TABLE team_profiles (
  id                       VARCHAR(36)  PRIMARY KEY,
  installation_id          VARCHAR(64)  NOT NULL,
  name                     VARCHAR(128) NOT NULL,
  allowed_tool_names_json  TEXT,
  created_at               BIGINT       NOT NULL,
  UNIQUE (installation_id, name)
);

ALTER TABLE user_connections
  ADD COLUMN IF NOT EXISTS team_id VARCHAR(36) NULL,
  ADD INDEX IF NOT EXISTS idx_team (team_id);
```

(`ALTER TABLE` `IF NOT EXISTS` is supported by MySQL 8 / Forge SQL. If a deploy fails on the IF-NOT-EXISTS syntax, drop the `IF NOT EXISTS` and rely on the migration runner's idempotency.)

- [ ] **Step 3: Enqueue both in `ensureTables`**

Open `src/storage/userConnections.ts`. The `ensureTables` function already chains `.enqueue('v001_…', sql).enqueue('v002_…', sql).run()`. Append two more:

```typescript
    .enqueue('v004_create_custom_tools', `
      CREATE TABLE IF NOT EXISTS custom_tools (
        id              VARCHAR(36)  PRIMARY KEY,
        installation_id VARCHAR(64)  NOT NULL,
        name            VARCHAR(64)  NOT NULL,
        description     TEXT,
        handler_type    VARCHAR(32)  NOT NULL,
        config_json     TEXT         NOT NULL,
        required_plan   VARCHAR(16)  NOT NULL DEFAULT 'pro',
        enabled         TINYINT(1)   NOT NULL DEFAULT 1,
        created_by      VARCHAR(128),
        created_at      BIGINT       NOT NULL,
        UNIQUE (installation_id, name),
        INDEX (installation_id, enabled)
      )
    `)
    .enqueue('v005_create_team_profiles', `
      CREATE TABLE IF NOT EXISTS team_profiles (
        id                       VARCHAR(36)  PRIMARY KEY,
        installation_id          VARCHAR(64)  NOT NULL,
        name                     VARCHAR(128) NOT NULL,
        allowed_tool_names_json  TEXT,
        created_at               BIGINT       NOT NULL,
        UNIQUE (installation_id, name)
      )
    `)
    .enqueue('v006_add_team_id_to_user_connections', `
      ALTER TABLE user_connections
        ADD COLUMN team_id VARCHAR(36) NULL,
        ADD INDEX idx_team (team_id)
    `)
```

(Insert before `.run()`. The migration runner skips already-applied migration names by key, so adding new entries with new keys is safe.)

- [ ] **Step 4: Commit**

```bash
git add forge-sql/migrations/004_create_custom_tools.sql forge-sql/migrations/005_create_team_profiles.sql src/storage/userConnections.ts
git commit -m "feat(sql): migrations 004 custom_tools, 005 team_profiles, 006 user_connections.team_id"
```

---

## Task 3: jsm_get_requests tool

**Files:**
- Create: `src/tools/jsm/getRequests.ts`
- Test: `tests/tools/jsm/getRequests.test.ts`

- [ ] **Step 1: Write failing test**

Create `tests/tools/jsm/getRequests.test.ts`:

```typescript
import { jsmGetRequests } from '../../../src/tools/jsm/getRequests';

const mockRequestJira = jest.fn();
jest.mock('@forge/api', () => ({
  __esModule: true,
  default: { asApp: () => ({ requestJira: mockRequestJira }) },
  route: (s: TemplateStringsArray, ...v: any[]) => s.reduce((a, x, i) => a + x + (v[i] ?? ''), '')
}));
const user = { id: 'u1', installationId: 'i1', plan: 'standard' as const };
beforeEach(() => mockRequestJira.mockReset());

it('GETs /rest/servicedeskapi/request and returns a summary list', async () => {
  mockRequestJira.mockResolvedValueOnce({
    ok: true,
    json: async () => ({
      values: [
        { issueKey: 'SDESK-1', requestTypeId: '10', currentStatus: { status: 'Open' }, reporter: { displayName: 'A' }, requestFieldValues: [{ fieldId: 'summary', value: 'Help' }] },
        { issueKey: 'SDESK-2', requestTypeId: '10', currentStatus: { status: 'Closed' }, reporter: { displayName: 'B' }, requestFieldValues: [{ fieldId: 'summary', value: 'Fixed' }] },
      ]
    })
  });
  const r = await jsmGetRequests({ requestOwnership: 'OWNED_REQUESTS', limit: 10 }, user);
  const [url] = mockRequestJira.mock.calls[0];
  expect(url).toContain('/rest/servicedeskapi/request');
  expect(url).toContain('requestOwnership=OWNED_REQUESTS');
  expect(url).toContain('limit=10');
  expect(r.isError).toBeFalsy();
  expect(r.content[0].text).toContain('SDESK-1');
  expect(r.content[0].text).toContain('SDESK-2');
});

it('clamps limit to 50 max', async () => {
  mockRequestJira.mockResolvedValueOnce({ ok: true, json: async () => ({ values: [] }) });
  await jsmGetRequests({ limit: 999 }, user);
  expect(mockRequestJira.mock.calls[0][0]).toContain('limit=50');
});

it('returns isError when JSM responds with non-2xx', async () => {
  mockRequestJira.mockResolvedValueOnce({ ok: false, status: 403, json: async () => ({ errorMessage: 'No JSM access' }) });
  const r = await jsmGetRequests({}, user);
  expect(r.isError).toBe(true);
  expect(r.content[0].text).toMatch(/No JSM access/);
});
```

- [ ] **Step 2: Red**

Run: `npx jest tests/tools/jsm/getRequests.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement `src/tools/jsm/getRequests.ts`**

```typescript
import api, { route } from '@forge/api';
import { ToolDefinition, ToolResult } from '../types';
import { UserContext } from '../../auth/userContext';

interface GetRequestsInput {
  requestOwnership?: 'OWNED_REQUESTS' | 'PARTICIPATED_REQUESTS' | 'ALL_REQUESTS';
  status?: 'OPEN_REQUESTS' | 'CLOSED_REQUESTS' | 'ALL_REQUESTS';
  searchTerm?: string;
  limit?: number;
}

export async function jsmGetRequests(input: GetRequestsInput, _user: UserContext): Promise<ToolResult> {
  const limit = Math.min(Math.max(input.limit ?? 25, 1), 50);
  const params = new URLSearchParams({ limit: String(limit) });
  if (input.requestOwnership) params.set('requestOwnership', input.requestOwnership);
  if (input.status) params.set('requestStatus', input.status);
  if (input.searchTerm) params.set('searchTerm', input.searchTerm);

  const res = await api.asApp().requestJira(
    route`/rest/servicedeskapi/request?${params.toString()}` as any
  );
  const data: any = await res.json();
  if (!res.ok) {
    return { isError: true, content: [{ type: 'text', text: `JSM error (HTTP ${res.status}): ${JSON.stringify(data.errorMessage ?? data)}` }] };
  }
  const lines = (data.values ?? []).map((r: any) => {
    const summary = (r.requestFieldValues ?? []).find((f: any) => f.fieldId === 'summary')?.value ?? '(no summary)';
    const status = r.currentStatus?.status ?? '?';
    const reporter = r.reporter?.displayName ?? '?';
    return `${r.issueKey} [${status}] ${summary} — reporter ${reporter}`;
  });
  const text = lines.length === 0 ? 'No service desk requests found.' : lines.join('\n');
  return { content: [{ type: 'text', text }] };
}

export const jsmGetRequestsTool: ToolDefinition = {
  name: 'jsm_get_requests',
  description: 'List Jira Service Management requests. Optional filters: requestOwnership (OWNED_REQUESTS|PARTICIPATED_REQUESTS|ALL_REQUESTS), status (OPEN_REQUESTS|CLOSED_REQUESTS|ALL_REQUESTS), searchTerm, limit (1-50).',
  inputSchema: {
    type: 'object',
    properties: {
      requestOwnership: { type: 'string', enum: ['OWNED_REQUESTS', 'PARTICIPATED_REQUESTS', 'ALL_REQUESTS'] },
      status: { type: 'string', enum: ['OPEN_REQUESTS', 'CLOSED_REQUESTS', 'ALL_REQUESTS'] },
      searchTerm: { type: 'string' },
      limit: { type: 'number' },
    },
  },
  handler: jsmGetRequests,
  requiredPlan: 'standard',
};
```

- [ ] **Step 4: Green**

Run: `npx jest tests/tools/jsm/getRequests.test.ts`
Expected: 3 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/tools/jsm/getRequests.ts tests/tools/jsm/getRequests.test.ts
git commit -m "feat(tools): add jsm_get_requests (standard tier)"
```

---

## Task 4: jsm_get_request_details tool

**Files:**
- Create: `src/tools/jsm/getRequest.ts`
- Test: `tests/tools/jsm/getRequest.test.ts`

- [ ] **Step 1: Write failing test**

Create `tests/tools/jsm/getRequest.test.ts`:

```typescript
import { jsmGetRequest } from '../../../src/tools/jsm/getRequest';

const mockRequestJira = jest.fn();
jest.mock('@forge/api', () => ({
  __esModule: true,
  default: { asApp: () => ({ requestJira: mockRequestJira }) },
  route: (s: TemplateStringsArray, ...v: any[]) => s.reduce((a, x, i) => a + x + (v[i] ?? ''), '')
}));
const user = { id: 'u1', installationId: 'i1', plan: 'standard' as const };
beforeEach(() => mockRequestJira.mockReset());

it('GETs the request + comments and returns a formatted summary', async () => {
  mockRequestJira
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        issueKey: 'SDESK-1',
        currentStatus: { status: 'Open' },
        reporter: { displayName: 'Alice' },
        requestFieldValues: [
          { fieldId: 'summary', value: 'Printer broken' },
          { fieldId: 'description', value: 'Stuck on PC LOAD LETTER' },
        ],
      }),
    })
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        values: [
          { author: { displayName: 'Bob' }, body: 'On it', created: '2026-05-17T10:00:00Z' },
        ],
      }),
    });
  const r = await jsmGetRequest({ issueKey: 'SDESK-1' }, user);
  expect(r.isError).toBeFalsy();
  const text = r.content[0].text;
  expect(text).toContain('SDESK-1');
  expect(text).toContain('Printer broken');
  expect(text).toContain('PC LOAD LETTER');
  expect(text).toContain('Bob');
  expect(text).toContain('On it');
});

it('returns isError when the request lookup fails', async () => {
  mockRequestJira.mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({ errorMessage: 'Not found' }) });
  const r = await jsmGetRequest({ issueKey: 'NOPE-99' }, user);
  expect(r.isError).toBe(true);
});
```

- [ ] **Step 2: Red**

Run: `npx jest tests/tools/jsm/getRequest.test.ts` → FAIL.

- [ ] **Step 3: Implement `src/tools/jsm/getRequest.ts`**

```typescript
import api, { route } from '@forge/api';
import { ToolDefinition, ToolResult } from '../types';
import { UserContext } from '../../auth/userContext';

export async function jsmGetRequest(
  input: { issueKey: string },
  _user: UserContext
): Promise<ToolResult> {
  const reqRes = await api.asApp().requestJira(
    route`/rest/servicedeskapi/request/${input.issueKey}` as any
  );
  if (!reqRes.ok) {
    const data: any = await reqRes.json().catch(() => ({}));
    return { isError: true, content: [{ type: 'text', text: `JSM error (HTTP ${reqRes.status}): ${JSON.stringify(data.errorMessage ?? data)}` }] };
  }
  const r: any = await reqRes.json();
  const summary = (r.requestFieldValues ?? []).find((f: any) => f.fieldId === 'summary')?.value ?? '';
  const description = (r.requestFieldValues ?? []).find((f: any) => f.fieldId === 'description')?.value ?? '';

  const cmtRes = await api.asApp().requestJira(
    route`/rest/servicedeskapi/request/${input.issueKey}/comment?limit=10` as any
  );
  const cmtData: any = cmtRes.ok ? await cmtRes.json() : { values: [] };
  const comments = (cmtData.values ?? []).map((c: any) =>
    `  - [${c.created ?? ''}] ${c.author?.displayName ?? '?'}: ${typeof c.body === 'string' ? c.body : JSON.stringify(c.body)}`
  );

  const text = [
    `${r.issueKey}: ${summary}`,
    `Status: ${r.currentStatus?.status ?? '?'}`,
    `Reporter: ${r.reporter?.displayName ?? '?'}`,
    '',
    'Description:',
    description,
    '',
    `Comments (last ${comments.length}):`,
    ...comments,
  ].join('\n');

  return { content: [{ type: 'text', text }] };
}

export const jsmGetRequestTool: ToolDefinition = {
  name: 'jsm_get_request_details',
  description: 'Fetch full details for a Jira Service Management request by its issue key (e.g. SDESK-123). Returns summary, status, reporter, description, and the last 10 comments.',
  inputSchema: {
    type: 'object',
    properties: { issueKey: { type: 'string' } },
    required: ['issueKey'],
  },
  handler: jsmGetRequest,
  requiredPlan: 'standard',
};
```

- [ ] **Step 4: Green** — both tests pass.

- [ ] **Step 5: Commit**

```bash
git add src/tools/jsm/getRequest.ts tests/tools/jsm/getRequest.test.ts
git commit -m "feat(tools): add jsm_get_request_details (standard tier)"
```

---

## Task 5: jsm_create_request tool

**Files:**
- Create: `src/tools/jsm/createRequest.ts`
- Test: `tests/tools/jsm/createRequest.test.ts`

- [ ] **Step 1: Write failing test**

```typescript
import { jsmCreateRequest } from '../../../src/tools/jsm/createRequest';

const mockRequestJira = jest.fn();
jest.mock('@forge/api', () => ({
  __esModule: true,
  default: { asApp: () => ({ requestJira: mockRequestJira }) },
  route: (s: TemplateStringsArray, ...v: any[]) => s.reduce((a, x, i) => a + x + (v[i] ?? ''), '')
}));
const user = { id: 'u1', installationId: 'i1', plan: 'standard' as const };
beforeEach(() => mockRequestJira.mockReset());

it('POSTs to /rest/servicedeskapi/request with the required fields', async () => {
  mockRequestJira.mockResolvedValueOnce({
    ok: true, status: 201,
    json: async () => ({ issueKey: 'SDESK-9' }),
  });
  const r = await jsmCreateRequest({
    serviceDeskId: '1',
    requestTypeId: '10',
    summary: 'Need access',
    description: 'Please grant',
  }, user);
  const [, init] = mockRequestJira.mock.calls[0];
  const body = JSON.parse(init.body);
  expect(body.serviceDeskId).toBe('1');
  expect(body.requestTypeId).toBe('10');
  expect(body.requestFieldValues.summary).toBe('Need access');
  expect(body.requestFieldValues.description).toBe('Please grant');
  expect(r.content[0].text).toContain('SDESK-9');
});

it('returns isError on non-2xx', async () => {
  mockRequestJira.mockResolvedValueOnce({ ok: false, status: 400, json: async () => ({ errorMessage: 'bad' }) });
  const r = await jsmCreateRequest({ serviceDeskId: '1', requestTypeId: '10', summary: 'x' }, user);
  expect(r.isError).toBe(true);
});
```

- [ ] **Step 2: Red.**

- [ ] **Step 3: Implement `src/tools/jsm/createRequest.ts`**

```typescript
import api, { route } from '@forge/api';
import { ToolDefinition, ToolResult } from '../types';
import { UserContext } from '../../auth/userContext';

interface CreateRequestInput {
  serviceDeskId: string;
  requestTypeId: string;
  summary: string;
  description?: string;
}

export async function jsmCreateRequest(input: CreateRequestInput, _user: UserContext): Promise<ToolResult> {
  const requestFieldValues: Record<string, string> = { summary: input.summary };
  if (input.description) requestFieldValues.description = input.description;

  const res = await api.asApp().requestJira(route`/rest/servicedeskapi/request` as any, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      serviceDeskId: input.serviceDeskId,
      requestTypeId: input.requestTypeId,
      requestFieldValues,
    }),
  });
  const data: any = await res.json();
  if (!res.ok || !data.issueKey) {
    return { isError: true, content: [{ type: 'text', text: `JSM error: ${JSON.stringify(data.errorMessage ?? data)}` }] };
  }
  return { content: [{ type: 'text', text: `Created ${data.issueKey}` }] };
}

export const jsmCreateRequestTool: ToolDefinition = {
  name: 'jsm_create_request',
  description: 'Create a new Jira Service Management request. Requires serviceDeskId, requestTypeId, summary. Optional description.',
  inputSchema: {
    type: 'object',
    properties: {
      serviceDeskId: { type: 'string' },
      requestTypeId: { type: 'string' },
      summary: { type: 'string' },
      description: { type: 'string' },
    },
    required: ['serviceDeskId', 'requestTypeId', 'summary'],
  },
  handler: jsmCreateRequest,
  requiredPlan: 'standard',
};
```

- [ ] **Step 4: Green.** **Step 5: Commit**:

```bash
git add src/tools/jsm/createRequest.ts tests/tools/jsm/createRequest.test.ts
git commit -m "feat(tools): add jsm_create_request (standard tier)"
```

---

## Task 6: jsm_add_comment_to_request tool

**Files:**
- Create: `src/tools/jsm/addComment.ts`
- Test: `tests/tools/jsm/addComment.test.ts`

- [ ] **Step 1: Test**

```typescript
import { jsmAddComment } from '../../../src/tools/jsm/addComment';

const mockRequestJira = jest.fn();
jest.mock('@forge/api', () => ({
  __esModule: true,
  default: { asApp: () => ({ requestJira: mockRequestJira }) },
  route: (s: TemplateStringsArray, ...v: any[]) => s.reduce((a, x, i) => a + x + (v[i] ?? ''), '')
}));
const user = { id: 'u1', installationId: 'i1', plan: 'standard' as const };
beforeEach(() => mockRequestJira.mockReset());

it('POSTs comment and returns the id; defaults to public=true', async () => {
  mockRequestJira.mockResolvedValueOnce({ ok: true, status: 201, json: async () => ({ id: '12345' }) });
  const r = await jsmAddComment({ issueKey: 'SDESK-1', body: 'hello' }, user);
  const [, init] = mockRequestJira.mock.calls[0];
  const sent = JSON.parse(init.body);
  expect(sent.body).toBe('hello');
  expect(sent.public).toBe(true);
  expect(r.content[0].text).toContain('12345');
});

it('rejects empty body without HTTP call', async () => {
  const r = await jsmAddComment({ issueKey: 'SDESK-1', body: '   ' }, user);
  expect(r.isError).toBe(true);
  expect(mockRequestJira).not.toHaveBeenCalled();
});
```

- [ ] **Step 2: Red.**

- [ ] **Step 3: Implement `src/tools/jsm/addComment.ts`**

```typescript
import api, { route } from '@forge/api';
import { ToolDefinition, ToolResult } from '../types';
import { UserContext } from '../../auth/userContext';

export async function jsmAddComment(
  input: { issueKey: string; body: string; isPublic?: boolean },
  _user: UserContext
): Promise<ToolResult> {
  if (!input.body || input.body.trim() === '') {
    return { isError: true, content: [{ type: 'text', text: 'body must not be empty' }] };
  }
  const res = await api.asApp().requestJira(
    route`/rest/servicedeskapi/request/${input.issueKey}/comment` as any,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ body: input.body, public: input.isPublic ?? true }),
    }
  );
  const data: any = await res.json();
  if (!res.ok || !data.id) {
    return { isError: true, content: [{ type: 'text', text: `JSM error: ${JSON.stringify(data)}` }] };
  }
  return { content: [{ type: 'text', text: `Added comment ${data.id} to ${input.issueKey}` }] };
}

export const jsmAddCommentTool: ToolDefinition = {
  name: 'jsm_add_comment_to_request',
  description: 'Add a comment to a Jira Service Management request. Set isPublic=false for internal comments.',
  inputSchema: {
    type: 'object',
    properties: {
      issueKey: { type: 'string' },
      body: { type: 'string' },
      isPublic: { type: 'boolean' },
    },
    required: ['issueKey', 'body'],
  },
  handler: jsmAddComment,
  requiredPlan: 'standard',
};
```

- [ ] **Step 4: Green. Step 5: Commit**

```bash
git add src/tools/jsm/addComment.ts tests/tools/jsm/addComment.test.ts
git commit -m "feat(tools): add jsm_add_comment_to_request (standard tier)"
```

---

## Task 7: Register the 4 JSM tools

**Files:**
- Modify: `src/tools/registry.ts`
- Modify: `tests/tools/registry.test.ts`

- [ ] **Step 1: Update registry test (red)**

Append to `tests/tools/registry.test.ts`:

```typescript
it('exposes the 4 JSM tools to standard tier', async () => {
  const user = { id: 'u', installationId: 'i', plan: 'standard' as const };
  const names = (await getToolsForUser(user)).map(t => t.name);
  for (const w of ['jsm_get_requests', 'jsm_get_request_details', 'jsm_create_request', 'jsm_add_comment_to_request']) {
    expect(names).toContain(w);
  }
});
```

- [ ] **Step 2: Red.**

- [ ] **Step 3: Update `src/tools/registry.ts`**

Add the imports and extend `BUILT_IN_TOOLS`:

```typescript
import { jsmGetRequestsTool } from './jsm/getRequests';
import { jsmGetRequestTool } from './jsm/getRequest';
import { jsmCreateRequestTool } from './jsm/createRequest';
import { jsmAddCommentTool } from './jsm/addComment';

export const BUILT_IN_TOOLS: ToolDefinition[] = [
  jiraSearchTool,
  jiraGetIssueTool,
  jiraCreateIssueTool,
  jiraUpdateIssueTool,
  jiraTransitionIssueTool,
  jiraAddCommentTool,
  confluenceSearchTool,
  confluenceGetPageTool,
  confluenceCreatePageTool,
  jsmGetRequestsTool,
  jsmGetRequestTool,
  jsmCreateRequestTool,
  jsmAddCommentTool,
];
```

(Leave `PLAN_ORDER`, `planAllows`, `getToolsForUser`, `findTool` as they are for now — Task 11 changes their signatures.)

- [ ] **Step 4: Run `npx jest`** — all green (existing + new registry test).

- [ ] **Step 5: Commit**

```bash
git add src/tools/registry.ts tests/tools/registry.test.ts
git commit -m "feat(tools): register jsm tools in built-in registry"
```

---

## Task 8: custom_tools SQL CRUD

**Files:**
- Create: `src/storage/customTools.ts`
- Test: `tests/storage/customTools.test.ts`

- [ ] **Step 1: Write failing test**

```typescript
import {
  createCustomTool, listCustomTools, getCustomToolByName, deleteCustomTool,
  CustomToolRow,
} from '../../src/storage/customTools';
import sql from '@forge/sql';

const execute = jest.fn().mockResolvedValue({ rows: [] });
const bindParams = jest.fn().mockReturnValue({ execute });
(sql.prepare as jest.Mock).mockReturnValue({ bindParams });

beforeEach(() => { execute.mockClear(); bindParams.mockClear(); (sql.prepare as jest.Mock).mockClear(); });

it('createCustomTool INSERTs all fields', async () => {
  await createCustomTool({
    installationId: 'inst-1',
    name: 'my_tool',
    description: 'desc',
    handlerType: 'confluence_page',
    configJson: '{"pageId":"123"}',
    requiredPlan: 'pro',
    createdBy: 'admin@example.com',
  });
  const args = bindParams.mock.calls[0];
  expect(args).toEqual(expect.arrayContaining(['inst-1', 'my_tool', 'desc', 'confluence_page', '{"pageId":"123"}', 'pro', 1, 'admin@example.com']));
});

it('listCustomTools returns only enabled rows for the installation', async () => {
  execute.mockResolvedValueOnce({ rows: [
    { id: '1', installation_id: 'inst-1', name: 't1', description: '', handler_type: 'jira_filter', config_json: '{}', required_plan: 'pro', enabled: 1, created_by: null, created_at: 0 },
  ]});
  const rows = await listCustomTools('inst-1');
  expect(rows).toHaveLength(1);
  expect(rows[0].name).toBe('t1');
  expect(bindParams.mock.calls[0]).toEqual(['inst-1']);
});

it('getCustomToolByName returns null when not found', async () => {
  execute.mockResolvedValueOnce({ rows: [] });
  expect(await getCustomToolByName('inst-1', 'missing')).toBeNull();
});

it('deleteCustomTool runs DELETE by id and installation', async () => {
  await deleteCustomTool('inst-1', 'tool-id');
  expect(bindParams.mock.calls[0]).toEqual(['inst-1', 'tool-id']);
});
```

- [ ] **Step 2: Red.**

- [ ] **Step 3: Implement `src/storage/customTools.ts`**

```typescript
import sql from '@forge/sql';
import { randomUUID } from 'crypto';

export type CustomToolHandlerType = 'confluence_page' | 'jira_filter';

export interface CustomToolRow {
  id: string;
  installation_id: string;
  name: string;
  description: string | null;
  handler_type: CustomToolHandlerType;
  config_json: string;
  required_plan: 'free' | 'standard' | 'pro' | 'enterprise';
  enabled: 0 | 1;
  created_by: string | null;
  created_at: number;
}

export async function createCustomTool(args: {
  installationId: string;
  name: string;
  description?: string;
  handlerType: CustomToolHandlerType;
  configJson: string;
  requiredPlan: 'free' | 'standard' | 'pro' | 'enterprise';
  createdBy?: string;
}): Promise<string> {
  const id = randomUUID();
  const created_at = Date.now();
  await sql.prepare(
    `INSERT INTO custom_tools
       (id, installation_id, name, description, handler_type, config_json, required_plan, enabled, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bindParams(
    id, args.installationId, args.name, args.description ?? null,
    args.handlerType, args.configJson, args.requiredPlan, 1,
    args.createdBy ?? null, created_at
  ).execute();
  return id;
}

export async function listCustomTools(installationId: string): Promise<CustomToolRow[]> {
  const result = await sql.prepare<CustomToolRow>(
    `SELECT id, installation_id, name, description, handler_type, config_json,
            required_plan, enabled, created_by, created_at
     FROM custom_tools
     WHERE installation_id = ? AND enabled = 1
     ORDER BY name`
  ).bindParams(installationId).execute();
  return result.rows as CustomToolRow[];
}

export async function getCustomToolByName(installationId: string, name: string): Promise<CustomToolRow | null> {
  const result = await sql.prepare<CustomToolRow>(
    `SELECT id, installation_id, name, description, handler_type, config_json,
            required_plan, enabled, created_by, created_at
     FROM custom_tools
     WHERE installation_id = ? AND name = ? AND enabled = 1`
  ).bindParams(installationId, name).execute();
  return (result.rows[0] as CustomToolRow) ?? null;
}

export async function deleteCustomTool(installationId: string, id: string): Promise<void> {
  await sql.prepare(
    `DELETE FROM custom_tools WHERE installation_id = ? AND id = ?`
  ).bindParams(installationId, id).execute();
}
```

- [ ] **Step 4: Green. Step 5: Commit**

```bash
git add src/storage/customTools.ts tests/storage/customTools.test.ts
git commit -m "feat(storage): custom_tools CRUD"
```

---

## Task 9: team_profiles SQL CRUD

**Files:**
- Create: `src/storage/teamProfiles.ts`
- Test: `tests/storage/teamProfiles.test.ts`

- [ ] **Step 1: Test**

```typescript
import {
  createTeamProfile, listTeamProfiles, getTeamProfile, deleteTeamProfile,
  setUserTeam,
} from '../../src/storage/teamProfiles';
import sql from '@forge/sql';

const execute = jest.fn().mockResolvedValue({ rows: [] });
const bindParams = jest.fn().mockReturnValue({ execute });
(sql.prepare as jest.Mock).mockReturnValue({ bindParams });

beforeEach(() => { execute.mockClear(); bindParams.mockClear(); (sql.prepare as jest.Mock).mockClear(); });

it('createTeamProfile INSERTs and returns the new id', async () => {
  const id = await createTeamProfile({
    installationId: 'inst-1',
    name: 'Support',
    allowedToolNames: ['jira_search', 'jsm_get_requests'],
  });
  expect(typeof id).toBe('string');
  const args = bindParams.mock.calls[0];
  expect(args).toContain('inst-1');
  expect(args).toContain('Support');
  expect(args).toContain(JSON.stringify(['jira_search', 'jsm_get_requests']));
});

it('getTeamProfile parses allowed_tool_names_json back to an array', async () => {
  execute.mockResolvedValueOnce({ rows: [{
    id: 'team-1', installation_id: 'inst-1', name: 'Support',
    allowed_tool_names_json: '["jira_search"]', created_at: 0,
  }]});
  const t = await getTeamProfile('inst-1', 'team-1');
  expect(t?.allowedToolNames).toEqual(['jira_search']);
});

it('getTeamProfile returns null when no row', async () => {
  execute.mockResolvedValueOnce({ rows: [] });
  expect(await getTeamProfile('inst-1', 'team-nope')).toBeNull();
});

it('setUserTeam updates user_connections.team_id', async () => {
  await setUserTeam('atlassian-acc-123', 'team-1');
  expect(bindParams.mock.calls[0]).toEqual(['team-1', 'atlassian-acc-123']);
});

it('setUserTeam(null) clears the team_id', async () => {
  await setUserTeam('atlassian-acc-123', null);
  expect(bindParams.mock.calls[0]).toEqual([null, 'atlassian-acc-123']);
});
```

- [ ] **Step 2: Red.**

- [ ] **Step 3: Implement `src/storage/teamProfiles.ts`**

```typescript
import sql from '@forge/sql';
import { randomUUID } from 'crypto';

export interface TeamProfile {
  id: string;
  installationId: string;
  name: string;
  allowedToolNames: string[];
  createdAt: number;
}

interface TeamProfileRow {
  id: string;
  installation_id: string;
  name: string;
  allowed_tool_names_json: string | null;
  created_at: number;
}

function rowToProfile(r: TeamProfileRow): TeamProfile {
  let allowed: string[] = [];
  if (r.allowed_tool_names_json) {
    try { allowed = JSON.parse(r.allowed_tool_names_json); } catch { allowed = []; }
  }
  return {
    id: r.id,
    installationId: r.installation_id,
    name: r.name,
    allowedToolNames: allowed,
    createdAt: r.created_at,
  };
}

export async function createTeamProfile(args: {
  installationId: string;
  name: string;
  allowedToolNames: string[];
}): Promise<string> {
  const id = randomUUID();
  await sql.prepare(
    `INSERT INTO team_profiles (id, installation_id, name, allowed_tool_names_json, created_at)
     VALUES (?, ?, ?, ?, ?)`
  ).bindParams(
    id, args.installationId, args.name, JSON.stringify(args.allowedToolNames), Date.now()
  ).execute();
  return id;
}

export async function listTeamProfiles(installationId: string): Promise<TeamProfile[]> {
  const result = await sql.prepare<TeamProfileRow>(
    `SELECT id, installation_id, name, allowed_tool_names_json, created_at
     FROM team_profiles WHERE installation_id = ? ORDER BY name`
  ).bindParams(installationId).execute();
  return (result.rows as TeamProfileRow[]).map(rowToProfile);
}

export async function getTeamProfile(installationId: string, teamId: string): Promise<TeamProfile | null> {
  const result = await sql.prepare<TeamProfileRow>(
    `SELECT id, installation_id, name, allowed_tool_names_json, created_at
     FROM team_profiles WHERE installation_id = ? AND id = ?`
  ).bindParams(installationId, teamId).execute();
  const row = result.rows[0] as TeamProfileRow | undefined;
  return row ? rowToProfile(row) : null;
}

export async function deleteTeamProfile(installationId: string, teamId: string): Promise<void> {
  await sql.prepare(
    `DELETE FROM team_profiles WHERE installation_id = ? AND id = ?`
  ).bindParams(installationId, teamId).execute();
  // Also unset the team on any users in it.
  await sql.prepare(
    `UPDATE user_connections SET team_id = NULL WHERE team_id = ?`
  ).bindParams(teamId).execute();
}

export async function setUserTeam(atlassianId: string, teamId: string | null): Promise<void> {
  await sql.prepare(
    `UPDATE user_connections SET team_id = ? WHERE atlassian_id = ?`
  ).bindParams(teamId, atlassianId).execute();
}
```

- [ ] **Step 4: Green. Step 5: Commit**

```bash
git add src/storage/teamProfiles.ts tests/storage/teamProfiles.test.ts
git commit -m "feat(storage): team_profiles CRUD + user team assignment"
```

---

## Task 10: confluence_page custom-tool handler

**Files:**
- Create: `src/customTools/handlers/confluencePage.ts`
- Test: `tests/customTools/handlers/confluencePage.test.ts`

A `confluence_page` custom tool config is `{ pageId: string }`. The handler fetches the page and returns its rendered body as text. Input args (from the MCP caller) are optional — the page is fixed at config time.

- [ ] **Step 1: Test**

```typescript
import { runConfluencePageTool } from '../../../src/customTools/handlers/confluencePage';

const mockRequestConfluence = jest.fn();
jest.mock('@forge/api', () => ({
  __esModule: true,
  default: { asApp: () => ({ requestConfluence: mockRequestConfluence }) },
  route: (s: TemplateStringsArray, ...v: any[]) => s.reduce((a, x, i) => a + x + (v[i] ?? ''), '')
}));
const user = { id: 'u', installationId: 'i', plan: 'pro' as const };
beforeEach(() => mockRequestConfluence.mockReset());

it('fetches the configured page id and returns its title + body text', async () => {
  mockRequestConfluence.mockResolvedValueOnce({
    ok: true,
    json: async () => ({ id: '42', title: 'Onboarding', body: { storage: { value: '<p>Welcome <strong>aboard</strong></p>' } } }),
  });
  const r = await runConfluencePageTool({ pageId: '42' }, {}, user);
  expect(mockRequestConfluence.mock.calls[0][0]).toContain('/wiki/api/v2/pages/42');
  expect(r.isError).toBeFalsy();
  expect(r.content[0].text).toContain('Onboarding');
  expect(r.content[0].text).toContain('Welcome aboard');
});

it('returns isError on non-2xx', async () => {
  mockRequestConfluence.mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({ errors: [{ title: 'gone' }] }) });
  const r = await runConfluencePageTool({ pageId: '999' }, {}, user);
  expect(r.isError).toBe(true);
});

it('rejects an empty pageId in config without HTTP call', async () => {
  const r = await runConfluencePageTool({ pageId: '' }, {}, user);
  expect(r.isError).toBe(true);
  expect(mockRequestConfluence).not.toHaveBeenCalled();
});
```

- [ ] **Step 2: Red.**

- [ ] **Step 3: Implement `src/customTools/handlers/confluencePage.ts`**

```typescript
import api, { route } from '@forge/api';
import { ToolResult } from '../../tools/types';
import { UserContext } from '../../auth/userContext';
import { stripHtml } from '../../tools/util';

export interface ConfluencePageConfig {
  pageId: string;
}

export async function runConfluencePageTool(
  config: ConfluencePageConfig,
  _input: Record<string, unknown>,
  _user: UserContext
): Promise<ToolResult> {
  if (!config.pageId || config.pageId.trim() === '') {
    return { isError: true, content: [{ type: 'text', text: 'custom tool misconfigured: pageId is empty' }] };
  }
  const res = await api.asApp().requestConfluence(
    route`/wiki/api/v2/pages/${config.pageId}?body-format=storage` as any
  );
  const data: any = await res.json();
  if (!res.ok || !data.id) {
    return { isError: true, content: [{ type: 'text', text: `Confluence error: ${JSON.stringify(data)}` }] };
  }
  const body = data.body?.storage?.value ?? '';
  return { content: [{ type: 'text', text: `# ${data.title}\n\n${stripHtml(body)}` }] };
}
```

- [ ] **Step 4: Green. Step 5: Commit**

```bash
git add src/customTools/handlers/confluencePage.ts tests/customTools/handlers/confluencePage.test.ts
git commit -m "feat(customTools): confluence_page handler"
```

---

## Task 11: jira_filter custom-tool handler

A `jira_filter` custom tool config is `{ filterId: string }`. The handler resolves the filter's JQL and runs it via `/rest/api/3/search`.

**Files:**
- Create: `src/customTools/handlers/jiraFilter.ts`
- Test: `tests/customTools/handlers/jiraFilter.test.ts`

- [ ] **Step 1: Test**

```typescript
import { runJiraFilterTool } from '../../../src/customTools/handlers/jiraFilter';

const mockRequestJira = jest.fn();
jest.mock('@forge/api', () => ({
  __esModule: true,
  default: { asApp: () => ({ requestJira: mockRequestJira }) },
  route: (s: TemplateStringsArray, ...v: any[]) => s.reduce((a, x, i) => a + x + (v[i] ?? ''), '')
}));
const user = { id: 'u', installationId: 'i', plan: 'pro' as const };
beforeEach(() => mockRequestJira.mockReset());

it('resolves the filter id to JQL then runs /search', async () => {
  mockRequestJira
    .mockResolvedValueOnce({ ok: true, json: async () => ({ id: '100', jql: 'assignee = currentUser()' }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ issues: [
      { key: 'PROJ-1', fields: { summary: 'Hello', status: { name: 'Open' } } },
    ]}) });
  const r = await runJiraFilterTool({ filterId: '100' }, {}, user);
  expect(mockRequestJira).toHaveBeenCalledTimes(2);
  expect(mockRequestJira.mock.calls[0][0]).toContain('/rest/api/3/filter/100');
  expect(mockRequestJira.mock.calls[1][0]).toContain('/rest/api/3/search');
  expect(r.content[0].text).toContain('PROJ-1');
  expect(r.content[0].text).toContain('Hello');
});

it('returns isError when the filter id is unknown', async () => {
  mockRequestJira.mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({ errorMessages: ['Filter not found'] }) });
  const r = await runJiraFilterTool({ filterId: '999' }, {}, user);
  expect(r.isError).toBe(true);
  expect(r.content[0].text).toMatch(/Filter not found/);
});
```

- [ ] **Step 2: Red.**

- [ ] **Step 3: Implement `src/customTools/handlers/jiraFilter.ts`**

```typescript
import api, { route } from '@forge/api';
import { ToolResult } from '../../tools/types';
import { UserContext } from '../../auth/userContext';

export interface JiraFilterConfig {
  filterId: string;
}

export async function runJiraFilterTool(
  config: JiraFilterConfig,
  _input: Record<string, unknown>,
  _user: UserContext
): Promise<ToolResult> {
  if (!config.filterId) {
    return { isError: true, content: [{ type: 'text', text: 'custom tool misconfigured: filterId is empty' }] };
  }
  const filterRes = await api.asApp().requestJira(
    route`/rest/api/3/filter/${config.filterId}` as any
  );
  if (!filterRes.ok) {
    const data: any = await filterRes.json().catch(() => ({}));
    return { isError: true, content: [{ type: 'text', text: `Jira error: ${JSON.stringify(data.errorMessages ?? data)}` }] };
  }
  const filter: any = await filterRes.json();
  const jql: string = filter.jql ?? '';

  const params = new URLSearchParams({ jql, maxResults: '20', fields: 'summary,status' });
  const searchRes = await api.asApp().requestJira(
    route`/rest/api/3/search?${params.toString()}` as any
  );
  const searchData: any = await searchRes.json();
  if (!searchRes.ok) {
    return { isError: true, content: [{ type: 'text', text: `Jira search error: ${JSON.stringify(searchData)}` }] };
  }
  const lines = (searchData.issues ?? []).map((i: any) =>
    `${i.key} [${i.fields?.status?.name ?? '?'}] ${i.fields?.summary ?? ''}`
  );
  const text = lines.length === 0 ? 'No issues match this filter.' : lines.join('\n');
  return { content: [{ type: 'text', text }] };
}
```

- [ ] **Step 4: Green. Step 5: Commit**

```bash
git add src/customTools/handlers/jiraFilter.ts tests/customTools/handlers/jiraFilter.test.ts
git commit -m "feat(customTools): jira_filter handler"
```

---

## Task 12: Custom-tool registry (load + map row → ToolDefinition)

**Files:**
- Create: `src/customTools/types.ts`
- Create: `src/customTools/registry.ts`
- Test: `tests/customTools/registry.test.ts`

- [ ] **Step 1: Create types**

`src/customTools/types.ts`:

```typescript
export type CustomToolHandlerType = 'confluence_page' | 'jira_filter';

export interface CustomToolDefinitionView {
  name: string;
  description: string | null;
  handlerType: CustomToolHandlerType;
  requiredPlan: 'free' | 'standard' | 'pro' | 'enterprise';
}
```

- [ ] **Step 2: Test for registry**

```typescript
import { loadCustomTools, loadCustomTool, rowToToolDefinition } from '../../src/customTools/registry';
import * as storage from '../../src/storage/customTools';

jest.mock('../../src/storage/customTools');
const mockListCustomTools = storage.listCustomTools as jest.Mock;
const mockGetCustomToolByName = storage.getCustomToolByName as jest.Mock;

beforeEach(() => jest.clearAllMocks());

it('loadCustomTools maps SQL rows to ToolDefinitions and dispatches by handler_type', async () => {
  mockListCustomTools.mockResolvedValueOnce([
    {
      id: '1', installation_id: 'i', name: 'onboarding_doc', description: 'd',
      handler_type: 'confluence_page', config_json: JSON.stringify({ pageId: '42' }),
      required_plan: 'pro', enabled: 1, created_by: null, created_at: 0,
    },
  ]);
  const tools = await loadCustomTools('i');
  expect(tools).toHaveLength(1);
  expect(tools[0].name).toBe('onboarding_doc');
  expect(tools[0].requiredPlan).toBe('pro');
  expect(typeof tools[0].handler).toBe('function');
});

it('loadCustomTool returns undefined when not found', async () => {
  mockGetCustomToolByName.mockResolvedValueOnce(null);
  expect(await loadCustomTool('i', 'missing')).toBeUndefined();
});

it('rowToToolDefinition throws on invalid JSON config', () => {
  const bad = {
    id: '1', installation_id: 'i', name: 't', description: null,
    handler_type: 'confluence_page' as const, config_json: 'not json',
    required_plan: 'pro' as const, enabled: 1 as const, created_by: null, created_at: 0,
  };
  expect(() => rowToToolDefinition(bad)).toThrow(/config_json/i);
});

it('rowToToolDefinition rejects unknown handler types', () => {
  const bad = {
    id: '1', installation_id: 'i', name: 't', description: null,
    handler_type: 'bogus' as any, config_json: '{}',
    required_plan: 'pro' as const, enabled: 1 as const, created_by: null, created_at: 0,
  };
  expect(() => rowToToolDefinition(bad)).toThrow(/unknown handler type/i);
});
```

- [ ] **Step 3: Red.**

- [ ] **Step 4: Implement `src/customTools/registry.ts`**

```typescript
import { ToolDefinition, ToolResult } from '../tools/types';
import { UserContext } from '../auth/userContext';
import { CustomToolRow, listCustomTools as sqlList, getCustomToolByName as sqlGet } from '../storage/customTools';
import { runConfluencePageTool, ConfluencePageConfig } from './handlers/confluencePage';
import { runJiraFilterTool, JiraFilterConfig } from './handlers/jiraFilter';

export function rowToToolDefinition(row: CustomToolRow): ToolDefinition {
  let config: unknown;
  try {
    config = JSON.parse(row.config_json);
  } catch (e) {
    throw new Error(`custom tool '${row.name}' has invalid config_json`);
  }

  let handler: (input: any, user: UserContext) => Promise<ToolResult>;
  switch (row.handler_type) {
    case 'confluence_page':
      handler = (input, user) => runConfluencePageTool(config as ConfluencePageConfig, input ?? {}, user);
      break;
    case 'jira_filter':
      handler = (input, user) => runJiraFilterTool(config as JiraFilterConfig, input ?? {}, user);
      break;
    default:
      throw new Error(`unknown handler type for custom tool '${row.name}': ${row.handler_type}`);
  }

  return {
    name: row.name,
    description: row.description ?? `Custom tool: ${row.name}`,
    inputSchema: { type: 'object', properties: {} },
    handler,
    requiredPlan: row.required_plan,
  };
}

export async function loadCustomTools(installationId: string): Promise<ToolDefinition[]> {
  const rows = await sqlList(installationId);
  return rows
    .map(r => { try { return rowToToolDefinition(r); } catch { return null; } })
    .filter((t): t is ToolDefinition => t !== null);
}

export async function loadCustomTool(installationId: string, name: string): Promise<ToolDefinition | undefined> {
  const row = await sqlGet(installationId, name);
  if (!row) return undefined;
  try { return rowToToolDefinition(row); } catch { return undefined; }
}
```

- [ ] **Step 5: Green. Step 6: Commit**

```bash
git add src/customTools/types.ts src/customTools/registry.ts tests/customTools/registry.test.ts
git commit -m "feat(customTools): registry that maps SQL rows to ToolDefinitions"
```

---

## Task 13: Merge custom tools + team-profile filtering into `getToolsForUser`; make `findTool` async

**Files:**
- Modify: `src/tools/registry.ts`
- Modify: `src/auth/userContext.ts`
- Modify: `src/webtrigger/mcpEndpoint.ts`
- Modify: `tests/tools/registry.test.ts`
- Modify: `tests/webtrigger/mcpEndpoint.test.ts`

**Why this combined task:** the registry signature changes (async `findTool`, new `installationId` arg) ripple into the endpoint and its tests. Bundle them so the tree compiles between commits.

- [ ] **Step 1: Extend `UserContext`**

In `src/auth/userContext.ts`, change the `UserContext` interface and the `resolveUserFromToken` return value to include `teamId`:

```typescript
export interface UserContext {
  id: string;
  installationId: string;
  plan: PlanTier;
  teamId: string | null;
}
```

Update `resolveUserFromToken` — after fetching the connection record, also fetch the team_id. Simplest approach: add a SELECT inside `resolveUserFromToken` that calls a new `findUserConnectionByAtlassianId` (already exists in `userConnections.ts`) and uses its `team_id`:

```typescript
import { findUserConnectionByAtlassianId } from '../storage/userConnections';

export async function resolveUserFromToken(
  token: string,
  secret: string
): Promise<UserContext | null> {
  const payload = verifyToken(token, secret);
  if (!payload) return null;

  const record = await kvs.get<{ active: boolean }>(`user_token:${hashToken(token)}`);
  if (!record || !record.active) return null;

  const installationPlan = await getCachedPlan(payload.installationId);

  // Resolve teamId from the connection row (added in T2)
  const conn = await findUserConnectionByAtlassianId(payload.userId);
  const teamId = (conn?.team_id ?? null) as string | null;

  return {
    id: payload.userId,
    installationId: payload.installationId,
    plan: installationPlan ?? payload.plan,
    teamId,
  };
}
```

Update `src/storage/schema.ts` `UserConnectionRow` to include the existing `team_id: string | null` field (the W1-W2 type already had it — confirm and adjust if needed).

- [ ] **Step 2: Update registry**

Rewrite `src/tools/registry.ts`:

```typescript
import { ToolDefinition } from './types';
import { UserContext } from '../auth/userContext';
import { jiraSearchTool } from './jira/search';
import { jiraGetIssueTool } from './jira/getIssue';
import { jiraCreateIssueTool } from './jira/createIssue';
import { jiraUpdateIssueTool } from './jira/updateIssue';
import { jiraTransitionIssueTool } from './jira/transitionIssue';
import { jiraAddCommentTool } from './jira/addComment';
import { confluenceSearchTool } from './confluence/search';
import { confluenceGetPageTool } from './confluence/getPage';
import { confluenceCreatePageTool } from './confluence/createPage';
import { jsmGetRequestsTool } from './jsm/getRequests';
import { jsmGetRequestTool } from './jsm/getRequest';
import { jsmCreateRequestTool } from './jsm/createRequest';
import { jsmAddCommentTool } from './jsm/addComment';
import { loadCustomTools, loadCustomTool } from '../customTools/registry';
import { getTeamProfile } from '../storage/teamProfiles';

export const BUILT_IN_TOOLS: ToolDefinition[] = [
  jiraSearchTool, jiraGetIssueTool, jiraCreateIssueTool, jiraUpdateIssueTool,
  jiraTransitionIssueTool, jiraAddCommentTool,
  confluenceSearchTool, confluenceGetPageTool, confluenceCreatePageTool,
  jsmGetRequestsTool, jsmGetRequestTool, jsmCreateRequestTool, jsmAddCommentTool,
];

const PLAN_ORDER = ['free', 'standard', 'pro', 'enterprise'];

function planAllows(userPlan: string, requiredPlan: string): boolean {
  return PLAN_ORDER.indexOf(userPlan) >= PLAN_ORDER.indexOf(requiredPlan);
}

export async function getToolsForUser(user: UserContext): Promise<ToolDefinition[]> {
  const builtIn = BUILT_IN_TOOLS.filter(t => planAllows(user.plan, t.requiredPlan));

  let custom: ToolDefinition[] = [];
  if (planAllows(user.plan, 'pro')) {
    custom = (await loadCustomTools(user.installationId))
      .filter(t => planAllows(user.plan, t.requiredPlan));
  }

  const merged = [...builtIn, ...custom];

  if (user.teamId) {
    const team = await getTeamProfile(user.installationId, user.teamId);
    if (team && team.allowedToolNames.length > 0) {
      return merged.filter(t => team.allowedToolNames.includes(t.name));
    }
  }
  return merged;
}

export async function findTool(installationId: string, name: string): Promise<ToolDefinition | undefined> {
  const builtIn = BUILT_IN_TOOLS.find(t => t.name === name);
  if (builtIn) return builtIn;
  return await loadCustomTool(installationId, name);
}
```

- [ ] **Step 3: Update endpoint**

In `src/webtrigger/mcpEndpoint.ts`, change the `findTool(name)` call inside `tools/call` to `await findTool(user.installationId, name)`. (One line change.)

- [ ] **Step 4: Update existing tests for the new shapes**

a. Every test that constructs a `UserContext` literal (e.g. `{ id: 'u1', installationId: 'i1', plan: 'standard' }`) must add `teamId: null`. This affects every JSM / write-tool / custom-tool test in this plan AND the existing W3 test files. Add `teamId: null` to all.

b. `tests/tools/registry.test.ts` — the new tests must pass `teamId: null` in the user fixture. Also add a new test:

```typescript
it('team profile filters merged tools down to the allowed list', async () => {
  jest.doMock('../../src/storage/teamProfiles', () => ({
    getTeamProfile: jest.fn().mockResolvedValue({
      id: 'team-1', installationId: 'i', name: 'Support',
      allowedToolNames: ['jira_search'], createdAt: 0,
    }),
  }));
  // Re-import after the mock to pick it up. Or use jest.resetModules + dynamic require.
  jest.resetModules();
  const { getToolsForUser } = require('../../src/tools/registry');
  const user = { id: 'u', installationId: 'i', plan: 'pro' as const, teamId: 'team-1' };
  const tools = await getToolsForUser(user);
  expect(tools.map((t: any) => t.name)).toEqual(['jira_search']);
});
```

c. `tests/webtrigger/mcpEndpoint.test.ts` — every kvs.get mock chain needs an extra `.mockResolvedValueOnce(null)` for the new `findUserConnectionByAtlassianId` SELECT call (which goes to SQL, not KVS — actually only if your mock surface wraps SQL too; the SQL mock returns `{ rows: [] }` by default so this likely doesn't need changes, but verify by running and fixing failures one at a time).

- [ ] **Step 5: Build + test**

```bash
npm run build 2>&1 | tail -10
npx jest --silent 2>&1 | tail -8
```
Expected: build passes, all tests pass. Fix `UserContext` literals one missing `teamId` at a time until green.

- [ ] **Step 6: Commit**

```bash
git add src/auth/userContext.ts src/tools/registry.ts src/webtrigger/mcpEndpoint.ts tests/
git commit -m "feat(registry): merge custom tools + team-profile filter; findTool is async"
```

---

## Task 14: Admin resolvers for custom tools + team profiles

**Files:**
- Modify: `src/resolvers/index.ts`

**No tests** — these are thin wrappers over the SQL helpers already covered by their own tests. Adding more would be tautological.

- [ ] **Step 1: Add the 8 new resolvers**

Append to `src/resolvers/index.ts` (before `export const handler = …`):

```typescript
import {
  createCustomTool, listCustomTools, deleteCustomTool,
} from '../storage/customTools';
import {
  createTeamProfile, listTeamProfiles, deleteTeamProfile, setUserTeam,
} from '../storage/teamProfiles';

function requireInstallationId(context: any): string {
  const ari = context.installContext;
  if (typeof ari !== 'string' || !ari.startsWith('ari:cloud:jira::site/')) {
    throw new Error('Cannot resolve installation context');
  }
  return ari.replace('ari:cloud:jira::site/', '');
}

resolver.define('listCustomTools', async ({ context }) => {
  await requireAdmin();
  return await listCustomTools(requireInstallationId(context));
});

resolver.define('createCustomTool', async ({ payload, context }) => {
  await requireAdmin();
  const p = payload as {
    name: string; description?: string;
    handlerType: 'confluence_page' | 'jira_filter';
    config: Record<string, unknown>;
    requiredPlan?: 'free' | 'standard' | 'pro' | 'enterprise';
  };
  if (!/^[a-z][a-z0-9_]{2,63}$/.test(p.name)) {
    throw new Error('name must be 3-64 chars: lowercase, digits, underscore; start with a letter');
  }
  const id = await createCustomTool({
    installationId: requireInstallationId(context),
    name: p.name,
    description: p.description,
    handlerType: p.handlerType,
    configJson: JSON.stringify(p.config ?? {}),
    requiredPlan: p.requiredPlan ?? 'pro',
  });
  return { id };
});

resolver.define('deleteCustomTool', async ({ payload, context }) => {
  await requireAdmin();
  const { id } = payload as { id: string };
  await deleteCustomTool(requireInstallationId(context), id);
  return { ok: true };
});

resolver.define('listTeamProfiles', async ({ context }) => {
  await requireAdmin();
  return await listTeamProfiles(requireInstallationId(context));
});

resolver.define('createTeamProfile', async ({ payload, context }) => {
  await requireAdmin();
  const { name, allowedToolNames } = payload as { name: string; allowedToolNames: string[] };
  if (!name || name.length > 128) throw new Error('name required (≤128 chars)');
  const id = await createTeamProfile({
    installationId: requireInstallationId(context),
    name,
    allowedToolNames: Array.isArray(allowedToolNames) ? allowedToolNames : [],
  });
  return { id };
});

resolver.define('deleteTeamProfile', async ({ payload, context }) => {
  await requireAdmin();
  const { id } = payload as { id: string };
  await deleteTeamProfile(requireInstallationId(context), id);
  return { ok: true };
});

resolver.define('assignUserToTeam', async ({ payload }) => {
  await requireAdmin();
  const { atlassianId, teamId } = payload as { atlassianId: string; teamId: string | null };
  await setUserTeam(atlassianId, teamId);
  return { ok: true };
});
```

- [ ] **Step 2: Type-check**

```bash
npm run build 2>&1 | tail -10
```

- [ ] **Step 3: Commit**

```bash
git add src/resolvers/index.ts
git commit -m "feat(resolvers): custom tool + team profile admin endpoints"
```

---

## Task 15: Admin UI — Custom Tools tab (Pro tier)

**Files:**
- Modify: `src/ui/admin-page.tsx`

- [ ] **Step 1: Add the tab**

Inside `admin-page.tsx`, between the existing "Connect User" and "Billing" tabs, add a new `<Tab>Custom Tools</Tab>` + matching `<TabPanel>` rendering a new `CustomToolsTab` component. Update the `selected` index bookkeeping accordingly (tabs become 5).

- [ ] **Step 2: Implement `CustomToolsTab`**

```tsx
function CustomToolsTab() {
  const ctx = useProductContext();
  const [tools, setTools] = useState<any[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  // Create form state
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [handlerType, setHandlerType] = useState<'confluence_page' | 'jira_filter'>('confluence_page');
  const [pageId, setPageId] = useState('');
  const [filterId, setFilterId] = useState('');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    invoke<any[]>('listCustomTools').then(setTools).catch(e => setErr(String(e?.message ?? e)));
  }, [refreshKey]);

  async function create() {
    setCreating(true); setErr(null);
    try {
      const config = handlerType === 'confluence_page' ? { pageId } : { filterId };
      await invoke('createCustomTool', { name, description, handlerType, config });
      setName(''); setDescription(''); setPageId(''); setFilterId('');
      setRefreshKey(k => k + 1);
    } catch (e: any) { setErr(String(e?.message ?? e)); }
    finally { setCreating(false); }
  }

  async function remove(id: string) {
    try { await invoke('deleteCustomTool', { id }); setRefreshKey(k => k + 1); }
    catch (e: any) { setErr(String(e?.message ?? e)); }
  }

  return (
    <Stack space="space.300">
      <Heading size="medium">Custom tools</Heading>
      <SectionMessage appearance="discovery" title="Define your own MCP tools">
        <Text>Custom tools let admins expose specific Confluence pages or saved Jira filters as named MCP tools. Available on Pro plan.</Text>
      </SectionMessage>

      {err && <SectionMessage appearance="error" title="Failed"><Text>{err}</Text></SectionMessage>}

      <Heading size="small">Create a tool</Heading>
      <Stack space="space.100">
        <Inline space="space.100">
          <Box xcss={{ width: '240px' }}>
            <Label labelFor="ct-name">Tool name</Label>
            <Textfield id="ct-name" placeholder="my_runbook" value={name} onChange={(e: any) => setName(e.target.value)} />
          </Box>
          <Box xcss={{ width: '320px' }}>
            <Label labelFor="ct-desc">Description</Label>
            <Textfield id="ct-desc" placeholder="What does this tool return?" value={description} onChange={(e: any) => setDescription(e.target.value)} />
          </Box>
        </Inline>
        <Inline space="space.100">
          <Box>
            <Label labelFor="ct-type">Handler type</Label>
            <Select
              id="ct-type"
              options={[
                { label: 'Confluence page', value: 'confluence_page' },
                { label: 'Jira filter',     value: 'jira_filter' },
              ]}
              value={{ label: handlerType === 'confluence_page' ? 'Confluence page' : 'Jira filter', value: handlerType }}
              onChange={(opt: any) => setHandlerType(opt.value)}
            />
          </Box>
          {handlerType === 'confluence_page' ? (
            <Box xcss={{ width: '240px' }}>
              <Label labelFor="ct-page">Page id</Label>
              <Textfield id="ct-page" placeholder="123456" value={pageId} onChange={(e: any) => setPageId(e.target.value)} />
            </Box>
          ) : (
            <Box xcss={{ width: '240px' }}>
              <Label labelFor="ct-filter">Filter id</Label>
              <Textfield id="ct-filter" placeholder="10101" value={filterId} onChange={(e: any) => setFilterId(e.target.value)} />
            </Box>
          )}
        </Inline>
        <Inline>
          <LoadingButton
            appearance="primary"
            isLoading={creating}
            isDisabled={!name || (handlerType === 'confluence_page' ? !pageId : !filterId)}
            onClick={create}
          >
            Create tool
          </LoadingButton>
        </Inline>
      </Stack>

      <Heading size="small">Existing tools</Heading>
      {tools === null
        ? <Spinner />
        : tools.length === 0
          ? <Text>No custom tools yet.</Text>
          : <DynamicTable
              head={{ cells: [
                { key: 'name', content: 'Name', isSortable: true },
                { key: 'type', content: 'Type' },
                { key: 'desc', content: 'Description' },
                { key: 'action', content: '' },
              ]}}
              rows={tools.map((t: any) => ({
                key: t.id,
                cells: [
                  { key: 'name', content: <Code>{t.name}</Code> },
                  { key: 'type', content: t.handler_type },
                  { key: 'desc', content: t.description ?? '—' },
                  { key: 'action', content: <Button onClick={() => remove(t.id)}>Delete</Button> },
                ],
              }))}
            />
      }
    </Stack>
  );
}
```

Add `Select`, `Label` to the existing `@forge/react` import at the top of the file. If `Select` isn't exported under that name, check `node_modules/@forge/react/out/types/index.d.ts` and use the actual component (likely also `Select`).

Update the parent `AdminPage` to include the new tab:

```tsx
<TabList>
  <Tab>Dashboard</Tab>
  <Tab>Connect User</Tab>
  <Tab>Custom Tools</Tab>
  <Tab>Team Profiles</Tab>
  <Tab>Billing</Tab>
</TabList>
<TabPanel><DashboardTab onConnect={() => setSelected(1)} /></TabPanel>
<TabPanel><ConnectUserTab /></TabPanel>
<TabPanel><CustomToolsTab /></TabPanel>
<TabPanel><TeamProfilesTab /></TabPanel>
<TabPanel><BillingTab /></TabPanel>
```

(`TeamProfilesTab` is implemented in Task 16.)

- [ ] **Step 3: Plan-tier gate (UI)**

Wrap the `CustomToolsTab` body in:

```tsx
const ctx = useProductContext();
const plan = (ctx?.license?.active ? 'standard' : 'free'); // best-effort until license refactor
if (plan !== 'pro' && plan !== 'enterprise') {
  return <SectionMessage appearance="warning" title="Pro plan required">
    <Text>Custom tools are available on the Pro plan. Upgrade in the Billing tab.</Text>
  </SectionMessage>;
}
```

(Note: this is a best-effort UI gate — the resolver re-enforces `requireAdmin` and the MCP endpoint re-checks `requiredPlan` per call.)

- [ ] **Step 4: Build + deploy**

```bash
npm run build 2>&1 | tail -10
```

- [ ] **Step 5: Commit**

```bash
git add src/ui/admin-page.tsx
git commit -m "feat(ui): custom tools admin tab"
```

---

## Task 16: Admin UI — Team Profiles tab

**Files:**
- Modify: `src/ui/admin-page.tsx`

- [ ] **Step 1: Implement `TeamProfilesTab`**

In `admin-page.tsx`, add:

```tsx
function TeamProfilesTab() {
  const [teams, setTeams] = useState<any[] | null>(null);
  const [users, setUsers] = useState<any[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  // New-team state
  const [newName, setNewName] = useState('');
  const [allowed, setAllowed] = useState<Record<string, boolean>>({});
  const [creating, setCreating] = useState(false);

  // All tool names for the checkbox list (build-in only — custom tools can also be referenced but are optional)
  const TOOL_OPTIONS = [
    'jira_search', 'jira_get_issue', 'jira_create_issue', 'jira_update_issue',
    'jira_transition_issue', 'jira_add_comment',
    'confluence_search', 'confluence_get_page', 'confluence_create_page',
    'jsm_get_requests', 'jsm_get_request_details', 'jsm_create_request', 'jsm_add_comment_to_request',
  ];

  useEffect(() => {
    Promise.all([
      invoke<any[]>('listTeamProfiles'),
      invoke<any[]>('listConnections'),
    ]).then(([t, u]) => { setTeams(t); setUsers(u); }).catch(e => setErr(String(e?.message ?? e)));
  }, [refreshKey]);

  async function create() {
    setCreating(true); setErr(null);
    try {
      const allowedToolNames = TOOL_OPTIONS.filter(n => allowed[n]);
      await invoke('createTeamProfile', { name: newName, allowedToolNames });
      setNewName(''); setAllowed({});
      setRefreshKey(k => k + 1);
    } catch (e: any) { setErr(String(e?.message ?? e)); }
    finally { setCreating(false); }
  }

  async function remove(id: string) {
    try { await invoke('deleteTeamProfile', { id }); setRefreshKey(k => k + 1); }
    catch (e: any) { setErr(String(e?.message ?? e)); }
  }

  async function assignUser(atlassianId: string, teamId: string | null) {
    try { await invoke('assignUserToTeam', { atlassianId, teamId }); setRefreshKey(k => k + 1); }
    catch (e: any) { setErr(String(e?.message ?? e)); }
  }

  return (
    <Stack space="space.300">
      <Heading size="medium">Team profiles</Heading>
      <SectionMessage appearance="discovery" title="Scope what each team can see">
        <Text>A team profile picks which tools its members can see in their MCP client. Members with no team see everything their plan allows.</Text>
      </SectionMessage>

      {err && <SectionMessage appearance="error" title="Failed"><Text>{err}</Text></SectionMessage>}

      <Heading size="small">Create a team</Heading>
      <Stack space="space.100">
        <Box xcss={{ width: '320px' }}>
          <Label labelFor="tp-name">Team name</Label>
          <Textfield id="tp-name" placeholder="Support engineers" value={newName} onChange={(e: any) => setNewName(e.target.value)} />
        </Box>
        <Text>Allowed tools:</Text>
        <Inline shouldWrap space="space.100">
          {TOOL_OPTIONS.map(n => (
            <Checkbox
              key={n}
              label={n}
              isChecked={!!allowed[n]}
              onChange={(e: any) => setAllowed(prev => ({ ...prev, [n]: e.target.checked }))}
            />
          ))}
        </Inline>
        <Inline>
          <LoadingButton
            appearance="primary"
            isLoading={creating}
            isDisabled={!newName}
            onClick={create}
          >Create team</LoadingButton>
        </Inline>
      </Stack>

      <Heading size="small">Existing teams</Heading>
      {teams === null
        ? <Spinner />
        : teams.length === 0
          ? <Text>No teams yet.</Text>
          : <DynamicTable
              head={{ cells: [
                { key: 'name', content: 'Name', isSortable: true },
                { key: 'tools', content: 'Allowed tools' },
                { key: 'action', content: '' },
              ]}}
              rows={teams.map((t: any) => ({
                key: t.id,
                cells: [
                  { key: 'name', content: t.name },
                  { key: 'tools', content: (t.allowedToolNames ?? []).join(', ') },
                  { key: 'action', content: <Button onClick={() => remove(t.id)}>Delete</Button> },
                ],
              }))}
            />
      }

      <Heading size="small">Assign users to a team</Heading>
      {users === null
        ? <Spinner />
        : users.length === 0
          ? <Text>No users connected yet.</Text>
          : <DynamicTable
              head={{ cells: [
                { key: 'user', content: 'User' },
                { key: 'team', content: 'Team' },
              ]}}
              rows={users.map((u: any) => ({
                key: u.id,
                cells: [
                  { key: 'user', content: u.display_name ?? u.atlassian_id },
                  { key: 'team', content: (
                    <Select
                      options={[{ label: '— none —', value: '' }, ...(teams ?? []).map((t: any) => ({ label: t.name, value: t.id }))]}
                      value={{ label: (teams ?? []).find((t: any) => t.id === u.team_id)?.name ?? '— none —', value: u.team_id ?? '' }}
                      onChange={(opt: any) => assignUser(u.atlassian_id, opt.value || null)}
                    />
                  )},
                ],
              }))}
            />
      }
    </Stack>
  );
}
```

Add `Checkbox` to the `@forge/react` import. If the actual component name differs, adjust per `node_modules/@forge/react/out/types/`.

- [ ] **Step 2: Plan-tier gate** — same shape as Custom Tools tab (Pro required).

- [ ] **Step 3: Update `listConnections` resolver to surface team_id**

In `src/resolvers/index.ts`, the existing `listConnections` returns `listPublicUserConnections()`. Update `listPublicUserConnections` in `src/storage/userConnections.ts` to include `team_id` in the SELECT and in `PublicUserConnection` type. (One line in each — extend the existing SELECT and interface.)

- [ ] **Step 4: Build**

```bash
npm run build 2>&1 | tail -10
npx jest --silent 2>&1 | tail -5
```

- [ ] **Step 5: Commit**

```bash
git add src/ui/admin-page.tsx src/resolvers/index.ts src/storage/userConnections.ts src/storage/schema.ts
git commit -m "feat(ui): team profiles admin tab + user team assignment"
```

---

## Task 17: Production deploy + smoke

Human-gated.

- [ ] **Step 1: Final test run**

```bash
npx jest --silent 2>&1 | tail -5
```
Expected: ~125+ tests pass (W3's 104 + ~21 new from JSM, custom tools, team profiles).

- [ ] **Step 2: Deploy**

```bash
npx forge deploy --environment production --non-interactive 2>&1 | tail -15
```

- [ ] **Step 3: Reinstall (only needed if scopes changed, which they did in T1)**

```bash
npx forge install --upgrade --site apoorvaverma.atlassian.net --product jira --environment production --non-interactive 2>&1 | tail -10
npx forge install --upgrade --site apoorvaverma.atlassian.net --product confluence --environment production --non-interactive 2>&1 | tail -10
```

(Atlassian will email-prompt the site admin to accept the new JSM scopes.)

- [ ] **Step 4: Smoke test in browser**

Open the AtlasAI admin page → confirm 5 tabs render → create a custom tool pointing at a Confluence page id → create a team profile → assign a user to it → reconnect that user → in Claude Desktop, call `tools/list` and verify only the team's allowed tools (plus the custom tool) appear.

- [ ] **Step 5: Merge + tag**

```bash
git checkout master
git merge --no-ff week4-implementation -m "Merge branch 'week4-implementation' — JSM tools, custom tool engine, team profiles"
git tag -a v0.4.0-week4-merged -m "Week 4 complete: 4 JSM tools, custom-tool engine (confluence_page + jira_filter handlers), team profiles."
```

---

## Self-Review Notes

- **Spec coverage:**
  - 4 JSM tools → Tasks 3–6, registered in Task 7
  - Custom-tool engine (schema, CRUD, handlers, registry) → Tasks 2, 8, 10–12
  - Team profiles + permission scoping → Tasks 2, 9, 13
  - Admin UI tabs → Tasks 15–16
  - Resolvers → Task 14
  - Manifest scopes → Task 1
- **Tier consistency:** JSM tools = `standard`; custom tools and team profiles = `pro` (enforced at SQL default, resolver guard, UI plan gate, and MCP endpoint via the existing `tools/call` plan check from W3 T13).
- **Type consistency:** `UserContext` adds `teamId: string | null` (Task 13) — every UserContext literal in tests must be updated. `findTool` becomes async with `installationId` parameter (Task 13) — the MCP endpoint already awaits handler calls, so adding one more await is a one-line touch.
- **Webhook custom-tool handler intentionally deferred** (out of scope, mentioned in header).
- **TDD**: 8 tasks have dedicated test files (T3–T6, T8, T9, T10, T11, T12). UI tabs (T15, T16) and resolver wiring (T14) intentionally skip tests — the admin UI has no test harness yet and the resolvers are thin wrappers over already-tested SQL helpers.
- **Frequent commits**: 17 tasks, 17+ commits, one logical change each.
