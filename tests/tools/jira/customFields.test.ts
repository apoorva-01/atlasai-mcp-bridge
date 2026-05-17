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
})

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
})
