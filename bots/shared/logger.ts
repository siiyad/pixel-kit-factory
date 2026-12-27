const SECRET_ENV_NAMES = [
  'NVIDIA_API_KEY',
  'TOKENROUTER_API_KEY',
  'GEMINI_API_KEY',
  'GITHUB_TOKEN',
  'GITHUB_PAT',
  'CLOUDFLARE_DEPLOY_HOOK',
];

const SECRET_VALUE_PATTERNS: RegExp[] = [
  /Bearer\s+[A-Za-z0-9._\-+=]+/gi,
  /nvapi-[A-Za-z0-9_-]{12,}/g,
  /gsk_[A-Za-z0-9_-]{16,}/g,
  /AQ\.[A-Za-z0-9._-]{16,}/g,
  /AIza[0-9A-Za-z_-]{20,}/g,
  /ghp_[0-9A-Za-z]{20,}/g,
  /github_pat_[0-9A-Za-z_]{20,}/g,
  /sk-[0-9A-Za-z_-]{16,}/g,
  /token\s+[A-Za-z0-9._-]{16,}/gi,
];

const extraSecrets = new Set<string>();

export function registerSecret(secret: string | undefined): void {
  if (secret && secret.trim().length >= 8) {
    extraSecrets.add(secret.trim());
  }
}

export function redactSecrets(input: string): string {
  let output = input;

  for (const envName of SECRET_ENV_NAMES) {
    const val = process.env[envName];
    if (val && val.trim().length >= 8) {
      output = output.split(val.trim()).join('[REDACTED]');
    }
  }

  for (const secret of extraSecrets) {
    output = output.split(secret).join('[REDACTED]');
  }

  for (const pattern of SECRET_VALUE_PATTERNS) {
    output = output.replace(pattern, (match) => {
      if (match.toLowerCase().startsWith('bearer ')) return 'Bearer [REDACTED]';
      if (match.toLowerCase().startsWith('token ')) return 'token [REDACTED]';
      return '[REDACTED]';
    });
  }

  return output;
}

function formatMessage(level: string, scope: string, message: string, meta?: unknown): string {
  const ts = new Date().toISOString();
  const base = `[${ts}] [${level}] [${scope}] ${message}`;
  if (meta === undefined) return redactSecrets(base);
  try {
    const serialized =
      meta instanceof Error ? `${meta.name}: ${meta.message}` : JSON.stringify(meta);
    return redactSecrets(`${base} ${serialized}`);
  } catch {
    return redactSecrets(`${base} [unserializable-meta]`);
  }
}

export interface Logger {
  info(message: string, meta?: unknown): void;
  warn(message: string, meta?: unknown): void;
  error(message: string, meta?: unknown): void;
  debug(message: string, meta?: unknown): void;
}

export function createLogger(scope: string): Logger {
  return {
    info: (message, meta) => {
      console.log(formatMessage('INFO', scope, message, meta));
    },
    warn: (message, meta) => {
      console.warn(formatMessage('WARN', scope, message, meta));
    },
    error: (message, meta) => {
      console.error(formatMessage('ERROR', scope, message, meta));
    },
    debug: (message, meta) => {
      if (process.env.DEBUG === '1' || process.env.DEBUG === 'true') {
        console.log(formatMessage('DEBUG', scope, message, meta));
      }
    },
  };
}
