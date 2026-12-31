import { z } from 'zod';
import {
  initialize,
  get,
  list,
  listForApplication,
  create,
  update,
  remove,
  AppError,
  transaction,
} from './store';
import { schemas, statuses, templates, type Kind, type Data } from './models';
import {
  readJob,
  analyzeJob,
  importFile,
  analyzeImport,
  confirmImport,
  saveAsset,
  findConflicts,
} from './intake';
import {
  createApplication,
  enqueue,
  saveRevision,
  currentRevision,
  approveRevision,
  restoreRevision,
  revisionDiff,
  controlRun,
  createBatch,
  proposeAnswer,
  confirmAnswer,
  isReviewed,
  resolveBoostSuggestion,
} from './applications';
import { ensureWorker, workerStatus, recoverInterruptedRuns } from './queue';
import { withStatus, setApplicationStatus, setApplicationNotes, trackerRows } from './tracker';
import { providerStatus, openRouterModels } from './providers';
import { codexModels } from './codex-models';
import { saveOpenRouterKey, deleteOpenRouterKey } from './credentials';
import { exportApplication } from './documents';
import { backup, restore } from './backup';

export function state(view?: { applicationId?: string; library?: boolean }) {
  initialize();
  recoverInterruptedRuns();
  const applications = list('application');
  const activeJob = applications.find((a) => a.id === view?.applicationId)?.jobId;
  return {
    profile: get('profile', 'me'),
    settings: get('settings', 'local'),
    facts: list('fact'),
    bases: list('base'),
    jobs: list('job').map((job) =>
      view && job.id !== activeJob
        ? {
            ...job,
            description: '',
            originalDescription: '',
            requirements: [],
            responsibilities: [],
            instructions: '',
          }
        : job,
    ),
    applications,
    revisions: !view
      ? list('revision')
      : view.applicationId
        ? listForApplication('revision', view.applicationId)
        : [],
    runs: list('run'),
    imports: !view || view.library ? list('import') : [],
    reviews: list('review'),
    batches: list('batch'),
    exports: list('export'),
    templates,
    worker: workerStatus(),
  };
}
export type AppState = ReturnType<typeof state>;
const id = z.string().min(1);
const version = z.number().int().positive();
export async function dispatch(action: string, payload: unknown = {}) {
  initialize();
  const p = z.record(z.string(), z.unknown()).parse(payload);
  switch (action) {
    case 'state':
      return state();
    case 'tracker':
      return trackerRows();
    case 'application.status': {
      const input = z.object({ id, status: z.enum(statuses) }).parse(p);
      return setApplicationStatus(input.id, input.status);
    }
    case 'application.notes': {
      const input = z.object({ id, notes: z.string().max(5000) }).parse(p);
      return setApplicationNotes(input.id, input.notes);
    }
    case 'save': {
      const data = z
        .object({
          kind: z.enum(['profile', 'settings', 'fact', 'base', 'job', 'application', 'import']),
          id: id.optional(),
          version: version.optional(),
          data: z.unknown(),
        })
        .parse(p);
      if (data.kind === 'import') {
        if (!data.id || !data.version) throw new AppError('An import ID and version are required.');
        const previous = get('import', data.id);
        if (previous.status === 'reviewed')
          throw new AppError('Reviewed imports cannot be edited.');
        const input = schemas.import.parse(data.data);
        return update(
          'import',
          data.id,
          {
            ...input,
            assetId: previous.assetId,
            status: 'pending',
            conflicts: findConflicts(input.proposals),
          },
          data.version,
        );
      }
      if (data.kind === 'application') {
        if (!data.id || !data.version) throw new AppError('Use application creation to add a job.');
        const previous = get('application', data.id);
        const input = schemas.application.parse(data.data);
        get('base', input.baseId);
        return update(
          'application',
          data.id,
          {
            ...input,
            jobId: previous.jobId,
            currentRevisionId: previous.currentRevisionId,
            batchId: previous.batchId,
            statusHistory: withStatus(previous, input.status),
          },
          data.version,
        );
      }
      if (data.kind === 'settings' || data.kind === 'profile') {
        const key = data.kind === 'profile' ? 'me' : 'local';
        if (!data.version) throw new AppError('Version is required.');
        return update(data.kind, key, data.data, data.version);
      }
      if (data.kind === 'job' && data.id) {
        const previous = get('job', data.id);
        const input = schemas.job.parse(data.data);
        if (!data.version) throw new AppError('Version is required.');
        return update(
          'job',
          data.id,
          {
            ...input,
            originalDescription: previous.originalDescription || previous.description,
            originalUrl: previous.originalUrl || previous.url,
          },
          data.version,
        );
      }
      if (data.id) {
        if (!data.version) throw new AppError('Version is required.');
        return update(data.kind, data.id, data.data, data.version);
      }
      return create(data.kind, data.data);
    }
    case 'delete': {
      const input = z.object({ kind: z.enum(['fact', 'base']), id, version }).parse(p);
      const previous = get(input.kind, input.id);
      if (previous.version !== input.version)
        throw new AppError('Item changed. Reload first.', 409);
      if (input.kind === 'base' && list('application').some((a) => a.baseId === input.id))
        throw new AppError('This base is used by saved applications. Keep it or rename it.');
      return transaction(() => {
        remove(input.kind, input.id);
        if (input.kind === 'fact')
          for (const base of list('base')) {
            if (base.factIds.includes(input.id) || base.excludedFactIds.includes(input.id)) {
              const preferredWording = { ...base.preferredWording };
              delete preferredWording[input.id];
              update(
                'base',
                base.id,
                {
                  ...base,
                  factIds: base.factIds.filter((i) => i !== input.id),
                  excludedFactIds: base.excludedFactIds.filter((i) => i !== input.id),
                  preferredWording,
                },
                base.version,
              );
            }
          }
        return { deleted: true };
      });
    }
    case 'base.duplicate': {
      const source = get('base', id.parse(p.id));
      return create('base', { ...source, name: z.string().parse(p.name || `${source.name} copy`) });
    }
    case 'job.add':
      return readJob(
        z
          .object({
            url: z.string().optional(),
            description: z.string().optional(),
            company: z.string().optional(),
            title: z.string().optional(),
            location: z.string().optional(),
          })
          .parse(p),
      );
    case 'job.analyze':
      return analyzeJob(id.parse(p.id));
    case 'application.create': {
      const input = z
        .object({ jobId: id, baseId: z.string().optional(), generate: z.boolean().default(false) })
        .parse(p);
      const app = createApplication(input.jobId, input.baseId);
      if (input.generate) {
        enqueue(app.id);
        ensureWorker();
      }
      return app;
    }
    case 'application.generate': {
      const input = z
        .object({
          id,
          provider: z.enum(['codex', 'openrouter']).optional(),
          model: z.string().optional(),
          operation: z.enum(['generate', 'rewrite', 'edit', 'boost']).optional(),
          document: z.enum(['cv', 'letter']).optional(),
          expectedRevisionId: id.optional(),
          instruction: z.string().max(12000).optional(),
          targetId: z.string().optional(),
        })
        .parse(p);
      if (input.operation === 'rewrite' && (!input.targetId || !input.instruction))
        throw new AppError('Choose an item and describe the rewrite.');
      const run = enqueue(input.id, input);
      ensureWorker();
      return run;
    }
    case 'boost.suggestion': {
      const input = z
        .object({
          id,
          expectedRevisionId: id,
          suggestionId: id,
          action: z.enum(['include', 'dismiss']),
          fact: schemas.fact.optional(),
          letterText: z.string().optional(),
        })
        .parse(p);
      return resolveBoostSuggestion(input.id, input);
    }
    case 'revision.save': {
      const input = z
        .object({
          id,
          expectedRevisionId: id,
          resume: z.unknown().optional(),
          letter: z.unknown().optional(),
          style: z.unknown().optional(),
          reason: z.string().optional(),
          questions: schemas.revision.shape.questions.optional(),
          coverage: schemas.revision.shape.coverage.optional(),
        })
        .parse(p);
      return saveRevision(input.id, input);
    }
    case 'revision.restore':
      return restoreRevision(
        id.parse(p.id),
        id.parse(p.revisionId),
        id.parse(p.expectedRevisionId),
      );
    case 'revision.approve':
      return approveRevision(id.parse(p.id), id.parse(p.revisionId));
    case 'revision.diff':
      return revisionDiff(id.parse(p.id), p.fromId ? id.parse(p.fromId) : undefined);
    case 'question.propose':
      return proposeAnswer(
        id.parse(p.id),
        id.parse(p.questionId),
        z.string().min(1).parse(p.answer),
      );
    case 'question.confirm': {
      const input = z
        .object({
          id,
          questionId: id,
          answer: z.string(),
          fact: schemas.fact,
          scope: z.enum(['career', 'application']),
          expectedRevisionId: id,
        })
        .parse(p);
      return confirmAnswer(
        input.id,
        input.questionId,
        input.answer,
        input.fact,
        input.scope,
        input.expectedRevisionId,
      );
    }
    case 'run.control': {
      const input = z
        .object({
          id,
          action: z.enum(['pause', 'resume', 'cancel', 'retry']),
          provider: z.enum(['codex', 'openrouter']).optional(),
          model: z.string().optional(),
        })
        .parse(p);
      const run = controlRun(input.id, input.action, input);
      if (run.status === 'queued') ensureWorker();
      return run;
    }
    case 'batch.create': {
      const input = z
        .object({
          name: z.string().default(''),
          items: z.array(
            z.object({
              url: z.string().optional(),
              description: z.string().optional(),
              company: z.string().optional(),
              title: z.string().optional(),
              baseId: z.string().optional(),
            }),
          ),
          generate: z.boolean().default(true),
        })
        .parse(p);
      const batch = await createBatch(input.name, input.items, input.generate);
      if (input.generate) ensureWorker();
      return batch;
    }
    case 'batch.control': {
      const input = z
        .object({ id, action: z.enum(['pause', 'resume', 'cancel', 'retry']) })
        .parse(p);
      const batch = get('batch', input.id);
      const eligible =
        input.action === 'pause'
          ? ['queued', 'running']
          : input.action === 'resume'
            ? ['paused']
            : input.action === 'retry'
              ? ['failed', 'interrupted', 'cancelled']
              : ['queued', 'running', 'paused'];
      for (const run of list('run').filter(
        (r) => batch.applicationIds.includes(r.applicationId) && eligible.includes(r.status),
      ))
        controlRun(run.id, input.action);
      if (['resume', 'retry'].includes(input.action)) ensureWorker();
      return get('batch', input.id);
    }
    case 'import.analyze':
      return analyzeImport(id.parse(p.id));
    case 'import.confirm': {
      const input = z
        .object({
          id,
          version,
          proposals: z.array(schemas.fact),
          profile: schemas.profile.optional(),
          resolutions: z.record(z.string(), z.string()).optional(),
        })
        .parse(p);
      return confirmImport(input.id, input);
    }
    case 'credentials.save':
      return saveOpenRouterKey(p.key);
    case 'credentials.delete':
      return deleteOpenRouterKey();
    case 'providers.codexModels':
      return codexModels(true);
    case 'providers.status':
      return providerStatus();
    case 'providers.models':
      return openRouterModels();
    case 'export': {
      const input = z
        .object({
          id,
          revisionId: z.string().optional(),
          formats: z.array(z.enum(['pdf', 'docx', 'txt'])).optional(),
          combined: z.boolean().optional(),
          zip: z.boolean().optional(),
        })
        .parse(p);
      return exportApplication(input.id, input);
    }
    case 'export.bulk': {
      const input = z
        .object({
          ids: z.array(id).min(1),
          formats: z.array(z.enum(['pdf', 'docx', 'txt'])).default(['pdf']),
        })
        .parse(p);
      const results = [];
      for (const applicationId of input.ids) {
        try {
          results.push({
            applicationId,
            files: await exportApplication(applicationId, { formats: input.formats, zip: true }),
          });
        } catch (e) {
          results.push({ applicationId, error: e instanceof Error ? e.message : 'Export failed' });
        }
      }
      return results;
    }
    case 'worker.stop': {
      const status = workerStatus();
      if (status.running && status.pid) process.kill(status.pid, 'SIGTERM');
      return { stopping: status.running };
    }
    default:
      throw new AppError(`Unknown action: ${action}`, 404);
  }
}
export { importFile, saveAsset, backup, restore };
