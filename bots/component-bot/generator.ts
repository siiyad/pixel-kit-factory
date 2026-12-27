import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  ComponentMetaSchema,
  ComponentPass1PayloadSchema,
  ComponentPass2PayloadSchema,
  LlmRouter,
  VISION_PASS_THRESHOLD,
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
  validateAndFixLucideImports,
  validateStudioName,
  verifyRepoLicense,
  writeFileAtomic,
  writeJsonAtomic,
  type AllowedLicense,
  type ComponentCategory,
  type ComponentPass1Payload,
  type ComponentPass2Payload,
  type RuntimeConfig,
  type VisionVerdict,
} from '../shared/index.js';
import {
  COMPONENT_ARCHITECT_SYSTEM,
  buildPass1CreatePrompt,
  buildPass1MitAuditPrompt,
  buildPass1RepairPrompt,
  buildPass2PackagingPrompt,
} from './prompts.js';
import { getOfflineShaderFixture } from './offline-fixtures.js';

const logger = createLogger('component-bot');

export const PASS1_MAX_TOKENS = 4096;
export const PASS2_MAX_TOKENS = 8192;

export interface ComponentBotJob {
  mode: 'mit' | 'create' | 'offline-smoke';
  category: ComponentCategory;
  repo?: string;
  filePath?: string;
  customName?: string;
  concept?: string;
  refUrl?: string;
  tags?: string[];
  prLabels?: string[];
  noPush?: boolean;
  config?: RuntimeConfig;
  router?: LlmRouter;
  repoRoot: string;
}

export interface ComponentBotOutcome {
  status: 'published' | 'dry-run' | 'skipped-duplicate' | 'rejected-license' | 'rejected-name' | 'discarded-quality';
  slug: string;
  displayName: string;
  license?: AllowedLicense;
  origin?: 'mit-import' | 'original-create' | 'offline-smoke';
  pass1Providers?: string[];
  pass2Providers?: string[];
  step1Passed?: boolean;
  step2Passed?: boolean;
  repairPasses?: number;
  reason?: string;
  prUrl?: string;
  draftFilePath?: string;
  visionScore?: number;
  pass1Passed?: boolean;
  pass2Completed?: boolean;
}

/**
 * Deterministically rewrites common hallucinated relative import paths in `demo.tsx`
 * (e.g., `./DriftMarquee`, `./bento-layout`, `../TS-TW/DriftMarquee`) to `./TS-TW/<pascalName>`.
 */
