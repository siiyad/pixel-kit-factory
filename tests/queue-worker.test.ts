import { describe, expect, it, vi } from 'vitest';
import { fetchOldestReadyIssue } from '../bots/local-worker.js';
import {
  ensureQueueLabels,
  formatQueueIssueBody,
  openQueueIssue,
  REQUIRED_QUEUE_LABELS,
} from '../bots/scout.js';

describe('local-worker & scout queue reliability', () => {
  it('queries REST Issues API with queue:ready (never Search API) and skips PRs', async () => {
    const payload = {
      schemaVersion: 1 as const,
      kind: 'component' as const,
      mode: 'mit' as const,
      name: 'DriftMarquee',
      slug: 'drift-marquee',
      category: 'Animations' as const,
      repo: 'magicuidesign/magicui',
      path: 'apps/www/registry/magicui/marquee.tsx',
      tags: ['mit', 'marquee'],
      license: 'MIT',
      enqueuedAt: '2026-12-27T12:00:00.000Z',
    };

    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(
        JSON.stringify([
          {
            number: 99,
            title: 'PR with queue:ready label',
            body: formatQueueIssueBody(payload),
            html_url: 'https://github.com/siiyad/pixel-kit-factory/pull/99',
            pull_request: { url: 'https://api.github.com/repos/siiyad/pixel-kit-factory/pulls/99' },
          },
          {
            number: 1,
            title: '[queue:component] DriftMarquee (Animations)',
            body: formatQueueIssueBody(payload),
            html_url: 'https://github.com/siiyad/pixel-kit-factory/issues/1',
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const res = await fetchOldestReadyIssue('siiyad/pixel-kit-factory', 'ghp_test', fetchMock);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const calledUrl = String(fetchMock.mock.calls[0]?.[0]);
    expect(calledUrl).toBe(
      'https://api.github.com/repos/siiyad/pixel-kit-factory/issues?state=open&labels=queue%3Aready&sort=created&direction=asc&per_page=10',
    );
    expect(calledUrl).not.toContain('/search/');
    expect(res?.issue.number).toBe(1);
    expect(res?.payload.name).toBe('DriftMarquee');
  });

  it('creates missing required queue labels and warns if queue:ready is stripped on issue creation', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      // GET /labels returns only queue:ready
      .mockResolvedValueOnce(
        new Response(JSON.stringify([{ name: 'queue:ready' }]), { status: 200 }),
      )
      // POST missing labels (queue:building, queue:failed, ready-for-review)
      .mockResolvedValueOnce(new Response(JSON.stringify({ name: 'queue:building' }), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ name: 'queue:failed' }), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ name: 'ready-for-review' }), { status: 201 }));

    const ensured = await ensureQueueLabels({
      githubRepository: 'siiyad/pixel-kit-factory',
      githubToken: 'ghp_test',
      fetchFn: fetchMock,
    });
    for (const lbl of REQUIRED_QUEUE_LABELS) {
      expect(ensured.has(lbl.name)).toBe(true);
    }
    expect(fetchMock).toHaveBeenCalledTimes(4);

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const issueFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          number: 42,
          html_url: 'https://github.com/siiyad/pixel-kit-factory/issues/42',
          labels: [],
        }),
        { status: 201 },
      ),
    );
    await openQueueIssue({
      githubRepository: 'siiyad/pixel-kit-factory',
      githubToken: 'ghp_test',
      payload: {
        schemaVersion: 1,
        kind: 'component',
        mode: 'mit',
        name: 'DriftMarquee',
        slug: 'drift-marquee',
        category: 'Animations',
        tags: ['mit'],
        enqueuedAt: '2026-12-27T12:00:00.000Z',
      },
      fetchFn: issueFetch,
    });
    expect(warnSpy).toHaveBeenCalled();
    expect(String(warnSpy.mock.calls[0]?.[0] ?? '')).toContain('queue:ready');
    warnSpy.mockRestore();
  });
});
