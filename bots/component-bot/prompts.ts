import {
  LIQUID_GLASS_COMPONENT_RULES,
  MIDNIGHT_COBALT,
  type ComponentCategory,
  type VisualInspirationMetrics,
} from '../shared/index.js';

export const COMPONENT_ARCHITECT_SYSTEM = `You are a Principal Creative WebGL2, Motion & React 19 Architect building open-source flagship components for Pixel-Kit Factory.

${LIQUID_GLASS_COMPONENT_RULES}

NON-NEGOTIABLE ENGINEERING STANDARDS:
1. Category Engineering Tiers:
   - Backgrounds: MUST use "ogl" (import { Renderer, Triangle, Program, Mesh } from 'ogl' — never OGLRenderer!). Create \`const renderer = new Renderer({ alpha: false, dpr: Math.min(window.devicePixelRatio || 1, 2) }); const gl = renderer.gl; container.appendChild(gl.canvas);\` — NEVER call \`canvas.getContext('webgl2')\` manually. Use React 19 typed refs (\`useRef<number | null>(null)\`). Call \`renderer.render({ scene: mesh })\` directly. Use multi-octave FBM noise + surface-normal specular/Fresnel lighting for high visual craft. Output readable multi-line code. MUST include uniforms uTime, uResolution, uMouse; DPR cap Math.min(window.devicePixelRatio || 1, 2); ResizeObserver; cancelAnimationFrame cleanup; event listener removal; WEBGL_lose_context disposal; and prefers-reduced-motion handling.
   - Text: MUST use "gsap" and "@gsap/react" (useGSAP with scope ref), real staggered/mask/kinetic typography choreography, and prefers-reduced-motion handling.
   - Animations / Components / Micro: MUST use "motion/react" (useMotionValue, useSpring, useTransform, layoutId) or "gsap" for real physics and interactivity.
2. Zero Anti-Slop Violations:
   - NO orange/gold defaults, NO purple-neon AI gradients, NO neumorphism, NO boxy sharp wireframes, NO fake star counts or sparkle badges.
   - NO transition: all / transition-all. Animate transform and opacity only.
   - NO eval, new Function, dangerouslySetInnerHTML, lorem ipsum, or placeholder stock image URLs.
   - Do NOT import clsx or tailwind-merge — use plain template literals for className.
   - Zero unused imports or variables.
   - Every interactive control must have visible :focus-visible outline and proper ARIA attributes.
   - LUCIDE-REACT & REACT 19 ICON RULES (MANDATORY):
     * NEVER import removed brand/social icons from \`lucide-react\`: \`Github\`, \`Twitter\`, \`Linkedin\`, \`Facebook\`, \`Instagram\`, \`Youtube\`, \`Slack\`, \`Discord\`, \`Twitch\`, \`Gitlab\`, \`Figma\`, \`Dribbble\`, \`Chrome\`, \`Codepen\`, \`Codesandbox\`. For brand marks, write clean inline \`<svg>\`; for UI icons, use verified exports like \`Globe\`, \`Code2\`, \`Terminal\`, \`ArrowUpRight\`, \`Share2\`, \`Mail\`, \`ArrowRight\`, \`Layers\`, \`Check\`.
     * When passing icon components as props, ALWAYS use \`import type { LucideIcon } from 'lucide-react'\` (or \`React.ElementType\`) — NEVER custom \`ComponentType<{ 'aria-hidden'?: string }>\` (breaks React 19 \`Booleanish\`).
   - MOTION/REACT v15 TYPING RULE:
     * NEVER spread \`React.ButtonHTMLAttributes\` / \`React.HTMLAttributes\` directly onto \`motion.button\` / \`motion.div\` (its \`children\` conflicts with \`MotionValue\`). Use \`HTMLMotionProps<'button'>\` (from \`motion/react\`) OR explicitly destructure props like \`{ children, onClick, className, disabled, type, 'aria-label': ariaLabel }\` instead of raw \`{...props}\`.
   - HOVER & VISUAL CRAFT:
     * Every interactive component MUST exhibit a clearly visible hover & pointer response (border specular rim brightening, subtle scale/lift transform, pointer-tracked radial sheen/glow on Midnight Cobalt \`#060913\` or Glacier Mist \`#F2F5F8\`, optical 1px rim \`border-white/15\` + \`shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]\`) so Playwright \`t900 -> hover\` diff exceeds 1.5% and Vision scores >= 8.5/10.
3. Return STRICT JSON ONLY (no markdown prose outside JSON).`;

