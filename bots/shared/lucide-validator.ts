import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { createLogger } from './logger.js';

const logger = createLogger('lucide-validator');

const BRAND_ICON_REPLACEMENTS: Record<string, string> = {
  Github: 'Code2',
  Twitter: 'Globe',
  Linkedin: 'Share2',
  Facebook: 'Globe',
  Instagram: 'Camera',
  Youtube: 'Play',
  Slack: 'MessageSquare',
  Discord: 'MessageSquare',
  Twitch: 'Radio',
  Gitlab: 'GitBranch',
  Figma: 'PenTool',
  Dribbble: 'Globe',
  Chrome: 'Globe',
  Codepen: 'Code2',
  Codesandbox: 'Box',
};

const FALLBACK_CANDIDATES = ['ArrowUpRight', 'Globe', 'Code2'];
const CODE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx']);

const exportsCache = new Map<string, Set<string>>();

/**
 * Loads the actual runtime exported symbol names from the installed `lucide-react` package.
 */
export function getLucideExportsSync(repoRoot?: string): Set<string> {
  const cacheKey = repoRoot ? path.resolve(repoRoot) : '__default__';
  const cached = exportsCache.get(cacheKey);
  if (cached) return cached;

  const anchor = repoRoot
    ? path.join(path.resolve(repoRoot), 'package.json')
    : import.meta.url;

  try {
    const req = createRequire(anchor);
    const mod = req('lucide-react') as Record<string, unknown>;
    const keys = new Set(Object.keys(mod));
    if (keys.size > 0) {
      exportsCache.set(cacheKey, keys);
      return keys;
    }
  } catch (err) {
    logger.warn('createRequire("lucide-react") failed; falling back to ESM export scan.', err);
  }

  // Fallback: parse `export { ... }` names from lucide-react's ESM entry file
  try {
    const req = createRequire(anchor);
    const pkgPath = req.resolve('lucide-react/package.json');
    const esmPath = path.join(path.dirname(pkgPath), 'dist', 'esm', 'lucide-react.mjs');
    const esm = fs.readFileSync(esmPath, 'utf8');
    const keys = new Set<string>();
    const exportBlockRe = /export\s*\{([^}]+)\}/g;
    let blockMatch: RegExpExecArray | null;
    while ((blockMatch = exportBlockRe.exec(esm)) !== null) {
      const inner = blockMatch[1] ?? '';
      for (const rawSpec of inner.split(',')) {
        const spec = rawSpec.trim();
        if (!spec) continue;
        const asMatch = spec.match(/\bas\s+([A-Za-z_$][A-Za-z0-9_$]*)$/);
        const name = asMatch?.[1] ?? spec;
        if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name)) {
          keys.add(name);
        }
      }
    }
    if (keys.size > 0) {
      exportsCache.set(cacheKey, keys);
      return keys;
    }
  } catch (err) {
    logger.warn('Could not inspect lucide-react ESM exports; using built-in safe icon check.', err);
  }

  throw new Error('Unable to inspect installed lucide-react exports.');
}

function resolveReplacementIcon(invalidName: string, validExports: Set<string>): string {
  const mapped = BRAND_ICON_REPLACEMENTS[invalidName];
  if (mapped && validExports.has(mapped)) return mapped;
  for (const candidate of FALLBACK_CANDIDATES) {
    if (validExports.has(candidate)) return candidate;
  }
  return 'ArrowUpRight';
}

interface ParsedSpecifier {
  isType: boolean;
  imported: string;
  local: string;
}

function parseNamedSpecifiers(rawList: string): ParsedSpecifier[] {
  const specs: ParsedSpecifier[] = [];
  for (const part of rawList.split(',')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const isType = /^type\s+/.test(trimmed);
    const body = isType ? trimmed.replace(/^type\s+/, '').trim() : trimmed;
    const asMatch = body.match(/^([A-Za-z_$][A-Za-z0-9_$]*)\s+as\s+([A-Za-z_$][A-Za-z0-9_$]*)$/);
    if (asMatch?.[1] && asMatch?.[2]) {
      specs.push({ isType, imported: asMatch[1], local: asMatch[2] });
    } else if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(body)) {
      specs.push({ isType, imported: body, local: body });
    }
  }
  return specs;
}

/**
 * Replaces standalone identifier usages outside strings, comments, template literal text,
 * and property accesses (`obj.Identifier` or `{ Identifier: value }`).
 */
