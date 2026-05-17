import { mcpResult, mcpError, parseRequest } from '../../src/webtrigger/mcpProtocol';

describe('mcpProtocol', () => {
  test('mcpResult wraps payload as JSON-RPC 2.0 success', () => {
    const env = mcpResult(7, { ok: true });
    expect(env).toEqual({
      statusCode: 200,
      headers: { 'Content-Type': ['application/json'] },
      body: JSON.stringify({ jsonrpc: '2.0', id: 7, result: { ok: true } })
    });
  });

  test('mcpError returns http status and JSON-RPC error', () => {
    const env = mcpError(401, 'Unauthorized', 'req-1');
    expect(env.statusCode).toBe(401);
    const body = JSON.parse(env.body);
    expect(body.error.code).toBe(-32000);
    expect(body.error.message).toBe('Unauthorized');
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

  test('mcpError maps common HTTP codes to JSON-RPC reserved codes', () => {
    expect(JSON.parse(mcpError(400, 'bad').body).error.code).toBe(-32600);
    expect(JSON.parse(mcpError(404, 'nope').body).error.code).toBe(-32601);
    expect(JSON.parse(mcpError(500, 'oops').body).error.code).toBe(-32603);
    expect(JSON.parse(mcpError(401, 'auth').body).error.code).toBe(-32000);
  });

  test('mcpError accepts an explicit rpcCode override', () => {
    const env = mcpError(400, 'bad params', 1, -32602);
    expect(JSON.parse(env.body).error.code).toBe(-32602);
  });

  test('parseRequest rejects missing jsonrpc field', () => {
    expect(parseRequest('{"id":1,"method":"foo"}')).toBeNull();
  });

  test('parseRequest rejects object id', () => {
    expect(parseRequest('{"jsonrpc":"2.0","id":{},"method":"foo"}')).toBeNull();
  });
});
