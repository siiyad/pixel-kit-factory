import type { ZodType } from 'zod';

function stripThinkingBlocks(raw: string): string {
  return raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
}

function stripMarkdownFences(raw: string): string {
  const trimmed = raw.trim();
  // Only strip an OUTER code fence wrapping the entire payload so inner markdown
  // fences inside string fields like "promptMd" (e.g. ```bash) are never extracted!
  const outerFence = trimmed.match(/^```(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n```$/i);
  if (outerFence && outerFence[1]) {
    return outerFence[1].trim();
  }
  return trimmed;
}

function extractBalancedJson(raw: string): string | null {
  const startBrace = raw.indexOf('{');
  const startBracket = raw.indexOf('[');
  let start: number;
  let openChar = '{';
  let closeChar = '}';

  if (startBrace === -1 && startBracket === -1) return null;
  if (startBracket !== -1 && (startBrace === -1 || startBracket < startBrace)) {
    start = startBracket;
    openChar = '[';
    closeChar = ']';
  } else {
    start = startBrace;
  }

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < raw.length; i++) {
    const ch = raw[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === openChar) {
      depth++;
    } else if (ch === closeChar) {
      depth--;
      if (depth === 0) {
        return raw.slice(start, i + 1);
      }
    }
  }

  return null;
}

function repairCommonJsonDefects(candidate: string): string {
  let result = '';
  let inString = false;
  let escaped = false;

  for (let i = 0; i < candidate.length; i++) {
    const ch = candidate[i]!;
    const next = candidate[i + 1];

    if (inString) {
      if (escaped) {
        escaped = false;
        result += ch;
      } else if (ch === '\\') {
        escaped = true;
        result += ch;
      } else if (ch === '"') {
        inString = false;
        result += ch;
      } else if (ch === '\n') {
        result += '\\n';
      } else if (ch === '\r') {
        result += '\\r';
      } else if (ch === '\t') {
        result += '\\t';
      } else {
        result += ch;
      }
      continue;
    }

    // Strip // line comments outside strings
    if (ch === '/' && next === '/') {
      while (i < candidate.length && candidate[i] !== '\n') i++;
      continue;
    }
    // Strip /* block comments */ outside strings
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < candidate.length && !(candidate[i] === '*' && candidate[i + 1] === '/')) i++;
      i++;
      continue;
    }

    if (ch === '"') {
      inString = true;
    }
    result += ch;
  }

  // Quote simple unquoted keys & remove trailing commas ONLY outside JSON string literals
  let out = '';
  let inside = false;
  let esc = false;
  for (let i = 0; i < result.length; i++) {
    const ch = result[i]!;
    if (inside) {
      if (esc) {
        esc = false;
      } else if (ch === '\\') {
        esc = true;
      } else if (ch === '"') {
        inside = false;
      }
      out += ch;
      continue;
    }
    if (ch === '"') {
      inside = true;
      out += ch;
      continue;
    }
    if (ch === ',') {
      let j = i + 1;
      while (j < result.length && /\s/.test(result[j]!)) j++;
      if (result[j] === '}' || result[j] === ']') {
        continue;
      }
    }
    // Outside strings: quote bare object keys like `{ foo: 1, bar_2: true }`
    if (/[A-Za-z_]/.test(ch)) {
      const prevNonSpace = out.trimEnd().slice(-1);
      if (prevNonSpace === '{' || prevNonSpace === ',') {
        let j = i;
        while (j < result.length && /[A-Za-z0-9_]/.test(result[j]!)) j++;
        let k = j;
        while (k < result.length && /\s/.test(result[k]!)) k++;
        if (result[k] === ':') {
          out += `"${result.slice(i, j)}"`;
          i = j - 1;
          continue;
        }
      }
    }
    out += ch;
  }

  return out.trim();
}

export function parseJsonWithRepair(rawText: string): unknown {
  const cleaned = stripMarkdownFences(stripThinkingBlocks(rawText));

  try {
    return JSON.parse(cleaned);
  } catch {
    // Attempt balanced extraction and common repairs
  }

  const extracted = extractBalancedJson(cleaned) ?? cleaned;
  try {
    return JSON.parse(extracted);
  } catch {
    // Fall through to defect repair
  }

  const repaired = repairCommonJsonDefects(extracted);
  try {
    return JSON.parse(repaired);
  } catch (err) {
    const preview = rawText.slice(0, 240).replace(/\s+/g, ' ');
    throw new Error(
      `Failed to parse JSON after repair: ${err instanceof Error ? err.message : String(err)}. Preview: "${preview}"`,
      { cause: err },
    );
  }
}

export class JsonSchemaValidationError extends Error {
  public readonly issueSummary: string;
  constructor(issueSummary: string) {
    super(`JSON schema validation failed: ${issueSummary}`);
    this.name = 'JsonSchemaValidationError';
    this.issueSummary = issueSummary;
  }
}

export function parseAndValidateJson<T>(rawText: string, schema: ZodType<T>): T {
  const parsed = parseJsonWithRepair(rawText);
  const result = schema.safeParse(parsed);
  if (!result.success) {
    const summary = result.error.issues
      .map((issue) => `${issue.path.join('.') || '<root>'}: ${issue.message}`)
      .join('; ');
    throw new JsonSchemaValidationError(summary);
  }
  return result.data;
}
