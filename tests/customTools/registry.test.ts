import { loadCustomTools, loadCustomTool, rowToToolDefinition } from '../../src/customTools/registry';
import * as storage from '../../src/storage/customTools';

jest.mock('../../src/storage/customTools');
const mockListCustomTools = storage.listCustomTools as jest.Mock;
const mockGetCustomToolByName = storage.getCustomToolByName as jest.Mock;

beforeEach(() => jest.clearAllMocks());

it('loadCustomTools maps SQL rows to ToolDefinitions and dispatches by handler_type', async () => {
  mockListCustomTools.mockResolvedValueOnce([
    {
      id: '1', installation_id: 'i', name: 'onboarding_doc', description: 'd',
      handler_type: 'confluence_page', config_json: JSON.stringify({ pageId: '42' }),
      required_plan: 'pro', enabled: 1, created_by: null, created_at: 0,
    },
  ]);
  const tools = await loadCustomTools('i');
  expect(tools).toHaveLength(1);
  expect(tools[0].name).toBe('onboarding_doc');
  expect(tools[0].requiredPlan).toBe('pro');
  expect(typeof tools[0].handler).toBe('function');
});

it('loadCustomTool returns undefined when not found', async () => {
  mockGetCustomToolByName.mockResolvedValueOnce(null);
  expect(await loadCustomTool('i', 'missing')).toBeUndefined();
});

it('rowToToolDefinition throws on invalid JSON config', () => {
  const bad = {
    id: '1', installation_id: 'i', name: 't', description: null,
    handler_type: 'confluence_page' as const, config_json: 'not json',
    required_plan: 'pro' as const, enabled: 1 as const, created_by: null, created_at: 0,
  };
  expect(() => rowToToolDefinition(bad)).toThrow(/config_json/i);
});

it('rowToToolDefinition rejects unknown handler types', () => {
  const bad = {
    id: '1', installation_id: 'i', name: 't', description: null,
    handler_type: 'bogus' as any, config_json: '{}',
    required_plan: 'pro' as const, enabled: 1 as const, created_by: null, created_at: 0,
  };
  expect(() => rowToToolDefinition(bad)).toThrow(/unknown handler type/i);
});
