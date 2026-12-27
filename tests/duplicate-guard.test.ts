import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DUPLICATE_SIMILARITY_THRESHOLD,
  checkAgainstCorpus,
  checkDuplicate,
  computeTrigramDice,
  loadDuplicateCorpus,
  type DuplicateCorpusEntry,
} from '../bots/shared/duplicate-guard.js';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

const BASE_CORPUS: DuplicateCorpusEntry[] = [
  {
    source: 'local-index',
    slug: 'magnetic-button',
    name: 'MagneticButton',
    tags: ['motion', 'magnetic', 'button', 'spring'],
    sourceUrl: 'https://github.com/example/ui-kit/src/MagneticButton.tsx',
  },
  {
    source: 'live-registry',
    slug: 'aurora-caustics',
    name: 'AuroraCaustics',
    tags: ['ogl', 'shader', 'caustics'],
    sourceUrl: 'https://github.com/acme/shaders/src/aurora.tsx',
  },
  {
    source: 'open-pr',
    slug: 'orbital-dock',
    name: 'OrbitalDock',
    tags: ['dock', 'navigation'],
    sourceUrl: null,
  },
  {
    source: 'processed-sources',
    slug: 'velocity-marquee',
    name: 'VelocityMarquee',
    tags: ['gsap', 'marquee'],
    sourceUrl: 'https://github.com/foo/bar/marquee.tsx',
  },
];

describe('duplicate-guard', () => {
  it('catches exact slug collisions', () => {
    const res = checkAgainstCorpus(
      { slug: 'magnetic-button', name: 'Totally Different Name', type: 'component' },
      BASE_CORPUS,
    );
    expect(res.isDuplicate).toBe(true);
    expect(res.matchType).toBe('slug');
    expect(res.matchedSource).toBe('local-index');
  });

  it('catches canonical GitHub URL collisions across blob and raw formats', () => {
    const res = checkAgainstCorpus(
      {
        slug: 'fresh-name',
        name: 'FreshShader',
        type: 'component',
        sourceUrl: 'https://raw.githubusercontent.com/acme/shaders/main/src/aurora.tsx',
      },
      BASE_CORPUS,
    );
    expect(res.isDuplicate).toBe(true);
    expect(res.matchType).toBe('source-url');
    expect(res.matchedSource).toBe('live-registry');
  });

  it('catches near-duplicate names including MagneticButton vs MagnetBtn', () => {
    const sim = computeTrigramDice('MagneticButton', 'MagnetBtn');
    expect(sim).toBeGreaterThanOrEqual(DUPLICATE_SIMILARITY_THRESHOLD);

    const res = checkAgainstCorpus(
      { slug: 'magnet-btn', name: 'MagnetBtn', type: 'component', tags: ['magnetic', 'button'] },
      BASE_CORPUS,
    );
    expect(res.isDuplicate).toBe(true);
    expect(res.matchType).toBe('similarity');
    expect(res.matchedSlug).toBe('magnetic-button');
  });

  it('allows genuinely distinct components', () => {
    const res = checkAgainstCorpus(
      {
        slug: 'voronoi-crystal-veil',
        name: 'VoronoiCrystalVeil',
        type: 'component',
        tags: ['voronoi', 'refraction', 'ogl'],
        sourceUrl: 'https://github.com/other/repo/voronoi.tsx',
      },
      BASE_CORPUS,
    );
    expect(res.isDuplicate).toBe(false);
  });

  it('loads isolated registry/sources/*.json markers alongside registry/index.json and skips invalid files', async () => {
    const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-dup-sources-'));
    tempDirs.push(repoRoot);
    fs.mkdirSync(path.join(repoRoot, 'registry', 'sources'), { recursive: true });

    fs.writeFileSync(
      path.join(repoRoot, 'registry', 'index.json'),
      JSON.stringify({
        schemaVersion: 1,
        updatedAt: '2026-12-27T00:00:00.000Z',
        components: [
          {
            slug: 'aurora-caustics',
            displayName: 'Aurora Caustics',
            category: 'Backgrounds',
            tags: ['ogl', 'shader'],
            sourceUrl: null,
          },
        ],
        templates: [],
      }),
    );

    fs.writeFileSync(
      path.join(repoRoot, 'registry', 'sources', 'rim-beam.json'),
      JSON.stringify({
        slug: 'rim-beam',
        name: 'RimBeam',
        type: 'component',
        category: 'Animations',
        tags: ['motion', 'border'],
        sourceUrl: 'https://github.com/magicuidesign/magicui/apps/www/registry/magicui/border-beam.tsx',
        repo: 'magicuidesign/magicui',
        path: 'apps/www/registry/magicui/border-beam.tsx',
        license: 'MIT',
        status: 'pr-opened',
        processedAt: '2026-12-27T14:54:43.092Z',
      }),
    );

    // Malformed JSON and schema-invalid markers should be ignored gracefully
    fs.writeFileSync(path.join(repoRoot, 'registry', 'sources', 'broken.json'), '{not-json');
    fs.writeFileSync(
      path.join(repoRoot, 'registry', 'sources', 'invalid-schema.json'),
      JSON.stringify({ slug: '' }),
    );

    const corpus = await loadDuplicateCorpus({ repoRoot });
    expect(corpus.some((e) => e.source === 'local-index' && e.slug === 'aurora-caustics')).toBe(true);
    expect(corpus.some((e) => e.source === 'source-marker' && e.slug === 'rim-beam')).toBe(true);

    const urlHit = await checkDuplicate(
      {
        slug: 'other-beam',
        name: 'OtherBeam',
        type: 'component',
        sourceUrl:
          'https://raw.githubusercontent.com/magicuidesign/magicui/main/apps/www/registry/magicui/border-beam.tsx',
      },
      { repoRoot },
    );
    expect(urlHit.isDuplicate).toBe(true);
    expect(urlHit.matchType).toBe('source-url');
    expect(urlHit.matchedSource).toBe('source-marker');
    expect(urlHit.matchedSlug).toBe('rim-beam');
  });
});
