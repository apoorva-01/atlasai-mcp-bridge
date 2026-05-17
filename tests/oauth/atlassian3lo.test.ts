import { buildAtlassianAuthorizeUrl, parseStateParam } from '../../src/oauth/atlassian3lo';

describe('atlassian3lo', () => {
  test('buildAtlassianAuthorizeUrl includes audience, scopes, state, redirect_uri', () => {
    const url = buildAtlassianAuthorizeUrl({
      clientId: 'atl-client',
      redirectUri: 'https://my-app/callback',
      state: 'state-abc',
    });
    expect(url).toContain('https://auth.atlassian.com/authorize?');
    expect(url).toContain('audience=api.atlassian.com');
    expect(url).toContain('client_id=atl-client');
    expect(url).toContain(encodeURIComponent('https://my-app/callback'));
    expect(url).toContain('scope=read%3Ame');
    expect(url).toContain('state=state-abc');
    expect(url).toContain('response_type=code');
    expect(url).toContain('prompt=consent');
  });

  test('parseStateParam round-trips JSON', () => {
    const state = { sid: 'session-1', requestedScopes: ['jira.read'] };
    const encoded = Buffer.from(JSON.stringify(state)).toString('base64url');
    expect(parseStateParam(encoded)).toEqual(state);
  });

  test('parseStateParam returns null on garbage', () => {
    expect(parseStateParam('not-base64-not-json')).toBeNull();
  });
});
