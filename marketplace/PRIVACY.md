# Privacy Policy — AtlasAI MCP Bridge for Jira & Confluence

**Effective date:** 2026-05-17

## 1. Overview

AtlasAI — MCP Bridge for Jira & Confluence ("the App") is a Forge-native application that runs entirely within Atlassian's infrastructure. This policy describes what data the App collects, where it is stored, how long it is retained, and how it can be deleted.

## 2. Data Collected

### 2.1 User Connection Records

When a site administrator connects a user via the Admin Dashboard, the App stores:

- Atlassian user ID (`atlassian_id`)
- Display name (`display_name`)
- Email address (`email`)
- A SHA-256 hash of the user's personal access token (`token_hash`) — the raw token is never stored at rest
- Token expiry timestamp (Unix milliseconds)
- Plan tier assigned to the connection (`free`, `standard`, `pro`, or `enterprise`)
- Connection creation timestamp and last-active timestamp
- Active/inactive status flag

Raw Jira issues, Confluence pages, comments, or any other content retrieved during tool calls is **not stored at rest**. Content exists only in memory for the duration of the MCP request-response cycle.

### 2.2 Per-Call Audit Metadata

Every MCP method invocation (including denied requests) is recorded in the audit log with:

- Atlassian user ID
- Tool name (e.g. `jira_search`)
- MCP method name (e.g. `tools/call`)
- A truncated input summary (≤ 500 characters) — not the full payload
- Result status (`success`, `error`, `denied`, `rate_limited`)
- Request duration (milliseconds)
- Timestamp (Unix milliseconds)

### 2.3 Operational KVS Entries

The App uses Forge Key-Value Storage for ephemeral operational state:

| Key pattern | Contents | TTL |
|---|---|---|
| `user_token:{token_hash}` | Active-flag for a token | 30 days |
| `rate_limit:{userId}:{hourBucket}` | Request count for the current hour | 1 hour |
| `plan:{installationId}` | Cached plan tier | 6 hours |

## 3. Where Data Is Stored

All data is stored within Atlassian's infrastructure using Forge-managed services:

- **Forge Key-Value Storage (KVS)** — tenant-isolated, managed by Atlassian
- **Forge SQL (MySQL)** — tenant-isolated, managed by Atlassian; contains the `user_connections` and `audit_log` tables

The App has no external fetch backends (`external.fetch.backend: []` in `manifest.yml`). No data is transmitted to any system outside Atlassian's Forge runtime.

## 4. Sub-processors

The App has **no third-party sub-processors**. The sole processor is Atlassian (as the host of Forge KVS and Forge SQL). No data is sent to external analytics, monitoring, or AI services.

## 5. Data Retention

| Data category | Retention |
|---|---|
| User connection records | Until the admin removes the user from the Dashboard or uninstalls the App |
| Token hash in KVS | 30-day TTL, auto-expired by Forge KVS |
| Token hash in SQL (`user_connections.token_hash`) | Until the connection record is deleted |
| Rate-limit buckets | 1-hour TTL, auto-expired by Forge KVS |
| Plan cache | 6-hour TTL, auto-expired by Forge KVS |
| Audit log records | Target retention: 90 days. **Note:** the automated cleanup job that enforces this window is scheduled for the Week 5 release. Until that job ships, audit records are retained until an admin performs a manual purge or the App is uninstalled. |

## 6. Data Deletion

### App Uninstall

When the App is uninstalled:

- Forge KVS data is purged immediately by Atlassian's Forge platform.
- Forge SQL data is purged within 24 hours per Atlassian's Forge data lifecycle guarantees.

### Removing an Individual User

An administrator can remove a user from the Admin Dashboard. This:

1. Deletes the `user_connections` row for that user.
2. Deletes the corresponding `user_token:{hash}` KVS entry.

Audit log records for that user are **not** automatically deleted on removal; they are retained until the 90-day cleanup job runs (W5) or until App uninstall.

## 7. Data Export

Administrators can list all connected users and their metadata via the Admin Dashboard. Audit log export via UI is planned for the Week 5 release; until then, audit data is accessible only through the Forge SQL API layer.

## 8. Security

See [SECURITY.md](./SECURITY.md) for details on token handling, at-rest hashing, authorization enforcement, and the audit trail.

## 9. Contact

For privacy enquiries, data deletion requests, or questions about this policy:

**Email:** support@atlasai.app

This policy is hosted at https://atlasai.app/privacy and corresponds to the file `marketplace/PRIVACY.md` in the App repository.
