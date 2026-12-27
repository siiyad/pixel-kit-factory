import fs from 'node:fs';
import path from 'node:path';
import {
  ProcessedSourceEntrySchema,
  ProcessedSourcesFileSchema,
  RegistryIndexSchema,
  type RegistryIndex,
} from './schemas.js';
import { canonicalizeUrl, readJsonFile, toKebabSlug } from './pipeline-helpers.js';
import { createLogger } from './logger.js';

const logger = createLogger('duplicate-guard');

export const DUPLICATE_SIMILARITY_THRESHOLD = 0.72;

export interface DuplicateCandidate {
  slug: string;
  name: string;
  type: 'component' | 'template';
  category?: string;
  tags?: string[];
  sourceUrl?: string | null;
}

export interface DuplicateCorpusEntry {
  source: 'local-index' | 'live-registry' | 'open-pr' | 'processed-sources' | 'source-marker';
  slug: string;
  name: string;
  tags: string[];
  sourceUrl: string | null;
}

export interface DuplicateCheckResult {
  isDuplicate: boolean;
  matchType?: 'slug' | 'source-url' | 'similarity';
  matchedSource?: DuplicateCorpusEntry['source'];
  matchedSlug?: string;
  matchedName?: string;
  similarityScore?: number;
  reason?: string;
}

const TOKEN_SYNONYMS: Record<string, string> = {
  btn: 'button',
  btns: 'button',
  magnet: 'magnetic',
  mag: 'magnetic',
  bg: 'background',
  bgs: 'background',
  nav: 'navigation',
  navbar: 'navigation',
  anim: 'animation',
  fx: 'effect',
  txt: 'text',
  typo: 'typography',
  grad: 'gradient',
  glsl: 'shader',
  hdr: 'header',
  ftr: 'footer',
  img: 'image',
  imgs: 'image',
  ico: 'icon',
  cardz: 'card',
  modal: 'dialog',
  tip: 'tooltip',
  hoverable: 'hover',
  interactive: 'interaction',
  react: '',
  component: '',
};

export function normalizeNameTokens(raw: string): string[] {
  const expandedCamel = raw.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
  const rawTokens = expandedCamel.split(/[^a-z0-9]+/).filter(Boolean);
  const normalized: string[] = [];

  for (const token of rawTokens) {
    const mapped = TOKEN_SYNONYMS[token] !== undefined ? TOKEN_SYNONYMS[token]! : token;
    if (mapped) normalized.push(mapped);
  }
  return normalized.length > 0 ? normalized : rawTokens;
}

export function normalizeComparableString(raw: string): string {
  return normalizeNameTokens(raw).join('');
}

function buildTrigrams(input: string): Set<string> {
  const padded = `  ${input}  `;
  const grams = new Set<string>();
  if (padded.length < 3) {
    grams.add(padded);
    return grams;
  }
  for (let i = 0; i <= padded.length - 3; i++) {
    grams.add(padded.slice(i, i + 3));
  }
  return grams;
}

export function computeTrigramDice(aRaw: string, bRaw: string): number {
  const a = normalizeComparableString(aRaw);
  const b = normalizeComparableString(bRaw);
  if (!a || !b) return 0;
  if (a === b) return 1;

  const gramsA = buildTrigrams(a);
  const gramsB = buildTrigrams(b);
  let intersection = 0;
  for (const gram of gramsA) {
    if (gramsB.has(gram)) intersection++;
  }
  return Number(((2 * intersection) / (gramsA.size + gramsB.size)).toFixed(4));
}

export function computeCandidateSimilarity(
  candidate: Pick<DuplicateCandidate, 'name' | 'tags'>,
  existing: Pick<DuplicateCorpusEntry, 'name' | 'tags'>,
): number {
  const nameScore = computeTrigramDice(candidate.name, existing.name);
  const candTagSet = new Set((candidate.tags ?? []).flatMap((t) => normalizeNameTokens(t)));
  const existTagSet = new Set(existing.tags.flatMap((t) => normalizeNameTokens(t)));

  let tagOverlapScore = 0;
  if (candTagSet.size >= 2 && existTagSet.size >= 2) {
    let shared = 0;
    for (const token of candTagSet) {
      if (existTagSet.has(token)) shared++;
    }
    tagOverlapScore = (2 * shared) / (candTagSet.size + existTagSet.size);
  }

  // Blend strongly toward name similarity; heavy tag overlap only boosts close names
  const blended = nameScore >= 0.5 ? Math.max(nameScore, nameScore * 0.7 + tagOverlapScore * 0.3) : nameScore;
  return Number(blended.toFixed(4));
}

