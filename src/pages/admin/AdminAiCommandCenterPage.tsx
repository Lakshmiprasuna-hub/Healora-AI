import { useEffect, useState } from 'react';
import { Activity, Play, RefreshCw } from 'lucide-react';
import { AdminShell } from './AdminShell';
import { useAuth } from '../../contexts/AuthContext';
import {
  ensureAgentConfigsSeeded,
  listAgentConfigs,
  listAgentLogsAdmin,
  updateAgentConfigState,
} from '../../lib/firestoreDb';
import {
  fetchAdminDiagnostics,
  syncAdminAgentState,
  syncBulkAgentStates,
  testAllServerAgents,
  testServerAgent,
  type GeminiHealthStatus,
  type OrchestrateApiResult,
  type ServerDiagnosticEntry,
} from '../../lib/api';
import { formatTimestamp } from '../../lib/firebase';
import { extractFriendlyErrorMessage } from '../../lib/logger';
import type { AgentConfigRecord, AgentDiagnosticsState, AgentLogRecord, AgentStatus } from '../../types';

export function AdminAiCommandCenterPage() {
  const { firebaseUser } = useAuth();
  const [agents, setAgents] = useState<AgentConfigRecord[]>([]);
  const [serverStates, setServerStates] = useState<Record<string, AgentDiagnosticsState>>({});
  const [testResults, setTestResults] = useState<Record<string, OrchestrateApiResult>>({});
  const [geminiHealth, setGeminiHealth] = useState<GeminiHealthStatus | null>(null);
  const [serverLogs, setServerLogs] = useState<ServerDiagnosticEntry[]>([]);
  const [logs, setLogs] = useState<AgentLogRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testingAll, setTestingAll] = useState(false);
  const [confirmTarget, setConfirmTarget] = useState<{ agent: AgentConfigRecord; nextStatus: AgentStatus } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      await ensureAgentConfigsSeeded();
      const [cfgList, logList] = await Promise.all([
        listAgentConfigs(),
        listAgentLogsAdmin(),
      ]);
      const sorted = cfgList.sort((a, b) => a.name.localeCompare(b.name));
      setAgents(sorted);
      setLogs(logList);

      // Keep server in-memory registry aligned with persisted Firestore states after server restarts
      const [syncRes, diagRes] = await Promise.all([
        syncBulkAgentStates(sorted.map((a) => ({ agentId: a.agentId, status: a.status }))),
        fetchAdminDiagnostics(),
      ]);
      if (syncRes.ok && syncRes.agents) {
        const map: Record<string, AgentDiagnosticsState> = {};
        for (const s of syncRes.agents) map[s.agentId] = s;
        setServerStates(map);
      }
      if (diagRes.ok) {
        if (diagRes.gemini) setGeminiHealth(diagRes.gemini);
        if (diagRes.logs) setServerLogs(diagRes.logs);
      }
    } catch (err) {
      setError(extractFriendlyErrorMessage(err, 'Unable to load agent command center.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const applyStatusChange = async (agent: AgentConfigRecord, nextStatus: AgentStatus) => {
    if (!firebaseUser) return;
    setError(null);
    setNotice(null);
    try {
      const srv = await syncAdminAgentState(agent.agentId, nextStatus);
      if (!srv.ok) {
        throw new Error(srv.error || 'Server rejected agent state change.');
      }
      await updateAgentConfigState(agent, nextStatus, firebaseUser.uid);
      setNotice(`${agent.name} is now ${nextStatus}. Backend enforcement updated immediately.`);
      setConfirmTarget(null);
      await load();
    } catch (err) {
      setError(extractFriendlyErrorMessage(err, 'Status update failed.'));
      setConfirmTarget(null);
    }
  };

  const requestStatusChange = (agent: AgentConfigRecord, nextStatus: AgentStatus) => {
    if (nextStatus === 'paused' || nextStatus === 'disabled') {
      setConfirmTarget({ agent, nextStatus });
    } else {
      void applyStatusChange(agent, nextStatus);
    }
  };

  const handleTestOne = async (agent: AgentConfigRecord) => {
    setTestingId(agent.agentId);
    setError(null);
    setNotice(null);
    try {
      const res = await testServerAgent(agent.agentId);
      if (res.gemini) setGeminiHealth(res.gemini);
      if (res.agent) {
        setServerStates((prev) => ({ ...prev, [agent.agentId]: res.agent! }));
      }
      if (res.result) {
        setTestResults((prev) => ({ ...prev, [agent.agentId]: res.result! }));
        setNotice(
          `${agent.name}: ${res.result.status.toUpperCase()} (${res.result.latencyMs} ms${
            res.result.executionMode ? ` · ${res.result.executionMode}` : ''
          })`,
        );
      } else {
        setError(res.error || `Unable to test ${agent.name}.`);
      }
      const diagRes = await fetchAdminDiagnostics();
      if (diagRes.ok && diagRes.logs) setServerLogs(diagRes.logs);
    } catch (err) {
      setError(extractFriendlyErrorMessage(err, 'Agent test failed.'));
    } finally {
      setTestingId(null);
    }
  };

  const handleTestAll = async () => {
    setTestingAll(true);
    setError(null);
    setNotice(null);
    try {
      const res = await testAllServerAgents();
      if (!res.ok || !res.results) {
        setError(res.error || 'Full agent diagnostic run failed.');
        return;
      }
      const map: Record<string, OrchestrateApiResult> = {};
      for (const r of res.results) map[r.agentId] = r;
      setTestResults(map);
      if (res.agents) {
        const stateMap: Record<string, AgentDiagnosticsState> = {};
        for (const s of res.agents) stateMap[s.agentId] = s;
        setServerStates(stateMap);
      }
      if (res.gemini) setGeminiHealth(res.gemini);
      const passed = res.results.filter((r) => r.ok).length;
      const blocked = res.results.filter((r) => r.status === 'blocked').length;
      const failed = res.results.filter((r) => r.status === 'failed').length;
      setNotice(
        `Diagnostics complete across ${res.results.length} agents: ${passed} working, ${blocked} paused/disabled, ${failed} error.`,
      );
      const diagRes = await fetchAdminDiagnostics();
      if (diagRes.ok && diagRes.logs) setServerLogs(diagRes.logs);
    } catch (err) {
      setError(extractFriendlyErrorMessage(err, 'Full diagnostic run failed.'));
    } finally {
      setTestingAll(false);
    }
  };

  const getCountsForAgent = (agentId: string) => {
    const related = logs.filter((l) => l.agentId === agentId);
    return {
      success: related.filter((l) => l.status === 'success').length,
      failed: related.filter((l) => l.status === 'failed').length,
      blocked: related.filter((l) => l.status === 'blocked').length,
      lastLog: related[0],
    };
  };

  const getDisplayStatus = (agent: AgentConfigRecord): { label: string; colorClass: string } => {
    const srv = serverStates[agent.agentId];
    const lastTest = testResults[agent.agentId];
    if (agent.status === 'paused') return { label: 'PAUSED', colorClass: 'text-amber-700 dark:text-amber-400' };
    if (agent.status === 'disabled') return { label: 'DISABLED', colorClass: 'text-rose-700 dark:text-rose-400' };
    if (lastTest?.status === 'failed' || (srv?.lastError && srv.failureCount > srv.successCount)) {
      return { label: 'ERROR', colorClass: 'text-rose-700 dark:text-rose-400' };
    }
    return { label: 'ACTIVE', colorClass: 'text-emerald-700 dark:text-emerald-400' };
  };

  return (
    <AdminShell breadcrumb="AI Command Center">
      <div className="space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
              AI Command Center
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Monitor, test, pause, or disable all 12 backend agents. Status changes enforce immediately on the server.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={testingAll || loading}
              onClick={() => void handleTestAll()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-700 text-white hover:bg-sky-800 disabled:opacity-60 whitespace-nowrap"
            >
              <Activity className="w-3.5 h-3.5" />
              <span>{testingAll ? 'Testing All...' : 'Test All 12 Agents'}</span>
            </button>
            <button
              type="button"
              onClick={() => void load()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh Feed</span>
            </button>
          </div>
        </div>

        {/* Live AI Backend Status */}
        {geminiHealth && (
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div>
              <span className="font-semibold text-slate-900 dark:text-white">Gemini AI Backend: </span>
              <span
                className={
                  geminiHealth.status === 'ready'
                    ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                    : geminiHealth.status === 'cooldown'
                    ? 'text-amber-700 dark:text-amber-400 font-semibold'
                    : 'text-rose-700 dark:text-rose-400 font-semibold'
                }
              >
                {geminiHealth.status === 'ready'
                  ? 'Connected & Ready'
                  : geminiHealth.status === 'cooldown'
                  ? `Cooldown (${geminiHealth.cooldownSeconds}s) — serving built-in fallback`
                  : geminiHealth.status === 'unconfigured'
                  ? 'Not Configured — serving built-in fallback'
                  : 'Authentication Error — serving built-in fallback'}
              </span>
              {geminiHealth.lastError && (
                <p className="mt-1 text-slate-500 dark:text-slate-400">{geminiHealth.lastError}</p>
              )}
            </div>
          </div>
        )}

        {notice && (
          <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-sm text-emerald-800 dark:text-emerald-200">
            {notice}
          </div>
        )}
        {error && (
          <div className="p-4 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-sm text-rose-800 dark:text-rose-200">
            {error}
          </div>
        )}

        {loading ? (
          <div className="text-sm text-slate-500">Loading AI agents...</div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {agents.map((agent) => {
              const stats = getCountsForAgent(agent.agentId);
              const badge = getDisplayStatus(agent);
              const srv = serverStates[agent.agentId];
              const lastTest = testResults[agent.agentId];
              const mode = lastTest?.executionMode || srv?.lastExecutionMode;
              return (
                <div
                  key={agent.agentId}
                  className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono text-slate-500 dark:text-slate-400 truncate">
                        {agent.agentId}
                      </span>
                      <span className={`font-semibold shrink-0 ${badge.colorClass}`}>
                        {badge.label}
                      </span>
                    </div>
                    <h2 className="mt-2 text-base font-semibold text-slate-900 dark:text-white">
                      {agent.name}
                    </h2>
                    <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {agent.purpose}
                    </p>
                    <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs tabular-nums text-slate-600 dark:text-slate-400">
                      <span>OK: {stats.success + (srv?.successCount || 0)}</span>
                      <span>Fail: {stats.failed + (srv?.failureCount || 0)}</span>
                      <span>Blocked: {stats.blocked}</span>
                      {mode && (
                        <span className="text-sky-700 dark:text-sky-400 font-medium">
                          Mode: {mode === 'ai' ? 'Gemini AI' : mode === 'deterministic' ? 'Rule Engine' : 'Fallback'}
                        </span>
                      )}
                    </div>
                    {lastTest && (
                      <p className="mt-2 text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-950/60 p-2 rounded-lg">
                        <span className="font-semibold">{lastTest.latencyMs} ms:</span>{' '}
                        {lastTest.error || lastTest.summary}
                      </p>
                    )}
                    {!lastTest && stats.lastLog && (
                      <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 truncate">
                        Last: {stats.lastLog.summary}
                      </p>
                    )}
                    {(srv?.lastError || stats.lastLog?.errorMessage) && !lastTest && (
                      <p className="mt-1 text-xs text-rose-600 dark:text-rose-400 truncate">
                        Error: {srv?.lastError || stats.lastLog?.errorMessage}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={testingId === agent.agentId || testingAll}
                      onClick={() => void handleTestOne(agent)}
                      className="inline-flex items-center justify-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-sky-300 dark:border-sky-800 text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950/40 disabled:opacity-60"
                    >
                      <Play className="w-3 h-3" />
                      <span>{testingId === agent.agentId ? '...' : 'Test'}</span>
                    </button>
                    {agent.status !== 'active' && (
                      <button
                        type="button"
                        onClick={() => requestStatusChange(agent, 'active')}
                        className="flex-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-700 text-white hover:bg-emerald-800"
                      >
                        {agent.status === 'paused' ? 'Resume' : 'Enable'}
                      </button>
                    )}
                    {agent.status === 'active' && (
                      <button
                        type="button"
                        onClick={() => requestStatusChange(agent, 'paused')}
                        className="flex-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30"
                      >
                        Pause
                      </button>
                    )}
                    {agent.status !== 'disabled' && (
                      <button
                        type="button"
                        onClick={() => requestStatusChange(agent, 'disabled')}
                        className="flex-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                      >
                        Disable
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Execution History Feed */}
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white mb-3">
            Recent Execution Logs ({logs.length})
          </h2>
          {logs.length === 0 ? (
            <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm text-slate-500">
              No agent executions recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <table className="w-full text-xs text-left">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">Time</th>
                    <th className="py-2.5 px-4 font-medium">Agent</th>
                    <th className="py-2.5 px-4 font-medium">Action</th>
                    <th className="py-2.5 px-4 font-medium">Status</th>
                    <th className="py-2.5 px-4 font-medium text-right">Latency</th>
                    <th className="py-2.5 px-4 font-medium">Summary / Error</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {logs.slice(0, 40).map((log) => (
                    <tr key={log.id}>
                      <td className="py-2.5 px-4 whitespace-nowrap">{formatTimestamp(log.createdAt)}</td>
                      <td className="py-2.5 px-4 whitespace-nowrap font-medium">{log.agentName}</td>
                      <td className="py-2.5 px-4 font-mono whitespace-nowrap">{log.action}</td>
                      <td className="py-2.5 px-4 whitespace-nowrap font-semibold">
                        <span
                          className={
                            log.status === 'success'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : log.status === 'blocked'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-rose-700 dark:text-rose-400'
                          }
                        >
                          {log.status.toUpperCase()}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums whitespace-nowrap">{log.latencyMs} ms</td>
                      <td className="py-2.5 px-4 max-w-xs truncate">{log.errorMessage || log.summary}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Structured Server Diagnostics (Admin-only, secrets redacted) */}
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white mb-3">
            Structured Server Events ({serverLogs.length})
          </h2>
          {serverLogs.length === 0 ? (
            <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm text-slate-500">
              No server events logged in this session yet.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <table className="w-full text-xs text-left">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">Timestamp</th>
                    <th className="py-2.5 px-4 font-medium">Category</th>
                    <th className="py-2.5 px-4 font-medium">Module</th>
                    <th className="py-2.5 px-4 font-medium">Status</th>
                    <th className="py-2.5 px-4 font-medium">Message</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {serverLogs.slice(0, 25).map((entry, idx) => (
                    <tr key={`${entry.timestamp}-${idx}`}>
                      <td className="py-2 px-4 whitespace-nowrap tabular-nums">{formatTimestamp(entry.timestamp)}</td>
                      <td className="py-2 px-4 font-mono whitespace-nowrap">{entry.category}</td>
                      <td className="py-2 px-4 font-mono whitespace-nowrap">{entry.module}</td>
                      <td className="py-2 px-4 font-semibold whitespace-nowrap">
                        <span
                          className={
                            entry.status === 'ok'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : entry.status === 'warn'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-rose-700 dark:text-rose-400'
                          }
                        >
                          {entry.status.toUpperCase()}
                        </span>
                      </td>
                      <td className="py-2 px-4 max-w-md truncate">{entry.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Confirmation Modal */}
        {confirmTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
            <div className="max-w-md w-full p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
              <h3 className="text-lg font-semibold">
                Confirm {confirmTarget.nextStatus === 'paused' ? 'Pause' : 'Disable'} Agent
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Setting <strong>{confirmTarget.agent.name}</strong> to <strong>{confirmTarget.nextStatus}</strong> will halt its backend operations immediately until you resume or re-enable it.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmTarget(null)}
                  className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void applyStatusChange(confirmTarget.agent, confirmTarget.nextStatus)}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-rose-700 text-white hover:bg-rose-800"
                >
                  Confirm {confirmTarget.nextStatus}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </AdminShell>
  );
}
