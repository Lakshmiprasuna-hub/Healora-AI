import { auth } from './firebase';
import { writeAgentLog } from './firestoreDb';
import type { AgentStatus, IntegrationHealth } from '../types';

export interface OrchestrateApiResult<T = unknown> {
  ok: boolean;
  agentId: string;
  agentName: string;
  action: string;
  status: 'success' | 'failed' | 'blocked';
  latencyMs: number;
  summary: string;
  data?: T;
  error?: string;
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

export async function fetchIntegrationHealth(): Promise<IntegrationHealth> {
  const resp = await fetch('/api/health');
  if (!resp.ok) {
    throw new Error('Failed to retrieve platform integration status.');
  }
  const json = (await resp.json()) as { integrations: IntegrationHealth };
  return json.integrations;
}

export async function callAgentOrchestrator<T = unknown>(
  agentId: string,
  action: string,
  payload: Record<string, unknown>,
  syncStatus?: AgentStatus,
): Promise<OrchestrateApiResult<T>> {
  const headers = await getBearerHeaders();
  const resp = await fetch('/api/ai/orchestrate', {
    method: 'POST',
    headers,
    body: JSON.stringify({ agentId, action, payload, syncStatus }),
  });

  const data = (await resp.json()) as OrchestrateApiResult<T>;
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
  return (await resp.json()) as { ok: boolean; error?: string };
}

export async function fetchServerAgents(): Promise<
  Array<{
    agentId: string;
    name: string;
    purpose?: string;
    status: AgentStatus;
    successCount?: number;
    failureCount?: number;
    pendingCount?: number;
    lastActivityAt?: string | null;
    lastError?: string | null;
  }>
> {
  const headers = await getBearerHeaders();
  const resp = await fetch('/api/admin/agents', { headers });
  if (!resp.ok) return [];
  const json = (await resp.json()) as { agents?: Array<{ agentId: string; name: string; status: AgentStatus }> };
  return json.agents || [];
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
    const json = (await resp.json()) as Partial<EmailSendResult>;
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
