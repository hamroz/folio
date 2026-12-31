#!/usr/bin/env node
// ATS parse check for an exported CV or cover letter PDF.
// Usage: node scripts/ats-check.mjs <cv.pdf> [--keywords "Python,Django,CI/CD"] [--title "Backend Engineer"]
//        node scripts/ats-check.mjs <letter.pdf> --letter
// --title is the posting's title: the check wants the same role family in the CV
// headline (Engineer/Developer, Analyst/Specialist...), not the title verbatim,
// and fails a seniority level (Senior, Lead, II...) in the headline.
import { existsSync, readFileSync } from "node:fs";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { PDFDocument, PDFDict, PDFName, PDFArray, PDFRef } from "pdf-lib";

// Optional per-user language rules (see docs/profile.example.md §9), read from .env.local or .env.
for (const f of [".env.local", ".env"]) if (existsSync(f)) process.loadEnvFile(f);
const languageList = (name) => (process.env[name] || "").split(",").map((v) => v.trim()).filter(Boolean);
const escapeRe = (v) => v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Structure checks: what upload validators and AI/ATS parsers rely on beyond the visible text.
async function structure(bytes) {
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
  const ctx = pdf.context;
  const deref = (v) => (v instanceof PDFRef ? ctx.lookup(v) : v);
  const fonts = [];
  for (const [, obj] of ctx.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFDict) || obj.get(PDFName.of("Type"))?.toString() !== "/Font") continue;
    const subtype = obj.get(PDFName.of("Subtype"))?.toString();
    if (subtype === "/CIDFontType0" || subtype === "/CIDFontType2") continue; // checked via their Type0 parent
    let descriptorHost = obj;
    if (subtype === "/Type0") {
      const desc = deref(obj.get(PDFName.of("DescendantFonts")));
      descriptorHost = desc instanceof PDFArray ? deref(desc.get(0)) : obj;
    }
    const fd = deref(descriptorHost.get(PDFName.of("FontDescriptor")));
    const embedded = !!(fd && ["FontFile", "FontFile2", "FontFile3"].some((k) => fd.get(PDFName.of(k))));
    fonts.push({
      name: obj.get(PDFName.of("BaseFont"))?.toString() || "?",
      embedded,
      toUnicode: !!obj.get(PDFName.of("ToUnicode")),
    });
  }
  const uris = [];
  for (const [, obj] of ctx.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFDict)) continue;
    const action = deref(obj.get(PDFName.of("A")));
    if (action instanceof PDFDict) {
      const uri = action.get(PDFName.of("URI"));
      if (uri) uris.push(uri.decodeText ? uri.decodeText() : uri.toString());
    }
  }
  const catalog = pdf.catalog;
  const markInfo = deref(catalog.get(PDFName.of("MarkInfo")));
  const info = { title: pdf.getTitle() || "", author: pdf.getAuthor() || "", subject: pdf.getSubject() || "" };
  return {
    fonts,
    uris,
    tagged: !!catalog.get(PDFName.of("StructTreeRoot")) && markInfo?.get(PDFName.of("Marked"))?.toString() === "true",
    outline: !!catalog.get(PDFName.of("Outlines")),
    lang: catalog.get(PDFName.of("Lang"))?.toString() || "",
    info,
  };
}

const args = process.argv.slice(2);
const FLAGS = ["--letter"];
const file = args.find((a, i) => !a.startsWith("--") && !(args[i - 1]?.startsWith("--") && !FLAGS.includes(args[i - 1])));
const opt = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : ""; };
const letter = args.includes("--letter");
if (!file) { console.error("usage: ats-check.mjs <cv.pdf> [--keywords a,b,c] [--title \"Role\"] | <letter.pdf> --letter"); process.exit(2); }

const bytes = readFileSync(file);
const s = await structure(bytes);
const doc = await getDocument({ data: new Uint8Array(bytes), useSystemFonts: true }).promise;
let text = "";
for (let p = 1; p <= doc.numPages; p++) {
  const content = await (await doc.getPage(p)).getTextContent();
  // Reading order as an ATS sees it: the order text items appear in the content stream.
  text += content.items.map((i) => i.str + (i.hasEOL ? "\n" : " ")).join("") + "\n";
}
const flat = text.replace(/\s+/g, " ");
const lower = flat.toLowerCase();

const results = [];
const check = (name, ok, detail = "") => results.push({ name, ok, detail });

