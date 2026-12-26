import { DEFAULT_GEMINI_MODEL, getGeminiClient, isGeminiConfigured } from '../gemini';
import {
  getAgentState,
  listAgentStates,
  recordAgentOutcome,
  recordAgentStart,
  type AgentExecutionMode,
} from '../agentRegistry';
import { logServerEvent } from '../logger';
import { SYMPTOMS_CATALOG } from '../../src/data/symptomsCatalog';

export interface OrchestratorRequest {
  agentId: string;
  action: string;
  actorUid: string;
  payload: Record<string, unknown>;
}

export interface OrchestratorResponse<T = unknown> {
  ok: boolean;
  agentId: string;
  agentName: string;
  action: string;
  status: 'success' | 'failed' | 'blocked';
  latencyMs: number;
  summary: string;
  executionMode?: AgentExecutionMode;
  data?: T;
  error?: string;
}

const SAFETY_DISCLAIMER =
  'This suggestion is for preliminary specialist navigation only and is not a medical diagnosis. Please consult a qualified physician for clinical evaluation. Do not use this tool to prescribe medicines or decide treatment.';

const CLEAN_FORMAT_INSTRUCTION =
  'FORMATTING RULES: Return clean, readable plain text only. Do NOT use Markdown symbols such as ***, ###, ##, #, **bold**, *italic*, backticks, code fences, raw JSON, or emojis. Use simple headings, short paragraphs, and numbered lists (1., 2., 3.). Keep responses brief and concise (under 140 words unless listing records).';

const GEMINI_TIMEOUT_MS = 12000;
const RATE_LIMIT_COOLDOWN_MS = 5 * 60 * 1000;
const TRANSIENT_ERROR_COOLDOWN_MS = 60 * 1000;
let geminiCooldownUntil = 0;
let lastGeminiError: string | null = null;
let lastGeminiStatus: 'ready' | 'error' = 'ready';

export function getGeminiHealth(): {
  configured: boolean;
  status: 'ready' | 'cooldown' | 'unconfigured' | 'error';
  cooldownSeconds: number;
  lastError: string | null;
} {
  if (!isGeminiConfigured()) {
    return { configured: false, status: 'unconfigured', cooldownSeconds: 0, lastError: null };
  }
  const remaining = Math.max(0, Math.ceil((geminiCooldownUntil - Date.now()) / 1000));
  if (remaining > 0) {
    return { configured: true, status: 'cooldown', cooldownSeconds: remaining, lastError: lastGeminiError };
  }
  return {
    configured: true,
    status: lastGeminiStatus,
    cooldownSeconds: 0,
    lastError: lastGeminiStatus === 'error' ? lastGeminiError : null,
  };
}

function canAttemptGemini(): boolean {
  return isGeminiConfigured() && Date.now() >= geminiCooldownUntil;
}

