import type { Generated } from './models';

type Section = Generated['resume']['sections'][number];

export function contactLines(items: string[]): string[][] {
  const personal = items.filter((item) => !/^https?:\/\//i.test(item));
  const links = items.filter((item) => /^https?:\/\//i.test(item));
  return [personal, links].filter((line) => line.length);
}

export function urlFor(text: string) {
  if (/^https?:\/\//i.test(text)) return text;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) return `mailto:${text}`;
  return undefined;
}

// PDF/DOCX metadata is read by upload validators and ATS parsers that often
// choke on non-ASCII; keep it plain.
export function asciiMeta(text: string) {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[‒-―−]/g, '-')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[·•]/g, '-')
    .replace(/[^\x20-\x7e]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isLanguageSection(section: Section) {
  return /^languages?$/i.test(section.id) || /^languages?$/i.test(section.title.trim());
}

export function languageLine(section: Section) {
  return section.entries
    .map((entry) => {
      const detail = [entry.text, entry.subheading, entry.meta, ...entry.bullets.map((b) => b.text)]
        .map((text) => text.trim().replace(/[.;]+$/, ''))
        .filter(Boolean)
        .join(', ');
      return `${entry.heading}${detail ? `: ${detail}` : ''}`;
    })
    .join('; ');
}

// Source/assessment notes belong in fact provenance, not in a language label.
// Keep skill-specific levels intact; never infer an overall proficiency.
export function cleanLanguageDescription(text: string) {
  return text
    .replace(/\s*\(self[- ]assessed\)\s*/gi, ' ')
    .replace(/\bself[- ]assessed(?:\s+at)?\s*/gi, '')
    .replace(
      /,?\s*(?:as stated |as assessed )?in (?:the |my )?(?:source|original|uploaded|provided) (?:CV|resume)\b\.?/gi,
      '',
    )
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.;\s]+$/, '');
}

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Facts store ISO-like dates; documents show "Jun 2024". Unrecognized values
// (e.g. "Present", "Summer 2021") pass through unchanged.
export function formatDate(value: string) {
  const match = /^(\d{4})-(\d{2})(?:-\d{2})?$/.exec(value.trim());
  if (!match) return value.trim();
  const month = months[Number(match[2]) - 1];
  return month ? `${month} ${match[1]}` : match[1];
}

export function formatPeriod(start: string, end: string) {
  return [start, end].filter(Boolean).map(formatDate).join(' – ');
}

// Split simple **bold** inline spans for PDF/DOCX renderers without leaking raw asterisks.
export function splitBoldSpans(text: string): { text: string; bold: boolean }[] {
  const parts: { text: string; bold: boolean }[] = [];
  const re = /\*\*([^*\n]+)\*\*/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text))) {
    if (match.index > last) parts.push({ text: text.slice(last, match.index), bold: false });
    parts.push({ text: match[1], bold: true });
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last), bold: false });
  return parts.length ? parts : [{ text, bold: false }];
}

export function stripBold(text: string) {
  return text.replace(/\*\*([^*\n]+)\*\*/g, '$1');
}
