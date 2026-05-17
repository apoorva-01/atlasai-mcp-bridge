# AtlasAI MCP Bridge — Architecture & Build Plan

## High-Level System Overview

The app has five distinct layers:

- **Forge app (control plane)** — installed from the Atlassian Marketplace, runs entirely inside Atlassian's infrastructure, manages all configuration, authentication, and data.
- **MCP endpoint** — a Forge web trigger that AI clients (Claude Desktop, Cursor, VS Code) connect to.
- **Tool engine** — translates MCP tool calls into Jira and Confluence REST API calls.
- **Storage layer** — Forge SQL for relational data (audit logs, custom tool definitions, team profiles); Forge KVS for session and config lookups.
- **Admin UI** — a Forge Custom UI panel built in React, lives inside Jira.

Nothing runs outside Atlassian's infrastructure.

## Layer 1 — The Forge App Skeleton

### Technology Stack

- **Runtime:** Node.js 22 on Forge serverless functions.
- **Frontend:** Forge Custom UI using React 18 + `@forge/bridge`.
- **Storage:** Forge KVS (`@forge/kvs`) for fast lookups; Forge SQL for structured data (per-installation isolated MySQL-compatible DB).
- **ORM:** `forge-sql-orm` (Drizzle adapter).
- **API access:** `@forge/api` for Jira and Confluence REST calls as the app user.

### Forge Manifest — Required Scopes

- **Jira:** `read:jira-work`, `write:jira-work`, `read:jira-user`, `manage:jira-project`, `read:board-scope:jira-software`, `write:board-scope:jira-software`
- **Confluence:** `read:page:confluence`, `write:page:confluence`, `read:space:confluence`, `read:comment:confluence`, `write:comment:confluence`, `read:attachment:confluence`
- **JSM:** `read:servicedesk-request`, `write:servicedesk-request`, `manage:servicedesk-customer`, `read:knowledgebase:jira-service-management`
- **Storage:** `storage:app`

### Directory Structure

```
atlasai-mcp-bridge/
├── manifest.yml
├── package.json
├── src/
│   ├── webtrigger/
│   │   ├── mcpEndpoint.ts        ← The MCP HTTP handler
│   │   ├── authMiddleware.ts     ← Token validation
│   │   └── rateLimiter.ts        ← Per-user rate limiting
│   ├── tools/
│   │   ├── registry.ts
│   │   ├── jira/
│   │   │   ├── search.ts
│   │   │   ├── getIssue.ts
│   │   │   ├── createIssue.ts
│   │   │   ├── updateIssue.ts
│   │   │   ├── getSprint.ts
│   │   │   └── transitionIssue.ts
│   │   ├── confluence/
│   │   │   ├── search.ts
│   │   │   ├── getPage.ts
│   │   │   └── createPage.ts
│   │   ├── jsm/
│   │   │   ├── getRequests.ts
│   │   │   └── createRequest.ts
│   │   └── bitbucket/            ← Pro tier
│   │       └── getPullRequests.ts
│   ├── storage/
│   │   ├── schema.ts
│   │   ├── migrations.ts
│   │   ├── auditLog.ts
│   │   ├── userConnections.ts
│   │   ├── customTools.ts
│   │   └── teamProfiles.ts
│   ├── auth/
│   │   ├── tokenManager.ts
│   │   └── permissionCheck.ts
│   ├── billing/
│   │   └── planChecker.ts
│   ├── resolvers/
│   │   └── index.ts
│   └── scheduled/
│       ├── tokenRotation.ts
│       └── auditCleanup.ts
├── static/
│   └── admin-ui/
│       ├── src/
│       │   ├── App.tsx
│       │   ├── pages/
│       │   │   ├── Dashboard.tsx
│       │   │   ├── ConnectUser.tsx
│       │   │   ├── CustomTools.tsx
│       │   │   ├── TeamProfiles.tsx
│       │   │   ├── AuditLog.tsx
│       │   │   └── Billing.tsx
│       │   └── components/
│       └── package.json
└── forge-sql/
    └── migrations/
        ├── 001_create_users.sql
        ├── 002_create_audit_log.sql
        ├── 003_create_custom_tools.sql
        └── 004_create_team_profiles.sql
```

