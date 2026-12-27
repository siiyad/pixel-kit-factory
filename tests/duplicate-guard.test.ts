import { describe, expect, it } from 'vitest';
import {
  DUPLICATE_SIMILARITY_THRESHOLD,
  checkAgainstCorpus,
  computeTrigramDice,
  type DuplicateCorpusEntry,
} from '../bots/shared/duplicate-guard.js';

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
});
