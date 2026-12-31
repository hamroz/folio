import { spawn } from 'node:child_process';
import { openSync, closeSync, appendFileSync } from 'node:fs';
import path from 'node:path';
import { connection, dataDir, get, list, update, transaction } from './store';
import { executeRun } from './applications';

function processAlive(pid: number) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}
export function workerStatus() {
  const lock = connection()
    .sqlite.prepare('SELECT pid,heartbeat FROM worker_lock WHERE id=1')
    .get() as { pid: number; heartbeat: number } | undefined;
  return {
    running: !!lock && Date.now() - lock.heartbeat < 15000 && processAlive(lock.pid),
    pid: lock?.pid,
  };
}
export function recoverInterruptedRuns() {
  return transaction(() => {
    if (workerStatus().running) return 0;
    const interrupted = list('run').filter((r) => r.status === 'running');
    for (const run of interrupted)
      update(
        'run',
        run.id,
        {
          ...run,
          status: 'interrupted',
          stage: 'Worker stopped — retry to continue',
          error:
            'The worker stopped responding. Your saved documents are safe. Retry explicitly to continue.',
          completedAt: new Date().toISOString(),
        },
        run.version,
      );
    connection().sqlite.prepare('DELETE FROM worker_lock WHERE id=1').run();
    return interrupted.length;
  });
}
export function ensureWorker() {
  if (workerStatus().running) return;
  recoverInterruptedRuns();
  const log = openSync(path.join(dataDir(), 'worker.log'), 'a', 0o600);
  const child = spawn(
    process.execPath,
    ['--import', 'tsx', path.join(process.cwd(), 'src/worker.ts')],
    {
      detached: true,
      stdio: ['ignore', log, log],
      env: { ...process.env, CV_BUILDER_DATA_DIR: dataDir() },
      cwd: process.cwd(),
    },
  );
  const startupFailed = () => {
    if (workerStatus().running) return;
    appendFileSync(
      path.join(dataDir(), 'worker.log'),
      `${new Date().toISOString()} Worker failed to start. Check Node, tsx and the project directory.\n`,
      { mode: 0o600 },
    );
    transaction(() => {
      for (const run of list('run').filter((r) => r.status === 'queued'))
        update(
          'run',
          run.id,
          {
            ...run,
            status: 'failed',
            stage: 'Worker could not start',
            error: 'The local worker could not start. Check worker.log and retry.',
          },
          run.version,
        );
    });
  };
  child.on('error', startupFailed);
  child.on('exit', (code) => {
    if (code !== 0) startupFailed();
  });
  child.unref();
  closeSync(log);
}
export async function runWorker(options: { once?: boolean; signal?: AbortSignal } = {}) {
  const sqlite = connection().sqlite;
  const acquired = transaction(() => {
    const lock = sqlite.prepare('SELECT pid,heartbeat FROM worker_lock WHERE id=1').get() as
      { pid: number; heartbeat: number } | undefined;
    if (lock && Date.now() - lock.heartbeat < 15000 && processAlive(lock.pid)) return false;
    sqlite.prepare('INSERT OR REPLACE INTO worker_lock VALUES(1,?,?)').run(process.pid, Date.now());
    for (const run of list('run').filter((r) => r.status === 'running'))
      update(
        'run',
        run.id,
        {
          ...run,
          status: 'interrupted',
          stage: 'Interrupted — retry to continue',
          error: 'The previous worker stopped. Retry explicitly to avoid repeating provider usage.',
        },
        run.version,
      );
    return true;
  });
  if (!acquired) return;
  const lease = new AbortController();
  const signal = options.signal ? AbortSignal.any([options.signal, lease.signal]) : lease.signal;
  let idle = 0;
  const heartbeat = setInterval(() => {
    try {
      const result = sqlite
        .prepare('UPDATE worker_lock SET heartbeat=? WHERE id=1 AND pid=?')
        .run(Date.now(), process.pid);
      if (!result.changes) lease.abort();
    } catch {}
  }, 3000);
  try {
    while (!signal.aborted) {
      const run = transaction(() => {
        const next = list('run')
          .filter((r) => r.status === 'queued')
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];
        return next
          ? update(
              'run',
              next.id,
              {
                ...next,
                status: 'running',
                stage: 'Preparing career facts',
                startedAt: new Date().toISOString(),
              },
              next.version,
            )
          : undefined;
      });
      if (!run) {
        if (options.once || ++idle >= 120) break;
        await new Promise((r) => setTimeout(r, 1000));
        continue;
      }
      idle = 0;
      const controller = new AbortController();
      const abort = () => controller.abort();
      signal.addEventListener('abort', abort, { once: true });
      if (signal.aborted) controller.abort();
      const check = setInterval(() => {
        if (get('run', run.id).status !== 'running') controller.abort();
      }, 500);
      try {
        await executeRun(run.id, controller.signal);
      } catch (error) {
        const current = get('run', run.id);
        if (current.status === 'running')
          update(
            'run',
            run.id,
            {
              ...current,
              status: signal.aborted ? 'interrupted' : 'failed',
              stage: signal.aborted ? 'Interrupted' : 'Needs attention',
              error: error instanceof Error ? error.message : 'Generation failed',
              completedAt: new Date().toISOString(),
            },
            current.version,
          );
      } finally {
        clearInterval(check);
        signal.removeEventListener('abort', abort);
      }
      if (options.once) break;
    }
  } finally {
    clearInterval(heartbeat);
    sqlite.prepare('DELETE FROM worker_lock WHERE id=1 AND pid=?').run(process.pid);
  }
}
