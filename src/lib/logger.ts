export type LogCategory = 'auth' | 'database' | 'api' | 'agent' | 'ui' | 'network';
export type LogStatus = 'ok' | 'warn' | 'error' | 'cancelled';

export interface StructuredClientLog {
  category: LogCategory;
  timestamp: string;
  module: string;
  status: LogStatus;
  message: string;
  meta?: Record<string, string | number | boolean | null>;
}

const SENSITIVE_KEY_PATTERN =
  /(password|passwd|secret|token|authorization|apikey|api_key|key|cookie|credential|medicalnotes|symptoms|policynumber|memberid|ssn|dob)/i;

function sanitizeString(value: string): string {
  return value
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
    .replace(/AIza[0-9A-Za-z\-_]{20,}/g, '[REDACTED_KEY]')
    .replace(/sk-[0-9A-Za-z\-_]{16,}/g, '[REDACTED_KEY]')
    .slice(0, 320);
}

function sanitizeMeta(
  meta?: Record<string, unknown>,
): Record<string, string | number | boolean | null> | undefined {
  if (!meta) return undefined;
  const clean: Record<string, string | number | boolean | null> = {};
  for (const [key, val] of Object.entries(meta)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      clean[key] = '[REDACTED]';
      continue;
    }
    if (val === null || val === undefined) {
      clean[key] = null;
    } else if (typeof val === 'string') {
      clean[key] = sanitizeString(val);
    } else if (typeof val === 'number' || typeof val === 'boolean') {
      clean[key] = val;
    } else {
      clean[key] = '[OBJECT]';
    }
  }
  return clean;
}

const clientLogRing: StructuredClientLog[] = [];
const MAX_CLIENT_LOGS = 50;

export function logClientEvent(
  category: LogCategory,
  module: string,
  status: LogStatus,
  message: string,
  meta?: Record<string, unknown>,
): void {
  const entry: StructuredClientLog = {
    category,
    timestamp: new Date().toISOString(),
    module,
    status,
    message: sanitizeString(message),
    meta: sanitizeMeta(meta),
  };

  clientLogRing.unshift(entry);
  if (clientLogRing.length > MAX_CLIENT_LOGS) {
    clientLogRing.length = MAX_CLIENT_LOGS;
  }

  if (status === 'error') {
    console.error(`[${entry.category}] ${entry.module}: ${entry.message}`, entry.meta || '');
  } else if (status === 'warn') {
    console.warn(`[${entry.category}] ${entry.module}: ${entry.message}`, entry.meta || '');
  } else if (import.meta.env.DEV) {
    console.info(`[${entry.category}] ${entry.module}: ${entry.message}`, entry.meta || '');
  }
}

export function getRecentClientLogs(): StructuredClientLog[] {
  return [...clientLogRing];
}

export function extractFriendlyErrorMessage(err: unknown, fallback: string): string {
  if (!err) return fallback;
  let raw = err instanceof Error ? err.message : String(err);
  if (!raw.trim()) return fallback;
  try {
    const parsed = JSON.parse(raw) as { error?: string; message?: string };
    if (typeof parsed.error === 'string' && parsed.error.trim()) raw = parsed.error.trim();
    else if (typeof parsed.message === 'string' && parsed.message.trim()) raw = parsed.message.trim();
  } catch {
    // Plain error text
  }
  if (/Firebase:\s*Error\s*\(auth\//i.test(raw)) {
    return fallback;
  }
  if (/permission|insufficient/i.test(raw)) {
    return 'You do not have permission to complete this action right now. Please sign in again with a verified account.';
  }
  if (/network|failed to fetch|offline/i.test(raw)) {
    return 'Network connection interrupted. Please check your internet connection and try again.';
  }
  if (/quota exceeded/i.test(raw)) {
    return 'Daily database limit reached. Please try again later.';
  }
  return sanitizeString(raw);
}
