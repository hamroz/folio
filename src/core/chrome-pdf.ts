// Headless Chrome PDF engine. Chrome produces the most machine-readable PDFs:
// tagged structure (headings, paragraphs, lists), embedded font subsets with
// ToUnicode maps, a heading outline and real link annotations. One browser is
// kept alive per process and spoken to over the DevTools pipe, so each render
// costs a page, not a browser launch.
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import type { Readable, Writable } from 'node:stream';

const IDLE_MS = 20_000;
const RENDER_TIMEOUT_MS = 45_000;

export function findChrome(): string | undefined {
  const fromEnv = process.env.FOLIO_CHROME_PATH;
  if (fromEnv && existsSync(fromEnv)) return fromEnv;
  const candidates = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/snap/bin/chromium',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  ];
  const found = candidates.find((c) => existsSync(c));
  if (found) return found;
  // Playwright's bundled Chromium, if installed for another tool.
  const caches = [
    path.join(homedir(), 'Library/Caches/ms-playwright'),
    path.join(homedir(), '.cache/ms-playwright'),
  ];
  for (const cache of caches) {
    if (!existsSync(cache)) continue;
    for (const dir of readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse()) {
      for (const rel of [
        'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
        'chrome-mac/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
        'chrome-mac/Chromium.app/Contents/MacOS/Chromium',
        'chrome-linux64/chrome',
        'chrome-linux/chrome',
      ]) {
        const p = path.join(cache, dir, rel);
        if (existsSync(p)) return p;
      }
    }
  }
  return undefined;
}

type Pending = { resolve: (v: any) => void; reject: (e: Error) => void };

class Browser {
  private nextId = 1;
  private pending = new Map<number, Pending>();
  private buffer = '';
  private idle?: NodeJS.Timeout;
  private active = 0;
  closed = false;

  constructor(
    private child: ChildProcess,
    private userDataDir: string,
  ) {
    const out = child.stdio[4] as Readable;
    out.setEncoding('utf8');
    out.on('data', (chunk: string) => this.onData(chunk));
    child.once('exit', () => this.dispose(new Error('Chrome exited.')));
    child.once('error', (error) => this.dispose(error));
  }

  private onData(chunk: string) {
    this.buffer += chunk;
    let end: number;
    while ((end = this.buffer.indexOf('\0')) >= 0) {
      const raw = this.buffer.slice(0, end);
      this.buffer = this.buffer.slice(end + 1);
      let message: any;
      try {
        message = JSON.parse(raw);
      } catch {
        continue;
      }
      if (message.id && this.pending.has(message.id)) {
        const p = this.pending.get(message.id)!;
        this.pending.delete(message.id);
        if (message.error) p.reject(new Error(`Chrome: ${message.error.message}`));
        else p.resolve(message.result);
      }
    }
  }

  send(method: string, params: Record<string, unknown> = {}, sessionId?: string): Promise<any> {
    if (this.closed) return Promise.reject(new Error('Chrome is closed.'));
    const id = this.nextId++;
    const payload = JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) });
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      (this.child.stdio[3] as Writable).write(payload + '\0');
    });
  }

  // Pipes keep Node's event loop alive only while work is in flight, so an
  // idle CLI process can exit without waiting for the browser.
  setRef(on: boolean) {
    for (const stream of [this.child.stdio[3], this.child.stdio[4]] as any[])
      on ? stream?.ref?.() : stream?.unref?.();
  }

  begin() {
    this.active++;
    this.setRef(true);
    if (this.idle) clearTimeout(this.idle);
  }

  end() {
    this.active--;
    if (this.active > 0) return;
    this.setRef(false);
    this.idle = setTimeout(() => this.close(), IDLE_MS);
    this.idle.unref();
  }

  close() {
    if (this.closed) return;
    this.send('Browser.close').catch(() => {});
    setTimeout(() => this.child.kill('SIGKILL'), 2000).unref();
    this.dispose(new Error('Chrome closed.'));
  }

  dispose(error: Error) {
    if (this.closed) return;
    this.closed = true;
    for (const p of this.pending.values()) p.reject(error);
    this.pending.clear();
    try {
      rmSync(this.userDataDir, { recursive: true, force: true });
    } catch {}
    if (current === this) current = undefined;
  }

  kill() {
    try {
      this.child.kill('SIGKILL');
    } catch {}
    this.dispose(new Error('Chrome killed.'));
  }
}

let current: Browser | undefined;
let starting: Promise<Browser> | undefined;
let exitHookInstalled = false;

async function browser(): Promise<Browser> {
  if (current && !current.closed) return current;
  if (starting) return starting;
  const executable = findChrome();
  if (!executable) throw new Error('Chrome or Chromium was not found. Set FOLIO_CHROME_PATH.');
  starting = (async () => {
    const userDataDir = mkdtempSync(path.join(tmpdir(), 'folio-chrome-'));
    const child = spawn(
      executable,
      [
        '--headless=new',
        '--remote-debugging-pipe',
        `--user-data-dir=${userDataDir}`,
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-gpu',
        '--disable-extensions',
        '--disable-background-networking',
        '--disable-sync',
        '--mute-audio',
        '--hide-scrollbars',
        'about:blank',
      ],
      { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] },
    );
    child.unref();
    const instance = new Browser(child, userDataDir);
    if (!exitHookInstalled) {
      exitHookInstalled = true;
      process.once('exit', () => current?.kill());
    }
    await withTimeout(instance.send('Browser.getVersion'), 15_000, 'Chrome did not start.');
    instance.setRef(false);
    current = instance;
    return instance;
  })();
  try {
    return await starting;
  } finally {
    starting = undefined;
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: NodeJS.Timeout;
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), ms);
      timer.unref();
    }),
  ]).finally(() => clearTimeout(timer));
}

/** Render a full HTML document to a tagged PDF. Page size and margins come from the CSS @page rule. */
export async function htmlToPdf(html: string): Promise<Buffer> {
  const b = await browser();
  b.begin();
  let targetId: string | undefined;
  try {
    const work = (async () => {
      ({ targetId } = await b.send('Target.createTarget', { url: 'about:blank' }));
      const { sessionId } = await b.send('Target.attachToTarget', { targetId, flatten: true });
      await b.send('Page.enable', {}, sessionId);
      const { frameTree } = await b.send('Page.getFrameTree', {}, sessionId);
      await b.send('Page.setDocumentContent', { frameId: frameTree.frame.id, html }, sessionId);
      await b.send(
        'Runtime.evaluate',
        {
          expression:
            'Promise.all([document.fonts.ready, ...[...document.images].map(i => i.decode().catch(() => {}))]).then(() => true)',
          awaitPromise: true,
        },
        sessionId,
      );
      const { data } = await b.send(
        'Page.printToPDF',
        {
          preferCSSPageSize: true,
          printBackground: true,
          displayHeaderFooter: false,
          generateTaggedPDF: true,
          generateDocumentOutline: true,
          marginTop: 0,
          marginBottom: 0,
          marginLeft: 0,
          marginRight: 0,
        },
        sessionId,
      );
      return Buffer.from(data, 'base64');
    })();
    return await withTimeout(work, RENDER_TIMEOUT_MS, 'Chrome PDF rendering timed out.');
  } catch (error) {
    b.kill();
    throw error;
  } finally {
    if (targetId && !b.closed) b.send('Target.closeTarget', { targetId }).catch(() => {});
    b.end();
  }
}

/** Close the shared browser now (tests and CLI shutdown). */
export function closeChrome() {
  current?.close();
}
