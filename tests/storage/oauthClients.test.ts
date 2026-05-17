import {
  registerClient, getClient, OauthClientRow,
} from '../../src/storage/oauthClients';

jest.mock('@forge/sql');

describe('oauthClients', () => {
  beforeEach(() => {
    const sql = require('@forge/sql').default;
    sql.__reset?.();
  });

  test('registerClient stores name + redirect URIs', async () => {
    const { clientId, clientSecret } = await registerClient({
      clientName: 'Claude Connectors',
      redirectUris: ['https://claude.ai/cb', 'https://claude.ai/cb2'],
      installationId: 'inst-1',
    });
    expect(clientId).toMatch(/^[a-f0-9]{32}$/);
    expect(clientSecret).toMatch(/^[a-f0-9]{64}$/);

    const row = await getClient(clientId);
    expect(row?.client_name).toBe('Claude Connectors');
    expect(JSON.parse(row!.redirect_uris_json)).toEqual([
      'https://claude.ai/cb', 'https://claude.ai/cb2',
    ]);
  });

  test('getClient returns null for unknown id', async () => {
    expect(await getClient('nope')).toBeNull();
  });
});
