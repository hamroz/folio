import { promises as dns } from 'node:dns';
import { isIP } from 'node:net';
import https from 'node:https';
import http from 'node:http';
import { JSDOM } from 'jsdom';
import { Readability } from '@mozilla/readability';
import mammoth from 'mammoth';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { generate } from './providers';
import { AppError, assetPath, create, get, list, update, transaction } from './store';
import { factSchema, profileSchema, type Data } from './models';

export function isPublicAddress(address: string): boolean {
  const a = address.toLowerCase().replace(/^\[|\]$/g, '');
  if (a.includes(':')) {
    if (a.startsWith('::ffff:')) {
      const tail = a.slice(7);
      if (tail.includes('.')) return isPublicAddress(tail);
      return false;
    }
    return /^[23][0-9a-f]{3}:/.test(a) && !/^(2001:(db8|0|2|10|20):|2002:)/.test(a);
  }
  if (!isIP(a)) return false;
  const [x, y] = a.split('.').map(Number);
  return !(
    x === 0 ||
    x === 10 ||
    x === 127 ||
    x >= 224 ||
    (x === 100 && y >= 64 && y <= 127) ||
    (x === 169 && y === 254) ||
    (x === 172 && y >= 16 && y <= 31) ||
    (x === 192 && (y === 168 || y === 0 || y === 2)) ||
    (x === 198 && (y === 18 || y === 19 || y === 51)) ||
    (x === 203 && y === 0)
  );
}
export function normalizeUrl(input: string) {
  const u = new URL(input);
  u.hash = '';
  for (const key of [...u.searchParams.keys()])
    if (/^(utm_|ref$|source$|tracking|trk)/i.test(key)) u.searchParams.delete(key);
  u.hostname = u.hostname.toLowerCase();
  if (u.pathname !== '/') u.pathname = u.pathname.replace(/\/+$/, '');
  u.searchParams.sort();
  return u.toString();
}
export async function fetchPublicPage(
  input: string,
  redirects = 0,
  kind: 'html' | 'json' = 'html',
): Promise<{ html: string; url: string }> {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new AppError('Enter a valid public job URL.');
  }
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    !['', '80', '443'].includes(url.port)
  )
    throw new AppError('Only public HTTP/HTTPS job pages are supported.');
  if (redirects > 4)
    throw new AppError('This page redirects too often. Paste the job description instead.');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const addresses = await dns.lookup(host, { all: true });
  if (!addresses.length || addresses.some((a) => !isPublicAddress(a.address)))
    throw new AppError('Private or local network addresses cannot be imported.');
  const pinned = addresses[0];
  const response = await new Promise<{
    status: number;
    location?: string;
    type: string;
    body: string;
  }>((resolve, reject) => {
    const request = (url.protocol === 'https:' ? https : http).get(
      url,
      {
        family: pinned.family,
        headers: {
          'User-Agent': 'Folio/1.0 (personal job description reader)',
          Accept: kind === 'json' ? 'application/json' : 'text/html,application/xhtml+xml',
        },
        lookup: (_hostname, _options, cb) => {
          cb(null, pinned.address, pinned.family);
        },
      },
      (res) => {
        let bytes = 0;
        const chunks: Buffer[] = [];
        res.on('data', (c) => {
          bytes += c.length;
          if (bytes > 2_000_000) {
            request.destroy(new Error('Page too large'));
          } else chunks.push(c);
        });
        res.on('end', () =>
          resolve({
            status: res.statusCode || 500,
            location: res.headers.location,
            type: String(res.headers['content-type'] || ''),
            body: Buffer.concat(chunks).toString('utf8'),
          }),
        );
        res.on('error', reject);
      },
    );
    request.setTimeout(15000, () => request.destroy(new Error('Page timed out')));
    request.on('error', reject);
  });
  if (response.status >= 300 && response.status < 400 && response.location)
    return fetchPublicPage(new URL(response.location, url).toString(), redirects + 1, kind);
  if (response.status !== 200 || !response.type.includes(kind))
    throw new AppError('This job page could not be read. Paste the job description instead.');
  return { html: response.body, url: normalizeUrl(url.toString()) };
}
function findPosting(value: unknown): Record<string, unknown> | undefined {
  if (Array.isArray(value)) {
    for (const v of value) {
      const found = findPosting(v);
      if (found) return found;
    }
  } else if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    if ([obj['@type']].flat().includes('JobPosting')) return obj;
    if (obj['@graph']) return findPosting(obj['@graph']);
  }
}
function plain(html: string) {
  return new JSDOM(html).window.document.body.textContent?.replace(/[ \t]+/g, ' ').trim() || '';
}
// Keep block boundaries as line breaks so requirement lines stay separable.
function blocks(html: string) {
  return plain(html.replace(/<\/(p|li|h[1-6]|div|ul|ol)>|<br\s*\/?>/gi, '$&\n'))
    .replace(/\n\s*\n+/g, '\n')
    .trim();
}
// JSON-LD descriptions are often entity-encoded HTML: decode, then flatten.
export function htmlToText(html: string) {
  const text = blocks(html);
  return /<[a-z][^>]*>/i.test(text) ? blocks(text) : text;
}
type AtsPosting = { title: string; company: string; location: string; description: string };
// Greenhouse, Lever and Ashby job pages render client-side; their public
// posting APIs return the same content as JSON.
export async function readAtsPosting(input: string): Promise<AtsPosting | undefined> {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return;
  }
  const [a, b, c] = url.pathname.split('/').filter(Boolean);
  const json = async (api: string) => JSON.parse((await fetchPublicPage(api, 0, 'json')).html);
  if (/^(job-boards|boards)(\.eu)?\.greenhouse\.io$/.test(url.hostname) && b === 'jobs' && c) {
    const d = await json(`https://boards-api.greenhouse.io/v1/boards/${a}/jobs/${c}`);
    return {
      title: d.title || '',
      company: d.company_name || '',
      location: d.location?.name || '',
      description: htmlToText(d.content || ''),
    };
  }
  if (/^jobs(\.eu)?\.lever\.co$/.test(url.hostname) && a && b) {
    const eu = url.hostname.includes('.eu.') ? '.eu' : '';
    const d = await json(`https://api${eu}.lever.co/v0/postings/${a}/${b}`);
    const lists = (d.lists || [])
      .map((l: { text: string; content: string }) => `${l.text}\n${blocks(l.content)}`)
      .join('\n');
    return {
      title: d.text || '',
      company: '',
      location: d.categories?.location || '',
      description: [d.descriptionPlain, lists, d.additionalPlain].filter(Boolean).join('\n'),
    };
  }
  if (url.hostname === 'jobs.ashbyhq.com' && a && b) {
    const d = await json(`https://api.ashbyhq.com/posting-api/job-board/${a}`);
    const job = (d.jobs || []).find((j: { id: string }) => j.id === b);
    if (job)
      return {
        title: job.title || '',
        company: '',
        location: job.location || '',
        description: job.descriptionPlain || blocks(job.descriptionHtml || ''),
      };
  }
}
export async function readJob(input: {
  url?: string;
  description?: string;
  company?: string;
  title?: string;
  location?: string;
}) {
  let description = input.description || '';
  let url = input.url || '';
  let posting: Record<string, unknown> | undefined;
  let pageTitle = '';
  let ats: AtsPosting | undefined;
  if (!description && url) {
    try {
      ats = await readAtsPosting(url);
    } catch {}
    if (ats && ats.description.length >= 100) description = ats.description;
  }
  if (!description && url) {
    let page;
    try {
      page = await fetchPublicPage(url);
    } catch (e) {
      throw new AppError(
        e instanceof AppError
          ? e.message
          : 'Could not read this job page. Paste its description instead.',
      );
    }
    url = page.url;
    const dom = new JSDOM(page.html, { url });
    pageTitle = dom.window.document.title;
    for (const el of dom.window.document.querySelectorAll('script[type="application/ld+json"]')) {
      try {
        posting = findPosting(JSON.parse(el.textContent || ''));
        if (posting) break;
      } catch {}
    }
    description = posting?.description
      ? htmlToText(String(posting.description))
      : new Readability(dom.window.document).parse()?.textContent?.trim() || '';
    if (description.length < 100 || /^(access denied|sign in|enable javascript)/i.test(description))
      throw new AppError('The job content is unavailable. Paste the full description instead.');
  }
  if (!description.trim()) throw new AppError('Add a job URL or paste the job description.');
  if (description.length > 80000)
    throw new AppError('Please shorten the job description to 80,000 characters.');
  if (url)
    try {
      url = normalizeUrl(url);
    } catch {
      throw new AppError('Invalid URL');
    }
  const organization = posting?.hiringOrganization as { name?: string } | undefined;
  // Greenhouse page titles read "Job Application for <Role> at <Company>".
  const titled = /^Job Application for (.+) at (.+)$/.exec(pageTitle.trim());
  const title =
    input.title ||
    ats?.title ||
    titled?.[1] ||
    String(
      posting?.title ||
        pageTitle ||
        description
          .split('\n')
          .find((l) => l.trim())
          ?.trim()
          .slice(0, 120) ||
        'Untitled position',
    );
  const company = input.company || ats?.company || organization?.name || titled?.[2] || '';
  const lower = description.toLowerCase();
  const scores = [
    ['cybersecurity', (lower.match(/cyber|security|penetration|soc\b|siem/g) || []).length],
    [
      'ai',
      (lower.match(/machine learning|artificial intelligence|\bllm|\bnlp|\bai\b|pytorch/g) || [])
        .length,
    ],
    [
      'full-stack',
      (lower.match(/react|typescript|frontend|backend|full.stack|node.js/g) || []).length,
    ],
  ] as [string, number][];
  scores.sort((a, b) => b[1] - a[1]);
  const duplicates = list('job')
    .filter(
      (j) =>
        (url && j.url === url) ||
        (company &&
          j.company.toLowerCase() === company.toLowerCase() &&
          j.title.toLowerCase() === title.toLowerCase()),
    )
    .map((j) => j.id);
  const requirements = description
    .split('\n')
    .map((s) => s.replace(/^\s*[-•*]\s*/, '').trim())
    .filter(
      (s) =>
        s.length > 12 &&
        /experience|knowledge|proficien|must|require|kenntnisse|erfahrung|fluent|degree/i.test(s),
    )
    .slice(0, 20);
  const location = posting?.jobLocation as
    { address?: { addressLocality?: string; addressCountry?: string } } | undefined;
  return create('job', {
    company,
    title,
    location:
      input.location ||
      ats?.location ||
      [location?.address?.addressLocality, location?.address?.addressCountry]
        .filter(Boolean)
        .join(', '),
    url,
    description,
    originalDescription: description,
    originalUrl: input.url || url,
    requirements,
    suggestedBaseId:
      (
        scores.flatMap(([direction]) => list('base').filter((b) => b.direction === direction))[0] ||
        list('base')[0]
      )?.id || '',
    duplicateIds: duplicates,
  });
}
export async function analyzeJob(
  id: string,
  options: { provider?: 'codex' | 'openrouter'; model?: string; signal?: AbortSignal } = {},
) {
  const job = get('job', id);
  const result = await generate({
    ...options,
    task: 'Extract the position title, company, location, requirements, responsibilities, application instructions, and posting language. Use only the posting text; leave unknown strings empty. Requirements and instructions are about the job, not facts about the candidate.',
    input: { description: job.description, url: job.url },
    schema: z.object({
      title: z.string(),
      company: z.string(),
      location: z.string(),
      requirements: z.array(z.string()),
      responsibilities: z.array(z.string()),
      instructions: z.string(),
      language: z.string(),
    }),
  });
  const titleWasGuessed =
    !job.title ||
    job.title === 'Untitled position' ||
    job.title ===
      job.description
        .split('\n')
        .find((l) => l.trim())
        ?.trim()
        .slice(0, 120);
  return update(
    'job',
    id,
    {
      ...job,
      ...result.data,
      title: titleWasGuessed ? result.data.title || job.title : job.title,
      company: job.company || result.data.company,
      location: job.location || result.data.location,
    },
    job.version,
  );
}
export async function saveAsset(filename: string, buffer: Buffer, mime: string) {
  if (buffer.length > 12_000_000) throw new AppError('Files must be smaller than 12 MB.');
  const safe = path.basename(filename).replace(/[^a-zA-Z0-9_.-]/g, '_');
  const relativePath = `originals/${randomUUID()}-${safe}`;
  await writeFile(assetPath(relativePath), buffer, { mode: 0o600 });
  return create('asset', { filename: path.basename(filename), relativePath, mime });
}
export async function importFile(filename: string, buffer: Buffer) {
  if (buffer.length > 12_000_000) throw new AppError('Files must be smaller than 12 MB.');
  const ext = path.extname(filename).toLowerCase();
  let text = '';
  if (ext === '.pdf') {
    const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const loading = getDocument({ data: new Uint8Array(buffer), useSystemFonts: true });
    const pdf = await loading.promise;
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      text +=
        content.items
          .map((item) =>
            'str' in item ? item.str + ('hasEOL' in item && item.hasEOL ? '\n' : ' ') : '',
          )
          .join('') + '\n';
    }
    await loading.destroy();
  } else if (ext === '.docx') text = (await mammoth.extractRawText({ buffer })).value;
  else if (['.txt', '.md', '.json'].includes(ext)) text = buffer.toString('utf8');
  else throw new AppError('Import a PDF, DOCX, TXT, or Markdown file.');
  const asset = await saveAsset(
    filename,
    buffer,
    ext === '.pdf'
      ? 'application/pdf'
      : ext === '.docx'
        ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        : 'text/plain',
  );
  return create('import', {
    filename,
    assetId: asset.id,
    text: text.slice(0, 120000),
    profile: {},
    proposals: [],
    conflicts: [],
    warnings: [
      ...(text.trim().length < 30
        ? [
            'No usable text was found. Paste the content of this CV; scanned PDF OCR is not included.',
          ]
        : []),
      ...(text.length > 120000
        ? [
            'Only the first 120,000 characters are available for extraction. The complete original is preserved. Split long documents into smaller imports.',
          ]
        : []),
    ],
  });
}
export function findConflicts(proposals: Data<'fact'>[]) {
  const existing = list('fact');
  const conflicts: { proposalIndex: number; existingId: string; reason: string }[] = [];
  proposals.forEach((proposal, index) => {
    for (const fact of existing) {
      if (
        proposal.category === fact.category &&
        proposal.label.toLowerCase().trim() === fact.label.toLowerCase().trim() &&
        proposal.organization.toLowerCase().trim() === fact.organization.toLowerCase().trim()
      ) {
        const mismatch =
          (proposal.startDate && fact.startDate && proposal.startDate !== fact.startDate) ||
          (proposal.endDate && fact.endDate && proposal.endDate !== fact.endDate);
        conflicts.push({
          proposalIndex: index,
          existingId: fact.id,
          reason: mismatch
            ? 'Dates differ from an existing fact. Resolve before importing.'
            : 'Similar fact already exists. Choose whether to replace it or skip this proposal.',
        });
      }
    }
  });
  return conflicts;
}
export async function analyzeImport(id: string) {
  const item = get('import', id);
  if (item.status === 'reviewed') throw new AppError('This import has already been reviewed.');
  if (item.text.trim().length < 30)
    throw new AppError('Paste the document text before extracting facts.');
  const result = await generate({
    task: 'Extract this CV into a profile and discrete facts. Preserve original facts and wording. Use category employment for work, project for personal projects. Extract no unsupported content. Do not guess dates or language proficiency. For languages, put the language name in label and the explicitly stated overall level in description (for example C1 or Native). Keep skill-specific levels only when no overall level is stated; never promote a subskill score. Put provenance and assessment notes in source, never phrases such as "in the source CV" or "self-assessed" in description. Set confirmed=false, scope=career, applicationId="", source to the supplied filename plus any necessary provenance notes. Return all profile fields, using empty strings/arrays when unknown.',
    input: { filename: item.filename, text: item.text },
    schema: z.object({ profile: profileSchema, proposals: z.array(factSchema) }),
  });
  return update(
    'import',
    id,
    { ...item, ...result.data, conflicts: findConflicts(result.data.proposals) },
    item.version,
  );
}
export function confirmImport(
  id: string,
  input: {
    version: number;
    proposals: Data<'fact'>[];
    profile?: Data<'profile'>;
    resolutions?: Record<string, string>;
  },
) {
  return transaction(() => {
    const item = get('import', id);
    if (item.status === 'reviewed') throw new AppError('This import is already confirmed.');
    if (item.version !== input.version) throw new AppError('Import changed. Reload it first.', 409);
    const proposals = input.proposals.map((p) => factSchema.parse(p));
    const conflicts = findConflicts(proposals);
    const resolutions = input.resolutions || {};
    for (const c of conflicts)
      if (!resolutions[String(c.proposalIndex)])
        throw new AppError('Resolve every duplicate or conflicting proposal before confirming.');
    const facts = [];
    for (const [index, p] of proposals.entries()) {
      const resolution = resolutions[String(index)];
      if (resolution === 'skip') continue;
      const data = { ...p, confirmed: true, source: `Imported from ${item.filename}` };
      if (resolution && resolution !== 'add') {
        if (!conflicts.some((c) => c.proposalIndex === index && c.existingId === resolution))
          throw new AppError('Invalid conflict resolution.');
        const existing = get('fact', resolution);
        facts.push(update('fact', resolution, data, existing.version));
      } else facts.push(create('fact', data));
    }
    if (input.profile) {
      const profile = get('profile', 'me');
      update('profile', 'me', input.profile, profile.version);
    }
    update('import', id, { ...item, proposals, status: 'reviewed', conflicts }, item.version);
    return facts;
  });
}
