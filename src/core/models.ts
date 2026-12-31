import { z } from 'zod';

export const categories = [
  'employment',
  'project',
  'education',
  'skill',
  'certification',
  'language',
  'achievement',
  'story',
] as const;
export const statuses = [
  'Draft',
  'Ready',
  'Applied',
  'No response',
  'Interview',
  'Offer',
  'Rejected',
  'Withdrawn',
] as const;
export const palettes = {
  monochrome: '#18181b',
  navy: '#24436a',
  charcoal: '#45505b',
  teal: '#176b68',
};
export const styleSchema = z.object({
  template: z
    .enum([
      'german-classic',
      'german-modern',
      'german-compact',
      'general-minimal',
      'general-professional',
      'general-technical',
    ])
    .default('german-modern'),
  palette: z.enum(['monochrome', 'navy', 'charcoal', 'teal']).default('navy'),
  pageSize: z.enum(['A4', 'LETTER']).default('A4'),
  spacing: z.enum(['compact', 'comfortable', 'relaxed']).default('comfortable'),
  photo: z.boolean().default(false),
});
export type Style = z.infer<typeof styleSchema>;
export const templates = [
  {
    id: 'german-classic',
    name: 'German Classic',
    market: 'Germany',
    description: 'Timeless type. A clear career story.',
    font: 'Times-Roman',
    fontBold: 'Times-Bold',
    size: 11,
    margin: 44,
    rule: true,
  },
  {
    id: 'german-modern',
    name: 'German Modern',
    market: 'Germany',
    description: 'Considered spacing. A quiet accent.',
    font: 'Helvetica',
    fontBold: 'Helvetica-Bold',
    size: 11,
    margin: 42,
    rule: true,
  },
  {
    id: 'german-compact',
    name: 'German Compact',
    market: 'Germany',
    description: 'More experience, room to breathe.',
    font: 'Helvetica',
    fontBold: 'Helvetica-Bold',
    size: 10.5,
    margin: 36,
    rule: false,
  },
  {
    id: 'general-minimal',
    name: 'General Minimal',
    market: 'General',
    description: 'Just the essentials, beautifully set.',
    font: 'Helvetica',
    fontBold: 'Helvetica-Bold',
    size: 11,
    margin: 44,
    rule: false,
  },
  {
    id: 'general-professional',
    name: 'General Professional',
    market: 'General',
    description: 'Confident hierarchy. Generous space.',
    font: 'Times-Roman',
    fontBold: 'Times-Bold',
    size: 11,
    margin: 48,
    rule: true,
  },
  {
    id: 'general-technical',
    name: 'General Technical',
    market: 'General',
    description: 'Technical depth, made easy to read.',
    font: 'Helvetica',
    fontBold: 'Helvetica-Bold',
    size: 10.5,
    margin: 40,
    rule: true,
  },
] as const;

