import fs from 'node:fs';
import path from 'node:path';

export function toKebabSlug(input: string): string {
  return input
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

export function toPascalCase(input: string): string {
  const words = input
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const joined = words
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join('');
  return joined || 'PixelComponent';
}

export function writeFileAtomic(filePath: string, content: string): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tempPath, content, 'utf8');
  fs.renameSync(tempPath, filePath);
}

export function writeJsonAtomic(filePath: string, data: unknown): void {
  writeFileAtomic(filePath, JSON.stringify(data, null, 2) + '\n');
}

export function readJsonFile<T>(filePath: string, fallback: T): T {
  if (!fs.existsSync(filePath)) return fallback;
  const raw = fs.readFileSync(filePath, 'utf8');
  return JSON.parse(raw) as T;
}

export function computeDirectoryKB(dirPath: string, excludeZip = true): number {
  if (!fs.existsSync(dirPath)) return 0;
  let totalBytes = 0;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      totalBytes += computeDirectoryKB(full, excludeZip) * 1024;
    } else if (entry.isFile() && (!excludeZip || !entry.name.endsWith('.zip'))) {
      totalBytes += fs.statSync(full).size;
    }
  }
  return Number((totalBytes / 1024).toFixed(2));
}

export function parseCliArgs(argv: string[]): Record<string, string | boolean> {
  const result: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (!arg.startsWith('--')) continue;
    const withoutPrefix = arg.slice(2);
    const eqIdx = withoutPrefix.indexOf('=');
    if (eqIdx > 0) {
      const key = withoutPrefix.slice(0, eqIdx);
      const val = withoutPrefix.slice(eqIdx + 1);
      result[key] = val;
      continue;
    }
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith('--')) {
      result[withoutPrefix] = next;
      i++;
    } else {
      result[withoutPrefix] = true;
    }
  }
  return result;
}

export function parseCanonicalRepoPath(repo: string, filePath?: string): string {
  const cleanRepo = repo
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '')
    .toLowerCase();
  if (!filePath) return `https://github.com/${cleanRepo}`;
  const cleanPath = filePath.trim().replace(/^\/+/, '').toLowerCase();
  return `https://github.com/${cleanRepo}/${cleanPath}`;
}

export function canonicalizeUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    parsed.hash = '';
    parsed.search = '';
    const hostname = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const pathname = parsed.pathname.replace(/\/+$/, '').replace(/\.git$/i, '').toLowerCase();
    // Normalize GitHub blob/raw URLs to repo/path form
    if (hostname === 'github.com' || hostname === 'raw.githubusercontent.com') {
      const parts = pathname.split('/').filter(Boolean);
      if (parts.length >= 2) {
        const owner = parts[0]!;
        const repo = parts[1]!;
        if (hostname === 'github.com' && (parts[2] === 'blob' || parts[2] === 'tree') && parts.length >= 5) {
          return `https://github.com/${owner}/${repo}/${parts.slice(4).join('/')}`;
        }
        if (hostname === 'raw.githubusercontent.com' && parts.length >= 4) {
          return `https://github.com/${owner}/${repo}/${parts.slice(3).join('/')}`;
        }
        return `https://github.com/${owner}/${repo}${parts.length > 2 ? '/' + parts.slice(2).join('/') : ''}`;
      }
    }
    return `https://${hostname}${pathname}`;
  } catch {
    return rawUrl.trim().toLowerCase().replace(/\/+$/, '');
  }
}

export function ensureTrailingNewline(content: string): string {
  const trimmed = content.replace(/\r\n/g, '\n').trimEnd();
  return trimmed + '\n';
}
