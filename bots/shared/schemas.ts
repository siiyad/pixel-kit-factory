import { z } from 'zod';

export const ComponentCategorySchema = z.enum([
  'Backgrounds',
  'Text',
  'Animations',
  'Components',
  'Micro',
]);
export type ComponentCategory = z.infer<typeof ComponentCategorySchema>;

export const AllowedLicenseSchema = z.enum([
  'MIT',
  'Apache-2.0',
  'BSD-3-Clause',
  'ISC',
]);
export type AllowedLicense = z.infer<typeof AllowedLicenseSchema>;

export const PropControlSchema = z.object({
  name: z.string().min(1),
  label: z.string().min(1),
  type: z.enum(['number', 'boolean', 'string', 'color', 'select']),
  defaultValue: z.union([z.number(), z.boolean(), z.string()]),
  min: z.number().optional(),
  max: z.number().optional(),
  step: z.number().optional(),
  options: z.array(z.string()).optional(),
  description: z.string().optional(),
});
export type PropControlSpec = z.infer<typeof PropControlSchema>;

export const AttributionSchema = z.object({
  repo: z.string(),
  path: z.string().optional(),
  author: z.string().optional(),
  license: AllowedLicenseSchema,
  licenseUrl: z.string().optional(),
  notice: z.string().optional(),
});
export type Attribution = z.infer<typeof AttributionSchema>;

export const ComponentMetaSchema = z.object({
  slug: z.string().min(1),
  displayName: z.string().min(1),
  category: ComponentCategorySchema,
  description: z.string().min(10),
  tags: z.array(z.string()).default([]),
  dependencies: z.array(z.string()).default([]),
  license: AllowedLicenseSchema,
  attribution: AttributionSchema.nullable().default(null),
  sourceUrl: z.string().nullable().default(null),
  propsSchema: z.array(PropControlSchema).min(1).max(8),
  bundleKB: z.number().nonnegative(),
  createdAt: z.string(),
});
export type ComponentMeta = z.infer<typeof ComponentMetaSchema>;

export const TemplateMetaSchema = z.object({
  slug: z.string().min(1),
  displayName: z.string().min(1),
  style: z.string().min(3),
  description: z.string().min(10),
  tags: z.array(z.string()).default([]),
  dependencies: z.array(z.string()).default([]),
  license: AllowedLicenseSchema,
  attribution: AttributionSchema.nullable().default(null),
  sourceUrl: z.string().nullable().default(null),
  usedComponents: z.array(z.string()).min(1),
  sections: z.array(z.string()).min(1),
  bundleKB: z.number().nonnegative(),
  createdAt: z.string(),
});
export type TemplateMeta = z.infer<typeof TemplateMetaSchema>;

export const XraySectionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  filePath: z.string().min(1),
  description: z.string().min(1),
  usedComponents: z.array(z.string()).default([]),
  code: z.string().min(1),
  aiPrompt: z.string().min(10),
});
export type XraySection = z.infer<typeof XraySectionSchema>;

export const XrayManifestSchema = z.object({
  slug: z.string().min(1),
  displayName: z.string().min(1),
  generatedAt: z.string(),
  sections: z.array(XraySectionSchema).min(1),
});
export type XrayManifest = z.infer<typeof XrayManifestSchema>;

export const RegistryComponentEntrySchema = z.object({
  slug: z.string(),
  folderName: z.string().optional(),
  displayName: z.string(),
  category: ComponentCategorySchema,
  description: z.string().default(''),
  tags: z.array(z.string()).default([]),
  dependencies: z.array(z.string()).default([]),
  license: z.string().default('MIT'),
  attribution: AttributionSchema.nullable().optional(),
  sourceUrl: z.string().nullable().optional(),
  bundleKB: z.number().nonnegative().default(0),
  variants: z.array(z.string()).default([]),
  hasPrompt: z.boolean().optional(),
  propsSchema: z.array(PropControlSchema).optional(),
  previews: z.array(z.string()).optional(),
  entryPath: z.string().optional(),
});
export type RegistryComponentEntry = z.infer<typeof RegistryComponentEntrySchema>;

export const RegistryTemplateEntrySchema = z.object({
  slug: z.string(),
  folderName: z.string().optional(),
  displayName: z.string(),
  style: z.string().default(''),
  description: z.string().default(''),
  tags: z.array(z.string()).default([]),
  dependencies: z.array(z.string()).default([]),
  license: z.string().default('MIT'),
  sourceUrl: z.string().nullable().optional(),
  usedComponents: z.array(z.string()).default([]),
  sections: z.array(z.string()).default([]),
  bundleKB: z.number().nonnegative().default(0),
  hasZip: z.boolean().optional(),
  hasXray: z.boolean().optional(),
  hasPrompt: z.boolean().optional(),
  previews: z.array(z.string()).optional(),
  entryPath: z.string().optional(),
});
export type RegistryTemplateEntry = z.infer<typeof RegistryTemplateEntrySchema>;

export const RegistryIndexSchema = z.object({
  schemaVersion: z.number().int().default(1),
  updatedAt: z.string(),
  components: z.array(RegistryComponentEntrySchema).default([]),
  templates: z.array(RegistryTemplateEntrySchema).default([]),
});
export type RegistryIndex = z.infer<typeof RegistryIndexSchema>;