function replaceIdentifierUsages(code: string, replacements: Map<string, string>): string {
  if (replacements.size === 0) return code;

  let out = '';
  let i = 0;
  const len = code.length;

  while (i < len) {
    const ch = code[i]!;
    const next = code[i + 1];

    // Single-line comment
    if (ch === '/' && next === '/') {
      const start = i;
      i += 2;
      while (i < len && code[i] !== '\n') i++;
      out += code.slice(start, i);
      continue;
    }

    // Block comment
    if (ch === '/' && next === '*') {
      const start = i;
      i += 2;
      while (i < len && !(code[i] === '*' && code[i + 1] === '/')) i++;
      i = Math.min(len, i + 2);
      out += code.slice(start, i);
      continue;
    }

    // String literals (' or ")
    if (ch === "'" || ch === '"') {
      const quote = ch;
      const start = i;
      i++;
      while (i < len) {
        if (code[i] === '\\') {
          i += 2;
          continue;
        }
        if (code[i] === quote) {
          i++;
          break;
        }
        i++;
      }
      out += code.slice(start, i);
      continue;
    }

    // Template literal (preserve raw literal text, still process ${...} expressions cleanly)
    if (ch === '`') {
      out += ch;
      i++;
      while (i < len) {
        if (code[i] === '\\') {
          out += code.slice(i, Math.min(len, i + 2));
          i += 2;
          continue;
        }
        if (code[i] === '`') {
          out += '`';
          i++;
          break;
        }
        if (code[i] === '$' && code[i + 1] === '{') {
          out += '${';
          i += 2;
          let depth = 1;
          const exprStart = i;
          while (i < len && depth > 0) {
            const c = code[i]!;
            if (c === "'" || c === '"') {
              const q = c;
              i++;
              while (i < len) {
                if (code[i] === '\\') {
                  i += 2;
                  continue;
                }
                if (code[i] === q) {
                  i++;
                  break;
                }
                i++;
              }
              continue;
            }
            if (c === '{') depth++;
            else if (c === '}') depth--;
            if (depth > 0) i++;
          }
          out += replaceIdentifierUsages(code.slice(exprStart, i), replacements);
          if (i < len && code[i] === '}') {
            out += '}';
            i++;
          }
          continue;
        }
        out += code[i];
        i++;
      }
      continue;
    }

    // Identifier token
    if (/[A-Za-z_$]/.test(ch)) {
      const start = i;
      i++;
      while (i < len && /[A-Za-z0-9_$]/.test(code[i]!)) i++;
      const word = code.slice(start, i);
      const target = replacements.get(word);

      if (target) {
        // Check previous non-whitespace char to avoid rewriting member access (`obj.Github`)
        let prevIdx = start - 1;
        while (prevIdx >= 0 && /\s/.test(code[prevIdx]!)) prevIdx--;
        const isMemberAccess = prevIdx >= 0 && code[prevIdx] === '.';

        // Avoid rewriting object key label (`{ Github: ... }`) unless preceded by `?` / JSX
        let nextIdx = i;
        while (nextIdx < len && /\s/.test(code[nextIdx]!)) nextIdx++;
        const isObjectKey =
          code[nextIdx] === ':' &&
          prevIdx >= 0 &&
          (code[prevIdx] === '{' || code[prevIdx] === ',');

        if (!isMemberAccess && !isObjectKey) {
          out += target;
          continue;
        }
      }

      out += word;
      continue;
    }

    out += ch;
    i++;
  }

  return out;
}

export interface LucideReplacement {
  from: string;
  to: string;
}

export interface LucideValidationResult {
  code: string;
  modified: boolean;
  replacements: LucideReplacement[];
}

/**
 * Inspects `import { ... } from 'lucide-react'` statements in a single source file
 * and replaces any non-existent runtime exports with verified `lucide-react` icons.
 * Type-only imports (`import type { LucideIcon }` or `type Foo`) are preserved verbatim.
 */
