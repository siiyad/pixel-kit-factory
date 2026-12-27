import fs from 'node:fs';
import path from 'node:path';
import {
  LlmRouter,
  appendGitHubStepSummary,
  createLogger,
  formatStepSummaryMarkdown,
  getRepoRoot,
  loadRuntimeConfig,
  parseCliArgs,
} from '../shared/index.js';
import { runSiteJob, type SiteBotOutcome } from './generator.js';

function outcomeToSummaryRow(outcome: SiteBotOutcome) {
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
    appendGitHubStepSummary(
      formatStepSummaryMarkdown({
        title: 'Site Factory Run Summary',
        builtCount,
        llmCallsUsed: router.getCallsUsed(),
        maxLlmCalls: config.maxLlmCallsPerRun,
        rows: results.map(outcomeToSummaryRow),
      }),
    );
    console.log(JSON.stringify({ builtCount, llmCallsUsed: router.getCallsUsed(), results }, null, 2));
    if (builtCount === 0) {
      console.log('::warning::Site Factory completed with 0 Draft PRs opened. See Step Summary for exact discard reasons.');
      process.exitCode = 1;
    }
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
    appendGitHubStepSummary(
      formatStepSummaryMarkdown({
        title: 'Site Factory Run Summary',
        builtCount: outcome.status === 'published' || outcome.status === 'dry-run' ? 1 : 0,
        llmCallsUsed: router.getCallsUsed(),
        maxLlmCalls: config.maxLlmCallsPerRun,
        rows: [outcomeToSummaryRow(outcome)],
      }),
    );
    console.log(JSON.stringify(outcome, null, 2));
    if (outcome.status === 'discarded-quality' || outcome.status === 'rejected-license') {
      console.log(`::warning::Site template "${outcome.slug}" ended with ${outcome.status}: ${(outcome.reason ?? '').slice(0, 240)}`);
      process.exitCode = 1;
    }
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
    appendGitHubStepSummary(
      formatStepSummaryMarkdown({
        title: 'Site Factory Run Summary',
        builtCount: outcome.status === 'published' || outcome.status === 'dry-run' ? 1 : 0,
        llmCallsUsed: router.getCallsUsed(),
        maxLlmCalls: config.maxLlmCallsPerRun,
        rows: [outcomeToSummaryRow(outcome)],
      }),
    );
    console.log(JSON.stringify(outcome, null, 2));
    if (outcome.status === 'discarded-quality' || outcome.status === 'rejected-license') {
      console.log(`::warning::Site template "${outcome.slug}" ended with ${outcome.status}: ${(outcome.reason ?? '').slice(0, 240)}`);
      process.exitCode = 1;
    }
    return;
  }

  throw new Error(`Unknown --mode "${mode}". Use create, mit-import, or discover.`);
}

main().catch((err) => {
  logger.error('site-bot failed', err);
  process.exit(1);
});
