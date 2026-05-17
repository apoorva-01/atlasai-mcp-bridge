# AtlasAI — MCP Bridge for Jira & Confluence

## What You're Building and Why

The opportunity is this: Atlassian's official Rovo MCP Server went generally available in February 2026, with Claude as its first official partner. Atlassian exposed Jira, Confluence, and Compass as a structured, OAuth-authenticated, agent-readable and agent-writable surface over Cloudflare infrastructure. But the official server has a critical limitation — the Atlassian MCP server currently provides AI access to Jira, Confluence, and Compass. Notably absent is Bitbucket. Teams using Atlassian for their entire DevOps pipeline will need to supplement with other MCP servers. The official server is also enterprise-gated, requires Rovo licensing, and has no team-level controls, no usage analytics, no custom tool configuration, and no ability to define organization-specific AI behaviors.

Your product fills that gap. You are building a Forge-native MCP connector with a control layer that gives teams admin control, custom AI tool definitions, audit logging, and support for the tools the official server doesn't cover — all in one Marketplace app.

The competition landscape is confirmed: MCP had 269 zero-result searches, Atlassian MCP had 105 searches, MCP server had 34, and Model Context Protocol had 36 — all returning no Marketplace results. There is no mature app in this category on the Atlassian Marketplace.

The revenue terms are critical to understand. Beginning January 1, 2026, partners will pay 0% revenue share for eligible Forge earnings up to $1 million in lifetime Forge revenue. The 0% incentive applies regardless of how much revenue was previously earned on Connect. You keep every dollar until your first million.

## Product Name and Positioning

**Name:** AtlasAI — MCP Bridge
**Tagline:** Connect your AI assistant to your Atlassian workspace in minutes. Ask questions, create issues, search docs — in natural language.
**Positioning:** The admin-grade MCP bridge for Jira and Confluence that the official Rovo MCP doesn't offer. Built for teams who need control, not just connectivity.

## Who You're Building For

- **Primary persona:** The Engineering Team Lead or Jira Admin at a company with 20–500 Atlassian users. They use Claude, Cursor, or VS Code with Copilot daily. They want their AI assistant to read their sprint board and project docs without switching tabs. They do not want to pay Rovo enterprise pricing just to connect their IDE.
- **Secondary persona:** The Developer who wants to type "what's blocking the auth epic" into Claude Desktop and get a real answer from their Jira data — in seconds, without copying and pasting issue keys.
- **Third persona:** The IT/Security Admin at a regulated company who needs an MCP connection but requires audit logs, permission scoping, and data residency guarantees before approving any AI tool.

## Feature Set — Organized by Tier

### Core (Free Tier — to drive installs)

- Connect once via OAuth 2.1. No API tokens stored. Runs entirely within Forge's secure boundary, which handles 30% of SOC 2 requirements automatically per Atlassian's own research.
- Read your Jira issues. Ask natural language questions like "what issues are assigned to me this sprint" or "show me all open bugs in the AUTH project." The app translates the intent to JQL and returns structured results to the AI.
- Read Confluence pages. Ask "what does the onboarding doc say about VPN setup" and get the answer from your actual Confluence space, not from the AI's training data.
- Search across both. Single query that checks Jira issues and Confluence pages and returns ranked results.
- Basic issue creation. Tell your AI "create a bug for the login timeout problem in the AUTH project, assign it to John, label it backend" and it happens.
- Supported AI clients on day one: Claude Desktop, Cursor, VS Code with Copilot, any MCP-compatible client.

### Standard Plan — $8 per user per month

Everything in Free, plus:
- Write to Jira: update issue status, add comments, change assignee, transition workflow, bulk-update multiple issues in one command.
- Write to Confluence: create pages from AI-generated content, update existing pages, add comments.
- JSM support: read and create service management requests. Teams using JSM for IT support can ask "show me all P1 incidents from this week" or create tickets from natural language descriptions.
- Sprint intelligence: ask "what is the team's velocity this sprint vs last sprint" or "who has the most overdue tasks" and get answers from live data.
- Custom tool definitions: admins can define org-specific MCP tools. For example, "get_release_notes" which fetches a specific Confluence page template and formats it for AI consumption. This is the most powerful differentiator against the official Rovo MCP, which has no customization.
- Five user seats included, additional seats billed monthly.

### Pro Plan — $18 per user per month

