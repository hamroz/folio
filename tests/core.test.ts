import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest';
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  initialize,
  get,
  list,
  create,
  update,
  closeStore,
  connection,
  assetPath,
} from '../src/core/store';
import {
  createApplication,
  currentRevision,
  saveRevision,
  approveRevision,
  applyLocks,
  validateSources,
  enqueue,
  controlRun,
  createBatch,
  executeRun,
  buildDraft,
  restoreRevision,
  confirmAnswer,
  documentText,
} from '../src/core/applications';
import {
  readJob,
  importFile,
  findConflicts,
  confirmImport,
  isPublicAddress,
  fetchPublicPage,
  normalizeUrl,
} from '../src/core/intake';
import { renderPdf, renderDocx, exportApplication } from '../src/core/documents';
import { backup, restore } from '../src/core/backup';
import { recoverInterruptedRuns, workerStatus, runWorker } from '../src/core/queue';
import { templates, styleSchema, generationSchemaForFacts } from '../src/core/models';
import { z } from 'zod';
import { generate } from '../src/core/providers';
import JSZip from 'jszip';
import mammoth from 'mammoth';
import { PDFDocument, PDFName } from 'pdf-lib';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { dispatch } from '../src/core/service';

vi.mock('../src/core/providers', () => ({
  generate: vi.fn(),
  providerStatus: vi.fn(),
  openRouterModels: vi.fn(),
}));
let directory: string;
beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), 'folio-test-'));
  process.env.CV_BUILDER_DATA_DIR = directory;
  initialize();
  vi.mocked(generate).mockReset();
});
afterEach(async () => {
  closeStore();
  delete process.env.CV_BUILDER_DATA_DIR;
  await rm(directory, { recursive: true, force: true });
});
function seed() {
  const profile = get('profile', 'me');
  update(
    'profile',
    'me',
    {
      ...profile,
      name: 'Alex Morgan',
      headline: 'Software Engineer',
      email: 'alex@example.com',
      location: 'Berlin, Germany',
      links: ['https://example.com/portfolio'],
    },
    profile.version,
  );
  return create('fact', {
    category: 'employment',
    label: 'Software Engineer',
    organization: 'Nimbus Labs',
    startDate: '2021-06',
    endDate: 'Present',
    description: 'Built internal software for a logistics team.',
    bullets: [
      'Built a TypeScript dashboard used by 12 colleagues.',
      'Reduced manual data entry by 20% using tested workflow automation.',
    ],
    skills: ['TypeScript', 'React'],
    source: 'Test fixture',
  });
}
async function application(company = 'Acme Systems') {
  const job = await readJob({
    title: 'Full-stack Engineer',
    company,
    description:
      'Build web applications. Requirements:\nExperience with TypeScript and React.\nGerman language fluency is required.',
  });
  return createApplication(job.id, 'full-stack');
}

it('restricts generated references to confirmed fact IDs in both runtime and provider schemas', async () => {
  const fact = seed();
  const app = await application();
  const draft = buildDraft(app);
  draft.coverage = [
    {
      id: 'requirement',
      requirement: 'Software development',
      status: 'supported',
      sourceFactIds: [fact.id],
      reason: 'Confirmed employment',
      eligibility: false,
    },
  ];
  const schema = generationSchemaForFacts([fact.id]);
  expect(schema.safeParse(draft).success).toBe(true);
  const referenceFields = [
    draft.resume.summaryFactIds,
    draft.resume.sections[0].entries[0].sourceFactIds,
    draft.resume.sections[0].entries[0].bullets[0].sourceFactIds,
    draft.letter.paragraphs[0].sourceFactIds,
    draft.coverage[0].sourceFactIds,
  ];
  for (const refs of referenceFields) {
    refs.push('invented-or-profile-id');
    expect(schema.safeParse(draft).success).toBe(false);
    refs.pop();
  }
  const json = z.toJSONSchema(schema);
  expect(json).toMatchObject({
    properties: {
      resume: {
        properties: {
          summaryFactIds: {
            items: { type: 'string', enum: [fact.id] },
          },
        },
      },
    },
  });
  expect(() => generationSchemaForFacts([])).toThrow('confirmed fact');
});
async function pdfText(buffer: Buffer) {
  const loading = getDocument({ data: new Uint8Array(buffer), useSystemFonts: true });
  const pdf = await loading.promise;
  let text = '';
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    text += (await page.getTextContent()).items
      .map((item) => ('str' in item ? item.str : ''))
      .join(' ');
  }
  await loading.destroy();
  return text;
}

