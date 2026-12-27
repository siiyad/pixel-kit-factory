import { chromium } from 'playwright';
import {
  assertSafePublicUrl,
  createLogger,
  extractVisualInspirationMetrics,
  type VisualInspirationMetrics,
} from '../shared/index.js';

const logger = createLogger('extract-blueprint');

export interface DesignTokenBlueprint extends VisualInspirationMetrics {
  fontFamilies: string[];
  radii: string[];
  spacingRhythm: string[];
  hexPalette: string[];
  transitionCurves: string[];
  extractor: 'cdp' | 'html-fallback';
}

export interface RawComputedStyleSample {
  fontFamily?: string;
  borderRadius?: string;
  padding?: string;
  gap?: string;
  backgroundColor?: string;
  color?: string;
  borderColor?: string;
  transitionTimingFunction?: string;
  transitionDuration?: string;
}

/**
 * Converts CSS rgb()/rgba()/#rgb/#rrggbb strings into normalized uppercase #RRGGBB hex.
 * Skips fully transparent values.
 */
export function normalizeCssColorToHex(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || trimmed === 'transparent' || trimmed === 'inherit' || trimmed === 'initial') {
    return null;
  }

  const hex3 = trimmed.match(/^#([0-9a-f]{3})$/i);
  if (hex3?.[1]) {
    const [r, g, b] = hex3[1].split('');
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }

  const hex6 = trimmed.match(/^#([0-9a-f]{6})$/i);
  if (hex6?.[1]) {
    return `#${hex6[1]}`.toUpperCase();
  }

  const rgbMatch = trimmed.match(
    /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,/\s]+([\d.]+))?\s*\)$/,
  );
  if (!rgbMatch) return null;

  const alpha = rgbMatch[4] !== undefined ? Number(rgbMatch[4]) : 1;
  if (!Number.isFinite(alpha) || alpha <= 0.05) return null;

  const clampByte = (v: string | undefined) =>
    Math.max(0, Math.min(255, Math.round(Number(v ?? 0))))
      .toString(16)
      .padStart(2, '0')
      .toUpperCase();

  return `#${clampByte(rgbMatch[1])}${clampByte(rgbMatch[2])}${clampByte(rgbMatch[3])}`;
}

