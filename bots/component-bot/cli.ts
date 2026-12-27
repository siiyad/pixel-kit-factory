import fs from 'node:fs';
import path from 'node:path';
import {
  ComponentCategorySchema,
  LlmRouter,
  appendGitHubStepSummary,
  createLogger,
  formatStepSummaryMarkdown,
  getRepoRoot,
  loadRuntimeConfig,
  parseCliArgs,
  type ComponentCategory,
} from '../shared/index.js';
import { runComponentJob, type ComponentBotOutcome } from './generator.js';

function outcomeToSummaryRow(outcome: ComponentBotOutcome) {
  return {
    candidate: outcome.displayName,
    slug: outcome.slug,
    licenseOrigin: `${outcome.license ?? '—'} / ${outcome.origin ?? '—'}`,
    pass1Providers: outcome.pass1Providers?.join(', ') || '—',
    pass2Providers: outcome.pass2Providers?.join(', ') || '—',
    step1Result: outcome.step1Passed === undefined ? '—' : outcome.step1Passed ? 'PASS' : 'FAIL',
    step2Result: outcome.step2Passed === undefined ? '—' : outcome.step2Passed ? 'PASS' : 'FAIL',
    visionScore: outcome.visionScore !== undefined ? `${outcome.visionScore}/10` : '—',
    outcome:
      outcome.prUrl ??
      (outcome.status === 'published' || outcome.status === 'dry-run'
        ? `${outcome.status}${outcome.draftFilePath ? ` (${outcome.draftFilePath})` : ''}`
        : `${outcome.status}: ${(outcome.reason ?? 'no reason').slice(0, 240)}`),
  };
}

const logger = createLogger('component-bot:cli');

