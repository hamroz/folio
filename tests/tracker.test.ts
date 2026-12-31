import { beforeEach, afterEach, describe, it, expect } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { initialize, get, create, closeStore } from '../src/core/store';
import { createApplication } from '../src/core/applications';
import { readJob } from '../src/core/intake';
import { dispatch } from '../src/core/service';
import { trackerRows, sentOn, linkedInSentOn } from '../src/core/tracker';

let directory: string;
beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), 'folio-tracker-'));
  process.env.CV_BUILDER_DATA_DIR = directory;
  initialize();
});
afterEach(async () => {
  closeStore();
  delete process.env.CV_BUILDER_DATA_DIR;
  await rm(directory, { recursive: true, force: true });
});

async function application() {
  const job = await readJob({
    title: 'Backend Engineer',
    company: 'Acme',
    url: 'https://example.com/jobs/1',
    description: 'Build APIs. Requirements: TypeScript experience and REST design.',
  });
  return createApplication(job.id, 'full-stack');
}

it('records each status change once, with when it happened', async () => {
  const app = await application();
  await dispatch('application.status', { id: app.id, status: 'Applied' });
  await dispatch('application.status', { id: app.id, status: 'Applied' });
  await dispatch('application.status', { id: app.id, status: 'Interview' });
  const history = get('application', app.id).statusHistory;
  expect(history.map((h) => h.status)).toEqual(['Applied', 'Interview']);
  expect(Date.parse(history[0].at)).not.toBeNaN();
  await expect(dispatch('application.status', { id: app.id, status: 'Ghosted' })).rejects.toThrow();
});

it('keeps history when the status changes through a regular save', async () => {
  const app = await application();
  const current = get('application', app.id);
  await dispatch('save', {
    kind: 'application',
    id: app.id,
    version: current.version,
    data: { ...current, status: 'Rejected', statusHistory: [] },
  });
  expect(get('application', app.id).statusHistory.map((h) => h.status)).toEqual(['Rejected']);
});

it('lists applications with posting link, applied date and the latest exported PDFs', async () => {
  const app = await application();
  const revisionId = get('application', app.id).currentRevisionId;
  const file = (filename: string) =>
    create('export', {
      applicationId: app.id,
      revisionId,
      filename,
      relativePath: `exports/${app.id}/${filename}`,
      format: 'pdf',
      warnings: [],
    });
  file('Alex_Acme_CV.pdf');
  const letter = file('Alex_Acme_Cover_Letter.pdf');
  await dispatch('application.status', { id: app.id, status: 'Applied' });
  await dispatch('application.notes', { id: app.id, notes: 'Recruiter: Sam' });
  const [row] = trackerRows();
  expect(row).toMatchObject({
    company: 'Acme',
    title: 'Backend Engineer',
    url: 'https://example.com/jobs/1',
    status: 'Applied',
    notes: 'Recruiter: Sam',
  });
  expect(row.appliedAt).toBeTruthy();
  expect(row.cv?.filename).toBe('Alex_Acme_CV.pdf');
  expect(row.letter?.id).toBe(letter.id);
});

describe('sentOn', () => {
  const at = (local: string) => new Date(local).toISOString(); // local-time string → ISO
  it('counts Applied transitions by local date, once per application', () => {
    const apps = [
      {
        id: 'a',
        statusHistory: [
          { status: 'Applied', at: at('2026-11-09T09:00') },
          { status: 'Rejected', at: at('2026-11-09T15:00') },
        ],
      },
      {
        id: 'b',
        statusHistory: [
          { status: 'Applied', at: at('2026-11-09T10:00') },
          { status: 'Ready', at: at('2026-11-09T10:05') },
          { status: 'Applied', at: at('2026-11-09T10:10') },
        ],
      },
      { id: 'c', statusHistory: [{ status: 'Applied', at: at('2026-11-08T23:30') }] },
      { id: 'd', statusHistory: undefined },
      { id: 'e', statusHistory: [{ status: 'Ready', at: at('2026-11-09T11:00') }] },
    ];
    expect(sentOn(apps as any, '2026-11-09')).toBe(2);
    expect(sentOn(apps as any, '2026-11-08')).toBe(1);
  });
});

describe('sentOn time zones and LinkedIn count', () => {
  const tz = process.env.TZ;
  beforeEach(() => {
    process.env.TZ = 'Europe/Berlin';
  });
  afterEach(() => {
    if (tz === undefined) delete process.env.TZ;
    else process.env.TZ = tz;
  });
  it('counts by local date, not the UTC date', () => {
    // 23:30Z on the 8th is 00:30 on the 9th in Berlin.
    const apps = [
      { id: 'f', statusHistory: [{ status: 'Applied', at: '2026-11-08T23:30:00.000Z' }] },
    ];
    expect(sentOn(apps as any, '2026-11-09')).toBe(1);
    expect(sentOn(apps as any, '2026-11-08')).toBe(0);
  });
  it('counts LinkedIn Easy Apply submissions from the notes', () => {
    const applied = [{ status: 'Applied', at: '2026-11-09T09:00:00.000Z' }];
    const apps = [
      {
        id: 'a',
        notes: 'daily-apply 2026-11-09 · found via LinkedIn · LinkedIn Easy Apply · submitted',
        statusHistory: applied,
      },
      {
        id: 'b',
        notes: 'daily-apply 2026-11-09 · found via LinkedIn · Ashby · submitted',
        statusHistory: applied,
      },
      { id: 'c', notes: 'auto-apply · linkedin easy apply · submitted', statusHistory: applied },
      {
        id: 'd',
        notes: 'LinkedIn Easy Apply · packet',
        statusHistory: [{ status: 'Ready', at: '2026-11-09T09:00:00.000Z' }],
      },
    ];
    expect(linkedInSentOn(apps as any, '2026-11-09')).toBe(2);
  });
});
