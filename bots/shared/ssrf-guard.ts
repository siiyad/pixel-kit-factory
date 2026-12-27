import dns from 'node:dns/promises';
import net from 'node:net';
import { createLogger } from './logger.js';

const logger = createLogger('ssrf-guard');

export interface VisualInspirationMetrics {
  referenceUrl: string;
  title: string | null;
  description: string | null;
  dominantHexPalette: string[];
  fontHints: string[];
  themeHint: 'dark' | 'light' | 'unknown';
}

export function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.trim().toLowerCase();
  if (net.isIPv4(normalized)) {
    const parts = normalized.split('.').map(Number);
    const [a = -1, b = -1] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }

  if (net.isIPv6(normalized)) {
    if (normalized === '::' || normalized === '::1') return true;
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true;
    if (normalized.startsWith('fe80') || normalized.startsWith('ff')) return true;
    const mappedV4 = normalized.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
    if (mappedV4 && mappedV4[1]) {
      return isPrivateOrReservedIp(mappedV4[1]);
    }
    return false;
  }

  return true;
}

export async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid reference URL: "${rawUrl}"`);
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error(`Blocked non-HTTP(S) URL protocol: "${parsed.protocol}"`);
  }
  if (parsed.username || parsed.password) {
    throw new Error('Blocked URL containing embedded credentials.');
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    throw new Error(`Blocked private/internal hostname: "${host}"`);
  }

  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error(`Blocked private/reserved IP address: "${host}"`);
    }
    return parsed;
  }

  const records = await dns.lookup(host, { all: true, verbatim: true });
  if (records.length === 0) {
    throw new Error(`Could not resolve hostname: "${host}"`);
  }
  for (const record of records) {
    if (isPrivateOrReservedIp(record.address)) {
      throw new Error(`Blocked hostname "${host}" resolving to private IP "${record.address}".`);
    }
  }
  return parsed;
}

function extractColorFrequency(html: string): string[] {
  // Scan only inline hex color tokens — never copy scripts or source logic
  const counts = new Map<string, number>();
  const matches = html.match(/#[0-9a-fA-F]{6}\b/g) ?? [];
  for (const match of matches) {
    const hex = match.toLowerCase();
    counts.set(hex, (counts.get(hex) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([hex]) => hex);
}

function detectThemeHint(html: string): 'dark' | 'light' | 'unknown' {
  const themeColor = html.match(/<meta[^>]+name=["']theme-color["'][^>]+content=["'](#[0-9a-fA-F]{3,6})["']/i);
  if (themeColor && themeColor[1]) {
    const hex = themeColor[1].slice(1);
    const expanded = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex;
    const r = Number.parseInt(expanded.slice(0, 2), 16);
    const g = Number.parseInt(expanded.slice(2, 4), 16);
    const b = Number.parseInt(expanded.slice(4, 6), 16);
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return luminance < 0.45 ? 'dark' : 'light';
  }
  if (/color-scheme[^>]*dark|class=["'][^"']*\bdark\b/i.test(html)) return 'dark';
  return 'unknown';
}

export async function extractVisualInspirationMetrics(
  rawUrl: string,
  fetchFn: typeof fetch = fetch,
): Promise<VisualInspirationMetrics> {
  const safeUrl = await assertSafePublicUrl(rawUrl);
  logger.info(`Fetching read-only visual metadata from ${safeUrl.origin}${safeUrl.pathname}`);

  const response = await fetchFn(safeUrl.toString(), {
    method: 'GET',
    redirect: 'manual',
    headers: {
      Accept: 'text/html',
      'User-Agent': 'pixel-kit-factory-metadata-reader/1.0',
    },
    signal: AbortSignal.timeout(8_000),
  });

  if (response.status >= 300 && response.status < 400) {
    throw new Error(`Reference URL redirected (HTTP ${response.status}); skipped for SSRF safety.`);
  }
  if (!response.ok) {
    throw new Error(`Reference URL returned HTTP ${response.status}.`);
  }

  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.toLowerCase().includes('text/html')) {
    throw new Error(`Reference URL did not return HTML (content-type: "${contentType}").`);
  }

  const maxBytes = 256 * 1024;
  const rawHtml = (await response.text()).slice(0, maxBytes);

  // Strip script elements entirely so zero executable code enters our prompt context
  const sanitized = rawHtml.replace(/<script[\s\S]*?<\/script>/gi, ' ');
  const titleMatch = sanitized.match(/<title[^>]*>([^<]{1,120})<\/title>/i);
  const descMatch = sanitized.match(
    /<meta[^>]+name=["']description["'][^>]+content=["']([^"']{1,240})["']/i,
  );
  const googleFonts = [
    ...new Set(
      [...sanitized.matchAll(/fonts\.googleapis\.com\/css2\?family=([A-Za-z0-9+]+)/gi)].map((m) =>
        (m[1] ?? '').replace(/\+/g, ' '),
      ),
    ),
  ]
    .filter(Boolean)
    .slice(0, 4);

  return {
    referenceUrl: `${safeUrl.origin}${safeUrl.pathname}`,
    title: titleMatch?.[1]?.trim() ?? null,
    description: descMatch?.[1]?.trim() ?? null,
    dominantHexPalette: extractColorFrequency(sanitized),
    fontHints: googleFonts,
    themeHint: detectThemeHint(sanitized),
  };
}
