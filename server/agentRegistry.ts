import { AI_AGENT_DEFINITIONS } from '../src/data/agentDefinitions';
import type { AgentStatus } from '../src/types';

export type AgentExecutionMode = 'ai' | 'fallback' | 'deterministic';

export interface ServerAgentState {
  agentId: string;
  name: string;
  purpose: string;
  status: AgentStatus;
  successCount: number;
  failureCount: number;
  pendingCount: number;
  lastActivityAt: string | null;
  lastError: string | null;
  lastExecutionMode: AgentExecutionMode | null;
}

const agentMap = new Map<string, ServerAgentState>();

for (const def of AI_AGENT_DEFINITIONS) {
  agentMap.set(def.agentId, {
    agentId: def.agentId,
    name: def.name,
    purpose: def.purpose,
    status: def.defaultStatus,
    successCount: 0,
    failureCount: 0,
    pendingCount: 0,
    lastActivityAt: null,
    lastError: null,
    lastExecutionMode: null,
  });
}

export function listAgentStates(): ServerAgentState[] {
  return Array.from(agentMap.values());
}

export function getAgentState(agentId: string): ServerAgentState | undefined {
  return agentMap.get(agentId);
}

export function setAgentStatus(agentId: string, status: AgentStatus): ServerAgentState | null {
  const existing = agentMap.get(agentId);
  if (!existing) return null;
  existing.status = status;
  existing.lastActivityAt = new Date().toISOString();
  agentMap.set(agentId, existing);
  return existing;
}

export function recordAgentStart(agentId: string): void {
  const existing = agentMap.get(agentId);
  if (existing) {
    existing.pendingCount += 1;
    agentMap.set(agentId, existing);
  }
}

export function recordAgentOutcome(
  agentId: string,
  outcome: 'success' | 'failed',
  errorMessage?: string,
  executionMode?: AgentExecutionMode,
): void {
  const existing = agentMap.get(agentId);
  if (existing) {
    existing.pendingCount = Math.max(0, existing.pendingCount - 1);
    if (outcome === 'success') {
      existing.successCount += 1;
      existing.lastError = null;
      if (executionMode) existing.lastExecutionMode = executionMode;
    } else {
      existing.failureCount += 1;
      existing.lastError = errorMessage || 'Unknown execution error';
    }
    existing.lastActivityAt = new Date().toISOString();
    agentMap.set(agentId, existing);
  }
}
