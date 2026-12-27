export interface ThemePreset {
  id: 'midnight-cobalt' | 'glacier-mist';
  label: string;
  bg: string;
  surface: string;
  surfaceElevated: string;
  rim: string;
  rimSubtle: string;
  ink: string;
  inkMuted: string;
  accent: string;
  accentSoft: string;
}

export const MIDNIGHT_COBALT: ThemePreset = {
  id: 'midnight-cobalt',
  label: 'Midnight Cobalt',
  bg: '#060913',
  surface: 'rgba(13, 19, 36, 0.72)',
  surfaceElevated: 'rgba(20, 29, 52, 0.78)',
  rim: 'rgba(255, 255, 255, 0.14)',
  rimSubtle: 'rgba(255, 255, 255, 0.08)',
  ink: '#F2F5FA',
  inkMuted: '#9BA8BF',
  accent: '#3B82F6',
  accentSoft: 'rgba(59, 130, 246, 0.16)',
};

export const GLACIER_MIST: ThemePreset = {
  id: 'glacier-mist',
  label: 'Glacier Mist',
  bg: '#F2F5F8',
  surface: 'rgba(255, 255, 255, 0.78)',
  surfaceElevated: 'rgba(255, 255, 255, 0.92)',
  rim: 'rgba(11, 18, 32, 0.10)',
  rimSubtle: 'rgba(11, 18, 32, 0.06)',
  ink: '#0B1220',
  inkMuted: '#526076',
  accent: '#0D9488',
  accentSoft: 'rgba(13, 148, 136, 0.14)',
};

export const LIQUID_GLASS_TOKENS = {
  themes: {
    midnightCobalt: MIDNIGHT_COBALT,
    glacierMist: GLACIER_MIST,
  },
  radii: {
    cardSm: '20px',
    cardMd: '24px',
    cardLg: '28px',
    pill: '9999px',
  },
  rimWidth: '1px',
  backdropBlur: '24px',
  motion: {
    spring: { stiffness: 320, damping: 28, mass: 0.9 },
    easeCurve: 'cubic-bezier(0.22, 1, 0.36, 1)',
    durationMs: 280,
    allowedProperties: ['transform', 'opacity'] as const,
  },
} as const;

export const ALLOWED_LICENSES = ['MIT', 'Apache-2.0', 'BSD-3-Clause', 'ISC'] as const;

export const VISION_PASS_THRESHOLD = 8.5;

export const BANNED_AI_CLICHE_TERMS = new Set<string>([
  'cyber',
  'neon',
  'ultra',
  'quantum',
  'matrix',
  'hyper',
  'mega',
  'super',
  'turbo',
  'nexus',
  'vortex',
  'synergy',
  'holo',
  'holographic',
  'futuristic',
  'epic',
  'ultimate',
  'xtreme',
  'ai',
  'gpt',
  'llm',
  'wizard',
  'magic',
  'ninja',
  'guru',
  'rockstar',
  'metaverse',
  'web3',
  'crypto',
  'blockchain',
  'sparkle',
  'sparkles',
]);

const BANNED_COMPOUND_CLICHES: RegExp[] = [
  /cyber\s*neon/i,
  /ultra\s*glow/i,
  /quantum\s*matrix/i,
  /hyper\s*flux/i,
  /neon\s*pulse/i,
  /ai\s*magic/i,
  /2077/,
];

export const BANNED_DEFAULT_ACCENT_HEXES: RegExp[] = [
  /#f5b947\b/i,
  /#f59e0b\b/i,
  /#fbbf24\b/i,
  /#eab308\b/i,
  /#ff9900\b/i,
  /#ff6b00\b/i,
  /#f97316\b/i,
  /#ea580c\b/i,
  /#d97706\b/i,
];

