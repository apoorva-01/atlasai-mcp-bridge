export interface McpRequest {
  method: string;
  params: unknown;
  id: string | number | null;
}

export interface HttpResponse {
  statusCode: number;
  headers: Record<string, string[]>;
  body: string;
}

export function parseRequest(raw: string): McpRequest | null {
  try {
    const obj = JSON.parse(raw);
    if (typeof obj.method !== 'string') return null;
    if (obj.jsonrpc !== '2.0') return null;
    if (obj.id !== null && obj.id !== undefined &&
        typeof obj.id !== 'string' && typeof obj.id !== 'number') return null;
    return { method: obj.method, params: obj.params ?? {}, id: obj.id ?? null };
  } catch {
    return null;
  }
}

export function mcpResult(id: string | number | null, result: unknown): HttpResponse {
  return {
    statusCode: 200,
    headers: { 'Content-Type': ['application/json'] },
    body: JSON.stringify({ jsonrpc: '2.0', id, result })
  };
}

export function mcpError(
  httpStatus: number,
  message: string,
  id: string | number | null = null,
  rpcCode?: number,
  extraHeaders: Record<string, string[]> = {}
): HttpResponse {
  let errorCode = rpcCode;
  if (errorCode === undefined) {
    switch (httpStatus) {
      case 400:
        errorCode = -32600; // Invalid Request
        break;
      case 404:
        errorCode = -32601; // Method not found
        break;
      case 500:
        errorCode = -32603; // Internal error
        break;
      default:
        errorCode = -32000; // Server error (reserved range)
    }
  }
  return {
    statusCode: httpStatus,
    headers: { 'Content-Type': ['application/json'], ...extraHeaders },
    body: JSON.stringify({ jsonrpc: '2.0', id, error: { code: errorCode, message } })
  };
}
