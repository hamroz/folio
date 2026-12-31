// Opt-in integration check: uses Codex quota and fictional data in a temporary directory.
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { initialize, get, update, create, closeStore } from '../src/core/store';
import {
  createApplication,
  currentRevision,
  enqueue,
  saveRevision,
} from '../src/core/applications';
import { runWorker } from '../src/core/queue';

const directory = await mkdtemp(path.join(tmpdir(), 'folio-live-refinement-'));
process.env.CV_BUILDER_DATA_DIR = directory;
initialize();
const settings = get('settings', 'local');
update(
  'settings',
  'local',
  {
    ...settings,
    provider: 'codex',
    codexModel: process.env.FOLIO_TEST_MODEL || 'gpt-5.6-sol',
  },
  settings.version,
);
const profile = get('profile', 'me');
update(
  'profile',
  'me',
  {
    ...profile,
    name: 'Alex Morgan',
    email: 'alex@example.com',
    location: 'Berlin',
    links: ['https://example.com/alex'],
  },
  profile.version,
);
const work = create('fact', {
  category: 'employment',
  label: 'Software Developer',
  organization: 'Example Systems',
  startDate: '2022-01',
  endDate: '2025-08',
  description: 'Built internal TypeScript APIs and React interfaces for a logistics team.',
  bullets: ['Wrote API integration tests.', 'Documented backend integrations.'],
  skills: ['TypeScript', 'React'],
});
create('fact', { category: 'language', label: 'English', description: 'C1' });
create('fact', { category: 'language', label: 'German', description: 'A2' });
create('fact', {
  category: 'education',
  label: 'BSc in Computer Science',
  organization: 'Example University',
});
create('fact', {
  category: 'certification',
  label: 'Example Web Certificate',
  organization: 'Example Institute',
});
const job = create('job', {
  title: 'Platform Developer',
  company: 'Example Hiring',
  description:
    'Fictional test posting: build TypeScript APIs and React interfaces. Write integration tests and document APIs. Container deployment experience is helpful. German C1 required.',
  requirements: [
    'TypeScript APIs',
    'React',
    'Integration tests',
    'Container deployment',
    'German C1',
  ],
});
const app = createApplication(job.id, 'full-stack');
const initial = currentRevision(app.id);
const letter = structuredClone(initial.letter);
letter.paragraphs.push({
  id: 'work-paragraph',
  text: 'At Example Systems, I built internal TypeScript APIs and React interfaces for a logistics team. I wrote API integration tests and documented backend integrations.',
  sourceFactIds: [work.id],
  locked: false,
});
saveRevision(app.id, {
  expectedRevisionId: initial.id,
  resume: {
    ...initial.resume,
    summary:
      'I am a software developer with experience working on internal TypeScript APIs and React interfaces for a logistics team. I also wrote API integration tests and documented backend integrations.',
  },
  letter,
});
console.log(JSON.stringify({ directory, applicationId: app.id }));
try {
  for (const [operation, document, instruction] of [
    ['edit', 'cv', 'Shorten the summary to one concise sentence.'],
    [
      'edit',
      'letter',
      'Make the opening more direct and combine the body into two concise paragraphs.',
    ],
    ['boost', 'cv', ''],
  ] as const) {
    const previous = currentRevision(app.id);
    const run = enqueue(app.id, {
      operation,
      document,
      instruction,
      expectedRevisionId: previous.id,
    });
    console.log(JSON.stringify({ step: 'queued', operation, document, runId: run.id }));
    await runWorker({ once: true });
    const result = get('run', run.id);
    console.log(
      JSON.stringify({
        step: 'finished',
        operation,
        document,
        status: result.status,
        error: result.error,
        model: result.model,
      }),
    );
    assert.equal(result.status, 'completed', result.error);
    const next = currentRevision(app.id);
    assert.notEqual(next.id, previous.id);
    if (operation === 'edit') {
      if (document === 'cv') {
        assert.deepEqual(next.letter, previous.letter);
        assert.notEqual(next.resume.summary, previous.resume.summary);
      } else {
        assert.deepEqual(next.resume, previous.resume);
        assert.notDeepEqual(next.letter.paragraphs, previous.letter.paragraphs);
      }
    } else {
      assert.deepEqual(next.resume.contact, previous.resume.contact);
      assert.equal(next.resume.name, previous.resume.name);
      for (const id of ['education', 'certification', 'language'])
        assert.deepEqual(
          next.resume.sections.find((s) => s.id === id),
          previous.resume.sections.find((s) => s.id === id),
        );
      for (const suggestion of next.boostSuggestions) {
        assert.equal(suggestion.fact.confirmed, false);
        assert.equal(suggestion.fact.scope, 'application');
        assert.ok(
          !JSON.stringify({ resume: next.resume, letter: next.letter }).includes(
            suggestion.fact.label,
          ),
        );
      }
      console.log(
        JSON.stringify({ suggestions: next.boostSuggestions.length, checks: next.checks }),
      );
    }
  }
  console.log('Live document editing and Boost checks passed.');
} finally {
  closeStore();
}
