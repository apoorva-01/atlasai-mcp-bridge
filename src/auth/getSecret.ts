export function getTokenSecret(): string {
  const s = process.env.MCP_TOKEN_SECRET;
  if (!s || s.length < 16) {
    throw new Error('MCP_TOKEN_SECRET is unset or too short. Run: forge variables set --encrypt MCP_TOKEN_SECRET <random-hex>');
  }
  return s;
}
