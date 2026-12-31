import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { initialize, closeStore, get, list, create, update } from '../src/core/store';
import {
  createApplication,
  currentRevision,
  enqueue,
  executeRun,
  saveRevision,
  resolveBoostSuggestion,
  documentText,
} from '../src/core/applications';
import { factSchema, type Revision } from '../src/core/models';
import { generate } from '../src/core/providers';
import { dispatch } from '../src/core/service';
import { ensureWorker } from '../src/core/queue';

vi.mock('../src/core/providers', () => ({
  generate: vi.fn(),
  providerStatus: vi.fn(),
  openRouterModels: vi.fn(),
}));
vi.mock('../src/core/queue', () => ({
  ensureWorker: vi.fn(),
  workerStatus: vi.fn(() => ({ running: false })),
  recoverInterruptedRuns: vi.fn(),
}));
let directory: string;
beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), 'folio-refine-'));
  process.env.CV_BUILDER_DATA_DIR = directory;
  initialize();
  vi.mocked(generate).mockReset();
  vi.mocked(ensureWorker).mockClear();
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
      email: 'alex@example.com',
      phone: '+49 123',
      location: 'Berlin',
      links: ['https://example.com/alex'],
    },
    profile.version,
  );
  const work = create('fact', {
    category: 'employment',
    label: 'Developer',
    organization: 'Example Systems',
    description: 'Built internal APIs with TypeScript.',
    bullets: ['Documented API behavior.'],
  });
  const german = create('fact', { category: 'language', label: 'German', description: 'A2' });
  const education = create('fact', {
    category: 'education',
    label: 'BSc in Computer Science',
    organization: 'Example University',
  });
  const certification = create('fact', {
    category: 'certification',
    label: 'Example Certificate',
    organization: 'Example Institute',
  });
  const job = create('job', {
    title: 'Platform Developer',
    company: 'Example Hiring',
    description:
      'Build TypeScript APIs. Container deployment experience helpful. German C1 required.',
    requirements: ['TypeScript APIs', 'Containers', 'German C1'],
  });
  const app = createApplication(job.id, 'full-stack');
  const initial = currentRevision(app.id);
  const letter = structuredClone(initial.letter);
  letter.paragraphs.push({
    id: 'education-paragraph',
    text: 'I hold a BSc in Computer Science.',
    sourceFactIds: [education.id],
    locked: false,
  });
  letter.paragraphs.push({
    id: 'locked-paragraph',
    text: 'I enjoy making internal tools easier to use.',
    sourceFactIds: [],
    locked: true,
  });
  const revision = saveRevision(app.id, { expectedRevisionId: initial.id, letter });
  return { app: get('application', app.id), revision, work, german, education, certification };
}
function runFor(appId: string, operation: 'edit' | 'boost', document: 'cv' | 'letter' = 'cv') {
  const run = enqueue(appId, {
    operation,
    document,
    instruction: operation === 'edit' ? 'Make this more direct.' : '',
  });
  return update('run', run.id, { ...run, status: 'running' }, run.version);
}
const suggestion = () => ({
  requirement: 'Containers',
  rationale: 'A personal project could demonstrate deployment practice.',
  fact: factSchema.parse({
    category: 'project',
    label: 'Containerized API lab',
    description: 'Built a small containerized API lab.',
    bullets: ['Documented the deployment process.'],
  }),
  letterText: 'I built and documented a containerized API lab.',
});
function provider(data: unknown, issues: { targetId: string; reason: string }[] = []) {
  vi.mocked(generate).mockImplementation(
    async (options: any) =>
      ({
        data: options.task.startsWith('Audit')
          ? { issues, editorialRemovals: [] }
          : structuredClone(data),
        provider: 'codex',
        model: 'fixture',
        usage: {},
      }) as any,
  );
}

