#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const registryDir = path.join(repoRoot, 'registry');
const componentsRoot = path.join(registryDir, 'components');
const templatesRoot = path.join(registryDir, 'templates');
const previewsRoot = path.join(registryDir, 'previews');
const indexPath = path.join(registryDir, 'index.json');
const generatedPath = path.join(repoRoot, 'sandbox', 'src', 'generated', 'registry.ts');

const ALLOWED_CATEGORIES = ['Backgrounds', 'Text', 'Animations', 'Components', 'Micro'];
const VARIANTS = ['TS-TW', 'JS-TW', 'TS-CSS', 'JS-CSS'];

function toPosix(filePath) {
  return filePath.split(path.sep).join('/');
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function directoryBytes(dirPath) {
  if (!fs.existsSync(dirPath)) return 0;
  let total = 0;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      total += directoryBytes(full);
    } else if (entry.isFile() && !entry.name.endsWith('.zip')) {
      total += fs.statSync(full).size;
    }
  }
  return total;
}

function listPreviews(slug) {
  const dir = path.join(previewsRoot, slug);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((name) => {
      const lower = name.toLowerCase();
      return lower.endsWith('.webp') || lower.endsWith('.png');
    })
    .sort()
    .map((name) => `registry/previews/${slug}/${name}`);
}

