import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { ComponentCategory } from './schemas.js';
import { createLogger } from './logger.js';

const logger = createLogger('static-guard');

export interface StaticCheckResult {
  passed: boolean;
  errors: string[];
  warnings: string[];
  notes: string[];
}

const BANNED_CODE_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'eval()', regex: /\beval\s*\(/ },
  { label: 'new Function()', regex: /\bnew\s+Function\s*\(/ },
  { label: 'dangerouslySetInnerHTML', regex: /\bdangerouslySetInnerHTML\b/ },
  { label: 'transition: all', regex: /transition\s*:\s*all\b|transition-all\b/ },
  { label: 'Lorem ipsum filler', regex: /lorem\s+ipsum/i },
];

const BANNED_UNIVERSAL_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  {
    label: 'Placeholder/unreliable stock image URL',
    regex: /https?:\/\/(?:via\.placeholder\.com|placehold\.it|source\.unsplash\.com|picsum\.photos|dummyimage\.com)/i,
  },
  {
    label: 'Hardcoded secret-like token',
    regex: /(?:nvapi-[A-Za-z0-9_-]{16,}|AIza[0-9A-Za-z_-]{24,}|ghp_[0-9A-Za-z]{24,}|sk-[0-9A-Za-z_-]{24,})/,
  },
];

function scanDirectoryHygiene(dirPath: string, codeExts: string[], errors: string[]): void {
  const allFiles = collectFilesRecursive(dirPath, [...codeExts, '.md']);
  for (const filePath of allFiles) {
    const rel = path.relative(dirPath, filePath);
    const content = fs.readFileSync(filePath, 'utf8');
    const isCodeFile = codeExts.some((ext) => filePath.endsWith(ext));
    const patterns = isCodeFile
      ? [...BANNED_CODE_PATTERNS, ...BANNED_UNIVERSAL_PATTERNS]
      : BANNED_UNIVERSAL_PATTERNS;
    for (const pattern of patterns) {
      if (pattern.regex.test(content)) {
        errors.push(`Hygiene violation (${pattern.label}) in ${rel}`);
      }
    }
  }
}

function collectFilesRecursive(dirPath: string, exts: string[]): string[] {
  if (!fs.existsSync(dirPath)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFilesRecursive(full, exts));
    } else if (entry.isFile() && exts.some((ext) => entry.name.endsWith(ext))) {
      results.push(full);
    }
  }
  return results;
}

