import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  filterIsolatedStagePaths,
  publishDraftPr,
  writeSourceMarker,
} from '../bots/shared/pr-publisher.js';
import type { PixelKitPrMeta } from '../bots/shared/schemas.js';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

function makeMeta(overrides: Partial<PixelKitPrMeta> = {}): PixelKitPrMeta {
  return {
    schemaVersion: 1,
    slug: 'drift-marquee',
    displayName: 'DriftMarquee',
    type: 'component',
    category: 'Animations',
    license: 'MIT',
    origin: 'mit-import',
    sourceUrl: 'https://github.com/magicuidesign/magicui/blob/main/apps/www/registry/magicui/marquee.tsx',
    verification: {
      step1StaticPass: true,
      step1Notes: ['tsc ok'],
      step2PlaywrightPass: true,
      step2PixelDiff: {
        variancePercent: 18.4,
        t100ToT900DiffPercent: 6.2,
        t900ToHoverDiffPercent: 3.1,
        desktopOverflowPx: 0,
        mobileOverflowPx: 0,
      },
      step3VisionScore: 9.1,
      step3Subscores: {
        visualCraft: 9,
        motionInteractivity: 9,
        typographyContrast: 9,
        responsivenessLayout: 9,
      },
      repairPasses: 1,
    },
    dependencies: ['motion'],
    bundleKB: 4.2,
    screenshots: ['registry/previews/drift-marquee/t900.webp'],
    branch: 'bot/component-drift-marquee',
    createdAt: '2026-12-27T12:00:00.000Z',
    ...overrides,
  };
}

