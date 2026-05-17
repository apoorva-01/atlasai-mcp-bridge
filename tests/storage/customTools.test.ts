import {
  createCustomTool, listCustomTools, getCustomToolByName, deleteCustomTool,
} from '../../src/storage/customTools';
import sql from '@forge/sql';

const execute = jest.fn().mockResolvedValue({ rows: [] });
const bindParams = jest.fn().mockReturnValue({ execute });
(sql.prepare as jest.Mock).mockReturnValue({ bindParams });

beforeEach(() => {
  execute.mockClear();
  bindParams.mockClear();
  (sql.prepare as jest.Mock).mockClear();
});

it('createCustomTool INSERTs all fields', async () => {
  await createCustomTool({
    installationId: 'inst-1',
    name: 'my_tool',
    description: 'desc',
    handlerType: 'confluence_page',
    configJson: '{"pageId":"123"}',
    requiredPlan: 'pro',
    createdBy: 'admin@example.com',
  });
  const args = bindParams.mock.calls[0];
  expect(args).toEqual(expect.arrayContaining(['inst-1', 'my_tool', 'desc', 'confluence_page', '{"pageId":"123"}', 'pro', 1, 'admin@example.com']));
});

it('listCustomTools returns rows for the installation', async () => {
  execute.mockResolvedValueOnce({ rows: [
    { id: '1', installation_id: 'inst-1', name: 't1', description: '', handler_type: 'jira_filter', config_json: '{}', required_plan: 'pro', enabled: 1, created_by: null, created_at: 0 },
  ]});
  const rows = await listCustomTools('inst-1');
  expect(rows).toHaveLength(1);
  expect(rows[0].name).toBe('t1');
  expect(bindParams.mock.calls[0]).toEqual(['inst-1']);
});

it('getCustomToolByName returns null when not found', async () => {
  execute.mockResolvedValueOnce({ rows: [] });
  expect(await getCustomToolByName('inst-1', 'missing')).toBeNull();
});

it('deleteCustomTool runs DELETE by id and installation', async () => {
  await deleteCustomTool('inst-1', 'tool-id');
  expect(bindParams.mock.calls[0]).toEqual(['inst-1', 'tool-id']);
});
