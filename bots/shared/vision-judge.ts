import fs from 'node:fs';
import {
  LIQUID_GLASS_VISION_RUBRIC,
  VISION_PASS_THRESHOLD,
  hasHardRejectVisionDefect,
} from './design-system.js';
import { VisionVerdictSchema, type VisionVerdict } from './schemas.js';
import { parseAndValidateJson } from './json-repair.js';
import type { LlmRouter } from './llm-router.js';
import { createLogger } from './logger.js';

const logger = createLogger('vision-judge');

export { VISION_PASS_THRESHOLD };

const VISION_SYSTEM_PROMPT = `You are a brutal, senior Design Director and Creative WebGL Critic auditing UI screenshots for the macOS Liquid Glass Pixel-Kit registry.
${LIQUID_GLASS_VISION_RUBRIC}

Return STRICT JSON matching this exact shape (no markdown fences, no extra text):
{
  "overallScore": <number 1-10>,
  "subscores": {
    "visualCraft": <number 1-10>,
    "motionInteractivity": <number 1-10>,
    "typographyContrast": <number 1-10>,
    "responsivenessLayout": <number 1-10>
  },
  "pass": <boolean true iff overallScore >= ${VISION_PASS_THRESHOLD}>,
  "defects": [<specific visual, Liquid Glass craft, or motion defects found; empty array only if spotless>],
  "concreteFixInstructions": "<actionable code-level instructions for a shader/motion engineer to fix every defect>"
}`;

function loadImageBase64(filePath: string): { mimeType: 'image/png' | 'image/webp'; base64Data: string } {
  const mimeType = filePath.toLowerCase().endsWith('.webp') ? 'image/webp' : 'image/png';
  return {
    mimeType,
    base64Data: fs.readFileSync(filePath).toString('base64'),
  };
}

function enforceLiquidGlassVerdict(parsed: VisionVerdict): VisionVerdict {
  const hardDefect = hasHardRejectVisionDefect(parsed.defects);
  const score = hardDefect ? Math.min(parsed.overallScore, VISION_PASS_THRESHOLD - 0.5) : parsed.overallScore;
  const defects =
    hardDefect && !parsed.defects.some((d) => d.includes('HARD REJECT'))
      ? [...parsed.defects, `HARD REJECT: ${hardDefect}`]
      : parsed.defects;
  return {
    ...parsed,
    overallScore: score,
    pass: !hardDefect && score >= VISION_PASS_THRESHOLD,
    defects,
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
    propChangeDiffPercent?: number;
  };
}): Promise<VisionVerdict> {
  logger.info(`Sending component screenshots for "${params.slug}" to Vision Judge`);

  const propDeltaLine =
    params.pixelDiffMetrics.propChangeDiffPercent !== undefined
      ? `- Interactive props slider delta: ${params.pixelDiffMetrics.propChangeDiffPercent}%`
      : '- Interactive props slider delta: verified';

  const userPrompt = `Audit this animated React component (${params.category} / ${params.displayName}, slug: ${params.slug}).
Description: ${params.description}
Playwright Pixel Metrics:
- Visual variance: ${params.pixelDiffMetrics.variancePercent}%
- Diff t100 -> t900: ${params.pixelDiffMetrics.t100ToT900DiffPercent}%
- Diff t900 -> hover: ${params.pixelDiffMetrics.t900ToHoverDiffPercent}%
${propDeltaLine}

Images provided in order: (1) t100.png at 100ms, (2) t900.png at 900ms, (3) hover.png after pointer sweep & click.
Score every criterion ruthlessly from 1 to 10. Overall score must be >= ${VISION_PASS_THRESHOLD} to pass.
Reject (< ${VISION_PASS_THRESHOLD}) if boxy, lacking hover/motion craft, orange/gold default, purple-neon gradient, neumorphic, or showing fake stars/sparkle badges.`;

  const result = await params.router.judgeWithVision({
    systemPrompt: VISION_SYSTEM_PROMPT,
    userPrompt,
    images: [
      loadImageBase64(params.screenshots.t100),
      loadImageBase64(params.screenshots.t900),
      loadImageBase64(params.screenshots.hover),
    ],
    responseMimeType: 'application/json',
  });

  const parsed = parseAndValidateJson(result.text, VisionVerdictSchema);
  const enforced = enforceLiquidGlassVerdict(parsed);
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
  logger.info(`Sending template screenshots for "${params.slug}" to Vision Judge`);

  const userPrompt = `Audit this full multi-section website template (${params.displayName}, slug: ${params.slug}).
Style / Domain: ${params.style}
Description: ${params.description}
Playwright Layout Metrics:
- Sections mounted: ${params.metrics.sectionCount}
- Desktop full height: ${params.metrics.desktopHeightPx}px (overflow: ${params.metrics.desktopOverflowPx}px)
- Mobile overflow: ${params.metrics.mobileOverflowPx}px

Images provided in order: (1) desktop.png full-page 1440px, (2) mobile.png full-page 390px.
Score visual craft, motion cues/visual richness, typography & contrast restraint, and desktop+mobile responsiveness from 1 to 10. Overall score must be >= ${VISION_PASS_THRESHOLD} to pass.`;

  const result = await params.router.judgeWithVision({
    systemPrompt: VISION_SYSTEM_PROMPT,
    userPrompt,
    images: [
      loadImageBase64(params.screenshots.desktop),
      loadImageBase64(params.screenshots.mobile),
    ],
    responseMimeType: 'application/json',
  });

  const parsed = parseAndValidateJson(result.text, VisionVerdictSchema);
  const enforced = enforceLiquidGlassVerdict(parsed);
  logger.info(
    `Vision verdict for "${params.slug}": ${enforced.overallScore}/10 (${enforced.pass ? 'PASS' : 'FAIL'})`,
  );
  return enforced;
}
