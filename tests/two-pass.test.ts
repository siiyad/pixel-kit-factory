import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { executeTwoPassComponentFlow } from '../bots/component-bot/generator.js';
import { formatQueueIssueBody, parseQueueIssueBody } from '../bots/scout.js';
import { scanComponentHygiene } from '../bots/shared/static-guard.js';
import {
  normalizeCssColorToHex,
  summarizeComputedTokenSamples,
} from '../bots/site-bot/extract-blueprint.js';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('2-pass component ordering', () => {
  it('NEVER calls Pass 2 when Pass 1 fails Step 1/2/3 after max retries', async () => {
    const events: string[] = [];
    const runPass2Package = vi.fn(async () => {
      events.push('pass2');
      return { packaged: true };
    });

    const res = await executeTwoPassComponentFlow({
      maxRetries: 2,
      initialCore: { v: 0 },
      runPass1Checks: async (core, attempt) => {
        events.push(`pass1-check-a${attempt}-v${core.v}`);
        return {
          ok: false,
          stage: 'step3',
          reason: 'Vision score 7.2/10 < 8.5',
          fixInstructions: 'Use Midnight Cobalt rim.',
        };
      },
      repairCore: async (core) => {
        events.push(`repair-v${core.v}`);
        return { v: core.v + 1 };
      },
      runPass2Package,
      verifyPass2: async () => ({ ok: true }),
    });

    expect(res.ok).toBe(false);
    expect(runPass2Package).not.toHaveBeenCalled();
    expect(events).toEqual([
      'pass1-check-a0-v0',
      'repair-v0',
      'pass1-check-a1-v1',
      'repair-v1',
      'pass1-check-a2-v2',
    ]);
  });

  it('calls Pass 2 strictly AFTER Pass 1 passes (including after a repair)', async () => {
    const events: string[] = [];

    const res = await executeTwoPassComponentFlow({
      maxRetries: 2,
      initialCore: { v: 0 },
      runPass1Checks: async (core) => {
        events.push(`pass1-check-v${core.v}`);
        if (core.v === 0) {
          return {
            ok: false,
            stage: 'step2',
            reason: 'Slider did not update canvas',
            fixInstructions: 'Wire speed prop to uSpeed uniform.',
          };
        }
        return { ok: true };
      },
      repairCore: async (core) => {
        events.push(`repair-v${core.v}`);
        return { v: core.v + 1 };
      },
      runPass2Package: async (verifiedCore) => {
        events.push(`pass2-v${verifiedCore.v}`);
        return { promptMd: 'A-to-Z blueprint' };
      },
      verifyPass2: async () => {
        events.push('verify-pass2');
        return { ok: true };
      },
    });

    expect(res.ok).toBe(true);
    expect(res.repairPasses).toBe(1);
    expect(events).toEqual([
      'pass1-check-v0',
      'repair-v0',
      'pass1-check-v1',
      'pass2-v1',
      'verify-pass2',
    ]);
  });

  it('static-guard pass 1 validates only TS-TW, demo.tsx, and meta.json', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-pass1-'));
    tempDirs.push(dir);
    fs.mkdirSync(path.join(dir, 'TS-TW'), { recursive: true });
    fs.writeFileSync(
      path.join(dir, 'TS-TW', 'GlassDock.tsx'),
      `import { motion } from 'motion/react';\nexport const GlassDock = () => <motion.div />;\nexport default GlassDock;\n`,
    );
    fs.writeFileSync(path.join(dir, 'demo.tsx'), `export default function Demo() { return <div />; }\n`);
    fs.writeFileSync(path.join(dir, 'meta.json'), `{"slug":"glass-dock"}\n`);

    const pass1 = scanComponentHygiene({
      componentDir: dir,
      pascalName: 'GlassDock',
      category: 'Components',
      pass: 1,
    });
    expect(pass1.errors).toEqual([]);

    const pass2 = scanComponentHygiene({
      componentDir: dir,
      pascalName: 'GlassDock',
      category: 'Components',
      pass: 2,
    });
    expect(pass2.errors.some((e) => e.includes('prompt.md'))).toBe(true);
    expect(pass2.errors.some((e) => e.includes('JS-TW'))).toBe(true);
  });
});

describe('extract-blueprint & scout queue helpers', () => {
  it('normalizes CSS colors and summarizes computed design tokens', () => {
    expect(normalizeCssColorToHex('rgb(6, 9, 19)')).toBe('#060913');
    expect(normalizeCssColorToHex('rgba(59, 130, 246, 0.9)')).toBe('#3B82F6');
    expect(normalizeCssColorToHex('rgba(0, 0, 0, 0)')).toBeNull();
    expect(normalizeCssColorToHex('#0d9')).toBe('#00DD99');

    const summary = summarizeComputedTokenSamples(
      [
        {
          fontFamily: '"Instrument Sans", sans-serif',
          borderRadius: '24px',
          padding: '24px 32px',
          gap: '16px',
          backgroundColor: 'rgb(6, 9, 19)',
          color: 'rgb(242, 245, 250)',
          transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
          transitionDuration: '0.28s',
        },
      ],
      'rgb(6, 9, 19)',
    );
    expect(summary.themeHint).toBe('dark');
    expect(summary.fontFamilies).toContain('Instrument Sans');
    expect(summary.radii).toContain('24px');
    expect(summary.hexPalette).toContain('#060913');
    expect(summary.transitionCurves[0]).toContain('cubic-bezier(0.22, 1, 0.36, 1)');
  });

  it('round-trips scout queue issue payload cleanly', () => {
    const payload = {
      schemaVersion: 1 as const,
      kind: 'component' as const,
      mode: 'mit' as const,
      name: 'GlassDock',
      slug: 'glass-dock',
      category: 'Components' as const,
      repo: 'magicuidesign/magicui',
      path: 'apps/www/registry/magicui/dock.tsx',
      tags: ['mit', 'dock'],
      license: 'MIT',
      enqueuedAt: '2026-12-27T12:00:00.000Z',
    };
    const body = formatQueueIssueBody(payload);
    expect(parseQueueIssueBody(body)).toEqual(payload);
  });
});