export function checkAgainstCorpus(
  candidate: DuplicateCandidate,
  corpus: DuplicateCorpusEntry[],
  threshold = DUPLICATE_SIMILARITY_THRESHOLD,
): DuplicateCheckResult {
  const candidateSlug = toKebabSlug(candidate.slug || candidate.name);
  const candidateCanonicalUrl = candidate.sourceUrl ? canonicalizeUrl(candidate.sourceUrl) : null;

  let highestMatch: { entry: DuplicateCorpusEntry; score: number } | null = null;

  for (const entry of corpus) {
    const entrySlug = toKebabSlug(entry.slug || entry.name);
    if (candidateSlug && entrySlug && candidateSlug === entrySlug) {
      return {
        isDuplicate: true,
        matchType: 'slug',
        matchedSource: entry.source,
        matchedSlug: entry.slug,
        matchedName: entry.name,
        similarityScore: 1,
        reason: `Exact slug collision "${candidateSlug}" found in ${entry.source}.`,
      };
    }

    if (candidateCanonicalUrl && entry.sourceUrl) {
      const entryCanonicalUrl = canonicalizeUrl(entry.sourceUrl);
      if (candidateCanonicalUrl === entryCanonicalUrl) {
        return {
          isDuplicate: true,
          matchType: 'source-url',
          matchedSource: entry.source,
          matchedSlug: entry.slug,
          matchedName: entry.name,
          similarityScore: 1,
          reason: `Canonical source URL collision "${candidateCanonicalUrl}" found in ${entry.source}.`,
        };
      }
    }

    const score = computeCandidateSimilarity(candidate, entry);
    if (score >= threshold && (!highestMatch || score > highestMatch.score)) {
      highestMatch = { entry, score };
    }
  }

  if (highestMatch) {
    return {
      isDuplicate: true,
      matchType: 'similarity',
      matchedSource: highestMatch.entry.source,
      matchedSlug: highestMatch.entry.slug,
      matchedName: highestMatch.entry.name,
      similarityScore: highestMatch.score,
      reason: `Near-duplicate "${candidate.name}" matches "${highestMatch.entry.name}" (${highestMatch.entry.source}) with Dice similarity ${highestMatch.score} >= ${threshold}.`,
    };
  }

  return { isDuplicate: false };
}

function indexToCorpusEntries(
  index: RegistryIndex,
  source: 'local-index' | 'live-registry',
): DuplicateCorpusEntry[] {
  const entries: DuplicateCorpusEntry[] = [];
  for (const comp of index.components) {
    entries.push({
      source,
      slug: comp.slug,
      name: comp.displayName,
      tags: comp.tags,
      sourceUrl: comp.sourceUrl ?? null,
    });
  }
  for (const tpl of index.templates) {
    entries.push({
      source,
      slug: tpl.slug,
      name: tpl.displayName,
      tags: tpl.tags,
      sourceUrl: tpl.sourceUrl ?? null,
    });
  }
  return entries;
}

export interface LoadDuplicateCorpusOptions {
  repoRoot: string;
  liveRegistryUrl?: string;
  githubRepository?: string;
  githubToken?: string;
  fetchFn?: typeof fetch;
}

function parseMetaFromPrBody(body: string | null | undefined): {
  slug?: string;
  displayName?: string;
  sourceUrl?: string | null;
} | null {
  if (!body) return null;
  const match = body.match(/<!--\s*PIXEL_KIT_META\s+([\s\S]*?)\s*-->/);
  if (!match || !match[1]) return null;
  try {
    return JSON.parse(match[1]) as {
      slug?: string;
      displayName?: string;
      sourceUrl?: string | null;
    };
  } catch {
    return null;
  }
}

