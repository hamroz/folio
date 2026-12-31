import React from 'react';
import { Document, Page, Text, View, Image, Link, Font, renderToBuffer } from '@react-pdf/renderer';
import {
  Document as WordDocument,
  Packer,
  Paragraph,
  TextRun,
  ExternalHyperlink,
  AlignmentType,
  BorderStyle,
  ImageRun,
  HeadingLevel,
} from 'docx';
import { PDFDocument } from 'pdf-lib';
import JSZip from 'jszip';
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { templates, palettes, type Revision, type Style } from './models';
import { get, create, assetPath, AppError } from './store';
import { isReviewed, documentText } from './applications';
import {
  asciiMeta,
  contactLines,
  isLanguageSection,
  languageLine,
  splitBoldSpans,
  stripBold,
  urlFor,
} from './presentation';
import { documentHtml } from './pdf-html';
import { htmlToPdf } from './chrome-pdf';

function theme(style: Style) {
  return {
    ...templates.find((t) => t.id === style.template)!,
    accent: palettes[style.palette],
    gap: style.spacing === 'compact' ? 7 : style.spacing === 'relaxed' ? 13 : 10,
    line: style.spacing === 'compact' ? 1.25 : 1.4,
  };
}

// Fallback engine fonts: embed real TrueType files (subset + ToUnicode map)
// instead of the PDF base-14 Helvetica/Times, which are not embedded and are
// rejected by some upload validators (StepStone: "file is corrupted").
const fontDirs = [
  '/System/Library/Fonts/Supplemental',
  '/Library/Fonts',
  '/usr/share/fonts/truetype/liberation',
  '/usr/share/fonts/truetype/liberation2',
  '/usr/share/fonts/liberation',
  'C:\\Windows\\Fonts',
];
const fontFiles = {
  sans: [
    ['Arial.ttf', 'Arial Bold.ttf'],
    ['arial.ttf', 'arialbd.ttf'],
    ['LiberationSans-Regular.ttf', 'LiberationSans-Bold.ttf'],
  ],
  serif: [
    ['Times New Roman.ttf', 'Times New Roman Bold.ttf'],
    ['times.ttf', 'timesbd.ttf'],
    ['LiberationSerif-Regular.ttf', 'LiberationSerif-Bold.ttf'],
  ],
};
let embeddedFonts: { sans?: boolean; serif?: boolean } | undefined;
function registerEmbeddedFonts() {
  if (embeddedFonts) return embeddedFonts;
  embeddedFonts = {};
  Font.registerHyphenationCallback((word) => [word]);
  for (const kind of ['sans', 'serif'] as const) {
    for (const dir of fontDirs) {
      const pair = fontFiles[kind].find(([a, b]) => existsSync(path.join(dir, a)) && existsSync(path.join(dir, b)));
      if (!pair) continue;
      Font.register({
        family: kind === 'sans' ? 'FolioSans' : 'FolioSerif',
        fonts: [
          { src: path.join(dir, pair[0]) },
          { src: path.join(dir, pair[1]), fontWeight: 'bold' },
        ],
      });
      embeddedFonts[kind] = true;
      break;
    }
  }
  return embeddedFonts;
}

export type PdfEngine = 'chrome' | 'react-pdf';

/**
 * Render a CV or letter PDF. Default engine is headless Chrome (tagged PDF with
 * embedded fonts). Falls back to react-pdf when Chrome fails, so previews and
 * page counts keep working, but the fallback is never silent: it adds a
 * warning, and exportApplication refuses it unless FOLIO_PDF_ENGINE=react-pdf
 * was set on purpose. FOLIO_PDF_ENGINE=chrome makes a Chrome failure throw.
 */