export const VISION_HARD_REJECT_DEFECT_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'boxy wireframe layout', regex: /\bboxy\b|\bwireframe\b|\bsharp unstyled boxes\b/i },
  { label: 'generic AI styling', regex: /\bgeneric ai\b|\bai slop\b|\bpurple[- ]?neon\b|\bpurple[- ]to[- ]blue\b/i },
  { label: 'lacking motion/hover craft', regex: /\bno motion\b|\bstatic\b.*\bno hover\b|\blacks? hover\b|\blacking motion\b/i },
  { label: 'neumorphism', regex: /\bneumorph(?:ism|ic)\b/i },
  { label: 'fake star/sparkle badge', regex: /\bfake star\b|\bsparkle badge\b/i },
];

export function splitStudioNameWords(raw: string): string[] {
  const spaced = raw
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/[-_./]+/g, ' ');
  return spaced
    .split(/\s+/)
    .map((word) => word.trim())
    .filter(Boolean);
}

export interface StudioNameValidationResult {
  valid: boolean;
  wordCount: number;
  words: string[];
  reasons: string[];
}

/**
 * Enforces restrained 2-word studio naming (1–2 words allowed, 2 preferred)
 * and rejects cliché AI/cyber/neon/quantum/ultra names.
 */
export function validateStudioName(name: string): StudioNameValidationResult {
  const trimmed = name.trim();
  const words = splitStudioNameWords(trimmed);
  const reasons: string[] = [];

  if (!trimmed || words.length === 0) {
    return { valid: false, wordCount: 0, words: [], reasons: ['Name cannot be empty.'] };
  }

  if (words.length > 2) {
    reasons.push(
      `Expected restrained 1–2 word studio name, found ${words.length} words ("${words.join(' ')}").`,
    );
  }

  if (/\d/.test(trimmed)) {
    reasons.push(`Avoid numeric suffixes or year tags in studio name ("${trimmed}").`);
  }

  for (const pattern of BANNED_COMPOUND_CLICHES) {
    if (pattern.test(trimmed)) {
      reasons.push(`Matches banned AI cliché pattern (${pattern.source}).`);
      break;
    }
  }

  for (const word of words) {
    const lower = word.toLowerCase();
    if (BANNED_AI_CLICHE_TERMS.has(lower)) {
      reasons.push(`Contains banned AI cliché word "${word}".`);
    }
  }

  return {
    valid: reasons.length === 0,
    wordCount: words.length,
    words,
    reasons,
  };
}

export function isBannedAiClicheName(name: string): boolean {
  return !validateStudioName(name).valid;
}

export function hasHardRejectVisionDefect(defects: string[]): string | null {
  for (const defect of defects) {
    for (const rule of VISION_HARD_REJECT_DEFECT_PATTERNS) {
      if (rule.regex.test(defect)) {
        return rule.label;
      }
    }
  }
  return null;
}

export const LIQUID_GLASS_COMPONENT_RULES = `LIQUID GLASS CRAFT SYSTEM (macOS Liquid Glass — MANDATORY):
- Presentation palette: Use ONLY theme-agnostic styling, **Midnight Cobalt** (bg \`${MIDNIGHT_COBALT.bg}\`, surface \`${MIDNIGHT_COBALT.surface}\`, optical rim \`1px solid ${MIDNIGHT_COBALT.rim}\`, ink \`${MIDNIGHT_COBALT.ink}\`, accent \`${MIDNIGHT_COBALT.accent}\`), OR **Glacier Mist** (bg \`${GLACIER_MIST.bg}\`, surface \`${GLACIER_MIST.surface}\`, optical rim \`1px solid ${GLACIER_MIST.rim}\`, ink \`${GLACIER_MIST.ink}\`, accent \`${GLACIER_MIST.accent}\`).
- STRICTLY BANNED: orange/gold defaults, purple-neon AI gradients, neumorphism, boxy sharp wireframes, fake star counts, or sparkle badges.
- Geometry & Optics: curved squircle radii (\`20px–28px\`, e.g. \`rounded-[24px]\`), optical \`1px\` specular inner/outer rims, restrained backdrop blur (\`backdrop-blur-xl\`), layered optical depth.
- Physics: smooth GPU-composited \`transform\` and \`opacity\` hover/press transitions ONLY (spring \`stiffness: 320, damping: 28\` or \`${LIQUID_GLASS_TOKENS.motion.easeCurve}\`). Never use \`transition: all\` or \`transition-all\`.
- Naming: restrained **2-word studio name** in PascalCase (e.g. \`AuroraCaustics\`, \`SlateDock\`, \`CobaltLens\`). Ban AI clichés (\`CyberNeonCard\`, \`UltraGlow\`, \`QuantumMatrix\`, \`Hyper*\`, \`Nexus*\`, \`*2077\`).
- Licensing: Direct imports allow ONLY \`MIT\`, \`Apache-2.0\`, \`BSD-3-Clause\`, \`ISC\` with attribution in \`meta.json\`. Non-MIT inspirations are visual/CDP token specs only — build 100% original code from scratch.`;

