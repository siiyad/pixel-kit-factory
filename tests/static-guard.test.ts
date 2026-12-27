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
    fs.writeFileSync(path.join(dir, 'TS-CSS', 'BadBg.tsx'), 'export const BadBg = () => <div />;');
    fs.writeFileSync(path.join(dir, 'TS-CSS', 'BadBg.css'), '/* too short */');
    fs.writeFileSync(path.join(dir, 'JS-CSS', 'BadBg.jsx'), 'export const BadBg = () => <div />;');
    fs.writeFileSync(path.join(dir, 'JS-CSS', 'BadBg.css'), '/* too short */');
    fs.writeFileSync(path.join(dir, 'demo.tsx'), 'export default () => <div />;');
    fs.writeFileSync(path.join(dir, 'meta.json'), '{}');
    fs.writeFileSync(path.join(dir, 'prompt.md'), 'eval("x")');

    const res = scanComponentHygiene({ componentDir: dir, pascalName: 'BadBg', category: 'Backgrounds' });
    expect(res.errors.some((e) => e.includes('ogl import'))).toBe(true);
    expect(res.errors.some((e) => e.includes('WEBGL_lose_context'))).toBe(true);
    expect(res.errors.some((e) => e.includes('too short'))).toBe(true);
    expect(res.errors.some((e) => e.includes('eval()'))).toBe(true);
    expect(res.errors.some((e) => e.includes('transition: all'))).toBe(true);
  });
});