function recordGeminiFailure(err: unknown, agentId: string): void {
  const msg = err instanceof Error ? err.message : String(err);
  const status = (err as { status?: number; statusCode?: number })?.status ||
    (err as { status?: number; statusCode?: number })?.statusCode;
  if (status === 401 || status === 403 || /api key not valid|invalid api key|unauthorized/i.test(msg)) {
    lastGeminiStatus = 'error';
    lastGeminiError = 'Gemini API authentication failed. Verify GEMINI_API_KEY in Secrets.';
    geminiCooldownUntil = Date.now() + RATE_LIMIT_COOLDOWN_MS;
    logServerEvent('agent', agentId, 'error', lastGeminiError, { httpStatus: status || 401 });
  } else if (status === 429 || /429|rate limit|quota|too_many_requests/i.test(msg)) {
    lastGeminiStatus = 'ready';
    lastGeminiError = 'Temporary rate limit; using built-in fallback while cooling down.';
    geminiCooldownUntil = Date.now() + RATE_LIMIT_COOLDOWN_MS;
    logServerEvent('agent', agentId, 'warn', 'Gemini rate limit reached; cooling down', { cooldownSec: 300 });
  } else {
    lastGeminiStatus = 'ready';
    lastGeminiError = msg.slice(0, 140);
    geminiCooldownUntil = Date.now() + TRANSIENT_ERROR_COOLDOWN_MS;
    logServerEvent('agent', agentId, 'warn', 'Gemini request unavailable; using fallback', {
      reason: msg.slice(0, 120),
    });
  }
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`Gemini request timed out after ${ms}ms`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const EMERGENCY_PATTERN =
  /\b(severe chest pain|chest pain|crushing pressure|heart attack|difficulty breathing|breathing difficulty|shortness of breath|stroke|slurred speech|face drooping|severe bleeding|loss of consciousness|unconscious|passed out|anaphylaxis|seizure|suicidal)\b/i;

/**
 * Deterministically strips stray Markdown syntax, code fences, and emojis
 * so UI responses are always clean plain text.
 */
export function sanitizePlainText(input: string): string {
  if (!input) return '';
  let text = String(input);

  // Strip fenced code blocks (keep inner text if readable)
  text = text.replace(/```[a-zA-Z0-9_-]*\n?([\s\S]*?)```/g, '$1');
  // Strip inline backticks
  text = text.replace(/`([^`]*)`/g, '$1');
  // Remove bold/italic markers (***, **, __)
  text = text.replace(/\*{2,3}/g, '');
  text = text.replace(/_{2,3}/g, '');
  // Remove markdown horizontal rules
  text = text.replace(/^[ \t]*[-*_]{3,}[ \t]*$/gm, '');
  // Strip markdown headings (### Title -> Title)
  text = text.replace(/^[ \t]*#{1,6}[ \t]+/gm, '');
  // Convert markdown bullet markers (- item or * item) to clean lines without leading asterisk
  text = text.replace(/^[ \t]*\*[ \t]+/gm, '- ');
  // Remove stray single asterisks wrapping words (*word* -> word)
  text = text.replace(/(^|\s)\*([^\s*][^*]*?)\*(?=$|\s|[.,;:!?])/g, '$1$2');
  // Strip common emojis/pictographs cleanly
  text = text.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '');
  // Collapse excessive blank lines
  text = text.replace(/\n{3,}/g, '\n\n');
  return text.trim();
}

function matchCatalogSpecialties(rawText: string): {
  specialties: string[];
  matchedSymptoms: string[];
} {
  const lower = rawText.toLowerCase();
  const counts = new Map<string, number>();
  const matched: string[] = [];

  for (const item of SYMPTOMS_CATALOG) {
    const symLower = item.name.toLowerCase();
    const parts = symLower
      .split(/[/()&,]+/)
      .map((p) => p.trim())
      .filter((p) => p.length >= 3);
    if (lower.includes(symLower) || parts.some((p) => lower.includes(p))) {
      matched.push(item.name);
      for (const sp of item.specializations) {
        counts.set(sp, (counts.get(sp) || 0) + 1);
      }
    }
  }

  const cueMap: Array<[RegExp, string]> = [
    [/tooth|gum|dental|molar|cavity|jaw/, 'Dentistry'],
    [/fever|flu|body ache|chills|cold|infection/, 'General Medicine'],
    [/rash|skin|itch|acne|eczema|fungal|allergy|hair|blister/, 'Dermatology'],
    [/eye|vision|blur|cornea|tear|cataract/, 'Ophthalmology'],
    [/ear|nose|throat|sinus|tonsil|hearing|sneez|hoarse/, 'ENT'],
    [/heart|chest|palpitation|blood pressure|cardiac/, 'Cardiology'],
    [/cough|breath|asthma|wheez|lung|snor/, 'Pulmonology'],
    [/stomach|abdomin|acid|bloat|gas|diarrhea|constipat|vomit|nausea|jaundice|liver/, 'Gastroenterology'],
    [/back|knee|joint|shoulder|wrist|bone|fracture|muscle|neck|stiff/, 'Orthopedics'],
    [/headache|migraine|dizz|vertigo|seizure|numb|tremor|memory|nerve/, 'Neurology'],
    [/period|pregnan|menstru|pelvic|pcos|gynec/, 'Gynecology'],
    [/child|kid|baby|infant|pediatric/, 'Pediatrics'],
    [/anxiety|stress|depress|sleep|panic|mood/, 'Psychiatry'],
    [/urin|kidney|bladder|prostate/, 'Urology'],
    [/thyroid|diabetes|sugar|hormon/, 'Endocrinology'],
    [/lump|tumor|cancer|oncolog/, 'Oncology'],
  ];

  for (const [regex, spec] of cueMap) {
    if (regex.test(lower)) {
      counts.set(spec, (counts.get(spec) || 0) + 1);
    }
  }

  const sorted = Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([sp]) => sp)
    .slice(0, 3);

  return {
    specialties: sorted.length > 0 ? sorted : ['General Medicine'],
    matchedSymptoms: matched.slice(0, 8),
  };
}

function classifyOrchestratorIntent(message: string): string {
  const lower = message.toLowerCase();
  if (/invoice|bill|payment|amount due|rupee|fee|paid|pending payment/.test(lower)) {
    return 'billing-agent';
  }
  if (/insurance|policy|claim|coverage|eligibility|member id/.test(lower)) {
    return 'insurance-processing-agent';
  }
  if (/extract|upload|document|scan|card photo/.test(lower)) {
    return 'document-intelligence-agent';
  }
  if (/hospital|district|state|clinic|near|find hospital/.test(lower)) {
    return 'hospital-discovery-agent';
  }
  if (/email|notify|notification|alert|reminder/.test(lower)) {
    return 'notification-agent';
  }
  if (/analytics|report|metric|stat|trend|overview|total/.test(lower)) {
    return 'analytics-agent';
  }
  if (/register|onboard|welcome|new patient/.test(lower)) {
    return 'patient-registration-agent';
  }
  if (/doctor schedule|reschedule|pending appointment|doctor assistant/.test(lower)) {
    return 'doctor-assistant-agent';
  }
  if (/symptom|tooth|fever|pain|rash|cough|headache|itch|dizzy|eye|ear|stomach/.test(lower)) {
    return 'symptom-navigation-agent';
  }
  return 'patient-assistant-agent';
}

function buildCurrency(val: unknown): number {
  const num = Number(val);
  return Number.isFinite(num) ? Math.max(0, num) : 0;
}

function buildPatientFallbackReply(message: string, context: Record<string, unknown>): string {
  const lower = message.toLowerCase();
  const hospitals = Array.isArray(context.hospitals) ? (context.hospitals as Array<Record<string, unknown>>) : [];
  const doctors = Array.isArray(context.doctors) ? (context.doctors as Array<Record<string, unknown>>) : [];
  const appointments = Array.isArray(context.appointments) ? (context.appointments as Array<Record<string, unknown>>) : [];
  const invoices = Array.isArray(context.invoices) ? (context.invoices as Array<Record<string, unknown>>) : [];

  if (EMERGENCY_PATTERN.test(lower)) {
    return 'Emergency Notice\n\nYour message mentions symptoms that may need urgent medical evaluation. Please seek immediate emergency care or call 108 or 112 in India instead of waiting for a routine appointment.';
  }

  if (/appointment|upcoming|book|reschedule|cancel/.test(lower)) {
    if (appointments.length === 0) {
      return 'Your Appointments\n\nYou do not have any booked appointments yet. Open Find a Hospital to search by state, district, or symptoms and book a consultation.';
    }
    const lines = appointments.slice(0, 5).map(
      (a, idx) =>
        `${idx + 1}. ${String(a.doctor || 'Doctor')} at ${String(a.hospital || 'Hospital')}\nDate: ${String(a.date || 'TBD')} at ${String(a.time || 'TBD')}\nStatus: ${String(a.status || 'pending')}`,
    );
    return `Your Appointments\n\n${lines.join('\n\n')}`;
  }

  if (/invoice|bill|due|payment/.test(lower)) {
    if (invoices.length === 0) {
      return 'Your Billing Summary\n\nNo invoices are recorded on your account yet. Invoices appear automatically after booking an appointment and completing the insurance step.';
    }
    const lines = invoices.slice(0, 5).map((inv, idx) => {
      const total = buildCurrency(inv.total);
      const insured = buildCurrency(inv.confirmedInsurance);
      const paid = buildCurrency(inv.paid);
      const due = Math.max(0, total - insured - paid);
      return `${idx + 1}. Invoice ${String(inv.code || '')}\nTotal: INR ${total.toFixed(2)}\nConfirmed Insurance: INR ${insured.toFixed(2)}\nPaid: INR ${paid.toFixed(2)}\nPatient Due: INR ${due.toFixed(2)}\nStatus: ${String(inv.status || 'pending')}`;
    });
    return `Your Billing Summary\n\n${lines.join('\n\n')}\n\nFormula: Patient Due = Total Bill - Confirmed Insurance Coverage - Payments Already Received.`;
  }

  if (/insurance|document|star health|policy|claim/.test(lower)) {
    const matchedHosp = hospitals.filter((h) => {
      const ins = Array.isArray(h.acceptedInsurance) ? h.acceptedInsurance.join(' ').toLowerCase() : '';
      return /star/.test(lower) ? ins.includes('star') : ins.length > 0;
    });
    const hospLines = matchedHosp.slice(0, 5).map(
      (h, idx) =>
        `${idx + 1}. ${String(h.name || 'Hospital')} (${String(h.district || '')}, ${String(h.state || '')})\nAccepted Insurance: ${Array.isArray(h.acceptedInsurance) ? h.acceptedInsurance.join(', ') : 'Verify with hospital desk'}\nRequired Documents: ${Array.isArray(h.requiredDocuments) ? h.requiredDocuments.join(', ') : 'Photo ID, Insurance Card, Prescription'}`,
    );
    return hospLines.length > 0
      ? `Insurance Information\n\n${hospLines.join('\n\n')}\n\nNote: Final insurance approval is always verified by hospital staff and the insurer.`
      : 'Insurance Information\n\nPlease bring a valid Photo ID, Insurance E-Card, and policy details. You can submit them during the Insurance Eligibility step after booking an appointment.';
  }

  const matched = matchCatalogSpecialties(message);
  if (doctors.length > 0 && matched.specialties.length > 0) {
    const specSet = new Set(matched.specialties.map((s) => s.toLowerCase()));
    const relevantDocs = doctors.filter((d) =>
      specSet.has(String(d.specialization || '').toLowerCase()),
    );
    if (relevantDocs.length > 0) {
      const docLines = relevantDocs.slice(0, 4).map(
        (d, idx) =>
          `${idx + 1}. ${String(d.fullName || 'Doctor')}\nSpecialization: ${String(d.specialization || '')}\nHospital: ${String(d.hospitalName || '')}\nAvailability: ${String(d.availableDays || 'Mon-Sat')}, ${String(d.consultationHours || '')}`,
      );
      return `Available Specialists\n\n${docLines.join('\n\n')}`;
    }
  }

  // City/district hospital lookup
  const cityHits = hospitals.filter((h) => {
    const d = String(h.district || '').toLowerCase();
    const s = String(h.state || '').toLowerCase();
    const n = String(h.name || '').toLowerCase();
    return (d && lower.includes(d)) || (s && lower.includes(s)) || (n && lower.includes(n));
  });
  if (cityHits.length > 0) {
    const lines = cityHits.slice(0, 5).map(
      (h, idx) =>
        `${idx + 1}. ${String(h.name || 'Hospital')} (${String(h.district || '')}, ${String(h.state || '')})\nHours: ${String(h.workingHours || 'Check hospital desk')}\nPhone: ${String(h.phone || 'Not listed')}`,
    );
    return `Matching Hospitals\n\n${lines.join('\n\n')}`;
  }

  return `Healora AI Patient Assistant\n\nCurrently loaded platform records: ${hospitals.length} active hospitals, ${doctors.length} verified doctors, ${appointments.length} of your appointments, and ${invoices.length} invoices.\n\nYou can ask about your upcoming appointments, hospitals by city or state, hospital insurance rules, or billing balances.`;
}

function buildDoctorFallbackReply(message: string, context: Record<string, unknown>): string {
  const appointments = Array.isArray(context.appointments)
    ? (context.appointments as Array<Record<string, unknown>>)
    : [];
  const today = String(context.today || new Date().toISOString().slice(0, 10));
  const lower = message.toLowerCase();

  if (/reschedule|delay|template|draft/.test(lower)) {
    return 'Reschedule Message Draft\n\nHello, your scheduled consultation needs to be moved to a slightly later time due to a clinic schedule update. Please check your Patient Portal for the updated slot or reply if you would like to select another available time. Thank you for your patience.';
  }

  if (appointments.length === 0) {
    return 'Appointment Summary\n\nYou currently have 0 booked appointments assigned to your doctor account. New patient bookings will appear here automatically.';
  }

  if (/today/.test(lower)) {
    const todays = appointments.filter((a) => String(a.date || '') === today);
    if (todays.length === 0) {
      return `Today's Schedule (${today})\n\nNo appointments are scheduled for today.`;
    }
    return `Today's Schedule (${today})\n\n${todays
      .slice(0, 10)
      .map(
        (a, i) =>
          `${i + 1}. ${String(a.patient || 'Patient')} at ${String(a.time || '')} - Status: ${String(a.status || 'pending')} (${String(a.symptoms || 'No symptoms noted')})`,
      )
      .join('\n')}`;
  }

  if (/pending/.test(lower)) {
    const pending = appointments.filter((a) => String(a.status || '') === 'pending');
    if (pending.length === 0) {
      return 'Pending Appointments\n\nYou have no pending appointment requests awaiting review.';
    }
    return `Pending Appointments (${pending.length})\n\n${pending
      .slice(0, 10)
      .map(
        (a, i) =>
          `${i + 1}. ${String(a.patient || 'Patient')} on ${String(a.date || '')} at ${String(a.time || '')} - Symptoms: ${String(a.symptoms || 'Not listed')}`,
      )
      .join('\n')}`;
  }

  const byStatus = new Map<string, number>();
  for (const a of appointments) {
    const st = String(a.status || 'pending');
    byStatus.set(st, (byStatus.get(st) || 0) + 1);
  }
  const breakdown = Array.from(byStatus.entries())
    .map(([st, count], i) => `${i + 1}. ${st}: ${count}`)
    .join('\n');
  return `Appointment Status Breakdown\n\nTotal Authorized Appointments: ${appointments.length}\n${breakdown}\n\nNote: Administrative summary only based on records assigned to your doctor account.`;
}

