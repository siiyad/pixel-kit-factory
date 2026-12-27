import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  ComponentCorePayloadSchema,
  ComponentMetaSchema,
  ComponentVariantsPayloadSchema,
  LlmRouter,
  appendProcessedSource,
  canonicalizeUrl,
  checkDuplicate,
  computeDirectoryKB,
  copyPreviewScreenshots,
  createLogger,
  ensureTrailingNewline,
  evaluateComponentWithVision,
  extractVisualInspirationMetrics,
  loadRuntimeConfig,
  normalizeOwnerRepo,
  parseCanonicalRepoPath,
  publishDraftPr,
  runComponentPlaywrightGate,
  runStep1StaticGate,
  toKebabSlug,
  toPascalCase,
  verifyRepoLicense,
  writeFileAtomic,
  writeJsonAtomic,
  type AllowedLicense,
  type ComponentCategory,
  type ComponentCorePayload,
  type ComponentVariantsPayload,
  type RuntimeConfig,
} from '../shared/index.js';
import {
  COMPONENT_ARCHITECT_SYSTEM,
  buildCreateComponentPrompt,
  buildMitAuditPrompt,
  buildRepairComponentPrompt,
  buildVariantConversionPrompt,
} from './prompts.js';
import { getOfflineShaderFixture } from './offline-fixtures.js';

const logger = createLogger('component-bot');

export interface ComponentBotJob {
  mode: 'mit' | 'create' | 'offline-smoke';
  category: ComponentCategory;
  repo?: string;
  filePath?: string;
  customName?: string;
  concept?: string;
  refUrl?: string;
  tags?: string[];
  noPush?: boolean;
  config?: RuntimeConfig;
  router?: LlmRouter;
  repoRoot: string;
}

export interface ComponentBotOutcome {
  status: 'published' | 'dry-run' | 'skipped-duplicate' | 'rejected-license' | 'discarded-quality';
  slug: string;
  displayName: string;
  reason?: string;
  prUrl?: string;
  draftFilePath?: string;
  visionScore?: number;
}

