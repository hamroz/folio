import { beforeEach, afterEach, it, expect, vi } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import { initialize, closeStore } from '../src/core/store';
import { dispatch, state } from '../src/core/service';
import { readOpenRouterKey, credentialStatus } from '../src/core/credentials';
import { backup } from '../src/core/backup';

const vault = vi.hoisted(() => ({ values: new Map<string, string>(), fail: false }));
vi.mock('@napi-rs/keyring', () => ({
  AsyncEntry: class {
    constructor(
      private service: string,
      private account: string,
    ) {}
    async getPassword() {
      if (vault.fail) throw new Error('private native diagnostic');
      return vault.values.get(this.service + this.account);
    }
    async setPassword(value: string) {
      if (vault.fail) throw new Error(value);
      vault.values.set(this.service + this.account, value);
    }
    async deleteCredential() {
      if (vault.fail) throw new Error('private native diagnostic');
      return vault.values.delete(this.service + this.account);
    }
  },
}));
let directory: string;
const key = 'test-only-private-key-123456789';
beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), 'folio-credentials-'));
  process.env.CV_BUILDER_DATA_DIR = directory;
  delete process.env.OPENROUTER_API_KEY;
  vault.values.clear();
  vault.fail = false;
  initialize();
});
afterEach(async () => {
  closeStore();
  delete process.env.CV_BUILDER_DATA_DIR;
  delete process.env.OPENROUTER_API_KEY;
  await rm(directory, { recursive: true, force: true });
});
it('saves, replaces and removes keys without exposing them in responses, records or backups', async () => {
  expect(await dispatch('credentials.save', { key })).toEqual({ saved: true });
  expect(await readOpenRouterKey()).toBe(key);
  expect(await credentialStatus()).toEqual({
    saved: true,
    configured: true,
    environment: false,
    available: true,
  });
  expect(JSON.stringify(state())).not.toContain(key);
  const zip = await JSZip.loadAsync(await backup());
  expect(await zip.file('manifest.json')!.async('string')).not.toContain(key);
  expect(Object.keys(zip.files)).toEqual(['manifest.json']);
  await dispatch('credentials.save', { key: key + '-replacement' });
  expect(await readOpenRouterKey()).toBe(key + '-replacement');
  expect(await dispatch('credentials.delete')).toEqual({ saved: false });
  expect(await readOpenRouterKey()).toBeUndefined();
});
it('isolates workspace keys and makes environment precedence explicit', async () => {
  await dispatch('credentials.save', { key });
  process.env.CV_BUILDER_DATA_DIR = path.join(directory, 'another-workspace');
  expect(await readOpenRouterKey()).toBeUndefined();
  process.env.CV_BUILDER_DATA_DIR = directory;
  process.env.OPENROUTER_API_KEY = 'environment-key';
  expect(await readOpenRouterKey()).toBe('environment-key');
  expect(await credentialStatus()).toMatchObject({ saved: true, environment: true });
});
it('reports locked-store and invalid-input failures without leaking or falsely claiming success', async () => {
  await expect(dispatch('credentials.save', { key: 'bad key' })).rejects.toThrow(
    'Enter a valid API key',
  );
  vault.fail = true;
  await expect(dispatch('credentials.save', { key })).rejects.toMatchObject({
    code: 'CREDENTIAL_STORE',
  });
  await expect(dispatch('credentials.delete')).rejects.toMatchObject({ code: 'CREDENTIAL_STORE' });
  await expect(readOpenRouterKey()).rejects.toMatchObject({ code: 'CREDENTIAL_STORE' });
  expect(await credentialStatus()).toMatchObject({ available: false, saved: false });
});