export function buildPass1CreatePrompt(params: {
  category: ComponentCategory;
  concept: string;
  suggestedName?: string;
  refMetrics?: VisualInspirationMetrics | null;
}): string {
  const refBlock = params.refMetrics
    ? `\nClean-room visual token spec (NO source code scraped — build 100% original code):\n- Theme hint: ${params.refMetrics.themeHint}\n- Dominant palette hex hints: ${params.refMetrics.dominantHexPalette.join(', ') || 'none'}\n- Font hints: ${params.refMetrics.fontHints.join(', ') || 'none'}\n`
    : '';

  return `PASS 1 — CORE PROOF ONLY (keep response concise, <= 4,096 tokens).
Do NOT generate JS-TW, TS-CSS, JS-CSS, or prompt.md yet — those run in Pass 2 AFTER verification passes.

Architect an original, flagship "${params.category}" component for Pixel-Kit's macOS Liquid Glass system.
Concept: ${params.concept}
${params.suggestedName ? `Preferred 2-word PascalCase studio name: ${params.suggestedName}` : 'Use a restrained 2-word PascalCase studio name (ban Cyber/Neon/Ultra/Quantum/Matrix).'}
${refBlock}
Produce STRICT JSON with these exact keys:
{
  "slug": "kebab-case-slug",
  "displayName": "TwoWordStudioName",
  "description": "Concise 1-2 sentence technical & visual description (min 15 chars).",
  "tags": ["tag1", "tag2", "tag3", "tag4"],
  "dependencies": ["exact-npm-packages-needed-besides-react"],
  "tsTwCode": "Complete self-contained TS + Tailwind v4 React 19 component exporting named + default export. Accepts typed optional props matching propsSchema.",
  "demoCode": "Complete demo.tsx MUST import from exact path './TS-TW/<DisplayName>' (never './<DisplayName>' or './<slug>'). Render on Midnight Cobalt (${MIDNIGHT_COBALT.bg} / ${MIDNIGHT_COBALT.accent}) or Glacier Mist (#F2F5F8 / #0D9488) with curved squircle radii (rounded-[24px]) and 1px optical rim. Forward incoming props into the component and export default.",
  "propsSchema": [
    { "name": "speed", "label": "Speed", "type": "number", "defaultValue": 1, "min": 0.2, "max": 3, "step": 0.1 }
    // Recommend 3 to 5 real interactive controls (min 2, max 6). Every control MUST visibly update the rendered canvas/DOM!
  ]
}`;
}

export function buildPass1MitAuditPrompt(params: {
  category: ComponentCategory;
  repo: string;
  filePath: string;
  license: string;
  customName?: string;
  rawSource: string;
}): string {
  return `PASS 1 — CORE PROOF ONLY (keep response concise, <= 4,096 tokens).
Do NOT generate JS-TW, TS-CSS, JS-CSS, or prompt.md yet.

Audit and upgrade this verified ${params.license}-licensed file from ${params.repo}/${params.filePath}.
Target category: ${params.category}
${params.customName ? `Target 2-word PascalCase studio name: ${params.customName}` : 'Use a restrained 2-word PascalCase studio name (no AI clichés).'}

TASKS:
1. Fix bugs, memory leaks, missing cleanup (rAF, listeners, ResizeObserver, WebGL context loss), SSR hazards, and strict TS errors.
2. Upgrade performance (GPU compositing only, DPR cap <= 2, prefers-reduced-motion fallback, zero transition: all).
3. Upgrade styling to macOS Liquid Glass (Midnight Cobalt ${MIDNIGHT_COBALT.bg}/${MIDNIGHT_COBALT.accent} or Glacier Mist #F2F5F8/#0D9488, squircle 20px-28px radii, 1px optical specular rim).
4. Preserve original ${params.license} attribution in header comment.

ORIGINAL SOURCE (${params.rawSource.length} chars):
\`\`\`
${params.rawSource.slice(0, 14000)}
\`\`\`

Produce STRICT JSON with exact keys:
{
  "slug": "kebab-case-slug",
  "displayName": "TwoWordStudioName",
  "description": "Concise technical summary of the upgraded component.",
  "tags": ["tag1", "tag2", "tag3", "tag4"],
  "dependencies": ["npm-deps-excluding-react"],
  "tsTwCode": "Upgraded TS + Tailwind v4 component with named + default export.",
  "demoCode": "demo.tsx MUST import from exact path './TS-TW/<DisplayName>' (never './<DisplayName>' or './<slug>'), rendering on Midnight Cobalt or Glacier Mist forwarding props.",
  "propsSchema": [
    { "name": "speed", "label": "Speed", "type": "number", "defaultValue": 1, "min": 0.2, "max": 3, "step": 0.1 }
    // Recommend 3 to 5 real interactive controls (min 2, max 6).
  ]
}`;
}

