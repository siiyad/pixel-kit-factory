import type { RegistryComponentEntry, SiteMetaPlan, VisualInspirationMetrics } from '../shared/index.js';

export const SITE_SECTIONS = [
  'Navbar',
  'Hero',
  'LogoStrip',
  'BentoFeatures',
  'InteractiveShowcase',
  'Pricing',
  'Footer',
] as const;

export type SiteSectionName = (typeof SITE_SECTIONS)[number];

export const SITE_ARCHITECT_SYSTEM = `You are a Principal Creative Director & Frontend Systems Architect building modular, flagship multi-section website templates for Pixel-Kit Factory.

STRICT ENGINEERING & ANTI-SLOP RULES:
- Use React 19, TypeScript strict mode, Tailwind CSS v4, motion/react, and lucide-react.
- NO generic purple-to-blue gradients. Keep obsidian #060010 (or declared theme bg) with restrained accents, crisp hairline borders, strong WCAG AA contrast, and generous spacing.
- NO transition: all / transition-all. Animate transform and opacity only.
- NO broken stock images or external placeholder photo URLs. Build crisp inline SVG schematics/diagrams and compose the supplied verified Pixel-Kit registry components genuinely.
- NO fake customer counts, fabricated quotes/testimonials, or lorem ipsum copy. Label real open standards/stack layers cleanly in LogoStrip.
- Ensure every section is responsive from 390px mobile to 1440px+ desktop with overflow-x-clip safety and minmax(0, 1fr) grid tracks.
- Every interactive control must have crisp :focus-visible styling and accessible ARIA labels.
- Return STRICT JSON ONLY.`;

export function buildSitePlanPrompt(params: {
  slug: string;
  style: string;
  selectedComponents: RegistryComponentEntry[];
  refMetrics?: VisualInspirationMetrics | null;
}): string {
  const refBlock = params.refMetrics
    ? `\nClean-room visual reference hints (zero code scraped):\n- Theme hint: ${params.refMetrics.themeHint}\n- Palette hints: ${params.refMetrics.dominantHexPalette.join(', ') || 'none'}\n- Font hints: ${params.refMetrics.fontHints.join(', ') || 'none'}\n`
    : '';

  return `Plan an original flagship multi-section website template.
Slug: ${params.slug}
Aesthetic & Domain: ${params.style}
Verified Pixel-Kit components that will be genuinely imported:
${params.selectedComponents.map((c) => `- ${c.displayName} (${c.category}): @registry/components/${c.category}/${c.folderName ?? c.displayName}/TS-TW/${c.folderName ?? c.displayName}`).join('\n')}
${refBlock}
Return STRICT JSON:
{
  "displayName": "Short 2-3 word Template Title",
  "description": "Concise 1-2 sentence description (min 20 chars).",
  "tags": ["tag1", "tag2", "tag3", "tag4"],
  "accentHex": "#38f2c8",
  "bgHex": "#060010",
  "inkHex": "#f4f2f8",
  "brandName": "Fictional but grounded product brand name",
  "tagline": "Sharp 6-10 word editorial headline"
}`;
}

export function buildSectionPrompt(params: {
  sectionName: SiteSectionName;
  plan: SiteMetaPlan;
  style: string;
  selectedComponents: RegistryComponentEntry[];
}): string {
  const componentImports = params.selectedComponents
    .map(
      (c) =>
        `- ${c.displayName} (${c.category}): import { ${c.folderName ?? c.displayName} } from '@registry/components/${c.category}/${c.folderName ?? c.displayName}/TS-TW/${c.folderName ?? c.displayName}';`,
    )
    .join('\n');

  const sectionGuidance: Record<SiteSectionName, string> = {
    Navbar: 'Sticky accessible top navigation bar with inline geometric SVG wordmark, 4 concise anchor links, mobile menu toggle button (no horizontal overflow at 390px), and 1 primary CTA button.',
    Hero: 'Full-viewport editorial hero visibly fitting headline, 1 short sentence, and primary/secondary actions above 1280x800. Mount the supplied Background/shader component behind subtle dark scrim if one exists.',
    LogoStrip: 'Clean compatibility/stack strip listing real web technologies (WebGL2, React 19, TypeScript, Tailwind v4, OGL, GSAP) with crisp inline SVG glyphs — NO fake company logos.',
    BentoFeatures: 'Asymmetric responsive bento grid (minmax(0, 1fr) tracks) with 4 sharp engineering capabilities, crisp inline SVG UI diagrams, and Motion hover/reveal restraint.',
    InteractiveShowcase: 'Interactive tabbed workflow showcase using motion/react layoutId pill switching between 3 live architectural views with keyboard-accessible tablist semantics and inline SVG telemetry/schematic preview.',
    Pricing: 'Clean monthly/annual billing toggle (real state switch) with 3 crisp pricing tiers (Starter, Studio, Enterprise), no fake social proof, strong contrast, and aligned CTAs.',
    Footer: 'Editorial multi-column footer with inline SVG brand mark, structured navigation links, license note, and clean bottom hairline rule.',
  };

  return `Generate ONLY the modular section file "sections/${params.sectionName}.tsx" for template "${params.plan.displayName}" (${params.style}).
Brand: ${params.plan.brandName} — "${params.plan.tagline}"
Palette: bg=${params.plan.bgHex}, ink=${params.plan.inkHex}, accent=${params.plan.accentHex}
Available verified Pixel-Kit components to import where natural:
${componentImports || '(none available)'}

SECTION REQUIREMENT (${params.sectionName}):
${sectionGuidance[params.sectionName]}

Export BOTH named export \`export function ${params.sectionName}()\` and \`export default ${params.sectionName};\`.
Zero external image URLs. Zero transition: all. Full mobile 390px + desktop 1440px responsiveness.

Return STRICT JSON:
{
  "code": "Complete TypeScript React section component source.",
  "description": "1-sentence summary of this section's architecture and interactivity.",
  "aiPrompt": "Reusable prompt allowing a developer to regenerate this section standalone."
}`;
}

export function buildRepairSectionPrompt(params: {
  sectionName: SiteSectionName;
  currentCode: string;
  defectReport: string;
  fixInstructions: string;
}): string {
  return `Repair section "sections/${params.sectionName}.tsx" to resolve verification defects.

DEFECTS:
${params.defectReport}

FIX INSTRUCTIONS:
${params.fixInstructions}

CURRENT CODE:
\`\`\`tsx
${params.currentCode}
\`\`\`

Return STRICT JSON:
{
  "code": "Repaired complete TypeScript React section code.",
  "description": "1-sentence summary.",
  "aiPrompt": "Updated reusable standalone prompt."
}`;
}