async function runGeminiJson<T>(
  systemInstruction: string,
  userPrompt:
    | string
    | Array<{ type: 'text'; text: string } | { type: 'image'; mime_type: string; data: string }>,
  schema: Record<string, unknown>,
): Promise<T> {
  const ai = getGeminiClient();
  const interaction = await withTimeout(
    ai.interactions.create({
      model: DEFAULT_GEMINI_MODEL,
      input: userPrompt,
      system_instruction: `${systemInstruction}\n${CLEAN_FORMAT_INSTRUCTION}`,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema,
      },
    }),
    GEMINI_TIMEOUT_MS,
  );
  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('Model returned an empty structured response.');
  }
  const cleaned = text.replace(/^```json\s*/i, '').replace(/```\s*$/, '').trim();
  geminiCooldownUntil = 0;
  lastGeminiStatus = 'ready';
  lastGeminiError = null;
  return JSON.parse(cleaned) as T;
}

async function runGeminiText(
  systemInstruction: string,
  userPrompt: string,
): Promise<string> {
  const ai = getGeminiClient();
  const interaction = await withTimeout(
    ai.interactions.create({
      model: DEFAULT_GEMINI_MODEL,
      input: userPrompt,
      system_instruction: `${systemInstruction}\n${CLEAN_FORMAT_INSTRUCTION}`,
      store: false,
    }),
    GEMINI_TIMEOUT_MS,
  );
  const text = sanitizePlainText(interaction.output_text?.trim() || '');
  if (!text) {
    throw new Error('Model returned an empty text response.');
  }
  geminiCooldownUntil = 0;
  lastGeminiStatus = 'ready';
  lastGeminiError = null;
  return text;
}