describe('pr-publisher idempotency & actionable errors', () => {
  it('updates an existing open PR via PATCH instead of failing with HTTP 422 on POST', async () => {
    const gitCalls: string[][] = [];
    const runGitMock = vi.fn((args: string[]) => {
      gitCalls.push(args);
      // Simulate --force-with-lease stale-info failure so --force fallback is also exercised
      if (args[0] === 'push' && args.includes('--force-with-lease')) {
        return { ok: false, output: '! [rejected] (stale info)' };
      }
      return { ok: true, output: '' };
    });

    const fetchMock = vi
      .fn<typeof fetch>()
      // 1. GET existing open PRs
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            {
              number: 7,
              html_url: 'https://github.com/siiyad/pixel-kit-factory/pull/7',
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      // 2. PATCH /pulls/7
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            number: 7,
            html_url: 'https://github.com/siiyad/pixel-kit-factory/pull/7',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      // 3. POST /issues/7/labels
      .mockResolvedValueOnce(new Response(JSON.stringify([{ name: 'ready-for-review' }]), { status: 200 }));

    const result = await publishDraftPr({
      repoRoot: 'D:/tmp/repo',
      meta: makeMeta(),
      summary: 'Smooth marquee component.',
      stagePaths: ['registry/components/Animations/DriftMarquee'],
      labels: ['ready-for-review'],
      githubRepository: 'siiyad/pixel-kit-factory',
      githubToken: 'ghp_test_token_123456',
      fetchFn: fetchMock,
      runGitFn: runGitMock,
    });

    expect(result.published).toBe(true);
    expect(result.updated).toBe(true);
    expect(result.prUrl).toBe('https://github.com/siiyad/pixel-kit-factory/pull/7');

    // Verify fetch remote branch + --force-with-lease + --force fallback
    expect(gitCalls.some((c) => c[0] === 'fetch')).toBe(true);
    expect(gitCalls.some((c) => c[0] === 'push' && c.includes('--force-with-lease'))).toBe(true);
    expect(gitCalls.some((c) => c[0] === 'push' && c.includes('--force'))).toBe(true);

    // Verify GET check and PATCH update (never POST /pulls)
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(
      'https://api.github.com/repos/siiyad/pixel-kit-factory/pulls?state=open&head=siiyad%3Abot%2Fcomponent-drift-marquee',
    );
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('GET');
    expect(String(fetchMock.mock.calls[1]?.[0])).toBe(
      'https://api.github.com/repos/siiyad/pixel-kit-factory/pulls/7',
    );
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('PATCH');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('logs and throws an actionable message when POST /pulls returns HTTP 403 Actions setting error', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const runGitMock = vi.fn(() => ({ ok: true, output: '' }));
    const fetchMock = vi
      .fn<typeof fetch>()
      // 1. GET existing open PRs -> none
      .mockResolvedValueOnce(
        new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      // 2. POST /pulls -> 403 repo setting error
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            message: 'GitHub Actions is not permitted to create or approve pull requests.',
          }),
          { status: 403, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    await expect(
      publishDraftPr({
        repoRoot: 'D:/tmp/repo',
        meta: makeMeta(),
        summary: 'Smooth marquee component.',
        stagePaths: ['registry/components/Animations/DriftMarquee'],
        githubRepository: 'siiyad/pixel-kit-factory',
        githubToken: 'ghp_test_token_123456',
        fetchFn: fetchMock,
        runGitFn: runGitMock,
      }),
    ).rejects.toThrow(
      'Settings -> Actions -> General -> Workflow permissions -> Allow GitHub Actions to create and approve pull requests',
    );

    expect(errorSpy).toHaveBeenCalled();
    expect(String(errorSpy.mock.calls[0]?.[0] ?? '')).toContain(
      'Settings -> Actions -> General -> Workflow permissions -> Allow GitHub Actions to create and approve pull requests',
    );
    errorSpy.mockRestore();
  });

  it('writes isolated registry/sources/<slug>.json markers without touching processed-sources.json', () => {
    const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-marker-'));
    tempDirs.push(repoRoot);

    const relPath = writeSourceMarker(repoRoot, {
      slug: 'RimBeam',
      name: 'RimBeam',
      type: 'component',
      category: 'Animations',
      tags: ['motion', 'beam'],
      sourceUrl: 'https://github.com/magicuidesign/magicui/apps/www/registry/magicui/border-beam.tsx',
      repo: 'magicuidesign/magicui',
      path: 'apps/www/registry/magicui/border-beam.tsx',
      license: 'MIT',
      status: 'pr-opened',
      processedAt: '2026-12-27T15:00:00.000Z',
    });

    expect(relPath).toBe('registry/sources/rim-beam.json');
    expect(fs.existsSync(path.join(repoRoot, 'registry', 'processed-sources.json'))).toBe(false);

    const saved = JSON.parse(
      fs.readFileSync(path.join(repoRoot, 'registry', 'sources', 'rim-beam.json'), 'utf8'),
    ) as Record<string, unknown>;
    expect(saved.slug).toBe('rim-beam');
    expect(saved.license).toBe('MIT');
    expect(saved.repo).toBe('magicuidesign/magicui');
    expect(saved.sourceUrl).toBe(
      'https://github.com/magicuidesign/magicui/apps/www/registry/magicui/border-beam.tsx',
    );
    expect(saved.processedAt).toBe('2026-12-27T15:00:00.000Z');
  });

  it('excludes shared generated files from git add even if passed in stagePaths', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(
      filterIsolatedStagePaths([
        'registry/components/Animations/DriftMarquee',
        './registry/index.json',
        'registry\\processed-sources.json',
        'sandbox/src/generated/registry.ts',
        'registry/sources/drift-marquee.json',
      ]),
    ).toEqual([
      'registry/components/Animations/DriftMarquee',
      'registry/sources/drift-marquee.json',
    ]);

    const gitCalls: string[][] = [];
    const runGitMock = vi.fn((args: string[]) => {
      gitCalls.push(args);
      return { ok: true, output: '' };
    });
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify([]), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            number: 12,
            html_url: 'https://github.com/siiyad/pixel-kit-factory/pull/12',
          }),
          { status: 201 },
        ),
      );

    await publishDraftPr({
      repoRoot: 'D:/tmp/repo',
      meta: makeMeta(),
      summary: 'Smooth marquee component.',
      stagePaths: [
        'registry/components/Animations/DriftMarquee',
        'registry/previews/drift-marquee',
        'registry/sources/drift-marquee.json',
        'registry/index.json',
        'registry/processed-sources.json',
        'sandbox/src/generated/registry.ts',
      ],
      githubRepository: 'siiyad/pixel-kit-factory',
      githubToken: 'ghp_test_token_123456',
      fetchFn: fetchMock,
      runGitFn: runGitMock,
    });

    const addCall = gitCalls.find((c) => c[0] === 'add');
    expect(addCall).toEqual([
      'add',
      'registry/components/Animations/DriftMarquee',
      'registry/previews/drift-marquee',
      'registry/sources/drift-marquee.json',
    ]);

    await expect(
      publishDraftPr({
        repoRoot: 'D:/tmp/repo',
        meta: makeMeta(),
        summary: 'Only shared paths.',
        stagePaths: ['registry/index.json', 'registry/processed-sources.json'],
        githubRepository: 'siiyad/pixel-kit-factory',
        githubToken: 'ghp_test_token_123456',
        fetchFn: fetchMock,
        runGitFn: runGitMock,
      }),
    ).rejects.toThrow('No isolated paths remain');

    warnSpy.mockRestore();
  });
});