it.each(['cv', 'letter'] as const)(
  'edits only the %s, including when the model/audit attempts to change the other document',
  async (document) => {
    const { app, revision } = seed();
    const candidate = structuredClone(revision);
    candidate.resume.summary = 'Built TypeScript APIs and documented their behavior.';
    candidate.letter.paragraphs[0].text = 'I am interested in building useful platform APIs.';
    candidate.letter.paragraphs.find((p) => p.id === 'locked-paragraph')!.text = 'Overwritten lock';
    candidate.coverage = [];
    candidate.questions = [];
    const other = document === 'cv' ? 'education-paragraph' : 'resume.summary';
    provider(candidate, [
      { targetId: other, reason: 'Attempted change outside the selected document.' },
    ]);
    const run = runFor(app.id, 'edit', document);
    const result = await executeRun(run.id);
    if (document === 'cv') {
      expect(result.letter).toEqual(revision.letter);
      expect(result.resume.summary).toBe(candidate.resume.summary);
    } else {
      expect(result.resume).toEqual(revision.resume);
      expect(result.letter.paragraphs[0].text).toBe(candidate.letter.paragraphs[0].text);
      expect(result.letter.paragraphs.find((p) => p.id === 'locked-paragraph')!.text).toBe(
        'I enjoy making internal tools easier to use.',
      );
    }
    expect(result.coverage).toEqual(revision.coverage);
    expect(get('run', run.id)).toMatchObject({
      operation: 'edit',
      document,
      status: 'completed',
      instruction: 'Make this more direct.',
    });
    expect(result.reason).toContain('AI edit');
  },
);

it('boosts both documents while preserving protected data and keeping hypothetical suggestions out of their content', async () => {
  const { app, revision, work, german } = seed();
  const beforeFacts = list('fact');
  const beforeBases = list('base');
  const candidate = structuredClone(revision);
  candidate.resume.name = 'Invented identity';
  candidate.resume.contact = ['wrong@example.com'];
  candidate.resume.photoAssetId = 'fake-photo';
  candidate.resume.summary = 'Built internal APIs using TypeScript.';
  candidate.resume.sections.find((s) => s.id === 'employment')!.entries[0].text =
    'Built and documented internal TypeScript APIs.';
  for (const section of candidate.resume.sections.filter((s) =>
    ['education', 'certification', 'language'].includes(s.id),
  )) {
    section.title = 'Changed';
    for (const entry of section.entries) {
      entry.heading = 'Invented title';
      entry.text = 'C2';
      entry.sourceFactIds = [];
    }
  }
  candidate.resume.sections.push({
    id: 'new-education',
    title: 'Education',
    entries: [
      {
        ...candidate.resume.sections[0].entries[0],
        id: 'fake-degree',
        heading: 'Doctorate',
        sourceFactIds: [work.id],
      },
    ],
  });
  candidate.letter.paragraphs[0].text =
    'My API development experience is relevant to this position.';
  candidate.letter.paragraphs.find((p) => p.id === 'education-paragraph')!.text =
    'I hold a doctorate.';
  candidate.letter.paragraphs.find((p) => p.id === 'education-paragraph')!.sourceFactIds = [];
  candidate.letter.paragraphs.push({
    id: 'invented-language',
    text: 'My German is C2.',
    sourceFactIds: [german.id],
    locked: false,
  });
  provider({ ...candidate, boostSuggestions: [suggestion()] });
  const result = await executeRun(runFor(app.id, 'boost').id);
  for (const category of ['education', 'certification', 'language'])
    expect(result.resume.sections.find((s) => s.id === category)).toEqual(
      revision.resume.sections.find((s) => s.id === category),
    );
  expect(result.resume.sections.some((s) => s.id === 'new-education')).toBe(false);
  expect(result.resume).toMatchObject({
    name: revision.resume.name,
    contact: revision.resume.contact,
    photoAssetId: revision.resume.photoAssetId,
  });
  expect(result.letter.paragraphs.find((p) => p.id === 'education-paragraph')).toEqual(
    revision.letter.paragraphs.find((p) => p.id === 'education-paragraph'),
  );
  expect(result.letter.paragraphs.some((p) => p.id === 'invented-language')).toBe(false);
  expect(result.letter.paragraphs[0].text).toBe(candidate.letter.paragraphs[0].text);
  expect(result.boostSuggestions).toHaveLength(1);
  expect(result.boostSuggestions[0].fact).toMatchObject({
    confirmed: false,
    scope: 'application',
    applicationId: app.id,
  });
  expect(documentText(result)).not.toContain('Containerized API lab');
  expect(documentText(result, 'letter')).not.toContain('containerized API lab');
  expect(list('fact')).toEqual(beforeFacts);
  expect(list('base')).toEqual(beforeBases);
});

