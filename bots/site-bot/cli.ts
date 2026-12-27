import fs from 'node:fs';
import path from 'node:path';
import {
  LlmRouter,
  createLogger,
  getRepoRoot,
  loadRuntimeConfig,
  parseCliArgs,
} from '../shared/index.js';
import { runSiteJob } from './generator.js';

const logger = createLogger('site-bot:cli');

interface SiteSeedCatalog {
  templates: Array<{
    slug: string;
    style: string;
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
    const outcome = await runSiteJob({
      mode: 'offline-smoke',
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
    const limit = Number.isFinite(limitRaw) ? Math.min(2, Math.max(1, limitRaw)) : 1;
    const catalogPath = path.join(repoRoot, 'bots', 'site-bot', 'seed-catalog.json');
    const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8')) as SiteSeedCatalog;

    let builtCount = 0;
    const results = [];
    for (const entry of catalog.templates) {
      if (builtCount >= limit) break;
      if (router.getRemainingBudget() <= 4) {
        logger.warn('Remaining LLM call budget low; stopping discover loop cleanly.');
        break;
      }
      const outcome = await runSiteJob({
        mode: 'create',
        slug: entry.slug,
        style: entry.style,
        tags: entry.tags,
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

  if (mode === 'mit-import') {
    const repo = typeof args.repo === 'string' ? args.repo : undefined;
    if (!repo) {
      throw new Error('mit-import mode requires --repo <owner/repo>.');
    }
    const outcome = await runSiteJob({
      mode: 'mit-import',
      repo,
      slug: typeof args.name === 'string' ? args.name : undefined,
      style: typeof args.style === 'string' ? args.style : undefined,
      noPush,
      config,
      router,
      repoRoot,
    });
    console.log(JSON.stringify(outcome, null, 2));
    return;
  }

  if (mode === 'create') {
    const name = typeof args.name === 'string' ? args.name : undefined;
    const style = typeof args.style === 'string' ? args.style : undefined;
    if (!name || !style) {
      throw new Error('Create mode requires --name <slug> --style "<aesthetic & industry>".');
    }
    const outcome = await runSiteJob({
      mode: 'create',
      slug: name,
      style,
      refUrl: typeof args.ref === 'string' ? args.ref : undefined,
      noPush,
      config,
      router,
      repoRoot,
    });
    console.log(JSON.stringify(outcome, null, 2));
    return;
  }

  throw new Error(`Unknown --mode "${mode}". Use create, mit-import, or discover.`);
}

main().catch((err) => {
  logger.error('site-bot failed', err);
  process.exit(1);
});
