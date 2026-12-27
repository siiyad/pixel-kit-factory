import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { chromium, type Browser, type Page } from 'playwright';
import { PNG } from 'pngjs';
import type { ComponentCategory } from './schemas.js';
import { createLogger } from './logger.js';

const logger = createLogger('playwright-harness');

export interface ComponentPlaywrightReport {
  passed: boolean;
  errors: string[];
  consoleErrors: string[];
  pageErrors: string[];
  brokenImages: string[];
  screenshots: {
    t100: string;
    t900: string;
    hover: string;
  };
  metrics: {
    variancePercent: number;
    t100ToT900DiffPercent: number;
    t900ToHoverDiffPercent: number;
    propChangeDiffPercent?: number;
    propControlTested?: string;
    desktopOverflowPx: number;
    mobileOverflowPx: number;
    boundingBox: { width: number; height: number };
  };
}

export interface TemplatePlaywrightReport {
  passed: boolean;
  errors: string[];
  consoleErrors: string[];
  pageErrors: string[];
  brokenImages: string[];
  screenshots: {
    desktop: string;
    mobile: string;
  };
  metrics: {
    desktopOverflowPx: number;
    mobileOverflowPx: number;
    sectionCount: number;
    desktopHeightPx: number;
  };
}

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        server.close();
        reject(new Error('Could not acquire ephemeral localhost port.'));
        return;
      }
      const { port } = address;
      server.close(() => resolve(port));
    });
    server.on('error', reject);
  });
}

