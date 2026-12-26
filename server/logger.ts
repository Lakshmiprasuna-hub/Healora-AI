export type ServerLogCategory = 'auth' | 'database' | 'api' | 'agent' | 'email' | 'server' | 'network';
export type ServerLogStatus = 'ok' | 'warn' | 'error';

export interface StructuredServerLog {
  category: ServerLogCategory;
  timestamp: string;
  module: string;
  status: ServerLogStatus;
  message: string;
  meta?: Record<string, string | number | boolean | null>;
}

const SENSITIVE_KEY_PATTERN =
  /(password|passwd|secret|token|authorization|apikey|api_key|key|cookie|credential|medicalnotes|symptoms|policynumber|memberid|ssn|dob|body|emailcontent)/i;

function sanitizeText(value: string): string {
  return value
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
    .replace(/AIza[0-9A-Za-z\-_]{20,}/g, '[REDACTED_KEY]')
    .replace(/sk-[0-9A-Za-z\-_]{16,}/g, '[REDACTED_KEY]')
    .replace(/re_[0-9A-Za-z_]{16,}/g, '[REDACTED_KEY]')
    .replace(/SG\.[0-9A-Za-z\-_.]{16,}/g, '[REDACTED_KEY]')
    .slice(0, 400);
}

function sanitizeMeta(
  meta?: Record<string, unknown>,
): Record<string, string | number | boolean | null> | undefined {
  if (!meta) return undefined;
  const clean: Record<string, string | number | boolean | null> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (SENSITIVE_KEY_PATTERN.test(k)) {
      clean[k] = '[REDACTED]';
      continue;
    }
    if (v === null || v === undefined) {
      clean[k] = null;
    } else if (typeof v === 'string') {
      clean[k] = sanitizeText(v);
    } else if (typeof v === 'number' || typeof v === 'boolean') {
      clean[k] = v;
    } else {
      clean[k] = '[OBJECT]';
    }
  }
  return clean;
}

const serverLogRing: StructuredServerLog[] = [];
const MAX_SERVER_LOGS = 80;

export function logServerEvent(
  category: ServerLogCategory,
  module: string,
  status: ServerLogStatus,
  message: string,
  meta?: Record<string, unknown>,
): void {
  const entry: StructuredServerLog = {
    category,
    timestamp: new Date().toISOString(),
    module,
    status,
    message: sanitizeText(message),
    meta: sanitizeMeta(meta),
  };

  serverLogRing.unshift(entry);
  if (serverLogRing.length > MAX_SERVER_LOGS) {
    serverLogRing.length = MAX_SERVER_LOGS;
  }

  const line = JSON.stringify(entry);
  if (status === 'error') {
    console.error(line);
  } else if (status === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export function getRecentServerLogs(limit = 40): StructuredServerLog[] {
  return serverLogRing.slice(0, Math.max(1, Math.min(MAX_SERVER_LOGS, limit)));
}
