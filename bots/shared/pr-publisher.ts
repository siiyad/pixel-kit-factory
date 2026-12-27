import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import {
  PixelKitPrMetaSchema,
  ProcessedSourcesFileSchema,
  type PixelKitPrMeta,
  type ProcessedSourceEntry,
} from './schemas.js';
import { readJsonFile, writeFileAtomic, writeJsonAtomic } from './pipeline-helpers.js';
import { createLogger } from './logger.js';

const logger = createLogger('pr-publisher');

export const MAX_PREVIEW_WIDTH_PX = 1200;
export const PREVIEW_WEBP_QUALITY = 82;

export async function copyPreviewScreenshots(params: {
  repoRoot: string;
  slug: string;
  sourceFiles: string[];
  maxWidthPx?: number;
  quality?: number;
}): Promise<string[]> {
  const targetDir = path.join(params.repoRoot, 'registry', 'previews', params.slug);
  fs.mkdirSync(targetDir, { recursive: true });
  const maxWidth = params.maxWidthPx ?? MAX_PREVIEW_WIDTH_PX;
  const quality = params.quality ?? PREVIEW_WEBP_QUALITY;
  const relativePaths: string[] = [];

  for (const src of params.sourceFiles) {
    if (!fs.existsSync(src)) continue;
    const stem = path.basename(src, path.extname(src));
    const webpName = `${stem}.webp`;
    const dest = path.join(targetDir, webpName);
    await sharp(src)
      .resize({ width: maxWidth, withoutEnlargement: true })
      .webp({ quality })
      .toFile(dest);
    relativePaths.push(`registry/previews/${params.slug}/${webpName}`);
  }
  return relativePaths;
}

export function appendProcessedSource(repoRoot: string, entry: ProcessedSourceEntry): void {
  const filePath = path.join(repoRoot, 'registry', 'processed-sources.json');
  const existing = readJsonFile<unknown>(filePath, {
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
    entries: [],
  });
  const parsed = ProcessedSourcesFileSchema.parse(existing);
  const filtered = parsed.entries.filter(
    (item) => !(item.slug === entry.slug && item.type === entry.type),
  );
  filtered.push(entry);
  writeJsonAtomic(filePath, {
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
    entries: filtered,
  });
}

export function buildPrBody(meta: PixelKitPrMeta, summary: string, githubRepository?: string): string {
  const validated = PixelKitPrMetaSchema.parse(meta);
  const metaJson = JSON.stringify(validated, null, 2);

  const screenshotSection = validated.screenshots
    .map((relPath) => {
      if (githubRepository) {
        const rawUrl = `https://raw.githubusercontent.com/${githubRepository}/${validated.branch}/${relPath}`;
        return `#### \`${path.basename(relPath)}\`\n![${path.basename(relPath)}](${rawUrl})`;
      }
      return `- \`${relPath}\``;
    })
    .join('\n\n');

  const diffLines: string[] = [];
  const d = validated.verification.step2PixelDiff;
  if (d.variancePercent !== undefined) diffLines.push(`- Variance: **${d.variancePercent}%**`);
  if (d.t100ToT900DiffPercent !== undefined) diffLines.push(`- Motion \`t100 -> t900\`: **${d.t100ToT900DiffPercent}%**`);
  if (d.t900ToHoverDiffPercent !== undefined) diffLines.push(`- Interaction \`t900 -> hover\`: **${d.t900ToHoverDiffPercent}%**`);
  if (d.propChangeDiffPercent !== undefined) diffLines.push(`- Props slider delta: **${d.propChangeDiffPercent}%**`);
  if (d.desktopOverflowPx !== undefined) diffLines.push(`- Desktop overflow: **${d.desktopOverflowPx}px**`);
  if (d.mobileOverflowPx !== undefined) diffLines.push(`- Mobile overflow: **${d.mobileOverflowPx}px**`);

  return `## ${validated.displayName} (\`${validated.type}/${validated.category}\`)

${summary}

### Verification Gate Summary
- **License / Origin:** \`${validated.license}\` (${validated.origin})${validated.sourceUrl ? ` — ${validated.sourceUrl}` : ''}
- **Step 1 (Static / Build / Hygiene):** ${validated.verification.step1StaticPass ? 'PASS' : 'FAIL'}
- **Step 2 (Playwright Runtime):** ${validated.verification.step2PlaywrightPass ? 'PASS' : 'FAIL'}
${diffLines.join('\n')}
- **Step 3 (Gemini Vision Judge):** **${validated.verification.step3VisionScore}/10** (Craft ${validated.verification.step3Subscores.visualCraft}, Motion ${validated.verification.step3Subscores.motionInteractivity}, Contrast ${validated.verification.step3Subscores.typographyContrast}, Layout ${validated.verification.step3Subscores.responsivenessLayout})
- **Repair Passes:** ${validated.verification.repairPasses}
- **Bundle Size:** ${validated.bundleKB.toFixed(2)} KB
- **Dependencies:** ${validated.dependencies.length > 0 ? validated.dependencies.map((dep) => `\`${dep}\``).join(', ') : '_none_'}