async function fetchGitHubFileRaw(repo: string, filePath: string, githubToken?: string): Promise<string> {
  const ownerRepo = normalizeOwnerRepo(repo);
  const cleanPath = filePath.replace(/^\/+/, '');
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github.raw+json',
    'User-Agent': 'pixel-kit-factory/1.0',
  };
  if (githubToken) {
    headers.Authorization = `Bearer ${githubToken}`;
  }

  const res = await fetch(`https://api.github.com/repos/${ownerRepo}/contents/${cleanPath}`, {
    headers,
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch ${ownerRepo}/${cleanPath} (HTTP ${res.status}).`);
  }
  return res.text();
}

function writeComponentArtifacts(params: {
  componentDir: string;
  pascalName: string;
  core: ComponentCorePayload;
  variants: ComponentVariantsPayload;
  category: ComponentCategory;
  license: AllowedLicense;
  sourceUrl: string | null;
  attribution: {
    repo: string;
    path?: string;
    license: AllowedLicense;
    licenseUrl?: string;
    notice?: string;
  } | null;
}): number {
  const { componentDir, pascalName, core, variants } = params;
  fs.mkdirSync(path.join(componentDir, 'TS-TW'), { recursive: true });
  fs.mkdirSync(path.join(componentDir, 'JS-TW'), { recursive: true });
  fs.mkdirSync(path.join(componentDir, 'TS-CSS'), { recursive: true });
  fs.mkdirSync(path.join(componentDir, 'JS-CSS'), { recursive: true });

  writeFileAtomic(path.join(componentDir, 'TS-TW', `${pascalName}.tsx`), ensureTrailingNewline(core.tsTwCode));
  writeFileAtomic(path.join(componentDir, 'JS-TW', `${pascalName}.jsx`), ensureTrailingNewline(variants.jsTwCode));
  writeFileAtomic(path.join(componentDir, 'TS-CSS', `${pascalName}.tsx`), ensureTrailingNewline(variants.tsCssCode));
  writeFileAtomic(path.join(componentDir, 'TS-CSS', `${pascalName}.css`), ensureTrailingNewline(variants.tsCssStyles));
  writeFileAtomic(path.join(componentDir, 'JS-CSS', `${pascalName}.jsx`), ensureTrailingNewline(variants.jsCssCode));
  writeFileAtomic(path.join(componentDir, 'JS-CSS', `${pascalName}.css`), ensureTrailingNewline(variants.jsCssStyles));
  writeFileAtomic(path.join(componentDir, 'demo.tsx'), ensureTrailingNewline(core.demoCode));
  writeFileAtomic(path.join(componentDir, 'prompt.md'), ensureTrailingNewline(core.promptMd));

  const bundleKB = computeDirectoryKB(path.join(componentDir, 'TS-TW'));
  const meta = ComponentMetaSchema.parse({
    slug: toKebabSlug(core.slug),
    displayName: core.displayName,
    category: params.category,
    description: core.description,
    tags: core.tags,
    dependencies: core.dependencies,
    license: params.license,
    attribution: params.attribution,
    sourceUrl: params.sourceUrl,
    propsSchema: core.propsSchema,
    bundleKB,
    createdAt: new Date().toISOString(),
  });
  writeJsonAtomic(path.join(componentDir, 'meta.json'), meta);
  return bundleKB;
}

export async function runComponentJob(job: ComponentBotJob): Promise<ComponentBotOutcome> {
  const config = job.config ?? loadRuntimeConfig();
  const router = job.router ?? new LlmRouter({ config });

  // 1. Offline smoke path — uses flagship original fixture, still runs real Step 1 + real Step 2 Playwright!
  if (job.mode === 'offline-smoke') {
    const fixture = getOfflineShaderFixture();
    const componentDir = path.join(job.repoRoot, 'registry', 'components', fixture.category, fixture.pascalName);
    const core: ComponentCorePayload = {
      slug: fixture.slug,
      displayName: fixture.meta.displayName,
      description: fixture.meta.description,
      tags: fixture.meta.tags,
      dependencies: fixture.meta.dependencies,
      tsTwCode: fixture.tsTw,
      demoCode: fixture.demo,
      propsSchema: fixture.meta.propsSchema,
      promptMd: fixture.promptMd,
    };
    const variants: ComponentVariantsPayload = {
      jsTwCode: fixture.jsTw,
      tsCssCode: fixture.tsCss,
      tsCssStyles: fixture.tsCssStyles,
      jsCssCode: fixture.jsCss,
      jsCssStyles: fixture.jsCssStyles,
    };

    const bundleKB = writeComponentArtifacts({
      componentDir,
      pascalName: fixture.pascalName,
      core,
      variants,
      category: fixture.category,
      license: 'MIT',
      sourceUrl: null,
      attribution: null,
    });

    const step1 = runStep1StaticGate({
      repoRoot: job.repoRoot,
      targetType: 'component',
      targetDir: componentDir,
      eslintTargets: [`registry/components/${fixture.category}/${fixture.pascalName}`],
      componentSpec: { pascalName: fixture.pascalName, category: fixture.category },
    });
    if (!step1.passed) {
      throw new Error(`Offline smoke Step 1 failed:\n${step1.errors.join('\n')}`);
    }

    const previewTmpDir = path.join(job.repoRoot, '.tmp', 'verify', fixture.slug);
    const step2 = await runComponentPlaywrightGate({
      repoRoot: job.repoRoot,
      category: fixture.category,
      slug: fixture.slug,
      outputDir: previewTmpDir,
    });
    if (!step2.passed) {
      throw new Error(`Offline smoke Step 2 Playwright failed:\n${step2.errors.join('\n')}`);
    }

    const previews = copyPreviewScreenshots({
      repoRoot: job.repoRoot,
      slug: fixture.slug,
      sourceFiles: [step2.screenshots.t100, step2.screenshots.t900, step2.screenshots.hover],
    });
    runSyncSandbox(job.repoRoot);
    appendProcessedSource(job.repoRoot, {
      slug: fixture.slug,
      name: fixture.meta.displayName,
      type: 'component',
      category: fixture.category,
      tags: fixture.meta.tags,
      sourceUrl: null,
      repo: null,
      path: null,
      status: 'approved',
      reason: 'Offline smoke verified (Steps 1 & 2 passed; Step 3 requires GEMINI_API_KEY).',
      processedAt: new Date().toISOString(),
    });

    logger.info('Offline smoke component verified cleanly.', {
      slug: fixture.slug,
      bundleKB,
      metrics: step2.metrics,
      previews,
    });
    return {
      status: 'dry-run',
      slug: fixture.slug,
      displayName: fixture.meta.displayName,
      reason: `Steps 1 & 2 passed (variance ${step2.metrics.variancePercent}%, t100->t900 ${step2.metrics.t100ToT900DiffPercent}%, t900->hover ${step2.metrics.t900ToHoverDiffPercent}%). Step 3 Vision requires GEMINI_API_KEY.`,
    };
  }

  // 2. Live modes require explicit candidate info & duplicate check FIRST (zero wasted LLM calls)
  const sourceUrl =
    job.mode === 'mit' && job.repo
      ? parseCanonicalRepoPath(job.repo, job.filePath)
      : job.refUrl
        ? canonicalizeUrl(job.refUrl)
        : null;
  const candidateName =
    job.customName ||
    (job.mode === 'mit' && job.filePath
      ? path.basename(job.filePath, path.extname(job.filePath))
      : job.concept?.split(/[.,;]/)[0]?.slice(0, 40) || 'GeneratedComponent');
  const candidateSlug = toKebabSlug(candidateName);

  const dupResult = await checkDuplicate(
    {
      slug: candidateSlug,
      name: candidateName,
      type: 'component',
      category: job.category,
      tags: job.tags ?? [],
      sourceUrl,
    },
    {
      repoRoot: job.repoRoot,
      liveRegistryUrl: config.liveRegistryUrl,
      githubRepository: config.githubRepository,
      githubToken: config.githubToken,
    },
  );
  if (dupResult.isDuplicate) {
    logger.warn(`Skipping duplicate component candidate: ${dupResult.reason}`);
    return {
      status: 'skipped-duplicate',
      slug: candidateSlug,
      displayName: candidateName,
      reason: dupResult.reason,
    };
  }

  // 3. License check (mit mode) or SSRF-safe ref metadata (create mode)
  let verifiedLicense: AllowedLicense = 'MIT';
  let attribution: {
    repo: string;
    path?: string;
    license: AllowedLicense;
    licenseUrl?: string;
    notice?: string;
  } | null = null;
  let core: ComponentCorePayload;

  if (job.mode === 'mit') {
    if (!job.repo || !job.filePath) {
      throw new Error('MIT mode requires both --repo <owner/repo> and --path <file>.');
    }
    const licenseRes = await verifyRepoLicense(job.repo, { githubToken: config.githubToken });
    if (!licenseRes.allowed || !licenseRes.license) {
      appendProcessedSource(job.repoRoot, {
        slug: candidateSlug,
        name: candidateName,
        type: 'component',
        category: job.category,
        tags: job.tags ?? [],
        sourceUrl,
        repo: job.repo,
        path: job.filePath,
        status: 'rejected-license',
        reason: licenseRes.reason,
        processedAt: new Date().toISOString(),
      });
      return {
        status: 'rejected-license',
        slug: candidateSlug,
        displayName: candidateName,
        reason: licenseRes.reason,
      };
    }
    verifiedLicense = licenseRes.license;
    attribution = {
      repo: normalizeOwnerRepo(job.repo),
      path: job.filePath,
      license: verifiedLicense,
      licenseUrl: licenseRes.licenseUrl,
      notice: licenseRes.attributionNotice,
    };

    const rawSource = await fetchGitHubFileRaw(job.repo, job.filePath, config.githubToken);
    const res = await router.generateJson(
      {
        systemPrompt: COMPONENT_ARCHITECT_SYSTEM,
        userPrompt: buildMitAuditPrompt({
          category: job.category,
          repo: job.repo,
          filePath: job.filePath,
          license: verifiedLicense,
          customName: job.customName,
          rawSource,
        }),
        reasoningEffort: 'high',
        maxTokens: 6000,
      },
      ComponentCorePayloadSchema,
    );
    core = res.data;
  } else {
    if (!job.concept) {
      throw new Error('Create mode requires --concept "<detailed concept>".');
    }
    const refMetrics = job.refUrl
      ? await extractVisualInspirationMetrics(job.refUrl).catch((err) => {
          logger.warn('Could not read --ref metadata; continuing from scratch.', err);
          return null;
        })
      : null;

    const res = await router.generateJson(
      {
        systemPrompt: COMPONENT_ARCHITECT_SYSTEM,
        userPrompt: buildCreateComponentPrompt({
          category: job.category,
          concept: job.concept,
          suggestedName: job.customName,
          refMetrics,
        }),
        reasoningEffort: 'high',
        maxTokens: 6000,
      },
      ComponentCorePayloadSchema,
    );
    core = res.data;
  }

  const pascalName = toPascalCase(job.customName || core.displayName);
  const slug = toKebabSlug(core.slug || pascalName);
  core = { ...core, slug };

  const componentDir = path.join(job.repoRoot, 'registry', 'components', job.category, pascalName);
  const previewTmpDir = path.join(job.repoRoot, '.tmp', 'verify', slug);

  let repairPasses = 0;
  let lastStep1Notes: string[] = [];
  let lastStep2Metrics: {
    variancePercent: number;
    t100ToT900DiffPercent: number;
    t900ToHoverDiffPercent: number;
    desktopOverflowPx: number;
    mobileOverflowPx: number;
  } | null = null;
  let lastVisionVerdict: Awaited<ReturnType<typeof evaluateComponentWithVision>> | null = null;
  let bundleKB = 0;

  // 4. Variant conversion + 3-Step Verification Gate with up to MAX_RETRIES_PER_ITEM repairs
  for (let attempt = 0; attempt <= config.maxRetriesPerItem; attempt++) {
    const variantsRes = await router.generateJson(
      {
        systemPrompt: COMPONENT_ARCHITECT_SYSTEM,
        userPrompt: buildVariantConversionPrompt({
          displayName: pascalName,
          category: job.category,
          tsTwCode: core.tsTwCode,
        }),
        reasoningEffort: 'medium',
        maxTokens: 6000,
      },
      ComponentVariantsPayloadSchema,
    );

    bundleKB = writeComponentArtifacts({
      componentDir,
      pascalName,
      core,
      variants: variantsRes.data,
      category: job.category,
      license: verifiedLicense,
      sourceUrl,
      attribution,
    });

    const step1 = runStep1StaticGate({
      repoRoot: job.repoRoot,
      targetType: 'component',
      targetDir: componentDir,
      eslintTargets: [`registry/components/${job.category}/${pascalName}`],
      componentSpec: { pascalName, category: job.category },
    });
    lastStep1Notes = step1.notes;

    if (!step1.passed) {
      logger.warn(`Step 1 failed (attempt ${attempt + 1})`, step1.errors);
      if (attempt >= config.maxRetriesPerItem) {
        fs.rmSync(componentDir, { recursive: true, force: true });
        return discardCandidate(job, slug, core.displayName, sourceUrl, `Step 1 failed: ${step1.errors.join('; ')}`);
      }
      repairPasses++;
      const repair = await router.generateJson(
        {
          systemPrompt: COMPONENT_ARCHITECT_SYSTEM,
          userPrompt: buildRepairComponentPrompt({
            displayName: pascalName,
            category: job.category,
            tsTwCode: core.tsTwCode,
            demoCode: core.demoCode,
            propsSchemaJson: JSON.stringify(core.propsSchema),
            defectReport: step1.errors.join('\n'),
            fixInstructions: 'Fix every static/hygiene/TypeScript/ESLint/build error listed above.',
          }),
          reasoningEffort: 'medium',
          maxTokens: 12000,
        },
        ComponentCorePayloadSchema,
      );
      core = { ...repair.data, slug };
      continue;
    }

    const step2 = await runComponentPlaywrightGate({
      repoRoot: job.repoRoot,
      category: job.category,
      slug,
      outputDir: previewTmpDir,
    });
    lastStep2Metrics = step2.metrics;

    if (!step2.passed) {
      logger.warn(`Step 2 Playwright failed (attempt ${attempt + 1})`, step2.errors);
      if (attempt >= config.maxRetriesPerItem) {
        fs.rmSync(componentDir, { recursive: true, force: true });
        return discardCandidate(job, slug, core.displayName, sourceUrl, `Step 2 failed: ${step2.errors.join('; ')}`);
      }
      repairPasses++;
      const repair = await router.generateJson(
        {
          systemPrompt: COMPONENT_ARCHITECT_SYSTEM,
          userPrompt: buildRepairComponentPrompt({
            displayName: pascalName,
            category: job.category,
            tsTwCode: core.tsTwCode,
            demoCode: core.demoCode,
            propsSchemaJson: JSON.stringify(core.propsSchema),
            defectReport: step2.errors.join('\n'),
            fixInstructions:
              'Fix runtime errors, ensure visible non-blank rendering on #060010, and ensure strong continuous motion + pointer hover response.',
          }),
          reasoningEffort: 'medium',
          maxTokens: 12000,
        },
        ComponentCorePayloadSchema,
      );
      core = { ...repair.data, slug };
      continue;
    }

    if (!config.geminiApiKey && !config.nvidiaApiKey) {
      fs.rmSync(componentDir, { recursive: true, force: true });
      throw new Error('GEMINI_API_KEY or NVIDIA_API_KEY is required for Step 3 independent Vision Critique.');
    }

    const verdict = await evaluateComponentWithVision({
      router,
      slug,
      displayName: core.displayName,
      category: job.category,
      description: core.description,
      screenshots: step2.screenshots,
      pixelDiffMetrics: {
        variancePercent: step2.metrics.variancePercent,
        t100ToT900DiffPercent: step2.metrics.t100ToT900DiffPercent,
        t900ToHoverDiffPercent: step2.metrics.t900ToHoverDiffPercent,
      },
    });
    lastVisionVerdict = verdict;

    if (verdict.pass) {
      break;
    }

    if (attempt >= config.maxRetriesPerItem) {
      fs.rmSync(componentDir, { recursive: true, force: true });
      return discardCandidate(
        job,
        slug,
        core.displayName,
        sourceUrl,
        `Vision score ${verdict.overallScore}/10 < 8 after ${repairPasses} repair pass(es). Defects: ${verdict.defects.join('; ')}`,
      );
    }

    repairPasses++;
    const repair = await router.generateJson(
      {
        systemPrompt: COMPONENT_ARCHITECT_SYSTEM,
        userPrompt: buildRepairComponentPrompt({
          displayName: pascalName,
          category: job.category,
          tsTwCode: core.tsTwCode,
          demoCode: core.demoCode,
          propsSchemaJson: JSON.stringify(core.propsSchema),
          defectReport: verdict.defects.join('\n'),
          fixInstructions: verdict.concreteFixInstructions,
        }),
        reasoningEffort: 'medium',
        maxTokens: 6000,
      },
      ComponentCorePayloadSchema,
    );
    core = { ...repair.data, slug };
  }

  if (!lastVisionVerdict || !lastVisionVerdict.pass || !lastStep2Metrics) {
    fs.rmSync(componentDir, { recursive: true, force: true });
    return discardCandidate(job, slug, core.displayName, sourceUrl, 'Verification loop ended without a passing verdict.');
  }

  // 5. Publish verified Draft PR
  const previews = copyPreviewScreenshots({
    repoRoot: job.repoRoot,
    slug,
    sourceFiles: [
      path.join(previewTmpDir, 't100.png'),
      path.join(previewTmpDir, 't900.png'),
      path.join(previewTmpDir, 'hover.png'),
    ],
  });
  runSyncSandbox(job.repoRoot);

  appendProcessedSource(job.repoRoot, {
    slug,
    name: core.displayName,
    type: 'component',
    category: job.category,
    tags: core.tags,
    sourceUrl,
    repo: job.repo ?? null,
    path: job.filePath ?? null,
    status: 'pr-opened',
    processedAt: new Date().toISOString(),
  });

  const branch = `bot/component-${slug}`;
  const prResult = await publishDraftPr({
    repoRoot: job.repoRoot,
    githubRepository: config.githubRepository,
    githubToken: config.githubToken,
    noPush: job.noPush,
    stagePaths: [
      `registry/components/${job.category}/${pascalName}`,
      `registry/previews/${slug}`,
      'registry/index.json',
      'registry/processed-sources.json',
      'sandbox/src/generated/registry.ts',
    ],
    summary: core.description,
    meta: {
      schemaVersion: 1,
      slug,
      displayName: core.displayName,
      type: 'component',
      category: job.category,
      license: verifiedLicense,
      origin: job.mode === 'mit' ? 'mit-import' : 'original-create',
      sourceUrl,
      verification: {
        step1StaticPass: true,
        step1Notes: lastStep1Notes,
        step2PlaywrightPass: true,
        step2PixelDiff: {
          variancePercent: lastStep2Metrics.variancePercent,
          t100ToT900DiffPercent: lastStep2Metrics.t100ToT900DiffPercent,
          t900ToHoverDiffPercent: lastStep2Metrics.t900ToHoverDiffPercent,
          desktopOverflowPx: lastStep2Metrics.desktopOverflowPx,
          mobileOverflowPx: lastStep2Metrics.mobileOverflowPx,
        },
        step3VisionScore: lastVisionVerdict.overallScore,
        step3Subscores: lastVisionVerdict.subscores,
        repairPasses,
      },
      dependencies: core.dependencies,
      bundleKB,
      screenshots: previews,
      branch,
      createdAt: new Date().toISOString(),
    },
  });

  return {
    status: prResult.published ? 'published' : 'dry-run',
    slug,
    displayName: core.displayName,
    prUrl: prResult.prUrl,
    draftFilePath: prResult.draftFilePath,
    visionScore: lastVisionVerdict.overallScore,
  };
}

function runSyncSandbox(repoRoot: string): void {
  spawnSync(process.execPath, ['scripts/sync-sandbox.mjs'], {
    cwd: repoRoot,
    encoding: 'utf8',
  });
}

function discardCandidate(
  job: ComponentBotJob,
  slug: string,
  displayName: string,
  sourceUrl: string | null,
  reason: string,
): ComponentBotOutcome {
  logger.warn(`DISCARDING component "${slug}": ${reason}`);
  appendProcessedSource(job.repoRoot, {
    slug,
    name: displayName,
    type: 'component',
    category: job.category,
    tags: job.tags ?? [],
    sourceUrl,
    repo: job.repo ?? null,
    path: job.filePath ?? null,
    status: 'discarded-quality',
    reason,
    processedAt: new Date().toISOString(),
  });
  return { status: 'discarded-quality', slug, displayName, reason };
}