interface SeedCatalog {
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

async function main(): Promise<void> {
  const args = parseCliArgs(process.argv.slice(2));
  const repoRoot = getRepoRoot();
  const config = loadRuntimeConfig();
  const router = new LlmRouter({ config });
  const noPush = args['no-push'] === true;

  if (args['offline-smoke'] === true) {
    const outcome = await runComponentJob({
      mode: 'offline-smoke',
      category: 'Backgrounds',
      noPush: true,
      config,
      router,
      repoRoot,
    });
    console.log(JSON.stringify(outcome, null, 2));
    return;
  }

  const mode = String(args.mode || 'create');

  if (mode === 'discover') {
    const limitRaw = Number.parseInt(String(args.limit || '1'), 10);
    const limit = Number.isFinite(limitRaw) ? Math.min(3, Math.max(1, limitRaw)) : 1;
    const catalogPath = path.join(repoRoot, 'bots', 'component-bot', 'seed-catalog.json');
    const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8')) as SeedCatalog;

    let builtCount = 0;
    const results = [];

    // MIT-first pure open-source repos, followed by original concepts (strictly sequential, limit=1 default)
    const queue = [
      ...catalog.mitCandidates.map((item) => ({ kind: 'mit' as const, item })),
      ...catalog.concepts.map((item) => ({ kind: 'create' as const, item })),
    ];

    for (const entry of queue) {
      if (builtCount >= limit) break;
      if (router.getRemainingBudget() <= 3) {
        logger.warn('Remaining LLM call budget low; stopping discover loop cleanly.');
        break;
      }

      const outcome =
        entry.kind === 'create'
          ? await runComponentJob({
              mode: 'create',
              category: entry.item.category,
              customName: entry.item.name,
              concept: entry.item.concept,
              tags: entry.item.tags,
              noPush,
              config,
              router,
              repoRoot,
            })
          : await runComponentJob({
              mode: 'mit',
              category: entry.item.category,
              repo: entry.item.repo,
              filePath: entry.item.path,
              customName: entry.item.name,
              tags: entry.item.tags,
              noPush,
              config,
              router,
              repoRoot,
            });

      results.push(outcome);
      if (outcome.status === 'published' || outcome.status === 'dry-run') {
        builtCount++;
      }
    }

    const summaryMd = formatStepSummaryMarkdown({
      title: 'Component Factory Run Summary',
      builtCount,
      llmCallsUsed: router.getCallsUsed(),
      maxLlmCalls: config.maxLlmCallsPerRun,
      rows: results.map(outcomeToSummaryRow),
    });
    appendGitHubStepSummary(summaryMd);

    console.log(JSON.stringify({ builtCount, llmCallsUsed: router.getCallsUsed(), results }, null, 2));
    if (builtCount === 0) {
      console.log('::warning::Component Factory completed with 0 Draft PRs opened. See Step Summary for exact discard reasons.');
      process.exitCode = 1;
    }
    return;
  }

  const parsedCategory = ComponentCategorySchema.safeParse(args.category);
  if (!parsedCategory.success) {
    throw new Error(
      `Invalid or missing --category. Expected one of: ${ComponentCategorySchema.options.join(', ')}`,
    );
  }

  if (mode === 'mit') {
    const repo = typeof args.repo === 'string' ? args.repo : undefined;
    const filePath = typeof args.path === 'string' ? args.path : undefined;
    if (!repo || !filePath) {
      throw new Error('MIT mode requires --repo <owner/repo> --path <file> --category <Category>.');
    }
    const outcome = await runComponentJob({
      mode: 'mit',
      category: parsedCategory.data,
      repo,
      filePath,
      customName: typeof args.name === 'string' ? args.name : undefined,
      noPush,
      config,
      router,
      repoRoot,
    });
    appendGitHubStepSummary(
      formatStepSummaryMarkdown({
        title: 'Component Factory Run Summary',
        builtCount: outcome.status === 'published' || outcome.status === 'dry-run' ? 1 : 0,
        llmCallsUsed: router.getCallsUsed(),
        maxLlmCalls: config.maxLlmCallsPerRun,
        rows: [outcomeToSummaryRow(outcome)],
      }),
    );
    console.log(JSON.stringify(outcome, null, 2));
    if (outcome.status === 'discarded-quality' || outcome.status === 'rejected-license' || outcome.status === 'rejected-name') {
      console.log(`::warning::Component "${outcome.slug}" ended with ${outcome.status}: ${(outcome.reason ?? '').slice(0, 240)}`);
      process.exitCode = 1;
    }
    return;
  }

  if (mode === 'create') {
    const concept = typeof args.concept === 'string' ? args.concept : undefined;
    if (!concept) {
      throw new Error('Create mode requires --concept "<detailed concept>" --category <Category>.');
    }
    const outcome = await runComponentJob({
      mode: 'create',
      category: parsedCategory.data,
      customName: typeof args.name === 'string' ? args.name : undefined,
      concept,
      refUrl: typeof args.ref === 'string' ? args.ref : undefined,
      noPush,
      config,
      router,
      repoRoot,
    });
    appendGitHubStepSummary(
      formatStepSummaryMarkdown({
        title: 'Component Factory Run Summary',
        builtCount: outcome.status === 'published' || outcome.status === 'dry-run' ? 1 : 0,
        llmCallsUsed: router.getCallsUsed(),
        maxLlmCalls: config.maxLlmCallsPerRun,
        rows: [outcomeToSummaryRow(outcome)],
      }),
    );
    console.log(JSON.stringify(outcome, null, 2));
    if (outcome.status === 'discarded-quality' || outcome.status === 'rejected-license' || outcome.status === 'rejected-name') {
      console.log(`::warning::Component "${outcome.slug}" ended with ${outcome.status}: ${(outcome.reason ?? '').slice(0, 240)}`);
      process.exitCode = 1;
    }
    return;
  }

  throw new Error(`Unknown --mode "${mode}". Use mit, create, or discover.`);
}

main().catch((err) => {
  logger.error('component-bot failed', err);
  process.exit(1);
});
