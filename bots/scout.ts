import fs from 'node:fs';
import path from 'node:path';
import {
  checkDuplicate,
  createLogger,
  getRepoRoot,
  loadRuntimeConfig,
  parseCanonicalRepoPath,
  parseCliArgs,
  toKebabSlug,
  validateStudioName,
  verifyRepoLicense,
  type ComponentCategory,
} from './shared/index.js';

const logger = createLogger('scout');

export interface QueuePayload {
  schemaVersion: 1;
  kind: 'component' | 'site';
  mode: 'mit' | 'create' | 'mit-import';
  name: string;
  slug: string;
  category?: ComponentCategory;
  repo?: string;
  path?: string;
  style?: string;
  concept?: string;
  tags: string[];
  license?: string;
  enqueuedAt: string;
}

interface ComponentCatalog {
  mitCandidates: Array<{
    repo: string;
    path: string;
    category: ComponentCategory;
    name: string;
    tags: string[];
  }>;
  concepts: Array<{
    name: string;
    category: ComponentCategory;
    concept: string;
    tags: string[];
  }>;
}

interface SiteCatalog {
  mitCandidates?: Array<{
    repo: string;
    slug: string;
    style: string;
    tags: string[];
  }>;
  templates: Array<{
    slug: string;
    style: string;
    tags: string[];
  }>;
}

interface GitHubIssue {
  number: number;
  title: string;
  body?: string | null;
  pull_request?: unknown;
  labels?: Array<{ name?: string }>;
}

export const REQUIRED_QUEUE_LABELS: Array<{ name: string; color: string; description: string }> = [
  { name: 'queue:ready', color: '0e8a16', description: 'Ready for local worker build' },
  { name: 'queue:building', color: 'fbca04', description: 'Currently being built by local worker' },
  { name: 'queue:failed', color: 'd93f0b', description: 'Local worker build failed' },
  { name: 'ready-for-review', color: '1d76db', description: 'Draft PR passed all verification gates' },
];

export async function ensureQueueLabels(params: {
  githubRepository: string;
  githubToken: string;
  fetchFn: typeof fetch;
}): Promise<Set<string>> {
  const fetchFn = params.fetchFn;
  const headers = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${params.githubToken}`,
    'Content-Type': 'application/json',
    'User-Agent': 'pixel-kit-factory-scout/1.0',
  };

  const existing = new Set<string>();
  const listRes = await fetchFn(
    `https://api.github.com/repos/${params.githubRepository}/labels?per_page=100`,
    { headers, signal: AbortSignal.timeout(10_000) },
  );
  if (listRes.ok) {
    const labels = (await listRes.json()) as Array<{ name?: string }>;
    for (const lbl of labels) {
      if (lbl.name) existing.add(lbl.name);
    }
  } else {
    logger.warn(`Failed to list repository labels (HTTP ${listRes.status}).`);
  }

  for (const label of REQUIRED_QUEUE_LABELS) {
    if (existing.has(label.name)) continue;
    const createRes = await fetchFn(
      `https://api.github.com/repos/${params.githubRepository}/labels`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify(label),
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (createRes.ok || createRes.status === 422) {
      existing.add(label.name);
      if (createRes.ok) {
        logger.info(`Created missing GitHub label "${label.name}".`);
      }
    } else {
      const txt = (await createRes.text()).slice(0, 200);
      logger.warn(`Could not create GitHub label "${label.name}" (HTTP ${createRes.status}): ${txt}`);
    }
  }

  return existing;
}