export async function loadDuplicateCorpus(
  options: LoadDuplicateCorpusOptions,
): Promise<DuplicateCorpusEntry[]> {
  const fetchFn = options.fetchFn ?? fetch;
  const corpus: DuplicateCorpusEntry[] = [];

  // 1. Local registry/index.json
  const localIndexPath = path.join(options.repoRoot, 'registry', 'index.json');
  const rawLocalIndex = readJsonFile<unknown>(localIndexPath, {
    schemaVersion: 1,
    updatedAt: new Date(0).toISOString(),
    components: [],
    templates: [],
  });
  const parsedLocal = RegistryIndexSchema.safeParse(rawLocalIndex);
  if (parsedLocal.success) {
    corpus.push(...indexToCorpusEntries(parsedLocal.data, 'local-index'));
  }

  // 2. Isolated registry/sources/*.json ledger markers (zero merge-conflict contention)
  const sourcesDir = path.join(options.repoRoot, 'registry', 'sources');
  if (fs.existsSync(sourcesDir)) {
    const markerFiles = fs
      .readdirSync(sourcesDir)
      .filter((name) => name.endsWith('.json'))
      .sort((a, b) => a.localeCompare(b));
    for (const fileName of markerFiles) {
      const markerPath = path.join(sourcesDir, fileName);
      try {
        const rawMarker = readJsonFile<unknown>(markerPath, null);
        const parsedMarker = ProcessedSourceEntrySchema.safeParse(rawMarker);
        if (!parsedMarker.success) {
          logger.warn(`Skipping invalid source marker "${fileName}".`);
          continue;
        }
        const item = parsedMarker.data;
        corpus.push({
          source: 'source-marker',
          slug: item.slug,
          name: item.name,
          tags: item.tags,
          sourceUrl: item.sourceUrl,
        });
      } catch (err) {
        logger.warn(`Failed to parse source marker "${fileName}"; continuing.`, err);
      }
    }
  }

  // 3. Aggregated registry/processed-sources.json (legacy / rebuilt ledger)
  const processedPath = path.join(options.repoRoot, 'registry', 'processed-sources.json');
  const rawProcessed = readJsonFile<unknown>(processedPath, {
    schemaVersion: 1,
    updatedAt: new Date(0).toISOString(),
    entries: [],
  });
  const parsedProcessed = ProcessedSourcesFileSchema.safeParse(rawProcessed);
  if (parsedProcessed.success) {
    for (const item of parsedProcessed.data.entries) {
      corpus.push({
        source: 'processed-sources',
        slug: item.slug,
        name: item.name,
        tags: item.tags,
        sourceUrl: item.sourceUrl,
      });
    }
  }

  // 4. Optional remote LIVE_REGISTRY_URL
  if (options.liveRegistryUrl) {
    try {
      const res = await fetchFn(options.liveRegistryUrl, {
        signal: AbortSignal.timeout(8_000),
      });
      if (res.ok) {
        const remoteJson = (await res.json()) as unknown;
        const parsedRemote = RegistryIndexSchema.safeParse(remoteJson);
        if (parsedRemote.success) {
          corpus.push(...indexToCorpusEntries(parsedRemote.data, 'live-registry'));
        }
      } else {
        logger.warn(`LIVE_REGISTRY_URL returned HTTP ${res.status}; continuing with local corpus.`);
      }
    } catch (err) {
      logger.warn(`Failed to fetch LIVE_REGISTRY_URL; continuing with local corpus.`, err);
    }
  }

  // 5. Open bot/* PRs via GitHub API
  if (options.githubRepository && options.githubToken) {
    try {
      const url = `https://api.github.com/repos/${options.githubRepository}/pulls?state=open&per_page=100`;
      const res = await fetchFn(url, {
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${options.githubToken}`,
          'User-Agent': 'pixel-kit-factory/1.0',
        },
        signal: AbortSignal.timeout(8_000),
      });
      if (res.ok) {
        const pulls = (await res.json()) as Array<{
          title?: string;
          body?: string | null;
          head?: { ref?: string };
        }>;
        for (const pr of pulls) {
          const ref = pr.head?.ref ?? '';
          if (!ref.startsWith('bot/')) continue;
          const meta = parseMetaFromPrBody(pr.body);
          const derivedSlug = ref.replace(/^bot\/(?:component|template)-/, '');
          corpus.push({
            source: 'open-pr',
            slug: meta?.slug || derivedSlug,
            name: meta?.displayName || pr.title || derivedSlug,
            tags: [],
            sourceUrl: meta?.sourceUrl ?? null,
          });
        }
      } else {
        logger.warn(`GitHub open PR check returned HTTP ${res.status}; continuing.`);
      }
    } catch (err) {
      logger.warn('Failed to fetch open bot/* PRs; continuing.', err);
    }
  }

  return corpus;
}

export async function checkDuplicate(
  candidate: DuplicateCandidate,
  options: LoadDuplicateCorpusOptions,
): Promise<DuplicateCheckResult> {
  const corpus = await loadDuplicateCorpus(options);
  return checkAgainstCorpus(candidate, corpus);
}