async function boosted() {
  const fixture = seed();
  provider({ ...fixture.revision, boostSuggestions: [suggestion()] });
  const revision = await executeRun(runFor(fixture.app.id, 'boost').id);
  return { ...fixture, revision };
}
it('adds reviewed suggestions only to this application with reusable provenance and unchanged protected sections', async () => {
  const { app, revision } = await boosted();
  const proposed = revision.boostSuggestions[0];
  const bases = list('base');
  const result = resolveBoostSuggestion(app.id, {
    expectedRevisionId: revision.id,
    suggestionId: proposed.id,
    action: 'include',
    fact: { ...proposed.fact, description: 'Built a Docker API lab and wrote deployment notes.' },
    letterText: proposed.letterText,
  });
  expect(result.boostSuggestions).toEqual([]);
  const fact = list('fact').find((f) => f.label === 'Containerized API lab')!;
  expect(fact).toMatchObject({ scope: 'application', applicationId: app.id, confirmed: true });
  expect(result.sourceSnapshot.facts.some((f) => f.id === fact.id)).toBe(true);
  expect(result.resume.sections.find((s) => s.id === 'project')!.entries[0].sourceFactIds).toEqual([
    fact.id,
  ]);
  expect(result.letter.paragraphs.at(-1)!.sourceFactIds).toEqual([fact.id]);
  expect(list('base')).toEqual(bases);
  expect(get('revision', revision.id).boostSuggestions).toHaveLength(1);
  for (const section of revision.resume.sections.filter((s) =>
    ['language', 'education', 'certification'].includes(s.id),
  ))
    expect(result.resume.sections.find((s) => s.id === section.id)).toEqual(section);
});
it('rejects stale suggestion reviews and protected categories transactionally, and dismisses without creating facts', async () => {
  const { app, revision } = await boosted();
  const proposed = revision.boostSuggestions[0];
  const count = list('fact').length;
  expect(() =>
    resolveBoostSuggestion(app.id, {
      expectedRevisionId: 'stale',
      suggestionId: proposed.id,
      action: 'include',
      fact: proposed.fact,
    }),
  ).toThrow('changed');
  expect(() =>
    resolveBoostSuggestion(app.id, {
      expectedRevisionId: revision.id,
      suggestionId: proposed.id,
      action: 'include',
      fact: { ...proposed.fact, category: 'education' },
    }),
  ).toThrow();
  expect(list('fact')).toHaveLength(count);
  expect(currentRevision(app.id).id).toBe(revision.id);
  const result = resolveBoostSuggestion(app.id, {
    expectedRevisionId: revision.id,
    suggestionId: proposed.id,
    action: 'dismiss',
  });
  expect(result.boostSuggestions).toHaveLength(0);
  expect(result.resume).toEqual(revision.resume);
  expect(result.letter).toEqual(revision.letter);
  expect(list('fact')).toHaveLength(count);
});
it('retains a completed boost in history when manual editing advances the current revision', async () => {
  const { app, revision } = seed();
  const run = runFor(app.id, 'boost');
  vi.mocked(generate).mockImplementation(async (options: any) => {
    if (options.task.startsWith('Audit'))
      return {
        data: { issues: [], editorialRemovals: [] },
        provider: 'codex',
        model: 'fixture',
        usage: {},
      } as any;
    saveRevision(app.id, {
      expectedRevisionId: revision.id,
      resume: { ...revision.resume, summary: 'A newer manual edit.' },
    });
    return {
      data: { ...revision, boostSuggestions: [suggestion()] },
      provider: 'codex',
      model: 'fixture',
      usage: {},
    } as any;
  });
  const result = await executeRun(run.id);
  expect(currentRevision(app.id).resume.summary).toBe('A newer manual edit.');
  expect(result.boostSuggestions).toHaveLength(1);
  expect(get('run', run.id).stage).toContain('history');
});
it('exposes explicit operations through the shared dispatcher and rejects empty or stale editing requests before queuing', async () => {
  const { app, revision } = seed();
  await expect(
    dispatch('application.generate', {
      id: app.id,
      operation: 'edit',
      document: 'letter',
      instruction: ' ',
    }),
  ).rejects.toThrow('Describe');
  await expect(
    dispatch('application.generate', {
      id: app.id,
      operation: 'edit',
      instruction: 'Shorten',
      expectedRevisionId: 'old',
    }),
  ).rejects.toThrow('changed');
  expect(list('run')).toHaveLength(0);
  expect(ensureWorker).not.toHaveBeenCalled();
  const run = await dispatch('application.generate', {
    id: app.id,
    operation: 'edit',
    document: 'letter',
    instruction: 'Shorten the opening.',
    expectedRevisionId: revision.id,
  });
  expect(run).toMatchObject({ operation: 'edit', document: 'letter', status: 'queued' });
  expect(ensureWorker).toHaveBeenCalledOnce();
});