export const LIQUID_GLASS_SITE_RULES = `LIQUID GLASS SITE SYSTEM (macOS Liquid Glass — MANDATORY):
- Default themes: **Midnight Cobalt** (\`${MIDNIGHT_COBALT.bg}\` bg, \`${MIDNIGHT_COBALT.accent}\` Cobalt accent, \`${MIDNIGHT_COBALT.ink}\` ink) OR **Glacier Mist** (\`${GLACIER_MIST.bg}\` bg, \`${GLACIER_MIST.accent}\` Teal accent, \`${GLACIER_MIST.ink}\` ink).
- STRICTLY BANNED: orange/gold defaults, purple-neon AI gradients, neumorphism, boxy wireframes, fake star counts, sparkle badges, fabricated testimonials, or lorem ipsum.
- Curved squircle surfaces (\`20px–28px\`), optical \`1px\` specular rims (\`rgba(255,255,255,0.14)\` dark / \`rgba(11,18,32,0.10)\` light), smooth \`transform\`/\`opacity\` hover physics.
- Restrained 2-word studio naming (no AI clichés like \`QuantumMatrix\`, \`UltraGlow\`, \`CyberNeon*\`).
- Responsive \`390px\` → \`1440px+\` with \`overflow-x: clip\` and \`minmax(0, 1fr)\` grid tracks.`;

export const LIQUID_GLASS_VISION_RUBRIC = `Score strictly against the **macOS Liquid Glass** craft bar (PASS threshold >= ${VISION_PASS_THRESHOLD}/10):
- HARD REJECT (< ${VISION_PASS_THRESHOLD}/10) if:
  1. Boxy, flat, sharp-edged wireframe cards instead of curved squircle radii (20px–28px) and optical 1px specular rims.
  2. Generic AI styling: purple-neon gradients, orange/gold default clichés, neumorphism, fake star counts, or sparkle badges.
  3. Lacking motion/hover craft: static output, minimal delta across t100 -> t900 -> hover, or props slider change fails to visibly update canvas/DOM.
  4. Broken/blank canvas, clipped text, horizontal overflow, or poor WCAG AA contrast.
- REWARD:
  - Midnight Cobalt (#060913 / #3B82F6) or Glacier Mist (#F2F5F8 / #0D9488) precision and atmospheric restraint.
  - Optical 1px specular rims, layered depth, crisp display/body typography hierarchy, smooth transform/opacity physics.
  - Clear visual progression from t100 -> t900 -> hover and responsive integrity at 1280px/1440px and 390px.`;

