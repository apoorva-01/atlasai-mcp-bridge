# Claude Design Prompt — AtlasAI Admin UI

Use this prompt with a design-capable Claude (Frontend Design skill / Claude Designer). It assumes the wireframes in `docs/design/wireframe.html` as the source of truth for screens & states.

---

## Brief

You are designing the admin UI of **AtlasAI MCP Bridge**, a Forge-native Atlassian Marketplace app that exposes an MCP (Model Context Protocol) endpoint to AI clients (Claude Desktop, Cursor, VS Code) so they can read/write Jira, Confluence, and JSM. The UI lives **inside the Atlassian admin** as a global page module — so it must visually belong next to Atlassian's own surfaces, not look like a third-party SaaS dashboard.

**Runtime constraint:** the UI is rendered through Forge UI Kit 2 (`@forge/react`). It is **server-rendered React using Atlassian's native widget set**. You cannot ship custom CSS, custom fonts, or runtime style injection — only the components and tokens exposed by `@forge/react`. Stay within: `Box`, `Inline`, `Stack`, `Heading`, `Text`, `Link`, `Code`, `Tabs`, `Tab`, `TabList`, `TabPanel`, `Button`, `LoadingButton`, `Textfield`, `Form`, `FormSection`, `Label`, `Select`, `Checkbox`, `Spinner`, `Lozenge`, `SectionMessage`, `DynamicTable`, `EmptyState`, plus `xcss` for spacing/colors using design tokens (`elevation.surface.*`, `space.*`, `radius.*`, `color.*`).

Therefore: design specifications must compose existing Atlassian Design System primitives — **do not** invent components, don't request custom colors outside the design-token palette, don't ask for custom typography.

## Audience

The user of this UI is a **Jira/Confluence site admin** (not the AI client end-user). They are technical, time-poor, and accustomed to Atlassian's UX. They are setting up the app once (Connect User), then occasionally returning to manage who is connected, define custom tools, scope team profiles, and monitor billing/usage.

## What to deliver

For each of the 12 wireframe screens in `docs/design/wireframe.html`, produce a **design specification** as a structured markdown document:

```
## <Screen name> — <state>

**Goal:** <one sentence — what should the admin be able to do or learn>

**Primary action:** <the single most important interaction, or "none — read-only">

**Layout:**
- <use design-token-based spacing: space.100/200/300/400; mention Stack vs Inline; note responsive behavior>

**Components:**
- <For each region, list the exact @forge/react component(s) and props. Example: "DynamicTable with isSortable on `name` and `connected` columns; rows include a trailing Button cell">

**Empty / loading / error states:**
- <handled by which component(s); copy>

**Microcopy:**
- Title: <exact text>
- Helper / discovery messages: <exact text>
- Button labels: <verbs, max 3 words>
- Empty-state text: <≤2 sentences>

**Accessibility:**
- <Label associations, focus order, ARIA notes if any>
```

Then produce a **shared design system note** at the top covering:
- Tab order rationale
- Plan-tier visual treatment (`Lozenge` color mapping per tier — free/standard/pro/enterprise)
- Error/success/info conventions (which `SectionMessage` appearance to use when)
- Spacing scale (when to use space.100 vs space.200 vs space.300)

## Constraints — non-negotiable

1. **No custom CSS.** Only `xcss` with documented `@forge/react` design tokens.
2. **No custom typography.** `Heading` sizes are `xxsmall | xsmall | small | medium | large | xlarge`. Don't ask for anything outside that.
3. **No hand-drawn icons.** If you want an icon, name an existing `@atlaskit/icon` (e.g. `WarningIcon`, `CheckCircleIcon`) — UI Kit 2 has limited icon support; verify before specifying.
4. **No images, no animations.** This is a serverless admin surface.
5. **Stay within the wireframe's information density.** Don't ask to add metrics that the backend doesn't compute, fields the resolvers don't return, or actions the manifest doesn't enable.
6. **The duplicate page title is forbidden.** Forge global page chrome shows "AtlasAI MCP Bridge" automatically. Each tab's first heading should describe the tab content, not repeat the app name.

## Backend reality check (what data actually exists)

Don't design around hypothetical data — only these fields exist:

- **Connected user row** (`PublicUserConnection`): `id, atlassian_id, display_name, email, plan_tier, team_id, is_active, created_at, last_active`
- **Dashboard stats** (`getDashboardStats`): `totalUsers, callsLast24h, topToolLast24h (string|null), errorRateLast24h (0–100)`
- **License status** (`getLicenseStatus`): `plan, active, type, edition, trialEndDate, cachedPlan` — note: `edition` is currently always null from UI Kit's product context; treat plan as `free` until a backend fix lands
- **Custom tool row**: `id, name, description, handler_type ('confluence_page' | 'jira_filter'), config_json, required_plan, enabled, created_at`
- **Team profile**: `id, name, allowedToolNames (string[]), createdAt`

If a wireframe shows something that doesn't map to these fields (e.g. "monthly cost breakdown" — there isn't one), call it out as **OUT OF SCOPE** and remove it from your spec.

## Hand-off format

When done:
1. Write the spec to `docs/design/admin-ui-spec.md`
2. Write a per-screen TSX skeleton (just the JSX, no logic) to `docs/design/screens/*.tsx` so the implementer can paste it into `src/ui/admin-page.tsx` and wire the data
3. Note any deviations from the wireframe with a brief justification

Don't ship the implementation yourself — the implementer (Forge engineer) will translate your spec into the live component tree. Your job is the design contract, not the code.

## Final note

This is the surface end users see *before they decide whether to buy AtlasAI*. The Free plan exposes the Dashboard + Connect User flow before any payment — so the screen quality directly determines conversion. Treat it as marketing surface area, not engineering scaffolding.
