// Opt-in integration check. Uses your Codex subscription with fictional data in a temporary directory.
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { initialize, get, update, create, list } from '../src/core/store';
import { readJob } from '../src/core/intake';
import { createApplication, enqueue } from '../src/core/applications';
import { runWorker } from '../src/core/queue';
const directory = await mkdtemp(path.join(tmpdir(), 'folio-live-check-'));
process.env.CV_BUILDER_DATA_DIR = directory;
initialize();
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
  },
  profile.version,
);
create('fact', {
  category: 'employment',
  label: 'Software Engineer',
  organization: 'Nimbus Labs',
  startDate: '2022-01',
  endDate: 'Present',
  description: 'Developed internal web applications for a logistics team.',
  bullets: [
    'Built React and TypeScript interfaces.',
    'Wrote automated tests and documented backend integrations.',
  ],
  skills: ['React', 'TypeScript', 'Node.js'],
  tags: ['full-stack'],
});
const job = await readJob({
  title: 'Full-stack Engineer',
  company: 'Example Hiring Company',
  description:
    'This is a fictional test posting. We need a Full-stack Engineer to build React and TypeScript applications with Node.js APIs. Requirements: experience writing automated tests, collaborating with colleagues, and using Kubernetes in production. English communication required. Submit a CV and cover letter.',
});
const app = createApplication(job.id, 'full-stack');
const run = enqueue(app.id);
console.log(JSON.stringify({ step: 'started', directory, applicationId: app.id, runId: run.id }));
await runWorker({ once: true });
const result = get('run', run.id);
console.log(
  JSON.stringify({
    status: result.status,
    error: result.error,
    revisionId: result.resultRevisionId,
  }),
);
if (result.status !== 'completed') process.exitCode = 1;
else {
  const revision = get('revision', result.resultRevisionId);
  console.log(
    JSON.stringify({
      model: revision.model,
      sections: revision.resume.sections.length,
      requirements: revision.coverage.map((r) => ({
        requirement: r.requirement,
        status: r.status,
      })),
      questions: revision.questions.map((q) => q.question),
      checks: revision.checks,
      usage: revision.usage,
    }),
  );
}
