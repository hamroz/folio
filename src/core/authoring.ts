import { get, list, AppError } from './store';
import {
  resumeSchema,
  letterSchema,
  coverageSchema,
  styleSchema,
  type Fact,
  type Generated,
  type Revision,
} from './models';
import { currentRevision, saveRevision } from './applications';
import { formatPeriod } from './presentation';
import { documentCopyTargets, validateDocumentCopy } from './writing';
import { renderPdf } from './documents';

// Documents written directly by an assistant (the /apply workflow) rather than
// through the provider queue. The same fact-grounding rules apply, and the
// copy is linted for phrasing that reads as generic or machine-written.

const bannedPhrases: [RegExp, string][] = [
  [/\bI am (?:writing|applying) (?:to|for)\b/i, 'generic opener'],
  [/\bI(?: am|'m) (?:excited|thrilled|delighted) to\b/i, 'generic enthusiasm'],
  [/\bpassionate about\b/i, 'cliché'],
  [/\b(?:fast-paced|dynamic) (?:environment|team)\b/i, 'cliché'],
  [/\b(?:team player|go-getter|self-starter)\b/i, 'cliché'],
  [/\b(?:results|detail)[- ](?:driven|oriented)\b/i, 'cliché'],
  [/\bproven track record\b/i, 'cliché'],
  [/\bwealth of (?:experience|knowledge)\b/i, 'cliché'],
  [/\bhit the ground running\b/i, 'cliché'],
  [/\bthink outside the box\b/i, 'cliché'],
  [/\bleverag(?:e|ed|es|ing)\b/i, 'use "use" or a specific verb'],
  [/\bspearhead(?:ed|ing)?\b/i, 'inflated verb'],
  [/\bsynerg/i, 'buzzword'],
  [/\bcutting[- ]edge\b/i, 'buzzword'],
  [/\bdelve\b/i, 'AI-typical word'],
  [/\btapestry\b/i, 'AI-typical word'],
  [/\btestament to\b/i, 'AI-typical phrase'],
  [/\bin today's\b/i, 'AI-typical opener'],
  [/\bseamless(?:ly)?\b/i, 'buzzword'],
  [/\butiliz/i, 'use "use"'],
  [/\bhoned\b/i, 'AI-typical word'],
  [/\bI am confident (?:that )?I\b/i, 'unsupported self-assessment'],
  [/\b(?:would be|am) a (?:great|perfect|strong) fit\b/i, 'unsupported self-assessment'],
  [/\b(?:early-career|entry-level) candidate\b/i, 'self-downgrading'],
  [/\bgained exposure\b/i, 'hedge; state what was done'],
  [
    /\b(?:job[- ]application workflow|auto[- ]apply|daily[- ]apply)\b/i,
    'never advertise a job-application automation bot on a CV or letter',
  ],
];

export function lintCopy(draft: Pick<Generated, 'resume' | 'letter'>) {
  const issues: string[] = [];
  for (const target of documentCopyTargets(draft as Generated))
    for (const [pattern, reason] of bannedPhrases) {
      const match = pattern.exec(target.text);
      if (match) issues.push(`${target.id}: "${match[0]}" (${reason})`);
    }
  const letter = draft.letter.paragraphs.map((p) => p.text).join(' ');
  const dashes = (letter.match(/—/g) || []).length;
  if (dashes > 2) issues.push(`letter: ${dashes} em dashes (max 2)`);
  const words = letter.split(/\s+/).filter(Boolean).length;
  if (words > 380) issues.push(`letter: ${words} words (max 380)`);
  return issues;
}

export function usableFacts(applicationId: string) {
  return list('fact').filter(
    (f) => f.confirmed && (f.scope === 'career' || f.applicationId === applicationId),
  );
}

export function checkSources(draft: Pick<Generated, 'resume' | 'letter'>, facts: Fact[]) {
  const known = new Set(facts.map((f) => f.id));
  const issues: string[] = [];
  const refs = (where: string, ids: string[], text: string) => {
    if (text.trim() && !ids.length) issues.push(`${where}: no source fact`);
    for (const id of ids) if (!known.has(id)) issues.push(`${where}: unknown fact ${id}`);
  };
  refs('summary', draft.resume.summaryFactIds, draft.resume.summary);
  for (const section of draft.resume.sections)
    for (const entry of section.entries) {
      refs(`entry:${entry.id}`, entry.sourceFactIds, entry.heading);
      for (const bullet of entry.bullets)
        refs(`bullet:${bullet.id}`, bullet.sourceFactIds, bullet.text);
    }
  for (const paragraph of draft.letter.paragraphs)
    refs(`paragraph:${paragraph.id}`, paragraph.sourceFactIds, paragraph.text);
  return issues;
}

// Titles, employers and dates are facts, not copy: restore them from the
// library so tailoring can never alter them.
function pinFactualFields(draft: Pick<Generated, 'resume'>, facts: Fact[]) {
  for (const entry of draft.resume.sections.flatMap((s) => s.entries)) {
    const fact = facts.find((f) => f.id === entry.id);
    if (!fact) continue;
    // Language names are facts too. A blank heading rendered as
    // "Languages : C1; : A2" on rendered CVs.
    if (fact.category === 'language') {
      entry.heading = fact.label;
      continue;
    }
    if (!['employment', 'education', 'certification'].includes(fact.category)) continue;
    entry.heading = fact.label;
    entry.subheading = fact.organization;
    entry.meta = [fact.location, formatPeriod(fact.startDate, fact.endDate)]
      .filter(Boolean)
      .join(' · ');
  }
}

const placeholderToken = /\b(?:undefined|null|NaN|TODO|TBD|lorem ipsum)\b|\[object Object\]|\{\{|\}\}/;

const monthOrder: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

function parseEndDateRank(meta: string): number | undefined {
  if (/\b(?:present|current|now)\b/i.test(meta)) return 999999;
  const matches = [
    ...meta.matchAll(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+(\d{4})\b/gi),
  ];
  if (matches.length) {
    const last = matches[matches.length - 1];
    const month = monthOrder[last[1].slice(0, 3).toLowerCase()] || 1;
    return Number(last[2]) * 100 + month;
  }
  const years = [...meta.matchAll(/\b(19\d{2}|20\d{2})\b/g)];
  if (years.length) return Number(years[years.length - 1][1]) * 100 + 12;
  return undefined;
}

const isLightFact = (fact: Fact) =>
  /\((?:[^()]*;\s*)?(?:hands-on,\s*light|light)\)|\bhands-on,\s*light\b/i.test(fact.label);

// High-signal technical skills that trigger human recruiter skepticism when
// listed in Headline / Summary / Core Skills without any bullet proof in
// Experience or Projects.
const guardedTechSkills: { name: string; pattern: RegExp }[] = [
  ['AWS Lambda', /\bAWS\s+Lambda\b|\bLambda\b/i],
  ['Step Functions', /\bStep\s+Functions\b/i],
  ['DynamoDB', /\bDynamoDB\b/i],
  ['AWS CDK', /\bAWS\s+CDK\b/i],
  ['AWS SAM', /\bAWS\s+SAM\b/i],
  ['CloudTrail', /\bCloudTrail\b/i],
  ['GuardDuty', /\bGuardDuty\b/i],
  ['ECS/Fargate', /\b(?:ECS|Fargate)\b/i],
  ['Terraform', /\bTerraform\b/i],
  ['Kubernetes', /\bKubernetes\b/i],
  ['Kafka', /\bKafka\b/i],
  ['RabbitMQ', /\bRabbitMQ\b/i],
  ['GraphQL', /\bGraphQL\b/i],
  ['Vue', /\bVue(?:\.js)?\b/i],
  ['Angular', /\bAngular\b/i],
  ['Java', /\bJava\b/i],
  ['Kotlin', /\bKotlin\b/i],
  ['NestJS', /\bNestJS\b/i],
  ['Okta', /\bOkta\b/i],
  ['SCIM', /\bSCIM\b/i],
  ['Prometheus', /\bPrometheus\b/i],
  ['Grafana', /\bGrafana\b/i],
  ['PyTorch', /\bPyTorch\b/i],
  ['Hugging Face', /\bHugging\s*Face\b/i],
  ['LangChain', /\bLangChain\b/i],
  ['LangGraph', /\bLangGraph\b/i],
  ['CrewAI', /\bCrewAI\b/i],
  ['Langfuse', /\bLangfuse\b/i],
  ['SAP BTP', /\bSAP(?:\s+BTP)?\b/i],
  ['ABAP', /\bABAP\b/i],
  ['n8n', /\bn8n\b/i],
  ['Zapier', /\bZapier\b/i],
  ['WebRTC', /\bWebRTC\b/i],
  ['Ruby', /\bRuby\b/i],
  ['Rust', /\bRust\b/i],
  ['Go', /\bGolang\b|(?<![a-z])Go(?![a-z])/],
  ['C++', /\bC\+\+/i],
  ['C#/.NET', /\bC#|(?:\.NET)\b/i],
  ['GCP/Google Cloud', /\b(?:GCP|Google\s+Cloud)\b/i],
  ['Azure', /\bAzure\b/i],
  ['Datadog', /\bDatadog\b/i],
  ['Snowflake', /\bSnowflake\b/i],
  ['Spark', /\b(?:Apache\s+)?Spark\b/i],
].map(([name, pattern]) => ({ name: name as string, pattern: pattern as RegExp }));

// Evidence-only guard: prevent phantom skills in Headline / Summary / Core Skills
// and block "(hands-on, light)" facts from leading the CV.
export function checkEvidence(draft: Pick<Generated, 'resume'>, facts: Fact[]) {
  const { resume } = draft;
  const issues: string[] = [];
  const byId = new Map(facts.map((f) => [f.id, f]));

  for (const id of resume.summaryFactIds) {
    const fact = byId.get(id);
    if (fact && isLightFact(fact))
      issues.push(
        `summary: cites light skill fact "${fact.label}" — only production- or project-backed facts belong in the summary`,
      );
  }

  const skillSection = resume.sections.find((s) => s.id === 'skill');
  const coreEntries = (skillSection?.entries || []).filter((e) => /^core\b/i.test(e.heading.trim()));
  for (const entry of coreEntries) {
    for (const id of entry.sourceFactIds) {
      const fact = byId.get(id);
      if (fact && isLightFact(fact))
        issues.push(
          `entry:${entry.id}: Core Skills cites light skill fact "${fact.label}" — drop it or move it to a secondary row only if backed by a project/role bullet`,
        );
    }
  }

  const evidenceSections = resume.sections.filter(
    (s) => s.id === 'employment' || s.id === 'project',
  );
  if (evidenceSections.length) {
    const evidenceText = evidenceSections
      .flatMap((s) =>
        s.entries.flatMap((e) => [
          e.heading,
          e.subheading,
          e.text,
          ...e.bullets.map((b) => b.text),
        ]),
      )
      .join('\n');
    const topTargets: [string, string][] = [
      ['headline', resume.headline],
      ['summary', resume.summary],
      ...coreEntries.map((e): [string, string] => [`Core Skills (${e.id})`, e.text]),
    ];
    for (const [where, text] of topTargets) {
      if (!text.trim()) continue;
      for (const { name, pattern } of guardedTechSkills) {
        if (pattern.test(text) && !pattern.test(evidenceText)) {
          issues.push(
            `${where}: unbacked phantom skill "${name}" has no mention in Experience or Projects — remove it or back it with a real bullet`,
          );
        }
      }
    }
  }

  return issues;
}

// Structural checks: catch documents that are factually fine but would render
// broken (empty labels, placeholder tokens, missing or forbidden languages,
// empty employment entries, or out-of-order employment chronology).
// Optional per-user language rules, e.g. FOLIO_REQUIRED_LANGUAGES=English,Spanish in .env.local.
function languageList(name: string) {
  return (process.env[name] || '')
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
}

export function checkStructure(draft: Pick<Generated, 'resume' | 'letter'>) {
  const { resume } = draft;
  const issues: string[] = [];
  const labelled = ['language', 'skill', 'employment', 'education', 'certification', 'project'];
  for (const section of resume.sections) {
    if (!section.title.trim()) issues.push(`section:${section.id}: empty title`);
    if (section.id === 'employment') {
      let prevRank: number | undefined;
      let prevLabel = '';
      for (const entry of section.entries) {
        if (!entry.text.trim() && !entry.bullets.some((b) => b.text.trim()))
          issues.push(
            `entry:${entry.id}: empty employment entry "${entry.heading || entry.subheading || entry.id}" (add at least 1 bullet or drop it)`,
          );
        const rank = parseEndDateRank(entry.meta);
        if (rank !== undefined && prevRank !== undefined && rank > prevRank) {
          issues.push(
            `employment: out of reverse-chronological order ("${entry.subheading || entry.heading}" [${entry.meta}] ends after "${prevLabel}")`,
          );
        }
        if (rank !== undefined) {
          prevRank = rank;
          prevLabel = `${entry.subheading || entry.heading} [${entry.meta}]`;
        }
      }
    }
    for (const entry of section.entries) {
      if (labelled.includes(section.id) && !entry.heading.trim())
        issues.push(
          `entry:${entry.id}: empty heading in "${section.title}" (would render as ": ${entry.text.slice(0, 20)}")`,
        );
      if (section.id === 'language' && !entry.text.trim())
        issues.push(`entry:${entry.id}: language without a level`);
      for (const bullet of entry.bullets)
        if (!bullet.text.trim()) issues.push(`bullet:${bullet.id}: empty bullet`);
    }
  }
  for (const target of documentCopyTargets(draft as Generated)) {
    const m = placeholderToken.exec(target.text);
    if (m) issues.push(`${target.id}: placeholder token "${m[0]}"`);
  }
  const languages = resume.sections.find((s) => s.id === 'language');
  if (!languages || !languages.entries.length) issues.push('resume: Languages section missing');
  else {
    const names = languages.entries.map((e) => e.heading.toLowerCase());
    for (const required of languageList('FOLIO_REQUIRED_LANGUAGES'))
      if (!names.some((n) => n.includes(required.toLowerCase())))
        issues.push(`resume: ${required} level missing (FOLIO_REQUIRED_LANGUAGES)`);
    for (const excluded of languageList('FOLIO_EXCLUDED_LANGUAGES'))
      if (names.some((n) => n.includes(excluded.toLowerCase())))
        issues.push(`resume: ${excluded} must never be listed (FOLIO_EXCLUDED_LANGUAGES)`);
  }
  return issues;
}

export async function writeApplication(
  applicationId: string,
  input: {
    expectedRevisionId?: string;
    resume: unknown;
    letter: unknown;
    coverage?: unknown;
    checks?: string[];
    reason?: string;
    style?: Record<string, unknown>;
  },
) {
  const previous = currentRevision(applicationId);
  const resume = resumeSchema.parse(input.resume);
  const letter = letterSchema.parse(input.letter);
  const coverage = input.coverage ? coverageSchema.array().parse(input.coverage) : undefined;
  const style = input.style ? styleSchema.parse({ ...previous.style, ...input.style }) : undefined;
  const facts = usableFacts(applicationId);
  pinFactualFields({ resume }, facts);
  const problems = [
    ...checkSources({ resume, letter }, facts),
    ...lintCopy({ resume, letter }),
    ...checkStructure({ resume, letter }),
    ...checkEvidence({ resume }, facts),
  ];
  if (problems.length)
    throw new AppError(`Document not saved:\n${problems.join('\n')}`, 422, 'WRITE_CHECKS');
  validateDocumentCopy({ ...previous, resume, letter } as Generated);
  const profile = get('profile', 'me');
  resume.name ||= profile.name;
  letter.name ||= profile.name;
  const revision = saveRevision(applicationId, {
    expectedRevisionId: input.expectedRevisionId || previous.id,
    resume,
    letter,
    coverage,
    style,
    checks: input.checks,
    reason: input.reason || 'Written with /apply',
  });
  return { revision, ...(await pageReport(revision)) };
}

export async function pageReport(revision: Revision) {
  const [cv, letter] = await Promise.all([
    renderPdf(revision, 'cv'),
    renderPdf(revision, 'letter'),
  ]);
  return {
    pages: { cv: cv.pages, letter: letter.pages },
    warnings: [...cv.warnings, ...letter.warnings],
  };
}
