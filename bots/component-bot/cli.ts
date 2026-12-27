import fs from 'node:fs';
import path from 'node:path';
import {
  ComponentCategorySchema,
  LlmRouter,
  createLogger,
  getRepoRoot,
  loadRuntimeConfig,
  parseCliArgs,
  type ComponentCategory,
} from '../shared/index.js';
import { runComponentJob } from './generator.js';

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

    console.log(JSON.stringify({ builtCount, llmCallsUsed: router.getCallsUsed(), results }, null, 2));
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
    console.log(JSON.stringify(outcome, null, 2));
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
    console.log(JSON.stringify(outcome, null, 2));
    return;
  }

  throw new Error(`Unknown --mode "${mode}". Use mit, create, or discover.`);
}

main().catch((err) => {
  logger.error('component-bot failed', err);
  process.exit(1);
});
