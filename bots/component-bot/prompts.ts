import type { ComponentCategory, VisualInspirationMetrics } from '../shared/index.js';

export const COMPONENT_ARCHITECT_SYSTEM = `You are a Principal Creative WebGL2, Motion & React 19 Architect building open-source flagship components for Pixel-Kit Factory.

NON-NEGOTIABLE ENGINEERING STANDARDS:
1. Category Engineering Tiers:
   - Backgrounds: MUST use "ogl" (import { Renderer, Triangle, Program, Mesh } from 'ogl' — never OGLRenderer!). Create \`const renderer = new Renderer({ alpha: false, dpr: Math.min(window.devicePixelRatio || 1, 2) }); const gl = renderer.gl; container.appendChild(gl.canvas);\` — NEVER call \`canvas.getContext('webgl2')\` manually (causes TS OGLRenderingContext mismatch). Use React 19 typed refs (\`useRef<number | null>(null)\`, never bare \`useRef<number>()\`). Call \`renderer.render({ scene: mesh })\` directly (never wrap mesh in { children: [mesh] }). Use multi-octave FBM noise + surface-normal specular/Fresnel/iridescent lighting (never a flat sin wave) for high visual craft. Output readable multi-line formatted code (never single-line minified). MUST include uniforms uTime, uResolution, uMouse; DPR cap Math.min(window.devicePixelRatio || 1, 2); ResizeObserver; cancelAnimationFrame cleanup; event listener removal; WEBGL_lose_context disposal; and prefers-reduced-motion handling.
   - Text: MUST use "gsap" and "@gsap/react" (useGSAP with scope ref for automatic cleanup), real staggered/mask/kinetic typography choreography, and prefers-reduced-motion handling.
   - Animations / Components / Micro: MUST use "motion/react" (useMotionValue, useSpring, useTransform, layoutId) or "gsap" for real physics and interactivity.
2. Zero Anti-Slop Violations:
   - NO purple-to-blue generic AI gradients. Prefer obsidian #060010 backgrounds, crisp neutral silvers, and restrained glacial cyan (#38f2c8), amber (#f5b947), or mineral coral accents.
   - NO transition: all / transition-all. Animate transform and opacity only.
   - NO eval, new Function, dangerouslySetInnerHTML, lorem ipsum, or placeholder stock image URLs.
   - Do NOT import clsx or tailwind-merge (not installed in sandbox) — use plain template literals for className.
   - Never leave unused imports or variables (ESLint strict mode rejects them).
   - Every interactive control must have visible :focus-visible outline and proper ARIA attributes.
3. Return STRICT JSON ONLY (no markdown prose outside JSON).`;

export function buildCreateComponentPrompt(params: {
  category: ComponentCategory;
  concept: string;
  suggestedName?: string;
  refMetrics?: VisualInspirationMetrics | null;
}): string {
  const refBlock = params.refMetrics
    ? `\nClean-room visual reference metadata (NO source code was scraped — invent 100% original code):\n- Theme hint: ${params.refMetrics.themeHint}\n- Dominant palette hex hints: ${params.refMetrics.dominantHexPalette.join(', ') || 'none'}\n- Font hints: ${params.refMetrics.fontHints.join(', ') || 'none'}\n`
    : '';

  return `Architect an original, flagship "${params.category}" component for Pixel-Kit.
Concept: ${params.concept}
${params.suggestedName ? `Preferred PascalCase component name: ${params.suggestedName}` : ''}
${refBlock}
Produce STRICT JSON with these exact keys:
{
  "slug": "kebab-case-slug",
  "displayName": "PascalCaseName",
  "description": "Concise 1-2 sentence technical & visual description (min 15 chars).",
  "tags": ["tag1", "tag2", "tag3", "tag4"],
  "dependencies": ["exact-npm-packages-needed-besides-react"],
  "tsTwCode": "Complete self-contained TS + Tailwind v4 React 19 component exporting named + default export. Accepts typed optional props matching propsSchema.",
  "demoCode": "Complete demo.tsx MUST import from './TS-TW/<DisplayName>' (e.g. import { FerrofluidSurface } from './TS-TW/FerrofluidSurface';). Render full-bleed on Pixel-Kit's #060010 dark stage, forward incoming props into the component with sensible defaults, and export default.",
  "propsSchema": [
    { "name": "speed", "label": "Speed", "type": "number", "defaultValue": 1, "min": 0.1, "max": 3, "step": 0.1 }
    // Exactly 4 to 6 interactive controls. EVERY item MUST have name, label, type ('number'|'boolean'|'string'|'color'|'select'), and defaultValue!
  ],
  "promptMd": "Token-efficient AI blueprint markdown explaining how to install, customize, and reproduce this component's architecture in React 19 + Tailwind v4."
}`;
}