check("Text layer extractable", flat.length > 400, `${flat.length} chars`);
const maxPages = letter ? 1 : 2;
check(`Page count ≤ ${maxPages}`, doc.numPages <= maxPages, `${doc.numPages} page(s)`);
check("Email present", /[\w.+-]+@[\w-]+\.[\w.]+/.test(flat));
check("Phone present", /\+?\d[\d\s().-]{8,}\d/.test(flat));
check("No unmapped glyphs", !/[-�]/.test(flat), "private-use or replacement characters break parsing");
check("No ligature/odd bullets", !/[ﬀ-ﬆ]/.test(flat), "ligatures can split keywords");
if (!letter)
  for (const h of ["experience", "education", "skills"]) {
    check(`Heading "${h}"`, new RegExp(`(^|\\s)${h}(\\s|$)`, "i").test(flat));
  }
// Internal confidence markers from fact labels, e.g. "Kubernetes (hands-on, light)".
const markers = [...new Set(flat.match(/\((?:[^()]*;\s*)?(?:hands-on(?:,\s*light)?|light)\)|\bhands-on,\s*light\b/gi) || [])];
check("No internal markers", !markers.length, markers.length ? `remove: ${markers.join(", ")}` : '"(light)" / "hands-on" labels');
const unembedded = s.fonts.filter((f) => !f.embedded).map((f) => f.name);
const noMap = s.fonts.filter((f) => !f.toUnicode).map((f) => f.name);
check("Fonts embedded", s.fonts.length > 0 && !unembedded.length, unembedded.length ? `not embedded: ${unembedded.join(", ")} (uploaders may call the file corrupted)` : `${s.fonts.length} font(s)`);
check("ToUnicode maps on all fonts", !noMap.length, noMap.length ? `missing: ${noMap.join(", ")} (text may extract as garbage)` : "exact text extraction");
check("Tagged PDF (structure tree)", s.tagged, s.tagged ? "headings, paragraphs, lists tagged" : "untagged: parsers must guess structure");
check("Document language set", !!s.lang, s.lang);
check("Metadata plain ASCII", Object.values(s.info).every((v) => /^[\x20-\x7e]*$/.test(v)), JSON.stringify(s.info.title));
// Rendering defects: a label that went missing leaves a colon with nothing before
// it ("Languages : C1; : A2"), and template placeholders can leak into text.
const blankLabels = [...new Set(flat.match(/(?:^|[;,|·]|\s{2,}|\s)\s*:\s*\S{1,20}/g) || [])]
  .filter((m) => /(?:^|[;,|·\s])\s*:\s/.test(m));
check("No blank labels", !blankLabels.length, blankLabels.length ? `label missing before: ${blankLabels.slice(0, 3).map((m) => JSON.stringify(m.trim())).join(", ")}` : "every \"Label: value\" has its label");
const placeholders = [...new Set(flat.match(/\b(?:undefined|null|NaN|TODO|TBD|lorem ipsum)\b|\[object Object\]|\{\{|\}\}/gi) || [])];
check("No placeholder tokens", !placeholders.length, placeholders.length ? `found: ${placeholders.join(", ")}` : "");
check(
  "No job-application bot mentioned",
  !/\b(?:job[- ]application workflow|auto[- ]apply|daily[- ]apply)\b/i.test(flat),
  "never advertise a job-application automation bot on a CV or letter",
);
if (!letter) {
  // Project/portfolio URLs shown in text should be clickable PDF URI links.
  const visibleUrls = [...new Set(flat.match(/\b(?:github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+|[a-z0-9-]+\.vercel\.app)\b/gi) || [])];
  if (visibleUrls.length) {
    const uriBlob = s.uris.join(" ").toLowerCase();
    const unlinked = visibleUrls.filter((u) => !uriBlob.includes(u.toLowerCase()));
    check("Project URLs clickable", !unlinked.length, unlinked.length ? `plain text only: ${unlinked.join(", ")}` : `${visibleUrls.length} link(s) clickable`);
  }
}
if (!letter) {
  // Every CV states its languages by name with a level, e.g. "English: C1; Spanish: B2".
  // The Languages section, not a skills row like "Languages & ML: Python, ...":
  // the occurrence whose next few words carry a CEFR level.
  const langLine = [...flat.matchAll(/Languages\s+(?=(.{0,120}))/g)].map((m) => m[1])
    .find((t) => /^.{0,40}\b(?:A1|A2|B1|B2|C1|C2|Native)\b/.test(t)) || "";
  const levels = (langLine.match(/\b(?:A1|A2|B1|B2|C1|C2|Native)\b/g) || []).length;
  const named = (langLine.match(/[A-Z][a-z]+:\s*(?:A1|A2|B1|B2|C1|C2|Native)\b/g) || []).length;
  check("Languages named with levels", !!langLine && levels > 0 && named === levels, langLine ? `"${langLine.slice(0, 60).trim()}"` : "no Languages section");
  for (const lang of languageList("FOLIO_REQUIRED_LANGUAGES"))
    check(`${lang} level stated`, new RegExp(`\\b${escapeRe(lang)}:?\\s*(?:A1|A2|B1|B2|C1|C2|Native)\\b`, "i").test(flat), "FOLIO_REQUIRED_LANGUAGES");
  for (const lang of languageList("FOLIO_EXCLUDED_LANGUAGES"))
    check(`${lang} not listed`, !new RegExp(`\\b${escapeRe(lang)}\\b`, "i").test(flat), "FOLIO_EXCLUDED_LANGUAGES");
}
if (!letter) {
  check("Dates parseable", /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* \d{4}/.test(flat), "Mon YYYY format");
  // Check Experience section date ranges are in reverse-chronological order.
  const expSlice = flat.match(/\bExperience\b([\s\S]*?)(?:\b(?:Selected Projects|Projects|Education|Technical Skills|Skills|Certifications|Languages)\b|$)/i)?.[1] || "";
  const ranges = [...expSlice.matchAll(/\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4}\s*[–-]\s*((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4}|Present)\b/gi)];
  const months = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  const ranks = ranges.map((m) => {
    const end = m[1];
    if (/present/i.test(end)) return 999999;
    const p = end.match(/(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+(\d{4})/i);
    return p ? Number(p[2]) * 100 + months[p[1].slice(0, 3).toLowerCase()] : 0;
  });
  let ordered = true;
  for (let i = 1; i < ranks.length; i++) if (ranks[i] > ranks[i - 1]) ordered = false;
  if (ranks.length >= 2) {
    check("Experience reverse-chronological", ordered, ordered ? `${ranks.length} roles ordered` : `out of order: ${ranges.map((r) => r[0]).join(" -> ")}`);
  }
}