### Verified Playwright Previews
${screenshotSection || '_No screenshots recorded._'}

<!-- PIXEL_KIT_META
${metaJson}
-->
`;
}

function runGit(args: string[], cwd: string): { ok: boolean; output: string } {
  const res = spawnSync('git', args, { cwd, encoding: 'utf8' });
  return {
    ok: res.status === 0,
    output: `${res.stdout ?? ''}\n${res.stderr ?? ''}`.trim(),
  };
}

export interface PublishDraftPrOptions {
  repoRoot: string;
  meta: PixelKitPrMeta;
  summary: string;
  stagePaths: string[];
  labels?: string[];
  githubRepository?: string;
  githubToken?: string;
  baseBranch?: string;
  noPush?: boolean;
  fetchFn?: typeof fetch;
}

export interface PublishDraftPrResult {
  published: boolean;
  mode: 'github-draft-pr' | 'local-dry-run';
  branch: string;
  prUrl?: string;
  draftFilePath?: string;
}

export async function publishDraftPr(options: PublishDraftPrOptions): Promise<PublishDraftPrResult> {
  const validated = PixelKitPrMetaSchema.parse(options.meta);
  const body = buildPrBody(validated, options.summary, options.githubRepository);
  const title = `feat(${validated.type}): add ${validated.displayName} [${validated.category}]`;

  if (options.noPush || !options.githubToken || !options.githubRepository) {
    const draftPath = path.join(options.repoRoot, '.tmp', 'pr-drafts', `${validated.slug}.md`);
    writeFileAtomic(draftPath, `# ${title}\n\nBranch: \`${validated.branch}\`\n\n${body}`);
    logger.info(
      `Saved local Draft PR manifest (no push): ${path.relative(options.repoRoot, draftPath)}`,
    );
    return {
      published: false,
      mode: 'local-dry-run',
      branch: validated.branch,
      draftFilePath: draftPath,
    };
  }

  const baseBranch = options.baseBranch ?? 'main';
  const createBranch = runGit(['checkout', '-B', validated.branch], options.repoRoot);
  if (!createBranch.ok) {
    throw new Error(`git checkout -B ${validated.branch} failed: ${createBranch.output}`);
  }

  const addRes = runGit(['add', ...options.stagePaths], options.repoRoot);
  if (!addRes.ok) {
    throw new Error(`git add failed: ${addRes.output}`);
  }

  const commitRes = runGit(['commit', '-m', title], options.repoRoot);
  if (!commitRes.ok) {
    throw new Error(`git commit failed: ${commitRes.output}`);
  }

  const pushRes = runGit(['push', '--force-with-lease', '-u', 'origin', validated.branch], options.repoRoot);
  if (!pushRes.ok) {
    throw new Error(`git push failed: ${pushRes.output}`);
  }

  const fetchFn = options.fetchFn ?? fetch;
  const prResponse = await fetchFn(`https://api.github.com/repos/${options.githubRepository}/pulls`, {
    method: 'POST',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${options.githubToken}`,
      'Content-Type': 'application/json',
      'User-Agent': 'pixel-kit-factory/1.0',
    },
    body: JSON.stringify({
      title,
      head: validated.branch,
      base: baseBranch,
      body,
      draft: true,
    }),
  });

  if (!prResponse.ok) {
    const errBody = (await prResponse.text()).slice(0, 500);
    throw new Error(`GitHub Draft PR creation failed (HTTP ${prResponse.status}): ${errBody}`);
  }

  const prData = (await prResponse.json()) as { html_url?: string; number?: number };

  if (options.labels && options.labels.length > 0 && prData.number) {
    await fetchFn(`https://api.github.com/repos/${options.githubRepository}/issues/${prData.number}/labels`, {
      method: 'POST',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${options.githubToken}`,
        'Content-Type': 'application/json',
        'User-Agent': 'pixel-kit-factory/1.0',
      },
      body: JSON.stringify({ labels: options.labels }),
    }).catch((err) => {
      logger.warn(`Failed to apply PR labels (${options.labels?.join(', ')}):`, err);
    });
  }

  logger.info(`Opened Draft PR: ${prData.html_url ?? validated.branch}`);
  return {
    published: true,
    mode: 'github-draft-pr',
    branch: validated.branch,
    prUrl: prData.html_url,
  };
}
