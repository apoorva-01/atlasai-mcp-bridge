import { HttpResponse } from '../mcpProtocol';
import { revokeByAccessToken } from '../../storage/oauthTokens';
import { ensureTables } from '../../storage/userConnections';

interface RevokeEvent { body: string }

export async function handler(event: RevokeEvent): Promise<HttpResponse> {
  await ensureTables();
  const form: Record<string, string> = {};
  for (const pair of (event.body ?? '').split('&')) {
    if (!pair) continue;
    const [k, v = ''] = pair.split('=');
    form[decodeURIComponent(k)] = decodeURIComponent(v.replace(/\+/g, ' '));
  }
  if (form.token) {
    await revokeByAccessToken(form.token);
  }
  // RFC 7009: respond 200 regardless of whether the token existed.
  return { statusCode: 200, headers: {}, body: '' };
}
