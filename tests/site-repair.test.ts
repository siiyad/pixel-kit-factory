import { describe, expect, it, vi } from 'vitest';
import {
  parseFailingSiteFiles,
  runSiteStep1WithTargetedRepair,
} from '../bots/site-bot/generator.js';
import { validateAndFixLucideImports } from '../bots/shared/lucide-validator.js';
import { formatStepSummaryMarkdown } from '../bots/shared/step-summary.js';

describe('site-bot targeted Step 1 file-level repair', () => {
  it('parses failing tsc, Vite, ESLint, and hygiene errors to ONLY affected files', () => {
    const sampleError = `Sandbox TypeScript check failed:
registry/templates/halcyon-acoustics/sections/BentoFeatures.tsx(60,5): error TS2322: Type 'LucideIcon' is not assignable to type 'ComponentType<{ size?: number | undefined; color?: string | undefined; 'aria-hidden'?: string | undefined; }>'.
  Type 'ForwardRefExoticComponent<...>' is not assignable to type 'ComponentClass<...>'.
registry/templates/halcyon-acoustics/sections/Footer.tsx(4,10): error TS2305: Module '"lucide-react"' has no exported member 'Github'.
registry/templates/halcyon-acoustics/sections/Footer.tsx(4,18): error TS2305: Module '"lucide-react"' has no exported member 'Twitter'.; Sandbox Vite build failed:
[MISSING_EXPORT] "Twitter" is not exported by "../node_modules/lucide-react/dist/esm/lucide-react.mjs".
   ╭─[ ../registry/templates/halcyon-acoustics/sections/Footer.tsx:4:18 ]
Hygiene violation (transition: all) in sections/Footer.tsx`;

    const failing = parseFailingSiteFiles(sampleError, 'halcyon-acoustics');
    expect(failing.map((f) => f.target)).toEqual(['BentoFeatures', 'Footer']);

    const bento = failing.find((f) => f.target === 'BentoFeatures')!;
    expect(bento.relPath).toBe('sections/BentoFeatures.tsx');
    expect(bento.errors.some((e) => e.includes('TS2322'))).toBe(true);

    const footer = failing.find((f) => f.target === 'Footer')!;
    expect(footer.relPath).toBe('sections/Footer.tsx');
    expect(footer.errors.some((e) => e.includes('Github'))).toBe(true);
    expect(footer.errors.some((e) => e.includes('MISSING_EXPORT'))).toBe(true);
    expect(footer.errors.some((e) => e.includes('transition: all'))).toBe(true);
  });

  it('repairs ONLY the single failing file across up to 2 attempts without regenerating all 7 sections', async () => {
    const sections = new Map<string, string>([
      ['Navbar', 'export const Navbar = () => <nav />;'],
      ['Hero', 'export const Hero = () => <section />;'],
      ['LogoStrip', 'export const LogoStrip = () => <section />;'],
      ['BentoFeatures', 'export const BentoFeatures = () => <section />;'],
      ['InteractiveShowcase', 'export const InteractiveShowcase = () => <section />;'],
      ['Pricing', 'export const Pricing = () => <section />;'],
      ['Footer', `import { Github } from 'lucide-react';\nexport const Footer = (p: { icon: BadType }) => <Github />;`],
    ]);

    const repairedCalls: Array<{ attempt: number; targets: string[] }> = [];
    const lucideCalls: number[] = [];

    const outcome = await runSiteStep1WithTargetedRepair({
      templateSlug: 'halcyon-acoustics',
      maxTargetedRepairs: 2,
      applyLucideValidator: () => {
        lucideCalls.push(1);
        for (const [k, code] of sections.entries()) {
          sections.set(k, validateAndFixLucideImports(code, { repoRoot: process.cwd() }).code);
        }
      },
      writeSnapshot: async () => 42.5,
      runStep1: () => {
        const footer = sections.get('Footer')!;
        if (footer.includes('Github')) {
          return {
            passed: false,
            errors: [
              `registry/templates/halcyon-acoustics/sections/Footer.tsx(1,10): error TS2305: Module '"lucide-react"' has no exported member 'Github'.`,
            ],
            notes: [],
          };
        }
        if (footer.includes('BadType')) {
          return {
            passed: false,
            errors: [
              `registry/templates/halcyon-acoustics/sections/Footer.tsx(2,38): error TS2304: Cannot find name 'BadType'.`,
            ],
            notes: [],
          };
        }
        return { passed: true, errors: [], notes: ['tsc ok', 'vite build ok'] };
      },
      repairFiles: async (failingFiles, attempt) => {
        repairedCalls.push({ attempt, targets: failingFiles.map((f) => f.target) });
        for (const file of failingFiles) {
          if (file.target === 'Footer') {
            sections.set(
              'Footer',
              `import { Code2 } from 'lucide-react';\nexport const Footer = () => <Code2 />;`,
            );
          }
        }
      },
    });

    expect(outcome.passed).toBe(true);
    expect(outcome.repairAttempts).toBe(1);
    expect(outcome.repairedTargets).toEqual(['sections/Footer.tsx']);
    expect(repairedCalls).toEqual([{ attempt: 1, targets: ['Footer'] }]);
    // lucide-validator ran before initial Step 1 AND after the repair pass
    expect(lucideCalls.length).toBe(2);
    // All 6 healthy sections were NEVER touched
    expect(sections.get('Navbar')).toBe('export const Navbar = () => <nav />;');
    expect(sections.get('Hero')).toBe('export const Hero = () => <section />;');
    expect(sections.get('Pricing')).toBe('export const Pricing = () => <section />;');
    expect(sections.get('Footer')).toContain('Code2');
  });

  it('caps targeted Step 1 repairs at 2 attempts and reports failure cleanly', async () => {
    const repairSpy = vi.fn(async () => undefined);
    const outcome = await runSiteStep1WithTargetedRepair({
      templateSlug: 'halcyon-acoustics',
      maxTargetedRepairs: 2,
      applyLucideValidator: () => undefined,
      writeSnapshot: async () => 30,
      runStep1: () => ({
        passed: false,
        errors: [
          `registry/templates/halcyon-acoustics/sections/Footer.tsx(10,5): error TS2322: Still broken.`,
        ],
        notes: [],
      }),
      repairFiles: repairSpy,
    });

    expect(outcome.passed).toBe(false);
    expect(outcome.repairAttempts).toBe(2);
    expect(repairSpy).toHaveBeenCalledTimes(2);
  });

  it('formats clear Markdown table for GITHUB_STEP_SUMMARY', () => {
    const md = formatStepSummaryMarkdown({
      title: 'Site Factory Run Summary',
      builtCount: 1,
      llmCallsUsed: 12,
      maxLlmCalls: 45,
      rows: [
        {
          candidate: 'Halcyon Acoustics',
          slug: 'halcyon-acoustics',
          licenseOrigin: 'MIT / original-create',
          pass1Providers: 'gemini-text-primary:gemini-3.5-flash-lite',
          pass2Providers: 'vision:gemini-3.5-flash-lite',
          step1Result: 'PASS',
          step2Result: 'PASS',
          visionScore: '9.1/10',
          outcome: 'https://github.com/siiyad/pixel-kit-factory/pull/5',
        },
      ],
    });
    expect(md).toContain('## Site Factory Run Summary');
    expect(md).toContain('`12/45`');
    expect(md).toContain('9.1/10');
    expect(md).toContain('https://github.com/siiyad/pixel-kit-factory/pull/5');
  });
});
