import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ReceiptText, ShieldCheck } from 'lucide-react';
import { DoctorShell } from './DoctorShell';
import { useAuth } from '../../contexts/AuthContext';
import {
  createNotification,
  getUserEmailById,
  listAllInsuranceSubmissionsAdmin,
  listAllInvoicesAdmin,
  listHospitalInsuranceForDoctor,
  listHospitalInvoicesForDoctor,
  updateInsuranceReviewStatus,
  updateInvoicePaymentStatus,
} from '../../lib/firestoreDb';
import { sendAppointmentEmail } from '../../lib/api';
import { formatINR } from '../../lib/exporters';
import type { InsuranceSubmissionRecord, InvoiceRecord } from '../../types';

const INSURANCE_LABEL: Record<InsuranceSubmissionRecord['reviewStatus'], string> = {
  submitted: 'Pending',
  under_review: 'Under Reviewing',
  verified: 'Verified',
  declined: 'Declined',
};

export function DoctorBillingInsurancePage() {
  const { firebaseUser, doctorRecord, isAdmin } = useAuth();
  const [tab, setTab] = useState<'billing' | 'insurance'>('billing');
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [submissions, setSubmissions] = useState<InsuranceSubmissionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; tone: 'ok' | 'warn' } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const canManage = Boolean(isAdmin || (doctorRecord?.verified && doctorRecord.hospitalId));

  const load = async () => {
    if (!firebaseUser || !canManage) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [invList, insList] = isAdmin
        ? await Promise.all([listAllInvoicesAdmin(), listAllInsuranceSubmissionsAdmin()])
        : await Promise.all([
            listHospitalInvoicesForDoctor(doctorRecord!.hospitalId),
            listHospitalInsuranceForDoctor(doctorRecord!.hospitalId),
          ]);
      setInvoices(invList);
      setSubmissions(insList);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load billing and insurance records.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [firebaseUser, isAdmin, doctorRecord?.verified, doctorRecord?.hospitalId]);

  const handleInvoiceStatus = async (inv: InvoiceRecord, nextStatus: 'Pending' | 'Paid') => {
    if (!firebaseUser) return;
    setBusyId(inv.id);
    setNotice(null);
    setError(null);
    try {
      const actorRole = isAdmin ? 'admin' : 'doctor';
      const { dueAmount } = await updateInvoicePaymentStatus(inv, nextStatus, firebaseUser.uid, actorRole);

      const patientEmail = await getUserEmailById(inv.patientId);
      let emailStatus: 'sent' | 'failed' | 'not_configured' | 'skipped' = 'not_configured';
      let emailMsg = '';

      if (patientEmail) {
        const res = await sendAppointmentEmail({
          to: patientEmail,
          invoiceId: inv.id,
          subject: `Invoice ${inv.invoiceCode} Updated — ${nextStatus}`,
          body: [
            'Hello,',
            '',
            `Your invoice ${inv.invoiceCode} at ${inv.hospitalName || inv.hospitalId} has been updated to: ${nextStatus}.`,
            `Total Bill: ${formatINR(inv.totalAmount, inv.currency)}`,
            `Confirmed Insurance: ${formatINR(inv.confirmedInsuranceAmount, inv.currency)}`,
            `Remaining Patient Due: ${formatINR(dueAmount, inv.currency)}`,
            '',
            '— Healora AI',
          ].join('\n'),
        });
        emailStatus = res.emailStatus;
        emailMsg = res.message;
      } else {
        emailMsg = 'Patient email address was not available for email notification.';
      }

      await createNotification({
        recipientId: inv.patientId,
        recipientRole: 'patient',
        title: `Invoice ${inv.invoiceCode} Marked ${nextStatus}`,
        message:
          nextStatus === 'Paid'
            ? `Your invoice at ${inv.hospitalName || 'the hospital'} has been marked as Paid. Remaining due: ${formatINR(dueAmount, inv.currency)}.`
            : `Your invoice at ${inv.hospitalName || 'the hospital'} has been updated to Pending. Remaining due: ${formatINR(dueAmount, inv.currency)}.`,
        type: 'billing_updated',
        emailStatus,
      }).catch((err) => console.warn('Notification warning:', err));

      setInvoices((prev) =>
        prev.map((row) =>
          row.id === inv.id
            ? {
                ...row,
                status: nextStatus,
                paidAmount: nextStatus === 'Paid' ? Math.max(0, row.totalAmount - row.confirmedInsuranceAmount) : 0,
                dueAmount,
              }
            : row,
        ),
      );

      setNotice({
        text: `Invoice ${inv.invoiceCode} updated to ${nextStatus} (synced to Patient Portal). ${emailMsg}`,
        tone: emailStatus === 'sent' ? 'ok' : 'warn',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update invoice status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleInsuranceStatus = async (
    sub: InsuranceSubmissionRecord,
    nextStatus: 'submitted' | 'under_review',
  ) => {
    if (!firebaseUser) return;
    setBusyId(sub.id);
    setNotice(null);
    setError(null);
    try {
      const actorRole = isAdmin ? 'admin' : 'doctor';
      await updateInsuranceReviewStatus(sub, nextStatus, firebaseUser.uid, actorRole);

      const label = INSURANCE_LABEL[nextStatus];
      const patientEmail = await getUserEmailById(sub.patientId);
      let emailStatus: 'sent' | 'failed' | 'not_configured' | 'skipped' = 'not_configured';
      let emailMsg = '';

      if (patientEmail) {
        const res = await sendAppointmentEmail({
          to: patientEmail,
          submissionId: sub.id,
          subject: `Insurance Claim Update (${sub.id}) — ${label}`,
          body: [
            'Hello,',
            '',
            `Your insurance submission (${sub.id}) for ${sub.provider} (Policy ${sub.policyNumber}) has been updated to: ${label}.`,
            '',
            'Note: Final coverage approval is confirmed only after formal hospital/insurer verification.',
            '',
            '— Healora AI',
          ].join('\n'),
        });
        emailStatus = res.emailStatus;
        emailMsg = res.message;
      }

      await createNotification({
        recipientId: sub.patientId,
        recipientRole: 'patient',
        title: `Insurance Status: ${label}`,
        message: `Your insurance submission (${sub.id}) for ${sub.provider} is now marked as ${label}.`,
        type: 'insurance_updated',
        emailStatus,
      }).catch((err) => console.warn('Notification warning:', err));

      setSubmissions((prev) =>
        prev.map((row) => (row.id === sub.id ? { ...row, reviewStatus: nextStatus } : row)),
      );

      setNotice({
        text: `Insurance ${sub.id} updated to ${label} (synced to Patient Portal). ${emailMsg}`,
        tone: emailStatus === 'sent' || !patientEmail ? 'ok' : 'warn',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update insurance status.');
    } finally {
      setBusyId(null);
    }
  };

  if (!canManage) {
    return (
      <DoctorShell breadcrumb="Billing & Insurance">
        <div className="max-w-xl p-8 rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 space-y-3">
          <h1 className="text-xl font-semibold text-amber-900 dark:text-amber-200">
            Verification Required
          </h1>
          <p className="text-sm text-amber-800 dark:text-amber-300">
            Only verified active doctors assigned to a hospital (or administrators) can update patient billing and insurance statuses.
          </p>
          <Link
            to="/doctor/register"
            className="inline-flex px-4 py-2 text-xs font-semibold rounded-lg bg-amber-700 text-white hover:bg-amber-800"
          >
            View Registration Status
          </Link>
        </div>
      </DoctorShell>
    );
  }

  return (
    <DoctorShell breadcrumb="Billing & Insurance">
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
              Billing &amp; Insurance
            </h1>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Updates sync automatically in real time to the Patient Portal and send notifications.
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 self-start">
            <button
              type="button"
              onClick={() => setTab('billing')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
                tab === 'billing'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <ReceiptText className="w-3.5 h-3.5" />
              <span>Billing ({invoices.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('insurance')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
                tab === 'insurance'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Insurance ({submissions.length})</span>
            </button>
          </div>
        </div>

        {notice && (
          <div
            className={`p-4 rounded-xl border text-sm ${
              notice.tone === 'ok'
                ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200'
                : 'border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200'
            }`}
          >
            {notice.text}
          </div>
        )}
        {error && (
          <div className="p-4 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-sm text-rose-800 dark:text-rose-200">
            {error}
          </div>
        )}

        {loading ? (
          <div className="text-sm text-slate-500">Loading records...</div>
        ) : tab === 'billing' ? (
          invoices.length === 0 ? (
            <div className="p-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center text-sm text-slate-600 dark:text-slate-400">
              No invoices found yet for this hospital.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <table className="w-full text-sm text-left">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="py-3 px-4 font-medium">Invoice ID</th>
                    <th className="py-3 px-4 font-medium">Hospital</th>
                    <th className="py-3 px-4 font-medium">Issued</th>
                    <th className="py-3 px-4 font-medium text-right">Total</th>
                    <th className="py-3 px-4 font-medium text-right">Due</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium text-right">Update Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {invoices.map((inv) => {
                    const isPaid = inv.status === 'Paid';
                    const due = Math.max(0, inv.totalAmount - inv.confirmedInsuranceAmount - inv.paidAmount);
                    return (
                      <tr key={inv.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4 font-mono whitespace-nowrap">{inv.invoiceCode}</td>
                        <td className="py-3 px-4 max-w-[180px] truncate">{inv.hospitalName || inv.hospitalId}</td>
                        <td className="py-3 px-4 tabular-nums whitespace-nowrap">{inv.issuedDate}</td>
                        <td className="py-3 px-4 text-right tabular-nums whitespace-nowrap">{formatINR(inv.totalAmount, inv.currency)}</td>
                        <td className="py-3 px-4 text-right font-semibold tabular-nums whitespace-nowrap">{formatINR(due, inv.currency)}</td>
                        <td className={`py-3 px-4 font-semibold whitespace-nowrap ${isPaid ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
                          {inv.status}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              disabled={busyId === inv.id || isPaid}
                              onClick={() => handleInvoiceStatus(inv, 'Paid')}
                              className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white font-medium hover:bg-emerald-800 disabled:opacity-40"
                            >
                              Paid
                            </button>
                            <button
                              type="button"
                              disabled={busyId === inv.id || inv.status === 'Pending'}
                              onClick={() => handleInvoiceStatus(inv, 'Pending')}
                              className="px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 font-medium hover:bg-amber-50 dark:hover:bg-amber-950/30 disabled:opacity-40"
                            >
                              Pending
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : submissions.length === 0 ? (
          <div className="p-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center text-sm text-slate-600 dark:text-slate-400">
            No insurance submissions found yet for this hospital.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <table className="w-full text-sm text-left">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-3 px-4 font-medium">Submission ID</th>
                  <th className="py-3 px-4 font-medium">Provider</th>
                  <th className="py-3 px-4 font-medium">Policy / Member</th>
                  <th className="py-3 px-4 font-medium">Policyholder</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium text-right">Update Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {submissions.map((sub) => {
                  const locked = sub.reviewStatus === 'verified' || sub.reviewStatus === 'declined';
                  return (
                    <tr key={sub.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 font-mono whitespace-nowrap">{sub.id}</td>
                      <td className="py-3 px-4 font-medium">{sub.provider}</td>
                      <td className="py-3 px-4 font-mono whitespace-nowrap">{sub.policyNumber} · {sub.memberId}</td>
                      <td className="py-3 px-4 whitespace-nowrap">{sub.policyholderName}</td>
                      <td className="py-3 px-4 font-semibold whitespace-nowrap text-sky-700 dark:text-sky-400">
                        {INSURANCE_LABEL[sub.reviewStatus]}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busyId === sub.id || locked || sub.reviewStatus === 'submitted'}
                            onClick={() => handleInsuranceStatus(sub, 'submitted')}
                            className="px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 font-medium hover:bg-amber-50 dark:hover:bg-amber-950/30 disabled:opacity-40"
                          >
                            Pending
                          </button>
                          <button
                            type="button"
                            disabled={busyId === sub.id || locked || sub.reviewStatus === 'under_review'}
                            onClick={() => handleInsuranceStatus(sub, 'under_review')}
                            className="px-3 py-1.5 rounded-lg bg-sky-700 text-white font-medium hover:bg-sky-800 disabled:opacity-40"
                          >
                            Under Reviewing
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </DoctorShell>
  );
}