## Layer 2 — The MCP Endpoint (Web Trigger)

Web trigger URLs are **not authenticated by the Forge platform** — you must implement auth inside the handler.

### MCP Protocol Methods Handled

- `initialize` — handshake; respond with server capabilities, protocol version, instructions.
- `tools/list` — return tool registry filtered by user's plan + permission profile.
- `tools/call` — execute named tool, return result.

### Transport

**HTTP, not SSE.** Atlassian migrated from SSE to HTTP in late 2025 because SSE is firewall-hostile. Build HTTP from day one.

### Endpoint Handler — Detailed Flow

1. Extract `Authorization` header bearer token.
2. Validate token signature + expiry; resolve user.
3. Look up user record in KVS: plan tier, permission profile, active flag.
4. Check rate limit in KVS (Free 100/hr, Standard 1000/hr, Pro unlimited).
5. Parse MCP method, route to handler.
6. For `tools/call`: look up tool, check permission, execute.
7. Write audit log row (Pro+ only).
8. Return MCP-compliant JSON response.

### Code Pattern

```typescript
// src/webtrigger/mcpEndpoint.ts
export const mcpHandler = async (event: WebtriggerEvent) => {
  const token = extractBearerToken(event.headers.authorization);
  const user = await validateToken(token);
  if (!user) return mcpError(401, "Unauthorized");

  const allowed = await checkRateLimit(user.id, user.plan);
  if (!allowed) return mcpError(429, "Rate limit exceeded");

  const body = JSON.parse(event.body);
  const { method, params, id } = body;

  let result;
  switch (method) {
    case "initialize":  result = handleInitialize(user); break;
    case "tools/list":  result = await handleToolsList(user); break;
    case "tools/call":  result = await handleToolCall(user, params); break;
    default: return mcpError(404, `Unknown method: ${method}`);
  }

  if (user.plan === "pro" || user.plan === "enterprise") {
    await writeAuditLog({
      userId: user.id,
      method,
      toolName: params?.name,
      timestamp: Date.now(),
      installationId: user.installationId,
    });
  }

  return {
    statusCode: 200,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id, result }),
  };
};
```

### Token Format

HMAC-SHA256 signed string containing: Atlassian account ID, installation ID, plan tier, 30-day expiry, random nonce. Store **hash only** in KVS under `user_token:{accountId}`. Return full token to admin UI for the user to copy into their MCP client config:

```
https://x1.atlassian.net/forge/webtrigger/{app-key}/mcp?token={personal-token}
```

## Layer 3 — The Tool Engine

### Tool Registry

```typescript
// src/tools/registry.ts
export const BUILT_IN_TOOLS: ToolDefinition[] = [
  {
    name: "jira_search",
    description: "Search Jira issues using natural language or JQL. Use this when the user asks about tasks, bugs, stories, epics, or any work items.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Natural language query or JQL" },
        projectKey: { type: "string", description: "Optional: limit to this project" },
        maxResults: { type: "number", description: "Max issues to return (default 10)" }
      },
      required: ["query"]
    },
    handler: jiraSearch,
    requiredPlan: "free",
    requiredScope: "read"
  },
  // ...
];

export async function getToolsForUser(user: UserContext): Promise<ToolDefinition[]> {
  const builtIn = BUILT_IN_TOOLS.filter(t =>
    isPlanSufficient(user.plan, t.requiredPlan) &&
    user.permissionProfile.allowedTools.includes(t.name)
  );
  const custom = user.plan !== "free"
    ? await getCustomToolsForInstallation(user.installationId)
    : [];
  return [...builtIn, ...custom];
}
```

### Jira Tools

- **jira_search** — JQL detection (contains `=` or `ORDER BY`) or fallback `text ~ "{q}" ORDER BY updated DESC`. Returns key, summary, status, assignee, priority. Max 20.
- **jira_get_issue** — `/rest/api/3/issue/{key}?expand=renderedFields,changelog`. Returns full structured issue including custom fields, last 10 comments, recent changelog.
- **jira_create_issue** — Validates custom fields against project field config **before** create (fixes the official Rovo MCP bug). Returns created key + URL.
- **jira_update_issue** — Supports any field including custom; supports comment-in-same-call; pre-validates to give useful errors.
- **jira_transition_issue** — Resolves status name → transition ID via `/transitions` endpoint.
- **jira_get_sprint** — Active sprint, completion %, velocity vs. previous, blocked count.