export function buildPass1RepairPrompt(params: {
  displayName: string;
  category: ComponentCategory;
  tsTwCode: string;
  demoCode: string;
  propsSchemaJson?: string;
  defectReport: string;
  fixInstructions: string;
}): string {
  const schemaHint = params.propsSchemaJson
    ? `\nEXISTING propsSchema (reuse verbatim unless a fix requires changing a prop):\n${params.propsSchemaJson}\n`
    : '';

  return `PASS 1 REPAIR required for "${params.displayName}" (${params.category}). Keep response concise (<= 4,096 tokens).

DEFECTS DETECTED:
${params.defectReport}

CONCRETE FIX INSTRUCTIONS:
${params.fixInstructions}
${schemaHint}
CURRENT TS-TW CODE:
\`\`\`tsx
${params.tsTwCode}
\`\`\`

CURRENT DEMO CODE:
\`\`\`tsx
${params.demoCode}
\`\`\`

Fix every defect cleanly while preserving Liquid Glass styling (squircle 20px-28px radii, 1px optical rim, Midnight Cobalt/Glacier Mist, no orange/gold or purple-neon), OGL/GSAP/Motion standards, DPR cap <= 2, ResizeObserver, WEBGL_lose_context, prefers-reduced-motion, and interactive prop updates.
Return STRICT JSON with exact keys:
{
  "slug": "same-slug",
  "displayName": "${params.displayName}",
  "description": "Updated concise description.",
  "tags": ["tag1", "tag2", "tag3"],
  "dependencies": ["npm-deps-excluding-react"],
  "tsTwCode": "Fixed complete TS-TW component.",
  "demoCode": "Fixed complete demo.tsx importing from './TS-TW/${params.displayName}'.",
  "propsSchema": [
    { "name": "speed", "label": "Speed", "type": "number", "defaultValue": 1, "min": 0.2, "max": 3, "step": 0.1 }
    // Recommend 3 to 5 items (min 2, max 6); EVERY item MUST visibly update the rendered canvas/DOM!
  ]
}`;
}

export function buildPass2PackagingPrompt(params: {
  displayName: string;
  slug: string;
  category: ComponentCategory;
  description: string;
  dependencies: string[];
  license: string;
  propsSchemaJson: string;
  tsTwCode: string;
}): string {
  return `PASS 2 — PACKAGING ONLY (Pass 1 already passed tsc, eslint, Playwright motion + slider proof, and Vision >= 8.5/10).

Convert "${params.displayName}" (slug: "${params.slug}", category: "${params.category}") into the remaining 3 Pixel-Kit variants AND write the A-to-Z Vibe Coder \`prompt.md\`.
Every variant must preserve identical visual output, shader uniforms, motion physics, ResizeObserver, prefers-reduced-motion, and cleanup.
Standalone CSS files MUST contain real complete CSS rules (never empty, never @apply, never transition: all).

VERIFIED TS-TW/${params.displayName}.tsx:
\`\`\`tsx
${params.tsTwCode}
\`\`\`

METADATA:
- Description: ${params.description}
- License: ${params.license}
- Dependencies: ${params.dependencies.join(', ') || 'none'}
- Props Schema: ${params.propsSchemaJson}

\`promptMd\` MUST be an A-to-Z Vibe Coder blueprint containing:
1. Complete file tree
2. Exact npm dependencies
3. Color, squircle radius (20px-28px), and optical 1px rim tokens (Midnight Cobalt #060913/#3B82F6 & Glacier Mist #F2F5F8/#0D9488)
4. Exact spring / shader math & reduced-motion rules
5. Responsive rules (390px -> 1440px+)
6. Full self-contained reference code block

Return STRICT JSON with exact keys:
{
  "jsTwCode": "Complete JS-TW/${params.displayName}.jsx (no TS annotations, Tailwind classes intact).",
  "tsCssCode": "Complete TS-CSS/${params.displayName}.tsx importing './${params.displayName}.css' (no Tailwind classes).",
  "tsCssStyles": "Real standalone CSS for TS-CSS/${params.displayName}.css (min 80 chars, no transition: all).",
  "jsCssCode": "Complete JS-CSS/${params.displayName}.jsx importing './${params.displayName}.css' (no TS, no Tailwind classes).",
  "jsCssStyles": "Real standalone CSS for JS-CSS/${params.displayName}.css (min 80 chars, no transition: all).",
  "promptMd": "Complete A-to-Z Vibe Coder blueprint markdown."
}`;
}

// Legacy aliases kept for compatibility
export const buildCreateComponentPrompt = buildPass1CreatePrompt;
export const buildMitAuditPrompt = buildPass1MitAuditPrompt;
export const buildRepairComponentPrompt = buildPass1RepairPrompt;
export const buildVariantConversionPrompt = buildPass2PackagingPrompt;