async function waitForServer(url: string, timeoutMs = 20_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(1500) });
      if (res.ok) return;
    } catch {
      // Server still starting
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Sandbox preview server did not become ready at ${url} within ${timeoutMs}ms.`);
}

async function withSandboxServer<T>(repoRoot: string, fn: (baseUrl: string) => Promise<T>): Promise<T> {
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const isWin = process.platform === 'win32';
  const viteBin = path.join(repoRoot, 'node_modules', 'vite', 'bin', 'vite.js');
  const sandboxDir = path.join(repoRoot, 'sandbox');

  let child: ChildProcess;
  if (fs.existsSync(viteBin)) {
    child = spawn(process.execPath, [viteBin, 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
      cwd: sandboxDir,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } else {
    const cmd = isWin ? 'npx.cmd' : 'npx';
    child = spawn(cmd, ['vite', 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
      cwd: sandboxDir,
      shell: isWin,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  }

  let serverLogs = '';
  child.stdout?.on('data', (chunk: Buffer) => {
    serverLogs += chunk.toString('utf8').slice(-800);
  });
  child.stderr?.on('data', (chunk: Buffer) => {
    serverLogs += chunk.toString('utf8').slice(-800);
  });

  try {
    await waitForServer(baseUrl);
    return await fn(baseUrl);
  } catch (err) {
    logger.error(`Sandbox server error logs: ${serverLogs.slice(-600)}`);
    throw err;
  } finally {
    child.kill('SIGTERM');
    await new Promise((resolve) => {
      const timer = setTimeout(() => {
        try {
          child.kill('SIGKILL');
        } catch {}
        resolve(undefined);
      }, 2000);
      child.once('exit', () => {
        clearTimeout(timer);
        resolve(undefined);
      });
    });
  }
}

async function launchBrowser(): Promise<Browser> {
  return chromium.launch({
    headless: true,
    args: [
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-webgl',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
      '--no-sandbox',
    ],
  });
}

function readPng(filePath: string): PNG {
  return PNG.sync.read(fs.readFileSync(filePath));
}

export function computePngDiffPercent(pathA: string, pathB: string, channelDeltaThreshold = 8): number {
  const imgA = readPng(pathA);
  const imgB = readPng(pathB);
  const width = Math.min(imgA.width, imgB.width);
  const height = Math.min(imgA.height, imgB.height);
  if (width === 0 || height === 0) return 0;

  let changedPixels = 0;
  const totalPixels = width * height;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idxA = (imgA.width * y + x) * 4;
      const idxB = (imgB.width * y + x) * 4;
      const dr = Math.abs((imgA.data[idxA] ?? 0) - (imgB.data[idxB] ?? 0));
      const dg = Math.abs((imgA.data[idxA + 1] ?? 0) - (imgB.data[idxB + 1] ?? 0));
      const db = Math.abs((imgA.data[idxA + 2] ?? 0) - (imgB.data[idxB + 2] ?? 0));
      if (dr > channelDeltaThreshold || dg > channelDeltaThreshold || db > channelDeltaThreshold) {
        changedPixels++;
      }
    }
  }
  return Number(((changedPixels / totalPixels) * 100).toFixed(3));
}

export function computePngVariancePercent(filePath: string): number {
  const img = readPng(filePath);
  const totalPixels = img.width * img.height;
  if (totalPixels === 0) return 0;

  // Sample every 4th pixel for fast, accurate non-blank variance check
  const step = 4;
  let count = 0;
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let sumSq = 0;

  for (let i = 0; i < img.data.length; i += 4 * step) {
    const r = img.data[i] ?? 0;
    const g = img.data[i + 1] ?? 0;
    const b = img.data[i + 2] ?? 0;
    sumR += r;
    sumG += g;
    sumB += b;
    sumSq += r * r + g * g + b * b;
    count++;
  }

  if (count === 0) return 0;
  const meanR = sumR / count;
  const meanG = sumG / count;
  const meanB = sumB / count;
  const variance = Math.max(0, sumSq / count - (meanR * meanR + meanG * meanG + meanB * meanB));
  const stdDev = Math.sqrt(variance);
  // Normalize against theoretical max RGB std-dev (~220)
  return Number(Math.min(100, (stdDev / 220) * 100).toFixed(3));
}

function attachErrorListeners(page: Page, consoleErrors: string[], pageErrors: string[]): void {
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      // Ignore third-party font CDN offline warnings only if running offline; keep all app errors
      if (/fonts\.googleapis\.com|fonts\.gstatic\.com/i.test(text) && /ERR_NAME_NOT_RESOLVED|ERR_INTERNET_DISCONNECTED/i.test(text)) {
        return;
      }
      consoleErrors.push(text);
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });
}

async function checkBrokenImages(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const broken: string[] = [];
    const imgs = Array.from(document.querySelectorAll('img'));
    for (const img of imgs) {
      if (!img.complete || img.naturalWidth === 0) {
        broken.push(img.getAttribute('src') || '<empty-src>');
      }
    }
    return broken;
  });
}

async function getOverflowPx(page: Page): Promise<number> {
  return page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth));
}

export async function runComponentPlaywrightGate(params: {
  repoRoot: string;
  category: ComponentCategory;
  slug: string;
  outputDir: string;
}): Promise<ComponentPlaywrightReport> {
  fs.mkdirSync(params.outputDir, { recursive: true });
  const t100Path = path.join(params.outputDir, 't100.png');
  const t900Path = path.join(params.outputDir, 't900.png');
  const hoverPath = path.join(params.outputDir, 'hover.png');

  const errors: string[] = [];
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const brokenImages: string[] = [];

  return withSandboxServer(params.repoRoot, async (baseUrl) => {
    const browser = await launchBrowser();
    try {
      const targetUrl = `${baseUrl}/sandbox/component/${encodeURIComponent(params.category)}/${encodeURIComponent(params.slug)}`;
      const captureUrl = `${targetUrl}?capture=1`;
      logger.info(`Verifying component at ${targetUrl}`);

      // Desktop 1280x800 — clean full-bleed capture mode (?capture=1) for WebP thumbnails (no baked-in toolbar)
      const captureCtx = await browser.newContext({
        viewport: { width: 1280, height: 800 },
        deviceScaleFactor: 1,
        reducedMotion: 'no-preference',
      });
      const capturePage = await captureCtx.newPage();
      attachErrorListeners(capturePage, consoleErrors, pageErrors);

      await capturePage.goto(captureUrl, { waitUntil: 'domcontentloaded', timeout: 20_000 });
      await capturePage.waitForSelector('[data-testid="sandbox-stage"]', { timeout: 15_000 });

      // Wait briefly for lazy chunk mount
      await capturePage.waitForFunction(
        () => {
          const stage = document.querySelector('[data-testid="sandbox-stage"]');
          if (!stage) return false;
          const text = stage.textContent ?? '';
          return !text.includes('Loading component stage...');
        },
        { timeout: 15_000 },
      );

      await capturePage.waitForTimeout(100);
      await capturePage.screenshot({ path: t100Path, animations: 'allow' });

      await capturePage.waitForTimeout(800);
      await capturePage.screenshot({ path: t900Path, animations: 'allow' });

      // Smooth synthetic mouse sweep + click across canvas/stage
      const captureStageLocator = capturePage.locator('[data-testid="sandbox-stage"]');
      const box = await captureStageLocator.boundingBox();
      if (!box || box.width < 100 || box.height < 100) {
        errors.push(`Stage bounding box is collapsed or missing: ${JSON.stringify(box)}`);
      } else {
        await capturePage.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.35, { steps: 10 });
        await capturePage.waitForTimeout(140);
        await capturePage.mouse.move(box.x + box.width * 0.72, box.y + box.height * 0.58, { steps: 14 });
        await capturePage.mouse.click(box.x + box.width * 0.54, box.y + box.height * 0.48);
        await capturePage.waitForTimeout(260);
      }
      await capturePage.screenshot({ path: hoverPath, animations: 'allow' });
      await captureCtx.close();

      // Desktop 1280x800 — full interactive mode (toolbar + Props controls visible) for slider test
      const desktopCtx = await browser.newContext({
        viewport: { width: 1280, height: 800 },
        deviceScaleFactor: 1,
        reducedMotion: 'no-preference',
      });
      const page = await desktopCtx.newPage();
      attachErrorListeners(page, consoleErrors, pageErrors);

      await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 20_000 });
      await page.waitForSelector('[data-testid="sandbox-stage"]', { timeout: 15_000 });

      await page.waitForFunction(
        () => {
          const stage = document.querySelector('[data-testid="sandbox-stage"]');
          if (!stage) return false;
          const text = stage.textContent ?? '';
          return !text.includes('Loading component stage...');
        },
        { timeout: 15_000 },
      );

      await page.waitForTimeout(250);
      const stageLocator = page.locator('[data-testid="sandbox-stage"]');

      // Interactive props slider-change check (proves changing props visibly updates the stage canvas/DOM)
      let propChangeDiffPercent: number | undefined;
      let propControlTested: string | undefined;
      const propsButton = page.locator('button[aria-controls="pk-props-panel"]');
      if ((await propsButton.count()) > 0) {
        await propsButton.click();
        await page.waitForSelector('#pk-props-panel', { timeout: 5_000 });
        await page.waitForTimeout(160);

        const stageBox = await stageLocator.boundingBox();
        const beforePropPath = path.join(params.outputDir, 'prop-before.png');
        const afterPropPath = path.join(params.outputDir, 'prop-after.png');

        if (stageBox && stageBox.width >= 100 && stageBox.height >= 100) {
          await page.screenshot({
            path: beforePropPath,
            clip: {
              x: Math.max(0, Math.floor(stageBox.x)),
              y: Math.max(0, Math.floor(stageBox.y)),
              width: Math.max(100, Math.floor(stageBox.width)),
              height: Math.max(100, Math.floor(stageBox.height)),
            },
            animations: 'allow',
          });

          const sliderInfo = await page.evaluate(() => {
            const panel = document.querySelector('#pk-props-panel');
            if (!panel) return null;
            const range = panel.querySelector('input[type="range"]') as HTMLInputElement | null;
            if (range) {
              const min = Number(range.min || 0);
              const max = Number(range.max || 10);
              const cur = Number(range.value || 0);
              const next = Math.abs(max - cur) >= Math.abs(cur - min) ? max : min;
              const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
              setter?.call(range, String(next));
              range.dispatchEvent(new Event('input', { bubbles: true }));
              range.dispatchEvent(new Event('change', { bubbles: true }));
              const label = range.closest('label')?.querySelector('span span')?.textContent?.trim() ?? 'range-slider';
              return { label: `${label} (${cur} -> ${next})` };
            }
            const color = panel.querySelector('input[type="color"]') as HTMLInputElement | null;
            if (color) {
              const cur = color.value.toLowerCase();
              const next = cur === '#3b82f6' ? '#0d9488' : '#3b82f6';
              const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
              setter?.call(color, next);
              color.dispatchEvent(new Event('input', { bubbles: true }));
              color.dispatchEvent(new Event('change', { bubbles: true }));
              return { label: `color (${cur} -> ${next})` };
            }
            const checkbox = panel.querySelector('input[type="checkbox"]') as HTMLInputElement | null;
            if (checkbox) {
              checkbox.click();
              return { label: 'boolean-toggle' };
            }
            return null;
          });

          if (sliderInfo) {
            propControlTested = sliderInfo.label;
            // Wait long enough for shaders/springs to visibly reflect updated prop
            await page.waitForTimeout(550);
            await page.screenshot({
              path: afterPropPath,
              clip: {
                x: Math.max(0, Math.floor(stageBox.x)),
                y: Math.max(0, Math.floor(stageBox.y)),
                width: Math.max(100, Math.floor(stageBox.width)),
                height: Math.max(100, Math.floor(stageBox.height)),
              },
              animations: 'allow',
            });
            propChangeDiffPercent = computePngDiffPercent(beforePropPath, afterPropPath, 4);
            if (propChangeDiffPercent < 0.05) {
              errors.push(
                `Interactive prop control "${propControlTested}" did not visibly update canvas/DOM (diff ${propChangeDiffPercent}% < 0.05%).`,
              );
            }
          }
        }
        // Close props panel so mobile/layout state stays clean
        await propsButton.click().catch(() => undefined);
      }

      // Check rendered content bounding box inside stage
      const contentBox = await page.evaluate(() => {
        const stage = document.querySelector('[data-testid="sandbox-stage"]');
        if (!stage) return { width: 0, height: 0 };
        const candidate = stage.querySelector('canvas, svg, [data-component-root], section, button, h1, h2, p, div > div');
        const target = candidate ?? stage;
        const rect = target.getBoundingClientRect();
        return { width: Math.round(rect.width), height: Math.round(rect.height) };
      });

      if (contentBox.width === 0 || contentBox.height === 0) {
        errors.push(`Component rendered zero-area bounding box: ${contentBox.width}x${contentBox.height}`);
      }

      brokenImages.push(...(await checkBrokenImages(page)));
      const desktopOverflowPx = await getOverflowPx(page);
      await desktopCtx.close();

      // Mobile 390x844
      const mobileCtx = await browser.newContext({
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 1,
        reducedMotion: 'no-preference',
      });
      const mobilePage = await mobileCtx.newPage();
      attachErrorListeners(mobilePage, consoleErrors, pageErrors);
      await mobilePage.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 20_000 });
      await mobilePage.waitForSelector('[data-testid="sandbox-stage"]', { timeout: 15_000 });
      await mobilePage.waitForTimeout(500);
      brokenImages.push(...(await checkBrokenImages(mobilePage)));
      const mobileOverflowPx = await getOverflowPx(mobilePage);
      await mobileCtx.close();

      // Pixel analysis
      const variancePercent = computePngVariancePercent(t900Path);
      const t100ToT900DiffPercent = computePngDiffPercent(t100Path, t900Path, 4);
      const t900ToHoverDiffPercent = computePngDiffPercent(t900Path, hoverPath, 4);

      if (consoleErrors.length > 0) errors.push(`Console errors (${consoleErrors.length}): ${consoleErrors.join(' | ')}`);
      if (pageErrors.length > 0) errors.push(`Page errors (${pageErrors.length}): ${pageErrors.join(' | ')}`);
      if (brokenImages.length > 0) errors.push(`Broken images: ${brokenImages.join(', ')}`);
      if (desktopOverflowPx > 1) errors.push(`Desktop horizontal overflow: ${desktopOverflowPx}px`);
      if (mobileOverflowPx > 1) errors.push(`Mobile horizontal overflow: ${mobileOverflowPx}px`);
      if (variancePercent < 2.0) errors.push(`Screenshot looks blank/flat (variance ${variancePercent}% < 2.0%).`);
      if (Math.max(t100ToT900DiffPercent, t900ToHoverDiffPercent) < 0.15) {
        errors.push(
          `Insufficient motion/interactivity delta (t100->t900: ${t100ToT900DiffPercent}%, t900->hover: ${t900ToHoverDiffPercent}%).`,
        );
      }

      return {
        passed: errors.length === 0,
        errors,
        consoleErrors,
        pageErrors,
        brokenImages,
        screenshots: { t100: t100Path, t900: t900Path, hover: hoverPath },
        metrics: {
          variancePercent,
          t100ToT900DiffPercent,
          t900ToHoverDiffPercent,
          propChangeDiffPercent,
          propControlTested,
          desktopOverflowPx,
          mobileOverflowPx,
          boundingBox: contentBox,
        },
      };
    } finally {
      await browser.close();
    }
  });
}

export async function runTemplatePlaywrightGate(params: {
  repoRoot: string;
  slug: string;
  outputDir: string;
}): Promise<TemplatePlaywrightReport> {
  fs.mkdirSync(params.outputDir, { recursive: true });
  const desktopPath = path.join(params.outputDir, 'desktop.png');
  const mobilePath = path.join(params.outputDir, 'mobile.png');

  const errors: string[] = [];
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const brokenImages: string[] = [];

  return withSandboxServer(params.repoRoot, async (baseUrl) => {
    const browser = await launchBrowser();
    try {
      const targetUrl = `${baseUrl}/sandbox/template/${encodeURIComponent(params.slug)}`;
      logger.info(`Verifying template at ${targetUrl}`);

      // Desktop 1440x900
      const desktopCtx = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        deviceScaleFactor: 1,
        reducedMotion: 'no-preference',
      });
      const page = await desktopCtx.newPage();
      attachErrorListeners(page, consoleErrors, pageErrors);
      await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 25_000 });
      await page.waitForSelector('[data-testid="template-stage"]', { timeout: 15_000 });
      await page.waitForFunction(
        () => {
          const el = document.querySelector('[data-testid="template-stage"]');
          return !!el && !(el.textContent ?? '').includes('Loading template...');
        },
        { timeout: 15_000 },
      );
      await page.waitForTimeout(900);

      const desktopOverflowPx = await getOverflowPx(page);
      const sectionCount = await page.locator('section, header, footer').count();
      const desktopHeightPx = await page.evaluate(() => document.documentElement.scrollHeight);
      brokenImages.push(...(await checkBrokenImages(page)));
      await page.screenshot({ path: desktopPath, fullPage: true, animations: 'allow' });
      await desktopCtx.close();

      // Mobile 390x844
      const mobileCtx = await browser.newContext({
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 1,
        reducedMotion: 'no-preference',
      });
      const mobilePage = await mobileCtx.newPage();
      attachErrorListeners(mobilePage, consoleErrors, pageErrors);
      await mobilePage.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 25_000 });
      await mobilePage.waitForSelector('[data-testid="template-stage"]', { timeout: 15_000 });
      await mobilePage.waitForFunction(
        () => {
          const el = document.querySelector('[data-testid="template-stage"]');
          return !!el && !(el.textContent ?? '').includes('Loading template...');
        },
        { timeout: 15_000 },
      );
      await mobilePage.waitForTimeout(800);
      const mobileOverflowPx = await getOverflowPx(mobilePage);
      brokenImages.push(...(await checkBrokenImages(mobilePage)));
      await mobilePage.screenshot({ path: mobilePath, fullPage: true, animations: 'allow' });
      await mobileCtx.close();

      if (consoleErrors.length > 0) errors.push(`Console errors (${consoleErrors.length}): ${consoleErrors.join(' | ')}`);
      if (pageErrors.length > 0) errors.push(`Page errors (${pageErrors.length}): ${pageErrors.join(' | ')}`);
      if (brokenImages.length > 0) errors.push(`Broken images: ${brokenImages.join(', ')}`);
      if (desktopOverflowPx > 1) errors.push(`Desktop horizontal overflow: ${desktopOverflowPx}px`);
      if (mobileOverflowPx > 1) errors.push(`Mobile horizontal overflow: ${mobileOverflowPx}px`);
      if (sectionCount < 5) errors.push(`Expected >= 5 mounted sections/landmarks; found ${sectionCount}.`);

      return {
        passed: errors.length === 0,
        errors,
        consoleErrors,
        pageErrors,
        brokenImages,
        screenshots: { desktop: desktopPath, mobile: mobilePath },
        metrics: {
          desktopOverflowPx,
          mobileOverflowPx,
          sectionCount,
          desktopHeightPx,
        },
      };
    } finally {
      await browser.close();
    }
  });
}