### Confluence Tools

- **confluence_search** — CQL `text~"{q}" AND type=page`. Returns title, space, last modified, author, 200-char excerpt.
- **confluence_get_page** — `/wiki/api/v2/pages/{id}?body-format=storage`. Converts storage format to readable text.
- **confluence_create_page** — Converts markdown → storage format → `/wiki/api/v2/pages`. Returns URL.

### Custom Tool Handler

Admin-defined tools, stored in Forge SQL. Each has:
- `name`, `description` (what the AI reads)
- `handler_type`: `fetchConfluencePage` | `fetchJiraFilter` | `webhook`
- `handler_config`: e.g., page ID, filter ID, JQL string, webhook URL
- `response_template`: simple placeholder string

AI cannot tell the difference between built-in and custom tools.

## Layer 4 — Storage Schema

### Forge KVS Keys

```
user_token:{tokenHash}              → { userId, installationId, plan, expiry, nonce }
rate_limit:{userId}:{hour}          → number
plan:{installationId}               → "free" | "standard" | "pro" | "enterprise"
feature:{installationId}:{feature}  → boolean
jira_projects:{installationId}      → cached project list (TTL 1h)
session:{sessionId}                 → admin UI session (TTL 24h)
```

### Forge SQL Schema

```sql
-- 001: user_connections
CREATE TABLE user_connections (
  id             VARCHAR(36)  PRIMARY KEY,
  atlassian_id   VARCHAR(128) NOT NULL UNIQUE,
  display_name   VARCHAR(256),
  email          VARCHAR(256),
  token_hash     VARCHAR(64)  NOT NULL,
  token_expiry   BIGINT       NOT NULL,
  plan_tier      VARCHAR(16)  NOT NULL DEFAULT 'free',
  team_id        VARCHAR(36),
  is_active      BOOLEAN      NOT NULL DEFAULT true,
  created_at     BIGINT       NOT NULL,
  last_active    BIGINT
);

-- 002: audit_log (Pro+ only)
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

-- 003: custom_tools (Standard+ only)
CREATE TABLE custom_tools (
  id                VARCHAR(36)  PRIMARY KEY,
  name              VARCHAR(128) NOT NULL UNIQUE,
  description       TEXT         NOT NULL,
  handler_type      VARCHAR(32)  NOT NULL,
  handler_config    JSON         NOT NULL,
  response_template TEXT,
  is_active         BOOLEAN      NOT NULL DEFAULT true,
  created_by        VARCHAR(128) NOT NULL,
  created_at        BIGINT       NOT NULL,
  updated_at        BIGINT
);

-- 004: team_profiles (Pro+ only)
CREATE TABLE team_profiles (
  id               VARCHAR(36)  PRIMARY KEY,
  name             VARCHAR(128) NOT NULL,
  allowed_tools    JSON         NOT NULL,
  allowed_projects JSON,
  allowed_spaces   JSON,
  denied_tools     JSON,
  created_at       BIGINT       NOT NULL
);

-- 005: token_rotations
CREATE TABLE token_rotations (
  id         VARCHAR(36)  PRIMARY KEY,
  user_id    VARCHAR(128) NOT NULL,
  rotated_at BIGINT       NOT NULL,
  reason     VARCHAR(64)
);
```

## Layer 5 — The Admin UI

React app in a Forge Custom UI panel, communicating with backend via `@forge/bridge invoke`.

- **Dashboard** — connected users count, monthly call count, top tools, health.
- **Connect User** — user dropdown → "Generate MCP URL" → display URL + one-click Claude Desktop / Cursor config snippet.
- **Custom Tools (Standard+)** — list + add/edit/delete with name, description (with char count, hard cap 512), handler type dropdown, handler config, **test button**.
- **Team Profiles (Pro+)** — list of profiles with allowed/denied tools, scoped projects/spaces, user assignments.
- **Audit Log (Pro+)** — paginated, filterable by user/tool/date/status, CSV export.
- **Billing** — current plan, usage vs. limit, upgrade/downgrade links to Marketplace billing page.

