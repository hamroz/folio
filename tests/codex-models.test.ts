import { it, expect } from 'vitest';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { z } from 'zod';
import { initialize, get, update, closeStore } from '../src/core/store';
import { codexModels } from '../src/core/codex-models';
import { generate } from '../src/core/providers';

it('loads models without starting a turn and pins the recommended model for generation', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'folio-model-catalog-'));
  process.env.CV_BUILDER_DATA_DIR = directory;
  try {
    initialize();
    const executable = path.join(directory, 'fake-codex');
    await writeFile(
      executable,
      `#!/usr/bin/env node
const fs = require('fs');
const args = process.argv.slice(2);
if (args[0] === 'app-server') {
  require('readline').createInterface({ input: process.stdin }).on('line', line => {
    const m = JSON.parse(line);
    if (m.method === 'initialize') console.log(JSON.stringify({ id: m.id, result: {} }));
    else if (m.method === 'model/list') console.log(JSON.stringify({ id: m.id, result: { data: [{ model: 'test/recommended', displayName: 'Recommended model', isDefault: true }] } }));
    else if (m.method !== 'initialized') process.exit(1);
  });
} else {
  if (!args.includes('--ignore-user-config') || !args.includes('--sandbox') || args[args.indexOf('--model') + 1] !== 'test/recommended') process.exit(2);
  process.stdin.resume();
  process.stdin.on('end', () => { fs.writeFileSync(args[args.indexOf('-o') + 1], JSON.stringify({ text: 'done' })); console.log(JSON.stringify({ type: 'turn.completed', usage: { total_tokens: 1 } })); });
}
`,
      { mode: 0o700 },
    );
    const settings = get('settings', 'local');
    update(
      'settings',
      settings.id,
      { ...settings, codexPath: executable, codexModel: '' },
      settings.version,
    );
    expect(await codexModels(true)).toEqual([
      { id: 'test/recommended', name: 'Recommended model', isDefault: true },
    ]);
    const result = await generate({
      task: 'fixture',
      input: {},
      schema: z.object({ text: z.string() }),
    });
    expect(result.model).toBe('test/recommended');
    expect(result.data.text).toBe('done');
  } finally {
    closeStore();
    delete process.env.CV_BUILDER_DATA_DIR;
    await rm(directory, { recursive: true, force: true });
  }
});
