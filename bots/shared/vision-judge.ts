import fs from 'node:fs';
import { VisionVerdictSchema, type VisionVerdict } from './schemas.js';
import { parseAndValidateJson } from './json-repair.js';
import type { LlmRouter } from './llm-router.js';
import { createLogger } from './logger.js';

const logger = createLogger('vision-judge');

export const VISION_PASS_THRESHOLD = 8;

const VISION_SYSTEM_PROMPT = `You are a brutal, senior Design Director and Creative WebGL Critic auditing UI screenshots for an elite component & template registry.
Score strictly against anti-AI-slop standards:
- Penalize flat, generic purple-blue AI gradients, empty/blank areas, weak contrast, clipped/overflowing text, cookie-cutter cards, or static screenshots with no motion/hover progression.
- Reward crisp lighting/depth, atmospheric restraint, intentional typography, clear state change between t100 -> t900 -> hover (for components), and coherent section hierarchy across desktop + mobile (for templates).

Return STRICT JSON matching this exact shape (no markdown fences, no extra text):
{
  "overallScore": <number 1-10>,
  "subscores": {
    "visualCraft": <number 1-10>,
    "motionInteractivity": <number 1-10>,
    "typographyContrast": <number 1-10>,
    "responsivenessLayout": <number 1-10>
  },
  "pass": <boolean true iff overallScore >= 8>,
  "defects": [<specific visual or motion defects found, empty array only if spotless>],
  "concreteFixInstructions": "<actionable code-level instructions for a shader/motion engineer to fix every defect>"
}`;

function loadPngBase64(filePath: string): { mimeType: 'image/png'; base64Data: string } {
  return {
    mimeType: 'image/png',
    base64Data: fs.readFileSync(filePath).toString('base64'),
  };
}

export async function evaluateComponentWithVision(params: {
  router: LlmRouter;
  slug: string;
  displayName: string;
  category: string;
  description: string;
  screenshots: { t100: string; t900: string; hover: string };
  pixelDiffMetrics: {
    variancePercent: number;
    t100ToT900DiffPercent: number;
    t900ToHoverDiffPercent: number;
  };
}): Promise<VisionVerdict> {
  logger.info(`Sending component screenshots for "${params.slug}" to Gemini Vision Judge`);

  const userPrompt = `Audit this animated React component (${params.category} / ${params.displayName}, slug: ${params.slug}).
Description: ${params.description}
Playwright Pixel Metrics:
- Visual variance: ${params.pixelDiffMetrics.variancePercent}%
- Diff t100 -> t900: ${params.pixelDiffMetrics.t100ToT900DiffPercent}%
- Diff t900 -> hover: ${params.pixelDiffMetrics.t900ToHoverDiffPercent}%

Images provided in order: (1) t100.png at 100ms, (2) t900.png at 900ms, (3) hover.png after pointer sweep & click.
Score every criterion ruthlessly from 1 to 10. Overall score must be >= 8 to pass.`;

  const result = await params.router.judgeWithVision({
    systemPrompt: VISION_SYSTEM_PROMPT,
    userPrompt,
    images: [
      loadPngBase64(params.screenshots.t100),
      loadPngBase64(params.screenshots.t900),
      loadPngBase64(params.screenshots.hover),
    ],
    responseMimeType: 'application/json',
  });

  const parsed = parseAndValidateJson(result.text, VisionVerdictSchema);
  // Hard-enforce pass threshold in code regardless of model boolean output
  const enforced: VisionVerdict = {
    ...parsed,
    pass: parsed.overallScore >= VISION_PASS_THRESHOLD,
  };
  logger.info(
    `Vision verdict for "${params.slug}": ${enforced.overallScore}/10 (${enforced.pass ? 'PASS' : 'FAIL'})`,
  );
  return enforced;
}

export async function evaluateTemplateWithVision(params: {
  router: LlmRouter;
  slug: string;
  displayName: string;
  style: string;
  description: string;
  screenshots: { desktop: string; mobile: string };
  metrics: {
    desktopOverflowPx: number;
    mobileOverflowPx: number;
    sectionCount: number;
    desktopHeightPx: number;
  };
}): Promise<VisionVerdict> {
  logger.info(`Sending template screenshots for "${params.slug}" to Gemini Vision Judge`);

  const userPrompt = `Audit this full multi-section website template (${params.displayName}, slug: ${params.slug}).
Style / Domain: ${params.style}
Description: ${params.description}
Playwright Layout Metrics:
- Sections mounted: ${params.metrics.sectionCount}
- Desktop full height: ${params.metrics.desktopHeightPx}px (overflow: ${params.metrics.desktopOverflowPx}px)
- Mobile overflow: ${params.metrics.mobileOverflowPx}px

Images provided in order: (1) desktop.png full-page 1440px, (2) mobile.png full-page 390px.
Score visual craft, motion cues/visual richness, typography & contrast restraint, and desktop+mobile responsiveness from 1 to 10. Overall score must be >= 8 to pass.`;

  const result = await params.router.judgeWithVision({
    systemPrompt: VISION_SYSTEM_PROMPT,
    userPrompt,
    images: [
      loadPngBase64(params.screenshots.desktop),
      loadPngBase64(params.screenshots.mobile),
    ],
    responseMimeType: 'application/json',
  });

  const parsed = parseAndValidateJson(result.text, VisionVerdictSchema);
  const enforced: VisionVerdict = {
    ...parsed,
    pass: parsed.overallScore >= VISION_PASS_THRESHOLD,
  };
  logger.info(
    `Vision verdict for "${params.slug}": ${enforced.overallScore}/10 (${enforced.pass ? 'PASS' : 'FAIL'})`,
  );
  return enforced;
}
