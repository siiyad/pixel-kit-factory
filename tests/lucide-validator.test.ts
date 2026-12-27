import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { normalizeComponentDemoImport } from '../bots/component-bot/generator.js';
import {
  fixLucideImportsInDirectory,
  getLucideExportsSync,
  validateAndFixLucideImports,
} from '../bots/shared/lucide-validator.js';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('lucide-validator', () => {
  it('inspects real installed lucide-react exports and confirms removed brand icons are absent', () => {
    const exportsSet = getLucideExportsSync(process.cwd());
    expect(exportsSet.size).toBeGreaterThan(500);
    expect(exportsSet.has('ArrowRight')).toBe(true);
    expect(exportsSet.has('Layers')).toBe(true);
    expect(exportsSet.has('Check')).toBe(true);
    expect(exportsSet.has('Code2')).toBe(true);
    expect(exportsSet.has('Globe')).toBe(true);
    expect(exportsSet.has('Share2')).toBe(true);
    expect(exportsSet.has('ArrowUpRight')).toBe(true);
    expect(exportsSet.has('Github')).toBe(false);
    expect(exportsSet.has('Twitter')).toBe(false);
  });

  it('replaces removed brand icons and unknown icons while preserving valid icons and type imports', () => {
    const input = `import type { LucideIcon } from 'lucide-react';
import { Github, Twitter, Linkedin, Figma, ArrowRight, Layers, Check, NonExistentBrand } from 'lucide-react';

export const links: Array<{ label: string; icon: LucideIcon }> = [
  { label: 'Github', icon: Github },
  { label: 'Twitter', icon: Twitter },
  { label: 'Linkedin', icon: Linkedin },
  { label: 'Figma', icon: Figma },
  { label: 'Other', icon: NonExistentBrand },
];

export function FooterIcons() {
  return (
    <div>
      <Github className="h-4 w-4" />
      <Twitter className="h-4 w-4" />
      <ArrowRight className="h-4 w-4" />
      <Layers className="h-4 w-4" />
      <Check className="h-4 w-4" />
      {/* Keep obj.Github and literal "Twitter" intact */}
      <span>{meta.Github}</span>
    </div>
  );
}
`;

    const res = validateAndFixLucideImports(input, { repoRoot: process.cwd() });
    expect(res.modified).toBe(true);
    expect(res.replacements).toEqual([
      { from: 'Github', to: 'Code2' },
      { from: 'Twitter', to: 'Globe' },
      { from: 'Linkedin', to: 'Share2' },
      { from: 'Figma', to: 'PenTool' },
      { from: 'NonExistentBrand', to: 'ArrowUpRight' },
    ]);

    // Type-only import preserved verbatim
    expect(res.code).toContain("import type { LucideIcon } from 'lucide-react';");
    // Runtime import updated cleanly with valid icons preserved
    expect(res.code).toContain(
      "import { Code2, Globe, Share2, PenTool, ArrowRight, Layers, Check, ArrowUpRight } from 'lucide-react';",
    );
    // JSX & identifier references replaced
    expect(res.code).toContain('<Code2 className="h-4 w-4" />');
    expect(res.code).toContain('<Globe className="h-4 w-4" />');
    expect(res.code).toContain('{ label: \'Other\', icon: ArrowUpRight }');
    expect(res.code).toContain('<ArrowRight className="h-4 w-4" />');
    // String literals, comments, and member accesses preserved
    expect(res.code).toContain("label: 'Github'");
    expect(res.code).toContain("label: 'Twitter'");
    expect(res.code).toContain('{meta.Github}');
    expect(res.code).toContain('/* Keep obj.Github and literal "Twitter" intact */');
  });

  it('handles aliased imports, mixed type specifiers, and deduplicates overlapping replacements', () => {
    const input = `import { type LucideIcon, Github, Code2, Twitter as XMark } from 'lucide-react';

export function Bar({ Icon }: { Icon: LucideIcon }) {
  return (
    <div>
      <Github />
      <Code2 />
      <XMark />
      <Icon />
    </div>
  );
}
`;
    const res = validateAndFixLucideImports(input, { repoRoot: process.cwd() });
    expect(res.modified).toBe(true);
    expect(res.code).toContain(
      "import { type LucideIcon, Code2, Globe as XMark } from 'lucide-react';",
    );
    expect(res.code).not.toContain('<Github />');
    expect(res.code).toContain('<XMark />');
    expect((res.code.match(/<Code2 \/>/g) ?? []).length).toBe(2);
  });

  it('rewrites files in a directory across .ts/.tsx/.js/.jsx', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-lucide-'));
    tempDirs.push(dir);
    fs.writeFileSync(
      path.join(dir, 'Footer.tsx'),
      `import { Github, Check } from 'lucide-react';\nexport const Footer = () => <Github />;\n`,
    );
    fs.writeFileSync(
      path.join(dir, 'Clean.jsx'),
      `import { ArrowRight } from 'lucide-react';\nexport const Clean = () => <ArrowRight />;\n`,
    );

    const summary = fixLucideImportsInDirectory(dir, { repoRoot: process.cwd() });
    expect(summary.filesScanned).toBe(2);
    expect(summary.filesModified).toBe(1);
    expect(summary.replacements).toEqual([{ file: 'Footer.tsx', from: 'Github', to: 'Code2' }]);
    expect(fs.readFileSync(path.join(dir, 'Footer.tsx'), 'utf8')).toContain('<Code2 />');
  });

  it('normalizes hallucinated demo.tsx component import paths to ./TS-TW/<PascalName>', () => {
    expect(
      normalizeComponentDemoImport(
        `import DriftMarquee from './DriftMarquee';\nexport default () => <DriftMarquee />;`,
        'DriftMarquee',
      ),
    ).toContain("from './TS-TW/DriftMarquee'");

    expect(
      normalizeComponentDemoImport(
        `import { BentoLayout } from "./bento-layout";\nexport default () => <BentoLayout />;`,
        'BentoLayout',
      ),
    ).toContain('from "./TS-TW/BentoLayout"');

    // Does not touch already-correct or external imports
    const alreadyOk = `import React from 'react';\nimport RimBeam from './TS-TW/RimBeam';\n`;
    expect(normalizeComponentDemoImport(alreadyOk, 'RimBeam')).toBe(alreadyOk);
  });
});
