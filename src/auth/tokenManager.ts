import { createHmac, createHash, timingSafeEqual } from 'crypto';

export interface TokenPayload {
  userId: string;
  installationId: string;
  plan: 'free' | 'standard' | 'pro' | 'enterprise';
  expiry: number;
}

function b64urlEncode(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlDecode(str: string): Buffer {
  const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4));
  return Buffer.from(str.replace(/-/g, '+').replace(/_/g, '/') + pad, 'base64');
}

export function signToken(payload: TokenPayload, secret: string): string {
  const body = b64urlEncode(Buffer.from(JSON.stringify(payload), 'utf8'));
  const sig = b64urlEncode(createHmac('sha256', secret).update(body).digest());
  return `${body}.${sig}`;
}

export function verifyToken(token: string, secret: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = b64urlEncode(createHmac('sha256', secret).update(body).digest());
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  // Boundary: JSON.parse on attacker-controlled input — catch and reject silently.
  let payload: TokenPayload;
  try {
    payload = JSON.parse(b64urlDecode(body).toString('utf8'));
  } catch {
    return null;
  }
  if (typeof payload.userId !== 'string' || payload.userId === '') return null;
  if (typeof payload.installationId !== 'string' || payload.installationId === '') return null;
  if (!['free', 'standard', 'pro', 'enterprise'].includes(payload.plan)) return null;
  if (typeof payload.expiry !== 'number' || payload.expiry < Date.now()) return null;
  return payload;
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
