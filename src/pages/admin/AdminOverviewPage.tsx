import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Database, ShieldCheck } from 'lucide-react';
import { AdminShell } from './AdminShell';
import { useAuth } from '../../contexts/AuthContext';
import {
  listActiveSpecialties,
  listAgentConfigs,
  listAgentLogsAdmin,
  listAllAppointmentsAdmin,
  listAllDoctorsAdmin,
  listAllHospitalsAdmin,
  listAllPatients,
  seedDemoCatalogAdmin,
} from '../../lib/firestoreDb';
import { fetchIntegrationHealth } from '../../lib/api';
import type { IntegrationHealth } from '../../types';

export function AdminOverviewPage() {
  const { firebaseUser } = useAuth();
  const autoSeededRef = useRef(false);
  const [counts, setCounts] = useState({
    hospitals: 0,
    doctors: 0,
    specialties: 0,
    patients: 0,
    appointments: 0,
    activeAgents: 0,
    failedLogs: 0,
    statesCovered: 0,
    districtsCovered: 0,
  });
  const [health, setHealth] = useState<IntegrationHealth | null>(null);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [seedMessage, setSeedMessage] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const [h, d, p, a, specs, agents, logs, intHealth] = await Promise.all([
        listAllHospitalsAdmin(),
        listAllDoctorsAdmin(),
        listAllPatients(),
        listAllAppointmentsAdmin(),
        listActiveSpecialties(),
        listAgentConfigs(),
        listAgentLogsAdmin(),
        fetchIntegrationHealth().catch(() => null),
      ]);
      const statesSet = new Set(h.map((x) => x.state).filter(Boolean));
      const districtsSet = new Set(h.map((x) => `${x.state}::${x.district}`).filter((x) => !x.endsWith('::')));
      setCounts({
        hospitals: h.length,
        doctors: d.length,
        specialties: specs.length,
        patients: p.length,
        appointments: a.length,
        activeAgents: agents.filter((x) => x.status === 'active').length,
        failedLogs: logs.filter((x) => x.status === 'failed').length,
        statesCovered: statesSet.size,
        districtsCovered: districtsSet.size,
      });
      setHealth(intHealth);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  // Automatically seed missing catalog collections once per version (guarded by meta/seedStatus)
  useEffect(() => {
    if (!firebaseUser || autoSeededRef.current) return;
    autoSeededRef.current = true;
    (async () => {
      try {
        const res = await seedDemoCatalogAdmin(firebaseUser.uid);
        if (res.seeded) {
          setSeedMessage(
            `Auto-synced India-wide catalog: +${res.hospitalsAdded} hospitals, +${res.doctorsAdded} doctors, +${res.statesAdded} states, +${res.districtsAdded} districts, +${res.specialtiesAdded} specialties, +${res.linksAdded} hospital-doctor links, +${res.availabilityAdded} availability slots (clearly marked as DEMO DATA).`,
          );
          await load();
        }
      } catch (err) {
        console.warn('Auto-seed skipped:', err);
      }
    })();
  }, [firebaseUser]);

  const handleSeedDemo = async () => {
    if (!firebaseUser) return;
    setSeeding(true);
    setSeedMessage(null);
    try {
      const res = await seedDemoCatalogAdmin(firebaseUser.uid, { forceCheck: true });
      if (res.seeded) {
        setSeedMessage(
          `Synced India-wide catalog: +${res.hospitalsAdded} hospitals, +${res.doctorsAdded} doctors, +${res.statesAdded} states, +${res.districtsAdded} districts, +${res.specialtiesAdded} specialties, +${res.linksAdded} hospital-doctor links, +${res.availabilityAdded} availability slots. Existing records were preserved.`,
        );
      } else {
        setSeedMessage(
          'India-wide catalog is already up to date. Add, edit, verify, or deactivate records directly in Hospital Management.',
        );
      }
      await load();
    } catch (err) {
      setSeedMessage(err instanceof Error ? err.message : 'Sync failed.');
    } finally {
      setSeeding(false);
    }
  };

  return (
    <AdminShell breadcrumb="Platform Overview">
      <div className="space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
              Platform Overview
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Live operational totals read directly from Cloud Firestore
              {!loading && counts.statesCovered > 0
                ? ` · ${counts.statesCovered} states/UTs & ${counts.districtsCovered} districts covered.`
                : '.'}
            </p>
          </div>
          <button
            type="button"
            disabled={seeding}
            onClick={handleSeedDemo}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap"
          >
            <Database className="w-3.5 h-3.5" />
            <span>{seeding ? 'Syncing...' : 'Sync India-Wide Catalog'}</span>
          </button>
        </div>

        {seedMessage && (
          <div className="p-4 rounded-xl border border-sky-200 dark:border-sky-900 bg-sky-50 dark:bg-sky-950/30 text-sm text-sky-900 dark:text-sky-200">
            {seedMessage}
          </div>
        )}

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-5">
          {[
            { label: 'Total Hospitals', val: counts.hospitals, link: '/admin/hospitals' },
            { label: 'Total Doctors', val: counts.doctors, link: '/admin/hospitals' },
            { label: 'Total Specializations', val: counts.specialties, link: '/admin/hospitals' },
            { label: 'Total Appointments', val: counts.appointments, link: '/admin/reports' },
            { label: 'Registered Patients', val: counts.patients, link: '/admin/reports' },
            { label: 'Active AI Agents', val: counts.activeAgents, link: '/admin/ai-command-center' },
            { label: 'Failed Agent Runs', val: counts.failedLogs, link: '/admin/ai-command-center' },
          ].map((item) => (
            <Link
              key={item.label}
              to={item.link}
              className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-sky-400 dark:hover:border-sky-700 transition-colors"
            >
              <div className="text-xs text-slate-500 dark:text-slate-400">{item.label}</div>
              <div className="mt-2 text-3xl font-bold text-slate-900 dark:text-white tabular-nums">
                {loading ? '—' : item.val}
              </div>
            </Link>
          ))}
        </div>

        {/* Integration Configuration Readiness */}
        <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white mb-4">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>Environment Integration Status</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
            {[
              { label: 'Gemini AI (Server)', ok: health?.geminiConfigured },
              { label: 'Email Service Provider', ok: Boolean(health?.emailConfigured && health?.emailFromConfigured) },
              { label: 'Payment Gateway', ok: health?.paymentsConfigured },
              { label: 'Maps API Key', ok: health?.mapsConfigured },
            ].map((item) => (
              <div key={item.label} className="p-4 rounded-lg border border-slate-100 dark:border-slate-800">
                <div className="text-slate-500 dark:text-slate-400">{item.label}</div>
                <div className={`mt-1 font-semibold ${item.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
                  {health ? (item.ok ? 'Configured' : 'Not configured') : 'Checking...'}
                </div>
              </div>
            ))}
          </div>
          <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
            Configure optional environment secrets in `.env.example` or Settings &rarr; Secrets. Unconfigured services are reported honestly and never simulated.
          </p>
        </div>
      </div>
    </AdminShell>
  );
}
