import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import {
  INDIAN_STATES,
  INDIAN_UNION_TERRITORIES,
  STATE_NAMES,
  UT_NAMES,
  getDistrictsForRegion,
} from './src/data/indianLocations';
import { isGeminiConfigured } from './server/gemini';
import {
  getAgentState,
  listAgentStates,
  setAgentStatus,
} from './server/agentRegistry';
import {
  executeOrchestratedAgent,
  getGeminiHealth,
  runAgentSelfTest,
  runAllAgentSelfTests,
} from './server/agents/index';
import { getRecentServerLogs, logServerEvent } from './server/logger';
import type { AgentStatus } from './src/types';

const app = express();
const PORT = Number(process.env.PORT || 3000);
const ADMIN_EMAILS = new Set(
  [
    'lakshmiprasunakosimala@gmail.com',
    ...(process.env.ADMIN_BOOTSTRAP_EMAILS || '').split(','),
  ]
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean),
);

app.use(express.json({ limit: '10mb' }));

// Basic in-memory rate limiter for AI endpoints
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function rateLimit(req: Request, res: Response, next: NextFunction): void {
  const key = `${req.ip || 'local'}:${req.path}`;
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || now > bucket.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
    next();
    return;
  }
  if (bucket.count >= 45) {
    res.status(429).json({ ok: false, error: 'Too many requests. Please try again in a minute.' });
    return;
  }
  bucket.count += 1;
  next();
}

// Verify Firebase ID token claims against Google Identity Toolkit lookup
interface VerifiedCaller {
  uid: string;
  email: string;
  emailVerified: boolean;
  isAdmin: boolean;
}

interface FirebaseClientConfig {
  apiKey?: string;
  projectId?: string;
  firestoreDatabaseId?: string;
}

function getFirebaseClientConfig(): FirebaseClientConfig {
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      return JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as FirebaseClientConfig;
    }
  } catch {
    // ignore
  }
  return {};
}

async function getFirebaseProjectApiKey(): Promise<string | null> {
  return getFirebaseClientConfig().apiKey || null;
}