## Layer 6 — Scheduled Triggers

- **Token Rotation (weekly)** — find connections with expiry within 7 days, regenerate token, update KVS+SQL, notify user in Jira.
- **Audit Log Cleanup (daily)** — delete `audit_log` rows older than 90 days. Enterprise can configure.

## Build Sequence — Week by Week

- **Week 1:** Forge scaffold (`forge create --template custom-ui`), manifest with web trigger + admin UI + storage perms, MCP endpoint skeleton with `initialize`+`tools/list`, token gen/validate, SQL migrations 001/002. **Checkpoint:** Claude Desktop connects, lists zero tools.
- **Week 2:** Implement `jira_search`, `jira_get_issue`, `confluence_search`, `confluence_get_page`. Build Dashboard + Connect User. **Checkpoint:** end-to-end demo; record Loom for Marketplace listing.
- **Week 3:** Write tools with custom field support, plan enforcement, rate limiting in KVS, Billing UI page. **Submit to Marketplace for review.**
- **Week 4:** JSM tools, custom tool engine + UI, team profiles + permission enforcement. **Checkpoint:** admin-defined `get_oncall_page` works end-to-end.
- **Week 5:** Audit log writer + UI page (CSV export), Bitbucket `get_pull_requests`, scheduled token rotation, polish with `@atlaskit/*`. **App live on Marketplace.**
- **Week 6:** Load test (50 concurrent × 10 calls/min), unit tests per tool, integration tests vs. staging Jira, error monitoring, docs site, launch announcement (Atlassian Community, dev forums, X, LinkedIn).

## Performance and Limits

- **Web trigger:** 1000 invocations/min/installation. Cache `jira_search` results 30s in KVS to reduce redundant calls.
- **Function timeout:** 25s for web triggers. Jira calls usually < 2s. Paginate bulk ops.
- **KVS:** 500 ops/min/installation. Use `kvs.getMany` to batch. Memoize plan/profile reads for the duration of one invocation.
- **SQL:** 30s query timeout. Audit log grows large → daily cleanup. Keep `(user_id, created_at)` index for fast log queries.

## Security Architecture

- **Authentication:** Web triggers unauthenticated by platform → personal MCP token is HMAC-SHA256 signed using a secret in Forge's secrets store (`forge variables set --secret`). Validation < 1ms.
- **Authorization:** Every tool call checks permission profile (project/space allowlists), even if Atlassian account has broader access.
- **Data isolation:** Each installation gets its own isolated Forge SQL DB instance.
- **Secrets:** Never store raw Atlassian API tokens — `@forge/api` handles auth internally. User MCP tokens stored as SHA-256 hash only.
- **Input sanitization:** Validate JQL against Jira syntax before execution. Audit log stores sanitized summary, never raw query that might leak sensitive data.
- **SOC 2:** Running on Forge satisfies ~30% of SOC 2 Type II controls automatically. Document in security review submission.

## Cost Structure

For a typical installation: 100 users × 50 MCP calls/day = 150,000 calls/month.
- Compute: 150k invocations vs. 5M free tier → **$0**.
- KVS: ~450k reads vs. 10M free tier → **$0**.
- SQL writes (audit log, 30% Pro): 45k writes/month → **near $0**.

At this scale platform costs are essentially zero while you keep 100% of revenue below the $1M lifetime threshold.

## Launch Checklist

**Marketplace listing:** name, 120-char tagline, 500-word description, 5 screenshots (admin UI, Claude Desktop connecting, tool call, audit log, custom tool builder), 2-min demo video, privacy policy URL, support email.

**Security review:** data flow diagram (no external servers), API scope justification, token storage (hashed not plaintext), data retention policy (90-day audit cleanup).

**Atlassian Developer Policies:** no hardcoded API tokens, no credential collection, no external data egress, AUP-compliant.

**Test on three sites:** Free, Standard, Premium. Verify plan enforcement on each.

**"Runs on Atlassian" badge:** confirm app uses `apiRoute` modules and meets infrastructure requirements. Apply immediately on listing — accelerates enterprise adoption.
