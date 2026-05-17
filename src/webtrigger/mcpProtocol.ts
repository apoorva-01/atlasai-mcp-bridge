export interface McpRequest {
  method: string;
  params: any;
  id: string | number | null;
}

export interface HttpResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

export function parseRequest(raw: string): McpRequest | null {
  try {
    const obj = JSON.parse(raw);
    if (typeof obj.method !== 'string') return null;
    return { method: obj.method, params: obj.params ?? {}, id: obj.id ?? null };
  } catch {
    return null;
  }
}

export function mcpResult(id: string | number | null, result: unknown): HttpResponse {
  return {
    statusCode: 200,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id, result })
  };
}

export function mcpError(
  status: number,
  message: string,
  id: string | number | null = null
): HttpResponse {
  return {
    statusCode: status,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id, error: { code: status, message } })
  };
}