Everything in Standard, plus:
- Full audit log: every query made through the MCP bridge is logged with timestamp, user, query text, tools invoked, and data accessed. This is the enterprise compliance feature — required by regulated industries.
- Permission scoping per user or team: admins can restrict which Jira projects or Confluence spaces each user's AI can access, independent of their Atlassian permissions. So your AI assistant can read your team's projects but not finance's.
- Bitbucket integration: the official Atlassian MCP server does not support Bitbucket. Your app adds it. Developers can ask "what PRs are open in the auth-service repo" or "show me all failing builds from today."
- Webhook triggers: when a Jira issue transitions to "In Review," automatically send context to a configured AI agent. This enables agentic workflows — the AI doesn't just answer questions, it reacts to events.
- Multi-workspace support: connect multiple Atlassian sites to one MCP endpoint. Useful for agencies managing client instances.
- Team-level AI profiles: define a set of tools and context rules per team. The DevOps team sees infrastructure data; the product team sees roadmap data. Each gets a tailored AI experience from the same app.

### Enterprise Plan — Custom pricing, starts at $500 per month flat

- SAML SSO integration for MCP authentication.
- Data residency controls aligned with Atlassian's 11-region data residency program.
- Dedicated onboarding and technical account manager.
- SLA guarantees backed by Forge's uptime commitments.
- Custom MCP tool development — you build org-specific tools as part of the engagement.
- Quarterly usage reviews and AI workflow consulting.

## Pricing Summary and Revenue Math

- **Free:** Core read tools, 3 connected AI clients, no admin controls. Drives installs and generates word of mouth.
- **Standard:** $8 per user per month. Write tools, JSM, custom tool definitions, 5+ users. Target: 20–100 user teams.
- **Pro:** $18 per user per month. Audit log, Bitbucket, permission scoping, webhooks. Target: 100–500 user teams, regulated industries.
- **Enterprise:** $500+ per month flat rate, custom. Target: 500+ user enterprises.

**Revenue projection at 12 months:** If you reach 500 Standard users at $8 = $4,000 MRR. Add 200 Pro users at $18 = $3,600 MRR. Add 5 Enterprise accounts at $600 average = $3,000 MRR. Total: $10,600 MRR ($127,200 ARR). Every dollar of this below $1 million lifetime goes directly to you — 0% to Atlassian.

At that point your app valuation on acquisition is $380,000 to $635,000 at 3–5× ARR — from a 3–4 month build.

## Go to Market

1. Submit to Marketplace and get listed. Atlassian directs all 260,000 customers to the Marketplace when they search. "MCP" is already being searched 269 times with zero results. You show up as the first and only result.
2. Write a detailed "how I built this" post on the Atlassian Community and the Atlassian Developer Blog. The developer community will spread it.
3. Post demos on YouTube and LinkedIn showing the exact moment Claude reads someone's Jira sprint and answers a question. "Watch Claude fix your Jira sprint from a single sentence" is a thumbnail that works.
4. Target the Atlassian Community forums where people are already asking about AI integrations. Respond helpfully, mention your app where relevant.
5. Apply to be featured in Atlassian's "Codegeist" or partner spotlights.

## Risks and Mitigations

- **Risk 1:** Atlassian builds this natively into Rovo MCP. **Mitigation:** The official Rovo MCP exists but is gated behind Rovo licensing, has no admin controls, no audit log, no custom tools, and no Bitbucket support. Your product is the admin-grade, customizable, standard-plan-friendly version.
- **Risk 2:** Forge platform costs grow with usage. **Mitigation:** Each app receives its own free monthly usage allowance. Usage above these thresholds is billed monthly in arrears. For most apps, Forge platform costs are cents per month at small scale.
- **Risk 3:** Enterprise security teams block external MCP clients. **Mitigation:** Your app runs inside Forge, inside Atlassian's cloud. There is no external server. The MCP endpoint is a Forge web trigger — treated exactly like any other Atlassian API call by corporate firewalls.
- **Risk 4:** The free tier cannibalizes paid conversions. **Mitigation:** Free is read-only with no admin controls and no custom tools. The moment a team wants to create issues, update status, or control what their AI can access, they need Standard or Pro.

## The One-Sentence Pitch

You are building the admin-grade MCP bridge for Atlassian teams — the app that lets any AI assistant read and write your Jira and Confluence data securely, with team-level controls, audit logging, and custom tool definitions, distributed through the Atlassian Marketplace at 0% revenue share to $1 million.
