#!/usr/bin/env node
// Finds new job postings for the /apply workflow. No AI, no dependencies:
// reads public Greenhouse/Ashby/Personio boards and the Arbeitnow Germany feed,
// keeps junior–mid engineering, AI and security roles in the locations set by
// `locationPattern` in the sources file,
// and skips URLs already listed in the seen file.
//
//   node scripts/job-scan.mjs [--seen path] [--days 14] [--update-seen]
//
// Prints a JSON array of candidates to stdout.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? fallback : args[i + 1];
};
const seenFile = opt('seen', '.job-scan/seen.txt');
const maxAgeDays = Number(opt('days', '14'));
// Your own list in personal/job-sources.json (gitignored) wins over the example in scripts/.
const personalSources = new URL('../personal/job-sources.json', import.meta.url);
const sources = JSON.parse(
  readFileSync(existsSync(personalSources) ? personalSources : new URL('./job-sources.json', import.meta.url), 'utf8'),
);

const role =
  /engineer|developer|entwickler|software|backend|back-end|full.?stack|frontend|web|platform|devops|\bsre\b|reliability|security|\bsoc\b|cyber|pentest|penetration|\bai\b|\bml\b|llm|machine learning|automation|integration|python|php|django|node/i;
const excludedTitle =
  /senior|\bsr\.?\b|staff|principal|\blead\b|head of|director|manager|\bvp\b|werkstudent|working student|intern\b|internship|praktik|student|thesis|ausbildung|apprentice|sales|account exec|recruit|marketing|legal|designer|product owner/i;
// Locations to keep, as a case-insensitive regex in the sources file (default: any location).
const place = new RegExp(sources.locationPattern || '.', 'i');
const germanRequired =
  /fließend(?:e|es)? deutsch|verhandlungssicher|sehr gute deutschkenntnisse|deutsch (?:auf )?(?:c1|c2|b2)|german (?:\(?c1|c2|b2)|fluent (?:in )?german|business[- ]fluent german|native german|german (?:is )?(?:required|mandatory|a must)|excellent german/i;

const text = (html = '') =>
  html
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/<\/(p|li|h\d|div)>|<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
// Rough share of common German function words: flags German-language postings.
const germanShare = (t) => {
  const words = t.toLowerCase().match(/\b[a-zäöüß]+\b/g) || [];
  const hits = words.filter((w) =>
    ['und', 'die', 'der', 'das', 'mit', 'für', 'wir', 'sie', 'ist', 'bei', 'oder'].includes(w),
  ).length;
  return words.length ? hits / words.length : 0;
};

async function json(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return JSON.parse(await res.text());
}

const found = [];
const errors = [];
const add = (job) => {
  const description = job.description || '';
  found.push({
    ...job,
    germanRequired: germanRequired.test(description),
    germanPosting: germanShare(description) > 0.06,
    description: description.slice(0, 4000),
  });
};

await Promise.all([
  ...sources.greenhouse.map(async (slug) => {
    try {
      const d = await json(`https://boards-api.greenhouse.io/v1/boards/${slug}/jobs?content=true`);
      for (const j of d.jobs || [])
        add({
          source: 'greenhouse',
          company: j.company_name || slug,
          title: j.title,
          location: j.location?.name || '',
          url: j.absolute_url,
          posted: j.first_published || j.updated_at || '',
          description: text(j.content),
        });
    } catch (e) {
      errors.push(`greenhouse ${slug}: ${e.message}`);
    }
  }),
  ...sources.ashby.map(async (slug) => {
    try {
      const d = await json(`https://api.ashbyhq.com/posting-api/job-board/${slug}`);
      for (const j of d.jobs || [])
        add({
          source: 'ashby',
          company: slug,
          title: j.title,
          location: [j.location, ...(j.secondaryLocations || []).map((l) => l.location)]
            .concat(j.isRemote ? ['Remote'] : [])
            .filter(Boolean)
            .join('; '),
          url: j.jobUrl,
          posted: j.publishedAt || '',
          description: j.descriptionPlain || text(j.descriptionHtml),
        });
    } catch (e) {
      errors.push(`ashby ${slug}: ${e.message}`);
    }
  }),
  ...sources.personio.map(async (slug) => {
    try {
      const url = `https://${slug}.jobs.personio.de/xml`;
      const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
      if (!res.ok) throw new Error(`${res.status} ${url}`);
      const xml = await res.text();
      const tag = (block, name) =>
        (new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(block)?.[1] || '')
          .replace(/^<!\[CDATA\[|\]\]>$/g, '')
          .trim();
      for (const [, position] of xml.matchAll(/<position>([\s\S]*?)<\/position>/g)) {
        const id = tag(position, 'id');
        add({
          source: 'personio',
          company: tag(position, 'subcompany') || slug,
          title: text(tag(position, 'name')),
          location: [...position.matchAll(/<office>([\s\S]*?)<\/office>/g)]
            .map((m) => text(m[1]))
            .join('; '),
          url: `https://${slug}.jobs.personio.de/job/${id}`,
          posted: tag(position, 'createdAt'),
          // Some boards publish no description; keep the structured fields.
          description: [
            ...[...position.matchAll(/<value>([\s\S]*?)<\/value>/g)].map((m) =>
              text(m[1].replace(/^\s*<!\[CDATA\[|\]\]>\s*$/g, '')),
            ),
            ...['seniority', 'yearsOfExperience', 'employmentType', 'keywords']
              .map((f) => (tag(position, f) ? `${f}: ${tag(position, f)}` : ''))
              .filter(Boolean),
          ].join('\n'),
        });
      }
    } catch (e) {
      errors.push(`personio ${slug}: ${e.message}`);
    }
  }),
  ...Array.from({ length: sources.arbeitnowPages }, (_, i) =>
    (async () => {
      try {
        const d = await json(`https://www.arbeitnow.com/api/job-board-api?page=${i + 1}`);
        for (const j of d.data || [])
          add({
            source: 'arbeitnow',
            company: j.company_name,
            title: j.title,
            location: [j.location, j.remote ? 'Remote' : ''].filter(Boolean).join('; '),
            url: j.url,
            posted: j.created_at ? new Date(j.created_at * 1000).toISOString() : '',
            description: text(j.description),
          });
      } catch (e) {
        errors.push(`arbeitnow page ${i + 1}: ${e.message}`);
      }
    })(),
  ),
]);

const seen = new Set(
  existsSync(seenFile) ? readFileSync(seenFile, 'utf8').split('\n').filter(Boolean) : [],
);
const cutoff = Date.now() - maxAgeDays * 86400000;
const candidates = found.filter(
  (j) =>
    j.url &&
    !seen.has(j.url) &&
    role.test(j.title) &&
    !excludedTitle.test(j.title) &&
    place.test(j.location || 'remote') &&
    (!j.posted || Date.parse(j.posted) >= cutoff),
);
const unique = [...new Map(candidates.map((j) => [j.url, j])).values()];

if (args.includes('--update-seen')) {
  mkdirSync(path.dirname(seenFile), { recursive: true });
  writeFileSync(seenFile, [...seen, ...unique.map((j) => j.url)].join('\n') + '\n');
}
process.stderr.write(
  `scanned ${found.length} postings, ${unique.length} new candidates` +
    (errors.length ? `; errors: ${errors.join(' | ')}` : '') +
    '\n',
);
process.stdout.write(JSON.stringify(unique, null, 2) + '\n');
