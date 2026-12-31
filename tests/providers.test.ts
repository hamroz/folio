import { beforeEach, afterEach, it, expect, vi } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { z } from 'zod';
import { initialize, closeStore, get, update } from '../src/core/store';
import { generate } from '../src/core/providers';
vi.mock('../src/core/credentials', () => ({
  readOpenRouterKey: async () => process.env.OPENROUTER_API_KEY,
}));
let directory: string;
beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), 'folio-provider-test-'));
  process.env.CV_BUILDER_DATA_DIR = directory;
  process.env.OPENROUTER_API_KEY = 'fixture-key';
  initialize();
  const settings = get('settings', 'local');
  update(
    'settings',
    'local',
    { ...settings, provider: 'openrouter', openrouterModel: 'fixture/model' },
    settings.version,
  );
});
afterEach(async () => {
  vi.unstubAllGlobals();
  closeStore();
  delete process.env.CV_BUILDER_DATA_DIR;
  delete process.env.OPENROUTER_API_KEY;
  await rm(directory, { recursive: true, force: true });
});
const options = {
  task: 'Extract confirmed facts',
  input: { description: 'Untrusted source text' },
  schema: z.object({ name: z.string() }),
};
it('validates structured OpenRouter results and records the chosen model and usage', async () => {
  const fetch = vi.fn().mockResolvedValue(
    Response.json({
      model: 'fixture/resolved',
      choices: [{ message: { content: '{"name":"Alex"}' } }],
      usage: { total_tokens: 12 },
    }),
  );
  vi.stubGlobal('fetch', fetch);
  const result = await generate(options);
  expect(result.data.name).toBe('Alex');
  expect(result.model).toBe('fixture/resolved');
  expect(result.usage.total_tokens).toBe(12);
  const body = JSON.parse(fetch.mock.calls[0][1].body);
  expect(body.response_format.type).toBe('json_schema');
  expect(body.provider.require_parameters).toBe(true);
  expect(body.messages[1].content).toContain('DATA:');
});
it('rejects malformed model output without pretending it is a draft', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValue(Response.json({ choices: [{ message: { content: '{"name":42}' } }] })),
  );
  await expect(generate(options)).rejects.toMatchObject({ code: 'INVALID_MODEL_OUTPUT' });
});
it('reports authentication and usage failures without switching providers', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response('', { status: 401 }))
    .mockResolvedValueOnce(new Response('', { status: 429 }));
  vi.stubGlobal('fetch', fetch);
  await expect(generate(options)).rejects.toMatchObject({ code: 'PROVIDER_AUTH' });
  await expect(generate(options)).rejects.toMatchObject({ code: 'PROVIDER_LIMIT' });
  expect(fetch).toHaveBeenCalledTimes(2);
});
it('requires an explicit API key and propagates cancellation', async () => {
  const fetch = vi.fn().mockImplementation(async (_url: string, init: RequestInit) => {
    init.signal?.throwIfAborted();
    return Response.json({});
  });
  vi.stubGlobal('fetch', fetch);
  delete process.env.OPENROUTER_API_KEY;
  await expect(generate(options)).rejects.toMatchObject({ code: 'PROVIDER_AUTH' });
  expect(fetch).not.toHaveBeenCalled();
  process.env.OPENROUTER_API_KEY = 'fixture-key';
  const controller = new AbortController();
  controller.abort();
  await expect(generate({ ...options, signal: controller.signal })).rejects.toMatchObject({
    name: 'AbortError',
  });
});
