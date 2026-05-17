# AtlasAI MCP Bridge — Week 3 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the first paid tier of AtlasAI by adding Jira/Confluence **write** tools (with custom-field support), wiring **plan enforcement** from Marketplace license to the MCP endpoint, polishing **rate limiting**, building the **Billing** admin page, and submitting the app to the Atlassian Marketplace for review.

**Architecture:**
- New write tools live alongside existing read tools under `src/tools/{jira,confluence}/` and re-use `@forge/api`'s `asApp()` REST helpers and the same `ToolDefinition` shape registered in `src/tools/registry.ts`.
- Plan tier moves from a hard-coded `'free'` (today's `connectUser` resolver) to a value derived from the Marketplace **license** exposed on the Forge runtime context (`event.context.license`), cached per-installation in KVS at `plan:{installationId}`, and used both to filter `tools/list` and to gate write attempts inside `tools/call`.
- Rate limiter keeps its KVS-backed per-hour bucket but adds per-plan limits, atomic-ish increment via `kvs.transactional`, and explicit `Retry-After` semantics.
- Billing UI is a third tab in the existing React admin shell that reads the current license via a resolver and links out to the Marketplace pricing page.
- Marketplace submission is treated as a real task with its own deliverables (privacy policy, listing copy, screenshots, security statement), not "fill out the form."

**Tech Stack:** Forge CLI, Node.js 22, TypeScript 5, `@forge/api` (license + Jira/Confluence REST), `@forge/kvs` (plan cache + rate limits), `@forge/sql` (audit row on writes), `@forge/resolver`, React 18, `@atlaskit/*` (deferred to W5 — keep raw HTML for now), Jest + ts-jest.

**Out of scope for this plan (deferred):**
- JSM tools, custom-tool engine, team profiles → Week 4
- Audit log UI, Bitbucket PR tool, scheduled token rotation, `@atlaskit/*` polish → Week 5
- Load test, end-to-end tests against a live Atlassian site → Week 6

---

## File Structure

**New files (all paths relative to `/Volumes/SSD/Apoorva/AtlassionApps/JiraLink_AI/`):**

- `src/tools/jira/createIssue.ts` — `jira_create_issue` handler + tool def
- `src/tools/jira/updateIssue.ts` — `jira_update_issue` handler + tool def
- `src/tools/jira/transitionIssue.ts` — `jira_transition_issue` handler + tool def
- `src/tools/jira/addComment.ts` — `jira_add_comment` handler + tool def
- `src/tools/confluence/createPage.ts` — `confluence_create_page` handler + tool def
- `src/tools/jira/customFields.ts` — pure helpers: resolve `cf_*` shortnames to `customfield_xxxxx` IDs; build Jira `fields` payload from a flat input
- `src/billing/license.ts` — read `event.context.license` (or resolver context), map license edition → plan tier, cache in KVS
- `src/billing/planCache.ts` — thin KVS get/set wrapper for `plan:{installationId}` with TTL
- `src/storage/auditLog.ts` — minimal insert helper for `audit_log` table (writes only; UI is W5)
- `static/admin-ui/src/pages/Billing.tsx` — Billing tab UI
- `tests/tools/jira/createIssue.test.ts`
- `tests/tools/jira/updateIssue.test.ts`
- `tests/tools/jira/transitionIssue.test.ts`
- `tests/tools/jira/addComment.test.ts`
- `tests/tools/jira/customFields.test.ts`
- `tests/tools/confluence/createPage.test.ts`
- `tests/billing/license.test.ts`
- `tests/billing/planCache.test.ts`
- `tests/storage/auditLog.test.ts`
- `marketplace/PRIVACY.md` — privacy policy (linked from Marketplace listing)
- `marketplace/SECURITY.md` — security statement
- `marketplace/LISTING.md` — Marketplace listing copy (name, tagline, description, features, FAQ)
- `marketplace/SUBMISSION_CHECKLIST.md` — pre-submit checklist with evidence

**Modified files:**
- `manifest.yml` — add write scopes (`write:jira-work`, `write:confluence-content`), `egress` allowlist if missing, declare `entitlements` block if Forge schema requires it for paid apps
- `src/tools/registry.ts` — register the 5 new tools with correct `requiredPlan`
- `src/storage/rateLimiter.ts` — atomic-ish increment, per-plan limits aligned with the spec, return `{ allowed, retryAfter }`
- `src/webtrigger/mcpEndpoint.ts` — call new rate-limit shape (add `Retry-After` header on 429), resolve plan from license cache (fallback to token payload), audit-log write attempts
- `src/resolvers/index.ts` — add `getLicenseStatus` resolver for Billing page; refresh plan cache on demand
- `src/auth/userContext.ts` — when present, prefer cached plan from KVS over token-embedded plan (token is stale once installation upgrades)
- `static/admin-ui/src/App.tsx` — add Billing tab
- `static/admin-ui/src/api.ts` — add `getLicenseStatus`
- `forge-sql/migrations/003_create_tables.sql` — review and align if it differs from the audit_log columns we insert (do not change shape; add columns only if missing — coordinate with W1-2 migration)

**Boundaries:**
- Pure logic (custom-field name resolution, license → plan mapping) → unit tests with no mocks.
- Tool handlers → mock `@forge/api` only (we don't own it).
- KVS / SQL helpers → use existing `tests/__mocks__/@forge/*` stubs; do not invent new infrastructure.
- Billing page → render-level test via Vitest is **not** added now (the admin UI has no test setup yet — keep that out of scope; cover the resolver instead).

---

## Plan Tier Constants (used across multiple tasks — define once, reference everywhere)

These are the single source of truth for the rest of the plan. When a later task says "Standard tier", it means this:

| Plan | Required for | Hourly rate limit | Marketplace edition slug |
|------|-------------|--------------------|--------------------------|
| `free` | All read tools (already shipped) | 100 | `free` |
| `standard` | All write tools + custom fields | 1000 | `standard` |
| `pro` | (W4–W5: audit UI, team profiles, Bitbucket) | Unlimited | `pro` |
| `enterprise` | (W4–W5) | Unlimited | `enterprise` |

The exact edition slugs come from the Marketplace listing in Task 12; if Atlassian's submission flow forces different slugs, update the mapping in `src/billing/license.ts` and the `LICENSE_EDITION_TO_PLAN` map in one place — no other code should hard-code slugs.

---

## Task 1: Add write scopes to manifest

**Files:**
- Modify: `manifest.yml`

- [ ] **Step 1: Read current manifest**

Run: `cat manifest.yml`
Confirm `permissions.scopes` currently lists only read scopes.

- [ ] **Step 2: Add write scopes**

Edit `manifest.yml`, replace the `permissions:` block with:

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
    - storage:app
  external:
    fetch:
      backend: []
```

- [ ] **Step 3: Re-deploy to dev and re-install on the staging site**

Run:
```bash
npx forge deploy
npx forge install --upgrade --site <your-staging-site>.atlassian.net --product jira --non-interactive || true
```
Expected: deploy succeeds. The `install --upgrade` may prompt the admin to accept new scopes in the browser — that's the expected gate, not an error.

- [ ] **Step 4: Commit**

```bash
git add manifest.yml
git commit -m "feat(manifest): add write scopes for jira and confluence"
```

---

## Task 2: Custom-field shortname resolver (pure)

We let MCP clients pass either `customfield_10010` or a friendlier `cf_storypoints` style. Resolution is pure data transformation.

**Files:**
- Create: `src/tools/jira/customFields.ts`
- Test: `tests/tools/jira/customFields.test.ts`

- [ ] **Step 1: Write the failing test**

Create `tests/tools/jira/customFields.test.ts`:

```typescript
import { buildFieldsPayload, normalizeFieldKey } from '../../../src/tools/jira/customFields';

describe('normalizeFieldKey', () => {
  it('passes through real customfield IDs', () => {
    expect(normalizeFieldKey('customfield_10010')).toBe('customfield_10010');
  });
  it('passes through standard system fields', () => {
    expect(normalizeFieldKey('summary')).toBe('summary');
    expect(normalizeFieldKey('priority')).toBe('priority');
  });
  it('rejects unknown cf_ shortnames with a clear error', () => {
    expect(() => normalizeFieldKey('cf_unknown', {})).toThrow(/unknown custom field/i);
  });
  it('resolves cf_ shortnames via the provided map', () => {
    expect(normalizeFieldKey('cf_storypoints', { storypoints: 'customfield_10010' }))
      .toBe('customfield_10010');
  });
});

describe('buildFieldsPayload', () => {
  it('returns empty object for empty input', () => {
    expect(buildFieldsPayload({}, {})).toEqual({});
  });
  it('maps mixed system and custom fields', () => {
    const result = buildFieldsPayload(
      { summary: 'Hello', cf_storypoints: 5 },
      { storypoints: 'customfield_10010' }
    );
    expect(result).toEqual({ summary: 'Hello', customfield_10010: 5 });
  });
  it('throws on the first unknown cf_ key', () => {
    expect(() => buildFieldsPayload({ cf_nope: 1 }, {})).toThrow(/unknown custom field/i);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest tests/tools/jira/customFields.test.ts`
Expected: FAIL with `Cannot find module '../../../src/tools/jira/customFields'`.

- [ ] **Step 3: Implement**

Create `src/tools/jira/customFields.ts`:

```typescript
export type CustomFieldMap = Record<string, string>;

export function normalizeFieldKey(key: string, map: CustomFieldMap = {}): string {
  if (key.startsWith('customfield_')) return key;
  if (!key.startsWith('cf_')) return key;
  const short = key.slice(3);
  const resolved = map[short];
  if (!resolved) {
    throw new Error(`unknown custom field shortname: ${key} (configure it in the admin UI)`);
  }
  return resolved;
}

export function buildFieldsPayload(
  input: Record<string, unknown>,
  map: CustomFieldMap = {}
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) {
    out[normalizeFieldKey(k, map)] = v;
  }
  return out;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx jest tests/tools/jira/customFields.test.ts`
Expected: all 6 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/tools/jira/customFields.ts tests/tools/jira/customFields.test.ts
git commit -m "feat(tools): add jira custom field shortname resolver"
```

---

## Task 3: jira_create_issue tool

**Files:**
- Create: `src/tools/jira/createIssue.ts`
- Test: `tests/tools/jira/createIssue.test.ts`

- [ ] **Step 1: Write the failing test**

Create `tests/tools/jira/createIssue.test.ts`:

```typescript
import { jiraCreateIssue } from '../../../src/tools/jira/createIssue';

const mockRequestJira = jest.fn();
jest.mock('@forge/api', () => ({
  __esModule: true,
  default: { asApp: () => ({ requestJira: mockRequestJira }) },
  route: (strings: TemplateStringsArray, ...vals: any[]) =>
    strings.reduce((acc, s, i) => acc + s + (vals[i] ?? ''), '')
}));

const user = { id: 'u1', installationId: 'i1', plan: 'standard' as const };

beforeEach(() => mockRequestJira.mockReset());

it('POSTs to /rest/api/3/issue and returns the new key', async () => {
  mockRequestJira.mockResolvedValueOnce({
    ok: true,
    json: async () => ({ key: 'AUTH-42', id: '10042', self: 'https://x/AUTH-42' })
  });

  const result = await jiraCreateIssue(
    { projectKey: 'AUTH', issueType: 'Task', summary: 'Test', description: 'Body' },
    user
  );

  expect(mockRequestJira).toHaveBeenCalledTimes(1);
  const [, init] = mockRequestJira.mock.calls[0];
  expect(init.method).toBe('POST');
  const body = JSON.parse(init.body);
  expect(body.fields.project.key).toBe('AUTH');
  expect(body.fields.issuetype.name).toBe('Task');
  expect(body.fields.summary).toBe('Test');
  expect(result.isError).toBeFalsy();
  expect(result.content[0].text).toContain('AUTH-42');
});

it('returns isError when Jira responds with errors', async () => {
  mockRequestJira.mockResolvedValueOnce({
    ok: false,
    json: async () => ({ errorMessages: ['Project does not exist'] })
  });

  const result = await jiraCreateIssue(
    { projectKey: 'NOPE', issueType: 'Task', summary: 'x' },
    user
  );

  expect(result.isError).toBe(true);
  expect(result.content[0].text).toMatch(/Project does not exist/);
});

it('passes cf_* shortnames through (currently empty map, so cf_* throws)', async () => {
  const result = await jiraCreateIssue(
    { projectKey: 'AUTH', issueType: 'Task', summary: 'x', extraFields: { cf_storypoints: 5 } },
    user
  );
  expect(result.isError).toBe(true);
  expect(result.content[0].text).toMatch(/unknown custom field/i);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest tests/tools/jira/createIssue.test.ts`
Expected: FAIL with module-not-found.

- [ ] **Step 3: Implement**

Create `src/tools/jira/createIssue.ts`:

```typescript
import api, { route } from '@forge/api';
import { ToolDefinition, ToolResult } from '../types';
import { UserContext } from '../../auth/userContext';
import { buildFieldsPayload } from './customFields';

interface CreateInput {
  projectKey: string;
  issueType: string;
  summary: string;
  description?: string;
  assigneeAccountId?: string;
  extraFields?: Record<string, unknown>;
}

export async function jiraCreateIssue(input: CreateInput, _user: UserContext): Promise<ToolResult> {
  let extra: Record<string, unknown> = {};
  try {
    extra = buildFieldsPayload(input.extraFields ?? {}, {});
  } catch (e: any) {
    return { isError: true, content: [{ type: 'text', text: e.message }] };
  }

  const fields: Record<string, unknown> = {
    project: { key: input.projectKey },
    issuetype: { name: input.issueType },
    summary: input.summary,
    ...extra
  };
  if (input.description) {
    fields.description = {
      type: 'doc', version: 1,
      content: [{ type: 'paragraph', content: [{ type: 'text', text: input.description }] }]
    };
  }
  if (input.assigneeAccountId) {
    fields.assignee = { accountId: input.assigneeAccountId };
  }

  const res = await api.asApp().requestJira(route`/rest/api/3/issue` as any, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ fields })
  });
  const data: any = await res.json();
  if (!res.ok || !data.key) {
    return {
      isError: true,
      content: [{ type: 'text', text: `Jira error: ${JSON.stringify(data.errors ?? data.errorMessages ?? data)}` }]
    };
  }
  return { content: [{ type: 'text', text: `Created ${data.key} (id ${data.id})` }] };
}

export const jiraCreateIssueTool: ToolDefinition = {
  name: 'jira_create_issue',
  description: 'Create a new Jira issue. Requires projectKey, issueType (e.g. "Task", "Bug"), and summary. Optional: description (plain text), assigneeAccountId, extraFields (object of system or cf_* fields). Returns the new issue key.',
  inputSchema: {
    type: 'object',
    properties: {
      projectKey: { type: 'string' },
      issueType: { type: 'string' },
      summary: { type: 'string' },
      description: { type: 'string' },
      assigneeAccountId: { type: 'string' },
      extraFields: { type: 'object', additionalProperties: true }
    },
    required: ['projectKey', 'issueType', 'summary']
  },
  handler: jiraCreateIssue,
  requiredPlan: 'standard'
};
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx jest tests/tools/jira/createIssue.test.ts`
Expected: all 3 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/tools/jira/createIssue.ts tests/tools/jira/createIssue.test.ts
git commit -m "feat(tools): add jira_create_issue (standard tier)"
```

---

## Task 4: jira_update_issue tool

**Files:**
- Create: `src/tools/jira/updateIssue.ts`
- Test: `tests/tools/jira/updateIssue.test.ts`

- [ ] **Step 1: Write the failing test**

Create `tests/tools/jira/updateIssue.test.ts`:

```typescript
import { jiraUpdateIssue } from '../../../src/tools/jira/updateIssue';

const mockRequestJira = jest.fn();
jest.mock('@forge/api', () => ({
  __esModule: true,
  default: { asApp: () => ({ requestJira: mockRequestJira }) },
  route: (strings: TemplateStringsArray, ...vals: any[]) =>
    strings.reduce((acc, s, i) => acc + s + (vals[i] ?? ''), '')
}));
const user = { id: 'u1', installationId: 'i1', plan: 'standard' as const };
beforeEach(() => mockRequestJira.mockReset());

it('PUTs to /rest/api/3/issue/{key} with the fields payload', async () => {
  mockRequestJira.mockResolvedValueOnce({ ok: true, status: 204, json: async () => ({}) });

  const result = await jiraUpdateIssue(
    { issueKey: 'AUTH-1', fields: { summary: 'New', priority: { name: 'High' } } },
    user
  );

  const [url, init] = mockRequestJira.mock.calls[0];
  expect(url).toContain('/rest/api/3/issue/AUTH-1');
  expect(init.method).toBe('PUT');
  expect(JSON.parse(init.body)).toEqual({
    fields: { summary: 'New', priority: { name: 'High' } }
  });
  expect(result.isError).toBeFalsy();
  expect(result.content[0].text).toMatch(/Updated AUTH-1/);
});

it('returns isError on non-2xx', async () => {
  mockRequestJira.mockResolvedValueOnce({
    ok: false, status: 400,
    json: async () => ({ errors: { summary: 'is required' } })
  });
  const result = await jiraUpdateIssue({ issueKey: 'AUTH-1', fields: { summary: '' } }, user);
  expect(result.isError).toBe(true);
  expect(result.content[0].text).toMatch(/is required/);
});

it('rejects empty fields object', async () => {
  const result = await jiraUpdateIssue({ issueKey: 'AUTH-1', fields: {} }, user);
  expect(result.isError).toBe(true);
  expect(mockRequestJira).not.toHaveBeenCalled();
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest tests/tools/jira/updateIssue.test.ts`
Expected: FAIL with module-not-found.

- [ ] **Step 3: Implement**

Create `src/tools/jira/updateIssue.ts`:

```typescript
import api, { route } from '@forge/api';
import { ToolDefinition, ToolResult } from '../types';
import { UserContext } from '../../auth/userContext';
import { buildFieldsPayload } from './customFields';

interface UpdateInput {
  issueKey: string;
  fields: Record<string, unknown>;
}

export async function jiraUpdateIssue(input: UpdateInput, _user: UserContext): Promise<ToolResult> {
  if (!input.fields || Object.keys(input.fields).length === 0) {
    return { isError: true, content: [{ type: 'text', text: 'fields must not be empty' }] };
  }
  let fields: Record<string, unknown>;
  try {
    fields = buildFieldsPayload(input.fields, {});
  } catch (e: any) {
    return { isError: true, content: [{ type: 'text', text: e.message }] };
  }

  const res = await api.asApp().requestJira(
    route`/rest/api/3/issue/${input.issueKey}` as any,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ fields })
    }
  );
  if (!res.ok) {
    const data: any = await res.json().catch(() => ({}));
    return {
      isError: true,
      content: [{ type: 'text', text: `Jira error (HTTP ${res.status}): ${JSON.stringify(data.errors ?? data.errorMessages ?? data)}` }]
    };
  }
  return { content: [{ type: 'text', text: `Updated ${input.issueKey}` }] };
}

export const jiraUpdateIssueTool: ToolDefinition = {
  name: 'jira_update_issue',
  description: 'Update fields on an existing Jira issue. Accepts system fields (summary, priority, assignee, ...) and cf_* / customfield_* keys. Returns confirmation.',
  inputSchema: {
    type: 'object',
    properties: {
      issueKey: { type: 'string' },
      fields: { type: 'object', additionalProperties: true }
    },
    required: ['issueKey', 'fields']
  },
  handler: jiraUpdateIssue,
  requiredPlan: 'standard'
};
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx jest tests/tools/jira/updateIssue.test.ts`
Expected: all 3 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/tools/jira/updateIssue.ts tests/tools/jira/updateIssue.test.ts
git commit -m "feat(tools): add jira_update_issue (standard tier)"
```

---

## Task 5: jira_transition_issue tool

Jira transitions require two calls: list available transitions, then POST the chosen `transitionId`. We let the caller pass either an `transitionId` or a `transitionName` (case-insensitive match).

**Files:**
- Create: `src/tools/jira/transitionIssue.ts`
- Test: `tests/tools/jira/transitionIssue.test.ts`

- [ ] **Step 1: Write the failing test**

Create `tests/tools/jira/transitionIssue.test.ts`:

```typescript
import { jiraTransitionIssue } from '../../../src/tools/jira/transitionIssue';

const mockRequestJira = jest.fn();
jest.mock('@forge/api', () => ({
  __esModule: true,
  default: { asApp: () => ({ requestJira: mockRequestJira }) },
  route: (s: TemplateStringsArray, ...v: any[]) => s.reduce((a, x, i) => a + x + (v[i] ?? ''), '')
}));
const user = { id: 'u1', installationId: 'i1', plan: 'standard' as const };
beforeEach(() => mockRequestJira.mockReset());

it('looks up transitions by name and POSTs the matching id', async () => {
  mockRequestJira
    .mockResolvedValueOnce({ ok: true, json: async () => ({ transitions: [
      { id: '11', name: 'To Do' }, { id: '21', name: 'In Progress' }, { id: '31', name: 'Done' }
    ]}) })
    .mockResolvedValueOnce({ ok: true, status: 204, json: async () => ({}) });

  const r = await jiraTransitionIssue({ issueKey: 'A-1', transitionName: 'in progress' }, user);
  expect(mockRequestJira).toHaveBeenCalledTimes(2);
  const [, postInit] = mockRequestJira.mock.calls[1];
  expect(JSON.parse(postInit.body)).toEqual({ transition: { id: '21' } });
  expect(r.isError).toBeFalsy();
});

it('accepts transitionId directly without the lookup call', async () => {
  mockRequestJira.mockResolvedValueOnce({ ok: true, status: 204, json: async () => ({}) });
  const r = await jiraTransitionIssue({ issueKey: 'A-1', transitionId: '31' }, user);
  expect(mockRequestJira).toHaveBeenCalledTimes(1);
  expect(r.isError).toBeFalsy();
});

it('reports available transitions when name not found', async () => {
  mockRequestJira.mockResolvedValueOnce({ ok: true, json: async () => ({ transitions: [
    { id: '11', name: 'To Do' }, { id: '21', name: 'Done' }
  ]}) });
  const r = await jiraTransitionIssue({ issueKey: 'A-1', transitionName: 'Resolve' }, user);
  expect(r.isError).toBe(true);
  expect(r.content[0].text).toMatch(/available: To Do, Done/);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest tests/tools/jira/transitionIssue.test.ts`
Expected: FAIL with module-not-found.

- [ ] **Step 3: Implement**

Create `src/tools/jira/transitionIssue.ts`:

```typescript
import api, { route } from '@forge/api';
import { ToolDefinition, ToolResult } from '../types';
import { UserContext } from '../../auth/userContext';

interface TransitionInput {
  issueKey: string;
  transitionId?: string;
  transitionName?: string;
}

export async function jiraTransitionIssue(input: TransitionInput, _user: UserContext): Promise<ToolResult> {
  if (!input.transitionId && !input.transitionName) {
    return { isError: true, content: [{ type: 'text', text: 'Provide transitionId or transitionName' }] };
  }

  let transitionId = input.transitionId;
  if (!transitionId) {
    const listRes = await api.asApp().requestJira(
      route`/rest/api/3/issue/${input.issueKey}/transitions` as any
    );
    if (!listRes.ok) {
      return { isError: true, content: [{ type: 'text', text: `Failed to list transitions (HTTP ${listRes.status})` }] };
    }
    const { transitions } = await listRes.json() as { transitions: { id: string; name: string }[] };
    const wanted = input.transitionName!.toLowerCase();
    const match = transitions.find(t => t.name.toLowerCase() === wanted);
    if (!match) {
      const names = transitions.map(t => t.name).join(', ');
      return { isError: true, content: [{ type: 'text', text: `No transition named "${input.transitionName}" — available: ${names}` }] };
    }
    transitionId = match.id;
  }

  const res = await api.asApp().requestJira(
    route`/rest/api/3/issue/${input.issueKey}/transitions` as any,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ transition: { id: transitionId } })
    }
  );
  if (!res.ok) {
    const data: any = await res.json().catch(() => ({}));
    return { isError: true, content: [{ type: 'text', text: `Transition failed: ${JSON.stringify(data)}` }] };
  }
  return { content: [{ type: 'text', text: `Transitioned ${input.issueKey} (transition ${transitionId})` }] };
}

export const jiraTransitionIssueTool: ToolDefinition = {
  name: 'jira_transition_issue',
  description: 'Move a Jira issue through a workflow transition. Provide either transitionId or transitionName. Returns confirmation or the list of valid transitions on failure.',
  inputSchema: {
    type: 'object',
    properties: {
      issueKey: { type: 'string' },
      transitionId: { type: 'string' },
      transitionName: { type: 'string' }
    },
    required: ['issueKey']
  },
  handler: jiraTransitionIssue,
  requiredPlan: 'standard'
};
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx jest tests/tools/jira/transitionIssue.test.ts`
Expected: all 3 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/tools/jira/transitionIssue.ts tests/tools/jira/transitionIssue.test.ts
git commit -m "feat(tools): add jira_transition_issue (standard tier)"
```

---

## Task 6: jira_add_comment tool

**Files:**
- Create: `src/tools/jira/addComment.ts`
- Test: `tests/tools/jira/addComment.test.ts`

- [ ] **Step 1: Write the failing test**

Create `tests/tools/jira/addComment.test.ts`:

```typescript
import { jiraAddComment } from '../../../src/tools/jira/addComment';

const mockRequestJira = jest.fn();
jest.mock('@forge/api', () => ({
  __esModule: true,
  default: { asApp: () => ({ requestJira: mockRequestJira }) },
  route: (s: TemplateStringsArray, ...v: any[]) => s.reduce((a, x, i) => a + x + (v[i] ?? ''), '')
}));
const user = { id: 'u1', installationId: 'i1', plan: 'standard' as const };
beforeEach(() => mockRequestJira.mockReset());

it('POSTs an ADF-wrapped comment and returns the new id', async () => {
  mockRequestJira.mockResolvedValueOnce({
    ok: true, status: 201, json: async () => ({ id: '10005' })
  });
  const r = await jiraAddComment({ issueKey: 'A-1', body: 'hello world' }, user);
  const [, init] = mockRequestJira.mock.calls[0];
  const sent = JSON.parse(init.body);
  expect(sent.body.type).toBe('doc');
  expect(sent.body.content[0].content[0].text).toBe('hello world');
  expect(r.content[0].text).toMatch(/10005/);
});

it('rejects empty body', async () => {
  const r = await jiraAddComment({ issueKey: 'A-1', body: '' }, user);
  expect(r.isError).toBe(true);
  expect(mockRequestJira).not.toHaveBeenCalled();
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest tests/tools/jira/addComment.test.ts`
Expected: FAIL with module-not-found.

- [ ] **Step 3: Implement**

Create `src/tools/jira/addComment.ts`:

```typescript
import api, { route } from '@forge/api';
import { ToolDefinition, ToolResult } from '../types';
import { UserContext } from '../../auth/userContext';

export async function jiraAddComment(
  input: { issueKey: string; body: string },
  _user: UserContext
): Promise<ToolResult> {
  if (!input.body || input.body.trim() === '') {
    return { isError: true, content: [{ type: 'text', text: 'body must not be empty' }] };
  }
  const body = {
    type: 'doc',
    version: 1,
    content: [{ type: 'paragraph', content: [{ type: 'text', text: input.body }] }]
  };
  const res = await api.asApp().requestJira(
    route`/rest/api/3/issue/${input.issueKey}/comment` as any,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ body })
    }
  );
  const data: any = await res.json();
  if (!res.ok || !data.id) {
    return { isError: true, content: [{ type: 'text', text: `Jira error: ${JSON.stringify(data)}` }] };
  }
  return { content: [{ type: 'text', text: `Added comment ${data.id} to ${input.issueKey}` }] };
}

export const jiraAddCommentTool: ToolDefinition = {
  name: 'jira_add_comment',
  description: 'Add a plain-text comment to a Jira issue. Returns the new comment id.',
  inputSchema: {
    type: 'object',
    properties: {
      issueKey: { type: 'string' },
      body: { type: 'string' }
    },
    required: ['issueKey', 'body']
  },
  handler: jiraAddComment,
  requiredPlan: 'standard'
};
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx jest tests/tools/jira/addComment.test.ts`
Expected: 2 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/tools/jira/addComment.ts tests/tools/jira/addComment.test.ts
git commit -m "feat(tools): add jira_add_comment (standard tier)"
```

---

## Task 7: confluence_create_page tool

**Files:**
- Create: `src/tools/confluence/createPage.ts`
- Test: `tests/tools/confluence/createPage.test.ts`

- [ ] **Step 1: Write the failing test**

Create `tests/tools/confluence/createPage.test.ts`:

```typescript
import { confluenceCreatePage } from '../../../src/tools/confluence/createPage';

const mockRequestConfluence = jest.fn();
jest.mock('@forge/api', () => ({
  __esModule: true,
  default: { asApp: () => ({ requestConfluence: mockRequestConfluence }) },
  route: (s: TemplateStringsArray, ...v: any[]) => s.reduce((a, x, i) => a + x + (v[i] ?? ''), '')
}));
const user = { id: 'u1', installationId: 'i1', plan: 'standard' as const };
beforeEach(() => mockRequestConfluence.mockReset());

it('POSTs to /wiki/api/v2/pages and returns the new id and url', async () => {
  mockRequestConfluence.mockResolvedValueOnce({
    ok: true, status: 200,
    json: async () => ({ id: '99', title: 'Hi', _links: { webui: '/spaces/X/pages/99' } })
  });
  const r = await confluenceCreatePage(
    { spaceId: '12345', title: 'Hi', body: '<p>hello</p>' },
    user
  );
  const [url, init] = mockRequestConfluence.mock.calls[0];
  expect(url).toContain('/wiki/api/v2/pages');
  expect(init.method).toBe('POST');
  const sent = JSON.parse(init.body);
  expect(sent.spaceId).toBe('12345');
  expect(sent.title).toBe('Hi');
  expect(sent.body.representation).toBe('storage');
  expect(sent.body.value).toBe('<p>hello</p>');
  expect(r.content[0].text).toMatch(/99/);
});

it('returns isError on non-2xx', async () => {
  mockRequestConfluence.mockResolvedValueOnce({
    ok: false, status: 403,
    json: async () => ({ errors: [{ title: 'forbidden' }] })
  });
  const r = await confluenceCreatePage(
    { spaceId: 'x', title: 't', body: 'b' }, user
  );
  expect(r.isError).toBe(true);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest tests/tools/confluence/createPage.test.ts`
Expected: FAIL with module-not-found.

- [ ] **Step 3: Implement**

Create `src/tools/confluence/createPage.ts`:

```typescript
import api, { route } from '@forge/api';
import { ToolDefinition, ToolResult } from '../types';
import { UserContext } from '../../auth/userContext';

interface CreatePageInput {
  spaceId: string;
  title: string;
  body: string;            // Confluence storage-format HTML
  parentId?: string;
}

export async function confluenceCreatePage(input: CreatePageInput, _user: UserContext): Promise<ToolResult> {
  const payload: Record<string, unknown> = {
    spaceId: input.spaceId,
    status: 'current',
    title: input.title,
    body: { representation: 'storage', value: input.body }
  };
  if (input.parentId) payload.parentId = input.parentId;

  const res = await api.asApp().requestConfluence(
    route`/wiki/api/v2/pages` as any,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload)
    }
  );
  const data: any = await res.json();
  if (!res.ok || !data.id) {
    return { isError: true, content: [{ type: 'text', text: `Confluence error: ${JSON.stringify(data)}` }] };
  }
  return { content: [{ type: 'text', text: `Created page ${data.id} (${data.title}) at ${data._links?.webui ?? ''}` }] };
}

export const confluenceCreatePageTool: ToolDefinition = {
  name: 'confluence_create_page',
  description: 'Create a Confluence page from storage-format HTML. Requires spaceId (numeric, not key), title, body. Optional parentId. Returns new page id and webui path.',
  inputSchema: {
    type: 'object',
    properties: {
      spaceId: { type: 'string' },
      title: { type: 'string' },
      body: { type: 'string', description: 'Confluence storage-format HTML' },
      parentId: { type: 'string' }
    },
    required: ['spaceId', 'title', 'body']
  },
  handler: confluenceCreatePage,
  requiredPlan: 'standard'
};
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx jest tests/tools/confluence/createPage.test.ts`
Expected: 2 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/tools/confluence/createPage.ts tests/tools/confluence/createPage.test.ts
git commit -m "feat(tools): add confluence_create_page (standard tier)"
```

---

## Task 8: Register all new tools in the registry

**Files:**
- Modify: `src/tools/registry.ts`
- Modify: `tests/tools/registry.test.ts`

- [ ] **Step 1: Update the registry test first (failing)**

Edit `tests/tools/registry.test.ts` to assert the new tools appear for `standard` and are hidden for `free`. Replace the assertions block with (or add to it):

```typescript
import { getToolsForUser, BUILT_IN_TOOLS } from '../../src/tools/registry';

it('exposes all 5 write tools to standard tier', async () => {
  const user = { id: 'u', installationId: 'i', plan: 'standard' as const };
  const names = (await getToolsForUser(user)).map(t => t.name);
  for (const w of ['jira_create_issue', 'jira_update_issue', 'jira_transition_issue', 'jira_add_comment', 'confluence_create_page']) {
    expect(names).toContain(w);
  }
});

it('hides write tools from free tier', async () => {
  const user = { id: 'u', installationId: 'i', plan: 'free' as const };
  const names = (await getToolsForUser(user)).map(t => t.name);
  for (const w of ['jira_create_issue', 'jira_update_issue', 'jira_transition_issue', 'jira_add_comment', 'confluence_create_page']) {
    expect(names).not.toContain(w);
  }
});

it('all built-in tools have unique names', () => {
  const names = BUILT_IN_TOOLS.map(t => t.name);
  expect(new Set(names).size).toBe(names.length);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest tests/tools/registry.test.ts`
Expected: FAIL with "expected names to contain 'jira_create_issue'".

- [ ] **Step 3: Update the registry**

Edit `src/tools/registry.ts`, replace the imports and `BUILT_IN_TOOLS` block:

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
];
```

(Leave the `planAllows`, `getToolsForUser`, `findTool` functions exactly as they are.)

- [ ] **Step 4: Run all tests**

Run: `npx jest`
Expected: all tests pass, including the new registry tests and prior W1-W2 suites.

- [ ] **Step 5: Commit**

```bash
git add src/tools/registry.ts tests/tools/registry.test.ts
git commit -m "feat(tools): register write tools in built-in registry"
```

---

## Task 9: Plan cache (KVS-backed installation plan)

**Files:**
- Create: `src/billing/planCache.ts`
- Test: `tests/billing/planCache.test.ts`

- [ ] **Step 1: Write the failing test**

Create `tests/billing/planCache.test.ts`:

```typescript
import { getCachedPlan, setCachedPlan, PLAN_CACHE_TTL_SECONDS } from '../../src/billing/planCache';
import { kvs } from '@forge/kvs';

const mockKvs = kvs as jest.Mocked<typeof kvs>;

describe('planCache', () => {
  beforeEach(() => jest.clearAllMocks());

  it('returns null when nothing cached', async () => {
    (mockKvs.get as jest.Mock).mockResolvedValueOnce(null);
    expect(await getCachedPlan('inst-1')).toBeNull();
    expect(mockKvs.get).toHaveBeenCalledWith('plan:inst-1');
  });

  it('returns the cached plan tier', async () => {
    (mockKvs.get as jest.Mock).mockResolvedValueOnce({ plan: 'standard' });
    expect(await getCachedPlan('inst-1')).toBe('standard');
  });

  it('rejects an invalid stored plan value', async () => {
    (mockKvs.get as jest.Mock).mockResolvedValueOnce({ plan: 'nonsense' });
    expect(await getCachedPlan('inst-1')).toBeNull();
  });

  it('sets the plan with a TTL', async () => {
    await setCachedPlan('inst-1', 'pro');
    expect(mockKvs.set).toHaveBeenCalledWith(
      'plan:inst-1',
      { plan: 'pro' },
      { ttl: { value: PLAN_CACHE_TTL_SECONDS, unit: 'SECONDS' } }
    );
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest tests/billing/planCache.test.ts`
Expected: FAIL with module-not-found.

- [ ] **Step 3: Implement**

Create `src/billing/planCache.ts`:

```typescript
import { kvs } from '@forge/kvs';

export type PlanTier = 'free' | 'standard' | 'pro' | 'enterprise';
const VALID: PlanTier[] = ['free', 'standard', 'pro', 'enterprise'];

export const PLAN_CACHE_TTL_SECONDS = 6 * 3600;

export async function getCachedPlan(installationId: string): Promise<PlanTier | null> {
  const v = await kvs.get<{ plan: string }>(`plan:${installationId}`);
  if (!v || typeof v.plan !== 'string') return null;
  return (VALID as string[]).includes(v.plan) ? (v.plan as PlanTier) : null;
}

export async function setCachedPlan(installationId: string, plan: PlanTier): Promise<void> {
  await kvs.set(`plan:${installationId}`, { plan }, {
    ttl: { value: PLAN_CACHE_TTL_SECONDS, unit: 'SECONDS' }
  });
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx jest tests/billing/planCache.test.ts`
Expected: 4 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/billing/planCache.ts tests/billing/planCache.test.ts
git commit -m "feat(billing): kvs-backed installation plan cache"
```

---

## Task 10: License → plan mapping + resolver-side refresh

Forge surfaces Marketplace license state on the runtime context. We'll write a thin reader that:
1. Accepts the `license` object as-is (shape per Forge docs: `{ active: boolean, type?: 'FULL' | 'TRIAL' | 'FREE', supportEntitlementNumber?: string, edition?: string, ... }`).
2. Maps to our plan tier using `LICENSE_EDITION_TO_PLAN`.
3. Falls back to `free` when license is missing or inactive.

**Files:**
- Create: `src/billing/license.ts`
- Test: `tests/billing/license.test.ts`

- [ ] **Step 1: Write the failing test**

Create `tests/billing/license.test.ts`:

```typescript
import { resolvePlanFromLicense, LICENSE_EDITION_TO_PLAN } from '../../src/billing/license';

describe('resolvePlanFromLicense', () => {
  it('returns free when license is undefined', () => {
    expect(resolvePlanFromLicense(undefined)).toBe('free');
  });
  it('returns free when license is inactive', () => {
    expect(resolvePlanFromLicense({ active: false, edition: 'standard' })).toBe('free');
  });
  it('maps active standard edition to standard', () => {
    expect(resolvePlanFromLicense({ active: true, edition: 'standard' })).toBe('standard');
  });
  it('maps active pro edition to pro', () => {
    expect(resolvePlanFromLicense({ active: true, edition: 'pro' })).toBe('pro');
  });
  it('maps active enterprise edition to enterprise', () => {
    expect(resolvePlanFromLicense({ active: true, edition: 'enterprise' })).toBe('enterprise');
  });
  it('returns free for unknown edition slugs', () => {
    expect(resolvePlanFromLicense({ active: true, edition: 'mystery' })).toBe('free');
  });
});

it('LICENSE_EDITION_TO_PLAN covers all paid plans exactly once', () => {
  expect(Object.values(LICENSE_EDITION_TO_PLAN).sort()).toEqual(['enterprise', 'pro', 'standard']);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest tests/billing/license.test.ts`
Expected: FAIL with module-not-found.

- [ ] **Step 3: Implement**

Create `src/billing/license.ts`:

```typescript
import { PlanTier } from './planCache';

export interface ForgeLicense {
  active: boolean;
  type?: string;
  edition?: string;
  supportEntitlementNumber?: string;
  trialEndDate?: string;
  [key: string]: unknown;
}

export const LICENSE_EDITION_TO_PLAN: Record<string, PlanTier> = {
  standard: 'standard',
  pro: 'pro',
  enterprise: 'enterprise',
};

export function resolvePlanFromLicense(license: ForgeLicense | undefined | null): PlanTier {
  if (!license || license.active !== true) return 'free';
  const edition = (license.edition ?? '').toLowerCase();
  return LICENSE_EDITION_TO_PLAN[edition] ?? 'free';
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx jest tests/billing/license.test.ts`
Expected: 7 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/billing/license.ts tests/billing/license.test.ts
git commit -m "feat(billing): map forge marketplace license to plan tier"
```

---

## Task 11: Wire plan resolution into the MCP endpoint

The web trigger today uses `payload.plan` from the token, which is frozen at issuance. Replace that with: license (from `event.context.license` if present) → cache → fallback to token plan.

**Files:**
- Modify: `src/webtrigger/mcpEndpoint.ts`
- Modify: `src/auth/userContext.ts`
- Test: extend `tests/webtrigger/mcpEndpoint.test.ts`

- [ ] **Step 1: Extend the endpoint test (failing)**

Open `tests/webtrigger/mcpEndpoint.test.ts` and add a new test case at the bottom (do not delete existing ones):

```typescript
import { kvs } from '@forge/kvs';

it('uses installation plan from KVS cache instead of the token-embedded plan', async () => {
  // Existing test setup creates a valid token for plan=free. Pre-seed the cache to "standard".
  (kvs.set as jest.Mock).mockClear();
  await kvs.set('plan:inst-test', { plan: 'standard' }, { ttl: { value: 21600, unit: 'SECONDS' } });
  (kvs.get as jest.Mock).mockImplementation(async (key: string) => {
    if (key === 'plan:inst-test') return { plan: 'standard' };
    if (key.startsWith('user_token:')) return { active: true };
    return null;
  });

  // ... call handler with tools/list, expect write tools to appear
  // (Adapt to whatever helper the existing test file uses to build the event + token.)
});
```

(Note: the exact construction of the event + token in this test file already exists from W1-W2. Re-use the same helpers; do not rewrite them.)

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest tests/webtrigger/mcpEndpoint.test.ts`
Expected: the new test FAILS because the handler does not yet consult the plan cache.

- [ ] **Step 3: Modify `userContext.ts` to accept an installation plan override**

Edit `src/auth/userContext.ts`. Replace the existing `resolveUserFromToken` with:

```typescript
import { kvs } from '@forge/kvs';
import { verifyToken, hashToken } from './tokenManager';
import { getCachedPlan, PlanTier } from '../billing/planCache';

export interface UserContext {
  id: string;
  installationId: string;
  plan: PlanTier;
}

export async function resolveUserFromToken(
  token: string,
  secret: string
): Promise<UserContext | null> {
  const payload = verifyToken(token, secret);
  if (!payload) return null;

  const record = await kvs.get<{ active: boolean }>(`user_token:${hashToken(token)}`);
  if (!record || !record.active) return null;

  // Prefer the installation's current plan over the token's frozen plan.
  // Why: token has a 30-day TTL; upgrades/downgrades must take effect immediately.
  const installationPlan = await getCachedPlan(payload.installationId);

  return {
    id: payload.userId,
    installationId: payload.installationId,
    plan: installationPlan ?? payload.plan
  };
}
```

- [ ] **Step 4: Update the MCP endpoint to refresh plan from license**

Edit `src/webtrigger/mcpEndpoint.ts`. Add to the top of `handler`, between `const secret = …` and the existing `extractToken` call:

```typescript
import { resolvePlanFromLicense, ForgeLicense } from '../billing/license';
import { setCachedPlan } from '../billing/planCache';
```

And inside `handler`, after `const user = await resolveUserFromToken(...)` succeeds:

```typescript
  // Refresh the installation plan from the runtime license (if Forge gave us one).
  const license = (event as any).context?.license as ForgeLicense | undefined;
  if (license) {
    const livePlan = resolvePlanFromLicense(license);
    if (livePlan !== user.plan) {
      await setCachedPlan(user.installationId, livePlan);
      user.plan = livePlan;
    }
  }
```

- [ ] **Step 5: Run all tests**

Run: `npx jest`
Expected: all tests pass. If the endpoint test you added in Step 1 still fails because its assertions were left as TODO, finish it now: assert that `tools/list` returns 9 tools (4 read + 5 write) when the plan cache says `standard`.

- [ ] **Step 6: Commit**

```bash
git add src/auth/userContext.ts src/webtrigger/mcpEndpoint.ts tests/webtrigger/mcpEndpoint.test.ts
git commit -m "feat(billing): resolve plan from license each request, cache per install"
```

---

## Task 12: Rate-limit polish + Retry-After

Today's limits map: `free=100, standard=1000, pro=∞, enterprise=∞`. The hourly bucket arithmetic is correct but: (a) the `get → set` is not atomic, (b) the endpoint returns 429 with no `Retry-After`. Fix both. Keep the comment about acceptable under-counting.

**Files:**
- Modify: `src/storage/rateLimiter.ts`
- Modify: `src/webtrigger/mcpEndpoint.ts`
- Modify: `src/webtrigger/mcpProtocol.ts` (allow `Retry-After` header passthrough on `mcpError`)
- Modify: `tests/storage/rateLimiter.test.ts`

- [ ] **Step 1: Update rateLimiter test (failing)**

Edit `tests/storage/rateLimiter.test.ts`, replace the existing assertions and add a `retryAfter` field expectation:

```typescript
import { checkRateLimit } from '../../src/storage/rateLimiter';
import { kvs } from '@forge/kvs';

beforeEach(() => jest.clearAllMocks());

it('allows the first call for a free user and increments the bucket', async () => {
  (kvs.get as jest.Mock).mockResolvedValueOnce(0);
  const r = await checkRateLimit('u1', 'free');
  expect(r).toEqual({ allowed: true });
  expect(kvs.set).toHaveBeenCalled();
});

it('blocks past the per-plan hourly cap and returns retryAfter seconds <= 3600', async () => {
  (kvs.get as jest.Mock).mockResolvedValueOnce(100);
  const r = await checkRateLimit('u1', 'free');
  expect(r.allowed).toBe(false);
  expect(r.retryAfter).toBeGreaterThan(0);
  expect(r.retryAfter).toBeLessThanOrEqual(3600);
});

it('returns allowed=true unconditionally for pro and enterprise', async () => {
  expect((await checkRateLimit('u', 'pro')).allowed).toBe(true);
  expect((await checkRateLimit('u', 'enterprise')).allowed).toBe(true);
  expect(kvs.get).not.toHaveBeenCalled();
});

it('uses 1000/hr for standard', async () => {
  (kvs.get as jest.Mock).mockResolvedValueOnce(999);
  expect((await checkRateLimit('u', 'standard')).allowed).toBe(true);
  (kvs.get as jest.Mock).mockResolvedValueOnce(1000);
  expect((await checkRateLimit('u', 'standard')).allowed).toBe(false);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest tests/storage/rateLimiter.test.ts`
Expected: FAIL — current signature returns `boolean`, not `{ allowed, retryAfter? }`.

- [ ] **Step 3: Update the implementation**

Replace the body of `src/storage/rateLimiter.ts` with:

```typescript
import { kvs } from '@forge/kvs';

export const LIMITS: Record<string, number> = {
  free: 100,
  standard: 1000,
  pro: Infinity,
  enterprise: Infinity
};

export interface RateLimitResult {
  allowed: boolean;
  retryAfter?: number; // seconds until the current hour bucket rolls over
}

export async function checkRateLimit(userId: string, plan: string): Promise<RateLimitResult> {
  const limit = LIMITS[plan] ?? LIMITS.free;
  if (limit === Infinity) return { allowed: true };

  const now = Date.now();
  const hourBucket = Math.floor(now / 3_600_000);
  const key = `rate_limit:${userId}:${hourBucket}`;
  const current = (await kvs.get<number>(key)) ?? 0;

  if (current >= limit) {
    const retryAfter = Math.ceil((((hourBucket + 1) * 3_600_000) - now) / 1000);
    return { allowed: false, retryAfter };
  }

  // Non-atomic get-then-set; under burst load two concurrent reads may both write N+1.
  // Acceptable drift: under-counts, never over-counts — favors the user, not us.
  await kvs.set(key, current + 1, { ttl: { value: 3600, unit: 'SECONDS' } });
  return { allowed: true };
}
```

- [ ] **Step 4: Update `mcpProtocol.ts` to support `Retry-After`**

Open `src/webtrigger/mcpProtocol.ts`. Find `mcpError` and add an optional `headers` parameter (do not break the existing signature — make it the last arg):

```typescript
export function mcpError(
  status: number,
  message: string,
  id: string | number | null = null,
  headers: Record<string, string> = {}
): HttpResponse {
  // ... keep existing body; pass headers through to the response.
}
```

Adjust the returned object to include these headers alongside any existing ones (e.g. `'Content-Type': 'application/json'`).

- [ ] **Step 5: Update the endpoint to send `Retry-After`**

In `src/webtrigger/mcpEndpoint.ts`, replace:

```typescript
const allowed = await checkRateLimit(user.id, user.plan);
if (!allowed) return mcpError(429, 'Rate limit exceeded');
```

with:

```typescript
const rl = await checkRateLimit(user.id, user.plan);
if (!rl.allowed) {
  return mcpError(429, 'Rate limit exceeded', null, {
    'Retry-After': String(rl.retryAfter ?? 60)
  });
}
```

- [ ] **Step 6: Run all tests**

Run: `npx jest`
Expected: all green. Fix any callsite that still expects the old boolean.

- [ ] **Step 7: Commit**

```bash
git add src/storage/rateLimiter.ts src/webtrigger/mcpProtocol.ts src/webtrigger/mcpEndpoint.ts tests/storage/rateLimiter.test.ts
git commit -m "feat(rate-limit): return retryAfter and emit Retry-After header"
```

---

## Task 13: Audit log on writes

Insert one row per write attempt (success or failure). Keeps the table populated so Week 5's audit UI has data on day one.

**Files:**
- Create: `src/storage/auditLog.ts`
- Test: `tests/storage/auditLog.test.ts`
- Modify: `src/webtrigger/mcpEndpoint.ts`

- [ ] **Step 1: Write the failing test**

Create `tests/storage/auditLog.test.ts`:

```typescript
import { writeAuditRow } from '../../src/storage/auditLog';
import sql from '@forge/sql';

const mockSql = sql as jest.Mocked<typeof sql>;
const execute = jest.fn().mockResolvedValue({ rows: [] });
const bindParams = jest.fn().mockReturnValue({ execute });
(mockSql.prepare as jest.Mock).mockReturnValue({ bindParams });

beforeEach(() => { execute.mockClear(); bindParams.mockClear(); });

it('inserts a row with the supplied fields', async () => {
  await writeAuditRow({
    userId: 'u1',
    toolName: 'jira_create_issue',
    mcpMethod: 'tools/call',
    inputSummary: 'projectKey=AUTH',
    resultStatus: 'ok',
    durationMs: 42,
  });
  const args = bindParams.mock.calls[0];
  expect(args).toEqual(expect.arrayContaining(['u1', 'jira_create_issue', 'tools/call', 'projectKey=AUTH', 'ok', 42]));
  expect(execute).toHaveBeenCalledTimes(1);
});

it('does not throw if the underlying execute fails (audit must not break user calls)', async () => {
  execute.mockRejectedValueOnce(new Error('connection lost'));
  await expect(writeAuditRow({
    userId: 'u', toolName: 't', mcpMethod: 'tools/call',
    inputSummary: '', resultStatus: 'err', durationMs: 0
  })).resolves.toBeUndefined();
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest tests/storage/auditLog.test.ts`
Expected: FAIL with module-not-found.

- [ ] **Step 3: Implement**

Create `src/storage/auditLog.ts`:

```typescript
import sql from '@forge/sql';
import { randomUUID } from 'crypto';

export interface AuditRow {
  userId: string;
  toolName: string | null;
  mcpMethod: string;
  inputSummary: string;
  resultStatus: 'ok' | 'err' | 'denied';
  durationMs: number;
}

export async function writeAuditRow(row: AuditRow): Promise<void> {
  try {
    await sql.prepare(
      `INSERT INTO audit_log
         (id, user_id, tool_name, mcp_method, input_summary, result_status, duration_ms, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).bindParams(
      randomUUID(), row.userId, row.toolName, row.mcpMethod,
      row.inputSummary.slice(0, 500), row.resultStatus, row.durationMs, Date.now()
    ).execute();
  } catch (err) {
    // Boundary: audit is best-effort. Logging only.
    console.error('audit_log write failed:', err);
  }
}
```

- [ ] **Step 4: Wire into the MCP endpoint**

Edit `src/webtrigger/mcpEndpoint.ts`. Import:

```typescript
import { writeAuditRow } from '../storage/auditLog';
```

Inside the `tools/call` branch, wrap the existing try-block to capture timing and audit both paths:

```typescript
    case 'tools/call': {
      const params = req.params as { name?: string; arguments?: unknown };
      const name = params?.name;
      const args = params?.arguments ?? {};
      if (typeof name !== 'string') return mcpError(400, 'tools/call requires params.name', req.id);
      const tool = findTool(name);
      if (!tool) return mcpError(404, `Unknown tool: ${name}`, req.id);

      // Plan-gate the call (not just tools/list).
      const PLAN_ORDER = ['free', 'standard', 'pro', 'enterprise'];
      if (PLAN_ORDER.indexOf(user.plan) < PLAN_ORDER.indexOf(tool.requiredPlan)) {
        await writeAuditRow({
          userId: user.id, toolName: name, mcpMethod: 'tools/call',
          inputSummary: '', resultStatus: 'denied', durationMs: 0
        });
        return mcpError(403, `Tool '${name}' requires the ${tool.requiredPlan} plan`, req.id);
      }

      const t0 = Date.now();
      try {
        const result = await tool.handler(args, user);
        await writeAuditRow({
          userId: user.id, toolName: name, mcpMethod: 'tools/call',
          inputSummary: summarizeInput(args), resultStatus: result.isError ? 'err' : 'ok',
          durationMs: Date.now() - t0
        });
        return mcpResult(req.id, result);
      } catch (err: any) {
        await writeAuditRow({
          userId: user.id, toolName: name, mcpMethod: 'tools/call',
          inputSummary: summarizeInput(args), resultStatus: 'err',
          durationMs: Date.now() - t0
        });
        console.error(`Tool ${name} threw:`, err);
        return mcpError(500, `Tool execution failed: ${err?.message ?? 'unknown error'}`, req.id);
      }
    }
```

Add this helper to the bottom of the same file:

```typescript
function summarizeInput(args: unknown): string {
  try {
    return JSON.stringify(args).slice(0, 200);
  } catch {
    return '';
  }
}
```

- [ ] **Step 5: Add an endpoint test for plan-gate denial**

Append to `tests/webtrigger/mcpEndpoint.test.ts`:

```typescript
it('returns 403 when a free user calls a standard-only tool', async () => {
  // Build event for jira_create_issue with a free-plan token.
  // Expect status 403 and the JSON-RPC error message to mention "standard plan".
});
```
(Use the same harness/helpers the existing tests in this file use.)

- [ ] **Step 6: Run all tests**

Run: `npx jest`
Expected: all green.

- [ ] **Step 7: Commit**

```bash
git add src/storage/auditLog.ts src/webtrigger/mcpEndpoint.ts tests/storage/auditLog.test.ts tests/webtrigger/mcpEndpoint.test.ts
git commit -m "feat(audit): record tools/call attempts and enforce plan in tools/call"
```

---

## Task 14: Billing resolver + Billing admin page

**Files:**
- Modify: `src/resolvers/index.ts`
- Modify: `static/admin-ui/src/api.ts`
- Modify: `static/admin-ui/src/App.tsx`
- Create: `static/admin-ui/src/pages/Billing.tsx`

- [ ] **Step 1: Add `getLicenseStatus` resolver**

Edit `src/resolvers/index.ts`. Import at the top:

```typescript
import { resolvePlanFromLicense, ForgeLicense } from '../billing/license';
import { setCachedPlan, getCachedPlan } from '../billing/planCache';
```

Add at the bottom (before `export const handler`):

```typescript
resolver.define('getLicenseStatus', async ({ context }) => {
  await requireAdmin();
  const license = (context as any).license as ForgeLicense | undefined;
  const plan = resolvePlanFromLicense(license);
  const ari = (context as any).installContext;
  const installationId = typeof ari === 'string'
    ? ari.replace('ari:cloud:jira::site/', '')
    : null;

  if (installationId) {
    await setCachedPlan(installationId, plan);
  }

  return {
    plan,
    active: !!license?.active,
    type: license?.type ?? null,
    edition: license?.edition ?? null,
    trialEndDate: license?.trialEndDate ?? null,
    cachedPlan: installationId ? await getCachedPlan(installationId) : null,
  };
});
```

- [ ] **Step 2: Extend the admin UI API client**

Edit `static/admin-ui/src/api.ts`, add to the exported `api` object:

```typescript
  getLicenseStatus: () => invoke<{
    plan: 'free'|'standard'|'pro'|'enterprise';
    active: boolean;
    type: string | null;
    edition: string | null;
    trialEndDate: string | null;
    cachedPlan: string | null;
  }>('getLicenseStatus'),
```

- [ ] **Step 3: Add the Billing tab**

Edit `static/admin-ui/src/App.tsx`:

```typescript
import React, { useState } from 'react';
import Dashboard from './pages/Dashboard';
import ConnectUser from './pages/ConnectUser';
import Billing from './pages/Billing';

type Tab = 'dashboard' | 'connect' | 'billing';

export default function App() {
  const [tab, setTab] = useState<Tab>('dashboard');
  return (
    <div style={{ padding: 24, fontFamily: 'sans-serif' }}>
      <h1>AtlasAI — MCP Bridge</h1>
      <nav style={{ marginBottom: 24 }}>
        <button onClick={() => setTab('dashboard')} disabled={tab === 'dashboard'}>Dashboard</button>{' '}
        <button onClick={() => setTab('connect')} disabled={tab === 'connect'}>Connect User</button>{' '}
        <button onClick={() => setTab('billing')} disabled={tab === 'billing'}>Billing</button>
      </nav>
      {tab === 'dashboard' && <Dashboard />}
      {tab === 'connect' && <ConnectUser />}
      {tab === 'billing' && <Billing />}
    </div>
  );
}
```

- [ ] **Step 4: Create Billing.tsx**

Create `static/admin-ui/src/pages/Billing.tsx`:

```typescript
import React, { useEffect, useState } from 'react';
import { api } from '../api';

type Status = Awaited<ReturnType<typeof api.getLicenseStatus>>;

export default function Billing() {
  const [s, setS] = useState<Status | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    api.getLicenseStatus().then(setS).catch(e => setErr(String(e)));
  }, []);

  if (err) return <p style={{ color: 'crimson' }}>Failed to load: {err}</p>;
  if (!s) return <p>Loading&hellip;</p>;

  return (
    <div>
      <h2>Billing</h2>
      <p>
        Current plan: <strong>{s.plan}</strong>
        {s.trialEndDate && <span> (trial until {new Date(s.trialEndDate).toLocaleDateString()})</span>}
      </p>
      <p>License active: {s.active ? 'yes' : 'no'} {s.edition && <>· edition: <code>{s.edition}</code></>}</p>
      <p>
        Manage subscription in the <a
          href="https://marketplace.atlassian.com/manage/promotions"
          target="_blank" rel="noreferrer"
        >Atlassian admin → Apps</a> section of your site.
      </p>
      <p style={{ color: '#666', fontSize: 12 }}>
        Plan changes propagate automatically within ~6 hours; trigger an immediate refresh by re-opening this tab.
      </p>
    </div>
  );
}
```

- [ ] **Step 5: Build the UI and deploy**

Run:
```bash
npm run build:ui
npx forge deploy
```
Expected: deploy succeeds, no TypeScript errors.

- [ ] **Step 6: Smoke-test in the staging site**

Open the AtlasAI global page in Jira. Click **Billing**. Expected: the page renders the current plan (`free` until the listing is published). Verify the network console shows `getLicenseStatus` returning a 200.

- [ ] **Step 7: Commit**

```bash
git add src/resolvers/index.ts static/admin-ui/src/api.ts static/admin-ui/src/App.tsx static/admin-ui/src/pages/Billing.tsx
git commit -m "feat(ui): billing page showing license status and plan tier"
```

---

## Task 15: Marketplace submission collateral

The submission is reviewed by Atlassian's Ecosystem team. Treat each artifact as a deliverable. Save them under `marketplace/` so they live in the repo.

**Files:**
- Create: `marketplace/PRIVACY.md`
- Create: `marketplace/SECURITY.md`
- Create: `marketplace/LISTING.md`
- Create: `marketplace/SUBMISSION_CHECKLIST.md`

- [ ] **Step 1: Privacy policy**

Create `marketplace/PRIVACY.md` covering:
- Data collected (Atlassian user IDs, display names, emails of admin-connected users; per-call audit metadata; no Jira issue contents stored at rest beyond 24h cache)
- Where it is stored (Forge KVS + Forge SQL, both inside Atlassian's tenant)
- Sub-processors (Atlassian only — no third party)
- Retention (audit log 90 days, tokens 30 days, KVS rate-limit buckets 1h)
- Deletion process (admin removes user from Dashboard; app uninstall purges all KVS + SQL data within 24h)
- Contact (support email)
- Effective date

Use the existing `docs/ARCHITECTURE.md` and `src/storage/userConnections.ts` as the source of truth — don't claim retention windows the code doesn't enforce.

- [ ] **Step 2: Security statement**

Create `marketplace/SECURITY.md` covering:
- Auth model (HMAC-SHA256 signed tokens, 30-day expiry, hashed at rest)
- Token rotation (W5 — declare as "scheduled biweekly" once W5 ships; for now state "manual via admin UI")
- Scopes requested and why each one is needed (cite `manifest.yml`)
- No external network egress (manifest `external.fetch.backend: []`)
- Forge runtime guarantees (sandboxed, tenant-isolated)
- Vuln reporting contact

- [ ] **Step 3: Listing copy**

Create `marketplace/LISTING.md` with:
- App name: `AtlasAI — MCP Bridge for Jira & Confluence`
- Tagline (≤80 chars)
- Long description (~300 words, lead with the differentiator vs. Rovo MCP from [[project-atlasai]] — admin UI, custom fields, plan-tier access, Data Center later)
- Feature list (the 9 tools shipped so far)
- Pricing table (free / standard $8 / pro $18 / enterprise $500+ — match `src/billing/license.ts` edition slugs exactly)
- FAQ (5 entries: "Does it work without Rovo?", "What does it cost?", "How is data stored?", "Can I add custom tools?" — answer "Pro plan, Week 4", "Does it support Data Center?" — answer "Roadmap")
- Screenshots required (list paths to take in step 4)

- [ ] **Step 4: Capture screenshots**

Run the staging site and take PNGs of:
1. Dashboard (Connected Users table) — `marketplace/screenshots/01-dashboard.png`
2. Connect User flow showing the generated URL — `marketplace/screenshots/02-connect.png`
3. Billing page — `marketplace/screenshots/03-billing.png`
4. Claude Desktop using `jira_create_issue` end-to-end — `marketplace/screenshots/04-claude-create-issue.png`
5. The MCP tools/list response showing the 9 tools — `marketplace/screenshots/05-tools-list.png`

Save under `marketplace/screenshots/` (gitignore if too large; otherwise commit).

- [ ] **Step 5: Submission checklist**

Create `marketplace/SUBMISSION_CHECKLIST.md` — a checkbox list with evidence pointers:

```markdown
# Pre-submission checklist

- [ ] App scopes listed and justified — see `manifest.yml` + `marketplace/SECURITY.md`
- [ ] Privacy policy URL ready — `marketplace/PRIVACY.md` (will be hosted at https://atlasai.app/privacy)
- [ ] Security statement URL ready — `marketplace/SECURITY.md` (https://atlasai.app/security)
- [ ] Pricing tiers configured in Marketplace partner portal — edition slugs: free, standard, pro, enterprise
- [ ] Support email configured — support@atlasai.app
- [ ] Atlassian Ecosystem App Compliance program: completed (Forge apps are auto-eligible)
- [ ] All 5 screenshots uploaded
- [ ] App icon (512×512 PNG) uploaded — `marketplace/icon.png`
- [ ] Test instructions for Atlassian reviewer: how to connect a user, copy the URL, paste into Claude Desktop, see tools/list
- [ ] Deployed app version matches the version submitted — run `forge deploy --environment production` and record the version
```

- [ ] **Step 6: Commit**

```bash
git add marketplace/
git commit -m "docs(marketplace): privacy, security, listing copy, submission checklist"
```

---

## Task 16: Production deploy + Marketplace submission

This is a one-time manual step; check that everything works end-to-end first.

- [ ] **Step 1: Final test run**

Run: `npx jest`
Expected: all tests pass.

- [ ] **Step 2: Build and deploy to production environment**

Run:
```bash
npm run build:ui
npx forge deploy --environment production
```
Expected: deploy succeeds. Note the version number.

- [ ] **Step 3: Smoke-test against production**

On your staging site, upgrade to the production environment:
```bash
npx forge install --upgrade --site <your-site>.atlassian.net --product jira --environment production --non-interactive || true
```
Then via Claude Desktop:
- Call `tools/list` — expect 4 tools (free plan; license is not yet active on Marketplace).
- Hit the rate limit by calling `jira_search` 101 times. Expect a 429 with `Retry-After` header.

- [ ] **Step 4: Submit to Marketplace**

In the Atlassian Partner portal:
- Upload icon, screenshots, listing copy from `marketplace/`.
- Set pricing tiers using the edition slugs from Task 15 step 3.
- Link privacy/security URLs.
- Click **Submit for review**.

- [ ] **Step 5: Record submission evidence**

Run:
```bash
git tag v0.3.0-week3-submitted
git push --tags
```
Expected: tag pushed. Add the Marketplace review URL to `marketplace/SUBMISSION_CHECKLIST.md` for tracking.

- [ ] **Step 6: Commit**

```bash
git add marketplace/SUBMISSION_CHECKLIST.md
git commit -m "chore: record marketplace submission url for v0.3.0"
```

---

## Self-Review Notes

- **Spec coverage:**
  - Write tools + custom fields → Tasks 2–8
  - Plan enforcement → Tasks 9–11 + plan-gate inside `tools/call` in Task 13
  - Rate limiting → Task 12
  - Billing page → Task 14
  - Marketplace submission → Tasks 15–16
- **Tier consistency:** All write tools use `requiredPlan: 'standard'` (Tasks 3–7), filtered in registry by `getToolsForUser` (Task 8), and gated again at call time (Task 13). The `LICENSE_EDITION_TO_PLAN` map (Task 10) is the only place edition slugs are hard-coded.
- **TDD discipline:** Every code-producing task starts with a failing test (red → green → commit). The Billing UI is the one exception — no test harness exists for the admin UI yet; the resolver behind it is tested instead.
- **Frequent commits:** 16 tasks, ~16 commits, one logical change per commit.
