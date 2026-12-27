import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  LlmRouter,
  RegistryIndexSchema,
  SiteMetaPlanSchema,
  SiteSectionPayloadSchema,
  TemplateMetaSchema,
  XrayManifestSchema,
  appendProcessedSource,
  canonicalizeUrl,
  checkDuplicate,
  computeDirectoryKB,
  copyPreviewScreenshots,
  createLogger,
  ensureTrailingNewline,
  evaluateTemplateWithVision,
  loadRuntimeConfig,
  normalizeOwnerRepo,
  publishDraftPr,
  readJsonFile,
  runStep1StaticGate,
  runTemplatePlaywrightGate,
  toKebabSlug,
  verifyRepoLicense,
  writeFileAtomic,
  writeJsonAtomic,
  type AllowedLicense,
  type RegistryComponentEntry,
  type RuntimeConfig,
  type XraySection,
} from '../shared/index.js';
import {
  SITE_ARCHITECT_SYSTEM,
  SITE_SECTIONS,
  buildRepairSectionPrompt,
  buildSectionPrompt,
  buildSitePlanPrompt,
  type SiteSectionName,
} from './prompts.js';
import { createTemplateStarterZip } from './bundler.js';
import { extractDesignTokensWithCdp } from './extract-blueprint.js';
import { getOfflineSiteFixture } from './offline-fixtures.js';

const logger = createLogger('site-bot');

export interface SiteBotJob {
  mode: 'create' | 'mit-import' | 'offline-smoke';
  slug?: string;
  style?: string;
  refUrl?: string;
  repo?: string;
  tags?: string[];
  prLabels?: string[];
  noPush?: boolean;
  config?: RuntimeConfig;
  router?: LlmRouter;
  repoRoot: string;
  groqSectionDelayMs?: number;
  sleepFn?: (ms: number) => Promise<void>;
}

export interface SiteBotOutcome {
  status: 'published' | 'dry-run' | 'skipped-duplicate' | 'rejected-license' | 'discarded-quality';
  slug: string;
  displayName: string;
  reason?: string;
  prUrl?: string;
  draftFilePath?: string;
  visionScore?: number;
}

function selectRegistryComponents(repoRoot: string, maxCount = 5): RegistryComponentEntry[] {
  const indexPath = path.join(repoRoot, 'registry', 'index.json');
  const raw = readJsonFile<unknown>(indexPath, {
    schemaVersion: 1,
    updatedAt: new Date(0).toISOString(),
    components: [],
    templates: [],
  });
  const parsed = RegistryIndexSchema.safeParse(raw);
  if (!parsed.success || parsed.data.components.length === 0) return [];

  // Prioritize diverse categories, keeping Backgrounds first if available
  const sorted = [...parsed.data.components].sort((a, b) => {
    const order = ['Backgrounds', 'Text', 'Animations', 'Components', 'Micro'];
    return order.indexOf(a.category) - order.indexOf(b.category);
  });
  return sorted.slice(0, maxCount);
}

function buildTemplatePageCode(displayName: string): string {
  return `import { Navbar } from './sections/Navbar';
import { Hero } from './sections/Hero';
import { LogoStrip } from './sections/LogoStrip';
import { BentoFeatures } from './sections/BentoFeatures';
import { InteractiveShowcase } from './sections/InteractiveShowcase';
import { Pricing } from './sections/Pricing';
import { Footer } from './sections/Footer';

export function TemplatePage() {
  return (
    <div
      data-template-root="${toKebabSlug(displayName)}"
      className="min-h-screen w-full bg-[#060913] text-[#F2F5FA]"
      style={{ overflowX: 'clip', fontFamily: '"Instrument Sans", system-ui, sans-serif' }}
    >
      <Navbar />
      <main>
        <Hero />
        <LogoStrip />
        <BentoFeatures />
        <InteractiveShowcase />
        <Pricing />
      </main>
      <Footer />
    </div>
  );
}

export default TemplatePage;
`;
}

