import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  GLACIER_MIST,
  MIDNIGHT_COBALT,
  VISION_PASS_THRESHOLD,
  buildAZVibeCoderPromptTemplate,
  hasHardRejectVisionDefect,
  isBannedAiClicheName,
  validateStudioName,
} from '../bots/shared/design-system.js';

describe('design-system (Liquid Glass & studio naming)', () => {
  it('enforces Midnight Cobalt and Glacier Mist tokens with Vision >= 8.5', () => {
    expect(MIDNIGHT_COBALT.bg).toBe('#060913');
    expect(MIDNIGHT_COBALT.accent).toBe('#3B82F6');
    expect(GLACIER_MIST.bg).toBe('#F2F5F8');
    expect(GLACIER_MIST.accent).toBe('#0D9488');
    expect(VISION_PASS_THRESHOLD).toBe(8.5);
  });

  it('rejects banned AI cliché names, multi-word bloat, and numeric suffixes', () => {
    expect(isBannedAiClicheName('CyberNeonCard')).toBe(true);
    expect(isBannedAiClicheName('UltraGlow')).toBe(true);
    expect(isBannedAiClicheName('QuantumMatrix')).toBe(true);
    expect(isBannedAiClicheName('HyperOrbitalButton')).toBe(true);
    expect(isBannedAiClicheName('NexusPulse2077')).toBe(true);
    expect(validateStudioName('VeryLongThreeWordName').valid).toBe(false);
    expect(validateStudioName('GlassCardV2').valid).toBe(false);
  });

  it('accepts restrained 2-word studio names', () => {
    for (const good of ['AuroraCaustics', 'GlassDock', 'CobaltLens', 'MagneticField', 'SlidingTabs', 'RimBeam']) {
      expect(validateStudioName(good)).toMatchObject({ valid: true });
    }
  });

  it('validates every component seed-catalog name passes studio naming rules', () => {
    const catalogPath = path.resolve('bots/component-bot/seed-catalog.json');
    const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8')) as {
      mitCandidates: Array<{ name: string }>;
      concepts: Array<{ name: string }>;
    };
    const failures: string[] = [];
    for (const entry of [...catalog.mitCandidates, ...catalog.concepts]) {
      const check = validateStudioName(entry.name);
      if (!check.valid) {
        failures.push(`${entry.name}: ${check.reasons.join('; ')}`);
      }
    }
    expect(failures).toEqual([]);
  });

  it('detects hard-reject Vision defects', () => {
    expect(hasHardRejectVisionDefect(['Cards look boxy with sharp edges'])).toBe('boxy wireframe layout');
    expect(hasHardRejectVisionDefect(['Uses purple-neon AI gradient'])).toBe('generic AI styling');
    expect(hasHardRejectVisionDefect(['Static render lacking motion craft'])).toBe('lacking motion/hover craft');
    expect(hasHardRejectVisionDefect(['Shows subtle neumorphism shading'])).toBe('neumorphism');
    expect(hasHardRejectVisionDefect(['Minor kerning tweak on mobile'])).toBeNull();
  });

  it('builds a complete A-to-Z Vibe Coder prompt.md blueprint', () => {
    const md = buildAZVibeCoderPromptTemplate({
      displayName: 'CobaltLens',
      slug: 'cobalt-lens',
      category: 'Animations',
      description: 'Optical glass lens card with damped pointer tilt.',
      dependencies: ['motion'],
      license: 'MIT',
      propsSchema: [{ name: 'intensity', label: 'Intensity', type: 'number', defaultValue: 1 }],
      tsTwCode: 'export function CobaltLens() { return <div />; }',
    });
    expect(md).toContain('## 1. File Tree');
    expect(md).toContain('npm install motion');
    expect(md).toContain('#060913');
    expect(md).toContain('#3B82F6');
    expect(md).toContain('#F2F5F8');
    expect(md).toContain('#0D9488');
    expect(md).toContain('20px–28px');
    expect(md).toContain('prefers-reduced-motion');
    expect(md).toContain('export function CobaltLens()');
  });
});
