import path from 'node:path';
import {
  LlmRouter,
  createLogger,
  getRepoRoot,
  loadRuntimeConfig,
  parseCliArgs,
} from './shared/index.js';
import { runComponentJob } from './component-bot/generator.js';
import { runSiteJob } from './site-bot/generator.js';
import { parseQueueIssueBody, type QueuePayload } from './scout.js';

const logger = createLogger('local-worker');

export interface GitHubIssue {
  number: number;
  title: string;
  body?: string | null;
  html_url: string;
  pull_request?: unknown;
  labels?: Array<{ name?: string }>;
}

async function ghRequest<T>(params: {
  url: string;
  token: string;
  method?: string;
  body?: unknown;
  fetchFn?: typeof fetch;
}): Promise<T> {
  const fetchFn = params.fetchFn ?? fetch;
  const res = await fetchFn(params.url, {
    method: params.method ?? 'GET',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${params.token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'pixel-kit-factory-local-worker/1.0',
    },
    body: params.body !== undefined ? JSON.stringify(params.body) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    const txt = (await res.text()).slice(0, 400);
    throw new Error(`GitHub API ${params.method ?? 'GET'} ${params.url} failed (HTTP ${res.status}): ${txt}`);
  }
  return (await res.json()) as T;
}

export async function fetchOldestReadyIssue(
  repo: string,
  token: string,
  fetchFn?: typeof fetch,
): Promise<{ issue: GitHubIssue; payload: QueuePayload } | null> {
  const url = `https://api.github.com/repos/${repo}/issues?state=open&labels=${encodeURIComponent('queue:ready')}&sort=created&direction=asc&per_page=10`;
  const issues = await ghRequest<GitHubIssue[]>({ url, token, fetchFn });
  for (const issue of issues) {
    if (issue.pull_request) continue;
    const payload = parseQueueIssueBody(issue.body);
    if (payload) {
      return { issue, payload };
    }
  }

  // Fallback diagnostic: alert loudly if open [queue:component]/[queue:site] issues lack labels
  try {
    const openUrl = `https://api.github.com/repos/${repo}/issues?state=open&sort=created&direction=asc&per_page=20`;
    const openIssues = await ghRequest<GitHubIssue[]>({ url: openUrl, token, fetchFn });
    const unlabeledQueued = openIssues.filter(
      (issue) =>
        !issue.pull_request &&
        (issue.labels?.length ?? 0) === 0 &&
        /\[queue:(?:component|site)\]/i.test(issue.title),
    );
    if (unlabeledQueued.length > 0) {
      const nums = unlabeledQueued.map((i) => `#${i.number}`).join(', ');
      logger.warn(
        `Found ${unlabeledQueued.length} open unlabeled queue issue(s) (${nums}) matching [queue:component]/[queue:site]. ` +
          `Your PAT likely needs "Issues: Read and write" permission, or manually add the "queue:ready" label to ${nums}.`,
      );
    }
  } catch (err) {
    logger.warn('Failed to check for unlabeled open queue issues:', err);
  }

  return null;
}

async function replaceQueueLabel(params: {
  repo: string;
  token: string;
  issueNumber: number;
  removeLabel: string;
  addLabel: string;
}): Promise<void> {
  const base = `https://api.github.com/repos/${params.repo}/issues/${params.issueNumber}`;
  await fetch(`${base}/labels/${encodeURIComponent(params.removeLabel)}`, {
    method: 'DELETE',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${params.token}`,
      'User-Agent': 'pixel-kit-factory-local-worker/1.0',
    },
    signal: AbortSignal.timeout(10_000),
  }).catch(() => undefined);

  await ghRequest({
    url: `${base}/labels`,
    token: params.token,
    method: 'POST',
    body: { labels: [params.addLabel] },
  });
}

async function commentAndMaybeClose(params: {
  repo: string;
  token: string;
  issueNumber: number;
  comment: string;
  close: boolean;
}): Promise<void> {
  const base = `https://api.github.com/repos/${params.repo}/issues/${params.issueNumber}`;
  await ghRequest({
    url: `${base}/comments`,
    token: params.token,
    method: 'POST',
    body: { body: params.comment },
  });
  if (params.close) {
    await ghRequest({
      url: base,
      token: params.token,
      method: 'PATCH',
      body: { state: 'closed' },
    });
  }
}

async function main(): Promise<void> {
  const args = parseCliArgs(process.argv.slice(2));
  const dryRun = args['dry-run'] === true;
  const noPush = dryRun || args['no-push'] === true;
  const repoRoot = getRepoRoot();
  const config = loadRuntimeConfig();

  if (!config.githubToken || !config.githubRepository) {
    logger.warn('GITHUB_TOKEN and GITHUB_REPOSITORY must be set to pull queue:ready issues.');
    console.log(JSON.stringify({ processed: 0, reason: 'missing-github-credentials' }, null, 2));
    return;
  }

  logger.info('Local home-IP worker checking for 1 queue:ready issue...');
  if (config.tokenRouterApiKey && config.tokenRouterBaseUrl) {
    logger.info('Optional local TokenRouter key detected (enabled for home-IP run).');
  }
  if (config.deepseekApiKey) {
    logger.info('Optional local DeepSeek key detected (enabled for home-IP run).');
  }

  const next = await fetchOldestReadyIssue(config.githubRepository, config.githubToken);
  if (!next) {
    logger.info('Queue is empty (no open queue:ready issues). Exiting cleanly.');
    console.log(JSON.stringify({ processed: 0, reason: 'queue-empty' }, null, 2));
    return;
  }

  const { issue, payload } = next;
  logger.info(`Claimed issue #${issue.number}: ${payload.kind}/${payload.name} (${payload.mode})`);

  if (!dryRun) {
    await replaceQueueLabel({
      repo: config.githubRepository,
      token: config.githubToken,
      issueNumber: issue.number,
      removeLabel: 'queue:ready',
      addLabel: 'queue:building',
    });
  }

  const router = new LlmRouter({ config });

  try {
    const outcome =
      payload.kind === 'component'
        ? await runComponentJob({
            mode: payload.mode === 'mit' ? 'mit' : 'create',
            category: payload.category ?? 'Components',
            repo: payload.repo,
            filePath: payload.path,
            customName: payload.name,
            concept: payload.concept,
            tags: payload.tags,
            prLabels: ['ready-for-review'],
            noPush,
            config,
            router,
            repoRoot,
          })
        : await runSiteJob({
            mode: payload.mode === 'mit-import' ? 'mit-import' : 'create',
            slug: payload.slug,
            repo: payload.repo,
            style: payload.style,
            tags: payload.tags,
            prLabels: ['ready-for-review'],
            noPush,
            config,
            router,
            repoRoot,
          });

    const succeeded = outcome.status === 'published' || outcome.status === 'dry-run';
    if (!dryRun) {
      if (succeeded) {
        await replaceQueueLabel({
          repo: config.githubRepository,
          token: config.githubToken,
          issueNumber: issue.number,
          removeLabel: 'queue:building',
          addLabel: 'ready-for-review',
        });
        await commentAndMaybeClose({
          repo: config.githubRepository,
          token: config.githubToken,
          issueNumber: issue.number,
          comment: `Built & verified via 2-pass local worker (Vision score: **${outcome.visionScore ?? 'n/a'}/10**).\nDraft PR: ${outcome.prUrl ?? '_dry-run_'}`,
          close: true,
        });
      } else {
        await replaceQueueLabel({
          repo: config.githubRepository,
          token: config.githubToken,
          issueNumber: issue.number,
          removeLabel: 'queue:building',
          addLabel: 'queue:failed',
        });
        await commentAndMaybeClose({
          repo: config.githubRepository,
          token: config.githubToken,
          issueNumber: issue.number,
          comment: `Local worker ended with status \`${outcome.status}\`.\nReason: ${outcome.reason ?? 'unspecified'}`,
          close: true,
        });
      }
    }

    console.log(
      JSON.stringify(
        {
          processed: 1,
          issueNumber: issue.number,
          dryRun,
          llmCallsUsed: router.getCallsUsed(),
          outcome,
        },
        null,
        2,
      ),
    );
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    logger.error(`Worker failed on issue #${issue.number}: ${reason}`);
    if (!dryRun) {
      await replaceQueueLabel({
        repo: config.githubRepository,
        token: config.githubToken,
        issueNumber: issue.number,
        removeLabel: 'queue:building',
        addLabel: 'queue:failed',
      }).catch(() => undefined);
      await commentAndMaybeClose({
        repo: config.githubRepository,
        token: config.githubToken,
        issueNumber: issue.number,
        comment: `Local worker crashed before completing build.\nError: \`${reason.slice(0, 600)}\``,
        close: true,
      }).catch(() => undefined);
    }
    process.exitCode = 1;
  }
}

const isDirectEntry = process.argv[1] ? path.basename(process.argv[1]).startsWith('local-worker') : false;
if (isDirectEntry) {
  main().catch((err) => {
    logger.error('local-worker fatal error', err);
    process.exit(1);
  });
}
