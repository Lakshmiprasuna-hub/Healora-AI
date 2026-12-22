import { useEffect, useState, type FormEvent } from 'react';
import { Send } from 'lucide-react';
import { PatientShell } from './PatientShell';
import { useAuth } from '../../contexts/AuthContext';
import { SUPPORTED_LANGUAGES } from '../../config/brand';
import {
  listActiveHospitals,
  listAllVerifiedDoctorProfiles,
  listPatientAppointments,
  listPatientInvoices,
} from '../../lib/firestoreDb';
import { callAgentOrchestrator } from '../../lib/api';

interface ChatMessage {
  role: 'user' | 'assistant';
  text: string;
}

const SUGGESTIONS = [
  'What are my upcoming appointments?',
  'Which hospitals accept Star Health (Demo)?',
  'Which hospitals are available in Tirupati?',
  'Explain what documents I need for insurance review.',
];

export function PatientAssistantPage() {
  const { firebaseUser } = useAuth();
  const [language, setLanguage] = useState('English');
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'assistant',
      text: 'Hello! I am your Healora AI administrative assistant. Ask me about hospitals, doctors, appointments, insurance requirements, or billing. I do not diagnose medical conditions or prescribe medication.',
    },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [contextData, setContextData] = useState<Record<string, unknown>>({});

  useEffect(() => {
    if (!firebaseUser) return;
    (async () => {
      try {
        const [hospitals, doctors, appointments, invoices] = await Promise.all([
          listActiveHospitals(),
          listAllVerifiedDoctorProfiles(),
          listPatientAppointments(firebaseUser.uid),
          listPatientInvoices(firebaseUser.uid),
        ]);
        setContextData({
          hospitals: hospitals.map((h) => ({
            name: h.name,
            state: h.state,
            district: h.district,
            address: h.address,
            phone: h.phone,
            workingHours: h.workingHours,
            specialties: h.specialties,
            acceptedInsurance: h.acceptedInsurance,
            requiredDocuments: h.requiredDocuments,
          })),
          doctors: doctors.slice(0, 60).map((d) => ({
            fullName: d.fullName,
            specialization: d.specialization,
            qualification: d.qualification,
            experienceYears: d.experienceYears,
            hospitalName: d.hospitalName,
            availableDays: d.availableDays,
            consultationHours: d.consultationHours,
            consultationFee: d.consultationFee,
          })),
          appointments: appointments.map((a) => ({
            code: a.appointmentCode,
            hospital: a.hospitalName,
            doctor: a.doctorName,
            date: a.date,
            time: a.slotTime,
            status: a.status,
          })),
          invoices: invoices.map((i) => ({
            code: i.invoiceCode,
            total: i.totalAmount,
            confirmedInsurance: i.confirmedInsuranceAmount,
            paid: i.paidAmount,
            due: Math.max(0, i.totalAmount - i.confirmedInsuranceAmount - i.paidAmount),
            status: i.status,
          })),
        });
      } catch {
        // ignore context fetch failures
      }
    })();
  }, [firebaseUser]);

  const sendMessage = async (textToSend: string) => {
    if (!textToSend.trim() || sending) return;
    const msg = textToSend.trim();
    setMessages((prev) => [...prev, { role: 'user', text: msg }]);
    setInput('');
    setSending(true);
    try {
      const res = await callAgentOrchestrator<{ reply: string }>(
        'patient-assistant-agent',
        'patient_chat',
        { message: msg, language, context: contextData },
      );
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: res.ok && res.data?.reply ? res.data.reply : res.error || 'Unable to respond right now.',
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: err instanceof Error ? err.message : 'Request failed.' },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  return (
    <PatientShell breadcrumb="AI Assistant">
      <div className="max-w-4xl space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Patient AI Assistant</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Grounded in authorized platform records. Not a substitute for professional medical advice.
            </p>
          </div>
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            aria-label="Response language"
          >
            {SUPPORTED_LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.label}>
                {lang.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap gap-2">
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => void sendMessage(s)}
              className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:border-sky-600 transition-colors"
            >
              {s}
            </button>
          ))}
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col h-[480px]">
          <div className="flex-1 p-5 space-y-4 overflow-y-auto">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[82%] px-4 py-3 rounded-xl text-sm whitespace-pre-wrap leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-sky-700 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {m.text}
                </div>
              </div>
            ))}
            {sending && (
              <div className="text-xs text-slate-500">Thinking...</div>
            )}
          </div>

          <form
            onSubmit={handleSubmit}
            className="p-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about hospitals, appointments, insurance, or billing..."
              className="flex-1 px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-sky-600"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold rounded-lg bg-sky-700 text-white hover:bg-sky-800 disabled:opacity-60"
            >
              <Send className="w-4 h-4" />
              <span>Send</span>
            </button>
          </form>
        </div>
      </div>
    </PatientShell>
  );
}
