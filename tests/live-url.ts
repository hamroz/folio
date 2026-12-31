// Optional external network check for Node's pinned DNS transport behavior.
import { fetchPublicPage } from '../src/core/intake';
const result = await fetchPublicPage('https://example.com');
if (!result.html.includes('Example Domain'))
  throw new Error('Public page was not retrieved correctly.');
console.log(JSON.stringify({ ok: true, url: result.url, bytes: result.html.length }));
