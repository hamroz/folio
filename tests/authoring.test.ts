import { beforeEach, afterEach, it, expect } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { initialize, get, create, update, closeStore } from '../src/core/store';
import { createApplication, currentRevision } from '../src/core/applications';
import { readJob } from '../src/core/intake';
import { writeApplication, lintCopy } from '../src/core/authoring';
import { formatPeriod } from '../src/core/presentation';

let directory: string;
beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), 'folio-authoring-'));
  process.env.CV_BUILDER_DATA_DIR = directory;
  initialize();
});
afterEach(async () => {
  closeStore();
  delete process.env.CV_BUILDER_DATA_DIR;
  await rm(directory, { recursive: true, force: true });
});

async function setup() {
  const profile = get('profile', 'me');
  update('profile', 'me', { ...profile, name: 'Alex Morgan' }, profile.version);
  const fact = create('fact', {
    category: 'employment',
    label: 'Software Engineer',
    organization: 'Nimbus Labs',
    location: 'Remote',
    startDate: '2021-06',
    endDate: '2024-09',
    description: 'Built internal software.',
    bullets: ['Built a TypeScript dashboard.'],
    skills: ['TypeScript'],
    source: 'Test fixture',
  });
  const language = create('fact', {
    category: 'language',
    label: 'German',
    organization: '',
    location: '',
    startDate: '',
    endDate: '',
    description: 'A2',
    bullets: [],
    skills: [],
    source: 'Test fixture',
  });
  const job = await readJob({
    title: 'Backend Engineer',
    company: 'Acme',
    description: 'Build APIs. Requirements: TypeScript experience.',
  });
  return { fact, language, app: createApplication(job.id, 'full-stack') };
}

function documents(
  factId: string,
  overrides: { bullet?: string; paragraph?: string } = {},
  languageId?: string,
) {
  return {
    resume: {
      name: 'Alex Morgan',
      headline: 'Backend Engineer',
      summary: 'Engineer building internal APIs and dashboards.',
      summaryLocked: false,
      summaryFactIds: [factId],
      contact: ['alex@example.com'],
      photoAssetId: '',
      sections: [
        {
          id: 'employment',
          title: 'Experience',
          entries: [
            {
              id: factId,
              heading: 'Senior Staff Engineer',
              subheading: 'Somewhere Else',
              meta: '2019 – 2025',
              text: '',
              sourceFactIds: [factId],
              locked: false,
              bullets: [
                {
                  id: 'b1',
                  text: overrides.bullet ?? 'Built a TypeScript dashboard for internal teams.',
                  sourceFactIds: [factId],
                  locked: false,
                },
              ],
            },
          ],
        },
        ...(languageId
          ? [
              {
                id: 'language',
                title: 'Languages',
                entries: [
                  {
                    id: languageId,
                    heading: '',
                    subheading: '',
                    meta: '',
                    text: 'A2',
                    sourceFactIds: [languageId],
                    locked: false,
                    bullets: [],
                  },
                ],
              },
            ]
          : []),
      ],
    },
    letter: {
      recipient: 'Acme',
      subject: 'Backend Engineer',
      date: '29 September 2026',
      greeting: 'Dear Hiring Team,',
      paragraphs: [
        {
          id: 'p1',
          text:
            overrides.paragraph ?? 'Your API platform work matches what I built at Nimbus Labs.',
          sourceFactIds: [factId],
          locked: false,
        },
      ],
      signoff: 'Kind regards,',
      name: 'Alex Morgan',
    },
  };
}

it('formats stored dates for documents', () => {
  expect(formatPeriod('2024-06', 'Present')).toBe('Jun 2024 – Present');
  expect(formatPeriod('2025-03-05', '2025-09-11')).toBe('Mar 2025 – Sep 2025');
  expect(formatPeriod('Summer 2021', '')).toBe('Summer 2021');
});

it('saves a written document and pins employment titles, employers and dates', async () => {
  const { fact, language, app } = await setup();
  const result = await writeApplication(app.id, documents(fact.id, {}, language.id));
  // A blank language heading is restored from the fact, never rendered as ": A2".
  expect(result.revision.resume.sections[1].entries[0].heading).toBe('German');
  const entry = result.revision.resume.sections[0].entries[0];
  expect(entry.heading).toBe('Software Engineer');
  expect(entry.subheading).toBe('Nimbus Labs');
  expect(entry.meta).toBe('Remote · Jun 2021 – Sep 2024');
  expect(result.pages).toEqual({ cv: 1, letter: 1 });
  expect(currentRevision(app.id).id).toBe(result.revision.id);
});

it('rejects unsourced or unknown claims without saving', async () => {
  const { fact, app } = await setup();
  const before = currentRevision(app.id).id;
  const doc = documents(fact.id);
  doc.resume.sections[0].entries[0].bullets[0].sourceFactIds = [];
  await expect(writeApplication(app.id, doc)).rejects.toThrow(/no source fact/);
  const unknown = documents(fact.id);
  unknown.letter.paragraphs[0].sourceFactIds = ['invented'];
  await expect(writeApplication(app.id, unknown)).rejects.toThrow(/unknown fact invented/);
  expect(currentRevision(app.id).id).toBe(before);
});

it('rejects generic or machine-sounding phrasing', async () => {
  const { fact, app } = await setup();
  await expect(
    writeApplication(
      app.id,
      documents(fact.id, { paragraph: 'I am writing to apply for the Backend Engineer role.' }),
    ),
  ).rejects.toThrow(/generic opener/);
  const issues = lintCopy(
    documents(fact.id, { bullet: 'Leveraged cutting-edge tools in a fast-paced environment.' }),
  );
  expect(issues.join('\n')).toMatch(/leverag/i);
  expect(issues.join('\n')).toMatch(/cutting-edge/i);
  expect(issues.join('\n')).toMatch(/fast-paced/i);
});
