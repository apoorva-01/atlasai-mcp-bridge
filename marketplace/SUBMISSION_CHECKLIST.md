# Pre-submission checklist

- [ ] App scopes listed and justified — see `manifest.yml` + `marketplace/SECURITY.md`
- [ ] Privacy policy URL ready — `marketplace/PRIVACY.md` (will be hosted at https://atlasai.app/privacy)
- [ ] Security statement URL ready — `marketplace/SECURITY.md` (https://atlasai.app/security)
- [ ] Pricing tiers configured in Marketplace partner portal — edition slugs MUST be exactly: free, standard, pro, enterprise (matches `LICENSE_EDITION_TO_PLAN` in `src/billing/license.ts`)
- [ ] Support email configured — support@atlasai.app
- [ ] Atlassian Ecosystem App Compliance program: Forge apps are auto-eligible
- [ ] All 5 screenshots uploaded (paths listed in `marketplace/LISTING.md`)
- [ ] App icon (512×512 PNG) uploaded — `marketplace/icon.png`
- [ ] Test instructions for Atlassian reviewer:
  1. Install the app on a Jira Cloud site
  2. Open Apps → AtlasAI MCP Bridge
  3. Click "Connect User", search for a user, click "Generate"
  4. Copy the generated URL
  5. Paste into Claude Desktop → Settings → MCP Servers → Add
  6. In Claude, ask: "list my Jira tools" — expect 4 free-tier tools
  7. Approve the Standard trial via Atlassian Apps admin to unlock the 5 write tools
- [ ] Deployed app version matches the version submitted — run `npx forge deploy --environment production` and record the version
- [ ] Marketplace review URL (filled in post-submission): _____
