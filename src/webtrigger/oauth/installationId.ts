// Forge web triggers don't receive event.context.installContext (that's a
// resolver-only field). For OAuth endpoints we fall back to a single shared
// namespace per deployment, since each Forge install gets its own KVS + SQL.

const DEFAULT_INSTALLATION_ID = 'default';

export function resolveInstallationId(event: { context?: { installContext?: string } }): string {
  const ari = event.context?.installContext;
  if (typeof ari === 'string' && ari.startsWith('ari:cloud:jira::site/')) {
    return ari.replace('ari:cloud:jira::site/', '');
  }
  return DEFAULT_INSTALLATION_ID;
}