export function validateAndFixLucideImports(
  code: string,
  options?: { validExports?: Set<string>; repoRoot?: string },
): LucideValidationResult {
  if (!code.includes('lucide-react')) {
    return { code, modified: false, replacements: [] };
  }

  const validExports = options?.validExports ?? getLucideExportsSync(options?.repoRoot);
  const replacements: LucideReplacement[] = [];
  const identifierRenames = new Map<string, string>();
  const importBlocks: Array<{ fullMatch: string; start: number; end: number; replacement: string }> = [];

  const importRe = /import\s+(type\s+)?\{([^}]*)\}\s*from\s*(['"])lucide-react\3\s*;?/g;
  let match: RegExpExecArray | null;
  while ((match = importRe.exec(code)) !== null) {
    const fullMatch = match[0];
    const isWholeTypeImport = Boolean(match[1]);
    if (isWholeTypeImport) continue;

    const rawSpecs = match[2] ?? '';
    const quote = match[3] ?? "'";
    const hasTrailingSemi = fullMatch.trimEnd().endsWith(';');
    const specs = parseNamedSpecifiers(rawSpecs);
    if (specs.length === 0) continue;

    let changedThisImport = false;
    const finalSpecs: ParsedSpecifier[] = [];
    const seenRuntimeLocals = new Set<string>();

    // First pass: remember valid runtime local names already present so deduplication works cleanly
    for (const spec of specs) {
      if (!spec.isType && validExports.has(spec.imported)) {
        seenRuntimeLocals.add(spec.local);
      }
    }

    for (const spec of specs) {
      if (spec.isType) {
        finalSpecs.push(spec);
        continue;
      }

      if (validExports.has(spec.imported)) {
        const existsAlready = finalSpecs.some(
          (s) => !s.isType && s.imported === spec.imported && s.local === spec.local,
        );
        if (!existsAlready) finalSpecs.push(spec);
        continue;
      }

      changedThisImport = true;
      const replacementName = resolveReplacementIcon(spec.imported, validExports);
      replacements.push({ from: spec.imported, to: replacementName });

      if (spec.imported !== spec.local) {
        // Aliased import (`Github as GhIcon`) -> (`Code2 as GhIcon`); usages of GhIcon remain valid
        const duplicateAlias = finalSpecs.some(
          (s) => !s.isType && s.imported === replacementName && s.local === spec.local,
        );
        if (!duplicateAlias) {
          finalSpecs.push({ isType: false, imported: replacementName, local: spec.local });
        }
      } else {
        // Unaliased import (`Github`) -> (`Code2`)
        identifierRenames.set(spec.local, replacementName);
        if (seenRuntimeLocals.has(replacementName)) {
          // Replacement is already imported in this statement (e.g. `{ Github, Code2 }`) -> deduplicate
          continue;
        }
        seenRuntimeLocals.add(replacementName);
        const alreadyAdded = finalSpecs.some(
          (s) => !s.isType && s.imported === replacementName && s.local === replacementName,
        );
        if (!alreadyAdded) {
          finalSpecs.push({ isType: false, imported: replacementName, local: replacementName });
        }
      }
    }

    if (changedThisImport) {
      const formattedSpecs = finalSpecs
        .map((s) => {
          const prefix = s.isType ? 'type ' : '';
          return s.imported === s.local ? `${prefix}${s.imported}` : `${prefix}${s.imported} as ${s.local}`;
        })
        .join(', ');
      const newImport = `import { ${formattedSpecs} } from ${quote}lucide-react${quote}${hasTrailingSemi ? ';' : ''}`;
      importBlocks.push({
        fullMatch,
        start: match.index,
        end: match.index + fullMatch.length,
        replacement: newImport,
      });
    }
  }

  if (importBlocks.length === 0) {
    return { code, modified: false, replacements: [] };
  }

  // Rebuild file replacing only non-import segments with identifierRenames while preserving import blocks verbatim
  let rebuilt = '';
  let cursor = 0;
  for (const block of importBlocks) {
    const before = code.slice(cursor, block.start);
    rebuilt += replaceIdentifierUsages(before, identifierRenames);
    rebuilt += block.replacement;
    cursor = block.end;
  }
  rebuilt += replaceIdentifierUsages(code.slice(cursor), identifierRenames);

  return {
    code: rebuilt,
    modified: rebuilt !== code,
    replacements,
  };
}

function collectCodeFiles(dirPath: string): string[] {
  if (!fs.existsSync(dirPath)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectCodeFiles(full));
    } else if (entry.isFile() && CODE_EXTENSIONS.has(path.extname(entry.name))) {
      results.push(full);
    }
  }
  return results;
}

export interface DirectoryLucideFixSummary {
  filesScanned: number;
  filesModified: number;
  replacements: Array<{ file: string; from: string; to: string }>;
}

/**
 * Scans every .ts/.tsx/.js/.jsx file under `dirPath` and rewrites invalid `lucide-react` imports in place.
 */
export function fixLucideImportsInDirectory(
  dirPath: string,
  options?: { validExports?: Set<string>; repoRoot?: string },
): DirectoryLucideFixSummary {
  const validExports = options?.validExports ?? getLucideExportsSync(options?.repoRoot);
  const files = collectCodeFiles(dirPath);
  const allReplacements: Array<{ file: string; from: string; to: string }> = [];
  let filesModified = 0;

  for (const filePath of files) {
    const original = fs.readFileSync(filePath, 'utf8');
    const result = validateAndFixLucideImports(original, { validExports });
    if (result.modified) {
      fs.writeFileSync(filePath, result.code, 'utf8');
      filesModified += 1;
      const rel = path.relative(dirPath, filePath).split(path.sep).join('/');
      for (const rep of result.replacements) {
        allReplacements.push({ file: rel, from: rep.from, to: rep.to });
      }
      logger.info(
        `Replaced invalid lucide-react import(s) in ${rel}: ${result.replacements.map((r) => `${r.from} -> ${r.to}`).join(', ')}`,
      );
    }
  }

  return {
    filesScanned: files.length,
    filesModified,
    replacements: allReplacements,
  };
}
