import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { scanComponentHygiene } from '../bots/shared/static-guard.js';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('static-guard', () => {
  it('rejects Backgrounds missing WebGL2 disposal, empty CSS, and banned patterns', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-static-'));
    tempDirs.push(dir);
    for (const sub of ['TS-TW', 'JS-TW', 'TS-CSS', 'JS-CSS']) {
      fs.mkdirSync(path.join(dir, sub), { recursive: true });
    }
    fs.writeFileSync(path.join(dir, 'TS-TW', 'BadBg.tsx'), 'export const BadBg = () => <div className="transition-all" />;');
    fs.writeFileSync(path.join(dir, 'JS-TW', 'BadBg.jsx'), 'export const BadBg = () => <div />;');
    fs.writeFileSync(path.join(dir, 'TS-CSS', 'BadBg.tsx'), 'export const BadBg = () => { eval("x"); return <div />; };');
    fs.writeFileSync(path.join(dir, 'TS-CSS', 'BadBg.css'), '/* too short */');
    fs.writeFileSync(path.join(dir, 'JS-CSS', 'BadBg.jsx'), 'export const BadBg = () => <div />;');
    fs.writeFileSync(path.join(dir, 'JS-CSS', 'BadBg.css'), '/* too short */');
    fs.writeFileSync(path.join(dir, 'demo.tsx'), 'export default () => <div />;');
    fs.writeFileSync(path.join(dir, 'meta.json'), '{}');
    fs.writeFileSync(path.join(dir, 'prompt.md'), 'Do not use transition: all or eval("x").');

    const res = scanComponentHygiene({ componentDir: dir, pascalName: 'BadBg', category: 'Backgrounds' });
    expect(res.errors.some((e) => e.includes('ogl import'))).toBe(true);
    expect(res.errors.some((e) => e.includes('WEBGL_lose_context'))).toBe(true);
    expect(res.errors.some((e) => e.includes('too short'))).toBe(true);
    expect(res.errors.some((e) => e.includes('eval()') && e.includes('BadBg.tsx'))).toBe(true);
    expect(res.errors.some((e) => e.includes('prompt.md'))).toBe(false);
    expect(res.errors.some((e) => e.includes('transition: all') && e.includes('TS-TW'))).toBe(true);
  });

  it('allows code/CSS hygiene prose in prompt.md while still rejecting it in .css/.tsx and rejecting secrets/URLs in prompt.md', () => {
    const createBaseComponent = (cssRule: string, promptText: string): string => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-docs-'));
      tempDirs.push(dir);
      for (const sub of ['TS-TW', 'JS-TW', 'TS-CSS', 'JS-CSS']) {
        fs.mkdirSync(path.join(dir, sub), { recursive: true });
      }
      const motionComponent = `import { motion } from 'motion/react';\nexport const GlassCard = () => <motion.div />;\nexport default GlassCard;\n`;
      fs.writeFileSync(path.join(dir, 'TS-TW', 'GlassCard.tsx'), motionComponent);
      fs.writeFileSync(path.join(dir, 'JS-TW', 'GlassCard.jsx'), motionComponent);
      fs.writeFileSync(path.join(dir, 'TS-CSS', 'GlassCard.tsx'), motionComponent);
      fs.writeFileSync(path.join(dir, 'TS-CSS', 'GlassCard.css'), cssRule);
      fs.writeFileSync(path.join(dir, 'JS-CSS', 'GlassCard.jsx'), motionComponent);
      fs.writeFileSync(path.join(dir, 'JS-CSS', 'GlassCard.css'), '.glass-card { display: flex; position: relative; overflow: hidden; }');
      fs.writeFileSync(path.join(dir, 'demo.tsx'), 'export default function Demo() { return <div />; }\n');
      fs.writeFileSync(path.join(dir, 'meta.json'), '{"slug":"glass-card"}\n');
      fs.writeFileSync(path.join(dir, 'prompt.md'), promptText);
      return dir;
    };

    const cleanDir = createBaseComponent(
      '.glass-card { display: flex; transition: transform 0.2s ease, opacity 0.2s ease; }',
      '# GlassCard\n\nAvoid transition: all, transition-all, eval("x"), and dangerouslySetInnerHTML.\n',
    );
    const cleanRes = scanComponentHygiene({ componentDir: cleanDir, pascalName: 'GlassCard', category: 'Components' });
    expect(cleanRes.errors).toEqual([]);

    const badCssDir = createBaseComponent(
      '.glass-card { display: flex; transition: all 0.2s ease; position: relative; }',
      '# GlassCard\n\nAvoid transition: all.\n',
    );
    const badCssRes = scanComponentHygiene({ componentDir: badCssDir, pascalName: 'GlassCard', category: 'Components' });
    expect(badCssRes.errors.some((e) => e.includes('transition: all') && e.includes('GlassCard.css'))).toBe(true);
    expect(badCssRes.errors.some((e) => e.includes('prompt.md'))).toBe(false);

    const badPromptDir = createBaseComponent(
      '.glass-card { display: flex; transition: transform 0.2s ease, opacity 0.2s ease; }',
      '# GlassCard\n\nImage: https://via.placeholder.com/600x400\nToken: ghp_1234567890abcdefghijklmnop\n',
    );
    const badPromptRes = scanComponentHygiene({ componentDir: badPromptDir, pascalName: 'GlassCard', category: 'Components' });
    expect(badPromptRes.errors.some((e) => e.includes('Placeholder/unreliable stock image URL') && e.includes('prompt.md'))).toBe(true);
    expect(badPromptRes.errors.some((e) => e.includes('Hardcoded secret-like token') && e.includes('prompt.md'))).toBe(true);
  });
});
