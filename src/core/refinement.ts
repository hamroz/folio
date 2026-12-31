import type { Fact, Generated } from './models';

const protectedCategories = new Set(['language', 'education', 'certification']);
const protectedHeading = /^(?:languages?|education|qualifications|certifications?|certificates?)$/i;

export function keepEditScope(next: Generated, previous: Generated, document: 'cv' | 'letter') {
  if (document === 'cv') next.letter = structuredClone(previous.letter);
  else next.resume = structuredClone(previous.resume);
  next.coverage = structuredClone(previous.coverage);
  next.questions = structuredClone(previous.questions);
  next.checks = [...new Set([...previous.checks, ...next.checks])];
  return next;
}

// These fields are protected by the engine, regardless of model instructions.
export function protectBoostFields(next: Generated, previous: Generated, facts: Fact[]) {
  const ids = new Set(facts.filter((f) => protectedCategories.has(f.category)).map((f) => f.id));
  const protectedEntry = (entry: Generated['resume']['sections'][number]['entries'][number]) =>
    ids.has(entry.id) ||
    [...entry.sourceFactIds, ...entry.bullets.flatMap((b) => b.sourceFactIds)].some((id) =>
      ids.has(id),
    );
  const protectedSection = (section: Generated['resume']['sections'][number]) =>
    protectedCategories.has(section.id) || protectedHeading.test(section.title.trim());
  const originalSections = previous.resume.sections.filter(protectedSection);
  const originalSectionIds = new Set(originalSections.map((s) => s.id));
  next.resume.sections = next.resume.sections
    .filter((s) => !protectedSection(s) && !originalSectionIds.has(s.id))
    .map((s) => ({ ...s, entries: s.entries.filter((e) => !protectedEntry(e)) }));
  for (const [index, section] of previous.resume.sections.entries()) {
    if (protectedSection(section)) {
      next.resume.sections.splice(
        Math.min(index, next.resume.sections.length),
        0,
        structuredClone(section),
      );
      continue;
    }
    const entries = section.entries.filter(protectedEntry);
    if (!entries.length) continue;
    let target = next.resume.sections.find((s) => s.id === section.id);
    if (!target) {
      target = { ...section, entries: [] };
      next.resume.sections.splice(Math.min(index, next.resume.sections.length), 0, target);
    }
    for (const entry of entries)
      target.entries.splice(
        Math.min(section.entries.indexOf(entry), target.entries.length),
        0,
        structuredClone(entry),
      );
  }
  // Preserve paragraphs containing protected qualifications even when a model
  // drops their references or attempts to move the qualification elsewhere.
  const protectedLabels = facts.filter((f) => ids.has(f.id)).map((f) => f.label.toLowerCase());
  const protectedParagraph = (p: Generated['letter']['paragraphs'][number]) =>
    p.sourceFactIds.some((id) => ids.has(id)) ||
    protectedLabels.some((label) => label && p.text.toLowerCase().includes(label));
  const fixedParagraphs = previous.letter.paragraphs.filter(protectedParagraph);
  next.letter.paragraphs = next.letter.paragraphs.filter(
    (p) => !protectedParagraph(p) && !fixedParagraphs.some((old) => old.id === p.id),
  );
  for (const paragraph of fixedParagraphs)
    next.letter.paragraphs.splice(
      Math.min(previous.letter.paragraphs.indexOf(paragraph), next.letter.paragraphs.length),
      0,
      structuredClone(paragraph),
    );
  next.resume.name = previous.resume.name;
  next.resume.contact = [...previous.resume.contact];
  next.resume.photoAssetId = previous.resume.photoAssetId;
  next.letter.name = previous.letter.name;
  next.letter.recipient = previous.letter.recipient;
  next.letter.date = previous.letter.date;
  return next;
}
