#!/usr/bin/env node
import { Command } from 'commander';
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import { createInterface } from 'node:readline/promises';
import { stdin, stderr } from 'node:process';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { loadEnv } from './core/env';
import { initialize, get, list, assetPath, dataDir, AppError } from './core/store';
import { dispatch, importFile, saveAsset, backup, restore } from './core/service';
import { linkedInSentOn, localDay, sentOn } from './core/tracker';
import { currentRevision } from './core/applications';
import { runWorker, workerStatus, ensureWorker } from './core/queue';
import { styleSchema, schemas, statuses, templates, type Kind } from './core/models';

loadEnv();
const program = new Command()
  .name('cv')
  .description(
    'Folio — a personal CV and application workspace. UI and CLI use the same engine and data.',
  )
  .version('1.0.0')
  .option('--json', 'Machine-readable output on stdout')
  .option('--data-dir <path>', 'Override the local data directory');
program.hook('preAction', () => {
  if (program.opts().dataDir)
    process.env.CV_BUILDER_DATA_DIR = path.resolve(program.opts().dataDir);
  initialize();
});
function print(value: unknown) {
  process.stdout.write(JSON.stringify(value, null, program.opts().json ? undefined : 2) + '\n');
}
function inputOptions(command: Command) {
  return command
    .option('--file <path>', 'JSON file; use - for stdin')
    .option('--data <json>', 'Inline JSON object');
}
async function readJSON(options: { file?: string; data?: string }) {
  if (options.data) return JSON.parse(options.data);
  if (options.file) {
    let raw = '';
    if (options.file === '-') {
      for await (const chunk of stdin) raw += chunk;
    } else raw = await readFile(options.file, 'utf8');
    return JSON.parse(raw);
  }
  throw new AppError('Provide --file path.json, --file -, or --data JSON.');
}
async function prompt(text: string, defaultValue = '') {
  if (!stdin.isTTY) throw new AppError('Non-interactive input requires explicit command flags.');
  const rl = createInterface({ input: stdin, output: stderr });
  try {
    return (
      (await rl.question(`${text}${defaultValue ? ` [${defaultValue}]` : ''}: `)).trim() ||
      defaultValue
    );
  } finally {
    rl.close();
  }
}
function action(command: Command, handler: (...args: any[]) => Promise<unknown> | unknown) {
  command.action(async (...args: any[]) => {
    try {
      const result = await handler(...args);
      if (result !== undefined) print(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (program.opts().json)
        process.stdout.write(
          JSON.stringify({
            error: message,
            code: error instanceof AppError ? error.code : 'ERROR',
          }) + '\n',
        );
      else process.stderr.write(`Error: ${message}\n`);
      process.exitCode = error instanceof AppError && error.status === 409 ? 2 : 1;
    }
  });
  return command;
}
function crud(group: Command, kind: Kind) {
  action(group.command('list').description(`List ${kind} records`), () => list(kind));
  action(group.command('show <id>').description('Read one record'), (id) => get(kind, id));
  action(
    inputOptions(group.command('add').description('Add a record from JSON')),
    async (options) => dispatch('save', { kind, data: await readJSON(options) }),
  );
  action(
    inputOptions(
      group
        .command('edit <id>')
        .description('Update fields; include version in JSON to detect concurrent edits'),
    ),
    async (id, options) => {
      const input = await readJSON(options);
      const current = get(kind, id);
      return dispatch('save', {
        kind,
        id,
        version: input.version ?? current.version,
        data: { ...current, ...input },
      });
    },
  );
  if (kind === 'fact' || kind === 'base')
    action(
      group
        .command('delete <id>')
        .description('Remove the record; saved document snapshots are preserved'),
      (id) => {
        const item = get(kind, id);
        return dispatch('delete', { kind, id, version: item.version });
      },
    );
}
const profile = program
  .command('profiles')
  .alias('profile')
  .description('Contact details, writing voice, photos, and imported CVs');
action(profile.command('show'), () => get('profile', 'me'));
action(inputOptions(profile.command('set')), async (options) => {
  const input = await readJSON(options);
  const current = get('profile', 'me');
  return dispatch('save', {
    kind: 'profile',
    version: input.version ?? current.version,
    data: { ...current, ...input },
  });
});
action(
  profile
    .command('import <file>')
    .description('Extract text and preserve the original; review before confirming')
    .option('--analyze', 'Ask the configured AI to propose structured facts'),
  async (file, options) => {
    const item = await importFile(path.basename(file), await readFile(file));
    return options.analyze ? dispatch('import.analyze', { id: item.id }) : item;
  },
);
action(
  profile.command('photo <file>').description('Set an optional PNG or JPEG profile photo'),
  async (file) => {
    const ext = path.extname(file).toLowerCase();
    if (!['.png', '.jpg', '.jpeg'].includes(ext)) throw new AppError('Use a PNG or JPEG photo.');
    const asset = await saveAsset(
      path.basename(file),
      await readFile(file),
      ext === '.png' ? 'image/png' : 'image/jpeg',
    );
    const current = get('profile', 'me');
    return dispatch('save', {
      kind: 'profile',
      version: current.version,
      data: { ...current, photoAssetId: asset.id },
    });
  },
);
const imports = program
  .command('imports')
  .description('Review extracted CV facts and resolve conflicts');
action(imports.command('list'), () => list('import'));
action(imports.command('show <id>'), (id) => get('import', id));
action(imports.command('analyze <id>'), (id) => dispatch('import.analyze', { id }));
action(inputOptions(imports.command('edit <id>')), async (id, options) => {
  const input = await readJSON(options),
    current = get('import', id);
  return dispatch('save', {
    kind: 'import',
    id,
    version: input.version ?? current.version,
    data: { ...current, ...input },
  });
});
action(
  inputOptions(
    imports
      .command('confirm <id>')
      .description(
        'JSON: version, proposals, optional profile and resolutions {index: skip|add|existingFactId}',
      ),
  ),
  async (id, options) => dispatch('import.confirm', { ...(await readJSON(options)), id }),
);
crud(
  program.command('facts').description('Confirmed employment, projects, skills, and career facts'),
  'fact',
);
const bases = program
  .command('bases')
  .description('Content selections, wording, and direction presets');
crud(bases, 'base');
action(bases.command('duplicate <id>').option('--name <name>'), (id, options) =>
  dispatch('base.duplicate', { id, name: options.name }),
);
const jobs = program.command('jobs').description('Public job URLs, descriptions, and requirements');
action(jobs.command('list'), () => list('job'));
action(jobs.command('show <id>'), (id) => get('job', id));
action(jobs.command('analyze <id>'), (id) => dispatch('job.analyze', { id }));
action(
  jobs
    .command('add')
    .option('--url <url>')
    .option('--text <description>')
    .option('--file <path>', 'Text description file; - reads stdin')
    .option('--company <company>')
    .option('--title <title>')
    .option('--location <location>'),
  async (options) => {
    let description = options.text;
    if (options.file) {
      if (options.file === '-') {
        description = '';
        for await (const chunk of stdin) description += chunk;
      } else description = await readFile(options.file, 'utf8');
    }
    if (!description && !options.url) description = await prompt('Paste a job description');
    return dispatch('job.add', {
      url: options.url,
      description,
      company: options.company,
      title: options.title,
      location: options.location,
    });
  },
);
action(inputOptions(jobs.command('edit <id>')), async (id, options) => {
  const input = await readJSON(options),
    current = get('job', id);
  return dispatch('save', {
    kind: 'job',
    id,
    version: input.version ?? current.version,
    data: { ...current, ...input },
  });
});
const apps = program
  .command('applications')
  .alias('apps')
  .description('Create, tailor, edit, review, and export applications');
action(apps.command('list'), () =>
  list('application').map((app) => ({
    ...app,
    job: get('job', app.jobId),
    reviewed: list('review').some((r) => r.revisionId === app.currentRevisionId),
  })),
);
action(
  apps.command('create <jobId>').option('--base <id>').option('--generate', 'Queue AI tailoring'),
  (jobId, options) =>
    dispatch('application.create', { jobId, baseId: options.base, generate: !!options.generate }),
);
action(apps.command('show <id>'), (id) => ({
  ...get('application', id),
  document: currentRevision(id),
}));
action(
  apps
    .command('generate <id>')
    .option('--provider <provider>', 'codex or openrouter')
    .option('--model <model>')
    .option('--wait', 'Wait for the request to finish'),
  async (id, options) => {
    const run = (await dispatch('application.generate', {
      id,
      provider: options.provider,
      model: options.model,
    })) as { id: string };
    if (options.wait) return waitRun(run.id);
    return run;
  },
);
action(
  inputOptions(
    apps
      .command('edit <id>')
      .description(
        'JSON document: expectedRevisionId plus resume, letter, style, coverage, or questions',
      ),
  ),
  async (id, options) => {
    const input = await readJSON(options);
    const current = currentRevision(id);
    return dispatch('revision.save', {
      ...input,
      id,
      expectedRevisionId: input.expectedRevisionId || input.id || current.id,
    });
  },
);
action(
  inputOptions(
    apps
      .command('write <id>')
      .description(
        'Save a complete CV and letter (JSON: resume, letter, optional coverage/checks) after fact and phrasing checks',
      ),
  ),
  async (id, options) => {
    const { writeApplication } = await import('./core/authoring');
    return writeApplication(id, await readJSON(options));
  },
);
action(
  apps.command('check <id>').description('Report fact, phrasing and page-count issues'),
  async (id) => {
    const { checkSources, lintCopy, checkStructure, checkEvidence, usableFacts, pageReport } =
      await import('./core/authoring');
    const revision = currentRevision(id);
    const facts = usableFacts(id);
    return {
      revisionId: revision.id,
      issues: [
        ...checkSources(revision, facts),
        ...lintCopy(revision),
        ...checkStructure(revision),
        ...checkEvidence(revision, facts),
      ],
      ...(await pageReport(revision)),
    };
  },
);
action(
  apps
    .command('status <id> <status>')
    .description(`Set the status and record it in the history: ${statuses.join(', ')}`),
  (id, status) => dispatch('application.status', { id, status }),
);
action(apps.command('notes <id> <text>'), (id, notes) =>
  dispatch('application.notes', { id, notes }),
);
action(
  program
    .command('tracker')
    .description('Applications with status, history, posting link and the exact PDFs sent'),
  () => dispatch('tracker'),
);
action(
  apps
    .command('sent-today')
    .option('--cap <n>', 'Daily submission cap', '30')
    .option('--date <day>', 'Local date YYYY-MM-DD (default: today)')
    .description('Applications sent today (Applied transitions) and how many remain under the cap'),
  (options) => {
    const date = options.date || localDay();
    const cap = Number(options.cap);
    const apps = list('application');
    const sent = sentOn(apps, date);
    return {
      date,
      sent,
      cap,
      remaining: Math.max(0, cap - sent),
      linkedInEasyApply: linkedInSentOn(apps, date),
    };
  },
);
action(apps.command('base <id> <baseId>'), (id, baseId) => {
  const app = get('application', id);
  return dispatch('save', {
    kind: 'application',
    id,
    version: app.version,
    data: { ...app, baseId },
  });
});
action(
  apps
    .command('rewrite <id>')
    .requiredOption('--target <itemId>', 'Entry, bullet, paragraph ID, or summary')
    .requiredOption('--instruction <text>')
    .option('--provider <provider>')
    .option('--model <model>')
    .option('--wait'),
  async (id, options) => {
    const run = (await dispatch('application.generate', {
      id,
      operation: 'rewrite',
      targetId: options.target,
      instruction: options.instruction,
      provider: options.provider,
      model: options.model,
    })) as { id: string };
    return options.wait ? waitRun(run.id) : run;
  },
);
action(apps.command('questions <id>'), (id) => currentRevision(id).questions);
action(
  inputOptions(
    apps
      .command('ai-edit <id>')
      .description('Edit one document with natural-language instructions'),
  )
    .option('--document <document>', 'cv or letter')
    .option('--instruction <text>', 'The change to apply')
    .option('--provider <provider>')
    .option('--model <model>')
    .option('--wait'),
  async (id, options) => {
    const input = options.file || options.data ? await readJSON(options) : {};
    const run = (await dispatch('application.generate', {
      ...input,
      id,
      operation: 'edit',
      document: options.document ?? input.document ?? 'cv',
      instruction: options.instruction ?? input.instruction,
      expectedRevisionId: input.expectedRevisionId ?? currentRevision(id).id,
      provider: options.provider ?? input.provider,
      model: options.model ?? input.model,
    })) as { id: string };
    return options.wait ? waitRun(run.id) : run;
  },
);
action(
  apps
    .command('boost <id>')
    .description('Explicitly boost both documents and prepare optional unverified ideas')
    .option('--provider <provider>')
    .option('--model <model>')
    .option('--wait'),
  async (id, options) => {
    const run = (await dispatch('application.generate', {
      id,
      operation: 'boost',
      expectedRevisionId: currentRevision(id).id,
      provider: options.provider,
      model: options.model,
    })) as { id: string };
    return options.wait ? waitRun(run.id) : run;
  },
);
action(
  apps.command('ai-history <id>').option('--document <document>', 'cv or letter'),
  (id, options) =>
    list('run').filter(
      (r) =>
        r.applicationId === id &&
        (r.operation === 'edit' || r.operation === 'boost') &&
        (!options.document || r.operation === 'boost' || r.document === options.document),
    ),
);
action(apps.command('suggestions <id>'), (id) => currentRevision(id).boostSuggestions || []);
action(
  inputOptions(
    apps
      .command('review-suggestion <id> <suggestionId>')
      .description(
        'Provide reviewed fact and optional letterText JSON to add an application-only suggestion',
      ),
  ).option('--dismiss'),
  async (id, suggestionId, options) => {
    const input = options.dismiss ? {} : await readJSON(options);
    return dispatch('boost.suggestion', {
      ...input,
      id,
      suggestionId,
      expectedRevisionId: input.expectedRevisionId ?? currentRevision(id).id,
      action: options.dismiss ? 'dismiss' : 'include',
    });
  },
);
action(
  apps
    .command('answer <id> <questionId>')
    .requiredOption('--text <answer>')
    .description('Prepare a proposed fact; confirm it separately'),
  (id, questionId, options) =>
    dispatch('question.propose', { id, questionId, answer: options.text }),
);
action(
  inputOptions(
    apps
      .command('confirm-answer <id> <questionId>')
      .description('JSON: answer, fact, scope (career|application), expectedRevisionId'),
  ),
  async (id, questionId, options) =>
    dispatch('question.confirm', { ...(await readJSON(options)), id, questionId }),
);
action(apps.command('skip-question <id> <questionId>'), (id, questionId) => {
  const r = currentRevision(id);
  return dispatch('revision.save', {
    id,
    expectedRevisionId: r.id,
    questions: r.questions.map((q) => (q.id === questionId ? { ...q, skipped: true } : q)),
    reason: 'Skipped question',
  });
});
action(apps.command('history <id>'), (id) =>
  list('revision').filter((r) => r.applicationId === id),
);
action(apps.command('diff <id>').option('--from <revisionId>'), (id, options) =>
  dispatch('revision.diff', { id, fromId: options.from }),
);
action(apps.command('restore <id> <revisionId>'), (id, revisionId) =>
  dispatch('revision.restore', { id, revisionId, expectedRevisionId: currentRevision(id).id }),
);
action(
  apps
    .command('approve <id>')
    .option('--revision <revisionId>')
    .description('Mark the exact current revision reviewed'),
  (id, options) =>
    dispatch('revision.approve', { id, revisionId: options.revision || currentRevision(id).id }),
);
action(
  apps
    .command('export <id>')
    .option('--formats <formats>', 'Comma-separated pdf,docx,txt', 'pdf')
    .option('--template <id>')
    .option('--palette <name>')
    .option('--page-size <size>')
    .option('--spacing <value>')
    .option('--photo', 'Include the profile photo')
    .option('--use-saved-style', 'Explicitly keep the existing style')
    .option('--combined', 'Also make a combined PDF')
    .option('--zip', 'Also bundle the files')
    .option('--out <directory>', 'Copy exports into this directory')
    .option('--approve', 'Explicitly approve the selected content and style for export'),
  async (id, options) => {
    let revision = currentRevision(id);
    let style = { ...revision.style };
    if (!options.useSavedStyle && !options.template) {
      if (!stdin.isTTY)
        throw new AppError('Choose --template or --use-saved-style for non-interactive export.');
      stderr.write(templates.map((t) => `${t.id}: ${t.name}`).join('\n') + '\n');
      options.template = await prompt('Template', style.template);
      options.palette = await prompt('Palette (monochrome, navy, charcoal, teal)', style.palette);
    }
    style = styleSchema.parse({
      ...style,
      ...(options.template ? { template: options.template } : {}),
      ...(options.palette ? { palette: options.palette } : {}),
      ...(options.pageSize ? { pageSize: options.pageSize } : {}),
      ...(options.spacing ? { spacing: options.spacing } : {}),
      ...(options.photo ? { photo: true } : {}),
    });
    if (JSON.stringify(style) !== JSON.stringify(revision.style))
      revision = (await dispatch('revision.save', {
        id,
        expectedRevisionId: revision.id,
        style,
        reason: 'Export design',
      })) as typeof revision;
    if (options.approve) await dispatch('revision.approve', { id, revisionId: revision.id });
    const files = (await dispatch('export', {
      id,
      revisionId: revision.id,
      formats: options.formats.split(','),
      combined: !!options.combined,
      zip: !!options.zip,
    })) as { filename: string; relativePath: string }[];
    if (options.out) {
      await mkdir(options.out, { recursive: true });
      for (const file of files)
        await copyFile(assetPath(file.relativePath), path.join(options.out, file.filename));
    }
    return files.map((f) => ({
      ...f,
      path: options.out ? path.resolve(options.out, f.filename) : assetPath(f.relativePath),
    }));
  },
);
action(apps.command('exports <id>'), (id) => list('export').filter((f) => f.applicationId === id));
const batch = program.command('batches').description('Queue and manage groups of applications');
action(batch.command('list'), () => list('batch'));
action(
  inputOptions(batch.command('create').option('--name <name>').option('--no-generate')),
  async (options) => {
    const input = await readJSON(options);
    return dispatch('batch.create', {
      name: options.name,
      items: Array.isArray(input) ? input : input.items,
      generate: options.generate,
    });
  },
);
for (const op of ['pause', 'resume', 'cancel', 'retry'])
  action(batch.command(`${op} <id>`), (id) => dispatch('batch.control', { id, action: op }));
action(
  batch.command('export <id>').option('--formats <formats>', 'Comma-separated formats', 'pdf'),
  (id, options) =>
    dispatch('export.bulk', {
      ids: get('batch', id).applicationIds,
      formats: options.formats.split(','),
    }),
);
const runs = program.command('runs').description('Inspect and control background generation');
action(runs.command('list'), () => list('run'));
action(runs.command('show <id>'), (id) => get('run', id));
for (const op of ['pause', 'resume', 'cancel', 'retry'])
  action(
    runs
      .command(`${op} <id>`)
      .option('--provider <provider>', 'Explicit provider for resume/retry')
      .option('--model <model>', 'Explicit model for resume/retry'),
    (id, options) =>
      dispatch('run.control', { id, action: op, provider: options.provider, model: options.model }),
  );
action(runs.command('wait <id>'), (id) => waitRun(id));
const worker = program.command('worker').description('Singleton local queue worker');
action(worker.command('start').option('--foreground').option('--once'), async (options) => {
  if (options.foreground || options.once) {
    const controller = new AbortController();
    process.once('SIGINT', () => controller.abort());
    process.once('SIGTERM', () => controller.abort());
    await runWorker({ once: !!options.once, signal: controller.signal });
    return { finished: true };
  }
  ensureWorker();
  return { started: true };
});
action(worker.command('status'), () => workerStatus());
action(worker.command('stop'), () => dispatch('worker.stop'));
const tpl = program.command('templates').description('Six matching document designs');
action(tpl.command('list'), () => templates);
action(
  inputOptions(tpl.command('default').description('Set saved style fields from JSON')),
  async (options) => {
    const current = get('settings', 'local');
    return dispatch('save', {
      kind: 'settings',
      version: current.version,
      data: { ...current, style: { ...current.style, ...(await readJSON(options)) } },
    });
  },
);
const config = program
  .command('config')
  .alias('settings')
  .description('Provider, model, appearance, and default style');
action(config.command('show'), () => get('settings', 'local'));
action(inputOptions(config.command('set')), async (options) => {
  const input = await readJSON(options),
    current = get('settings', 'local');
  return dispatch('save', {
    kind: 'settings',
    version: input.version ?? current.version,
    data: { ...current, ...input },
  });
});
action(
  config.command('models').option('--provider <provider>', 'codex or openrouter', 'codex'),
  (options) => {
    if (!['codex', 'openrouter'].includes(options.provider))
      throw new AppError('Choose codex or openrouter.');
    return dispatch(options.provider === 'codex' ? 'providers.codexModels' : 'providers.models');
  },
);
action(
  config
    .command('key-set')
    .description('Save an OpenRouter key from raw stdin (never a command argument)'),
  async () => {
    if (stdin.isTTY)
      throw new AppError('Pipe the key via stdin; use Settings for masked interactive entry.');
    let key = '';
    for await (const chunk of stdin) {
      key += chunk;
      if (key.length > 1024) throw new AppError('API key input is too long.');
    }
    return dispatch('credentials.save', { key });
  },
);
action(config.command('key-delete').description('Remove the saved OpenRouter key'), () =>
  dispatch('credentials.delete'),
);

const backups = program
  .command('backup')
  .description('Portable snapshots; credentials are excluded');
action(backups.command('create <file>'), async (file) => {
  await writeFile(file, await backup(), { mode: 0o600 });
  return { path: path.resolve(file) };
});
action(
  backups
    .command('restore <file>')
    .requiredOption('--replace', 'Replace records, saving a safety backup first'),
  async (file) => restore(await readFile(file)),
);
action(
  program.command('doctor').description('Check local provider configuration and queue health'),
  async () => ({
    dataDirectory: dataDir(),
    providers: await dispatch('providers.status'),
    worker: workerStatus(),
    pendingRuns: list('run').filter((r) => r.status === 'queued').length,
  }),
);
action(program.command('open [id]').option('--port <port>', 'UI port', '3000'), (id, options) => {
  const url = `http://127.0.0.1:${Number(options.port)}${id ? `/applications/${encodeURIComponent(id)}` : ''}`;
  spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], { stdio: 'ignore' }).unref();
  return { url };
});
action(
  program.command('serve').option('--port <port>', 'UI port', '3000').option('--production'),
  async (options) => {
    ensureWorker();
    await new Promise<void>((resolve, reject) => {
      const child = spawn(
        process.execPath,
        [
          path.join(process.cwd(), 'node_modules/next/dist/bin/next'),
          options.production ? 'start' : 'dev',
          ...(options.production ? [] : ['--webpack']),
          '--hostname',
          '127.0.0.1',
          '--port',
          String(Number(options.port)),
        ],
        { stdio: 'inherit', env: process.env },
      );
      child.on('error', reject);
      child.on('exit', () => resolve());
    });
  },
);
action(
  inputOptions(
    program
      .command('call <action>')
      .description('Full shared-engine access for automation; payload is JSON'),
  ),
  async (name, options) =>
    dispatch(name, options.file || options.data ? await readJSON(options) : {}),
);
async function waitRun(id: string) {
  while (true) {
    const run = get('run', id);
    if (['completed', 'failed', 'cancelled', 'interrupted', 'paused'].includes(run.status)) {
      if (run.status === 'failed') process.exitCode = 1;
      return run;
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
}

await program.parseAsync();
