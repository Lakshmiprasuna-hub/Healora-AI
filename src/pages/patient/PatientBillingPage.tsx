import { useEffect, useState } from 'react';
import { Download, Eye, MessageSquare, X } from 'lucide-react';
import { PatientShell } from './PatientShell';
import { useAuth } from '../../contexts/AuthContext';
import { subscribePatientInsurance, subscribePatientInvoices } from '../../lib/firestoreDb';
import { exportInvoicePdf, formatINR } from '../../lib/exporters';
import { callAgentOrchestrator } from '../../lib/api';
import type { InsuranceSubmissionRecord, InvoiceRecord } from '../../types';

const INSURANCE_STATUS_LABEL: Record<InsuranceSubmissionRecord['reviewStatus'], string> = {
  submitted: 'Pending',
  under_review: 'Under Reviewing',
  verified: 'Verified',
  declined: 'Declined',
};

export function PatientBillingPage() {
  const { firebaseUser } = useAuth();
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [insuranceList, setInsuranceList] = useState<InsuranceSubmissionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewInvoice, setViewInvoice] = useState<InvoiceRecord | null>(null);
  const [aiTarget, setAiTarget] = useState<InvoiceRecord | null>(null);
  const [aiQuestion, setAiQuestion] = useState('Why is my patient due amount calculated this way?');
  const [aiReply, setAiReply] = useState('');
  const [aiLoading, setAiLoading] = useState(false);

  useEffect(() => {
    if (!firebaseUser) return;
    setLoading(true);
    const unsubInv = subscribePatientInvoices(
      firebaseUser.uid,
      (list) => {
        setInvoices(list);
        setLoading(false);
      },
      (err) => {
        console.error(err);
        setLoading(false);
      },
    );
    const unsubIns = subscribePatientInsurance(
      firebaseUser.uid,
      (list) => setInsuranceList(list),
      (err) => console.error(err),
    );
    return () => {
      unsubInv();
      unsubIns();
    };
  }, [firebaseUser]);

  const askAi = async () => {
    if (!aiTarget || !aiQuestion.trim()) return;
    setAiLoading(true);
    setAiReply('');
    try {
      const res = await callAgentOrchestrator<{ reply: string }>('billing-agent', 'explain_invoice', {
        invoice: {
          invoiceCode: aiTarget.invoiceCode,
          totalAmount: aiTarget.totalAmount,
          confirmedInsuranceAmount: aiTarget.confirmedInsuranceAmount,
          paidAmount: aiTarget.paidAmount,
          dueAmount: Math.max(0, aiTarget.totalAmount - aiTarget.confirmedInsuranceAmount - aiTarget.paidAmount),
          status: aiTarget.status,
          currency: aiTarget.currency,
        },
        question: aiQuestion.trim(),
      });
      setAiReply(res.ok && res.data?.reply ? res.data.reply : res.error || 'Could not retrieve billing explanation.');
    } catch (err) {
      setAiReply(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setAiLoading(false);
    }
  };

  const totalDue = invoices.reduce(
    (sum, inv) => sum + Math.max(0, inv.totalAmount - inv.confirmedInsuranceAmount - inv.paidAmount),
    0,
  );

  return (
    <PatientShell breadcrumb="Billing & Invoices">
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Billing &amp; Invoices</h1>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Patient Due = Total Bill − Confirmed Insurance Coverage − Payments Already Received.
            </p>
          </div>
          <div className="text-left sm:text-right">
            <div className="text-xs text-slate-500 dark:text-slate-400">Total Outstanding Due</div>
            <div className="text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
              {formatINR(totalDue)}
            </div>
          </div>
        </div>

        {loading ? (
          <div className="text-sm text-slate-500">Loading invoices...</div>
        ) : invoices.length === 0 ? (
          <div className="p-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center text-sm text-slate-600 dark:text-slate-400">
            No invoices generated yet. Invoices appear once you book an appointment and complete the insurance step.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <table className="w-full text-sm text-left">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-3 px-4 font-medium">Invoice ID</th>
                  <th className="py-3 px-4 font-medium">Issued</th>
                  <th className="py-3 px-4 font-medium">Hospital</th>
                  <th className="py-3 px-4 font-medium text-right">Total</th>
                  <th className="py-3 px-4 font-medium text-right">Confirmed Ins.</th>
                  <th className="py-3 px-4 font-medium text-right">Paid</th>
                  <th className="py-3 px-4 font-medium text-right">Patient Due</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {invoices.map((inv) => {
                  const computedDue = Math.max(0, inv.totalAmount - inv.confirmedInsuranceAmount - inv.paidAmount);
                  return (
                    <tr key={inv.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 font-mono text-xs whitespace-nowrap">{inv.invoiceCode}</td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap tabular-nums">{inv.issuedDate}</td>
                      <td className="py-3 px-4 text-xs max-w-[180px] truncate">{inv.hospitalName || inv.hospitalId}</td>
                      <td className="py-3 px-4 text-right tabular-nums whitespace-nowrap">{formatINR(inv.totalAmount, inv.currency)}</td>
                      <td className="py-3 px-4 text-right tabular-nums whitespace-nowrap">{formatINR(inv.confirmedInsuranceAmount, inv.currency)}</td>
                      <td className="py-3 px-4 text-right tabular-nums whitespace-nowrap">{formatINR(inv.paidAmount, inv.currency)}</td>
                      <td className="py-3 px-4 text-right font-semibold tabular-nums whitespace-nowrap">{formatINR(computedDue, inv.currency)}</td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">{inv.status}</td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setViewInvoice(inv)}
                            className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                            title="View Invoice"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => exportInvoicePdf({ ...inv, dueAmount: computedDue })}
                            className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                            title="Download PDF"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setAiTarget(inv);
                              setAiReply('');
                            }}
                            className="px-2 py-1 text-xs font-medium rounded-md border border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950/40 inline-flex items-center gap-1"
                          >
                            <MessageSquare className="w-3 h-3" />
                            <span>Ask AI</span>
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

        {/* Insurance Claim Status (Live Sync) */}
        <div className="space-y-3 pt-2">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
            Insurance Submissions ({insuranceList.length})
          </h2>
          {insuranceList.length === 0 ? (
            <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-500 dark:text-slate-400">
              No insurance claims submitted yet.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <table className="w-full text-sm text-left">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="py-3 px-4 font-medium">Submission ID</th>
                    <th className="py-3 px-4 font-medium">Provider</th>
                    <th className="py-3 px-4 font-medium">Policy Number</th>
                    <th className="py-3 px-4 font-medium">Appointment</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {insuranceList.map((sub) => (
                    <tr key={sub.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 font-mono whitespace-nowrap">{sub.id}</td>
                      <td className="py-3 px-4 font-medium">{sub.provider}</td>
                      <td className="py-3 px-4 font-mono whitespace-nowrap">{sub.policyNumber}</td>
                      <td className="py-3 px-4 font-mono whitespace-nowrap">{sub.appointmentId}</td>
                      <td className={`py-3 px-4 font-semibold whitespace-nowrap ${
                        sub.reviewStatus === 'verified'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : sub.reviewStatus === 'under_review'
                          ? 'text-sky-700 dark:text-sky-400'
                          : sub.reviewStatus === 'declined'
                          ? 'text-rose-700 dark:text-rose-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}>
                        {INSURANCE_STATUS_LABEL[sub.reviewStatus]}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400">
          Online payment gateway is kept configurable and is not active until credentials are provided. Pending insurance claims are never assumed approved.
        </p>

        {/* View Invoice Modal */}
        {viewInvoice && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
            <div className="max-w-md w-full p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold font-mono">{viewInvoice.invoiceCode}</h3>
                <button type="button" onClick={() => setViewInvoice(null)} className="p-1">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-slate-500">Hospital</span>
                  <span className="text-right">{viewInvoice.hospitalName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Issued Date</span>
                  <span className="tabular-nums">{viewInvoice.issuedDate}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Status</span>
                  <span>{viewInvoice.status}</span>
                </div>
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex justify-between">
                  <span>Total Bill</span>
                  <span className="tabular-nums">{formatINR(viewInvoice.totalAmount, viewInvoice.currency)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Confirmed Insurance</span>
                  <span className="tabular-nums">- {formatINR(viewInvoice.confirmedInsuranceAmount, viewInvoice.currency)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Payments Received</span>
                  <span className="tabular-nums">- {formatINR(viewInvoice.paidAmount, viewInvoice.currency)}</span>
                </div>
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex justify-between font-semibold">
                  <span>Patient Due</span>
                  <span className="tabular-nums">
                    {formatINR(
                      Math.max(0, viewInvoice.totalAmount - viewInvoice.confirmedInsuranceAmount - viewInvoice.paidAmount),
                      viewInvoice.currency,
                    )}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => exportInvoicePdf(viewInvoice)}
                className="w-full py-2 text-sm font-semibold rounded-lg bg-sky-700 text-white hover:bg-sky-800"
              >
                Download PDF Invoice
              </button>
            </div>
          </div>
        )}

        {/* Ask AI About Bill Modal */}
        {aiTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
            <div className="max-w-lg w-full p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold">Ask AI About {aiTarget.invoiceCode}</h3>
                <button type="button" onClick={() => setAiTarget(null)} className="p-1">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <textarea
                rows={2}
                value={aiQuestion}
                onChange={(e) => setAiQuestion(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <button
                type="button"
                disabled={aiLoading}
                onClick={askAi}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-sky-700 text-white hover:bg-sky-800 disabled:opacity-60"
              >
                {aiLoading ? 'Checking invoice...' : 'Ask Billing Agent'}
              </button>
              {aiReply && (
                <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm whitespace-pre-wrap">
                  {aiReply}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </PatientShell>
  );
}
