export type CustomFieldMap = Record<string, string>;

export function normalizeFieldKey(key: string, map: CustomFieldMap = {}): string {
  if (key.startsWith('customfield_')) return key
  if (!key.startsWith('cf_')) return key
  const short = key.slice(3)
  const resolved = map[short]
  if (!resolved) {
    throw new Error(`unknown custom field shortname: ${key} (configure it in the admin UI)`)
  }
  return resolved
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
