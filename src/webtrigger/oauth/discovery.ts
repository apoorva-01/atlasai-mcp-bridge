import { HttpResponse } from '../mcpProtocol';
import { ALL_SCOPES } from '../../oauth/scopes';

export async function handler(): Promise<HttpResponse> {
  const issuer = process.env.OAUTH_ISSUER;
  const authorize = process.env.OAUTH_AUTHORIZE_URL;
  const token = process.env.OAUTH_TOKEN_URL;
  const register = process.env.OAUTH_REGISTER_URL;
  const revoke = process.env.OAUTH_REVOKE_URL;
  const missing = [
    ['OAUTH_ISSUER', issuer], ['OAUTH_AUTHORIZE_URL', authorize],
    ['OAUTH_TOKEN_URL', token], ['OAUTH_REGISTER_URL', register],
    ['OAUTH_REVOKE_URL', revoke],
  ].filter(([, v]) => !v).map(([k]) => k);
  if (missing.length > 0) {
    return {
      statusCode: 500,
      headers: { 'Content-Type': ['application/json'] },
      body: JSON.stringify({ error: `Missing env vars: ${missing.join(', ')}` }),
    };
  }
  return {
    statusCode: 200,
    headers: {
      'Content-Type': ['application/json'],
      'Cache-Control': ['public, max-age=300'],
    },
    body: JSON.stringify({
      issuer,
      authorization_endpoint: authorize,
      token_endpoint: token,
      registration_endpoint: register,
      revocation_endpoint: revoke,
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['client_secret_post', 'none'],
      scopes_supported: [...ALL_SCOPES],
    }, null, 2),
  };
}
