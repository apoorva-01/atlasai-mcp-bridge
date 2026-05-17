import { createHash } from 'crypto';
import { verifyPkceS256 } from '../../src/oauth/pkce';

function challengeFor(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64')
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

describe('verifyPkceS256', () => {
  test('matches a correct verifier', () => {
    const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
    expect(verifyPkceS256(verifier, challengeFor(verifier))).toBe(true);
  });

  test('rejects a wrong verifier', () => {
    const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
    expect(verifyPkceS256('different-verifier-different', challengeFor(verifier))).toBe(false);
  });

  test('rejects empty verifier', () => {
    expect(verifyPkceS256('', 'whatever')).toBe(false);
  });

  test('rejects verifier shorter than 43 chars (RFC 7636)', () => {
    expect(verifyPkceS256('short', 'whatever')).toBe(false);
  });

  test('rejects verifier longer than 128 chars (RFC 7636)', () => {
    expect(verifyPkceS256('x'.repeat(129), 'whatever')).toBe(false);
  });
});