async function verifyDoctorPatientEmailAccess(
  idToken: string,
  recipientEmail: string,
  invoiceId?: string,
  submissionId?: string,
): Promise<boolean> {
  const cfg = getFirebaseClientConfig();
  if (!cfg.projectId || !cfg.firestoreDatabaseId) return false;
  const col = invoiceId ? 'invoices' : submissionId ? 'insuranceSubmissions' : '';
  const docId = (invoiceId || submissionId || '').trim();
  if (!col || !docId || !/^[a-zA-Z0-9_-]+$/.test(docId)) return false;
  try {
    const base = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(cfg.firestoreDatabaseId)}/documents`;
    const recordResp = await fetch(`${base}/${col}/${encodeURIComponent(docId)}`, {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (!recordResp.ok) return false;
    const recordJson = (await recordResp.json()) as {
      fields?: { patientId?: { stringValue?: string } };
    };
    const patientId = recordJson.fields?.patientId?.stringValue;
    if (!patientId || !/^[a-zA-Z0-9_-]+$/.test(patientId)) return false;
    const userResp = await fetch(`${base}/users/${encodeURIComponent(patientId)}`, {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (!userResp.ok) return false;
    const userJson = (await userResp.json()) as {
      fields?: { email?: { stringValue?: string } };
    };
    return (userJson.fields?.email?.stringValue || '').trim().toLowerCase() === recipientEmail;
  } catch {
    return false;
  }
}

async function verifyFirebaseAuth(req: Request, res: Response): Promise<VerifiedCaller | null> {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ ok: false, error: 'Authentication required. Please sign in.' });
    return null;
  }
  const idToken = authHeader.slice(7).trim();
  if (!idToken) {
    res.status(401).json({ ok: false, error: 'Missing bearer token.' });
    return null;
  }
  const apiKey = await getFirebaseProjectApiKey();
  if (!apiKey) {
    res.status(500).json({ ok: false, error: 'Firebase project configuration not found on server.' });
    return null;
  }
  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      },
    );
    if (!resp.ok) {
      res.status(401).json({ ok: false, error: 'Invalid or expired session token.' });
      return null;
    }
    const json = (await resp.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const user = json.users?.[0];
    if (!user?.localId || !user?.email) {
      res.status(401).json({ ok: false, error: 'Unable to verify user identity.' });
      return null;
    }
    const email = user.email.toLowerCase();
    const emailVerified = Boolean(user.emailVerified);
    return {
      uid: user.localId,
      email,
      emailVerified,
      isAdmin: emailVerified && ADMIN_EMAILS.has(email),
    };
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to verify authentication token.',
    });
    return null;
  }
}

// ---------- API Routes ----------

app.get('/api/health', (_req: Request, res: Response) => {
  const gemini = getGeminiHealth();
  res.json({
    ok: true,
    integrations: {
      geminiConfigured: isGeminiConfigured(),
      geminiStatus: gemini.status,
      geminiCooldownSeconds: gemini.cooldownSeconds,
      emailConfigured: Boolean(process.env.EMAIL_SERVICE_API_KEY?.trim()),
      emailFromConfigured: Boolean(process.env.EMAIL_FROM_ADDRESS?.trim()),
      paymentsConfigured: Boolean(process.env.PAYMENT_GATEWAY_KEY?.trim()),
      mapsConfigured: Boolean(process.env.GOOGLE_MAPS_API_KEY?.trim()),
    },
  });
});

app.get('/api/locations/states', (_req: Request, res: Response) => {
  res.json({
    states: STATE_NAMES,
    unionTerritories: UT_NAMES,
  });
});

app.get('/api/locations/districts', (req: Request, res: Response) => {
  const region = typeof req.query.state === 'string' ? req.query.state.trim() : '';
  if (!region) {
    res.json({ state: '', districts: [] });
    return;
  }
  const type = region in INDIAN_STATES ? 'state' : region in INDIAN_UNION_TERRITORIES ? 'union_territory' : 'unknown';
  res.json({
    state: region,
    type,
    districts: getDistrictsForRegion(region),
  });
});

app.get('/api/admin/agents', async (req: Request, res: Response) => {
  const caller = await verifyFirebaseAuth(req, res);
  if (!caller) return;
  if (!caller.isAdmin) {
    // Allow non-admins only minimal operational status summary for UI awareness
    res.json({
      ok: true,
      agents: listAgentStates().map((a) => ({ agentId: a.agentId, name: a.name, status: a.status })),
    });
    return;
  }
  res.json({ ok: true, agents: listAgentStates() });
});

const agentStateSchema = z.object({
  status: z.enum(['active', 'paused', 'disabled']),
});

app.post('/api/admin/agents/:agentId/state', async (req: Request, res: Response) => {
  const caller = await verifyFirebaseAuth(req, res);
  if (!caller) return;
  if (!caller.isAdmin) {
    res.status(403).json({ ok: false, error: 'Only authorized administrators can modify AI agent states.' });
    return;
  }
  const parsed = agentStateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ ok: false, error: 'Invalid status value. Expected active, paused, or disabled.' });
    return;
  }
  const updated = setAgentStatus(String(req.params.agentId), parsed.data.status as AgentStatus);
  if (!updated) {
    res.status(404).json({ ok: false, error: `Agent '${req.params.agentId}' not found.` });
    return;
  }
  logServerEvent('agent', updated.agentId, 'ok', `Agent status set to ${parsed.data.status}`, {
    actor: 'admin',
  });
  res.json({ ok: true, agent: updated });
});

const bulkSyncSchema = z.object({
  states: z.array(
    z.object({
      agentId: z.string().min(1).max(80),
      status: z.enum(['active', 'paused', 'disabled']),
    }),
  ).max(30),
});

app.post('/api/admin/agents/sync', async (req: Request, res: Response) => {
  const caller = await verifyFirebaseAuth(req, res);
  if (!caller) return;
  if (!caller.isAdmin) {
    res.status(403).json({ ok: false, error: 'Only authorized administrators can sync AI agent states.' });
    return;
  }
  const parsed = bulkSyncSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ ok: false, error: 'Invalid sync payload.' });
    return;
  }
  for (const item of parsed.data.states) {
    if (getAgentState(item.agentId)) {
      setAgentStatus(item.agentId, item.status as AgentStatus);
    }
  }
  res.json({ ok: true, agents: listAgentStates() });
});

app.post('/api/admin/agents/test-all', rateLimit, async (req: Request, res: Response) => {
  const caller = await verifyFirebaseAuth(req, res);
  if (!caller) return;
  if (!caller.isAdmin) {
    res.status(403).json({ ok: false, error: 'Only authorized administrators can run AI agent diagnostics.' });
    return;
  }
  const results = await runAllAgentSelfTests(caller.uid);
  logServerEvent('agent', 'command-center', 'ok', 'Ran diagnostics across all agents', {
    total: results.length,
    passed: results.filter((r) => r.ok).length,
    blocked: results.filter((r) => r.status === 'blocked').length,
    failed: results.filter((r) => r.status === 'failed').length,
  });
  res.json({
    ok: true,
    gemini: getGeminiHealth(),
    results,
    agents: listAgentStates(),
  });
});

app.post('/api/admin/agents/:agentId/test', rateLimit, async (req: Request, res: Response) => {
  const caller = await verifyFirebaseAuth(req, res);
  if (!caller) return;
  if (!caller.isAdmin) {
    res.status(403).json({ ok: false, error: 'Only authorized administrators can test AI agents.' });
    return;
  }
  const agentId = String(req.params.agentId);
  if (!getAgentState(agentId)) {
    res.status(404).json({ ok: false, error: `Agent '${agentId}' not found.` });
    return;
  }
  const result = await runAgentSelfTest(agentId, caller.uid);
  res.json({
    ok: result.ok,
    result,
    gemini: getGeminiHealth(),
    agent: getAgentState(agentId),
  });
});

app.get('/api/admin/diagnostics', async (req: Request, res: Response) => {
  const caller = await verifyFirebaseAuth(req, res);
  if (!caller) return;
  if (!caller.isAdmin) {
    res.status(403).json({ ok: false, error: 'Only authorized administrators can view diagnostics.' });
    return;
  }
  res.json({
    ok: true,
    gemini: getGeminiHealth(),
    emailConfigured: Boolean(process.env.EMAIL_SERVICE_API_KEY?.trim()),
    emailFromConfigured: Boolean(process.env.EMAIL_FROM_ADDRESS?.trim()),
    logs: getRecentServerLogs(40),
  });
});

const orchestrateSchema = z.object({
  agentId: z.string().min(1).max(80),
  action: z.string().min(1).max(160),
  payload: z.record(z.string(), z.unknown()).default({}),
  // Optional client-synced state hint ONLY applied if caller is admin syncing fresh Firestore state
  syncStatus: z.enum(['active', 'paused', 'disabled']).optional(),
});

app.post('/api/ai/orchestrate', rateLimit, async (req: Request, res: Response) => {
  const caller = await verifyFirebaseAuth(req, res);
  if (!caller) return;

  const parsed = orchestrateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ ok: false, error: 'Invalid orchestration payload.' });
    return;
  }

  if (caller.isAdmin && parsed.data.syncStatus && getAgentState(parsed.data.agentId)) {
    setAgentStatus(parsed.data.agentId, parsed.data.syncStatus);
  }

  const result = await executeOrchestratedAgent({
    agentId: parsed.data.agentId,
    action: parsed.data.action,
    actorUid: caller.uid,
    payload: parsed.data.payload,
  });

  const httpStatus = result.status === 'blocked' ? 423 : result.ok ? 200 : 500;
  res.status(httpStatus).json(result);
});

const emailSchema = z.object({
  to: z.string().email(),
  subject: z.string().min(1).max(200),
  body: z.string().min(1).max(4000),
  invoiceId: z.string().max(128).optional(),
  submissionId: z.string().max(128).optional(),
});

function extractProviderError(raw: string): string {
  try {
    const json = JSON.parse(raw) as {
      message?: string;
      error?: string | { message?: string };
      errors?: Array<{ message?: string }>;
    };
    if (typeof json.message === 'string' && json.message.trim()) return json.message.trim();
    if (typeof json.error === 'string' && json.error.trim()) return json.error.trim();
    if (json.error && typeof json.error === 'object' && json.error.message) return json.error.message.trim();
    if (Array.isArray(json.errors) && json.errors[0]?.message) return json.errors[0].message.trim();
  } catch {
    // fall through
  }
  return raw.slice(0, 220).trim();
}

app.post('/api/notifications/email', rateLimit, async (req: Request, res: Response) => {
  const caller = await verifyFirebaseAuth(req, res);
  if (!caller) return;
  const parsed = emailSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ ok: false, error: 'Invalid email notification payload.' });
    return;
  }

  const idToken = (req.headers.authorization || '').slice(7).trim();
  const recipient = parsed.data.to.trim().toLowerCase();

  // Prevent open-relay abuse: allow self, admins, or verified doctors emailing the patient tied to a valid invoice/submission
  if (!caller.isAdmin && recipient !== caller.email) {
    const allowed = await verifyDoctorPatientEmailAccess(
      idToken,
      recipient,
      parsed.data.invoiceId,
      parsed.data.submissionId,
    );
    if (!allowed) {
      res.status(403).json({
        ok: false,
        sent: false,
        emailStatus: 'failed',
        message: 'Not authorized to send email to this recipient.',
      });
      return;
    }
  }

  const apiKey = process.env.EMAIL_SERVICE_API_KEY?.trim();
  const fromAddr = process.env.EMAIL_FROM_ADDRESS?.trim();
  const explicitProvider = (process.env.EMAIL_PROVIDER || '').trim().toLowerCase();

  if (!apiKey) {
    res.json({
      ok: true,
      sent: false,
      emailStatus: 'not_configured',
      message: 'Email provider is not configured (set EMAIL_SERVICE_API_KEY and EMAIL_FROM_ADDRESS in Secrets). Notification stored in-app only.',
    });
    return;
  }

  const provider =
    explicitProvider ||
    (apiKey.startsWith('SG.') ? 'sendgrid' : apiKey.startsWith('xkeysib-') ? 'brevo' : 'resend');

  if (!fromAddr && provider !== 'resend') {
    res.json({
      ok: true,
      sent: false,
      emailStatus: 'not_configured',
      message: 'Email provider is not configured (set EMAIL_FROM_ADDRESS in Secrets). Notification stored in-app only.',
    });
    return;
  }

  const sendViaResend = async (senderEmail: string, replyTo?: string) => {
    const payload: Record<string, unknown> = {
      from: `Healora AI <${senderEmail}>`,
      to: [recipient],
      subject: parsed.data.subject,
      text: parsed.data.body,
    };
    if (replyTo && replyTo !== senderEmail) {
      payload.reply_to = replyTo;
    }
    return fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
  };

  const formatResendSandboxNotice = (reason: string): string | null => {
    if (!/only send testing emails to your own/i.test(reason)) return null;
    const ownerMatch = reason.match(/\(([^)@\s]+@[^)@\s]+\.[^)@\s]+)\)/);
    const ownerNote = ownerMatch ? ` (${ownerMatch[1]})` : '';
    return `Notification saved in-app, but email could not be sent to ${recipient} because Resend test mode only delivers to your own account email${ownerNote}. Verify a custom domain at resend.com/domains and update EMAIL_FROM_ADDRESS, or use Brevo/SendGrid with a verified sender email to reach other recipients.`;
  };

  try {
    let providerResp: globalThis.Response;
    let usedTestSender = false;
    if (provider === 'sendgrid') {
      providerResp = await fetch('https://api.sendgrid.com/v3/mail/send', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          personalizations: [{ to: [{ email: recipient }] }],
          from: { email: fromAddr!, name: 'Healora AI' },
          subject: parsed.data.subject,
          content: [{ type: 'text/plain', value: parsed.data.body }],
        }),
      });
    } else if (provider === 'brevo') {
      providerResp = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': apiKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          sender: { email: fromAddr!, name: 'Healora AI' },
          to: [{ email: recipient }],
          subject: parsed.data.subject,
          textContent: parsed.data.body,
        }),
      });
    } else {
      const isConsumerDomain = !fromAddr || /@(gmail|yahoo|outlook|hotmail|live|icloud)\./i.test(fromAddr);
      if (isConsumerDomain) {
        usedTestSender = true;
        providerResp = await sendViaResend('onboarding@resend.dev', fromAddr || undefined);
      } else {
        providerResp = await sendViaResend(fromAddr);
        if (providerResp.status === 403) {
          const firstErr = await providerResp.text().catch(() => '');
          if (/domain is not verified/i.test(firstErr)) {
            usedTestSender = true;
            providerResp = await sendViaResend('onboarding@resend.dev', fromAddr);
          } else {
            const reason = extractProviderError(firstErr);
            const sandboxMsg = formatResendSandboxNotice(reason);
            if (sandboxMsg) {
              logServerEvent('email', 'resend', 'warn', 'Resend test-mode recipient limit reached');
              res.json({
                ok: true,
                sent: false,
                emailStatus: 'failed',
                message: sandboxMsg,
              });
              return;
            }
            logServerEvent('email', 'resend', 'error', 'Email provider rejected request', {
              status: 403,
              reason: reason.slice(0, 120),
            });
            res.json({
              ok: true,
              sent: false,
              emailStatus: 'failed',
              message: `Email provider (resend) rejected the request (403)${reason ? `: ${reason}` : '.'}`,
            });
            return;
          }
        }
      }
    }

    if (!providerResp.ok) {
      const errText = await providerResp.text().catch(() => '');
      const reason = extractProviderError(errText);
      const sandboxMsg =
        provider === 'resend' && providerResp.status === 403 ? formatResendSandboxNotice(reason) : null;

      if (sandboxMsg) {
        logServerEvent('email', 'resend', 'warn', 'Resend test-mode recipient limit reached');
        res.json({
          ok: true,
          sent: false,
          emailStatus: 'failed',
          message: sandboxMsg,
        });
        return;
      }

      logServerEvent('email', provider, 'error', 'Email provider rejected request', {
        status: providerResp.status,
        reason: reason.slice(0, 120),
      });
      res.json({
        ok: true,
        sent: false,
        emailStatus: 'failed',
        message: `Email provider (${provider}) rejected the request (${providerResp.status})${reason ? `: ${reason}` : '.'}`,
      });
      return;
    }

    logServerEvent('email', provider, 'ok', 'Notification email delivered', { usedTestSender });
    res.json({
      ok: true,
      sent: true,
      emailStatus: 'sent',
      message: usedTestSender
        ? `Confirmation email sent to ${recipient} (via onboarding@resend.dev).`
        : `Confirmation email sent to ${recipient}.`,
    });
  } catch (err) {
    logServerEvent('email', provider, 'error', 'Email delivery failed', {
      reason: err instanceof Error ? err.message.slice(0, 120) : 'network error',
    });
    res.json({
      ok: true,
      sent: false,
      emailStatus: 'failed',
      message: err instanceof Error ? err.message : 'Failed to reach email provider.',
    });
  }
});

// JSON 404 handler for unknown API endpoints
app.all('/api/*', (req: Request, res: Response) => {
  res.status(404).json({
    ok: false,
    error: `API endpoint not found: ${req.method} ${req.path}`,
  });
});

// Safe global Express error middleware (never leaks stack traces or secrets)
app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
  const status = (err as { status?: number })?.status || 500;
  const msg = err instanceof Error ? err.message : 'Unexpected server error.';
  logServerEvent('server', 'express', 'error', `Unhandled error on ${req.method} ${req.path}`, {
    status,
    reason: msg.slice(0, 180),
  });
  res.status(status >= 400 && status < 600 ? status : 500).json({
    ok: false,
    error: status === 400 ? 'Invalid request payload.' : 'An internal server error occurred. Please try again.',
  });
});

// ---------- Vite Dev / Static Production ----------
async function startServer(): Promise<void> {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    logServerEvent('server', 'bootstrap', 'ok', `Healora AI server listening on port ${PORT}`, {
      mode: isProd ? 'production' : 'development',
      geminiConfigured: isGeminiConfigured(),
      emailConfigured: Boolean(process.env.EMAIL_SERVICE_API_KEY?.trim()),
    });
  });
}

startServer().catch((err) => {
  logServerEvent('server', 'bootstrap', 'error', 'Failed to start server', {
    reason: err instanceof Error ? err.message : 'unknown',
  });
  process.exit(1);
});
