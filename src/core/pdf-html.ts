// Semantic HTML for CVs and letters. Structure, not looks, is the point:
// one <h1> (name), <h2> per section, <h3> per entry, real <ul>/<li> bullets,
// <a> links, a single column in reading order. Chrome turns these into PDF
// structure tags (H1/H2/H3/P/L/LI/Link) that ATS and AI parsers can follow.
import type { Revision } from './models';
import {
  asciiMeta,
  contactLines,
  isLanguageSection,
  languageLine,
  splitBoldSpans,
  urlFor,
} from './presentation';

export type HtmlTheme = {
  font: string;
  size: number;
  margin: number;
  rule: boolean;
  accent: string;
  gap: number;
  line: number;
  nameSize: number;
};

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function fontStack(font: string) {
  return font.startsWith('Times')
    ? '"Times New Roman", Times, "Liberation Serif", serif'
    : 'Arial, Helvetica, "Liberation Sans", sans-serif';
}

function link(item: string) {
  const href = urlFor(item);
  return href ? `<a href="${esc(href)}">${esc(item)}</a>` : esc(item);
}

// Convert explicit URLs and bare portfolio/GitHub/Vercel domains into clickable
// PDF links while keeping punctuation outside the link.
const inlineUrlPattern =
  /(https?:\/\/[^\s<>()]+|\b(?:github\.com\/[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)?|linkedin\.com\/in\/[A-Za-z0-9_.-]+|[a-z0-9-]+\.vercel\.app(?:\/[^\s<>()]*)?))/gi;

function linkifyPlain(text: string) {
  let out = '';
  let last = 0;
  inlineUrlPattern.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = inlineUrlPattern.exec(text))) {
    if (m.index > last) out += esc(text.slice(last, m.index));
    let raw = m[0];
    let trail = '';
    while (/[.,;:!?)]$/.test(raw)) {
      trail = raw.slice(-1) + trail;
      raw = raw.slice(0, -1);
    }
    const href = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    out += `<a href="${esc(href)}">${esc(raw)}</a>${esc(trail)}`;
    last = m.index + m[0].length;
  }
  if (last < text.length) out += esc(text.slice(last));
  return out;
}

function renderRichText(text: string) {
  return splitBoldSpans(text)
    .map((part) => (part.bold ? `<strong>${linkifyPlain(part.text)}</strong>` : linkifyPlain(part.text)))
    .join('');
}