// Role family instead of the posting's exact title: the headline names an honest
// role ("Security Engineer · ...") and never claims a level the experience lacks.
const FAMILIES = [
  ["engineer", "developer", "programmer"],
  ["analyst", "specialist", "consultant"],
  ["architect"],
  ["administrator", "admin", "operator"],
  ["scientist", "researcher"],
];
const LEVEL = /\b(senior|sr\.?|lead|principal|staff|head of|director|chief|vp|ii|iii|iv)\b/i;
// Name, then headline: the first two extracted lines (fallback: first 200 chars).
const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
const head = lines.length >= 2 ? lines.slice(0, 2).join(" ") : flat.slice(0, 200);
if (!letter) {
  const level = head.match(LEVEL);
  check("No seniority level in headline", !level, level ? `"${level[0]}" in the headline; use the role family without a level` : "");
}
const title = opt("title");
if (title && !letter) {
  const words = title.toLowerCase().split(/[^a-z]+/);
  const family = FAMILIES.find((f) => f.some((w) => words.includes(w)));
  if (family) {
    const hit = family.find((w) => new RegExp(`\\b${w}\\b`, "i").test(head));
    check(`Role family of "${title}" in headline`, !!hit, hit ? `"${hit}"` : `expected one of: ${family.join(", ")}`);
  } else check(`Role family of "${title}" in headline`, true, "no known role noun in the title; check by hand");
}

const keywords = letter ? [] : opt("keywords").split(",").map((k) => k.trim()).filter(Boolean);
let hit = 0;
const kwRows = keywords.map((k) => {
  const n = lower.split(k.toLowerCase()).length - 1;
  if (n > 0) hit++;
  return { k, n };
});
if (keywords.length) {
  const pct = Math.round((hit / keywords.length) * 100);
  check("Keyword match ≥ 75% (honest evidence only)", pct >= 75, `${hit}/${keywords.length} = ${pct}%`);
  const thin = kwRows.filter((r) => r.n === 1).map((r) => r.k);
  if (thin.length) console.log(`NOTE  Keywords appearing once (add to a bullet only if backed by real work): ${thin.join(", ")}`);
}

for (const r of results) console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name}${r.detail ? ` — ${r.detail}` : ""}`);
if (kwRows.length) console.log("\nKeyword counts: " + kwRows.map((r) => `${r.k}=${r.n}`).join(", "));
console.log("\n--- text as an ATS reads it (first 1500 chars) ---\n" + text.slice(0, 1500));
process.exit(results.every((r) => r.ok) ? 0 : 1);