describe('career facts and imports', () => {
  it('imports preserve originals; conflicts require an explicit resolution', async () => {
    const existing = seed();
    const item = await importFile(
      'original.txt',
      Buffer.from(
        'Alex Morgan\nSoftware Engineer at Nimbus Labs\n2022 to Present\nTypeScript and React.',
      ),
    );
    expect(await readFile(assetPath(get('asset', item.assetId).relativePath), 'utf8')).toContain(
      'Nimbus Labs',
    );
    const proposal = { ...existing, startDate: '2022-01' };
    expect(findConflicts([proposal])[0].reason).toMatch(/Dates differ/);
    expect(() => confirmImport(item.id, { version: item.version, proposals: [proposal] })).toThrow(
      /Resolve/,
    );
    confirmImport(item.id, {
      version: item.version,
      proposals: [proposal],
      resolutions: { '0': existing.id },
    });
    expect(get('fact', existing.id).startDate).toBe('2022-01');
    expect(get('import', item.id).status).toBe('reviewed');
  });
  it('supports manual import review without AI and never promotes an unconfirmed fact', async () => {
    const item = await importFile(
      'notes.md',
      Buffer.from('Personal project: designed a task board with React.'),
    );
    const fact = create('fact', {
      category: 'project',
      label: 'Unconfirmed project',
      confirmed: false,
    });
    const app = await application();
    expect(currentRevision(app.id).resume.sections).toHaveLength(0);
    expect(list('fact')[0].id).toBe(fact.id);
    expect(item.status).toBe('pending');
  });
});
describe('versions and tailoring', () => {
  it('isolates bases and applications, detects stale edits, and retains exact reviewed exports', async () => {
    seed();
    const app = await application(),
      other = await application('Other company');
    const before = currentRevision(app.id);
    const baseBefore = get('base', 'full-stack');
    const edited = saveRevision(app.id, {
      expectedRevisionId: before.id,
      resume: { ...before.resume, summary: 'A manually reviewed introduction.' },
    });
    expect(() =>
      saveRevision(app.id, { expectedRevisionId: before.id, letter: before.letter }),
    ).toThrow(/changed elsewhere/);
    expect(get('revision', before.id).resume.summary).toBe('');
    expect(currentRevision(other.id).resume.summary).toBe('');
    expect(get('base', 'full-stack')).toEqual(baseBefore);
    await expect(exportApplication(app.id)).rejects.toThrow(/Review and approve/);
    approveRevision(app.id, edited.id);
    const exports = await exportApplication(app.id, { formats: ['txt'] });
    saveRevision(app.id, {
      expectedRevisionId: edited.id,
      resume: { ...edited.resume, summary: 'Another version.' },
    });
    expect(await readFile(assetPath(exports[0].relativePath), 'utf8')).toContain(
      'A manually reviewed introduction.',
    );
    expect(get('application', app.id).status).toBe('Draft');
  });
  it('preserves locked summaries, entries, removed bullets, and cover letter paragraphs', async () => {
    seed();
    const app = await application();
    const original = currentRevision(app.id);
    original.resume.summary = 'Keep this exact summary';
    original.resume.summaryLocked = true;
    original.resume.sections[0].entries[0].bullets[0].locked = true;
    original.letter.paragraphs[0].locked = true;
    const next = structuredClone(original);
    next.resume.summary = 'Changed';
    next.resume.sections = [];
    next.letter.paragraphs = [];
    const locked = applyLocks(next, original);
    expect(locked.resume.summary).toBe(original.resume.summary);
    expect(locked.resume.sections[0].entries[0].bullets[0].text).toBe(
      original.resume.sections[0].entries[0].bullets[0].text,
    );
    expect(locked.letter.paragraphs).toEqual(original.letter.paragraphs);
  });
  it('rejects unknown source facts and prevents unsupported supported coverage', async () => {
    const fact = seed();
    const app = await application();
    const doc = currentRevision(app.id);
    doc.resume.sections[0].entries[0].sourceFactIds = ['invented'];
    expect(() => validateSources(doc, [fact])).toThrow(/unknown career facts/);
    doc.resume.sections[0].entries[0].sourceFactIds = [fact.id];
    doc.coverage[0].status = 'supported';
    doc.coverage[0].sourceFactIds = [];
    validateSources(doc, [fact]);
    expect(doc.coverage[0].status).toBe('not evidenced');
  });
  it('stores late generation in history without overwriting newer manual edits', async () => {
    seed();
    const app = await application();
    const initial = currentRevision(app.id);
    const run = enqueue(app.id);
    update('run', run.id, { ...run, status: 'running' }, run.version);
    vi.mocked(generate).mockImplementation(async (options: any) => {
      if (options.task.startsWith('Audit'))
        return { data: { issues: [] }, provider: 'codex', model: 'fixture', usage: {} } as any;
      saveRevision(app.id, {
        expectedRevisionId: initial.id,
        resume: { ...initial.resume, summary: 'New manual edit' },
      });
      return {
        data: {
          ...initial,
          resume: { ...initial.resume, summary: 'Generated application summary' },
        },
        provider: 'codex',
        model: 'fixture',
        usage: {},
      } as any;
    });
    const generated = await executeRun(run.id);
    expect(currentRevision(app.id).resume.summary).toBe('New manual edit');
    expect(get('revision', generated.id).resume.summary).toContain('Generated');
    expect(get('run', run.id).stage).toContain('newer manual edits');
  });
  it('removes unsupported claims identified during the factual audit', async () => {
    seed();
    const app = await application();
    const initial = currentRevision(app.id);
    const run = enqueue(app.id);
    update('run', run.id, { ...run, status: 'running' }, run.version);
    vi.mocked(generate).mockImplementation(
      async (options: any) =>
        ({
          data: options.task.startsWith('Audit')
            ? {
                issues: [
                  {
                    targetId: initial.resume.sections[0].entries[0].bullets[0].id,
                    reason: 'Unsupported metric.',
                  },
                ],
              }
            : initial,
          provider: 'codex',
          model: 'fixture',
          usage: {},
        }) as any,
    );
    const revision = await executeRun(run.id);
    expect(revision.resume.sections[0].entries[0].bullets).toHaveLength(1);
    expect(revision.checks.some((c) => c.includes('Unsupported metric'))).toBe(true);
  });
  it('uses confirmed language levels and removes assessment commentary before saving generation', async () => {
    seed();
    const language = create('fact', { category: 'language', label: 'English', description: 'C1' });
    const app = await application();
    const initial = currentRevision(app.id);
    const run = enqueue(app.id);
    update('run', run.id, { ...run, status: 'running' }, run.version);
    const generated = structuredClone(initial);
    generated.resume.summary = 'Built web applications. I do not have SOC experience.';
    generated.resume.headline = 'Security Operations Specialist';
    generated.resume.sections.find((s) => s.id === 'language')!.entries[0].text =
      'C2 in the source CV.';
    vi.mocked(generate).mockImplementation(
      async (options: any) =>
        ({
          data: options.task.startsWith('Audit')
            ? {
                issues: [{ targetId: 'resume.headline', reason: 'Unsupported specialization' }],
                editorialRemovals: [
                  {
                    targetId: 'resume.summary',
                    text: 'I do not have SOC experience.',
                    reason: 'Keep gaps internal.',
                  },
                ],
              }
            : generated,
          provider: 'codex',
          model: 'fixture',
          usage: {},
        }) as any,
    );
    const result = await executeRun(run.id);
    expect(result.resume.summary).toBe('Built web applications.');
    expect(result.resume.headline).toBe(
      get('base', app.baseId).headline || get('profile', 'me').headline,
    );
    expect(result.resume.sections.find((s) => s.id === 'language')!.entries[0]).toMatchObject({
      text: 'C1',
      sourceFactIds: [language.id],
    });
    expect(result.coverage).toEqual(initial.coverage);
  });
});
describe('queue and batch recovery', () => {
  it('isolates failed batch imports and keeps each company separate', async () => {
    seed();
    const batch = await createBatch(
      'Fixture batch',
      [
        { company: 'One Co', title: 'Engineer', description: 'TypeScript engineer role' },
        { description: '' },
        { company: 'Two Co', title: 'Engineer', description: 'Security engineer role' },
      ],
      false,
    );
    expect(batch.applicationIds).toHaveLength(2);
    expect(batch.errors).toHaveLength(1);
    expect(batch.applicationIds.map((id) => currentRevision(id).letter.recipient)).toEqual([
      'One Co',
      'Two Co',
    ]);
  });
  it('supports pause, resume, cancellation, and explicit retries', async () => {
    seed();
    const app = await application();
    const run = enqueue(app.id);
    expect(controlRun(run.id, 'pause').status).toBe('paused');
    expect(controlRun(run.id, 'resume').status).toBe('queued');
    expect(controlRun(run.id, 'cancel').status).toBe('cancelled');
    expect(controlRun(run.id, 'retry').status).toBe('queued');
    expect(() => enqueue(app.id)).toThrow(/already/);
  });
  it('uses explicitly selected retry models and clears previous attempt timing', async () => {
    seed();
    const app = await application();
    const run = enqueue(app.id, { model: 'old-model' });
    update(
      'run',
      run.id,
      { ...run, status: 'failed', startedAt: '2020-01-01', completedAt: '2020-01-02' },
      run.version,
    );
    const settings = get('settings', 'local');
    update(
      'settings',
      'local',
      { ...settings, provider: 'openrouter', openrouterModel: 'paid-model' },
      settings.version,
    );
    const retained = controlRun(run.id, 'retry');
    expect(retained.provider).toBe('codex');
    expect(retained.model).toBe('old-model');
    expect(retained.startedAt).toBe('');
    expect(retained.completedAt).toBe('');
    controlRun(run.id, 'pause');
    const chosen = controlRun(run.id, 'resume', { provider: 'codex', model: 'chosen-model' });
    expect(chosen.model).toBe('chosen-model');
    expect(chosen.inputRevisionId).toBe(currentRevision(app.id).id);
  });
  it('recovers abandoned runs during status reads without spending provider usage', async () => {
    seed();
    const app = await application();
    const run = enqueue(app.id);
    update('run', run.id, { ...run, status: 'running', stage: 'Writing with Codex' }, run.version);
    connection()
      .sqlite.prepare('INSERT OR REPLACE INTO worker_lock VALUES(1,?,?)')
      .run(2147483647, Date.now());
    expect(workerStatus().running).toBe(false);
    const result = await dispatch('state');
    expect(get('run', run.id).status).toBe('interrupted');
    expect(currentRevision(app.id).id).toBe(run.inputRevisionId);
    expect(generate).not.toHaveBeenCalled();
    expect(recoverInterruptedRuns()).toBe(0);
  });
  it('does not interrupt a live worker or paused request while reading status', async () => {
    seed();
    const app = await application();
    const run = enqueue(app.id);
    update('run', run.id, { ...run, status: 'running' }, run.version);
    connection()
      .sqlite.prepare('INSERT OR REPLACE INTO worker_lock VALUES(1,?,?)')
      .run(process.pid, Date.now());
    expect(recoverInterruptedRuns()).toBe(0);
    expect(get('run', run.id).status).toBe('running');
    controlRun(run.id, 'pause');
    connection().sqlite.prepare('DELETE FROM worker_lock').run();
    expect(recoverInterruptedRuns()).toBe(0);
    expect(get('run', run.id).status).toBe('paused');
  });
  it('marks stale in-flight requests interrupted without rerunning them', async () => {
    seed();
    const app = await application();
    const run = enqueue(app.id);
    update('run', run.id, { ...run, status: 'running' }, run.version);
    await runWorker({ once: true });
    expect(get('run', run.id).status).toBe('interrupted');
    expect(generate).not.toHaveBeenCalled();
  });
  it('preserves prior documents when a provider returns invalid output or fails', async () => {
    seed();
    const app = await application();
    const before = currentRevision(app.id);
    const run = enqueue(app.id);
    vi.mocked(generate).mockRejectedValue(new Error('Invalid model output'));
    await runWorker({ once: true });
    expect(get('run', run.id).status).toBe('failed');
    expect(currentRevision(app.id).id).toBe(before.id);
  });
});
describe('documents and portability', () => {
  it('keeps languages inline and puts linked web contacts on a second line in every export template', async () => {
    seed();
    create('fact', { category: 'language', label: 'English', description: 'C1' });
    create('fact', { category: 'language', label: 'German', description: 'A2' });
    const app = await application();
    const revision = currentRevision(app.id);
    const linkedin = 'https://www.linkedin.com/in/alex-morgan/';
    const github = 'https://github.com/alexmorgan';
    revision.resume.contact = [
      'alex.morgan@example.com',
      '+49 123456789',
      'Berlin, Germany',
      linkedin,
      github,
    ];
    expect(documentText(revision)).toContain(`Berlin, Germany\n${linkedin} | ${github}`);
    expect(documentText(revision)).toContain('Languages\nEnglish: C1; German: A2');
    for (const template of templates) {
      revision.style = { ...styleSchema.parse({}), template: template.id };
      for (const document of ['cv', 'letter'] as const) {
        const rendered = await renderPdf(revision, document);
        const loading = getDocument({
          data: new Uint8Array(rendered.buffer),
          useSystemFonts: true,
        });
        const pdf = await loading.promise;
        const page = await pdf.getPage(1);
        const items = (await page.getTextContent()).items.filter((item) => 'str' in item);
        const email = items.find((i) => i.str.includes('alex.morgan@example.com'))!;
        const link = items.find((i) => i.str.includes(linkedin))!;
        const git = items.find((i) => i.str.includes(github))!;
        expect(email).toBeDefined();
        expect(link).toBeDefined();
        expect(git).toBeDefined();
        expect(email.transform[5]).toBeGreaterThan(link.transform[5]);
        expect(link.transform[5]).toBeCloseTo(git.transform[5], 1);
        expect(items.map((i) => i.str).join(' ')).not.toContain('/-');
        expect((await page.getAnnotations()).map((a) => a.url)).toEqual(
          expect.arrayContaining([linkedin, github]),
        );
        if (document === 'cv')
          expect(items.map((i) => i.str).join(' ')).toContain('English: C1; German: A2');
        await loading.destroy();
        const word = await mammoth.extractRawText({ buffer: await renderDocx(revision, document) });
        expect(word.value).toContain(`Berlin, Germany\n\n${linkedin}`);
        if (document === 'cv') expect(word.value).toContain('English: C1; German: A2');
      }
    }
  });
  it('renders all six templates as selectable PDFs and editable DOCX with matching content', async () => {
    seed();
    const app = await application();
    const revision = currentRevision(app.id);
    for (const template of templates) {
      revision.style = { ...styleSchema.parse({}), template: template.id };
      const cv = await renderPdf(revision);
      expect(cv.pages).toBeLessThanOrEqual(2);
      const text = await pdfText(cv.buffer);
      expect(text).toContain('Alex Morgan');
      expect(text).toContain('Nimbus Labs');
      expect(text.indexOf('Alex Morgan')).toBeLessThan(text.indexOf('Experience'));
      expect(text.indexOf('Experience')).toBeLessThan(text.indexOf('Nimbus Labs'));
      const word = await renderDocx(revision);
      const parsed = await mammoth.extractRawText({ buffer: word });
      expect(parsed.value).toContain('Nimbus Labs');
      expect(parsed.value).toContain('20%');
      const letter = await renderPdf(revision, 'letter');
      expect(letter.pages).toBe(1);
    }
  });
  it('exports machine-readable PDFs: embedded fonts, ToUnicode, tags, ASCII metadata', async () => {
    seed();
    const app = await application();
    const revision = currentRevision(app.id);
    revision.letter.subject = 'Application: Engineer — Platform / Security (w/m/d)';
    const inspect = async (buffer: Buffer) => {
      const pdf = await PDFDocument.load(buffer, { updateMetadata: false });
      const raw = buffer.toString('latin1');
      return {
        title: pdf.getTitle() || '',
        tagged: pdf.catalog.has(PDFName.of('StructTreeRoot')),
        embedded: /\/FontFile[23]?\b/.test(raw),
        base14: /\/BaseFont\s*\/(Helvetica|Times-Roman)\b/.test(raw),
      };
    };
    const { findChrome } = await import('../src/core/chrome-pdf');
    if (findChrome()) {
      for (const document of ['cv', 'letter'] as const) {
        const rendered = await renderPdf(revision, document);
        expect(rendered.engine).toBe('chrome');
        const s = await inspect(rendered.buffer);
        expect(s.tagged).toBe(true);
        expect(s.embedded).toBe(true);
        expect(s.base14).toBe(false);
        expect(s.title).toMatch(/^[\x20-\x7e]+$/);
      }
    }
    process.env.FOLIO_PDF_ENGINE = 'react-pdf';
    try {
      const fallback = await renderPdf(revision, 'letter');
      expect(fallback.engine).toBe('react-pdf');
      expect((await inspect(fallback.buffer)).title).toBe('Alex Morgan - Cover Letter');
    } finally {
      delete process.env.FOLIO_PDF_ENGINE;
    }
    const docx = await JSZip.loadAsync(await renderDocx(revision));
    const xml = await docx.file('word/document.xml')!.async('string');
    expect(xml).toContain('w:val="Heading1"');
    expect(xml).toContain('w:val="Heading2"');
  });
  it('reports overflow without deleting content and bundles correct documents', async () => {
    seed();
    const app = await application();
    let revision = currentRevision(app.id);
    const long = structuredClone(revision.resume);
    long.sections[0].entries[0].bullets = Array.from({ length: 80 }, (_, i) => ({
      id: `long-${i}`,
      text: `Achievement ${i}: Delivered a maintainable TypeScript interface with tests and documentation for colleagues.`,
      sourceFactIds: [],
      locked: false,
    }));
    revision = saveRevision(app.id, { expectedRevisionId: revision.id, resume: long });
    const rendered = await renderPdf(revision);
    expect(rendered.pages).toBeGreaterThan(2);
    expect(rendered.warnings.length).toBeGreaterThan(0);
    expect(await pdfText(rendered.buffer)).toContain('Achievement 79');
    approveRevision(app.id, revision.id);
    const files = await exportApplication(app.id, {
      formats: ['pdf', 'docx', 'txt'],
      combined: true,
      zip: true,
    });
    expect(files).toHaveLength(8);
    const { findChrome } = await import('../src/core/chrome-pdf');
    if (findChrome())
      for (const f of files.filter((f) => /_(CV|Cover_Letter)\.pdf$/.test(f.filename)))
        expect(f.engine).toBe('chrome');
    const zipped = files.find((f) => f.format === 'zip')!;
    const zip = await JSZip.loadAsync(await readFile(assetPath(zipped.relativePath)));
    expect(Object.keys(zip.files)).toHaveLength(7);
  });
  it('never falls back to react-pdf silently', async () => {
    seed();
    const app = await application();
    const revision = currentRevision(app.id);
    approveRevision(app.id, revision.id);
    const { closeChrome } = await import('../src/core/chrome-pdf');
    closeChrome();
    process.env.FOLIO_CHROME_PATH = '/usr/bin/false';
    try {
      const preview = await renderPdf(revision);
      expect(preview.engine).toBe('react-pdf');
      expect(preview.warnings.join('\n')).toMatch(/PDF ENGINE FALLBACK/);
      await expect(exportApplication(app.id)).rejects.toThrow(/Export refused/);
      expect(list('export').filter((e) => e.applicationId === app.id)).toHaveLength(0);
      process.env.FOLIO_PDF_ENGINE = 'react-pdf';
      const files = await exportApplication(app.id);
      expect(files.map((f) => f.engine)).toEqual(['react-pdf', 'react-pdf']);
    } finally {
      delete process.env.FOLIO_CHROME_PATH;
      delete process.env.FOLIO_PDF_ENGINE;
      closeChrome();
    }
  });
  it('backs up and restores records plus originals without credentials', async () => {
    seed();
    const app = await application();
    const revision = currentRevision(app.id);
    approveRevision(app.id, revision.id);
    const files = await exportApplication(app.id, { formats: ['txt'] });
    const imported = await importFile('sample.txt', Buffer.from('An original source document.'));
    process.env.OPENROUTER_API_KEY = 'secret-do-not-back-up';
    const bytes = await backup();
    delete process.env.OPENROUTER_API_KEY;
    const zip = await JSZip.loadAsync(bytes);
    expect(await zip.file('manifest.json')!.async('string')).not.toContain('secret-do-not-back-up');
    const profile = get('profile', 'me');
    update('profile', 'me', { ...profile, name: 'Changed' }, profile.version);
    await restore(bytes);
    expect(get('profile', 'me').name).toBe('Alex Morgan');
    expect(
      await readFile(assetPath(get('asset', imported.assetId).relativePath), 'utf8'),
    ).toContain('original source');
    expect(await readFile(assetPath(files[0].relativePath), 'utf8')).toContain('Nimbus Labs');
  });
  it('rejects backup path traversal before changing records', async () => {
    const zip = new JSZip();
    zip.file('manifest.json', JSON.stringify({ format: 'folio-backup', version: 1, records: [] }));
    zip.file('../escape.txt', 'bad');
    await expect(restore(await zip.generateAsync({ type: 'nodebuffer' }))).rejects.toThrow(
      /unsafe/,
    );
    expect(get('profile', 'me')).toBeDefined();
  });
});
describe('job fetching and CLI parity', () => {
  it('blocks local and private destinations including IPv6 and normalized URLs', async () => {
    for (const address of [
      '127.0.0.1',
      '10.0.0.1',
      '172.16.0.1',
      '192.168.1.1',
      '169.254.169.254',
      '::1',
      'fc00::1',
      'fe80::1',
      '::ffff:127.0.0.1',
      '::ffff:7f00:1',
    ])
      expect(isPublicAddress(address)).toBe(false);
    expect(isPublicAddress('8.8.8.8')).toBe(true);
    expect(isPublicAddress('2606:4700:4700::1111')).toBe(true);
    await expect(fetchPublicPage('http://127.0.0.1/job')).rejects.toThrow(/Private/);
    expect(normalizeUrl('https://example.com/jobs/123/?utm_source=test#top')).toBe(
      'https://example.com/jobs/123',
    );
  });
  it('detects duplicate URLs and company/title pairs', async () => {
    const first = await readJob({
      company: 'Acme',
      title: 'Engineer',
      description: 'A job description',
      url: 'https://example.com/jobs/1?utm_source=one',
    });
    const next = await readJob({
      company: 'Acme',
      title: 'Engineer',
      description: 'Another description',
      url: 'https://example.com/jobs/1?utm_source=two',
    });
    expect(next.duplicateIds).toContain(first.id);
  });
  it('reads and edits shared records from the CLI, with stable JSON stdout', async () => {
    seed();
    const app = await application();
    const result = spawnSync(
      process.execPath,
      ['--import', 'tsx', 'src/cli.ts', '--json', 'applications', 'show', app.id],
      {
        cwd: process.cwd(),
        env: { ...process.env, CV_BUILDER_DATA_DIR: directory },
        encoding: 'utf8',
      },
    );
    expect(result.status, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout).document.resume.name).toBe('Alex Morgan');
    const edit = spawnSync(
      process.execPath,
      ['--import', 'tsx', 'src/cli.ts', '--json', 'applications', 'status', app.id, 'Applied'],
      {
        cwd: process.cwd(),
        env: { ...process.env, CV_BUILDER_DATA_DIR: directory },
        encoding: 'utf8',
      },
    );
    expect(edit.status, edit.stderr).toBe(0);
    expect(get('application', app.id).status).toBe('Applied');
  });
});