export function buildAZVibeCoderPromptTemplate(params: {
  displayName: string;
  slug: string;
  category: string;
  description: string;
  dependencies: string[];
  license: string;
  propsSchema: Array<{ name: string; label: string; type: string; defaultValue: unknown }>;
  tsTwCode: string;
  cssHint?: string;
}): string {
  const depsCmd =
    params.dependencies.length > 0 ? `npm install ${params.dependencies.join(' ')}` : '# No extra packages required beyond React 19 + Tailwind v4';
  const fileTree = [
    `registry/components/${params.category}/${params.displayName.replace(/\s+/g, '')}/`,
    `├── TS-TW/${params.displayName.replace(/\s+/g, '')}.tsx`,
    `├── JS-TW/${params.displayName.replace(/\s+/g, '')}.jsx`,
    `├── TS-CSS/${params.displayName.replace(/\s+/g, '')}.tsx`,
    `├── TS-CSS/${params.displayName.replace(/\s+/g, '')}.css`,
    `├── JS-CSS/${params.displayName.replace(/\s+/g, '')}.jsx`,
    `├── JS-CSS/${params.displayName.replace(/\s+/g, '')}.css`,
    `├── demo.tsx`,
    `├── meta.json`,
    `└── prompt.md`,
  ].join('\n');

  const propsTable = params.propsSchema
    .map((p) => `| \`${p.name}\` | \`${p.type}\` | \`${JSON.stringify(p.defaultValue)}\` | ${p.label} |`)
    .join('\n');

  return `# ${params.displayName} — A-to-Z Vibe Coder Blueprint

${params.description}

- **Category:** \`${params.category}\`
- **Slug:** \`${params.slug}\`
- **License:** \`${params.license}\`

## 1. File Tree
\`\`\`text
${fileTree}
\`\`\`

## 2. Dependencies
\`\`\`bash
${depsCmd}
\`\`\`

## 3. Liquid Glass Color, Radius & Rim Tokens
| Token | Midnight Cobalt (Dark) | Glacier Mist (Light) |
| --- | --- | --- |
| Background | \`${MIDNIGHT_COBALT.bg}\` | \`${GLACIER_MIST.bg}\` |
| Surface | \`${MIDNIGHT_COBALT.surface}\` | \`${GLACIER_MIST.surface}\` |
| Optical Rim | \`1px solid ${MIDNIGHT_COBALT.rim}\` | \`1px solid ${GLACIER_MIST.rim}\` |
| Ink | \`${MIDNIGHT_COBALT.ink}\` | \`${GLACIER_MIST.ink}\` |
| Signal Accent | \`${MIDNIGHT_COBALT.accent}\` | \`${GLACIER_MIST.accent}\` |
| Squircle Radius | \`20px–28px\` (\`rounded-[24px]\`) | \`20px–28px\` (\`rounded-[24px]\`) |

## 4. Spring / Shader Math & Motion Rules
- Use GPU-composited \`transform\` and \`opacity\` only (never animate layout dimensions or catch-all transitions).
- Spring baseline: \`stiffness: ${LIQUID_GLASS_TOKENS.motion.spring.stiffness}\`, \`damping: ${LIQUID_GLASS_TOKENS.motion.spring.damping}\`, \`mass: ${LIQUID_GLASS_TOKENS.motion.spring.mass}\`.
- Easing curve: \`${LIQUID_GLASS_TOKENS.motion.easeCurve}\` (${LIQUID_GLASS_TOKENS.motion.durationMs}ms).
- WebGL shaders (if \`Backgrounds\`): cap DPR at \`Math.min(window.devicePixelRatio || 1, 2)\`, sync viewport with \`ResizeObserver\`, animate with \`uTime\`/\`uResolution\`/\`uMouse\`, and dispose context via \`WEBGL_lose_context\`.
- Always respect \`prefers-reduced-motion: reduce\`.

## 5. Responsive Rules
- Fluid container with \`overflow-x: clip\` and \`minmax(0, 1fr)\` CSS Grid tracks.
- Verify cleanly from \`390px\` mobile to \`1440px+\` desktop with zero horizontal overflow.
- Preserve visible \`:focus-visible\` outlines and accessible ARIA semantics on every control.

## 6. Props Contract
| Prop | Type | Default | Label |
| --- | --- | --- | --- |
${propsTable}

## 7. Self-Contained Reference Code (\`TS-TW\`)
\`\`\`tsx
${params.tsTwCode.trim()}
\`\`\`
${params.cssHint ? `\n## 8. Standalone CSS Notes\n${params.cssHint}\n` : ''}`;
}
