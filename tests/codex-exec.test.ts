import { expect, it, vi } from 'vitest';
import { tmpdir } from 'node:os';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { runCodexProcess } from '../src/core/codex-exec';

const run = (script: string, extra: Partial<Parameters<typeof runCodexProcess>[0]> = {}) =>
  runCodexProcess({
    executable: process.execPath,
    args: ['-e', script],
    cwd: tmpdir(),
    prompt: 'fixture only',
    timeoutMs: 2000,
    killGraceMs: 30,
    ...extra,
  });
it('reports protocol progress without exposing generated content and tolerates a recovered connection', async () => {
  const progress = vi.fn();
  const usage = await run(
    `process.stdin.resume(); process.stdin.on('end', () => {
    for (const event of [
      {type:'thread.started'}, {type:'turn.started'},
      {type:'error', message:'Reconnecting to stream'},
      {type:'item.completed', item:{type:'agent_message', text:'private output'}},
      {type:'turn.completed', usage:{output_tokens:10}}
    ]) console.log(JSON.stringify(event));
  });`,
    { onProgress: progress },
  );
  expect(usage).toEqual({ output_tokens: 10 });
  expect(progress.mock.calls.flat()).toEqual([
    'Connected to Codex',
    'Codex is generating',
    'Reconnecting to Codex',
    'Receiving document content',
    'Response received; validating',
  ]);
  expect(JSON.stringify(progress.mock.calls)).not.toContain('private output');
});
it('times out a nonresponsive process even when it ignores graceful termination', async () => {
  const started = Date.now();
  await expect(
    run("process.on('SIGTERM',()=>{}); process.stdin.resume(); setInterval(()=>{},100);", {
      timeoutMs: 200,
    }),
  ).rejects.toMatchObject({ code: 'PROVIDER_TIMEOUT' });
  expect(Date.now() - started).toBeLessThan(1800);
});
it('cancels promptly and rejects unexpected tool execution', async () => {
  const controller = new AbortController();
  await expect(
    run(
      "process.on('SIGTERM',()=>{}); console.log(JSON.stringify({type:'turn.started'})); setInterval(()=>{},100);",
      { signal: controller.signal, onProgress: () => controller.abort() },
    ),
  ).rejects.toMatchObject({ code: 'CANCELLED' });
  await expect(
    run(
      "console.log(JSON.stringify({type:'item.started',item:{type:'command_execution'}})); setInterval(()=>{},100);",
    ),
  ).rejects.toMatchObject({ code: 'PROVIDER_TOOLS' });
});
it('rejects an incomplete successful process exit and sanitizes provider diagnostics', async () => {
  await expect(run('process.stdin.resume();')).rejects.toMatchObject({ code: 'PROVIDER_ERROR' });
  await expect(
    run("console.error('401 authentication failed private-token'); process.exit(1);"),
  ).rejects.toMatchObject({
    code: 'PROVIDER_AUTH',
    message: 'Codex needs ChatGPT authentication. Run codex login in your terminal.',
  });
});

it.skipIf(process.platform === 'win32')(
  'cancels wrapper descendants even when they do not inherit its stdio',
  async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'folio-process-test-'));
    const file = path.join(directory, 'child.pid');
    const controller = new AbortController();
    let pid: number | undefined;
    try {
      const descendant = `
      process.on('SIGTERM', () => {});
      require('fs').writeFileSync(${JSON.stringify(file)}, String(process.pid));
      setInterval(() => {}, 100);
    `;
      const wrapper = `
      require('child_process').spawn(process.execPath, ['-e', ${JSON.stringify(descendant)}], {stdio:'ignore'});
      const timer = setInterval(() => {
        if (require('fs').existsSync(${JSON.stringify(file)})) {
          clearInterval(timer);
          console.log(JSON.stringify({type:'turn.started'}));
        }
      }, 10);
      setInterval(() => {}, 100);
    `;
      await expect(
        run(wrapper, {
          signal: controller.signal,
          onProgress: () => controller.abort(),
        }),
      ).rejects.toMatchObject({ code: 'CANCELLED' });
      pid = Number(await readFile(file, 'utf8'));
      await vi.waitFor(
        () => {
          expect(() => process.kill(pid!, 0)).toThrow();
        },
        { timeout: 1500, interval: 30 },
      );
    } finally {
      if (pid) {
        try {
          process.kill(pid, 'SIGKILL');
        } catch {}
      }
      await rm(directory, { recursive: true, force: true });
    }
  },
);