describe('recovery and document provenance', () => {
  it('keeps confirmed answers reusable and application-only answers scoped', async () => {
    seed();
    const app = await application();
    let r = currentRevision(app.id);
    r = saveRevision(app.id, {
      expectedRevisionId: r.id,
      questions: [
        {
          id: 'q1',
          question: 'What project did you build?',
          requirement: 'React',
          answer: '',
          skipped: false,
        },
      ],
    });
    confirmAnswer(
      app.id,
      'q1',
      'A personal React project',
      {
        category: 'project',
        label: 'Personal task board',
        organization: '',
        location: '',
        startDate: '',
        endDate: '',
        description: 'Built a task board with React.',
        bullets: [],
        skills: ['React'],
        tags: [],
        scope: 'career',
        applicationId: '',
        confirmed: false,
        source: 'My answer',
      },
      'career',
      r.id,
    );
    const next = await application('Future company');
    expect(
      currentRevision(next.id)
        .resume.sections.flatMap((s) => s.entries)
        .some((e) => e.heading === 'Personal task board'),
    ).toBe(true);
    expect(
      get('revision', r.id)
        .resume.sections.flatMap((s) => s.entries)
        .some((e) => e.heading === 'Personal task board'),
    ).toBe(false);
    expect(list('fact').find((f) => f.label === 'Personal task board')?.confirmed).toBe(true);
  });
  it('finishes another batch job after a provider failure, then retries only the failed job', async () => {
    seed();
    const batch = await createBatch(
      'Two jobs',
      [
        { company: 'Failure Co', title: 'Engineer', description: 'React experience required.' },
        { company: 'Success Co', title: 'Engineer', description: 'React experience required.' },
      ],
      true,
    );
    const fail = () => {
      throw new Error('Temporary provider failure');
    };
    vi.mocked(generate).mockImplementation(async (options: any) => {
      if (options.input.job.company === 'Failure Co') return fail();
      return {
        data: options.task.startsWith('Audit') ? { issues: [] } : options.input.existingDraft,
        provider: 'codex',
        model: 'fixture',
        usage: {},
      } as any;
    });
    await runWorker({ once: true });
    await runWorker({ once: true });
    const runs = list('run');
    expect(runs.filter((r) => r.status === 'failed')).toHaveLength(1);
    expect(runs.filter((r) => r.status === 'completed')).toHaveLength(1);
    const completed = runs.find((r) => r.status === 'completed')!;
    const completedRevision = currentRevision(completed.applicationId).id;
    vi.mocked(generate).mockImplementation(
      async (options: any) =>
        ({
          data: options.task.startsWith('Audit') ? { issues: [] } : options.input.existingDraft,
          provider: 'codex',
          model: 'fixture',
          usage: {},
        }) as any,
    );
    controlRun(runs.find((r) => r.status === 'failed')!.id, 'retry');
    await runWorker({ once: true });
    expect(list('run').every((r) => r.status === 'completed')).toBe(true);
    expect(currentRevision(completed.applicationId).id).toBe(completedRevision);
    expect(batch.applicationIds).toHaveLength(2);
  });
  it('restores the original fact snapshot and does not recreate deleted bases', async () => {
    const fact = seed();
    const app = await application();
    const original = currentRevision(app.id);
    const extra = create('fact', { category: 'project', label: 'New project' });
    const next = structuredClone(original.resume);
    next.summaryFactIds.push(extra.id);
    next.summary = 'New project included.';
    const edited = saveRevision(app.id, { expectedRevisionId: original.id, resume: next });
    expect(edited.sourceSnapshot.facts.some((f) => f.id === extra.id)).toBe(true);
    const restored = restoreRevision(app.id, original.id, edited.id);
    expect(restored.sourceSnapshot).toEqual(original.sourceSnapshot);
    await dispatch('delete', { kind: 'base', id: 'ai', version: get('base', 'ai').version });
    initialize();
    expect(list('base').some((b) => b.id === 'ai')).toBe(false);
    expect(fact.id).toBeTruthy();
  });
  it('retains immutable job originals and export filenames after job edits', async () => {
    seed();
    const app = await application();
    const original = currentRevision(app.id),
      job = get('job', app.jobId);
    await dispatch('save', {
      kind: 'job',
      id: job.id,
      version: job.version,
      data: { ...job, company: 'Edited company', description: 'Revised working description' },
    });
    expect(get('job', job.id).originalDescription).toBe(job.description);
    approveRevision(app.id, original.id);
    const files = await exportApplication(app.id, { formats: ['txt'] });
    expect(files.every((f) => f.filename.includes('Acme_Systems'))).toBe(true);
    expect(await readFile(assetPath(files[1].relativePath), 'utf8')).toContain('alex@example.com');
  });
  it('keeps every line in bounds across long CVs and oversized bullets in all six templates', async () => {
    seed();
    const app = await application();
    const r = currentRevision(app.id);
    r.resume.sections[0].entries[0].bullets = Array.from({ length: 35 }, (_, i) => ({
      id: `item-${i}`,
      text: `Item ${i}. ${'Built useful TypeScript interfaces and documented the behavior. '.repeat(i === 0 ? 100 : 2)}END-${i}`,
      sourceFactIds: [],
      locked: false,
    }));
    for (const template of templates) {
      r.style = { ...r.style, template: template.id };
      const result = await renderPdf(r);
      const loading = getDocument({ data: new Uint8Array(result.buffer) });
      const pdf = await loading.promise;
      let text = '';
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i),
          view = page.getViewport({ scale: 1 });
        for (const item of (await page.getTextContent()).items)
          if ('str' in item && item.str.trim()) {
            text += item.str + ' ';
            expect(item.transform[4]).toBeGreaterThanOrEqual(20);
            expect(item.transform[5]).toBeGreaterThanOrEqual(20);
            expect(item.transform[5]).toBeLessThan(view.height - 15);
            expect(item.transform[4] + item.width).toBeLessThanOrEqual(view.width - 15);
          }
      }
      expect(text).toContain('END-0');
      expect(text).toContain('END-34');
      expect(result.pages).toBeGreaterThan(2);
      await loading.destroy();
    }
  });
});