export async function renderPdf(revision: Revision, document: 'cv' | 'letter' = 'cv') {
  const r = revision.resume;
  let photo: { data: Buffer; mime: string } | undefined;
  if (document === 'cv' && revision.style.photo && r.photoAssetId) {
    try {
      const asset = get('asset', r.photoAssetId);
      photo = { data: await readFile(assetPath(asset.relativePath)), mime: asset.mime || 'image/jpeg' };
    } catch {}
  }
  let buffer: Buffer | undefined;
  let engine: PdfEngine = 'react-pdf';
  let chromeError = '';
  if (process.env.FOLIO_PDF_ENGINE !== 'react-pdf') {
    try {
      const t = theme(revision.style);
      buffer = await htmlToPdf(
        documentHtml(revision, document, { ...t, nameSize: styleNameSize(revision.style) }, photo),
      );
      engine = 'chrome';
    } catch (error) {
      if (process.env.FOLIO_PDF_ENGINE === 'chrome') throw error;
      chromeError = error instanceof Error ? error.message : String(error);
    }
  }
  if (!buffer) buffer = await renderReactPdf(revision, document, photo?.data);
  const parsed = await PDFDocument.load(buffer);
  const pages = parsed.getPageCount();
  const warnings: string[] = [];
  if (chromeError)
    warnings.push(
      `PDF ENGINE FALLBACK: Chrome failed (${chromeError}), so this ${document === 'cv' ? 'CV' : 'letter'} was rendered with react-pdf: untagged, fonts not embedded. Do not upload it; fix Chrome (or set FOLIO_CHROME_PATH) and re-render.`,
    );
  if (pages > (document === 'cv' ? 2 : 1))
    warnings.push(
      `${document === 'cv' ? 'CV' : 'Cover letter'} is ${pages} pages. Shorten lower-priority content or choose compact spacing.`,
    );
  if (!r.name.trim()) warnings.push('Add your name before sending.');
  if (!r.contact.length) warnings.push('Add contact information before sending.');
  return { buffer, pages, warnings, engine };
}
function Contact({ items, color }: { items: string[]; color: string }) {
  return (
    <View style={{ marginTop: 7 }}>
      {contactLines(items).map((line, row) => (
        <Text
          key={row}
          style={{ fontSize: 9.5, color: '#505965', lineHeight: 1.4 }}
          hyphenationCallback={(word) => [word]}
        >
          {line.map((item, i) => (
            <React.Fragment key={item}>
              {i > 0 ? '  |  ' : ''}
              {urlFor(item) ? (
                <Link src={urlFor(item)!} style={{ color, textDecoration: 'none' }}>
                  {item}
                </Link>
              ) : (
                item
              )}
            </React.Fragment>
          ))}
        </Text>
      ))}
    </View>
  );
}
async function renderReactPdf(revision: Revision, document: 'cv' | 'letter', photo?: Buffer) {
  const base = theme(revision.style),
    r = revision.resume,
    l = revision.letter;
  const fonts = registerEmbeddedFonts();
  const serif = base.font.startsWith('Times');
  const family = serif ? (fonts.serif ? 'FolioSerif' : undefined) : fonts.sans ? 'FolioSans' : undefined;
  const t = family
    ? { ...base, font: family, fontBold: family }
    : base;
  const bold = family ? ({ fontWeight: 'bold' } as const) : {};
  const body = {
    fontFamily: t.font,
    fontSize: t.size,
    lineHeight: t.line,
    color: '#252932',
    paddingTop: t.margin,
    paddingBottom: t.margin,
    paddingHorizontal: t.margin,
  };
  const heading = {
    fontFamily: t.fontBold,
    ...bold,
    color: t.accent,
    fontSize: t.size + 1.5,
    marginTop: t.gap + 4,
    marginBottom: 7,
    paddingBottom: t.rule ? 4 : 0,
    borderBottomWidth: t.rule ? 0.7 : 0,
    borderBottomColor: '#d4dbe3',
  };
  const doc = (
    <Document
      title={asciiMeta(`${r.name} - ${document === 'cv' ? 'CV' : 'Cover Letter'}`)}
      author={asciiMeta(r.name)}
      subject={asciiMeta(document === 'cv' ? r.headline : l.subject)}
      creator="Folio"
      language="en"
    >
      <Page size={revision.style.pageSize} style={body} wrap>
        <View
          wrap={false}
          style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: t.gap + 6 }}
        >
          <View style={{ flexGrow: 1, flexShrink: 1, paddingRight: photo ? 14 : 0 }}>
            <Text
              style={{
                fontFamily: t.fontBold,
                ...bold,
                fontSize: styleNameSize(revision.style),
                color: t.accent,
                lineHeight: 1.15,
              }}
            >
              {r.name || 'Your name'}
            </Text>
            {document === 'cv' && r.headline ? (
              <Text style={{ fontSize: 12, marginTop: 6, color: '#505965' }}>{r.headline}</Text>
            ) : null}
            <Contact items={r.contact} color={t.accent} />
          </View>
          {photo && document === 'cv' ? (
            <Image src={photo} style={{ width: 55, height: 68, objectFit: 'cover' }} />
          ) : null}
        </View>
        {document === 'cv' ? (
          <>
            {r.summary ? (
              <Text style={{ marginBottom: t.gap + 1 }} orphans={3} widows={3}>
                {stripBold(r.summary)}
              </Text>
            ) : null}
            {r.sections
              .filter((s) => s.entries.length)
              .map((section) => (
                <React.Fragment key={section.id}>
                  <Text style={heading} minPresenceAhead={48}>
                    {section.title}
                  </Text>
                  {isLanguageSection(section) ? (
                    <Text style={{ marginBottom: t.gap }}>{languageLine(section)}</Text>
                  ) : (
                    section.entries.map((entry) => (
                      <View key={entry.id} style={{ marginBottom: t.gap }}>
                        <View
                          wrap={false}
                          minPresenceAhead={entry.bullets.length || entry.text ? 30 : 0}
                        >
                          <Text style={{ fontFamily: t.fontBold, ...bold }}>{entry.heading}</Text>
                          {entry.subheading ? (
                            <Text style={{ fontSize: t.size, color: '#414b59' }}>
                              {entry.subheading}
                            </Text>
                          ) : null}
                          {entry.meta ? (
                            <Text
                              style={{
                                fontSize: 9,
                                color: '#647080',
                                marginTop: 2,
                                marginBottom: 3,
                              }}
                            >
                              {entry.meta}
                            </Text>
                          ) : null}
                        </View>
                        {entry.text ? (
                          <Text orphans={2} widows={2} style={{ marginTop: 2 }}>
                            {stripBold(entry.text)}
                          </Text>
                        ) : null}
                        {entry.bullets
                          .filter((b) => b.text)
                          .map((bullet) => (
                            <Text
                              key={bullet.id}
                              style={{ marginTop: 3, paddingLeft: 10 }}
                              orphans={2}
                              widows={2}
                            >{`• ${stripBold(bullet.text)}`}</Text>
                          ))}
                      </View>
                    ))
                  )}
                </React.Fragment>
              ))}
          </>
        ) : (
          <>
            <Text style={{ fontSize: 10, color: '#647080', marginBottom: 18 }}>{l.date}</Text>
            {l.recipient ? <Text style={{ marginBottom: 14 }}>{l.recipient}</Text> : null}
            <Text style={{ fontFamily: t.fontBold, ...bold, color: t.accent, marginBottom: 20 }}>
              {l.subject}
            </Text>
            <Text style={{ marginBottom: 12 }}>{l.greeting}</Text>
            {l.paragraphs
              .filter((p) => p.text)
              .map((p) => (
                <Text key={p.id} style={{ marginBottom: 12 }} orphans={3} widows={3}>
                  {p.text}
                </Text>
              ))}
            <View wrap={false} style={{ marginTop: 8 }}>
              <Text>{l.signoff}</Text>
              <Text style={{ marginTop: 9, fontFamily: t.fontBold, ...bold }}>{l.name}</Text>
            </View>
          </>
        )}
      </Page>
    </Document>
  );
  return renderToBuffer(doc);
}
function styleNameSize(style: Style) {
  return style.template === 'general-minimal'
    ? 24
    : style.template === 'general-professional'
      ? 28
      : 26;
}
export async function renderDocx(revision: Revision, document: 'cv' | 'letter' = 'cv') {
  const t = theme(revision.style),
    r = revision.resume,
    l = revision.letter;
  const font = t.font.startsWith('Times') ? 'Times New Roman' : 'Arial';
  const color = t.accent.slice(1);
  const p = (
    text: string,
    opts: {
      bold?: boolean;
      size?: number;
      color?: string;
      after?: number;
      keep?: boolean;
      heading?: (typeof HeadingLevel)[keyof typeof HeadingLevel];
    } = {},
  ) =>
    new Paragraph({
      heading: opts.heading,
      children: [
        new TextRun({ text, bold: opts.bold, size: opts.size || t.size * 2, color: opts.color }),
      ],
      spacing: { after: opts.after ?? 80, line: Math.round(t.line * 240) },
      keepNext: opts.keep,
    });
  const children: Paragraph[] = [
    p(r.name, {
      bold: true,
      size: styleNameSize(revision.style) * 2,
      color,
      after: 100,
      heading: HeadingLevel.HEADING_1,
    }),
  ];
  if (document === 'cv' && r.headline) children.push(p(r.headline, { size: 24, color: '505965' }));
  const contacts = contactLines(r.contact);
  children.push(
    ...contacts.map(
      (line, row) =>
        new Paragraph({
          children: line.flatMap((item, i) => [
            ...(i ? [new TextRun({ text: '  |  ', size: 19 })] : []),
            urlFor(item)
              ? new ExternalHyperlink({
                  link: urlFor(item)!,
                  children: [new TextRun({ text: item, color, size: 19 })],
                })
              : new TextRun({ text: item, size: 19, color: '505965' }),
          ]),
          spacing: { after: row === contacts.length - 1 ? 220 : 0, line: 336 },
          keepNext: row < contacts.length - 1,
        }),
    ),
  );
  if (document === 'cv' && revision.style.photo && r.photoAssetId) {
    try {
      const asset = get('asset', r.photoAssetId);
      const data = await readFile(assetPath(asset.relativePath));
      children.push(
        new Paragraph({
          children: [
            new ImageRun({
              data,
              type: asset.mime === 'image/png' ? 'png' : 'jpg',
              transformation: { width: 73, height: 90 },
            }),
          ],
          alignment: AlignmentType.RIGHT,
        }),
      );
    } catch {}
  }
  if (document === 'cv') {
    if (r.summary) children.push(p(r.summary, { after: 160 }));
    for (const section of r.sections.filter((s) => s.entries.length)) {
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_2,
          children: [
            new TextRun({ text: section.title, bold: true, color, size: (t.size + 1.5) * 2 }),
          ],
          spacing: { before: 180, after: 100 },
          keepNext: true,
          border: t.rule
            ? { bottom: { color: 'D4DBE3', style: BorderStyle.SINGLE, size: 4, space: 5 } }
            : undefined,
        }),
      );
      if (isLanguageSection(section)) {
        children.push(p(languageLine(section)));
        continue;
      }
      for (const e of section.entries) {
        children.push(p(e.heading, { bold: true, keep: true, after: 30, heading: HeadingLevel.HEADING_3 }));
        if (e.subheading) children.push(p(e.subheading, { keep: true, after: 30 }));
        if (e.meta)
          children.push(
            p(e.meta, {
              size: 18,
              color: '647080',
              keep: !!e.text || !!e.bullets.length,
              after: 70,
            }),
          );
          if (e.text)
            children.push(
              new Paragraph({
                children: splitBoldSpans(e.text).map(
                  (part) => new TextRun({ text: part.text, bold: part.bold, size: t.size * 2 }),
                ),
                spacing: { after: 80, line: Math.round(t.line * 240) },
              }),
            );
          for (const b of e.bullets.filter((b) => b.text))
            children.push(
              new Paragraph({
                children: splitBoldSpans(b.text).map(
                  (part) => new TextRun({ text: part.text, bold: part.bold, size: t.size * 2 }),
                ),
                bullet: { level: 0 },
                spacing: { after: 70, line: Math.round(t.line * 240) },
                widowControl: true,
              }),
            );
      }
    }
  } else {
    children.push(
      p(l.date, { size: 20, color: '647080', after: 280 }),
      p(l.recipient, { after: 220 }),
      p(l.subject, { bold: true, color, after: 300, heading: HeadingLevel.HEADING_2 }),
      p(l.greeting, { after: 180 }),
      ...l.paragraphs.map((b) => p(b.text, { after: 200 })),
      p(l.signoff, { after: 150 }),
      p(l.name, { bold: true }),
    );
  }
  const a4 = revision.style.pageSize === 'A4';
  const doc = new WordDocument({
    creator: asciiMeta(r.name),
    lastModifiedBy: asciiMeta(r.name),
    title: asciiMeta(`${r.name} - ${document === 'cv' ? 'CV' : 'Cover Letter'}`),
    subject: asciiMeta(document === 'cv' ? r.headline : l.subject),
    description: asciiMeta(document === 'cv' ? r.headline : l.subject),
    styles: { default: { document: { run: { font, size: t.size * 2 }, paragraph: {} } } },
    sections: [
      {
        properties: {
          page: {
            size: { width: a4 ? 11906 : 12240, height: a4 ? 16838 : 15840 },
            margin: {
              top: t.margin * 20,
              bottom: t.margin * 20,
              left: t.margin * 20,
              right: t.margin * 20,
            },
          },
        },
        children,
      },
    ],
  });
  return Packer.toBuffer(doc);
}
function slug(value: string) {
  return (
    value
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 70) || 'Application'
  );
}
export async function exportApplication(
  applicationId: string,
  options: { revisionId?: string; formats?: string[]; combined?: boolean; zip?: boolean } = {},
) {
  const app = get('application', applicationId);
  const revision = get('revision', options.revisionId || app.currentRevisionId);
  if (revision.applicationId !== app.id)
    throw new AppError('Revision belongs to another application.');
  if (!isReviewed(revision.id))
    throw new AppError(
      'Review and approve this exact revision before exporting.',
      409,
      'REVIEW_REQUIRED',
    );
  const formats = options.formats || ['pdf'];
  if (formats.some((f) => !['pdf', 'docx', 'txt'].includes(f)))
    throw new AppError('Export formats: pdf, docx, txt.');
  const job = Object.keys(revision.sourceSnapshot.job || {}).length
    ? revision.sourceSnapshot.job
    : get('job', app.jobId);
  const prefix = `${slug(revision.resume.name)}_${slug(String(job.company || job.title))}`;
  const outputs: EntityExport[] = [];
  const buffers: { filename: string; buffer: Buffer }[] = [];
  // Render every PDF before saving anything, so a Chrome failure leaves no
  // half-written export behind.
  const needsPdf = formats.includes('pdf') || options.combined;
  const rendered = needsPdf
    ? { cv: await renderPdf(revision, 'cv'), letter: await renderPdf(revision, 'letter') }
    : undefined;
  if (
    rendered &&
    process.env.FOLIO_PDF_ENGINE !== 'react-pdf' &&
    Object.values(rendered).some((r) => r.engine !== 'chrome')
  )
    throw new AppError(
      [
        'Export refused: Chrome PDF rendering failed and only the react-pdf fallback (untagged, fonts not embedded) is available.',
        ...Object.values(rendered).flatMap((r) =>
          r.warnings.filter((w) => w.startsWith('PDF ENGINE')),
        ),
        'Install Chrome or set FOLIO_CHROME_PATH. To export with react-pdf anyway, set FOLIO_PDF_ENGINE=react-pdf.',
      ].join('\n'),
      503,
      'PDF_ENGINE_FALLBACK',
    );
  async function save(
    filename: string,
    format: string,
    buffer: Buffer,
    warnings: string[] = [],
    engine?: PdfEngine,
  ) {
    const relativePath = `exports/${app.id}/${revision.id}/${randomUUID()}-${filename}`;
    const { mkdir } = await import('node:fs/promises');
    await mkdir(path.dirname(assetPath(relativePath)), { recursive: true });
    await writeFile(assetPath(relativePath), buffer, { mode: 0o600 });
    const item = create('export', {
      applicationId: app.id,
      revisionId: revision.id,
      filename,
      relativePath,
      format,
      warnings,
      ...(engine ? { engine } : {}),
    });
    outputs.push(item);
    buffers.push({ filename, buffer });
  }
  for (const document of ['cv', 'letter'] as const) {
    for (const format of formats) {
      const filename = `${prefix}_${document === 'cv' ? 'CV' : 'Cover_Letter'}.${format}`;
      if (format === 'pdf') {
        const result = rendered![document];
        await save(filename, format, result.buffer, result.warnings, result.engine);
      } else if (format === 'docx')
        await save(filename, format, await renderDocx(revision, document));
      else await save(filename, format, Buffer.from(documentText(revision, document)));
    }
  }
  if (options.combined) {
    const combined = await PDFDocument.create();
    for (const buffer of [rendered!.letter.buffer, rendered!.cv.buffer]) {
      const doc = await PDFDocument.load(buffer);
      for (const page of await combined.copyPages(doc, doc.getPageIndices()))
        combined.addPage(page);
    }
    await save(`${prefix}_Application.pdf`, 'pdf', Buffer.from(await combined.save()));
  }
  if (options.zip) {
    const zip = new JSZip();
    for (const b of buffers) zip.file(b.filename, b.buffer);
    await save(`${prefix}_Application.zip`, 'zip', await zip.generateAsync({ type: 'nodebuffer' }));
  }
  return outputs;
}
type EntityExport = ReturnType<typeof create<'export'>>;