function scanComponents() {
  const results = [];
  if (!fs.existsSync(componentsRoot)) return results;

  for (const category of ALLOWED_CATEGORIES) {
    const catDir = path.join(componentsRoot, category);
    if (!fs.existsSync(catDir)) continue;

    const entries = fs
      .readdirSync(catDir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .sort((a, b) => a.name.localeCompare(b.name));

    for (const dirEntry of entries) {
      const folderName = dirEntry.name;
      const itemDir = path.join(catDir, folderName);
      const metaPath = path.join(itemDir, 'meta.json');
      const demoPath = path.join(itemDir, 'demo.tsx');
      if (!fs.existsSync(metaPath) || !fs.existsSync(demoPath)) {
        continue;
      }

      const meta = readJson(metaPath);
      const slug = String(meta.slug || folderName);
      const availableVariants = VARIANTS.filter((variant) =>
        fs.existsSync(path.join(itemDir, variant)),
      );
      const tsTwDir = path.join(itemDir, 'TS-TW');
      const primaryBytes = fs.existsSync(tsTwDir) ? directoryBytes(tsTwDir) : directoryBytes(itemDir);
      const bundleKB =
        typeof meta.bundleKB === 'number' && meta.bundleKB > 0
          ? Number(meta.bundleKB.toFixed(2))
          : Number((primaryBytes / 1024).toFixed(2));

      results.push({
        slug,
        folderName,
        displayName: String(meta.displayName || folderName),
        category,
        description: String(meta.description || ''),
        tags: Array.isArray(meta.tags) ? meta.tags.map(String) : [],
        dependencies: Array.isArray(meta.dependencies) ? meta.dependencies.map(String) : [],
        license: String(meta.license || 'MIT'),
        attribution: meta.attribution ?? null,
        sourceUrl: meta.sourceUrl ?? null,
        bundleKB,
        variants: availableVariants,
        hasPrompt: fs.existsSync(path.join(itemDir, 'prompt.md')),
        propsSchema: Array.isArray(meta.propsSchema) ? meta.propsSchema : [],
        previews: listPreviews(slug),
        entryPath: `registry/components/${category}/${folderName}/demo.tsx`,
        importSpecifier: `@registry/components/${category}/${folderName}/demo`,
      });
    }
  }

  return results.sort((a, b) =>
    a.category === b.category ? a.slug.localeCompare(b.slug) : a.category.localeCompare(b.category),
  );
}

function scanTemplates() {
  const results = [];
  if (!fs.existsSync(templatesRoot)) return results;

  const entries = fs
    .readdirSync(templatesRoot, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .sort((a, b) => a.name.localeCompare(b.name));

  for (const dirEntry of entries) {
    const slug = dirEntry.name;
    const itemDir = path.join(templatesRoot, slug);
    const metaPath = path.join(itemDir, 'meta.json');
    const pagePath = path.join(itemDir, 'TemplatePage.tsx');
    if (!fs.existsSync(metaPath) || !fs.existsSync(pagePath)) {
      continue;
    }

    const meta = readJson(metaPath);
    const sectionsDir = path.join(itemDir, 'sections');
    const sections = fs.existsSync(sectionsDir)
      ? fs
          .readdirSync(sectionsDir)
          .filter((name) => name.endsWith('.tsx'))
          .sort()
          .map((name) => name.replace(/\.tsx$/, ''))
      : [];
    const bytes = directoryBytes(itemDir);
    const bundleKB =
      typeof meta.bundleKB === 'number' && meta.bundleKB > 0
        ? Number(meta.bundleKB.toFixed(2))
        : Number((bytes / 1024).toFixed(2));

    results.push({
      slug: String(meta.slug || slug),
      folderName: slug,
      displayName: String(meta.displayName || slug),
      style: String(meta.style || ''),
      description: String(meta.description || ''),
      tags: Array.isArray(meta.tags) ? meta.tags.map(String) : [],
      dependencies: Array.isArray(meta.dependencies) ? meta.dependencies.map(String) : [],
      license: String(meta.license || 'MIT'),
      sourceUrl: meta.sourceUrl ?? null,
      usedComponents: Array.isArray(meta.usedComponents) ? meta.usedComponents.map(String) : [],
      sections,
      bundleKB,
      hasZip: fs.existsSync(path.join(itemDir, `${slug}.zip`)),
      hasXray: fs.existsSync(path.join(itemDir, 'xray.json')),
      hasPrompt: fs.existsSync(path.join(itemDir, 'prompt.md')),
      previews: listPreviews(slug),
      entryPath: `registry/templates/${slug}/TemplatePage.tsx`,
      importSpecifier: `@registry/templates/${slug}/TemplatePage`,
    });
  }

  return results.sort((a, b) => a.slug.localeCompare(b.slug));
}

function generateRegistryModule(components, templates) {
  const componentLines = components.map(
    (item) => `  {
    slug: ${JSON.stringify(item.slug)},
    displayName: ${JSON.stringify(item.displayName)},
    category: ${JSON.stringify(item.category)},
    description: ${JSON.stringify(item.description)},
    license: ${JSON.stringify(item.license)},
    dependencies: ${JSON.stringify(item.dependencies)},
    bundleKB: ${item.bundleKB},
    propsSchema: ${JSON.stringify(item.propsSchema)},
    loadDemo: () => import(${JSON.stringify(item.importSpecifier)}) as Promise<{ default: ComponentType<Record<string, unknown>> }>,
  },`,
  );

  const templateLines = templates.map(
    (item) => `  {
    slug: ${JSON.stringify(item.slug)},
    displayName: ${JSON.stringify(item.displayName)},
    style: ${JSON.stringify(item.style)},
    description: ${JSON.stringify(item.description)},
    license: ${JSON.stringify(item.license)},
    dependencies: ${JSON.stringify(item.dependencies)},
    usedComponents: ${JSON.stringify(item.usedComponents)},
    sections: ${JSON.stringify(item.sections)},
    bundleKB: ${item.bundleKB},
    loadTemplate: () => import(${JSON.stringify(item.importSpecifier)}) as Promise<{ default: ComponentType }>,
  },`,
  );

  return `// AUTO-GENERATED by scripts/sync-sandbox.mjs — DO NOT EDIT MANUALLY.
import type { ComponentType } from 'react';

export interface PropControlSpec {
  name: string;
  label: string;
  type: 'number' | 'boolean' | 'string' | 'color' | 'select';
  defaultValue: number | boolean | string;
  min?: number;
  max?: number;
  step?: number;
  options?: string[];
  description?: string;
}

export interface SandboxComponentEntry {
  slug: string;
  displayName: string;
  category: 'Backgrounds' | 'Text' | 'Animations' | 'Components' | 'Micro';
  description: string;
  license: string;
  dependencies: string[];
  bundleKB: number;
  propsSchema: PropControlSpec[];
  loadDemo: () => Promise<{ default: ComponentType<Record<string, unknown>> }>;
}

export interface SandboxTemplateEntry {
  slug: string;
  displayName: string;
  style: string;
  description: string;
  license: string;
  dependencies: string[];
  usedComponents: string[];
  sections: string[];
  bundleKB: number;
  loadTemplate: () => Promise<{ default: ComponentType }>;
}

export const SANDBOX_COMPONENTS: SandboxComponentEntry[] = [
${componentLines.join('\n')}
];

export const SANDBOX_TEMPLATES: SandboxTemplateEntry[] = [
${templateLines.join('\n')}
];
`;
}

function main() {
  const components = scanComponents();
  const templates = scanTemplates();

  const indexData = {
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
    components: components.map(({ importSpecifier: _i, ...rest }) => rest),
    templates: templates.map(({ importSpecifier: _i, ...rest }) => rest),
  };

  fs.mkdirSync(path.dirname(indexPath), { recursive: true });
  fs.mkdirSync(path.dirname(generatedPath), { recursive: true });
  fs.writeFileSync(indexPath, JSON.stringify(indexData, null, 2) + '\n', 'utf8');
  fs.writeFileSync(generatedPath, generateRegistryModule(components, templates), 'utf8');

  console.log(
    `[sync-sandbox] Synced ${components.length} component(s) and ${templates.length} template(s) -> ${toPosix(path.relative(repoRoot, indexPath))}`,
  );
}

main();