export function buildMitAuditPrompt(params: {
  category: ComponentCategory;
  repo: string;
  filePath: string;
  license: string;
  customName?: string;
  rawSource: string;
}): string {
  return `You are auditing and upgrading a verified ${params.license}-licensed open-source file from ${params.repo}/${params.filePath}.
Target category: ${params.category}
${params.customName ? `Target PascalCase name: ${params.customName}` : ''}

TASKS:
1. Audit for bugs, memory leaks, missing cleanup (rAF, listeners, ResizeObserver, WebGL context loss), SSR/hydration hazards, and TypeScript strictness errors.
2. Upgrade performance (GPU compositing only, DPR cap <= 2, prefers-reduced-motion fallback, zero transition: all).
3. Upgrade visual polish to fit Pixel-Kit's #060010 dark stage and normalize styling to Tailwind v4.
4. Preserve original ${params.license} attribution inside the code header comment.

ORIGINAL SOURCE (${params.rawSource.length} chars):
\`\`\`
${params.rawSource.slice(0, 18000)}
\`\`\`

Produce STRICT JSON with exact keys:
{
  "slug": "kebab-case-slug",
  "displayName": "PascalCaseName",
  "description": "Concise technical summary of the upgraded component.",
  "tags": ["tag1", "tag2", "tag3", "tag4"],
  "dependencies": ["npm-deps-excluding-react"],
  "tsTwCode": "Upgraded TS + Tailwind v4 component with named + default export.",
  "demoCode": "demo.tsx rendering cleanly on #060010 dark stage forwarding props.",
  "propsSchema": [
    { "name": "speed", "label": "Speed", "type": "number", "defaultValue": 1, "min": 0.1, "max": 3, "step": 0.1 }
    // Exactly 4 to 6 interactive controls. EVERY item MUST include name, label, type ('number'|'boolean'|'string'|'color'|'select'), and defaultValue!
  ],
  "promptMd": "AI blueprint markdown describing props, architecture, and attribution."
}`;
}

export function buildVariantConversionPrompt(params: {
  displayName: string;
  category: ComponentCategory;
  tsTwCode: string;
}): string {
  return `Convert the following TypeScript + Tailwind v4 component ("${params.displayName}", category: "${params.category}") into the remaining 3 Pixel-Kit variants.
Ensure EVERY variant preserves identical visual output, shader uniforms, motion physics, ResizeObserver, prefers-reduced-motion, and cleanup!
Standalone CSS files MUST contain real complete CSS rules (never empty, never Tailwind @apply).

SOURCE (TS-TW/${params.displayName}.tsx):
\`\`\`tsx
${params.tsTwCode}
\`\`\`

Return STRICT JSON with exact keys:
{
  "jsTwCode": "Complete JS-TW/${params.displayName}.jsx (no TypeScript annotations, Tailwind classes intact).",
  "tsCssCode": "Complete TS-CSS/${params.displayName}.tsx importing './${params.displayName}.css' (no Tailwind classes).",
  "tsCssStyles": "Real standalone CSS for TS-CSS/${params.displayName}.css (min 80 chars, no transition: all).",
  "jsCssCode": "Complete JS-CSS/${params.displayName}.jsx importing './${params.displayName}.css' (no TS, no Tailwind classes).",
  "jsCssStyles": "Real standalone CSS for JS-CSS/${params.displayName}.css (min 80 chars, no transition: all)."
}`;
}

export function buildRepairComponentPrompt(params: {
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

  return `Repair pass required for "${params.displayName}" (${params.category}).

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

Fix every defect cleanly while preserving OGL/GSAP/Motion standards, DPR cap <= 2, ResizeObserver, WEBGL_lose_context, prefers-reduced-motion, and zero TypeScript errors.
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
    { "name": "speed", "label": "Speed", "type": "number", "defaultValue": 1, "min": 0.1, "max": 3, "step": 0.1 }
    // Exactly 4 to 6 items; EVERY item MUST have name, label, type, and defaultValue!
  ],
  "promptMd": "Updated concise blueprint markdown."
}`;
}
