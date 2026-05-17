import {
  createTeamProfile, listTeamProfiles, getTeamProfile, deleteTeamProfile, setUserTeam,
} from '../../src/storage/teamProfiles';
import sql from '@forge/sql';

const execute = jest.fn().mockResolvedValue({ rows: [] });
const bindParams = jest.fn().mockReturnValue({ execute });
(sql.prepare as jest.Mock).mockReturnValue({ bindParams });

beforeEach(() => { execute.mockClear(); bindParams.mockClear(); (sql.prepare as jest.Mock).mockClear(); });

it('createTeamProfile INSERTs and returns the new id', async () => {
  const id = await createTeamProfile({
    installationId: 'inst-1',
    name: 'Support',
    allowedToolNames: ['jira_search', 'jsm_get_requests'],
  });
  expect(typeof id).toBe('string');
  const args = bindParams.mock.calls[0];
  expect(args).toContain('inst-1');
  expect(args).toContain('Support');
  expect(args).toContain(JSON.stringify(['jira_search', 'jsm_get_requests']));
});

it('getTeamProfile parses allowed_tool_names_json back to an array', async () => {
  execute.mockResolvedValueOnce({ rows: [{
    id: 'team-1', installation_id: 'inst-1', name: 'Support',
    allowed_tool_names_json: '["jira_search"]', created_at: 0,
  }]});
  const t = await getTeamProfile('inst-1', 'team-1');
  expect(t?.allowedToolNames).toEqual(['jira_search']);
});

it('getTeamProfile returns null when no row', async () => {
  execute.mockResolvedValueOnce({ rows: [] });
  expect(await getTeamProfile('inst-1', 'team-nope')).toBeNull();
});

it('setUserTeam updates user_connections.team_id', async () => {
  await setUserTeam('atlassian-acc-123', 'team-1');
  expect(bindParams.mock.calls[0]).toEqual(['team-1', 'atlassian-acc-123']);
});

it('setUserTeam(null) clears the team_id', async () => {
  await setUserTeam('atlassian-acc-123', null);
  expect(bindParams.mock.calls[0]).toEqual([null, 'atlassian-acc-123']);
});