async function executeAgentInternal(
  req: OrchestratorRequest,
  depth: number,
): Promise<OrchestratorResponse> {
  const start = Date.now();

  // Check Central Orchestrator state first
  const orchestrator = getAgentState('central-orchestrator');
  if (orchestrator && orchestrator.status !== 'active') {
    return {
      ok: false,
      agentId: req.agentId,
      agentName: getAgentState(req.agentId)?.name || req.agentId,
      action: req.action,
      status: 'blocked',
      latencyMs: Date.now() - start,
      summary: `Blocked because Central AI Orchestrator is ${orchestrator.status}.`,
      error: `Central AI Orchestrator is currently ${orchestrator.status}. Ask a platform administrator to resume it in the AI Command Center.`,
    };
  }

  // Check target agent state
  const target = getAgentState(req.agentId);
  if (!target) {
    return {
      ok: false,
      agentId: req.agentId,
      agentName: req.agentId,
      action: req.action,
      status: 'failed',
      latencyMs: Date.now() - start,
      summary: `Unknown agent: ${req.agentId}`,
      error: `Requested agent '${req.agentId}' is not registered.`,
    };
  }

  if (target.status !== 'active') {
    return {
      ok: false,
      agentId: target.agentId,
      agentName: target.name,
      action: req.action,
      status: 'blocked',
      latencyMs: Date.now() - start,
      summary: `Blocked because ${target.name} is ${target.status}.`,
      error: `${target.name} is currently ${target.status} by an administrator. Execution has been halted.`,
    };
  }

  recordAgentStart(target.agentId);

  try {
    // 1. Hospital Discovery Agent (deterministic location + specialty + doctor count ranker)
    if (target.agentId === 'hospital-discovery-agent') {
      const hospitals = Array.isArray(req.payload.hospitals) ? req.payload.hospitals : [];
      const state = String(req.payload.state || '').toLowerCase();
      const district = String(req.payload.district || '').toLowerCase();
      const specialties = Array.isArray(req.payload.specialties)
        ? req.payload.specialties.map((s) => String(s).toLowerCase())
        : [];

      const ranked = hospitals
        .map((h) => {
          const rec = h as Record<string, unknown>;
          const hState = String(rec.state || '').toLowerCase();
          const hDist = String(rec.district || '').toLowerCase();
          const hSpecs = Array.isArray(rec.specialties)
            ? rec.specialties.map((s) => String(s).toLowerCase())
            : [];
          let score = 0;
          const reasons: string[] = [];
          if (state && hState === state) {
            score += 35;
            reasons.push('Matches selected state');
          }
          if (district && hDist === district) {
            score += 45;
            reasons.push('Matches selected district');
          }
          const matchedSpecs = specialties.filter((sp) =>
            hSpecs.some((hs) => hs.includes(sp) || sp.includes(hs)),
          );
          if (matchedSpecs.length > 0) {
            score += matchedSpecs.length * 25;
            reasons.push(`Specialty match: ${matchedSpecs.join(', ')}`);
          }
          return {
            hospitalId: rec.id,
            score,
            reasons,
          };
        })
        .sort((a, b) => b.score - a.score);

      recordAgentOutcome(target.agentId, 'success', undefined, 'deterministic');
      return {
        ok: true,
        agentId: target.agentId,
        agentName: target.name,
        action: req.action,
        status: 'success',
        executionMode: 'deterministic',
        latencyMs: Date.now() - start,
        summary: `Ranked ${ranked.length} hospitals using location and specialty criteria.`,
        data: { ranked },
      };
    }

    // 2. Notification Agent (honest email readiness check)
    if (target.agentId === 'notification-agent') {
      const hasApiKey = Boolean(process.env.EMAIL_SERVICE_API_KEY?.trim());
      const hasFromAddr = Boolean(process.env.EMAIL_FROM_ADDRESS?.trim());
      const statusText = hasApiKey
        ? hasFromAddr
          ? 'Email provider configured with custom sender address.'
          : 'Email API key configured; set EMAIL_FROM_ADDRESS (or verify domain on Resend) to deliver emails to all recipients.'
        : 'In-app notification prepared. EMAIL_SERVICE_API_KEY is not configured, so only in-app notifications are saved.';
      recordAgentOutcome(target.agentId, 'success', undefined, 'deterministic');
      return {
        ok: true,
        agentId: target.agentId,
        agentName: target.name,
        action: req.action,
        status: 'success',
        executionMode: 'deterministic',
        latencyMs: Date.now() - start,
        summary: sanitizePlainText(statusText),
        data: {
          emailStatus: hasApiKey && hasFromAddr ? 'configured' : hasApiKey ? 'partial_config' : 'not_configured',
          note: sanitizePlainText(statusText),
        },
      };
    }

    // 3. Central AI Orchestrator (real agent-to-agent routing!)
    if (target.agentId === 'central-orchestrator') {
      const message = String(req.payload.message || req.payload.symptoms || '').trim();
      const targetAgentId =
        typeof req.payload.targetAgentId === 'string' &&
        req.payload.targetAgentId !== 'central-orchestrator'
          ? req.payload.targetAgentId
          : classifyOrchestratorIntent(message);

      if (depth < 1 && getAgentState(targetAgentId)) {
        const delegatedPayload: Record<string, unknown> = {
          ...req.payload,
          ...(targetAgentId === 'symptom-navigation-agent' && !req.payload.symptoms && message
            ? { symptoms: message }
            : {}),
          ...(!req.payload.message && message ? { message } : {}),
        };
        const delegated = await executeAgentInternal(
          {
            agentId: targetAgentId,
            action: `routed_${req.action || 'request'}`,
            actorUid: req.actorUid,
            payload: delegatedPayload,
          },
          depth + 1,
        );
        const replyText =
          (delegated.data && typeof delegated.data === 'object' && 'reply' in delegated.data
            ? String((delegated.data as Record<string, unknown>).reply || '')
            : delegated.summary) || 'Request routed successfully.';

        recordAgentOutcome(
          target.agentId,
          delegated.ok ? 'success' : 'failed',
          delegated.error,
          delegated.executionMode || 'deterministic',
        );
        return {
          ok: delegated.ok,
          agentId: target.agentId,
          agentName: target.name,
          action: req.action,
          status: delegated.status,
          executionMode: delegated.executionMode || 'deterministic',
          latencyMs: Date.now() - start,
          summary: sanitizePlainText(`Routed to ${delegated.agentName}: ${delegated.summary}`),
          data: {
            routedTo: targetAgentId,
            routedAgentName: delegated.agentName,
            reply: sanitizePlainText(replyText),
            delegatedData: delegated.data,
          },
          error: delegated.error,
        };
      }

      const fallbackSummary = `Central Orchestrator classified this request for ${targetAgentId}.`;
      recordAgentOutcome(target.agentId, 'success', undefined, 'deterministic');
      return {
        ok: true,
        agentId: target.agentId,
        agentName: target.name,
        action: req.action,
        status: 'success',
        executionMode: 'deterministic',
        latencyMs: Date.now() - start,
        summary: fallbackSummary,
        data: { routedTo: targetAgentId, reply: fallbackSummary },
      };
    }

    // 4. Symptom Navigation Agent (Gemini with A-Z catalog fallback)
    if (target.agentId === 'symptom-navigation-agent') {
      const symptoms = String(req.payload.symptoms || req.payload.message || '').trim();
      if (!symptoms) {
        return {
          ok: false,
          agentId: target.agentId,
          agentName: target.name,
          action: req.action,
          status: 'failed',
          latencyMs: Date.now() - start,
          summary: 'Symptoms text is required.',
          error: 'Please enter or select at least one symptom before running navigation.',
        };
      }

      const isEmergencyCue = EMERGENCY_PATTERN.test(symptoms);

      if (canAttemptGemini()) {
        try {
          const result = await runGeminiJson<{
            recommendedSpecialties: string[];
            reasoning: string;
            suggestedQuestions: string[];
            urgencyLevel: 'routine' | 'prompt_review' | 'potential_emergency';
            emergencyWarning?: string;
          }>(
            `You are a safe healthcare navigation assistant inside Healora AI.
Your ONLY job is preliminary specialist navigation. NEVER diagnose diseases, NEVER prescribe medications, and NEVER suggest home treatments.
Pick 1 to 3 relevant medical specialties from: Cardiology, Dermatology, Ophthalmology, Dentistry, Orthopedics, ENT, Gastroenterology, General Medicine, Neurology, Pediatrics, Gynecology, Pulmonology, Urology, Oncology, Psychiatry, Endocrinology.
Set urgencyLevel to "potential_emergency" if symptoms suggest life-threatening risk (severe chest pain, crushing pressure, difficulty breathing, stroke signs, severe bleeding, loss of consciousness, anaphylaxis). In that case return a clear emergencyWarning telling the user to seek immediate emergency care or call 108 or 112 in India. Otherwise set emergencyWarning to an empty string "".`,
            `Patient-reported concerns: "${symptoms}"`,
            {
              type: 'object',
              properties: {
                recommendedSpecialties: { type: 'array', items: { type: 'string' } },
                reasoning: { type: 'string' },
                suggestedQuestions: { type: 'array', items: { type: 'string' } },
                urgencyLevel: {
                  type: 'string',
                  enum: ['routine', 'prompt_review', 'potential_emergency'],
                },
                emergencyWarning: { type: 'string' },
              },
              required: ['recommendedSpecialties', 'reasoning', 'suggestedQuestions', 'urgencyLevel'],
            },
          );

          const cleanSpecs = (result.recommendedSpecialties || []).map(sanitizePlainText).filter(Boolean);
          const emergencyMsg = sanitizePlainText(result.emergencyWarning || '');
          recordAgentOutcome(target.agentId, 'success', undefined, 'ai');
          return {
            ok: true,
            agentId: target.agentId,
            agentName: target.name,
            action: req.action,
            status: 'success',
            executionMode: 'ai',
            latencyMs: Date.now() - start,
            summary: `Suggested ${cleanSpecs.join(', ') || 'General Medicine'} (${result.urgencyLevel}).`,
            data: {
              recommendedSpecialties: cleanSpecs.length > 0 ? cleanSpecs : ['General Medicine'],
              reasoning: sanitizePlainText(result.reasoning),
              suggestedQuestions: (result.suggestedQuestions || []).map(sanitizePlainText).filter(Boolean),
              urgencyLevel: result.urgencyLevel,
              emergencyWarning: emergencyMsg || null,
              disclaimer: SAFETY_DISCLAIMER,
            },
          };
        } catch (geminiErr) {
          recordGeminiFailure(geminiErr, target.agentId);
        }
      }

      const matched = matchCatalogSpecialties(symptoms);
      const urgencyLevel = isEmergencyCue ? 'potential_emergency' : 'routine';
      const reasoning = `Based on the Healora A-Z symptom database${
        matched.matchedSymptoms.length > 0 ? ` (${matched.matchedSymptoms.join(', ')})` : ''
      }, the most relevant departments for preliminary consultation are ${matched.specialties.join(', ')}.`;
      recordAgentOutcome(target.agentId, 'success', undefined, 'fallback');
      return {
        ok: true,
        agentId: target.agentId,
        agentName: target.name,
        action: req.action,
        status: 'success',
        executionMode: 'fallback',
        latencyMs: Date.now() - start,
        summary: `Suggested ${matched.specialties.join(', ')} (${urgencyLevel}).`,
        data: {
          recommendedSpecialties: matched.specialties,
          reasoning: sanitizePlainText(reasoning),
          suggestedQuestions: [
            'How long have you noticed these symptoms?',
            'Are the symptoms getting worse or affecting daily activities?',
            'Do you have any existing medical conditions or allergies to share with the doctor?',
          ],
          urgencyLevel,
          emergencyWarning: isEmergencyCue
            ? 'Your symptoms may require urgent medical attention. Please seek immediate emergency care or call 108 or 112 in India instead of waiting for a routine appointment.'
            : null,
          disclaimer: SAFETY_DISCLAIMER,
        },
      };
    }

    // 5. Appointment Management Agent
    if (target.agentId === 'appointment-management-agent') {
      const symptoms = String(req.payload.symptoms || '').trim();
      const patientName = String(req.payload.patientName || 'Patient');
      const doctorSpecialization = String(req.payload.doctorSpecialization || 'Specialist');

      if (canAttemptGemini()) {
        try {
          const result = await runGeminiJson<{
            summary: string;
            urgencyFlag: 'routine' | 'prompt_review' | 'potential_emergency';
            reason: string;
          }>(
            `You provide administrative decision support for doctors reviewing incoming appointment requests.
Never diagnose diseases, never recommend treatments, and never tell a doctor to reject or deprioritize a patient.
Clearly state that this is AI-assisted administrative decision support.
Use urgencyFlag values: "routine", "prompt_review", or "potential_emergency".`,
            `Patient: ${patientName}\nRequested specialty: ${doctorSpecialization}\nPatient-reported concerns: "${symptoms || 'No specific symptoms provided'}"`,
            {
              type: 'object',
              properties: {
                summary: { type: 'string' },
                urgencyFlag: {
                  type: 'string',
                  enum: ['routine', 'prompt_review', 'potential_emergency'],
                },
                reason: { type: 'string' },
              },
              required: ['summary', 'urgencyFlag', 'reason'],
            },
          );

          recordAgentOutcome(target.agentId, 'success', undefined, 'ai');
          return {
            ok: true,
            agentId: target.agentId,
            agentName: target.name,
            action: req.action,
            status: 'success',
            executionMode: 'ai',
            latencyMs: Date.now() - start,
            summary: `Prepared appointment summary (${result.urgencyFlag}).`,
            data: {
              summary: sanitizePlainText(result.summary),
              urgencyFlag: result.urgencyFlag,
              reason: sanitizePlainText(result.reason),
            },
          };
        } catch (geminiErr) {
          recordGeminiFailure(geminiErr, target.agentId);
        }
      }

      const isEmergencyCue = EMERGENCY_PATTERN.test(symptoms);
      const urgencyFlag = isEmergencyCue ? 'potential_emergency' : 'routine';
      recordAgentOutcome(target.agentId, 'success', undefined, 'fallback');
      return {
        ok: true,
        agentId: target.agentId,
        agentName: target.name,
        action: req.action,
        status: 'success',
        executionMode: 'fallback',
        latencyMs: Date.now() - start,
        summary: `Prepared appointment summary (${urgencyFlag}).`,
        data: {
          summary: `${patientName} requested a ${doctorSpecialization} consultation regarding: ${symptoms || 'General consultation'}.`,
          urgencyFlag,
          reason: isEmergencyCue
            ? 'Administrative alert: reported text contains urgent symptom keywords. Physician review recommended.'
            : 'Administrative decision support summary generated from patient booking input.',
        },
      };
    }

    // 6. Document Intelligence Agent
    if (target.agentId === 'document-intelligence-agent') {
      const documentText = String(req.payload.documentText || '').trim();
      const imageBase64 = typeof req.payload.imageBase64 === 'string' ? req.payload.imageBase64 : '';
      const imageMimeType = typeof req.payload.imageMimeType === 'string' ? req.payload.imageMimeType : 'image/jpeg';
      const requiredFields = ['provider', 'policyNumber', 'policyholderName', 'memberId'];

      if (canAttemptGemini()) {
        try {
          const inputBlocks: Array<
            { type: 'text'; text: string } | { type: 'image'; mime_type: string; data: string }
          > = [];
          if (imageBase64) {
            inputBlocks.push({
              type: 'image',
              mime_type: imageMimeType,
              data: imageBase64.replace(/^data:[^;]+;base64,/, ''),
            });
          }
          inputBlocks.push({
            type: 'text',
            text: `Extract insurance policy information from the uploaded document content. Required fields: ${requiredFields.join(', ')}. ${documentText ? `Additional text notes: ${documentText}` : ''}`,
          });

          const result = await runGeminiJson<{
            provider: string;
            policyNumber: string;
            policyholderName: string;
            memberId: string;
            policyDetails: string;
            missingFields: string[];
            extractedSummary: string;
          }>(
            `You extract administrative insurance fields from uploaded documents to help hospital review staff.
Do NOT claim insurance coverage is approved or guaranteed. Leave fields empty strings if not clearly present and list their names in missingFields.`,
            inputBlocks,
            {
              type: 'object',
              properties: {
                provider: { type: 'string' },
                policyNumber: { type: 'string' },
                policyholderName: { type: 'string' },
                memberId: { type: 'string' },
                policyDetails: { type: 'string' },
                missingFields: { type: 'array', items: { type: 'string' } },
                extractedSummary: { type: 'string' },
              },
              required: ['provider', 'policyNumber', 'policyholderName', 'memberId', 'missingFields', 'extractedSummary'],
            },
          );

          const cleanData = {
            provider: sanitizePlainText(result.provider),
            policyNumber: sanitizePlainText(result.policyNumber),
            policyholderName: sanitizePlainText(result.policyholderName),
            memberId: sanitizePlainText(result.memberId),
            policyDetails: sanitizePlainText(result.policyDetails || ''),
            missingFields: (result.missingFields || []).map(sanitizePlainText).filter(Boolean),
            extractedSummary: sanitizePlainText(result.extractedSummary),
          };
          recordAgentOutcome(target.agentId, 'success', undefined, 'ai');
          return {
            ok: true,
            agentId: target.agentId,
            agentName: target.name,
            action: req.action,
            status: 'success',
            executionMode: 'ai',
            latencyMs: Date.now() - start,
            summary: `Extracted fields; ${cleanData.missingFields.length} missing field(s) noted.`,
            data: cleanData,
          };
        } catch (geminiErr) {
          recordGeminiFailure(geminiErr, target.agentId);
        }
      }

      const policyMatch = documentText.match(/policy\s*(?:no|number|#)?\s*[:=-]?\s*([A-Z0-9-]{4,32})/i);
      const memberMatch = documentText.match(/member\s*(?:id|no|number|#)?\s*[:=-]?\s*([A-Z0-9-]{4,32})/i);
      const providerMatch = documentText.match(/provider\s*[:=-]?\s*([^\n,;]{3,60})/i);
      const holderMatch = documentText.match(/(?:holder|name)\s*[:=-]?\s*([^\n,;]{3,60})/i);
      const extracted = {
        provider: providerMatch ? providerMatch[1].trim() : '',
        policyNumber: policyMatch ? policyMatch[1].trim() : '',
        policyholderName: holderMatch ? holderMatch[1].trim() : '',
        memberId: memberMatch ? memberMatch[1].trim() : '',
        policyDetails: sanitizePlainText(documentText).slice(0, 400),
      };
      const missingFields = requiredFields.filter((f) => !extracted[f as keyof typeof extracted]);
      recordAgentOutcome(target.agentId, 'success', undefined, 'fallback');
      return {
        ok: true,
        agentId: target.agentId,
        agentName: target.name,
        action: req.action,
        status: 'success',
        executionMode: 'fallback',
        latencyMs: Date.now() - start,
        summary: `Processed document text; ${missingFields.length} missing field(s) require manual entry.`,
        data: {
          ...extracted,
          missingFields,
          extractedSummary:
            missingFields.length === 0
              ? 'All required policy fields were detected. Please review carefully before submitting for staff verification.'
              : `Please verify and fill in missing fields manually: ${missingFields.join(', ')}.`,
        },
      };
    }

    // 7. Insurance Processing Agent
    if (target.agentId === 'insurance-processing-agent') {
      const submission = (req.payload.submission || {}) as Record<string, unknown>;
      const hospitalRules = (req.payload.hospitalRules || {}) as Record<string, unknown>;

      if (canAttemptGemini()) {
        try {
          const answer = await runGeminiText(
            'You are the Hospital Insurance Administrative Assistant. Review the submitted policy fields against the hospital rules and explain what hospital staff will check next. Never guarantee claim approval or coverage confirmation.',
            `Hospital Insurance Rules: ${JSON.stringify(hospitalRules)}\nSubmitted Details: ${JSON.stringify(submission)}\nProvide a brief checklist (max 150 words) of completeness and next steps.`,
          );
          recordAgentOutcome(target.agentId, 'success', undefined, 'ai');
          return {
            ok: true,
            agentId: target.agentId,
            agentName: target.name,
            action: req.action,
            status: 'success',
            executionMode: 'ai',
            latencyMs: Date.now() - start,
            summary: 'Generated insurance review readiness checklist.',
            data: { checklist: answer },
          };
        } catch (geminiErr) {
          recordGeminiFailure(geminiErr, target.agentId);
        }
      }

      const required = ['provider', 'policyNumber', 'policyholderName', 'memberId'];
      const missing = required.filter((k) => !String(submission[k] || '').trim());
      const checklist = [
        'Insurance Review Checklist',
        '',
        missing.length === 0
          ? '1. Required policy fields appear complete for staff review.'
          : `1. Missing policy details to confirm: ${missing.join(', ')}.`,
        '2. Hospital staff will verify whether the submitted provider is accepted under hospital rules.',
        '3. Final coverage confirmation is made only by the hospital desk and insurer, not by automated review.',
      ].join('\n');
      recordAgentOutcome(target.agentId, 'success', undefined, 'fallback');
      return {
        ok: true,
        agentId: target.agentId,
        agentName: target.name,
        action: req.action,
        status: 'success',
        executionMode: 'fallback',
        latencyMs: Date.now() - start,
        summary: 'Generated insurance review readiness checklist.',
        data: { checklist },
      };
    }

    // 8. Billing Agent
    if (target.agentId === 'billing-agent') {
      const invoice = (req.payload.invoice || {}) as Record<string, unknown>;
      const question = String(req.payload.question || 'Explain this invoice clearly.');

      if (canAttemptGemini()) {
        try {
          const answer = await runGeminiText(
            'You are the Billing Administrative Assistant for Healora AI. Always use the exact formula: Patient Due = Total Bill - Confirmed Insurance Coverage - Payments Already Received. Never assume pending insurance is approved. Keep answers clear, concise, and factual.',
            `Invoice Record: ${JSON.stringify(invoice)}\nPatient Question: "${question}"`,
          );
          recordAgentOutcome(target.agentId, 'success', undefined, 'ai');
          return {
            ok: true,
            agentId: target.agentId,
            agentName: target.name,
            action: req.action,
            status: 'success',
            executionMode: 'ai',
            latencyMs: Date.now() - start,
            summary: 'Answered billing question from verified invoice data.',
            data: { reply: answer },
          };
        } catch (geminiErr) {
          recordGeminiFailure(geminiErr, target.agentId);
        }
      }

      const total = buildCurrency(invoice.totalAmount ?? invoice.total);
      const insured = buildCurrency(invoice.confirmedInsuranceAmount ?? invoice.confirmedInsurance);
      const paid = buildCurrency(invoice.paidAmount ?? invoice.paid);
      const due = Math.max(0, total - insured - paid);
      const reply = [
        `Invoice Summary (${String(invoice.invoiceCode || invoice.code || 'Invoice')})`,
        '',
        `1. Total Bill: INR ${total.toFixed(2)}`,
        `2. Confirmed Insurance Coverage: INR ${insured.toFixed(2)}`,
        `3. Payments Already Received: INR ${paid.toFixed(2)}`,
        `4. Patient Due: INR ${due.toFixed(2)}`,
        '',
        'Formula: Patient Due = Total Bill - Confirmed Insurance Coverage - Payments Already Received.',
        `Current Status: ${String(invoice.status || 'pending')}. Pending insurance is never deducted until confirmed.`,
      ].join('\n');
      recordAgentOutcome(target.agentId, 'success', undefined, 'fallback');
      return {
        ok: true,
        agentId: target.agentId,
        agentName: target.name,
        action: req.action,
        status: 'success',
        executionMode: 'fallback',
        latencyMs: Date.now() - start,
        summary: 'Answered billing question from verified invoice data.',
        data: { reply },
      };
    }

    // 9. Patient Assistant Agent
    if (target.agentId === 'patient-assistant-agent') {
      const message = String(req.payload.message || '').trim();
      const language = String(req.payload.language || 'English');
      const context = (req.payload.context || {}) as Record<string, unknown>;

      if (canAttemptGemini()) {
        try {
          const answer = await runGeminiText(
            `You are the Healora AI Patient Administrative Assistant.
Respond in ${language}.
Use ONLY the authorized platform context provided (hospitals, doctors, appointments, invoices, insurance rules). Never invent hospital availability, ratings, or approved insurance claims.
When recommending doctors from the provided list, format neatly like:
Recommended Doctors
1. Dr. Name
Specialization: Specialty
Hospital: Hospital Name
Availability: Days and Timings
CRITICAL SAFETY: Never diagnose diseases, never prescribe medications, and never replace professional medical advice. If the user describes severe or emergency symptoms, advise immediate emergency medical care (108 or 112 in India).`,
            `Authorized Context:\n${JSON.stringify(context)}\n\nPatient Message: "${message}"`,
          );
          recordAgentOutcome(target.agentId, 'success', undefined, 'ai');
          return {
            ok: true,
            agentId: target.agentId,
            agentName: target.name,
            action: req.action,
            status: 'success',
            executionMode: 'ai',
            latencyMs: Date.now() - start,
            summary: `Responded to patient query in ${language}.`,
            data: { reply: answer },
          };
        } catch (geminiErr) {
          recordGeminiFailure(geminiErr, target.agentId);
        }
      }

      const fallbackReply = buildPatientFallbackReply(message, context);
      recordAgentOutcome(target.agentId, 'success', undefined, 'fallback');
      return {
        ok: true,
        agentId: target.agentId,
        agentName: target.name,
        action: req.action,
        status: 'success',
        executionMode: 'fallback',
        latencyMs: Date.now() - start,
        summary: `Responded to patient query in ${language}.`,
        data: { reply: sanitizePlainText(fallbackReply) },
      };
    }

    // 10. Doctor Assistant Agent
    if (target.agentId === 'doctor-assistant-agent') {
      const message = String(req.payload.message || '').trim();
      const context = (req.payload.context || {}) as Record<string, unknown>;

      if (canAttemptGemini()) {
        try {
          const answer = await runGeminiText(
            `You are the Healora AI Doctor Administrative Assistant.
Help the doctor with administrative tasks ONLY: summarizing authorized appointments, listing pending or today appointments, drafting patient administrative messages, explaining schedule stats, and reviewing hospital policies.
Never provide autonomous medical diagnoses or prescribe treatments. Only reference the authorized context provided.`,
            `Doctor's Authorized Context:\n${JSON.stringify(context)}\n\nDoctor Request: "${message}"`,
          );
          recordAgentOutcome(target.agentId, 'success', undefined, 'ai');
          return {
            ok: true,
            agentId: target.agentId,
            agentName: target.name,
            action: req.action,
            status: 'success',
            executionMode: 'ai',
            latencyMs: Date.now() - start,
            summary: 'Completed doctor administrative assistant request.',
            data: { reply: answer },
          };
        } catch (geminiErr) {
          recordGeminiFailure(geminiErr, target.agentId);
        }
      }

      const fallbackReply = buildDoctorFallbackReply(message, context);
      recordAgentOutcome(target.agentId, 'success', undefined, 'fallback');
      return {
        ok: true,
        agentId: target.agentId,
        agentName: target.name,
        action: req.action,
        status: 'success',
        executionMode: 'fallback',
        latencyMs: Date.now() - start,
        summary: 'Completed doctor administrative assistant request.',
        data: { reply: sanitizePlainText(fallbackReply) },
      };
    }

    // 11. Analytics Agent
    if (target.agentId === 'analytics-agent') {
      const stats = (req.payload.stats || {}) as Record<string, unknown>;

      if (canAttemptGemini()) {
        try {
          const answer = await runGeminiText(
            'You are the Healthcare Operations Analytics Agent. Summarize the provided real database statistics in 3 concise numbered points highlighting operational trends, bottlenecks, or billing follow-ups. Never invent numbers outside the provided JSON.',
            `Actual Aggregated Stats:\n${JSON.stringify(stats)}`,
          );
          recordAgentOutcome(target.agentId, 'success', undefined, 'ai');
          return {
            ok: true,
            agentId: target.agentId,
            agentName: target.name,
            action: req.action,
            status: 'success',
            executionMode: 'ai',
            latencyMs: Date.now() - start,
            summary: 'Generated operational summary from live database metrics.',
            data: { insights: answer },
          };
        } catch (geminiErr) {
          recordGeminiFailure(geminiErr, target.agentId);
        }
      }

      const formatVal = (val: unknown): string => {
        if (val && typeof val === 'object' && !Array.isArray(val)) {
          return Object.entries(val as Record<string, unknown>)
            .map(([sk, sv]) => `${sk}: ${String(sv)}`)
            .join(', ');
        }
        return String(val ?? 0);
      };
      const entries = Object.entries(stats).slice(0, 6);
      const insights =
        entries.length > 0
          ? `Operational Summary\n\n${entries
              .map(([k, v], i) => {
                const label = k
                  .replace(/([A-Z])/g, ' $1')
                  .replace(/^./, (c) => c.toUpperCase())
                  .trim();
                return `${i + 1}. ${label}: ${formatVal(v)}`;
              })
              .join('\n')}`
          : 'Operational Summary\n\nNo live metrics were provided for analysis yet.';
      recordAgentOutcome(target.agentId, 'success', undefined, 'fallback');
      return {
        ok: true,
        agentId: target.agentId,
        agentName: target.name,
        action: req.action,
        status: 'success',
        executionMode: 'fallback',
        latencyMs: Date.now() - start,
        summary: 'Generated operational summary from live database metrics.',
        data: { insights: sanitizePlainText(insights) },
      };
    }

    // 12. Patient Registration Agent
    if (target.agentId === 'patient-registration-agent') {
      const patient = (req.payload.patient || {}) as Record<string, unknown>;
      const patientName = String(patient.fullName || patient.name || 'Patient');

      if (canAttemptGemini()) {
        try {
          const answer = await runGeminiText(
            'You are the Patient Registration Onboarding Agent. Produce a warm, brief 2-sentence onboarding confirmation welcoming the patient and listing their next step (finding a hospital and specialist). Do not make medical diagnoses.',
            `New patient registration profile summary: ${JSON.stringify(patient)}`,
          );
          recordAgentOutcome(target.agentId, 'success', undefined, 'ai');
          return {
            ok: true,
            agentId: target.agentId,
            agentName: target.name,
            action: req.action,
            status: 'success',
            executionMode: 'ai',
            latencyMs: Date.now() - start,
            summary: 'Completed patient onboarding summary.',
            data: { welcomeMessage: answer },
          };
        } catch (geminiErr) {
          recordGeminiFailure(geminiErr, target.agentId);
        }
      }

      const welcomeMessage = `Welcome to Healora AI, ${patientName}. Your patient account is ready. Next, visit Find a Hospital to select your state or district and book an appointment with a matching doctor.`;
      recordAgentOutcome(target.agentId, 'success', undefined, 'fallback');
      return {
        ok: true,
        agentId: target.agentId,
        agentName: target.name,
        action: req.action,
        status: 'success',
        executionMode: 'fallback',
        latencyMs: Date.now() - start,
        summary: 'Completed patient onboarding summary.',
        data: { welcomeMessage },
      };
    }

    recordAgentOutcome(target.agentId, 'failed', 'No execution handler registered.');
    return {
      ok: false,
      agentId: target.agentId,
      agentName: target.name,
      action: req.action,
      status: 'failed',
      latencyMs: Date.now() - start,
      summary: `No execution handler configured for ${target.name}.`,
      error: `Agent '${target.agentId}' does not have an active handler.`,
    };
  } catch (err) {
    const errMsg = sanitizePlainText(err instanceof Error ? err.message : String(err));
    recordAgentOutcome(target.agentId, 'failed', errMsg);
    logServerEvent('agent', target.agentId, 'error', 'Agent execution failed', {
      reason: errMsg.slice(0, 180),
    });
    return {
      ok: false,
      agentId: target.agentId,
      agentName: target.name,
      action: req.action,
      status: 'failed',
      latencyMs: Date.now() - start,
      summary: `Agent execution failed: ${errMsg.slice(0, 120)}`,
      error: errMsg || 'The request could not be completed. Please try again.',
    };
  }
}

export async function executeOrchestratedAgent(
  req: OrchestratorRequest,
): Promise<OrchestratorResponse> {
  return executeAgentInternal(req, 0);
}

const SELF_TEST_PAYLOADS: Record<string, { action: string; payload: Record<string, unknown> }> = {
  'central-orchestrator': {
    action: 'health_check_route',
    payload: { message: 'Find hospitals in Hyderabad', context: { hospitals: [], doctors: [] } },
  },
  'patient-registration-agent': {
    action: 'health_check_onboard',
    payload: { patient: { fullName: 'Health Check User', state: 'Telangana', district: 'Hyderabad' } },
  },
  'hospital-discovery-agent': {
    action: 'health_check_rank',
    payload: {
      state: 'Telangana',
      district: 'Hyderabad',
      specialties: ['Cardiology'],
      hospitals: [
        { id: 'TEST-1', state: 'Telangana', district: 'Hyderabad', specialties: ['Cardiology'] },
        { id: 'TEST-2', state: 'Karnataka', district: 'Bengaluru', specialties: ['Dermatology'] },
      ],
    },
  },
  'symptom-navigation-agent': {
    action: 'health_check_navigate',
    payload: { symptoms: 'mild headache and fatigue' },
  },
  'appointment-management-agent': {
    action: 'health_check_summary',
    payload: { patientName: 'Test Patient', doctorSpecialization: 'General Medicine', symptoms: 'Routine checkup' },
  },
  'insurance-processing-agent': {
    action: 'health_check_checklist',
    payload: {
      submission: { provider: 'Demo Health', policyNumber: 'POL-1001', policyholderName: 'Test User', memberId: 'MEM-1' },
      hospitalRules: { acceptedInsurance: ['Demo Health'] },
    },
  },
  'billing-agent': {
    action: 'health_check_invoice',
    payload: {
      invoice: { invoiceCode: 'INV-TEST', totalAmount: 1000, confirmedInsuranceAmount: 200, paidAmount: 300, status: 'Partially Paid' },
      question: 'What is the remaining due amount?',
    },
  },
  'patient-assistant-agent': {
    action: 'health_check_assistant',
    payload: { message: 'How many appointments are currently loaded?', language: 'English', context: { appointments: [], invoices: [], hospitals: [], doctors: [] } },
  },
  'doctor-assistant-agent': {
    action: 'health_check_assistant',
    payload: { message: 'Summarize pending appointments.', context: { appointments: [] } },
  },
  'document-intelligence-agent': {
    action: 'health_check_extract',
    payload: { documentText: 'Provider: Demo Health, Policy Number: POL-12345, Holder: Test User, Member ID: MEM-999' },
  },
  'analytics-agent': {
    action: 'health_check_analytics',
    payload: { stats: { totalAppointments: 10, completed: 7, pending: 3 } },
  },
  'notification-agent': {
    action: 'health_check_email_status',
    payload: {},
  },
};

export async function runAgentSelfTest(
  agentId: string,
  actorUid: string,
): Promise<OrchestratorResponse> {
  const spec = SELF_TEST_PAYLOADS[agentId] || { action: 'health_check', payload: {} };
  return executeAgentInternal(
    {
      agentId,
      action: spec.action,
      actorUid,
      payload: spec.payload,
    },
    0,
  );
}

export async function runAllAgentSelfTests(actorUid: string): Promise<OrchestratorResponse[]> {
  const states = listAgentStates();
  const results: OrchestratorResponse[] = [];
  for (const agent of states) {
    // Run sequentially to avoid bursting Gemini rate limits during diagnostics
    const res = await runAgentSelfTest(agent.agentId, actorUid);
    results.push(res);
  }
  return results;
}
