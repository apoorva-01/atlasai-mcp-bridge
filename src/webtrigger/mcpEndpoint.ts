import { resolveUserFromToken, resolveUserFromOAuth } from '../auth/userContext';
import { checkRateLimit } from '../storage/rateLimiter';
import { findTool, getToolsForUser } from '../tools/registry';
import { mcpResult, mcpError, parseRequest, HttpResponse } from './mcpProtocol';
import { getTokenSecret } from '../auth/getSecret';
import { resolvePlanFromLicense, ForgeLicense } from '../billing/license';
import { setCachedPlan } from '../billing/planCache';
import { writeAuditRow } from '../storage/auditLog';

interface WebtriggerEvent {
  headers: Record<string, string | string[] | undefined>;
  queryParameters?: Record<string, string[] | undefined>;
  body: string;
}

function extractToken(event: WebtriggerEvent): string | null {
  const auth = event.headers.authorization ?? event.headers.Authorization;
  const authStr = Array.isArray(auth) ? auth[0] : auth;
  if (authStr && authStr.toLowerCase().startsWith('bearer ')) {
    return authStr.slice(7).trim();
  }
  const q = event.queryParameters?.token?.[0];
  return q ?? null;
}

export async function handler(event: WebtriggerEvent): Promise<HttpResponse> {
  const secret = getTokenSecret();
  const token = extractToken(event);
  if (!token) return mcpError(401, 'Missing token');

  let user = await resolveUserFromOAuth(token);
  if (!user) user = await resolveUserFromToken(token, secret);
  if (!user) return mcpError(401, 'Invalid or expired token');

  // Refresh the installation plan from the runtime license (if Forge gave us one).
  const license = (event as any).context?.license as ForgeLicense | undefined;
  if (license) {
    const livePlan = resolvePlanFromLicense(license);
    if (livePlan !== user.plan) {
      await setCachedPlan(user.installationId, livePlan);
      user.plan = livePlan;
    }
  }

  const rl = await checkRateLimit(user.id, user.plan);
  if (!rl.allowed) {
    return mcpError(429, 'Rate limit exceeded', null, undefined, {
      'Retry-After': [String(rl.retryAfter ?? 60)]
    });
  }

  const req = parseRequest(event.body);
  if (!req) return mcpError(400, 'Malformed JSON-RPC request');

  switch (req.method) {
    case 'initialize':
      return mcpResult(req.id, {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'atlasai-mcp-bridge', version: '0.1.0' }
      });

    case 'tools/list': {
      const tools = await getToolsForUser(user, user.scopes ?? undefined);
      return mcpResult(req.id, {
        tools: tools.map(t => ({
          name: t.name,
          description: t.description,
          inputSchema: t.inputSchema
        }))
      });
    }

    case 'tools/call': {
      const params = req.params as { name?: string; arguments?: unknown };
      const name = params?.name;
      const args = params?.arguments ?? {};
      if (typeof name !== 'string') return mcpError(400, 'tools/call requires params.name', req.id);
      const tool = await findTool(user.installationId, name);
      if (!tool) return mcpError(404, `Unknown tool: ${name}`, req.id);

      const PLAN_ORDER = ['free', 'standard', 'pro', 'enterprise'];
      if (PLAN_ORDER.indexOf(user.plan) < PLAN_ORDER.indexOf(tool.requiredPlan)) {
        await writeAuditRow({
          userId: user.id, toolName: name, mcpMethod: 'tools/call',
          inputSummary: '', resultStatus: 'denied', durationMs: 0,
        });
        return mcpError(403, `Tool '${name}' requires the ${tool.requiredPlan} plan`, req.id);
      }

      const userScopes = user.scopes;
      if (userScopes !== null) {
        const missing = tool.requiredScopes.filter((s) => !userScopes.includes(s));
        if (missing.length > 0) {
          await writeAuditRow({
            userId: user.id, toolName: name, mcpMethod: 'tools/call',
            inputSummary: '', resultStatus: 'denied', durationMs: 0,
          });
          return mcpError(403, `Tool '${name}' requires scope(s): ${missing.join(', ')}`, req.id);
        }
      }

      const t0 = Date.now();
      try {
        const result = await tool.handler(args, user);
        await writeAuditRow({
          userId: user.id, toolName: name, mcpMethod: 'tools/call',
          inputSummary: summarizeInput(args), resultStatus: result.isError ? 'err' : 'ok',
          durationMs: Date.now() - t0,
        });
        return mcpResult(req.id, result);
      } catch (err: any) {
        await writeAuditRow({
          userId: user.id, toolName: name, mcpMethod: 'tools/call',
          inputSummary: summarizeInput(args), resultStatus: 'err',
          durationMs: Date.now() - t0,
        });
        console.error(`Tool ${name} threw:`, err);
        return mcpError(500, `Tool execution failed: ${err?.message ?? 'unknown error'}`, req.id);
      }
    }

    default:
      return mcpError(404, `Unknown method: ${req.method}`, req.id);
  }
}

function summarizeInput(args: unknown): string {
  try {
    return JSON.stringify(args).slice(0, 200);
  } catch {
    return '';
  }
}