describe('browser state and import formats', () => {
  it('loads history only for the requested application and preserves full CLI state', async () => {
    seed();
    const a = await application(),
      b = await application('Second company');
    const { state } = await import('../src/core/service');
    expect(state({}).revisions).toHaveLength(0);
    expect(state({}).jobs.every((j) => !j.description)).toBe(true);
    const detail = state({ applicationId: a.id });
    expect(detail.revisions.every((r) => r.applicationId === a.id)).toBe(true);
    expect(detail.jobs.find((j) => j.id === a.jobId)?.description).toContain('TypeScript');
    expect(detail.jobs.find((j) => j.id === b.jobId)?.description).toBe('');
    expect(state().revisions).toHaveLength(2);
  });
  it('extracts PDF and DOCX content and identifies scanned or empty PDFs', async () => {
    seed();
    const app = await application(),
      r = currentRevision(app.id);
    const pdf = await importFile('cv.pdf', (await renderPdf(r)).buffer);
    const docx = await importFile('cv.docx', await renderDocx(r));
    expect(pdf.text).toContain('Nimbus Labs');
    expect(docx.text).toContain('Nimbus Labs');
    const empty = await PDFDocument.create();
    empty.addPage();
    const scan = await importFile('scan.pdf', Buffer.from(await empty.save()));
    expect(scan.warnings[0]).toContain('scanned PDF');
    expect(await readFile(assetPath(get('asset', scan.assetId).relativePath))).toBeTruthy();
  });
});
