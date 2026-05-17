# Marketplace Listing — AtlasAI MCP Bridge for Jira & Confluence

> Paste this content directly into the Atlassian Marketplace partner portal.

---

## App Name

AtlasAI — MCP Bridge for Jira & Confluence

---

## Tagline

Bring your Jira and Confluence into Claude, Cursor, and any MCP-aware AI client.

*(79 characters)*

---

## Long Description

AtlasAI connects your Jira and Confluence Cloud instance to any AI tool that speaks the Model Context Protocol (MCP) — Claude Desktop, Cursor, Windsurf, and others. Your team's existing issues, pages, and workflows become first-class context for every AI interaction.

**Why AtlasAI instead of Rovo's built-in MCP support?**

Atlassian's Rovo MCP integration is gated behind a Rovo Premium or Rovo Enterprise license. If your organization uses Jira and Confluence without Rovo, you have no native MCP path. AtlasAI is a Marketplace-distributed alternative that installs on any Jira Cloud instance with no additional Atlassian license required. It also goes further in several areas Rovo does not cover:

- **Admin governance.** Site admins maintain an explicit allowlist of connected users. No user can connect an AI client without admin approval.
- **Audit log.** Every tool call — search, read, create, update — is logged with timing and result status. Rovo's MCP exposure provides no per-call audit trail visible to admins.
- **Custom field support.** AtlasAI resolves custom fields by shortname (`cf_story_points`, `cf_epic_link`) so AI clients can read and write your org's bespoke fields, not just Jira's built-in schema.
- **Plan-tier accessibility.** Read-only access is permanently free. Write access starts at $8/user/month. No minimum seat count.
- **Roadmap.** Bitbucket integration, team profile tools, and custom tool authoring are on the near-term roadmap (Pro plan, W4–W5).

**Zero-install for end users.** Once an admin connects a user, the user receives a single URL. Paste it into Claude Desktop → Settings → MCP Servers → Add. That's it — no SDKs, no tokens to manage, no CLI.

All data stays within Atlassian's infrastructure. AtlasAI has no external sub-processors and makes no outbound network calls outside the Forge runtime.

---

## Feature List

### Read Tools (free tier)
- **jira_search** — JQL-powered issue search returning key, summary, status, assignee, and priority
- **jira_get_issue** — Full issue detail including description, comments, custom fields (by `cf_*` shortname), and attachments metadata
- **confluence_search** — CQL-powered page and space search
- **confluence_get_page** — Full page content and metadata by page ID or title

### Write Tools (standard tier and above)
- **jira_create_issue** — Create issues with type, summary, description, assignee, priority, and custom fields
- **jira_update_issue** — Update summary, description, assignee, priority, status fields, and custom fields by `cf_*` shortname
- **jira_transition_issue** — Move an issue through its workflow by transition name
- **jira_add_comment** — Add a comment to any issue
- **confluence_create_page** — Create a new page in a specified space with a title and body

### Admin & Governance
- **Admin Dashboard** — Connected Users table with last-active timestamps and plan tier per user
- **Connect User flow** — Admin searches for a Jira user by name or email, clicks Generate, and receives a ready-to-paste MCP server URL
- **Billing page** — Current plan and edition status, sourced live from the Forge license context
- **Audit log** — Per-call record of every tool invocation (user, tool, input summary, status, duration) — UI in W5

### Plan Tiers
- **Free** — Read tools, 100 requests/user/hour, no time limit
- **Standard** — All read + write tools, custom field support, 1,000 requests/user/hour
- **Pro** — Audit log UI, team profile tools, Bitbucket integration (coming W4–W5), unlimited requests
- **Enterprise** — Unlimited requests, SLA, dedicated support, Data Center (roadmap)

---

## Pricing

| Plan | Price | Includes | Rate limit |
|---|---|---|---|
| Free | $0 | Read tools: jira_search, jira_get_issue, confluence_search, confluence_get_page | 100 req/user/hour |
| Standard | $8/user/month | All read tools + write tools + custom field support | 1,000 req/user/hour |
| Pro | $18/user/month | Everything in Standard + audit log UI, team profiles, Bitbucket (W4–W5) | Unlimited |
| Enterprise | From $500/month | Everything in Pro + SLA, dedicated support, Data Center (roadmap) | Unlimited |

Free tier supports all read tools with no time limit. No credit card required to install.

---

## Frequently Asked Questions

**1. Does it work without an Atlassian Rovo subscription?**

Yes. AtlasAI is a standalone Marketplace app and has no dependency on Rovo. It installs on any Jira Cloud instance using a standard Forge app installation. Rovo Premium or Enterprise is not required.

**2. How much does it cost?**

The Free plan supports all four read tools indefinitely with no credit card required. Paid plans start at $8/user/month (Standard) for write tool access. See the Pricing table above for full details.

**3. Where is my data stored?**

All data — user connection records, token hashes, audit logs — is stored within Atlassian's tenant infrastructure using Forge Key-Value Storage and Forge SQL. AtlasAI has no external sub-processors and makes no outbound calls outside the Forge runtime. For full details, see [PRIVACY.md](./PRIVACY.md).

**4. Can I add my own tools?**

Custom tool authoring is planned for the Pro plan and is targeted for the W4 milestone. Built-in tools are updated as part of standard app releases. Today, nine built-in tools cover the most common Jira and Confluence workflows.

**5. Does it support Atlassian Data Center?**

Cloud-only today. Data Center support is on the Enterprise roadmap. Sign up for the Enterprise waitlist at support@atlasai.app to be notified when it ships.

---

## Screenshots

Five screenshots are required for submission. Capture them after deploying to a Jira Cloud test site.

| # | File path | What to show |
|---|---|---|
| 1 | `marketplace/screenshots/01-dashboard.png` | Admin Dashboard with the Connected Users table populated (at least two rows, showing atlassian_id, display name, plan tier, last active) |
| 2 | `marketplace/screenshots/02-connect.png` | Connect User flow — the user search results and the generated MCP server URL |
| 3 | `marketplace/screenshots/03-billing.png` | Billing page showing plan, edition, and status |
| 4 | `marketplace/screenshots/04-claude-create-issue.png` | Claude Desktop end-to-end: prompt asking to create a Jira issue, the `jira_create_issue` tool call, and the returned issue key |
| 5 | `marketplace/screenshots/05-tools-list.png` | Raw MCP `tools/list` response showing all 9 tool names and their input schemas |

---

## App Icon

`marketplace/icon.png` — 512 × 512 PNG (user to provide before submission)

---

## Support

**Email:** support@atlasai.app

---

## Policy URLs

- **Privacy policy:** https://atlasai.app/privacy (source: `marketplace/PRIVACY.md`)
- **Security statement:** https://atlasai.app/security (source: `marketplace/SECURITY.md`)
