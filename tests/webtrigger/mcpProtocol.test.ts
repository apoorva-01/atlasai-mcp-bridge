import { mcpResult, mcpError, parseRequest } from '../../src/webtrigger/mcpProtocol';

describe('mcpProtocol', () => {
  test('mcpResult wraps payload as JSON-RPC 2.0 success', () => {
    const env = mcpResult(7, { ok: true });
    expect(env).toEqual({
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 7, result: { ok: true } })
    });
  });

  test('mcpError returns http status and JSON-RPC error', () => {
    const env = mcpError(401, 'Unauthorized', 'req-1');
    expect(env.statusCode).toBe(401);
    const body = JSON.parse(env.body);
    expect(body).toEqual({
      jsonrpc: '2.0',
      id: 'req-1',
      error: { code: 401, message: 'Unauthorized' }
    });
  });

  test('parseRequest returns method, params, id on valid body', () => {
    const raw = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} });
    expect(parseRequest(raw)).toEqual({ method: 'tools/list', params: {}, id: 1 });
  });

  test('parseRequest returns null on malformed json', () => {
    expect(parseRequest('not json')).toBeNull();
  });

  test('parseRequest returns null when method missing', () => {
    expect(parseRequest('{"jsonrpc":"2.0","id":1}')).toBeNull();
  });
});