export function scanComponentHygiene(params: {
  componentDir: string;
  pascalName: string;
  category: ComponentCategory;
  pass?: 1 | 2;
}): { errors: string[]; warnings: string[]; notes: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const notes: string[] = [];
  const pass = params.pass ?? 2;

  const requiredFiles =
    pass === 1
      ? [
          path.join('TS-TW', `${params.pascalName}.tsx`),
          'demo.tsx',
          'meta.json',
        ]
      : [
          path.join('TS-TW', `${params.pascalName}.tsx`),
          path.join('JS-TW', `${params.pascalName}.jsx`),
          path.join('TS-CSS', `${params.pascalName}.tsx`),
          path.join('TS-CSS', `${params.pascalName}.css`),
          path.join('JS-CSS', `${params.pascalName}.jsx`),
          path.join('JS-CSS', `${params.pascalName}.css`),
          'demo.tsx',
          'meta.json',
          'prompt.md',
        ];

  for (const rel of requiredFiles) {
    const full = path.join(params.componentDir, rel);
    if (!fs.existsSync(full)) {
      errors.push(`Missing required component artifact: ${rel}`);
      continue;
    }
    const content = fs.readFileSync(full, 'utf8').trim();
    if (rel.endsWith('.css') && content.length < 40) {
      errors.push(`Standalone stylesheet ${rel} is empty or too short (${content.length} chars).`);
    }
    if (content.length === 0) {
      errors.push(`Artifact ${rel} is empty.`);
    }
  }

  const tsTwPath = path.join(params.componentDir, 'TS-TW', `${params.pascalName}.tsx`);
  if (fs.existsSync(tsTwPath)) {
    const source = fs.readFileSync(tsTwPath, 'utf8');

    if (params.category === 'Backgrounds') {
      const checks: Array<[string, boolean]> = [
        ['ogl import', /from\s*['"]ogl['"]/.test(source)],
        ['uTime uniform', /\buTime\b/.test(source)],
        ['uResolution uniform', /\buResolution\b/.test(source)],
        ['uMouse uniform', /\buMouse\b/.test(source)],
        ['DPR cap <= 2', /devicePixelRatio/.test(source) && /Math\.min\s*\([^)]*2\s*\)/.test(source)],
        ['ResizeObserver', /\bResizeObserver\b/.test(source)],
        ['cancelAnimationFrame cleanup', /\bcancelAnimationFrame\b/.test(source)],
        ['WebGL context disposal (WEBGL_lose_context)', /WEBGL_lose_context/.test(source)],
        ['prefers-reduced-motion handling', /prefers-reduced-motion/.test(source)],
      ];
      for (const [label, ok] of checks) {
        if (!ok) errors.push(`Background shader missing required standard: ${label}`);
      }
      notes.push('Verified OGL WebGL2 shader contract (uniforms, DPR cap, ResizeObserver, disposal).');
    } else if (params.category === 'Text') {
      if (!/from\s*['"]gsap['"]|from\s*['"]@gsap\/react['"]/.test(source)) {
        errors.push('Text component must use gsap / @gsap/react for kinetic typography.');
      }
      if (!/prefers-reduced-motion/.test(source)) {
        errors.push('Text component must respect prefers-reduced-motion.');
      }
      notes.push('Verified GSAP kinetic typography contract.');
    } else {
      if (!/from\s*['"]motion\/react['"]|from\s*['"]gsap['"]|from\s*['"]@gsap\/react['"]/.test(source)) {
        errors.push(`${params.category} component must use motion/react or gsap for real physics/motion.`);
      }
      if (!/prefers-reduced-motion|useReducedMotion|MotionConfig/.test(source)) {
        warnings.push(`${params.category} component does not explicitly check prefers-reduced-motion internally (sandbox MotionConfig applies).`);
      }
      notes.push(`Verified ${params.category} motion library contract.`);
    }
  }

  scanDirectoryHygiene(params.componentDir, ['.ts', '.tsx', '.js', '.jsx', '.css'], errors);

  return { errors, warnings, notes };
}

export function scanTemplateHygiene(params: {
  templateDir: string;
  slug: string;
  minUsedComponents?: number;
}): { errors: string[]; warnings: string[]; notes: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const notes: string[] = [];

  const requiredFiles = [
    'TemplatePage.tsx',
    'xray.json',
    'prompt.md',
    'meta.json',
  ];
  for (const rel of requiredFiles) {
    const full = path.join(params.templateDir, rel);
    if (!fs.existsSync(full)) {
      errors.push(`Missing required template artifact: ${rel}`);
      continue;
    }
    const stat = fs.statSync(full);
    if (stat.size === 0) {
      errors.push(`Template artifact ${rel} is 0 bytes.`);
    }
  }

  // Verify gitignored verification ZIP generated under .tmp/zips/<slug>.zip
  const repoRoot = path.resolve(params.templateDir, '..', '..', '..');
  const tmpZipPath = path.join(repoRoot, '.tmp', 'zips', `${params.slug}.zip`);
  if (!fs.existsSync(tmpZipPath) || fs.statSync(tmpZipPath).size === 0) {
    errors.push(`Missing or empty verification starter ZIP: .tmp/zips/${params.slug}.zip`);
  }

  const requiredSections = [
    'Navbar.tsx',
    'Hero.tsx',
    'LogoStrip.tsx',
    'BentoFeatures.tsx',
    'InteractiveShowcase.tsx',
    'Pricing.tsx',
    'Footer.tsx',
  ];
  const sectionsDir = path.join(params.templateDir, 'sections');
  for (const sectionFile of requiredSections) {
    const full = path.join(sectionsDir, sectionFile);
    if (!fs.existsSync(full)) {
      errors.push(`Missing required template section: sections/${sectionFile}`);
    }
  }

  const metaPath = path.join(params.templateDir, 'meta.json');
  if (fs.existsSync(metaPath)) {
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as { usedComponents?: unknown[] };
    const usedCount = Array.isArray(meta.usedComponents) ? meta.usedComponents.length : 0;
    const minReq = params.minUsedComponents ?? 1;
    if (usedCount < minReq) {
      errors.push(`Template must compose at least ${minReq} verified registry component(s); found ${usedCount}.`);
    } else {
      notes.push(`Template composes ${usedCount} verified registry component(s).`);
    }
  }

  scanDirectoryHygiene(params.templateDir, ['.ts', '.tsx', '.css'], errors);

  return { errors, warnings, notes };
}

function runNodeBin(binFullPath: string, args: string[], cwd: string): { ok: boolean; output: string } {
  const result = spawnSync(process.execPath, [binFullPath, ...args], {
    cwd,
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024,
  });
  const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`.trim();
  return { ok: result.status === 0, output };
}

function runCommand(cmd: string, args: string[], cwd: string): { ok: boolean; output: string } {
  if (cmd === 'node') {
    const result = spawnSync(process.execPath, args, {
      cwd,
      encoding: 'utf8',
      maxBuffer: 10 * 1024 * 1024,
    });
    return { ok: result.status === 0, output: `${result.stdout ?? ''}\n${result.stderr ?? ''}`.trim() };
  }
  if (cmd === 'npx' && args[0] === 'tsc') {
    return runNodeBin(path.join(cwd, 'node_modules', 'typescript', 'bin', 'tsc'), args.slice(1), cwd);
  }
  if (cmd === 'npx' && args[0] === 'eslint') {
    return runNodeBin(path.join(cwd, 'node_modules', 'eslint', 'bin', 'eslint.js'), args.slice(1), cwd);
  }
  if (cmd === 'npm' && args[0] === '--workspace' && args[1] === 'sandbox' && args[2] === 'run' && args[3] === 'build') {
    return runNodeBin(path.join(cwd, 'node_modules', 'vite', 'bin', 'vite.js'), ['build'], path.join(cwd, 'sandbox'));
  }

  const result = spawnSync(cmd, args, {
    cwd,
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024,
  });
  const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`.trim();
  return { ok: result.status === 0, output };
}

export function runStep1StaticGate(params: {
  repoRoot: string;
  targetType: 'component' | 'template';
  targetDir: string;
  eslintTargets: string[];
  componentSpec?: { pascalName: string; category: ComponentCategory; pass?: 1 | 2 };
  templateSpec?: { slug: string; minUsedComponents?: number };
}): StaticCheckResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const notes: string[] = [];

  logger.info(
    `Running Step 1 static/hygiene/build gate for ${params.targetType}${params.componentSpec?.pass ? ` (pass ${params.componentSpec.pass})` : ''}`,
  );

  // 1. Hygiene scan
  const hygiene =
    params.targetType === 'component' && params.componentSpec
      ? scanComponentHygiene({
          componentDir: params.targetDir,
          pascalName: params.componentSpec.pascalName,
          category: params.componentSpec.category,
          pass: params.componentSpec.pass ?? 2,
        })
      : params.templateSpec
        ? scanTemplateHygiene({
            templateDir: params.targetDir,
            slug: params.templateSpec.slug,
            minUsedComponents: params.templateSpec.minUsedComponents,
          })
        : { errors: ['Invalid Step 1 spec.'], warnings: [], notes: [] };

  errors.push(...hygiene.errors);
  warnings.push(...hygiene.warnings);
  notes.push(...hygiene.notes);

  if (errors.length > 0) {
    return { passed: false, errors, warnings, notes };
  }

  // 2. Sync sandbox registry
  const syncRes = runCommand('node', ['scripts/sync-sandbox.mjs'], params.repoRoot);
  if (!syncRes.ok) {
    errors.push(`sync-sandbox.mjs failed:\n${syncRes.output.slice(-1200)}`);
    return { passed: false, errors, warnings, notes };
  }
  notes.push('sync-sandbox.mjs succeeded.');

  // 3. TypeScript check (root + sandbox)
  const tscRoot = runCommand('npx', ['tsc', '-p', 'tsconfig.json', '--noEmit'], params.repoRoot);
  if (!tscRoot.ok) {
    errors.push(`Root TypeScript check failed:\n${tscRoot.output.slice(-1500)}`);
  }
  const tscSandbox = runCommand('npx', ['tsc', '-p', 'sandbox/tsconfig.json', '--noEmit'], params.repoRoot);
  if (!tscSandbox.ok) {
    errors.push(`Sandbox TypeScript check failed:\n${tscSandbox.output.slice(-1500)}`);
  }
  if (tscRoot.ok && tscSandbox.ok) {
    notes.push('TypeScript checks (bots + sandbox + registry) passed.');
  }

  // 4. ESLint check on targets
  if (params.eslintTargets.length > 0) {
    const eslintRes = runCommand('npx', ['eslint', ...params.eslintTargets], params.repoRoot);
    if (!eslintRes.ok) {
      errors.push(`ESLint failed:\n${eslintRes.output.slice(-1500)}`);
    } else {
      notes.push('ESLint passed with 0 errors.');
    }
  }

  // 5. Vite production build of sandbox
  const buildRes = runCommand('npm', ['--workspace', 'sandbox', 'run', 'build'], params.repoRoot);
  if (!buildRes.ok) {
    errors.push(`Sandbox Vite build failed:\n${buildRes.output.slice(-1500)}`);
  } else {
    notes.push('Sandbox Vite production build passed.');
  }

  return {
    passed: errors.length === 0,
    errors,
    warnings,
    notes,
  };
}