export const ProcessedSourceEntrySchema = z.object({
  slug: z.string().min(1),
  name: z.string().min(1),
  type: z.enum(['component', 'template']),
  category: z.string().optional(),
  tags: z.array(z.string()).default([]),
  sourceUrl: z.string().nullable().default(null),
  repo: z.string().nullable().default(null),
  path: z.string().nullable().default(null),
  license: AllowedLicenseSchema.optional(),
  status: z.enum(['approved', 'pr-opened', 'rejected-license', 'rejected-duplicate', 'discarded-quality']),
  reason: z.string().optional(),
  processedAt: z.string(),
});
export type ProcessedSourceEntry = z.infer<typeof ProcessedSourceEntrySchema>;

export const ProcessedSourcesFileSchema = z.object({
  schemaVersion: z.number().int().default(1),
  updatedAt: z.string(),
  entries: z.array(ProcessedSourceEntrySchema).default([]),
});
export type ProcessedSourcesFile = z.infer<typeof ProcessedSourcesFileSchema>;

export const VisionSubscoresSchema = z.object({
  visualCraft: z.number().min(1).max(10),
  motionInteractivity: z.number().min(1).max(10),
  typographyContrast: z.number().min(1).max(10),
  responsivenessLayout: z.number().min(1).max(10),
});
export type VisionSubscores = z.infer<typeof VisionSubscoresSchema>;

export const VisionVerdictSchema = z.object({
  overallScore: z.number().min(1).max(10),
  subscores: VisionSubscoresSchema,
  pass: z.boolean(),
  defects: z.array(z.string()),
  concreteFixInstructions: z.string(),
});
export type VisionVerdict = z.infer<typeof VisionVerdictSchema>;

export const PixelKitPrMetaSchema = z.object({
  schemaVersion: z.literal(1),
  slug: z.string().min(1),
  displayName: z.string().min(1),
  type: z.enum(['component', 'template']),
  category: z.string().min(1),
  license: AllowedLicenseSchema,
  origin: z.enum(['mit-import', 'original-create']),
  sourceUrl: z.string().nullable(),
  verification: z.object({
    step1StaticPass: z.boolean(),
    step1Notes: z.array(z.string()),
    step2PlaywrightPass: z.boolean(),
    step2PixelDiff: z.object({
      variancePercent: z.number().optional(),
      t100ToT900DiffPercent: z.number().optional(),
      t900ToHoverDiffPercent: z.number().optional(),
      propChangeDiffPercent: z.number().optional(),
      desktopOverflowPx: z.number().optional(),
      mobileOverflowPx: z.number().optional(),
    }),
    step3VisionScore: z.number().min(1).max(10),
    step3Subscores: VisionSubscoresSchema,
    repairPasses: z.number().int().min(0).max(6),
  }),
  dependencies: z.array(z.string()),
  bundleKB: z.number().nonnegative(),
  screenshots: z.array(z.string()),
  branch: z.string(),
  createdAt: z.string(),
});
export type PixelKitPrMeta = z.infer<typeof PixelKitPrMetaSchema>;

export const ComponentPass1PayloadSchema = z.object({
  slug: z.string().min(1),
  displayName: z.string().min(1),
  description: z.string().min(12),
  tags: z.array(z.string()).min(2).max(10),
  dependencies: z.array(z.string()),
  tsTwCode: z.string().min(120),
  demoCode: z.string().min(80),
  propsSchema: z.array(PropControlSchema).min(2).max(6),
});
export type ComponentPass1Payload = z.infer<typeof ComponentPass1PayloadSchema>;

export const ComponentPass2PayloadSchema = z.object({
  jsTwCode: z.string().min(100),
  tsCssCode: z.string().min(100),
  tsCssStyles: z.string().min(40),
  jsCssCode: z.string().min(100),
  jsCssStyles: z.string().min(40),
  promptMd: z.string().min(120),
});
export type ComponentPass2Payload = z.infer<typeof ComponentPass2PayloadSchema>;

export const ComponentCorePayloadSchema = ComponentPass1PayloadSchema.extend({
  promptMd: z.string().min(80),
});
export type ComponentCorePayload = z.infer<typeof ComponentCorePayloadSchema>;

export const ComponentVariantsPayloadSchema = z.object({
  jsTwCode: z.string().min(100),
  tsCssCode: z.string().min(100),
  tsCssStyles: z.string().min(40),
  jsCssCode: z.string().min(100),
  jsCssStyles: z.string().min(40),
});
export type ComponentVariantsPayload = z.infer<typeof ComponentVariantsPayloadSchema>;

export const SiteSectionPayloadSchema = z.object({
  code: z.string().min(120),
  description: z.string().min(10),
  aiPrompt: z.string().min(20),
});
export type SiteSectionPayload = z.infer<typeof SiteSectionPayloadSchema>;

export const SiteMetaPlanSchema = z.object({
  displayName: z.string().min(2),
  description: z.string().min(15),
  tags: z.array(z.string()).min(2).max(10),
  accentHex: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  bgHex: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  inkHex: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  brandName: z.string().min(2),
  tagline: z.string().min(6),
});
export type SiteMetaPlan = z.infer<typeof SiteMetaPlanSchema>;