export const profileSchema = z.object({
  name: z.string().default(''),
  headline: z.string().default(''),
  email: z.string().default(''),
  phone: z.string().default(''),
  location: z.string().default(''),
  links: z.array(z.string()).default([]),
  writingSamples: z.string().default(''),
  photoAssetId: z.string().default(''),
});
export const factSchema = z.object({
  category: z.enum(categories),
  label: z.string().min(1),
  organization: z.string().default(''),
  location: z.string().default(''),
  startDate: z.string().default(''),
  endDate: z.string().default(''),
  description: z.string().default(''),
  bullets: z.array(z.string()).default([]),
  skills: z.array(z.string()).default([]),
  tags: z.array(z.string()).default([]),
  scope: z.enum(['career', 'application']).default('career'),
  applicationId: z.string().default(''),
  source: z.string().default('User supplied'),
  confirmed: z.boolean().default(true),
});
export const baseSchema = z.object({
  name: z.string().min(1),
  direction: z.string(),
  headline: z.string().default(''),
  summary: z.string().default(''),
  factIds: z.array(z.string()).default([]),
  excludedFactIds: z.array(z.string()).default([]),
  sectionOrder: z
    .array(z.enum(categories))
    .default([
      'employment',
      'project',
      'education',
      'skill',
      'certification',
      'language',
      'achievement',
      'story',
    ]),
  preferredWording: z.record(z.string(), z.string()).default({}),
  emphasis: z.string().default(''),
});
export const jobSchema = z.object({
  company: z.string().default(''),
  title: z.string().default('Untitled position'),
  location: z.string().default(''),
  url: z.string().default(''),
  description: z.string().min(1),
  requirements: z.array(z.string()).default([]),
  originalDescription: z.string().default(''),
  originalUrl: z.string().default(''),
  responsibilities: z.array(z.string()).default([]),
  instructions: z.string().default(''),
  language: z.string().default(''),
  suggestedBaseId: z.string().default(''),
  duplicateIds: z.array(z.string()).default([]),
});
export const applicationSchema = z.object({
  jobId: z.string(),
  baseId: z.string(),
  status: z.enum(statuses).default('Draft'),
  notes: z.string().default(''),
  currentRevisionId: z.string().default(''),
  batchId: z.string().default(''),
  statusHistory: z.array(z.object({ status: z.enum(statuses), at: z.string() })).default([]),
});
export const bulletSchema = z.object({
  id: z.string(),
  text: z.string(),
  sourceFactIds: z.array(z.string()),
  locked: z.boolean(),
});
export const entrySchema = z.object({
  id: z.string(),
  heading: z.string(),
  subheading: z.string(),
  meta: z.string(),
  text: z.string(),
  sourceFactIds: z.array(z.string()),
  locked: z.boolean(),
  bullets: z.array(bulletSchema),
});
export const resumeSchema = z.object({
  name: z.string(),
  headline: z.string(),
  summary: z.string(),
  summaryLocked: z.boolean(),
  summaryFactIds: z.array(z.string()),
  contact: z.array(z.string()),
  photoAssetId: z.string(),
  sections: z.array(z.object({ id: z.string(), title: z.string(), entries: z.array(entrySchema) })),
});
export const letterSchema = z.object({
  recipient: z.string(),
  subject: z.string(),
  date: z.string(),
  greeting: z.string(),
  paragraphs: z.array(bulletSchema),
  signoff: z.string(),
  name: z.string(),
});
export const coverageSchema = z.object({
  id: z.string(),
  requirement: z.string(),
  status: z.enum(['supported', 'needs clarification', 'not evidenced']),
  sourceFactIds: z.array(z.string()),
  reason: z.string(),
  eligibility: z.boolean(),
});
export const questionSchema = z.object({
  id: z.string(),
  question: z.string(),
  requirement: z.string(),
  answer: z.string(),
  skipped: z.boolean(),
});
export const generationSchema = z.object({
  resume: resumeSchema,
  letter: letterSchema,
  coverage: z.array(coverageSchema),
  questions: z.array(questionSchema),
  checks: z.array(z.string()),
});
export const boostCategories = ['employment', 'project', 'skill', 'achievement', 'story'] as const;
export const boostFactSchema = factSchema.extend({ category: z.enum(boostCategories) });
export const boostSuggestionOutputSchema = z.object({
  requirement: z.string(),
  rationale: z.string(),
  fact: boostFactSchema,
  letterText: z.string(),
});
export const boostSuggestionSchema = boostSuggestionOutputSchema.extend({ id: z.string() });
export type BoostSuggestion = z.infer<typeof boostSuggestionSchema>;
// Constrain citations in the provider's JSON schema as well as validating them
// afterwards. Free-form strings allow fabricated IDs or profile/job IDs to slip
// into an otherwise valid document and waste the entire generation attempt.
export function generationSchemaForFacts(factIds: string[]) {
  if (!factIds.length) throw new Error('Generation requires at least one confirmed fact.');
  const references = z.array(z.enum([...new Set(factIds)] as [string, ...string[]]));
  const bullet = bulletSchema.extend({ sourceFactIds: references });
  const entry = entrySchema.extend({
    sourceFactIds: references,
    bullets: z.array(bullet),
  });
  return generationSchema.extend({
    resume: resumeSchema.extend({
      summaryFactIds: references,
      sections: z.array(z.object({ id: z.string(), title: z.string(), entries: z.array(entry) })),
    }),
    letter: letterSchema.extend({ paragraphs: z.array(bullet) }),
    coverage: z.array(coverageSchema.extend({ sourceFactIds: references })),
  });
}
export const revisionSchema = generationSchema.extend({
  boostSuggestions: z.array(boostSuggestionSchema).default([]),
  applicationId: z.string(),
  parentId: z.string(),
  style: styleSchema,
  reason: z.string(),
  sourceSnapshot: z.object({
    profile: z.record(z.string(), z.unknown()),
    base: z.record(z.string(), z.unknown()),
    facts: z.array(z.record(z.string(), z.unknown())),
    job: z.record(z.string(), z.unknown()).default({}),
  }),
  provider: z.string(),
  model: z.string(),
  usage: z.record(z.string(), z.unknown()),
});
export const runSchema = z.object({
  applicationId: z.string(),
  operation: z.enum(['generate', 'rewrite', 'edit', 'boost']).default('generate'),
  document: z.enum(['cv', 'letter']).default('cv'),
  instruction: z.string().default(''),
  targetId: z.string().default(''),
  provider: z.enum(['codex', 'openrouter']),
  model: z.string(),
  status: z
    .enum(['queued', 'running', 'paused', 'completed', 'failed', 'cancelled', 'interrupted'])
    .default('queued'),
  stage: z.string().default('Waiting'),
  error: z.string().default(''),
  resultRevisionId: z.string().default(''),
  inputRevisionId: z.string().default(''),
  inputApplicationVersion: z.number().default(0),
  startedAt: z.string().default(''),
  completedAt: z.string().default(''),
});
export const importSchema = z.object({
  filename: z.string(),
  assetId: z.string(),
  text: z.string(),
  proposals: z.array(factSchema),
  profile: profileSchema,
  conflicts: z.array(
    z.object({ proposalIndex: z.number(), existingId: z.string(), reason: z.string() }),
  ),
  status: z.enum(['pending', 'reviewed']).default('pending'),
  warnings: z.array(z.string()).default([]),
});
export const settingsSchema = z.object({
  provider: z.enum(['codex', 'openrouter']).default('codex'),
  codexModel: z.string().default(''),
  openrouterModel: z.string().default(''),
  codexPath: z.string().default('codex'),
  style: styleSchema.default(styleSchema.parse({})),
  theme: z.enum(['light', 'dark', 'system']).default('light'),
});
export const schemas = {
  profile: profileSchema,
  fact: factSchema,
  base: baseSchema,
  job: jobSchema,
  application: applicationSchema,
  revision: revisionSchema,
  run: runSchema,
  import: importSchema,
  settings: settingsSchema,
  review: z.object({ revisionId: z.string(), applicationId: z.string() }),
  batch: z.object({
    name: z.string(),
    applicationIds: z.array(z.string()).default([]),
    errors: z.array(z.string()).default([]),
  }),
  asset: z.object({ filename: z.string(), relativePath: z.string(), mime: z.string() }),
  export: z.object({
    applicationId: z.string(),
    revisionId: z.string(),
    filename: z.string(),
    relativePath: z.string(),
    format: z.string(),
    warnings: z.array(z.string()),
    engine: z.enum(['chrome', 'react-pdf']).optional(),
  }),
};
export type Kind = keyof typeof schemas;
export type Data<K extends Kind> = z.infer<(typeof schemas)[K]>;
export type Entity<K extends Kind> = Data<K> & {
  id: string;
  version: number;
  createdAt: string;
  updatedAt: string;
};
export type Fact = Entity<'fact'>;
export type Revision = Entity<'revision'>;
export type Generated = z.infer<typeof generationSchema>;
export const sectionTitles: Record<string, string> = {
  employment: 'Experience',
  project: 'Projects',
  education: 'Education',
  skill: 'Skills',
  certification: 'Certifications',
  language: 'Languages',
  achievement: 'Achievements',
  story: 'Additional experience',
};
