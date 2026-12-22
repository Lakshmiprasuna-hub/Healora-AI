import { useEffect, useState, type FormEvent } from 'react';
import { Send } from 'lucide-react';
import { DoctorShell } from './DoctorShell';
import { useAuth } from '../../contexts/AuthContext';
import { listDoctorAppointments } from '../../lib/firestoreDb';
import { callAgentOrchestrator } from '../../lib/api';

interface Msg {
  role: 'user' | 'assistant';
  text: string;
}

const SUGGESTIONS = [
  'Summarize my pending appointments',
  'Which appointments are scheduled for today?',
  'Draft a polite reschedule message for a delayed slot',
  'Give me a quick breakdown of my appointment statuses',
];

export function DoctorAssistantPage() {
  const { firebaseUser, doctorRecord, isAdmin } = useAuth();
  const [messages, setMessages] = useState<Msg[]>([
    {
      role: 'assistant',
      text: 'Hello Doctor. I can help summarize your authorized appointments, review schedules, draft administrative messages, and explain appointment counts. I do not provide autonomous clinical diagnoses or treatment prescriptions.',
    },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [contextData, setContextData] = useState<Record<string, unknown>>({});

  useEffect(() => {
    if (!firebaseUser || (!doctorRecord?.verified && !isAdmin)) return;
    (async () => {
      try {
        const apts = await listDoctorAppointments(doctorRecord?.id || firebaseUser.uid);
        setContextData({
          today: new Date().toISOString().slice(0, 10),
          doctorName: doctorRecord?.fullName || 'Doctor',
          specialization: doctorRecord?.specialization || '',
          hospital: doctorRecord?.hospitalName || 'Assigned Hospital',
          appointments: apts.map((a) => ({
            code: a.appointmentCode,
            patient: a.patientName,
            date: a.date,
            time: a.slotTime,
            status: a.status,
            urgencyFlag: a.aiUrgencyFlag,
            symptoms: a.symptoms,
          })),
        });
      } catch {
        // ignore
      }
    })();
  }, [firebaseUser, doctorRecord, isAdmin]);

  const send = async (text: string) => {
    if (!text.trim() || sending) return;
    setMessages((prev) => [...prev, { role: 'user', text: text.trim() }]);
    setInput('');
    setSending(true);
    try {
      const res = await callAgentOrchestrator<{ reply: string }>(
        'doctor-assistant-agent',
        'doctor_chat',
        { message: text.trim(), context: contextData },
      );
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: res.ok && res.data?.reply ? res.data.reply : res.error || 'Request could not be completed.',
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
    void send(input);
  };

  return (
    <DoctorShell breadcrumb="Doctor AI Assistant">
      <div className="max-w-4xl space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Doctor AI Assistant</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Strictly scoped to your authorized appointment records for administrative workflows only.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => void send(s)}
              className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:border-teal-600 transition-colors"
            >
              {s}
            </button>
          ))}
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col h-[460px]">
          <div className="flex-1 p-5 space-y-4 overflow-y-auto">
            {messages.map((m, i) => (
              <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[82%] px-4 py-3 rounded-xl text-sm whitespace-pre-wrap leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-teal-700 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {m.text}
                </div>
              </div>
            ))}
            {sending && <div className="text-xs text-slate-500">Thinking...</div>}
          </div>
          <form onSubmit={handleSubmit} className="p-3 border-t border-slate-200 dark:border-slate-800 flex gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about your schedule, pending requests, or draft an admin message..."
              className="flex-1 px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold rounded-lg bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-60"
            >
              <Send className="w-4 h-4" />
              <span>Send</span>
            </button>
          </form>
        </div>
      </div>
    </DoctorShell>
  );
}