function topFrequent(items: string[], maxCount: number): string[] {
  const counts = new Map<string, number>();
  for (const raw of items) {
    const cleaned = raw.trim();
    if (!cleaned) continue;
    counts.set(cleaned, (counts.get(cleaned) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, maxCount)
    .map(([val]) => val);
}

function detectThemeFromBackgroundHex(hex: string | null): 'dark' | 'light' | 'unknown' {
  if (!hex || !/^#[0-9A-F]{6}$/.test(hex)) return 'unknown';
  const r = Number.parseInt(hex.slice(1, 3), 16);
  const g = Number.parseInt(hex.slice(3, 5), 16);
  const b = Number.parseInt(hex.slice(5, 7), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance < 0.45 ? 'dark' : 'light';
}

export function summarizeComputedTokenSamples(
  samples: RawComputedStyleSample[],
  bodyBackgroundColor?: string,
): Pick<
  DesignTokenBlueprint,
  'fontFamilies' | 'radii' | 'spacingRhythm' | 'hexPalette' | 'transitionCurves' | 'themeHint'
> {
  const fonts: string[] = [];
  const radii: string[] = [];
  const spacing: string[] = [];
  const colors: string[] = [];
  const curves: string[] = [];

  for (const sample of samples) {
    if (sample.fontFamily) {
      const primaryFont = sample.fontFamily.split(',')[0]?.replace(/['"]/g, '').trim();
      if (primaryFont) fonts.push(primaryFont);
    }

    if (sample.borderRadius && sample.borderRadius !== '0px') {
      const norm = sample.borderRadius.split(/\s+/)[0]?.trim();
      if (norm && norm !== '0px') radii.push(norm);
    }

    for (const spaceRaw of [sample.padding, sample.gap]) {
      if (!spaceRaw || spaceRaw === '0px' || spaceRaw === 'normal') continue;
      for (const token of spaceRaw.split(/\s+/)) {
        if (/^\d+(?:\.\d+)?px$/.test(token) && token !== '0px') {
          spacing.push(token);
        }
      }
    }

    for (const rawColor of [sample.backgroundColor, sample.color, sample.borderColor]) {
      const hex = normalizeCssColorToHex(rawColor);
      if (hex) colors.push(hex);
    }

    if (
      sample.transitionTimingFunction &&
      sample.transitionDuration &&
      sample.transitionDuration !== '0s'
    ) {
      curves.push(`${sample.transitionTimingFunction} (${sample.transitionDuration})`);
    }
  }

  const bodyBgHex = normalizeCssColorToHex(bodyBackgroundColor);
  return {
    fontFamilies: topFrequent(fonts, 6),
    radii: topFrequent(radii, 6),
    spacingRhythm: topFrequent(spacing, 8),
    hexPalette: topFrequent(colors, 10),
    transitionCurves: topFrequent(curves, 6),
    themeHint: detectThemeFromBackgroundHex(bodyBgHex),
  };
}

export interface ExtractBlueprintOptions {
  timeoutMs?: number;
  allowHtmlFallback?: boolean;
}

/**
 * Clean-room Playwright/CDP design token extractor.
 * Captures ONLY computed CSS design tokens (no source code, JS logic, or assets).
 */
export async function extractDesignTokensWithCdp(
  rawUrl: string,
  options: ExtractBlueprintOptions = {},
): Promise<DesignTokenBlueprint> {
  const safeUrl = await assertSafePublicUrl(rawUrl);
  const timeoutMs = options.timeoutMs ?? 15_000;
  const allowFallback = options.allowHtmlFallback ?? true;

  logger.info(`Extracting computed CSS tokens via CDP from ${safeUrl.origin}${safeUrl.pathname}`);

  let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
  try {
    browser = await chromium.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
    });
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      javaScriptEnabled: true,
      userAgent: 'pixel-kit-factory-token-inspector/1.0',
    });

    // Block media/fonts/beacons for speed and SSRF defense-in-depth
    await context.route('**/*', async (route) => {
      const req = route.request();
      const resourceType = req.resourceType();
      if (resourceType === 'media' || resourceType === 'image' || resourceType === 'websocket') {
        await route.abort();
        return;
      }
      try {
        await assertSafePublicUrl(req.url());
        await route.continue();
      } catch {
        await route.abort();
      }
    });

    const page = await context.newPage();
    await page.goto(safeUrl.toString(), { waitUntil: 'domcontentloaded', timeout: timeoutMs });
    await page.waitForTimeout(400);

    // Attach CDP session and enable DOM/CSS inspection domains
    const cdp = await context.newCDPSession(page);
    await cdp.send('DOM.enable');
    await cdp.send('CSS.enable');

    const extracted = await page.evaluate(() => {
      const title = document.title?.trim() || null;
      const metaDesc =
        document
          .querySelector('meta[name="description"]')
          ?.getAttribute('content')
          ?.trim() || null;
      const bodyBg = window.getComputedStyle(document.body).backgroundColor;
      const selectors = [
        'body',
        'header',
        'nav',
        'main',
        'section',
        'h1',
        'h2',
        'h3',
        'p',
        'a',
        'button',
        'footer',
        '[class*="card"]',
        '[class*="panel"]',
      ];
      const seen = new Set<Element>();
      const samples: Array<{
        fontFamily: string;
        borderRadius: string;
        padding: string;
        gap: string;
        backgroundColor: string;
        color: string;
        borderColor: string;
        transitionTimingFunction: string;
        transitionDuration: string;
      }> = [];

      for (const selector of selectors) {
        const nodes = Array.from(document.querySelectorAll(selector)).slice(0, 12);
        for (const el of nodes) {
          if (seen.has(el)) continue;
          seen.add(el);
          const cs = window.getComputedStyle(el);
          samples.push({
            fontFamily: cs.fontFamily,
            borderRadius: cs.borderRadius,
            padding: cs.padding,
            gap: cs.gap,
            backgroundColor: cs.backgroundColor,
            color: cs.color,
            borderColor: cs.borderColor,
            transitionTimingFunction: cs.transitionTimingFunction,
            transitionDuration: cs.transitionDuration,
          });
        }
      }

      return { title, metaDesc, bodyBg, samples };
    });

    await cdp.detach().catch(() => undefined);
    await context.close();

    const summarized = summarizeComputedTokenSamples(extracted.samples, extracted.bodyBg);

    return {
      referenceUrl: `${safeUrl.origin}${safeUrl.pathname}`,
      title: extracted.title,
      description: extracted.metaDesc,
      dominantHexPalette: summarized.hexPalette.slice(0, 6),
      fontHints: summarized.fontFamilies.slice(0, 4),
      themeHint: summarized.themeHint,
      fontFamilies: summarized.fontFamilies,
      radii: summarized.radii,
      spacingRhythm: summarized.spacingRhythm,
      hexPalette: summarized.hexPalette,
      transitionCurves: summarized.transitionCurves,
      extractor: 'cdp',
    };
  } catch (err) {
    if (!allowFallback) throw err;
    logger.warn(
      `CDP extraction failed for ${safeUrl.origin}${safeUrl.pathname}; falling back to read-only HTML token hints.`,
      err instanceof Error ? err.message : String(err),
    );
    const fallback = await extractVisualInspirationMetrics(rawUrl);
    return {
      ...fallback,
      fontFamilies: fallback.fontHints,
      radii: [],
      spacingRhythm: [],
      hexPalette: fallback.dominantHexPalette,
      transitionCurves: [],
      extractor: 'html-fallback',
    };
  } finally {
    await browser?.close().catch(() => undefined);
  }
}

export function formatBlueprintForPrompt(blueprint: DesignTokenBlueprint | VisualInspirationMetrics | null | undefined): string {
  if (!blueprint) return '';
  const isCdp = 'extractor' in blueprint && blueprint.extractor === 'cdp';
  const lines = [
    '\nClean-room visual token spec (ZERO source code copied — build 100% original code from scratch):',
    `- Theme hint: ${blueprint.themeHint}`,
    `- Dominant palette hex hints: ${blueprint.dominantHexPalette.join(', ') || 'none'}`,
    `- Font hints: ${blueprint.fontHints.join(', ') || 'none'}`,
  ];
  if (isCdp) {
    if (blueprint.radii.length > 0) lines.push(`- Computed radii: ${blueprint.radii.join(', ')}`);
    if (blueprint.spacingRhythm.length > 0) lines.push(`- Spacing rhythm: ${blueprint.spacingRhythm.join(', ')}`);
    if (blueprint.transitionCurves.length > 0) lines.push(`- Transition curves: ${blueprint.transitionCurves.join(', ')}`);
  }
  return lines.join('\n') + '\n';
}
