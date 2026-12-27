import { AllowedLicenseSchema, type AllowedLicense } from './schemas.js';
import { createLogger } from './logger.js';

const logger = createLogger('license-guard');

export interface LicenseCheckResult {
  allowed: boolean;
  spdxId: string | null;
  license: AllowedLicense | null;
  reason: string;
  attributionNotice?: string;
  licenseUrl?: string;
}

const FORBIDDEN_CLAUSE_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'Commons Clause', regex: /commons[\s-]+clause/i },
  { label: 'Non-Commercial', regex: /non[\s-]*commercial/i },
  { label: 'CC-BY-NC', regex: /\bcc[\s-]*by[\s-]*nc\b/i },
  { label: 'AGPL', regex: /\bagpl\b|affero\s+general\s+public\s+license/i },
  { label: 'LGPL', regex: /\blgpl\b|lesser\s+general\s+public\s+license/i },
  { label: 'GPL', regex: /\bgpl(?:[\s-]*v?\d)?\b|gnu\s+general\s+public\s+license/i },
  { label: 'SSPL', regex: /\bsspl\b|server\s+side\s+public\s+license/i },
  { label: 'BUSL', regex: /\bbusl\b|\bbsl[\s-]*1\.1\b|business\s+source\s+license/i },
  { label: 'PolyForm', regex: /polyform\s+(?:noncommercial|small\s+business|strict|shield)/i },
  { label: 'Prosperity License', regex: /prosperity\s+public\s+license/i },
  { label: 'Fair Source', regex: /fair\s+source\s+license/i },
  { label: 'Personal use restriction', regex: /personal\s+use\s+only|do\s+not\s+redistribute|no\s+commercial\s+use/i },
];

const ALLOWED_SPDX_SET = new Set<string>(['MIT', 'Apache-2.0', 'BSD-3-Clause', 'ISC']);

function extractCopyrightNotice(rawText: string): string | undefined {
  const lines = rawText.split(/\r?\n/).map((line) => line.trim());
  const match = lines.find((line) => /^copyright\b/i.test(line));
  return match?.slice(0, 240);
}

function normalizeSpdx(spdxId: string | null | undefined): string | null {
  if (!spdxId) return null;
  const trimmed = spdxId.trim();
  if (!trimmed || trimmed.toUpperCase() === 'NOASSERTION' || trimmed.toUpperCase() === 'OTHER') {
    return trimmed ? trimmed.toUpperCase() : null;
  }
  return trimmed;
}

export function evaluateLicenseDecision(input: {
  spdxId: string | null | undefined;
  rawText: string | null | undefined;
  licenseUrl?: string;
}): LicenseCheckResult {
  const spdxId = normalizeSpdx(input.spdxId);
  const rawText = (input.rawText ?? '').trim();

  if (!spdxId) {
    return {
      allowed: false,
      spdxId: null,
      license: null,
      reason: 'Repository license is missing or undetermined.',
      licenseUrl: input.licenseUrl,
    };
  }

  if (spdxId === 'NOASSERTION' || spdxId === 'OTHER') {
    return {
      allowed: false,
      spdxId,
      license: null,
      reason: `License SPDX identifier "${spdxId}" is hard-rejected.`,
      licenseUrl: input.licenseUrl,
    };
  }

  if (!ALLOWED_SPDX_SET.has(spdxId)) {
    return {
      allowed: false,
      spdxId,
      license: null,
      reason: `License "${spdxId}" is not in allowlist (${[...ALLOWED_SPDX_SET].join(', ')}).`,
      licenseUrl: input.licenseUrl,
    };
  }

  if (!rawText) {
    return {
      allowed: false,
      spdxId,
      license: null,
      reason: 'Raw LICENSE text could not be fetched for restrictive clause scanning.',
      licenseUrl: input.licenseUrl,
    };
  }

  for (const rule of FORBIDDEN_CLAUSE_PATTERNS) {
    if (rule.regex.test(rawText)) {
      return {
        allowed: false,
        spdxId,
        license: null,
        reason: `Hard-rejected: raw license text contains forbidden clause "${rule.label}".`,
        licenseUrl: input.licenseUrl,
      };
    }
  }

  const parsedLicense = AllowedLicenseSchema.safeParse(spdxId);
  if (!parsedLicense.success) {
    return {
      allowed: false,
      spdxId,
      license: null,
      reason: `SPDX identifier "${spdxId}" failed allowlist validation.`,
      licenseUrl: input.licenseUrl,
    };
  }

  return {
    allowed: true,
    spdxId,
    license: parsedLicense.data,
    reason: `Verified permissive license "${parsedLicense.data}" with no restrictive clauses.`,
    attributionNotice: extractCopyrightNotice(rawText),
    licenseUrl: input.licenseUrl,
  };
}

export interface VerifyRepoLicenseOptions {
  githubToken?: string;
  fetchFn?: typeof fetch;
}

export function normalizeOwnerRepo(repo: string): string {
  const cleaned = repo
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');
  const parts = cleaned.split('/');
  if (parts.length < 2 || !parts[0] || !parts[1]) {
    throw new Error(`Invalid GitHub repository specifier "${repo}". Expected "owner/repo".`);
  }
  return `${parts[0]}/${parts[1]}`;
}

export async function verifyRepoLicense(
  repo: string,
  options: VerifyRepoLicenseOptions = {},
): Promise<LicenseCheckResult> {
  const fetchFn = options.fetchFn ?? fetch;
  const ownerRepo = normalizeOwnerRepo(repo);
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'pixel-kit-factory/1.0',
  };
  if (options.githubToken) {
    headers.Authorization = `Bearer ${options.githubToken}`;
  }

  const apiUrl = `https://api.github.com/repos/${ownerRepo}/license`;
  logger.info(`Checking license for ${ownerRepo}`);

  const response = await fetchFn(apiUrl, { headers });
  if (response.status === 404) {
    return {
      allowed: false,
      spdxId: null,
      license: null,
      reason: `No LICENSE file found in ${ownerRepo} (GitHub API 404).`,
    };
  }
  if (!response.ok) {
    return {
      allowed: false,
      spdxId: null,
      license: null,
      reason: `GitHub LICENSE API failed for ${ownerRepo} with HTTP ${response.status}.`,
    };
  }

  const data = (await response.json()) as {
    license?: { spdx_id?: string | null };
    content?: string;
    encoding?: string;
    html_url?: string;
    download_url?: string;
  };

  let rawText = '';
  if (data.content && data.encoding === 'base64') {
    rawText = Buffer.from(data.content.replace(/\s+/g, ''), 'base64').toString('utf8');
  } else if (data.download_url) {
    const rawRes = await fetchFn(data.download_url, { headers: { 'User-Agent': 'pixel-kit-factory/1.0' } });
    if (rawRes.ok) {
      rawText = await rawRes.text();
    }
  }

  const result = evaluateLicenseDecision({
    spdxId: data.license?.spdx_id ?? null,
    rawText,
    licenseUrl: data.html_url ?? data.download_url,
  });

  if (!result.allowed) {
    logger.warn(`License rejected for ${ownerRepo}: ${result.reason}`);
  } else {
    logger.info(`License approved for ${ownerRepo}: ${result.license}`);
  }
  return result;
}
