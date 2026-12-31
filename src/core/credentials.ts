import { createHash } from 'node:crypto';
import { z } from 'zod';
import { AppError, dataDir } from './store';

// Only server/CLI code imports this module. Secrets never enter records or API responses.
async function entry() {
  const { AsyncEntry } = await import('@napi-rs/keyring');
  const workspace = createHash('sha256').update(dataDir()).digest('hex');
  return new AsyncEntry('Folio OpenRouter', workspace);
}
function unavailable() {
  return new AppError(
    'The OS credential store is unavailable or locked. Unlock it and retry.',
    503,
    'CREDENTIAL_STORE',
  );
}
export async function readOpenRouterKey(): Promise<string | undefined> {
  // An explicitly supplied environment key also supports headless installations.
  if (process.env.OPENROUTER_API_KEY) return process.env.OPENROUTER_API_KEY;
  try {
    return (await (await entry()).getPassword()) ?? undefined;
  } catch {
    throw unavailable();
  }
}
export async function credentialStatus() {
  const environment = Boolean(process.env.OPENROUTER_API_KEY);
  try {
    const saved = Boolean(await (await entry()).getPassword());
    return { configured: environment || saved, saved, environment, available: true };
  } catch {
    return { configured: environment, saved: false, environment, available: false };
  }
}
export async function saveOpenRouterKey(value: unknown) {
  const parsed = z.string().trim().min(20).max(512).regex(/^\S+$/).safeParse(value);
  if (!parsed.success)
    throw new AppError('Enter a valid API key (20–512 characters, no whitespace).');
  try {
    await (await entry()).setPassword(parsed.data);
  } catch {
    throw unavailable();
  }
  return { saved: true };
}
export async function deleteOpenRouterKey() {
  try {
    await (await entry()).deleteCredential();
  } catch {
    throw unavailable();
  }
  return { saved: false };
}