export function documentHtml(
  revision: Revision,
  document: 'cv' | 'letter',
  t: HtmlTheme,
  photo?: { data: Buffer; mime: string },
) {
  const r = revision.resume,
    l = revision.letter;
  const name = r.name || 'Your name';
  const title = asciiMeta(`${name} - ${document === 'cv' ? 'CV' : 'Cover Letter'}`);
  const subject = asciiMeta(document === 'cv' ? r.headline : l.subject);
  const contact = contactLines(r.contact)
    .map((line) => `<p class="contact">${line.map(link).join(' | ')}</p>`)
    .join('');
  const photoHtml =
    photo && document === 'cv'
      ? `<img class="photo" alt="Photo of ${esc(name)}" src="data:${photo.mime};base64,${photo.data.toString('base64')}">`
      : '';
  const header = `<header>${photoHtml}<h1>${esc(name)}</h1>${
    document === 'cv' && r.headline ? `<p class="headline">${esc(r.headline)}</p>` : ''
  }${contact}</header>`;

  let main: string;
  if (document === 'cv') {
    const sections = r.sections
      .filter((s) => s.entries.length)
      .map((section) => {
        const isSkill = section.id === 'skill' || /^technical skills$|^skills$/i.test(section.title.trim());
        const body = isLanguageSection(section)
          ? `<p class="lang-line">${esc(languageLine(section))}</p>`
          : isSkill
            ? section.entries
                .map(
                  (e) =>
                    `<p class="skill-row">${e.heading ? `<strong>${esc(e.heading)}:</strong> ` : ''}${renderRichText(
                      e.text || e.bullets.map((b) => b.text).join(', '),
                    )}</p>`,
                )
                .join('')
            : section.entries
                .map((e) => {
                  const bullets = e.bullets.filter((b) => b.text);
                  const left = [
                    e.heading ? `<h3>${esc(e.heading)}</h3>` : '',
                    e.subheading ? `<span class="sub"> — ${renderRichText(e.subheading)}</span>` : '',
                  ]
                    .filter(Boolean)
                    .join('');
                  return `<div class="entry"><div class="entry-head"><div class="entry-title">${left}</div>${
                    e.meta ? `<span class="meta">${esc(e.meta)}</span>` : ''
                  }</div>${e.text ? `<p class="entry-text">${renderRichText(e.text)}</p>` : ''}${
                    bullets.length
                      ? `<ul>${bullets.map((b) => `<li>${renderRichText(b.text)}</li>`).join('')}</ul>`
                      : ''
                  }</div>`;
                })
                .join('');
        return `<section><h2>${esc(section.title)}</h2>${body}</section>`;
      })
      .join('');
    main = `${r.summary ? `<p class="summary">${renderRichText(r.summary)}</p>` : ''}${sections}`;
  } else {
    main = `<p class="date">${esc(l.date)}</p>${l.recipient ? `<p class="recipient">${esc(l.recipient)}</p>` : ''}<h2 class="subject">${esc(l.subject)}</h2><p>${esc(l.greeting)}</p>${l.paragraphs
      .filter((p) => p.text)
      .map((p) => `<p>${renderRichText(p.text)}</p>`)
      .join('')}<div class="close"><p>${esc(l.signoff)}</p><p class="sig">${esc(l.name)}</p></div>`;
  }

  const page = revision.style.pageSize === 'LETTER' ? 'letter' : 'A4';
  const compact = revision.style.spacing === 'compact';
  const bodySize = compact ? Math.min(t.size, 9.75) : t.size;
  const pageMargin = compact ? Math.min(t.margin, 32) : t.margin;
  const css = `
@page { size: ${page}; margin: ${pageMargin}pt; }
* { box-sizing: border-box; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { margin: 0; font-family: ${fontStack(t.font)}; font-size: ${bodySize}pt; line-height: ${t.line};
  color: #1f242c; font-variant-ligatures: none; font-feature-settings: "liga" 0, "clig" 0;
  hyphens: none; overflow-wrap: anywhere; orphans: 2; widows: 2; }
p, h1, h2, h3, ul { margin: 0; }
a { color: ${t.accent}; text-decoration: none; }
header { margin-bottom: ${t.gap + 2}pt; break-inside: avoid; }
header::after { content: ""; display: block; clear: both; }
.photo { float: right; width: 55pt; height: 68pt; object-fit: cover; margin-left: 14pt; }
h1 { font-size: ${compact ? Math.min(t.nameSize, 21) : t.nameSize}pt; line-height: 1.12; color: ${t.accent}; font-weight: bold; }
.headline { font-size: ${compact ? 10.5 : 12}pt; margin-top: 3pt; color: #3c4654; font-weight: 600; }
.contact { font-size: 9pt; color: #505965; line-height: 1.35; }
header .contact:first-of-type { margin-top: 4pt; }
.summary { margin-bottom: ${t.gap}pt; }
h2 { font-size: ${bodySize + 1.25}pt; color: ${t.accent}; font-weight: bold;
  margin-top: ${t.gap + 2}pt; margin-bottom: 4.5pt;
  ${t.rule ? 'padding-bottom: 2.5pt; border-bottom: 0.8pt solid #cbd4df;' : ''}
  break-after: avoid; }
section > p { margin-bottom: ${compact ? 3 : 4}pt; }
.skill-row { margin-bottom: ${compact ? 2.5 : 4}pt; }
.lang-line { margin-bottom: ${compact ? 2 : 4}pt; }
.entry { margin-bottom: ${compact ? 5.5 : t.gap}pt; }
.entry-head { display: flex; justify-content: space-between; align-items: baseline; gap: 10pt;
  break-inside: avoid; break-after: avoid; }
.entry-title { flex: 1 1 auto; min-width: 0; }
h3 { display: inline; font-size: ${bodySize}pt; font-weight: bold; color: #161b22; }
.sub { color: #3b4654; font-weight: normal; }
.meta { flex: 0 0 auto; white-space: nowrap; font-size: ${Math.max(8.5, bodySize - 1)}pt; color: #5c6776; }
.entry-text { margin-top: 2pt; }
ul { padding-left: 12pt; margin-top: 2pt; }
li { margin-top: ${compact ? 2 : 3}pt; }
strong { font-weight: bold; color: #161b22; }
.letter p { margin-bottom: 12pt; }
.letter .date { font-size: 10pt; color: #647080; margin-bottom: 18pt; }
.letter .recipient { margin-bottom: 14pt; }
.letter h2.subject { font-size: ${t.size}pt; text-transform: none; letter-spacing: 0; border: 0; padding: 0; margin: 0 0 20pt; }
.letter .close { margin-top: 8pt; break-inside: avoid; }
.letter .close p { margin-bottom: 0; }
.letter .close .sig { margin-top: 9pt; font-weight: bold; }
`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${esc(title)}</title>
<meta name="author" content="${esc(asciiMeta(name))}">
<meta name="description" content="${esc(subject)}">
<style>${css}</style>
</head>
<body class="${document}">
${header}
<main${document === 'letter' ? ' class="letter"' : ''}>${main}</main>
</body>
</html>`;
}
