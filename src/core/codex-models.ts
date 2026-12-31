import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { z } from 'zod';
import { AppError, get } from './store';

const modelSchema = z.object({
  model: z.string(),
  displayName: z.string(),
  isDefault: z.boolean(),
});
export type CodexModel = { id: string; name: string; isDefault: boolean };
let cache: { executable: string; expires: number; models: CodexModel[] } | undefined;
export async function codexModels(refresh = false): Promise<CodexModel[]> {
  const executable = get('settings', 'local').codexPath;
  if (!refresh && cache?.executable === executable && cache.expires > Date.now())
    return cache.models;
  const cwd = await mkdtemp(path.join(tmpdir(), 'folio-models-'));
  try {
    const models = await new Promise<CodexModel[]>((resolve, reject) => {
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
      // Only initialize and model/list are sent. No thread, prompt, or tool execution is started.
      const child = spawn(
        executable,
        ['app-server', '--stdio', '-c', 'forced_login_method="chatgpt"'],
        { cwd, env, stdio: ['pipe', 'pipe', 'pipe'] },
      );
      let pending = '',
        done = false;
      const finish = (result?: CodexModel[]) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        child.kill();
        if (result?.length) resolve(result);
        else
          reject(
            new AppError(
              'Could not load Codex models. Check the executable and run codex login, or enter a model ID manually.',
              502,
              'PROVIDER_MODELS',
            ),
          );
      };
      const timer = setTimeout(() => finish(), 15000);
      const send = (message: unknown) => child.stdin.write(JSON.stringify(message) + '\n');
      child.stdin.on('error', () => finish());
      child.on('error', () => finish());
      child.on('close', () => finish());
      child.stderr.resume();
      child.stdout.on('data', (chunk) => {
        pending += chunk.toString();
        if (pending.length > 2_000_000) return finish();
        let newline;
        while ((newline = pending.indexOf('\n')) >= 0) {
          const line = pending.slice(0, newline);
          pending = pending.slice(newline + 1);
          try {
            const message = JSON.parse(line);
            if (message.id === 1) {
              if (message.error) return finish();
              send({ method: 'initialized', params: {} });
              send({ id: 2, method: 'model/list', params: { limit: 100, includeHidden: false } });
            }
            if (message.id === 2) {
              const result = z.array(modelSchema).safeParse(message.result?.data);
              finish(
                result.success
                  ? result.data.map((m) => ({
                      id: m.model,
                      name: m.displayName,
                      isDefault: m.isDefault,
                    }))
                  : undefined,
              );
            }
          } catch {
            finish();
          }
        }
      });
      send({
        id: 1,
        method: 'initialize',
        params: { clientInfo: { name: 'folio_models', title: 'Folio', version: '1.0.0' } },
      });
    });
    cache = { executable, expires: Date.now() + 300_000, models };
    return models;
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}