export function normalizeComponentDemoImport(demoCode: string, pascalName: string): string {
  const slug = toKebabSlug(pascalName);
  const expected = `./TS-TW/${pascalName}`;
  const candidateTargets = new Set([
    `./${pascalName}`,
    `./${pascalName}.tsx`,
    `./${pascalName}.ts`,
    `./${slug}`,
    `./${slug}.tsx`,
    `./${slug}.ts`,
    `./${pascalName.toLowerCase()}`,
    `./${pascalName.toLowerCase()}.tsx`,
    `./TS-TW/${pascalName}.tsx`,
    `./TS-TW/${slug}`,
    `./TS-TW/${slug}.tsx`,
    `../TS-TW/${pascalName}`,
    `../TS-TW/${pascalName}.tsx`,
    `./components/${pascalName}`,
    `./components/${slug}`,
  ]);
  const lowerTargets = new Set([...candidateTargets].map((t) => t.toLowerCase()));

  return demoCode.replace(
    /(from\s*)(['"])(\.[^'"]+)\2/g,
    (fullMatch, prefix: string, quote: string, spec: string) => {
      if (spec === expected) return fullMatch;
      if (lowerTargets.has(spec.toLowerCase())) {
        return `${prefix}${quote}${expected}${quote}`;
      }
      return fullMatch;
    },
  );
}

/**
 * Pure testable orchestrator enforcing strict 2-pass execution order:
 * Pass 2 (packaging variants + A-to-Z prompt.md) NEVER runs unless Pass 1
 * passes Step 1 (static/tsc/eslint/build), Step 2 (Playwright + slider proof),
 * and Step 3 (Vision >= 8.5/10).
 */
export async function executeTwoPassComponentFlow<TCore, TPack>(params: {
  maxRetries: number;
  initialCore: TCore;
  runPass1Checks: (core: TCore, attempt: number) => Promise<
    | { ok: true }
    | { ok: false; stage: 'step1' | 'step2' | 'step3'; reason: string; fixInstructions: string }
  >;
  repairCore: (core: TCore, reason: string, fixInstructions: string) => Promise<TCore>;
  runPass2Package: (verifiedCore: TCore) => Promise<TPack>;
  verifyPass2: (core: TCore, packaged: TPack) => Promise<{ ok: true } | { ok: false; reason: string }>;
}): Promise<
  | { ok: true; core: TCore; packaged: TPack; repairPasses: number }
  | { ok: false; stage: 'step1' | 'step2' | 'step3' | 'pass2'; reason: string; repairPasses: number }
> {
  let core = params.initialCore;
  let repairPasses = 0;

  for (let attempt = 0; attempt <= params.maxRetries; attempt++) {
    const check = await params.runPass1Checks(core, attempt);
    if (check.ok) {
      const packaged = await params.runPass2Package(core);
      const packCheck = await params.verifyPass2(core, packaged);
      if (!packCheck.ok) {
        return { ok: false, stage: 'pass2', reason: packCheck.reason, repairPasses };
      }
      return { ok: true, core, packaged, repairPasses };
    }

    if (attempt >= params.maxRetries) {
      return { ok: false, stage: check.stage, reason: check.reason, repairPasses };
    }

    repairPasses += 1;
    core = await params.repairCore(core, check.reason, check.fixInstructions);
  }

  return { ok: false, stage: 'step3', reason: 'Verification loop ended without passing.', repairPasses };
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

function writePass1Artifacts(params: {
  componentDir: string;
  pascalName: string;
  core: ComponentPass1Payload;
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
  repoRoot?: string;
}): { bundleKB: number; fixedCore: ComponentPass1Payload } {
  const { componentDir, pascalName, core } = params;
  const tsFix = validateAndFixLucideImports(core.tsTwCode, { repoRoot: params.repoRoot });
  const demoNormalized = normalizeComponentDemoImport(core.demoCode, pascalName);
  const demoFix = validateAndFixLucideImports(demoNormalized, { repoRoot: params.repoRoot });

  if (tsFix.modified) {
    logger.info(
      `Fixed invalid lucide-react import(s) in TS-TW/${pascalName}.tsx: ${tsFix.replacements.map((r) => `${r.from} -> ${r.to}`).join(', ')}`,
    );
  }
  if (demoNormalized !== core.demoCode) {
    logger.info(`Normalized demo.tsx import path to ./TS-TW/${pascalName}`);
  }
  if (demoFix.modified) {
    logger.info(
      `Fixed invalid lucide-react import(s) in demo.tsx: ${demoFix.replacements.map((r) => `${r.from} -> ${r.to}`).join(', ')}`,
    );
  }

  const fixedCore: ComponentPass1Payload = {
    ...core,
    tsTwCode: tsFix.code,
    demoCode: demoFix.code,
  };

  fs.mkdirSync(path.join(componentDir, 'TS-TW'), { recursive: true });
  writeFileAtomic(path.join(componentDir, 'TS-TW', `${pascalName}.tsx`), ensureTrailingNewline(fixedCore.tsTwCode));
  writeFileAtomic(path.join(componentDir, 'demo.tsx'), ensureTrailingNewline(fixedCore.demoCode));

  const bundleKB = computeDirectoryKB(path.join(componentDir, 'TS-TW'));
  const meta = ComponentMetaSchema.parse({
    slug: toKebabSlug(fixedCore.slug),
    displayName: fixedCore.displayName,
    category: params.category,
    description: fixedCore.description,
    tags: fixedCore.tags,
    dependencies: fixedCore.dependencies,
    license: params.license,
    attribution: params.attribution,
    sourceUrl: params.sourceUrl,
    propsSchema: fixedCore.propsSchema,
    bundleKB,
    createdAt: new Date().toISOString(),
  });
  writeJsonAtomic(path.join(componentDir, 'meta.json'), meta);
  return { bundleKB, fixedCore };
}

function writePass2Artifacts(params: {
  componentDir: string;
  pascalName: string;
  packaged: ComponentPass2Payload;
  repoRoot?: string;
}): void {
  const { componentDir, pascalName, packaged } = params;
  const jsTwCode = validateAndFixLucideImports(packaged.jsTwCode, { repoRoot: params.repoRoot }).code;
  const tsCssCode = validateAndFixLucideImports(packaged.tsCssCode, { repoRoot: params.repoRoot }).code;
  const jsCssCode = validateAndFixLucideImports(packaged.jsCssCode, { repoRoot: params.repoRoot }).code;

  fs.mkdirSync(path.join(componentDir, 'JS-TW'), { recursive: true });
  fs.mkdirSync(path.join(componentDir, 'TS-CSS'), { recursive: true });
  fs.mkdirSync(path.join(componentDir, 'JS-CSS'), { recursive: true });

  writeFileAtomic(path.join(componentDir, 'JS-TW', `${pascalName}.jsx`), ensureTrailingNewline(jsTwCode));
  writeFileAtomic(path.join(componentDir, 'TS-CSS', `${pascalName}.tsx`), ensureTrailingNewline(tsCssCode));
  writeFileAtomic(path.join(componentDir, 'TS-CSS', `${pascalName}.css`), ensureTrailingNewline(packaged.tsCssStyles));
  writeFileAtomic(path.join(componentDir, 'JS-CSS', `${pascalName}.jsx`), ensureTrailingNewline(jsCssCode));
  writeFileAtomic(path.join(componentDir, 'JS-CSS', `${pascalName}.css`), ensureTrailingNewline(packaged.jsCssStyles));
  writeFileAtomic(path.join(componentDir, 'prompt.md'), ensureTrailingNewline(packaged.promptMd));
}

export async function runComponentJob(job: ComponentBotJob): Promise<ComponentBotOutcome> {
  const config = job.config ?? loadRuntimeConfig();
  const router = job.router ?? new LlmRouter({ config });

  // 1. Offline smoke path — executes strict 2-pass flow + Step 1 + Step 2 (motion + slider) + WebP previews
  if (job.mode === 'offline-smoke') {
    const fixture = getOfflineShaderFixture();
    const componentDir = path.join(job.repoRoot, 'registry', 'components', fixture.category, fixture.pascalName);
    const previewTmpDir = path.join(job.repoRoot, '.tmp', 'verify', fixture.slug);

    // Clean stale directory first so Pass 1 genuinely proves Pass 1 works without Pass 2 files!
    fs.rmSync(componentDir, { recursive: true, force: true });

    const pass1Core: ComponentPass1Payload = {
      slug: fixture.slug,
      displayName: fixture.meta.displayName,
      description: fixture.meta.description,
      tags: fixture.meta.tags,
      dependencies: fixture.meta.dependencies,
      tsTwCode: fixture.tsTw,
      demoCode: fixture.demo,
      propsSchema: fixture.meta.propsSchema,
    };

    const smokeState: {
      bundleKB: number;
      metrics: Awaited<ReturnType<typeof runComponentPlaywrightGate>>['metrics'] | null;
      screenshots: { t100: string; t900: string; hover: string } | null;
    } = {
      bundleKB: 0,
      metrics: null,
      screenshots: null,
    };

    const flow = await executeTwoPassComponentFlow<ComponentPass1Payload, ComponentPass2Payload>({
      maxRetries: 0,
      initialCore: pass1Core,
      runPass1Checks: async (core) => {
        smokeState.bundleKB = writePass1Artifacts({
          componentDir,
          pascalName: fixture.pascalName,
          core,
          category: fixture.category,
          license: 'MIT',
          sourceUrl: null,
          attribution: null,
          repoRoot: job.repoRoot,
        }).bundleKB;
        const step1 = runStep1StaticGate({
          repoRoot: job.repoRoot,
          targetType: 'component',
          targetDir: componentDir,
          eslintTargets: [`registry/components/${fixture.category}/${fixture.pascalName}`],
          componentSpec: { pascalName: fixture.pascalName, category: fixture.category, pass: 1 },
        });
        if (!step1.passed) {
          return {
            ok: false,
            stage: 'step1',
            reason: `Offline smoke Pass 1 Step 1 failed:\n${step1.errors.join('\n')}`,
            fixInstructions: 'Fix static/tsc/eslint/build errors.',
          };
        }
        const step2 = await runComponentPlaywrightGate({
          repoRoot: job.repoRoot,
          category: fixture.category,
          slug: fixture.slug,
          outputDir: previewTmpDir,
        });
        smokeState.metrics = step2.metrics;
        smokeState.screenshots = step2.screenshots;
        if (!step2.passed) {
          return {
            ok: false,
            stage: 'step2',
            reason: `Offline smoke Pass 1 Step 2 Playwright failed:\n${step2.errors.join('\n')}`,
            fixInstructions: 'Fix runtime/motion/slider defects.',
          };
        }
        return { ok: true };
      },
      repairCore: async (core) => core,
      runPass2Package: async () => {
        const packaged: ComponentPass2Payload = {
          jsTwCode: fixture.jsTw,
          tsCssCode: fixture.tsCss,
          tsCssStyles: fixture.tsCssStyles,
          jsCssCode: fixture.jsCss,
          jsCssStyles: fixture.jsCssStyles,
          promptMd: fixture.promptMd,
        };
        writePass2Artifacts({
          componentDir,
          pascalName: fixture.pascalName,
          packaged,
          repoRoot: job.repoRoot,
        });
        return packaged;
      },
      verifyPass2: async () => {
        const step1Pass2 = runStep1StaticGate({
          repoRoot: job.repoRoot,
          targetType: 'component',
          targetDir: componentDir,
          eslintTargets: [`registry/components/${fixture.category}/${fixture.pascalName}`],
          componentSpec: { pascalName: fixture.pascalName, category: fixture.category, pass: 2 },
        });
        return step1Pass2.passed
          ? { ok: true }
          : { ok: false, reason: `Offline smoke Pass 2 Step 1 failed:\n${step1Pass2.errors.join('\n')}` };
      },
    });

    if (!flow.ok || !smokeState.metrics || !smokeState.screenshots) {
      throw new Error(flow.ok ? 'Offline smoke missing metrics.' : flow.reason);
    }

    const { bundleKB, metrics, screenshots: shots } = smokeState;

    const previews = await copyPreviewScreenshots({
      repoRoot: job.repoRoot,
      slug: fixture.slug,
      sourceFiles: [shots.t100, shots.t900, shots.hover],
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
      reason: 'Offline 2-pass smoke verified (Pass 1 + Pass 2 + WebP previews; Step 3 Vision requires GEMINI_API_KEY).',
      processedAt: new Date().toISOString(),
    });

    logger.info('Offline 2-pass smoke component verified cleanly.', {
      slug: fixture.slug,
      bundleKB,
      metrics,
      previews,
    });
    return {
      status: 'dry-run',
      slug: fixture.slug,
      displayName: fixture.meta.displayName,
      license: 'MIT',
      origin: 'offline-smoke',
      pass1Providers: ['offline-fixture'],
      pass2Providers: ['offline-fixture'],
      step1Passed: true,
      step2Passed: true,
      repairPasses: 0,
      pass1Passed: true,
      pass2Completed: true,
      reason: `2-pass smoke passed (variance ${metrics.variancePercent}%, t100->t900 ${metrics.t100ToT900DiffPercent}%, t900->hover ${metrics.t900ToHoverDiffPercent}%, slider ${metrics.propChangeDiffPercent ?? 'n/a'}%, webp=${previews.length}). Step 3 Vision requires GEMINI_API_KEY.`,
    };
  }

  // 2. Live modes require explicit candidate info & duplicate/naming check FIRST (zero wasted LLM calls)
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

  if (job.customName) {
    const nameCheck = validateStudioName(job.customName);
    if (!nameCheck.valid) {
      logger.warn(`Rejected candidate name "${job.customName}": ${nameCheck.reasons.join(' ')}`);
      return {
        status: 'rejected-name',
        slug: candidateSlug,
        displayName: job.customName,
        reason: nameCheck.reasons.join(' '),
      };
    }
  }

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
  const origin: 'mit-import' | 'original-create' = job.mode === 'mit' ? 'mit-import' : 'original-create';
  const pass1Providers = new Set<string>();
  const pass2Providers = new Set<string>();
  let initialCore: ComponentPass1Payload;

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
        origin,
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
        userPrompt: buildPass1MitAuditPrompt({
          category: job.category,
          repo: job.repo,
          filePath: job.filePath,
          license: verifiedLicense,
          customName: job.customName,
          rawSource,
        }),
        reasoningEffort: 'high',
        maxTokens: PASS1_MAX_TOKENS,
      },
      ComponentPass1PayloadSchema,
    );
    pass1Providers.add(`${res.provider}:${res.model}`);
    initialCore = res.data;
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
        userPrompt: buildPass1CreatePrompt({
          category: job.category,
          concept: job.concept,
          suggestedName: job.customName,
          refMetrics,
        }),
        reasoningEffort: 'high',
        maxTokens: PASS1_MAX_TOKENS,
      },
      ComponentPass1PayloadSchema,
    );
    pass1Providers.add(`${res.provider}:${res.model}`);
    initialCore = res.data;
  }

  const pascalName = toPascalCase(job.customName || initialCore.displayName);
  const slug = toKebabSlug(initialCore.slug || pascalName);
  const nameValidation = validateStudioName(pascalName);
  if (!nameValidation.valid) {
    logger.warn(`Generated name "${pascalName}" failed Liquid Glass naming check: ${nameValidation.reasons.join(' ')}`);
    return discardCandidate(
      job,
      slug,
      pascalName,
      sourceUrl,
      `Naming policy rejection: ${nameValidation.reasons.join(' ')}`,
      { license: verifiedLicense, origin, pass1Providers: [...pass1Providers], pass2Providers: [...pass2Providers] },
    );
  }
  initialCore = { ...initialCore, slug };

  const componentDir = path.join(job.repoRoot, 'registry', 'components', job.category, pascalName);
  const previewTmpDir = path.join(job.repoRoot, '.tmp', 'verify', slug);

  const runState: {
    lastStep1Notes: string[];
    step1Passed: boolean;
    step2Passed: boolean;
    latestFixedCore: ComponentPass1Payload | null;
    lastStep2Metrics: {
      variancePercent: number;
      t100ToT900DiffPercent: number;
      t900ToHoverDiffPercent: number;
      propChangeDiffPercent?: number;
      desktopOverflowPx: number;
      mobileOverflowPx: number;
    } | null;
    lastVisionVerdict: VisionVerdict | null;
    bundleKB: number;
  } = {
    lastStep1Notes: [],
    step1Passed: false,
    step2Passed: false,
    latestFixedCore: null,
    lastStep2Metrics: null,
    lastVisionVerdict: null,
    bundleKB: 0,
  };

  // 4. Execute strict 2-pass flow:
  //    Pass 1 (Core Proof) -> Step 1 + Step 2 (motion + slider) + Step 3 (Vision >= 8.5/10)
  //    Pass 2 (Packaging: JS-TW, TS-CSS, JS-CSS, A-to-Z prompt.md) -> Step 1 full check
  const flow = await executeTwoPassComponentFlow<ComponentPass1Payload, ComponentPass2Payload>({
    maxRetries: config.maxRetriesPerItem,
    initialCore,
    runPass1Checks: async (core) => {
      const written = writePass1Artifacts({
        componentDir,
        pascalName,
        core,
        category: job.category,
        license: verifiedLicense,
        sourceUrl,
        attribution,
        repoRoot: job.repoRoot,
      });
      runState.bundleKB = written.bundleKB;
      runState.latestFixedCore = written.fixedCore;

      const step1 = runStep1StaticGate({
        repoRoot: job.repoRoot,
        targetType: 'component',
        targetDir: componentDir,
        eslintTargets: [`registry/components/${job.category}/${pascalName}`],
        componentSpec: { pascalName, category: job.category, pass: 1 },
      });
      runState.lastStep1Notes = step1.notes;
      runState.step1Passed = step1.passed;
      if (!step1.passed) {
        return {
          ok: false,
          stage: 'step1',
          reason: `Pass 1 Step 1 failed: ${step1.errors.join('; ')}`,
          fixInstructions: 'Fix every static/hygiene/TypeScript/ESLint/build error listed above.',
        };
      }

      const step2 = await runComponentPlaywrightGate({
        repoRoot: job.repoRoot,
        category: job.category,
        slug,
        outputDir: previewTmpDir,
      });
      runState.lastStep2Metrics = step2.metrics;
      runState.step2Passed = step2.passed;
      if (!step2.passed) {
        return {
          ok: false,
          stage: 'step2',
          reason: `Pass 1 Step 2 failed: ${step2.errors.join('; ')}`,
          fixInstructions:
            'Fix runtime errors, ensure visible non-blank Liquid Glass rendering on Midnight Cobalt/Glacier Mist, strong continuous motion + hover response, and make interactive props visibly update the canvas/DOM.',
        };
      }

      if (!config.geminiApiKey && !config.nvidiaApiKey) {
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
          propChangeDiffPercent: step2.metrics.propChangeDiffPercent,
        },
      });
      runState.lastVisionVerdict = verdict;
      if (!verdict.pass) {
        return {
          ok: false,
          stage: 'step3',
          reason: `Vision score ${verdict.overallScore}/10 < ${VISION_PASS_THRESHOLD}. Defects: ${verdict.defects.join('; ')}`,
          fixInstructions: verdict.concreteFixInstructions,
        };
      }

      return { ok: true };
    },
    repairCore: async (core, reason, fixInstructions) => {
      const sourceCore = runState.latestFixedCore ?? core;
      const repair = await router.generateJson(
        {
          systemPrompt: COMPONENT_ARCHITECT_SYSTEM,
          userPrompt: buildPass1RepairPrompt({
            displayName: pascalName,
            category: job.category,
            tsTwCode: sourceCore.tsTwCode,
            demoCode: sourceCore.demoCode,
            propsSchemaJson: JSON.stringify(sourceCore.propsSchema),
            defectReport: reason,
            fixInstructions,
          }),
          reasoningEffort: 'medium',
          maxTokens: PASS1_MAX_TOKENS,
        },
        ComponentPass1PayloadSchema,
      );
      pass1Providers.add(`${repair.provider}:${repair.model}`);
      return { ...repair.data, slug };
    },
    runPass2Package: async (verifiedCore) => {
      const fixedCore = runState.latestFixedCore ?? verifiedCore;
      logger.info(`Pass 1 verified for "${slug}" — starting Pass 2 packaging (variants + A-to-Z prompt.md)`);
      const packRes = await router.generateJson(
        {
          systemPrompt: COMPONENT_ARCHITECT_SYSTEM,
          userPrompt: buildPass2PackagingPrompt({
            displayName: pascalName,
            slug,
            category: job.category,
            description: fixedCore.description,
            dependencies: fixedCore.dependencies,
            license: verifiedLicense,
            propsSchemaJson: JSON.stringify(fixedCore.propsSchema),
            tsTwCode: fixedCore.tsTwCode,
          }),
          reasoningEffort: 'medium',
          maxTokens: PASS2_MAX_TOKENS,
        },
        ComponentPass2PayloadSchema,
      );
      pass2Providers.add(`${packRes.provider}:${packRes.model}`);
      writePass2Artifacts({
        componentDir,
        pascalName,
        packaged: packRes.data,
        repoRoot: job.repoRoot,
      });
      return packRes.data;
    },
    verifyPass2: async () => {
      const step1Pass2 = runStep1StaticGate({
        repoRoot: job.repoRoot,
        targetType: 'component',
        targetDir: componentDir,
        eslintTargets: [`registry/components/${job.category}/${pascalName}`],
        componentSpec: { pascalName, category: job.category, pass: 2 },
      });
      runState.lastStep1Notes = [...runState.lastStep1Notes, ...step1Pass2.notes];
      return step1Pass2.passed
        ? { ok: true }
        : { ok: false, reason: `Pass 2 packaging verification failed: ${step1Pass2.errors.join('; ')}` };
    },
  });

  if (!flow.ok || !runState.lastVisionVerdict || !runState.lastStep2Metrics) {
    fs.rmSync(componentDir, { recursive: true, force: true });
    const reason = flow.ok ? 'Verification ended without passing verdict.' : flow.reason;
    return discardCandidate(job, slug, initialCore.displayName, sourceUrl, reason, {
      license: verifiedLicense,
      origin,
      pass1Providers: [...pass1Providers],
      pass2Providers: [...pass2Providers],
      step1Passed: runState.step1Passed,
      step2Passed: runState.step2Passed,
      visionScore: runState.lastVisionVerdict?.overallScore,
      repairPasses: flow.repairPasses,
    });
  }

  const verifiedCore: ComponentPass1Payload = runState.latestFixedCore ?? flow.core;
  const finalVision: VisionVerdict = runState.lastVisionVerdict;
  const finalMetrics = runState.lastStep2Metrics;
  const { bundleKB, lastStep1Notes } = runState;

  // 5. Compress previews to WebP (<= 1200px wide) & publish Draft PR
  const previews = await copyPreviewScreenshots({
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
    name: verifiedCore.displayName,
    type: 'component',
    category: job.category,
    tags: verifiedCore.tags,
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
    labels: job.prLabels ?? ['ready-for-review'],
    stagePaths: [
      `registry/components/${job.category}/${pascalName}`,
      `registry/previews/${slug}`,
      'registry/index.json',
      'registry/processed-sources.json',
      'sandbox/src/generated/registry.ts',
    ],
    summary: verifiedCore.description,
    meta: {
      schemaVersion: 1,
      slug,
      displayName: verifiedCore.displayName,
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
          variancePercent: finalMetrics.variancePercent,
          t100ToT900DiffPercent: finalMetrics.t100ToT900DiffPercent,
          t900ToHoverDiffPercent: finalMetrics.t900ToHoverDiffPercent,
          propChangeDiffPercent: finalMetrics.propChangeDiffPercent,
          desktopOverflowPx: finalMetrics.desktopOverflowPx,
          mobileOverflowPx: finalMetrics.mobileOverflowPx,
        },
        step3VisionScore: finalVision.overallScore,
        step3Subscores: finalVision.subscores,
        repairPasses: flow.repairPasses,
      },
      dependencies: verifiedCore.dependencies,
      bundleKB,
      screenshots: previews,
      branch,
      createdAt: new Date().toISOString(),
    },
  });

  return {
    status: prResult.published ? 'published' : 'dry-run',
    slug,
    displayName: verifiedCore.displayName,
    license: verifiedLicense,
    origin,
    pass1Providers: [...pass1Providers],
    pass2Providers: [...pass2Providers],
    step1Passed: true,
    step2Passed: true,
    repairPasses: flow.repairPasses,
    prUrl: prResult.prUrl,
    draftFilePath: prResult.draftFilePath,
    visionScore: finalVision.overallScore,
    pass1Passed: true,
    pass2Completed: true,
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
  meta?: {
    license?: AllowedLicense;
    origin?: 'mit-import' | 'original-create';
    pass1Providers?: string[];
    pass2Providers?: string[];
    step1Passed?: boolean;
    step2Passed?: boolean;
    visionScore?: number;
    repairPasses?: number;
  },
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
  return {
    status: 'discarded-quality',
    slug,
    displayName,
    license: meta?.license,
    origin: meta?.origin,
    pass1Providers: meta?.pass1Providers,
    pass2Providers: meta?.pass2Providers,
    step1Passed: meta?.step1Passed,
    step2Passed: meta?.step2Passed,
    visionScore: meta?.visionScore,
    repairPasses: meta?.repairPasses,
    reason,
    pass1Passed: false,
    pass2Completed: false,
  };
}
