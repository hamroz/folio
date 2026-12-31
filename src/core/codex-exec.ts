import { spawn } from 'node:child_process';
import { AppError } from './store';

export const CODEX_TIMEOUT_MS = 240_000;

// Read protocol events, never model text or reasoning, for progress. Bound both the
// request and process teardown so a CLI wrapper cannot leave a worker waiting forever.
export function runCodexProcess(options: {
  executable: string;
  args: string[];
  cwd: string;
  prompt: string;
  signal?: AbortSignal;
  onProgress?: (stage: string) => void;
  timeoutMs?: number;
  killGraceMs?: number;
}): Promise<Record<string, unknown>> {
  options.signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const env: NodeJS.ProcessEnv = { NODE_ENV: 'production' };
    for (const key of [
      'PATH',
      'HOME',
      'CODEX_HOME',
      'TMPDIR',
      'LANG',
      'SSL_CERT_FILE',
      'CODEX_CA_CERTIFICATE',
    ])
      if (process.env[key]) env[key] = process.env[key];
    const child = spawn(options.executable, options.args, {
      cwd: options.cwd,
      env,
      detached: process.platform !== 'win32',
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let pending = '',
      diagnostics = '',
      failure = '',
      completed = false,
      settled = false,
      closed = false;
    let tokens: Record<string, unknown> = {};
    let killTimer: ReturnType<typeof setTimeout> | undefined;
    let lastProgress = '';
    const progress = (stage: string) => {
      if (!settled && stage !== lastProgress) {
        lastProgress = stage;
        try {
          options.onProgress?.(stage);
        } catch (error) {
          finish(error instanceof Error ? error : new Error('Progress could not be saved.'));
        }
      }
    };
    const kill = (signal: NodeJS.Signals) => {
      try {
        if (process.platform !== 'win32' && child.pid) process.kill(-child.pid, signal);
        else child.kill(signal);
      } catch {
        /* It may have exited between events. */
      }
    };
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', abort);
      if (error && !closed) {
        kill('SIGTERM');
        killTimer = setTimeout(() => kill('SIGKILL'), options.killGraceMs ?? 1500);
        killTimer.unref();
      }
      if (error) reject(error);
      else resolve(tokens);
    };
    const abort = () =>
      finish(
        new AppError('Generation cancelled. Existing documents were preserved.', 409, 'CANCELLED'),
      );
    const timer = setTimeout(
      () =>
        finish(
          new AppError(
            'Codex did not finish within 4 minutes. Your draft is safe. Retry or choose another model.',
            504,
            'PROVIDER_TIMEOUT',
          ),
        ),
      options.timeoutMs ?? CODEX_TIMEOUT_MS,
    );
    options.signal?.addEventListener('abort', abort, { once: true });
    if (options.signal?.aborted) abort();
    const consume = (line: string) => {
      let event;
      try {
        event = JSON.parse(line);
      } catch {
        return;
      }
      if (event.type === 'thread.started') progress('Connected to Codex');
      if (event.type === 'turn.started') progress('Codex is generating');
      if (event.type === 'error') {
        failure = event.error?.message || event.message || '';
        progress(
          /reconnect|retry|stream/i.test(failure)
            ? 'Reconnecting to Codex'
            : 'Waiting for Codex response',
        );
      }
      if (event.type === 'turn.failed')
        failure = event.error?.message || event.message || 'Turn failed';
      if (event.type === 'item.completed' && event.item?.type === 'agent_message')
        progress('Receiving document content');
      if (event.type === 'turn.completed') {
        completed = true;
        failure = '';
        tokens = event.usage || {};
        progress('Response received; validating');
      }
      if (
        ['command_execution', 'mcp_tool_call', 'web_search', 'file_change'].includes(
          event.item?.type,
        )
      )
        finish(
          new AppError(
            'Unexpected tool invocation was stopped. Existing documents were preserved.',
            502,
            'PROVIDER_TOOLS',
          ),
        );
    };
    child.stdout.on('data', (chunk) => {
      if (settled) return;
      pending += chunk.toString();
      if (pending.length > 4_000_000)
        return finish(
          new AppError(
            'Codex output exceeded the document size limit.',
            502,
            'INVALID_MODEL_OUTPUT',
          ),
        );
      let newline;
      while ((newline = pending.indexOf('\n')) !== -1) {
        consume(pending.slice(0, newline));
        pending = pending.slice(newline + 1);
      }
    });
    child.stderr.on('data', (chunk) => {
      diagnostics = (diagnostics + chunk.toString()).slice(-3000);
    });
    child.on('error', () =>
      finish(
        new AppError(
          'Codex could not start. Check the executable path and run codex login.',
          502,
          'PROVIDER_AUTH',
        ),
      ),
    );
    child.on('close', (code) => {
      closed = true;
      if (killTimer) {
        // A wrapper can exit while its descendants keep running with detached
        // stdio. Finish cancelling the process group before dropping the timer.
        kill('SIGKILL');
        clearTimeout(killTimer);
      }
      if (settled) return;
      if (pending.trim()) consume(pending);
      if (code === 0 && !failure && completed) return finish();
      const limited = /limit|quota|429/i.test(diagnostics + failure);
      const auth = /auth|login|sign in|401/i.test(diagnostics + failure);
      finish(
        new AppError(
          limited
            ? 'Codex usage limit reached. Your draft is safe; retry later or explicitly select another provider.'
            : auth
              ? 'Codex needs ChatGPT authentication. Run codex login in your terminal.'
              : 'Codex could not complete generation. Check the selected model and CLI version, then retry.',
          502,
          limited ? 'PROVIDER_LIMIT' : auth ? 'PROVIDER_AUTH' : 'PROVIDER_ERROR',
        ),
      );
    });
    child.stdin.on('error', () => {});
    child.stdin.end(options.prompt);
  });
}
