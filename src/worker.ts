import { loadEnv } from './core/env';
import { initialize } from './core/store';
import { runWorker } from './core/queue';
loadEnv();
initialize();
const controller = new AbortController();
process.on('SIGINT', () => controller.abort());
process.on('SIGTERM', () => controller.abort());
await runWorker({ signal: controller.signal });