function resolveUsedComponentFolders(
  repoRoot: string,
  usedSlugs: string[],
): Array<{ category: string; folderName: string; sourceDir: string }> {
  const indexPath = path.join(repoRoot, 'registry', 'index.json');
  const raw = readJsonFile<unknown>(indexPath, {
    schemaVersion: 1,
    updatedAt: new Date(0).toISOString(),
    components: [],
    templates: [],
  });
  const parsed = RegistryIndexSchema.safeParse(raw);
  if (!parsed.success) return [];

  const results: Array<{ category: string; folderName: string; sourceDir: string }> = [];
  for (const slug of usedSlugs) {
    const entry = parsed.data.components.find((c) => c.slug === slug);
    if (!entry) continue;
    const folderName = entry.folderName ?? entry.displayName.replace(/\s+/g, '');
    const sourceDir = path.join(repoRoot, 'registry', 'components', entry.category, folderName);
    if (fs.existsSync(sourceDir)) {
      results.push({ category: entry.category, folderName, sourceDir });
    }
  }
  return results;
}

export async function runSiteJob(job: SiteBotJob): Promise<SiteBotOutcome> {
  const config = job.config ?? loadRuntimeConfig();
  const router = job.router ?? new LlmRouter({ config });

  // 1. Offline smoke path — genuinely imports the verified OGL shader component from registry/ + builds real .zip!
  if (job.mode === 'offline-smoke') {
    const components = selectRegistryComponents(job.repoRoot, 5);
    const shaderComp = components.find((c) => c.category === 'Backgrounds') ?? components[0];
    if (!shaderComp) {
      throw new Error(
        'Offline site smoke test requires at least 1 synced component in registry/index.json. Run component-bot --offline-smoke first.',
      );
    }
    const folderName = shaderComp.folderName ?? 'AuroraCaustics';
    const shaderImportPath = `@registry/components/${shaderComp.category}/${folderName}/TS-TW/${folderName}`;
    const fixture = getOfflineSiteFixture(shaderImportPath, folderName);
    fixture.usedComponents = [shaderComp.slug];

    const templateDir = path.join(job.repoRoot, 'registry', 'templates', fixture.slug);
    const sectionsDir = path.join(templateDir, 'sections');
    fs.mkdirSync(sectionsDir, { recursive: true });

    const xraySections: XraySection[] = [];
    for (const sec of fixture.sections) {
      writeFileAtomic(path.join(sectionsDir, sec.fileName), ensureTrailingNewline(sec.code));
      xraySections.push({
        id: sec.id,
        name: sec.name,
        filePath: `registry/templates/${fixture.slug}/sections/${sec.fileName}`,
        description: sec.description,
        usedComponents: sec.usedComponents,
        code: sec.code,
        aiPrompt: sec.aiPrompt,
      });
    }

    writeFileAtomic(path.join(templateDir, 'TemplatePage.tsx'), ensureTrailingNewline(fixture.templatePage));
    writeFileAtomic(path.join(templateDir, 'prompt.md'), ensureTrailingNewline(fixture.promptMd));

    const xray = XrayManifestSchema.parse({
      slug: fixture.slug,
      displayName: fixture.displayName,
      generatedAt: new Date().toISOString(),
      sections: xraySections,
    });
    writeJsonAtomic(path.join(templateDir, 'xray.json'), xray);

    const usedFolders = resolveUsedComponentFolders(job.repoRoot, fixture.usedComponents);
    await createTemplateStarterZip({
      templateDir,
      slug: fixture.slug,
      displayName: fixture.displayName,
      dependencies: fixture.dependencies,
      usedComponentFolders: usedFolders,
    });

    const bundleKB = computeDirectoryKB(templateDir, true);
    const meta = TemplateMetaSchema.parse({
      slug: fixture.slug,
      displayName: fixture.displayName,
      style: fixture.style,
      description: fixture.description,
      tags: fixture.tags,
      dependencies: fixture.dependencies,
      license: 'MIT',
      attribution: null,
      sourceUrl: null,
      usedComponents: fixture.usedComponents,
      sections: fixture.sections.map((s) => s.name),
      bundleKB,
      createdAt: new Date().toISOString(),
    });
    writeJsonAtomic(path.join(templateDir, 'meta.json'), meta);

    const step1 = runStep1StaticGate({
      repoRoot: job.repoRoot,
      targetType: 'template',
      targetDir: templateDir,
      eslintTargets: [`registry/templates/${fixture.slug}`],
      templateSpec: { slug: fixture.slug, minUsedComponents: 1 },
    });
    if (!step1.passed) {
      throw new Error(`Offline site smoke Step 1 failed:\n${step1.errors.join('\n')}`);
    }

    const previewTmpDir = path.join(job.repoRoot, '.tmp', 'verify', fixture.slug);
    const step2 = await runTemplatePlaywrightGate({
      repoRoot: job.repoRoot,
      slug: fixture.slug,
      outputDir: previewTmpDir,
    });
    if (!step2.passed) {
      throw new Error(`Offline site smoke Step 2 Playwright failed:\n${step2.errors.join('\n')}`);
    }

    const previews = await copyPreviewScreenshots({
      repoRoot: job.repoRoot,
      slug: fixture.slug,
      sourceFiles: [step2.screenshots.desktop, step2.screenshots.mobile],
    });
    runSyncSandbox(job.repoRoot);

    appendProcessedSource(job.repoRoot, {
      slug: fixture.slug,
      name: fixture.displayName,
      type: 'template',
      tags: fixture.tags,
      sourceUrl: null,
      repo: null,
      path: null,
      status: 'approved',
      reason: 'Offline smoke verified (Steps 1 & 2 passed; Step 3 requires GEMINI_API_KEY).',
      processedAt: new Date().toISOString(),
    });

    logger.info('Offline smoke template verified cleanly.', {
      slug: fixture.slug,
      bundleKB,
      metrics: step2.metrics,
      previews,
    });
    return {
      status: 'dry-run',
      slug: fixture.slug,
      displayName: fixture.displayName,
      reason: `Steps 1 & 2 passed (desktop overflow ${step2.metrics.desktopOverflowPx}px, mobile overflow ${step2.metrics.mobileOverflowPx}px, sections ${step2.metrics.sectionCount}). Step 3 Vision requires GEMINI_API_KEY.`,
    };
  }

  // 2. Live modes: duplicate check FIRST
  const rawSlug = job.slug || (job.repo ? job.repo.split('/').pop() : 'template-site') || 'template-site';
  const slug = toKebabSlug(rawSlug);
  const sourceUrl =
    job.mode === 'mit-import' && job.repo
      ? `https://github.com/${normalizeOwnerRepo(job.repo)}`
      : job.refUrl
        ? canonicalizeUrl(job.refUrl)
        : null;

  const dupResult = await checkDuplicate(
    {
      slug,
      name: job.slug || job.style || slug,
      type: 'template',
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
    logger.warn(`Skipping duplicate template candidate: ${dupResult.reason}`);
    return {
      status: 'skipped-duplicate',
      slug,
      displayName: slug,
      reason: dupResult.reason,
    };
  }

  // 3. Optional license verification for mit-import
  let verifiedLicense: AllowedLicense = 'MIT';
  let attribution: {
    repo: string;
    license: AllowedLicense;
    licenseUrl?: string;
    notice?: string;
  } | null = null;

  if (job.mode === 'mit-import') {
    if (!job.repo) {
      throw new Error('mit-import mode requires --repo <owner/repo>.');
    }
    const lic = await verifyRepoLicense(job.repo, { githubToken: config.githubToken });
    if (!lic.allowed || !lic.license) {
      appendProcessedSource(job.repoRoot, {
        slug,
        name: slug,
        type: 'template',
        tags: job.tags ?? [],
        sourceUrl,
        repo: job.repo,
        path: null,
        status: 'rejected-license',
        reason: lic.reason,
        processedAt: new Date().toISOString(),
      });
      return {
        status: 'rejected-license',
        slug,
        displayName: slug,
        reason: lic.reason,
      };
    }
    verifiedLicense = lic.license;
    attribution = {
      repo: normalizeOwnerRepo(job.repo),
      license: verifiedLicense,
      licenseUrl: lic.licenseUrl,
      notice: lic.attributionNotice,
    };
  }

  // 4. Select 3-5 verified components from registry/index.json
  const selectedComponents = selectRegistryComponents(job.repoRoot, 5);
  const styleDesc = job.style || `Modern dark editorial showcase inspired by ${job.repo ?? slug}`;
  const refMetrics = job.refUrl
    ? await extractDesignTokensWithCdp(job.refUrl).catch((err) => {
        logger.warn('Could not extract CDP tokens from --ref; continuing from scratch.', err);
        return null;
      })
    : null;

  const planRes = await router.generateJson(
    {
      systemPrompt: SITE_ARCHITECT_SYSTEM,
      userPrompt: buildSitePlanPrompt({
        slug,
        style: styleDesc,
        selectedComponents,
        refMetrics,
      }),
      reasoningEffort: 'high',
      maxTokens: 2048,
    },
    SiteMetaPlanSchema,
  );
  const plan = planRes.data;

  // 5. Build section-by-section (never single-shot whole page)
  const templateDir = path.join(job.repoRoot, 'registry', 'templates', slug);
  const sectionsDir = path.join(templateDir, 'sections');
  fs.mkdirSync(sectionsDir, { recursive: true });

  const sectionRecords = new Map<
    SiteSectionName,
    { code: string; description: string; aiPrompt: string }
  >();

  const sleepFn = job.sleepFn ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  const groqSectionDelayMs = job.groqSectionDelayMs ?? 10_000;
  const isGroqProvider = (provider: string): boolean =>
    provider === 'groq' ||
    (provider === 'tokenrouter' &&
      /groq|gpt-oss-120b/i.test(`${config.tokenRouterBaseUrl ?? ''} ${config.tokenRouterModel}`));

  let lastSectionProvider: string | null = null;
  for (let i = 0; i < SITE_SECTIONS.length; i++) {
    const sectionName = SITE_SECTIONS[i]!;
    if (i > 0 && lastSectionProvider && isGroqProvider(lastSectionProvider) && groqSectionDelayMs > 0) {
      logger.info(
        `Pacing Groq 8k TPM tier: waiting ${(groqSectionDelayMs / 1000).toFixed(1)}s before generating section "${sectionName}"...`,
      );
      await sleepFn(groqSectionDelayMs);
    }
    const secRes = await router.generateJson(
      {
        systemPrompt: SITE_ARCHITECT_SYSTEM,
        userPrompt: buildSectionPrompt({
          sectionName,
          plan,
          style: styleDesc,
          selectedComponents,
        }),
        reasoningEffort: sectionName === 'Hero' || sectionName === 'InteractiveShowcase' ? 'high' : 'medium',
        maxTokens: 8192,
      },
      SiteSectionPayloadSchema,
    );
    lastSectionProvider = secRes.provider;
    sectionRecords.set(sectionName, secRes.data);
  }

  const usedSlugs = selectedComponents.map((c) => c.slug);
  const usedFolders = resolveUsedComponentFolders(job.repoRoot, usedSlugs);
  const allDeps = [
    ...new Set(['motion', 'lucide-react', ...selectedComponents.flatMap((c) => c.dependencies)]),
  ];

  const writeSiteSnapshot = async () => {
    const xraySections: XraySection[] = [];
    for (const sectionName of SITE_SECTIONS) {
      const rec = sectionRecords.get(sectionName)!;
      writeFileAtomic(path.join(sectionsDir, `${sectionName}.tsx`), ensureTrailingNewline(rec.code));
      xraySections.push({
        id: toKebabSlug(sectionName),
        name: sectionName,
        filePath: `registry/templates/${slug}/sections/${sectionName}.tsx`,
        description: rec.description,
        usedComponents: sectionName === 'Hero' ? usedSlugs : [],
        code: rec.code,
        aiPrompt: rec.aiPrompt,
      });
    }

    writeFileAtomic(path.join(templateDir, 'TemplatePage.tsx'), buildTemplatePageCode(plan.displayName));
    const promptMd = `# ${plan.displayName} — Site Blueprint\n\n${plan.description}\n\n- Palette: bg \`${plan.bgHex}\`, ink \`${plan.inkHex}\`, accent \`${plan.accentHex}\`\n- Composed components: ${usedSlugs.join(', ') || 'none'}\n- Sections: ${SITE_SECTIONS.join(', ')}\n`;
    writeFileAtomic(path.join(templateDir, 'prompt.md'), promptMd);

    writeJsonAtomic(
      path.join(templateDir, 'xray.json'),
      XrayManifestSchema.parse({
        slug,
        displayName: plan.displayName,
        generatedAt: new Date().toISOString(),
        sections: xraySections,
      }),
    );

    await createTemplateStarterZip({
      templateDir,
      slug,
      displayName: plan.displayName,
      dependencies: allDeps,
      usedComponentFolders: usedFolders,
    });

    const bundleKB = computeDirectoryKB(templateDir, true);
    writeJsonAtomic(
      path.join(templateDir, 'meta.json'),
      TemplateMetaSchema.parse({
        slug,
        displayName: plan.displayName,
        style: styleDesc,
        description: plan.description,
        tags: plan.tags,
        dependencies: allDeps,
        license: verifiedLicense,
        attribution,
        sourceUrl,
        usedComponents: usedSlugs,
        sections: [...SITE_SECTIONS],
        bundleKB,
        createdAt: new Date().toISOString(),
      }),
    );
    return bundleKB;
  };

  // 6. Execute 3-Step Verification Gate with up to MAX_RETRIES_PER_ITEM targeted section repairs
  const previewTmpDir = path.join(job.repoRoot, '.tmp', 'verify', slug);
  let repairPasses = 0;
  let lastStep1Notes: string[] = [];
  let lastDesktopOverflow = 0;
  let lastMobileOverflow = 0;
  let lastVisionVerdict: Awaited<ReturnType<typeof evaluateTemplateWithVision>> | null = null;
  let bundleKB = 0;

  for (let attempt = 0; attempt <= config.maxRetriesPerItem; attempt++) {
    bundleKB = await writeSiteSnapshot();

    const step1 = runStep1StaticGate({
      repoRoot: job.repoRoot,
      targetType: 'template',
      targetDir: templateDir,
      eslintTargets: [`registry/templates/${slug}`],
      templateSpec: { slug, minUsedComponents: Math.min(3, Math.max(1, selectedComponents.length)) },
    });
    lastStep1Notes = step1.notes;

    if (!step1.passed) {
      if (attempt >= config.maxRetriesPerItem) {
        fs.rmSync(templateDir, { recursive: true, force: true });
        return discardTemplate(job, slug, plan.displayName, sourceUrl, `Step 1 failed: ${step1.errors.join('; ')}`);
      }
      repairPasses++;
      const targetSection = identifyAffectedSection(step1.errors.join('\n'));
      const current = sectionRecords.get(targetSection)!;
      const repaired = await router.generateJson(
        {
          systemPrompt: SITE_ARCHITECT_SYSTEM,
          userPrompt: buildRepairSectionPrompt({
            sectionName: targetSection,
            currentCode: current.code,
            defectReport: step1.errors.join('\n'),
            fixInstructions: 'Resolve all TypeScript, ESLint, hygiene, and Vite build errors.',
          }),
          reasoningEffort: 'medium',
          maxTokens: 8192,
        },
        SiteSectionPayloadSchema,
      );
      sectionRecords.set(targetSection, repaired.data);
      continue;
    }

    const step2 = await runTemplatePlaywrightGate({
      repoRoot: job.repoRoot,
      slug,
      outputDir: previewTmpDir,
    });
    lastDesktopOverflow = step2.metrics.desktopOverflowPx;
    lastMobileOverflow = step2.metrics.mobileOverflowPx;

    if (!step2.passed) {
      if (attempt >= config.maxRetriesPerItem) {
        fs.rmSync(templateDir, { recursive: true, force: true });
        return discardTemplate(job, slug, plan.displayName, sourceUrl, `Step 2 failed: ${step2.errors.join('; ')}`);
      }
      repairPasses++;
      const targetSection = identifyAffectedSection(step2.errors.join('\n'));
      const current = sectionRecords.get(targetSection)!;
      const repaired = await router.generateJson(
        {
          systemPrompt: SITE_ARCHITECT_SYSTEM,
          userPrompt: buildRepairSectionPrompt({
            sectionName: targetSection,
            currentCode: current.code,
            defectReport: step2.errors.join('\n'),
            fixInstructions: 'Fix runtime errors, broken media, or horizontal overflow at 390px and 1440px.',
          }),
          reasoningEffort: 'medium',
          maxTokens: 8192,
        },
        SiteSectionPayloadSchema,
      );
      sectionRecords.set(targetSection, repaired.data);
      continue;
    }

    if (!config.geminiApiKey && !config.nvidiaApiKey) {
      fs.rmSync(templateDir, { recursive: true, force: true });
      throw new Error('GEMINI_API_KEY or NVIDIA_API_KEY is required for Step 3 independent Vision Critique.');
    }

    const verdict = await evaluateTemplateWithVision({
      router,
      slug,
      displayName: plan.displayName,
      style: styleDesc,
      description: plan.description,
      screenshots: step2.screenshots,
      metrics: step2.metrics,
    });
    lastVisionVerdict = verdict;

    if (verdict.pass) break;

    if (attempt >= config.maxRetriesPerItem) {
      fs.rmSync(templateDir, { recursive: true, force: true });
      return discardTemplate(
        job,
        slug,
        plan.displayName,
        sourceUrl,
        `Vision score ${verdict.overallScore}/10 < 8.5 after ${repairPasses} repair pass(es).`,
      );
    }

    repairPasses++;
    const targetSection = identifyAffectedSection(
      `${verdict.defects.join(' ')} ${verdict.concreteFixInstructions}`,
    );
    const current = sectionRecords.get(targetSection)!;
    const repaired = await router.generateJson(
      {
        systemPrompt: SITE_ARCHITECT_SYSTEM,
        userPrompt: buildRepairSectionPrompt({
          sectionName: targetSection,
          currentCode: current.code,
          defectReport: verdict.defects.join('\n'),
          fixInstructions: verdict.concreteFixInstructions,
        }),
        reasoningEffort: 'medium',
        maxTokens: 8192,
      },
      SiteSectionPayloadSchema,
    );
    sectionRecords.set(targetSection, repaired.data);
  }

  if (!lastVisionVerdict || !lastVisionVerdict.pass) {
    fs.rmSync(templateDir, { recursive: true, force: true });
    return discardTemplate(job, slug, plan.displayName, sourceUrl, 'Verification loop ended without a passing verdict.');
  }

  const previews = await copyPreviewScreenshots({
    repoRoot: job.repoRoot,
    slug,
    sourceFiles: [path.join(previewTmpDir, 'desktop.png'), path.join(previewTmpDir, 'mobile.png')],
  });
  runSyncSandbox(job.repoRoot);

  appendProcessedSource(job.repoRoot, {
    slug,
    name: plan.displayName,
    type: 'template',
    tags: plan.tags,
    sourceUrl,
    repo: job.repo ?? null,
    path: null,
    status: 'pr-opened',
    processedAt: new Date().toISOString(),
  });

  const branch = `bot/template-${slug}`;
  const prResult = await publishDraftPr({
    repoRoot: job.repoRoot,
    githubRepository: config.githubRepository,
    githubToken: config.githubToken,
    noPush: job.noPush,
    labels: job.prLabels ?? ['ready-for-review'],
    stagePaths: [
      `registry/templates/${slug}`,
      `registry/previews/${slug}`,
      'registry/index.json',
      'registry/processed-sources.json',
      'sandbox/src/generated/registry.ts',
    ],
    summary: plan.description,
    meta: {
      schemaVersion: 1,
      slug,
      displayName: plan.displayName,
      type: 'template',
      category: 'Templates',
      license: verifiedLicense,
      origin: job.mode === 'mit-import' ? 'mit-import' : 'original-create',
      sourceUrl,
      verification: {
        step1StaticPass: true,
        step1Notes: lastStep1Notes,
        step2PlaywrightPass: true,
        step2PixelDiff: {
          desktopOverflowPx: lastDesktopOverflow,
          mobileOverflowPx: lastMobileOverflow,
        },
        step3VisionScore: lastVisionVerdict.overallScore,
        step3Subscores: lastVisionVerdict.subscores,
        repairPasses,
      },
      dependencies: allDeps,
      bundleKB,
      screenshots: previews,
      branch,
      createdAt: new Date().toISOString(),
    },
  });

  return {
    status: prResult.published ? 'published' : 'dry-run',
    slug,
    displayName: plan.displayName,
    prUrl: prResult.prUrl,
    draftFilePath: prResult.draftFilePath,
    visionScore: lastVisionVerdict.overallScore,
  };
}

function identifyAffectedSection(text: string): SiteSectionName {
  for (const name of SITE_SECTIONS) {
    if (text.toLowerCase().includes(name.toLowerCase())) {
      return name;
    }
  }
  return 'Hero';
}

function runSyncSandbox(repoRoot: string): void {
  spawnSync(process.execPath, ['scripts/sync-sandbox.mjs'], {
    cwd: repoRoot,
    encoding: 'utf8',
  });
}

function discardTemplate(
  job: SiteBotJob,
  slug: string,
  displayName: string,
  sourceUrl: string | null,
  reason: string,
): SiteBotOutcome {
  logger.warn(`DISCARDING template "${slug}": ${reason}`);
  appendProcessedSource(job.repoRoot, {
    slug,
    name: displayName,
    type: 'template',
    tags: job.tags ?? [],
    sourceUrl,
    repo: job.repo ?? null,
    path: null,
    status: 'discarded-quality',
    reason,
    processedAt: new Date().toISOString(),
  });
  return { status: 'discarded-quality', slug, displayName, reason };
}
