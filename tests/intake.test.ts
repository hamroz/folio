import { afterEach, beforeEach, it, expect, vi } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { promises as dns } from 'node:dns';
import https from 'node:https';
import { initialize, closeStore } from '../src/core/store';
import { readJob, fetchPublicPage, htmlToText } from '../src/core/intake';
let directory: string;
beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), 'folio-intake-test-'));
  process.env.CV_BUILDER_DATA_DIR = directory;
  initialize();
});
afterEach(async () => {
  vi.restoreAllMocks();
  closeStore();
  delete process.env.CV_BUILDER_DATA_DIR;
  await rm(directory, { recursive: true, force: true });
});
function response(status: number, headers: Record<string, string>, body: string) {
  vi.spyOn(https, 'get').mockImplementation(((_url: URL, options: any, callback: any) => {
    const request = new EventEmitter() as any;
    request.setTimeout = () => request;
    request.destroy = (e: Error) => request.emit('error', e);
    queueMicrotask(() => {
      const res = new EventEmitter() as any;
      res.statusCode = status;
      res.headers = headers;
      callback(res);
      res.emit('data', Buffer.from(body));
      res.emit('end');
    });
    return request;
  }) as any);
}
it('prefers structured JobPosting data and preserves the original URL', async () => {
  vi.spyOn(dns, 'lookup').mockResolvedValue([{ address: '93.184.216.34', family: 4 }] as any);
  response(
    200,
    { 'content-type': 'text/html' },
    `<html><head><title>Careers</title><script type="application/ld+json">${JSON.stringify({ '@type': 'JobPosting', title: 'Security Engineer', hiringOrganization: { name: 'Structured Company' }, description: '<p>Build security tooling for internal services and work with the infrastructure team.</p><p>Requirements: security engineering and TypeScript experience. Submit your CV.</p>', jobLocation: { address: { addressLocality: 'Berlin', addressCountry: 'DE' } } })}</script></head><body>Unrelated page navigation</body></html>`,
  );
  const job = await readJob({ url: 'https://example.com/jobs/security?utm_source=fixture' });
  expect(job.company).toBe('Structured Company');
  expect(job.title).toBe('Security Engineer');
  expect(job.location).toBe('Berlin, DE');
  expect(job.description).toContain('security tooling');
  expect(job.originalUrl).toContain('utm_source');
  expect(job.url).not.toContain('utm_source');
});
it('validates redirect destinations before making another request', async () => {
  const lookup = vi
    .spyOn(dns, 'lookup')
    .mockResolvedValueOnce([{ address: '93.184.216.34', family: 4 }] as any)
    .mockResolvedValueOnce([{ address: '127.0.0.1', family: 4 }] as any);
  response(302, { location: 'https://internal.example/job' }, '');
  await expect(fetchPublicPage('https://example.com/job')).rejects.toThrow(/Private or local/);
  expect(lookup).toHaveBeenCalledTimes(2);
  expect(https.get).toHaveBeenCalledTimes(1);
});

it('flattens entity-encoded posting HTML into separate lines', () => {
  const encoded =
    '&lt;h2&gt;What you’ll bring&lt;/h2&gt;&lt;ul&gt;&lt;li&gt;Hardening with CIS&lt;/li&gt;&lt;li&gt;TCP/IP &amp;amp; DNS&lt;/li&gt;&lt;/ul&gt;';
  expect(htmlToText(encoded)).toBe('What you’ll bring\nHardening with CIS\nTCP/IP & DNS');
  expect(htmlToText('<p>Plain <strong>markup</strong></p><p>Second</p>')).toBe(
    'Plain markup\nSecond',
  );
});
