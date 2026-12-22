import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { AdminShell } from './AdminShell';
import { useAuth } from '../../contexts/AuthContext';
import {
  ensureAgentConfigsSeeded,
  listAgentConfigs,
  listAgentLogsAdmin,
  updateAgentConfigState,
} from '../../lib/firestoreDb';
import { syncAdminAgentState } from '../../lib/api';
import { formatTimestamp } from '../../lib/firebase';
import type { AgentConfigRecord, AgentLogRecord, AgentStatus } from '../../types';

export function AdminAiCommandCenterPage() {
  const { firebaseUser } = useAuth();
  const [agents, setAgents] = useState<AgentConfigRecord[]>([]);
  const [logs, setLogs] = useState<AgentLogRecord[]>([]);
  const [loading, setLoading] = useState(true);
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
      setAgents(cfgList.sort((a, b) => a.name.localeCompare(b.name)));
      setLogs(logList);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load agent command center.');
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
      // Enforce on server registry first
      const srv = await syncAdminAgentState(agent.agentId, nextStatus);
      if (!srv.ok) {
        throw new Error(srv.error || 'Server rejected agent state change.');
      }
      // Persist in Firestore
      await updateAgentConfigState(agent, nextStatus, firebaseUser.uid);
      setNotice(`${agent.name} is now ${nextStatus}. Backend enforcement updated immediately.`);
      setConfirmTarget(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status update failed.');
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

  const getCountsForAgent = (agentId: string) => {
    const related = logs.filter((l) => l.agentId === agentId);
    return {
      success: related.filter((l) => l.status === 'success').length,
      failed: related.filter((l) => l.status === 'failed').length,
      blocked: related.filter((l) => l.status === 'blocked').length,
      lastLog: related[0],
    };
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
              Pause, resume, enable, or disable any of the 12 backend agents. Pausing or disabling immediately blocks execution on the server.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh Feed</span>
          </button>
        </div>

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
                      <span
                        className={`font-semibold shrink-0 ${
                          agent.status === 'active'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : agent.status === 'paused'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {agent.status.toUpperCase()}
                      </span>
                    </div>
                    <h2 className="mt-2 text-base font-semibold text-slate-900 dark:text-white">
                      {agent.name}
                    </h2>
                    <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {agent.purpose}
                    </p>
                    <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center gap-4 text-xs tabular-nums text-slate-600 dark:text-slate-400">
                      <span>OK: {stats.success}</span>
                      <span>Fail: {stats.failed}</span>
                      <span>Blocked: {stats.blocked}</span>
                    </div>
                    {stats.lastLog && (
                      <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 truncate">
                        Last: {stats.lastLog.summary}
                      </p>
                    )}
                    {stats.lastLog?.errorMessage && (
                      <p className="mt-1 text-xs text-rose-600 dark:text-rose-400 truncate">
                        Error: {stats.lastLog.errorMessage}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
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
