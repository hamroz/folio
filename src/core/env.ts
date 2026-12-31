import { existsSync } from 'node:fs';
export function loadEnv() {
  for (const filename of ['.env.local', '.env'])
    if (existsSync(filename)) process.loadEnvFile(filename);
}
