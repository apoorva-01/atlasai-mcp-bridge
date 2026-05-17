import { HttpResponse } from '../mcpProtocol';
import { registerClient } from '../../storage/oauthClients';
import { ensureTables } from '../../storage/userConnections';

interface RegisterEvent {
  body: string;
  context?: { installContext?: string };
}

export async function handler(event: RegisterEvent): Promise<HttpResponse> {
  await ensureTables();

  let req: any;
  try { req = JSON.parse(event.body ?? '{}'); }
  catch { return json(400, { error: 'invalid_client_metadata', error_description: 'Body must be JSON' }); }

  const clientName = typeof req.client_name === 'string' ? req.client_name : 'Unnamed Client';
  const redirectUris = Array.isArray(req.redirect_uris) ? req.redirect_uris : [];
  if (redirectUris.length === 0 || !redirectUris.every((u: unknown) => typeof u === 'string')) {
    return json(400, { error: 'invalid_redirect_uri', error_description: 'redirect_uris must be a non-empty string array' });
  }
  for (const u of redirectUris as string[]) {
    if (!/^https:\/\//.test(u) && !u.startsWith('http://localhost')) {
      return json(400, { error: 'invalid_redirect_uri', error_description: `redirect_uri must use https or http://localhost: ${u}` });
    }
  }

  const ari = event.context?.installContext;
  if (typeof ari !== 'string' || !ari.startsWith('ari:cloud:jira::site/')) {
    return json(500, { error: 'server_error', error_description: 'Missing installContext' });
  }
  const installationId = ari.replace('ari:cloud:jira::site/', '');

  const { clientId, clientSecret } = await registerClient({
    clientName,
    redirectUris,
    installationId,
  });

  return json(201, {
    client_id: clientId,
    client_secret: clientSecret,
    client_name: clientName,
    redirect_uris: redirectUris,
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'client_secret_post',
  });
}

function json(statusCode: number, body: object): HttpResponse {
  return {
    statusCode,
    headers: { 'Content-Type': ['application/json'] },
    body: JSON.stringify(body),
  };
}
