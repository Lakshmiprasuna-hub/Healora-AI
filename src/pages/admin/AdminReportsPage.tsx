import { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, Sparkles } from 'lucide-react';
import { AdminShell } from './AdminShell';
import {
  listAgentLogsAdmin,
  listAllAppointmentsAdmin,
  listAllHospitalsAdmin,
  listAllInsuranceSubmissionsAdmin,
  listAllInvoicesAdmin,
  listAllPatients,
} from '../../lib/firestoreDb';
import { callAgentOrchestrator } from '../../lib/api';
import { exportReportPdf, exportTableCsv, formatINR } from '../../lib/exporters';
import type {
  AgentLogRecord,
  AppointmentRecord,
  HospitalRecord,
  InsuranceSubmissionRecord,
  InvoiceRecord,
  PatientRecord,
} from '../../types';

export function AdminReportsPage() {
  const [hospitals, setHospitals] = useState<HospitalRecord[]>([]);
  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  const [patients, setPatients] = useState<PatientRecord[]>([]);
  const [insurance, setInsurance] = useState<InsuranceSubmissionRecord[]>([]);
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [agentLogs, setAgentLogs] = useState<AgentLogRecord[]>([]);

  const [selectedHospital, setSelectedHospital] = useState('all');
  const [dateFilter, setDateFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [aiInsights, setAiInsights] = useState('');
  const [loadingInsights, setLoadingInsights] = useState(false);

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const [h, a, p, ins, inv, logs] = await Promise.all([
          listAllHospitalsAdmin(),
          listAllAppointmentsAdmin(),
          listAllPatients(),
          listAllInsuranceSubmissionsAdmin(),
          listAllInvoicesAdmin(),
          listAgentLogsAdmin(),
        ]);
        setHospitals(h);
        setAppointments(a);
        setPatients(p);
        setInsurance(ins);
        setInvoices(inv);
        setAgentLogs(logs);
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const scopedAppointments = useMemo(
    () =>
      appointments.filter((a) => {
        if (selectedHospital !== 'all' && a.hospitalId !== selectedHospital) return false;
        if (dateFilter && a.date !== dateFilter) return false;
        return true;
      }),
    [appointments, selectedHospital, dateFilter],
  );

  const scopedInvoices = useMemo(
    () =>
      invoices.filter((i) => {
        if (selectedHospital !== 'all' && i.hospitalId !== selectedHospital) return false;
        if (dateFilter && i.issuedDate !== dateFilter) return false;
        return true;
      }),
    [invoices, selectedHospital, dateFilter],
  );

  const scopedInsurance = useMemo(
    () =>
      insurance.filter((s) =>
        selectedHospital === 'all' ? true : s.hospitalId === selectedHospital,
      ),
    [insurance, selectedHospital],
  );

  const billingTotals = useMemo(() => {
    const billed = scopedInvoices.reduce((s, i) => s + i.totalAmount, 0);
    const confirmedIns = scopedInvoices.reduce((s, i) => s + i.confirmedInsuranceAmount, 0);
    const paid = scopedInvoices.reduce((s, i) => s + i.paidAmount, 0);
    const outstanding = Math.max(0, billed - confirmedIns - paid);
    return { billed, confirmedIns, paid, outstanding };
  }, [scopedInvoices]);

  const hospitalComparison = useMemo(
    () =>
      hospitals.map((h) => ({
        name: h.name.replace(' (DEMO DATA)', '').slice(0, 20),
        appointments: appointments.filter((a) => a.hospitalId === h.id).length,
      })),
    [hospitals, appointments],
  );

  const generateInsights = async () => {
    setLoadingInsights(true);
    setAiInsights('');
    try {
      const res = await callAgentOrchestrator<{ insights: string }>(
        'analytics-agent',
        'summarize_daily_report',
        {
          stats: {
            hospitalScope: selectedHospital,
            dateScope: dateFilter || 'all dates',
            totalPatientsRegistered: patients.length,
            totalAppointments: scopedAppointments.length,
            pending: scopedAppointments.filter((a) => a.status === 'pending').length,
            accepted: scopedAppointments.filter((a) => a.status === 'accepted').length,
            completed: scopedAppointments.filter((a) => a.status === 'completed').length,
            cancelled: scopedAppointments.filter((a) => a.status === 'cancelled').length,
            insuranceSubmissions: scopedInsurance.length,
            billedINR: billingTotals.billed,
            confirmedInsuranceINR: billingTotals.confirmedIns,
            outstandingINR: billingTotals.outstanding,
            agentRuns: agentLogs.length,
          },
        },
      );
      setAiInsights(
        res.ok && res.data?.insights
          ? res.data.insights
          : res.error || 'Unable to generate insights.',
      );
    } catch (err) {
      setAiInsights(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setLoadingInsights(false);
    }
  };

  const exportCsv = () => {
    exportTableCsv(
      'daily-hospital-report',
      ['Appointment ID', 'Hospital', 'Doctor', 'Patient', 'Date', 'Time', 'Status'],
      scopedAppointments.map((a) => [
        a.appointmentCode,
        a.hospitalName || a.hospitalId,
        a.doctorName,
        a.patientName,
        a.date,
        a.slotTime,
        a.status,
      ]),
    );
  };

  const exportPdf = () => {
    exportReportPdf(
      'Daily Hospital Operations Report',
      `Hospital: ${selectedHospital} | Date: ${dateFilter || 'All'} | Total Billed: ${formatINR(billingTotals.billed)}`,
      ['Appointment ID', 'Hospital', 'Doctor', 'Patient', 'Date', 'Time', 'Status'],
      scopedAppointments.map((a) => [
        a.appointmentCode,
        a.hospitalName || a.hospitalId,
        a.doctorName,
        a.patientName,
        a.date,
        a.slotTime,
        a.status,
      ]),
      'daily-hospital-report.pdf',
    );
  };

  return (
    <AdminShell breadcrumb="Daily Hospital Reports">
      <div className="space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
              Daily Hospital Reports
            </h1>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Generated strictly from live Cloud Firestore collections.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedHospital}
              onChange={(e) => setSelectedHospital(e.target.value)}
              className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            >
              <option value="all">All Hospitals</option>
              {hospitals.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
            <button
              type="button"
              onClick={exportPdf}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-sky-700 text-white hover:bg-sky-800"
            >
              <Download className="w-3.5 h-3.5" />
              <span>PDF</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'Appointments', val: String(scopedAppointments.length) },
            { label: 'Patients Registered', val: String(patients.length) },
            { label: 'Insurance Submissions', val: String(scopedInsurance.length) },
            { label: 'Agent Executions', val: String(agentLogs.length) },
            { label: 'Total Billed', val: formatINR(billingTotals.billed) },
            { label: 'Confirmed Insurance', val: formatINR(billingTotals.confirmedIns) },
            { label: 'Patient Outstanding', val: formatINR(billingTotals.outstanding) },
            {
              label: 'Completed Visits',
              val: String(scopedAppointments.filter((a) => a.status === 'completed').length),
            },
          ].map((item) => (
            <div
              key={item.label}
              className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
            >
              <div className="text-xs text-slate-500 dark:text-slate-400">{item.label}</div>
              <div className="mt-1.5 text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                {loading ? '—' : item.val}
              </div>
            </div>
          ))}
        </div>

        {/* AI Analytics Synthesis */}
        <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-sm font-semibold">AI Operational Summary</h2>
            <button
              type="button"
              disabled={loadingInsights}
              onClick={generateInsights}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-60"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{loadingInsights ? 'Analyzing...' : 'Generate Insights'}</span>
            </button>
          </div>
          {aiInsights ? (
            <div className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
              {aiInsights}
            </div>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Click Generate Insights to run the Analytics Agent over the exact database numbers displayed above.
            </p>
          )}
        </div>

        {/* Hospital Comparison Chart */}
        {hospitalComparison.length > 0 && (
          <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <h2 className="text-sm font-semibold mb-4">Hospital-Wise Appointment Volume</h2>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={hospitalComparison}>
                  <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="appointments" fill="#0369a1" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </div>
    </AdminShell>
  );
}
