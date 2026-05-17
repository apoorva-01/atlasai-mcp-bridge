import { HttpResponse } from '../mcpProtocol';
import { consumeAuthCode } from '../../oauth/authCodes';
import { verifyPkceS256 } from '../../oauth/pkce';
import { getClient, verifyClientSecret } from '../../storage/oauthClients';
import { issueTokens, rotateRefreshToken } from '../../storage/oauthTokens';
import { ensureTables } from '../../storage/userConnections';

interface TokenEvent { body: string; headers?: Record<string, string | string[] | undefined> }

export async function handler(event: TokenEvent): Promise<HttpResponse> {
  await ensureTables();
  const form = parseForm(event.body ?? '');
  const grantType = form.grant_type;

  if (grantType === 'authorization_code') {
    return await handleCodeGrant(form);
  } else if (grantType === 'refresh_token') {
    return await handleRefreshGrant(form);
  } else {
    return error('unsupported_grant_type', `grant_type must be authorization_code or refresh_token`);
  }
}

async function handleCodeGrant(form: Record<string, string>): Promise<HttpResponse> {
  const required = ['client_id', 'code', 'redirect_uri', 'code_verifier'] as const;
  for (const k of required) {
    if (!form[k]) return error('invalid_request', `Missing ${k}`);
  }

  const client = await getClient(form.client_id);
  if (!client) return error('invalid_client', 'Unknown client_id');
  if (client.client_secret_hash) {
    if (!form.client_secret) return error('invalid_client', 'client_secret required');
    if (!verifyClientSecret(form.client_secret, client.client_secret_hash)) {
      return error('invalid_client', 'Bad client_secret');
    }
  }

  const codeRec = await consumeAuthCode(form.code);
  if (!codeRec) return error('invalid_grant', 'Authorization code is expired or already used');
  if (codeRec.clientId !== form.client_id) return error('invalid_grant', 'Code/client mismatch');
  if (codeRec.redirectUri !== form.redirect_uri) return error('invalid_grant', 'redirect_uri mismatch');
  if (!verifyPkceS256(form.code_verifier, codeRec.pkceChallenge)) {
    return error('invalid_grant', 'PKCE verification failed');
  }

  const tokens = await issueTokens({
    clientId: codeRec.clientId,
    userId: codeRec.userId,
    installationId: codeRec.installationId,
    scopes: codeRec.scopes,
    accessTtlSeconds: 3600,
    refreshTtlSeconds: 86400 * 30,
  });

  return json(200, {
    access_token: tokens.accessToken,
    refresh_token: tokens.refreshToken,
    token_type: 'Bearer',
    expires_in: tokens.expiresIn,
    scope: codeRec.scopes.join(' '),
  });
}

async function handleRefreshGrant(form: Record<string, string>): Promise<HttpResponse> {
  if (!form.client_id || !form.refresh_token) {
    return error('invalid_request', 'Missing client_id or refresh_token');
  }
  const client = await getClient(form.client_id);
  if (!client) return error('invalid_client', 'Unknown client_id');
  if (client.client_secret_hash) {
    if (!form.client_secret) return error('invalid_client', 'client_secret required');
    if (!verifyClientSecret(form.client_secret, client.client_secret_hash)) {
      return error('invalid_client', 'Bad client_secret');
    }
  }
  const rotated = await rotateRefreshToken(form.refresh_token);
  if (!rotated) return error('invalid_grant', 'Refresh token expired or revoked');
  return json(200, {
    access_token: rotated.accessToken,
    refresh_token: rotated.refreshToken,
    token_type: 'Bearer',
    expires_in: rotated.expiresIn,
  });
}

function parseForm(body: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const pair of body.split('&')) {
    if (!pair) continue;
    const [k, v = ''] = pair.split('=');
    out[decodeURIComponent(k)] = decodeURIComponent(v.replace(/\+/g, ' '));
  }
  return out;
}

function error(code: string, description: string): HttpResponse {
  return json(400, { error: code, error_description: description });
}

function json(statusCode: number, body: object): HttpResponse {
  return {
    statusCode,
    headers: {
      'Content-Type': ['application/json'],
      'Cache-Control': ['no-store'],
      'Pragma': ['no-cache'],
    },
    body: JSON.stringify(body),
  };
}