export function formatQueueIssueBody(payload: QueuePayload): string {
  const headerLines = [
    `### Queued ${payload.kind === 'component' ? 'Component' : 'Site Template'}: \`${payload.name}\``,
    '',
    `- **Mode:** \`${payload.mode}\``,
    payload.category ? `- **Category:** \`${payload.category}\`` : null,
    payload.repo ? `- **Source Repo:** \`${payload.repo}\`` : null,
    payload.path ? `- **Source Path:** \`${payload.path}\`` : null,
    payload.license ? `- **Verified License:** \`${payload.license}\`` : null,
    payload.style ? `- **Style:** ${payload.style}` : null,
    payload.concept ? `- **Concept:** ${payload.concept}` : null,
    `- **Tags:** ${payload.tags.map((t) => `\`${t}\``).join(', ')}`,
    '',
    '_Enqueued by `bots/scout.ts` after license, duplicate, and Liquid Glass naming checks. Picked up by `npm run worker:local`._',
  ].filter((line): line is string => line !== null);

  return `${headerLines.join('\n')}\n\n<!-- PIXEL_KIT_QUEUE\n${JSON.stringify(payload, null, 2)}\n-->\n`;
}

export function parseQueueIssueBody(body: string | null | undefined): QueuePayload | null {
  if (!body) return null;
  const match = body.match(/<!--\s*PIXEL_KIT_QUEUE\s+([\s\S]*?)\s*-->/);
  if (!match?.[1]) return null;
  try {
    return JSON.parse(match[1]) as QueuePayload;
  } catch {
    return null;
  }
}

async function fetchOpenQueuedSlugs(params: {
  githubRepository: string;
  githubToken: string;
  fetchFn: typeof fetch;
}): Promise<Set<string>> {
  const slugs = new Set<string>();
  for (const label of ['queue:ready', 'queue:building']) {
    const url = `https://api.github.com/repos/${params.githubRepository}/issues?state=open&labels=${encodeURIComponent(label)}&per_page=100`;
    const res = await params.fetchFn(url, {
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${params.githubToken}`,
        'User-Agent': 'pixel-kit-factory-scout/1.0',
      },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      logger.warn(`Failed to list open issues labeled "${label}" (HTTP ${res.status}).`);
      continue;
    }
    const issues = (await res.json()) as GitHubIssue[];
    for (const issue of issues) {
      const payload = parseQueueIssueBody(issue.body);
      if (payload?.slug) slugs.add(toKebabSlug(payload.slug));
    }
  }
  return slugs;
}

export async function openQueueIssue(params: {
  githubRepository: string;
  githubToken: string;
  payload: QueuePayload;
  fetchFn: typeof fetch;
}): Promise<{ number: number; html_url: string; labels?: Array<{ name?: string }> }> {
  const title = `[queue:${params.payload.kind}] ${params.payload.name}${params.payload.category ? ` (${params.payload.category})` : ''}`;
  const res = await params.fetchFn(`https://api.github.com/repos/${params.githubRepository}/issues`, {
    method: 'POST',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${params.githubToken}`,
      'Content-Type': 'application/json',
      'User-Agent': 'pixel-kit-factory-scout/1.0',
    },
    body: JSON.stringify({
      title,
      body: formatQueueIssueBody(params.payload),
      labels: ['queue:ready', `kind:${params.payload.kind}`],
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    const txt = (await res.text()).slice(0, 300);
    throw new Error(`Failed to open queue issue (HTTP ${res.status}): ${txt}`);
  }
  const created = (await res.json()) as { number: number; html_url: string; labels?: Array<{ name?: string }> };
  const appliedLabels = (created.labels ?? []).map((l) => l.name).filter((n): n is string => Boolean(n));
  if (!appliedLabels.includes('queue:ready')) {
    logger.warn(
      `Issue #${created.number} was created WITHOUT "queue:ready" label (got: [${appliedLabels.join(', ') || 'none'}]). GitHub likely stripped the label due to token permissions or missing label.`,
    );
  }
  return created;
}

