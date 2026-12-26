import { auth } from './firebase';
import { writeAgentLog } from './firestoreDb';
import { logClientEvent } from './logger';
import type { AgentDiagnosticsState, AgentStatus, IntegrationHealth } from '../types';

export interface OrchestrateApiResult<T = unknown> {
  ok: boolean;
  agentId: string;
  agentName: string;
  action: string;
  status: 'success' | 'failed' | 'blocked';
  latencyMs: number;
  summary: string;
  executionMode?: 'ai' | 'fallback' | 'deterministic';
  data?: T;
  error?: string;
}

export interface GeminiHealthStatus {
  configured: boolean;
  status: 'ready' | 'cooldown' | 'unconfigured' | 'error';
  cooldownSeconds: number;
  lastError: string | null;
}

export interface ServerDiagnosticEntry {
  category: string;
  timestamp: string;
  module: string;
  status: 'ok' | 'warn' | 'error';
  message: string;
  meta?: Record<string, string | number | boolean | null>;
}

async function getBearerHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) throw new Error('You must be signed in to perform this action.');
  const token = await user.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

async function safeParseJson<T>(resp: Response): Promise<T> {
  const text = await resp.text();
  if (!text) return {} as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error('Received an unexpected response from the server.');
  }
}

export async function fetchIntegrationHealth(): Promise<IntegrationHealth> {
  const resp = await fetch('/api/health');
  if (!resp.ok) {
    throw new Error('Failed to retrieve platform integration status.');
  }
  const json = await safeParseJson<{ integrations: IntegrationHealth }>(resp);
  return json.integrations;
}

export async function callAgentOrchestrator<T = unknown>(
  agentId: string,
  action: string,
  payload: Record<string, unknown>,
  syncStatus?: AgentStatus,
): Promise<OrchestrateApiResult<T>> {
  try {
    const headers = await getBearerHeaders();
    const resp = await fetch('/api/ai/orchestrate', {
      method: 'POST',
      headers,
      body: JSON.stringify({ agentId, action, payload, syncStatus }),
    });

    const data = await safeParseJson<OrchestrateApiResult<T>>(resp);
    const uid = auth.currentUser?.uid;
    if (uid && data.agentId && data.status) {
      void writeAgentLog({
        agentId: data.agentId,
        agentName: data.agentName || data.agentId,
        action,
        status: data.status,
        actorUid: uid,
        summary: data.summary || data.error || 'Execution completed',
        latencyMs: data.latencyMs || 0,
        errorMessage: data.error,
      });
    }
    return data;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to reach AI service.';
    logClientEvent('api', 'callAgentOrchestrator', 'error', msg, { agentId, action });
    return {
      ok: false,
      agentId,
      agentName: agentId,
      action,
      status: 'failed',
      latencyMs: 0,
      summary: 'Request could not reach the backend service.',
      error: msg,
    };
  }
}

export async function syncAdminAgentState(
  agentId: string,
  status: AgentStatus,
): Promise<{ ok: boolean; error?: string }> {
  const headers = await getBearerHeaders();
  const resp = await fetch(`/api/admin/agents/${encodeURIComponent(agentId)}/state`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ status }),
  });
  return safeParseJson<{ ok: boolean; error?: string }>(resp);
}

export async function syncBulkAgentStates(
  states: Array<{ agentId: string; status: AgentStatus }>,
): Promise<{ ok: boolean; agents?: AgentDiagnosticsState[] }> {
  try {
    const headers = await getBearerHeaders();
    const resp = await fetch('/api/admin/agents/sync', {
      method: 'POST',
      headers,
      body: JSON.stringify({ states }),
    });
    if (!resp.ok) return { ok: false };
    return safeParseJson<{ ok: boolean; agents?: AgentDiagnosticsState[] }>(resp);
  } catch {
    return { ok: false };
  }
}

export async function fetchServerAgents(): Promise<AgentDiagnosticsState[]> {
  try {
    const headers = await getBearerHeaders();
    const resp = await fetch('/api/admin/agents', { headers });
    if (!resp.ok) return [];
    const json = await safeParseJson<{ agents?: AgentDiagnosticsState[] }>(resp);
    return json.agents || [];
  } catch {
    return [];
  }
}

export async function testServerAgent(
  agentId: string,
): Promise<{
  ok: boolean;
  result?: OrchestrateApiResult;
  gemini?: GeminiHealthStatus;
  agent?: AgentDiagnosticsState;
  error?: string;
}> {
  try {
    const headers = await getBearerHeaders();
    const resp = await fetch(`/api/admin/agents/${encodeURIComponent(agentId)}/test`, {
      method: 'POST',
      headers,
    });
    return safeParseJson(resp);
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to run agent test.',
    };
  }
}

export async function testAllServerAgents(): Promise<{
  ok: boolean;
  gemini?: GeminiHealthStatus;
  results?: OrchestrateApiResult[];
  agents?: AgentDiagnosticsState[];
  error?: string;
}> {
  try {
    const headers = await getBearerHeaders();
    const resp = await fetch('/api/admin/agents/test-all', {
      method: 'POST',
      headers,
    });
    return safeParseJson(resp);
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to run full agent diagnostics.',
    };
  }
}

export async function fetchAdminDiagnostics(): Promise<{
  ok: boolean;
  gemini?: GeminiHealthStatus;
  emailConfigured?: boolean;
  emailFromConfigured?: boolean;
  logs?: ServerDiagnosticEntry[];
}> {
  try {
    const headers = await getBearerHeaders();
    const resp = await fetch('/api/admin/diagnostics', { headers });
    if (!resp.ok) return { ok: false };
    return safeParseJson(resp);
  } catch {
    return { ok: false };
  }
}

export interface EmailSendResult {
  ok: boolean;
  sent: boolean;
  emailStatus: 'sent' | 'failed' | 'not_configured' | 'skipped';
  message: string;
}

export async function sendAppointmentEmail(payload: {
  to: string;
  subject: string;
  body: string;
  invoiceId?: string;
  submissionId?: string;
}): Promise<EmailSendResult> {
  try {
    const headers = await getBearerHeaders();
    const resp = await fetch('/api/notifications/email', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    const json = await safeParseJson<Partial<EmailSendResult>>(resp);
    return {
      ok: Boolean(json.ok),
      sent: Boolean(json.sent),
      emailStatus: json.emailStatus || 'failed',
      message: json.message || 'Unable to send confirmation email.',
    };
  } catch (err) {
    return {
      ok: false,
      sent: false,
      emailStatus: 'failed',
      message: err instanceof Error ? err.message : 'Unable to send confirmation email.',
    };
  }
}
