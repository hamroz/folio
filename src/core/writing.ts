import { z } from 'zod';
import type { Generated } from './models';
import { AppError } from './store';

export const applicationWritingRules = `The CV and cover letter are employer-facing documents, not an assessment report. Present specific supported strengths in the applicant's voice. Never advertise missing skills, lack of experience, unmet requirements, or reasons to reject the applicant. Record gaps, eligibility concerns and uncertainty ONLY in coverage, questions and checks; keep those assessments accurate. Omit unsupported claims instead of adding disclaimers about them. Do not imply the applicant meets a requirement they do not meet. State language proficiency plainly, such as English: C1; Spanish: B2. Do not add self-assessment labels, comparisons with a job's required level, or references to source CVs, confirmed facts, supplied evidence, audits or the generation process. Use each language's confirmed overall level; do not promote a subskill level to the overall level. Preserve employment/project distinctions through accurate titles and descriptions, without explanatory disclaimers. Greetings, concise motivation grounded in the posting, and a natural closing need no defensive caveats.`;

export const documentAuditSchema = z.object({
  issues: z.array(z.object({ targetId: z.string(), reason: z.string() })),
  editorialRemovals: z.array(
    z.object({
      targetId: z.string(),
      text: z.string().min(1),
      reason: z.string(),
    }),
  ),
});
type Removal = z.infer<typeof documentAuditSchema>['editorialRemovals'][number];

export function documentAuditSchemaForDraft(draft: Generated) {
  const publicIds = documentCopyTargets(draft).map((target) => target.id);
  const factualIds = [
    ...new Set([
      ...publicIds,
      'summary',
      'headline',
      ...draft.resume.sections.flatMap((s) =>
        s.entries.flatMap((e) => [e.id, ...e.bullets.map((b) => b.id)]),
      ),
      ...draft.letter.paragraphs.map((p) => p.id),
    ]),
  ];
  return documentAuditSchema.extend({
    issues: z.array(
      z.object({ targetId: z.enum(factualIds as [string, ...string[]]), reason: z.string() }),
    ),
    editorialRemovals: z.array(
      z.object({
        targetId: z.enum(publicIds as [string, ...string[]]),
        text: z.string().min(1),
        reason: z.string(),
      }),
    ),
  });
}

// Mutators stay local. Only the serializable fields are supplied to the audit.
export function documentCopyTargets(draft: Generated) {
  const targets: { id: string; text: string; locked: boolean; set: (text: string) => void }[] = [];
  const add = (id: string, text: string, locked: boolean, set: (text: string) => void) =>
    targets.push({ id, text, locked, set });
  add('resume.headline', draft.resume.headline, false, (s) => {
    draft.resume.headline = s;
  });
  add('resume.summary', draft.resume.summary, draft.resume.summaryLocked, (s) => {
    draft.resume.summary = s;
  });
  for (const section of draft.resume.sections) {
    add(`section:${section.id}:title`, section.title, false, (s) => {
      section.title = s;
    });
    for (const entry of section.entries) {
      for (const field of ['heading', 'subheading', 'meta', 'text'] as const)
        add(`entry:${entry.id}:${field}`, entry[field], entry.locked, (s) => {
          entry[field] = s;
        });
      for (const bullet of entry.bullets)
        add(`bullet:${bullet.id}`, bullet.text, entry.locked || bullet.locked, (s) => {
          bullet.text = s;
        });
    }
  }
  for (const field of ['subject', 'greeting', 'signoff'] as const)
    add(`letter.${field}`, draft.letter[field], false, (s) => {
      draft.letter[field] = s;
    });
  for (const paragraph of draft.letter.paragraphs)
    add(`paragraph:${paragraph.id}`, paragraph.text, paragraph.locked, (s) => {
      paragraph.text = s;
    });
  return targets;
}

export function applyEditorialRemovals(draft: Generated, removals: Removal[]) {
  for (const removal of removals) {
    const target = documentCopyTargets(draft).find((item) => item.id === removal.targetId);
    if (!target || target.locked || !removal.text.trim() || !target.text.includes(removal.text))
      continue;
    const start = target.text.indexOf(removal.text);
    const before = target.text.slice(0, start).trimEnd();
    const after = target.text.slice(start + removal.text.length).trimStart();
    const sentence =
      (!before || /[.!?]$/.test(before)) && (!after || /[.!?]$/.test(removal.text.trim()));
    const trailingClause = /^[,;—]/.test(removal.text.trim()) && (!after || /^[.!?]/.test(after));
    const assessmentLabel = /^\(?self[- ]assessed\)?$/i.test(removal.text.trim());
    const parenthetical = /^\([^()]+\)$/.test(removal.text.trim());
    if (!sentence && !trailingClause && !assessmentLabel && !parenthetical) continue;
    // Delete complete sentences/clauses or annotations, never individual claim
    // words (e.g. deleting "not" would reverse the meaning of a factual claim).
    target.set(
      target.text
        .replace(removal.text, '')
        .replace(/\s+([,.;:!?])/g, '$1')
        .replace(/\s{2,}/g, ' ')
        .trim(),
    );
    draft.checks.push(`Writing review: ${removal.reason}`);
  }
}

const internalCommentary = [
  /\b(?:source|original|provided|uploaded|supplied)\s+(?:CV|resume|résumé|documents?)\b/i,
  /\b(?:confirmed|supplied)\s+(?:facts|information|evidence)\b/i,
  /\bself[- ]assessed\b/i,
  /\b(?:do(?:es)? not|don['’]t|doesn['’]t)\s+(?:meet|have|establish|constitute|demonstrate)\b/i,
  /\b(?:below|short of)\b[^.!?]{0,90}\brequirement\b/i,
  /\bwithout\s+(?:constituting|establishing|demonstrating)\b/i,
  /\b(?:not evidenced|not documented|prevents my eligibility|lack of (?:experience|qualifications))\b/i,
];

export function validateDocumentCopy(draft: Generated, previous?: Generated) {
  const old = previous ? documentCopyTargets(previous) : [];
  const issue = documentCopyTargets(draft).find(
    (target) =>
      !target.locked &&
      !old.some((item) => item.id === target.id && item.text === target.text) &&
      internalCommentary.some((pattern) => pattern.test(target.text)),
  );
  if (issue)
    throw new AppError(
      'The draft still contains internal assessment notes or missing-qualification commentary. Your previous revision is safe; retry to create clean application wording.',
      502,
      'DOCUMENT_COPY_REVIEW',
    );
}