export async function runScout(options: {
  repoRoot: string;
  limit: number;
  dryRun: boolean;
  includeSites: boolean;
  fetchFn?: typeof fetch;
}): Promise<{ enqueued: QueuePayload[]; skipped: Array<{ name: string; reason: string }>; openedUrls: string[] }> {
  const config = loadRuntimeConfig();
  const fetchFn = options.fetchFn ?? fetch;
  const enqueued: QueuePayload[] = [];
  const skipped: Array<{ name: string; reason: string }> = [];
  const openedUrls: string[] = [];

  const canUseGitHub = Boolean(config.githubToken && config.githubRepository);
  if (canUseGitHub && !options.dryRun) {
    await ensureQueueLabels({
      githubRepository: config.githubRepository!,
      githubToken: config.githubToken!,
      fetchFn,
    });
  }
  const existingQueueSlugs = canUseGitHub
    ? await fetchOpenQueuedSlugs({
        githubRepository: config.githubRepository!,
        githubToken: config.githubToken!,
        fetchFn,
      })
    : new Set<string>();

  const licenseCache = new Map<string, { allowed: boolean; license: string | null; reason: string }>();
  const getCachedLicense = async (repo: string) => {
    const key = repo.trim().toLowerCase();
    const cached = licenseCache.get(key);
    if (cached) return cached;
    const verified = await verifyRepoLicense(repo, { githubToken: config.githubToken, fetchFn });
    const summary = { allowed: verified.allowed, license: verified.license, reason: verified.reason };
    licenseCache.set(key, summary);
    return summary;
  };

  const compCatalogPath = path.join(options.repoRoot, 'bots', 'component-bot', 'seed-catalog.json');
  const compCatalog = JSON.parse(fs.readFileSync(compCatalogPath, 'utf8')) as ComponentCatalog;

  // MIT-first candidates for components
  for (const cand of compCatalog.mitCandidates) {
    if (enqueued.length >= options.limit) break;
    const slug = toKebabSlug(cand.name);

    const nameCheck = validateStudioName(cand.name);
    if (!nameCheck.valid) {
      skipped.push({ name: cand.name, reason: `naming: ${nameCheck.reasons.join(' ')}` });
      continue;
    }

    if (existingQueueSlugs.has(slug)) {
      skipped.push({ name: cand.name, reason: 'already queued in open GitHub Issue' });
      continue;
    }

    const dup = await checkDuplicate(
      {
        slug,
        name: cand.name,
        type: 'component',
        category: cand.category,
        tags: cand.tags,
        sourceUrl: parseCanonicalRepoPath(cand.repo, cand.path),
      },
      {
        repoRoot: options.repoRoot,
        liveRegistryUrl: config.liveRegistryUrl,
        githubRepository: config.githubRepository,
        githubToken: config.githubToken,
        fetchFn,
      },
    );
    if (dup.isDuplicate) {
      skipped.push({ name: cand.name, reason: `duplicate: ${dup.reason}` });
      continue;
    }

    const lic = await getCachedLicense(cand.repo);
    if (!lic.allowed || !lic.license) {
      skipped.push({ name: cand.name, reason: `license: ${lic.reason}` });
      continue;
    }

    const payload: QueuePayload = {
      schemaVersion: 1,
      kind: 'component',
      mode: 'mit',
      name: cand.name,
      slug,
      category: cand.category,
      repo: cand.repo,
      path: cand.path,
      tags: cand.tags,
      license: lic.license,
      enqueuedAt: new Date().toISOString(),
    };

    if (!options.dryRun && canUseGitHub) {
      const issue = await openQueueIssue({
        githubRepository: config.githubRepository!,
        githubToken: config.githubToken!,
        payload,
        fetchFn,
      });
      openedUrls.push(issue.html_url);
      logger.info(`Opened queue:ready issue #${issue.number} for ${cand.name}`);
    } else {
      logger.info(`[dry-run] Would enqueue component "${cand.name}" (${cand.repo}, ${lic.license})`);
    }
    enqueued.push(payload);
    existingQueueSlugs.add(slug);
  }

  // Optional MIT-first site candidates
  if (options.includeSites && enqueued.length < options.limit) {
    const siteCatalogPath = path.join(options.repoRoot, 'bots', 'site-bot', 'seed-catalog.json');
    const siteCatalog = JSON.parse(fs.readFileSync(siteCatalogPath, 'utf8')) as SiteCatalog;
    for (const site of siteCatalog.mitCandidates ?? []) {
      if (enqueued.length >= options.limit) break;
      const slug = toKebabSlug(site.slug);
      if (existingQueueSlugs.has(slug)) {
        skipped.push({ name: slug, reason: 'already queued in open GitHub Issue' });
        continue;
      }

      const dup = await checkDuplicate(
        {
          slug,
          name: slug,
          type: 'template',
          tags: site.tags,
          sourceUrl: `https://github.com/${site.repo}`,
        },
        {
          repoRoot: options.repoRoot,
          liveRegistryUrl: config.liveRegistryUrl,
          githubRepository: config.githubRepository,
          githubToken: config.githubToken,
          fetchFn,
        },
      );
      if (dup.isDuplicate) {
        skipped.push({ name: slug, reason: `duplicate: ${dup.reason}` });
        continue;
      }

      const lic = await getCachedLicense(site.repo);
      if (!lic.allowed || !lic.license) {
        skipped.push({ name: slug, reason: `license: ${lic.reason}` });
        continue;
      }

      const payload: QueuePayload = {
        schemaVersion: 1,
        kind: 'site',
        mode: 'mit-import',
        name: slug,
        slug,
        repo: site.repo,
        style: site.style,
        tags: site.tags,
        license: lic.license,
        enqueuedAt: new Date().toISOString(),
      };

      if (!options.dryRun && canUseGitHub) {
        const issue = await openQueueIssue({
          githubRepository: config.githubRepository!,
          githubToken: config.githubToken!,
          payload,
          fetchFn,
        });
        openedUrls.push(issue.html_url);
        logger.info(`Opened queue:ready issue #${issue.number} for site ${slug}`);
      } else {
        logger.info(`[dry-run] Would enqueue site "${slug}" (${site.repo}, ${lic.license})`);
      }
      enqueued.push(payload);
      existingQueueSlugs.add(slug);
    }
  }

  return { enqueued, skipped, openedUrls };
}

async function main(): Promise<void> {
  const args = parseCliArgs(process.argv.slice(2));
  const limitRaw = Number.parseInt(String(args.limit || '3'), 10);
  const limit = Number.isFinite(limitRaw) ? Math.min(10, Math.max(1, limitRaw)) : 3;
  const dryRun = args['dry-run'] === true;
  const includeSites = args['no-sites'] !== true;

  const result = await runScout({
    repoRoot: getRepoRoot(),
    limit,
    dryRun,
    includeSites,
  });

  console.log(
    JSON.stringify(
      {
        dryRun,
        enqueuedCount: result.enqueued.length,
        skippedCount: result.skipped.length,
        openedUrls: result.openedUrls,
        enqueued: result.enqueued.map((e) => ({ kind: e.kind, name: e.name, repo: e.repo, license: e.license })),
      },
      null,
      2,
    ),
  );
}

const isDirectEntry = process.argv[1] ? path.basename(process.argv[1]).startsWith('scout') : false;
if (isDirectEntry) {
  main().catch((err) => {
    logger.error('scout failed', err);
    process.exit(1);
  });
}
