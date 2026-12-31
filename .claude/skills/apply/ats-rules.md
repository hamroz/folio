# ATS rules (all apply modes — experimental/cv-v2)

Every CV must parse cleanly in ATS tools (Workday, Greenhouse, Lever, Ashby, Personio, SmartRecruiters) **and** pass a skeptical human engineering review without looking keyword-stuffed. These rules apply to `/apply`, `/apply-force`, `/easy-apply`, `/auto-apply`, `/auto-apply-strat-focus`, and `/daily-apply`.

## Format (parse safety & scannability)

- Templates: only `general-technical` or `german-compact` (single-column semantic HTML, real text, no icons or tables). Never use a template with sidebars or multi-column grids.
- **Target 1 page** for startups/scale-ups and 0–3 year roles (`spacing: "compact"` renders inline headers and compact skill rows). Hard cap: **≤ 2 pages** for CV, **1 page** for cover letter.
- `photoAssetId` stays empty. No photo, no graphics, no skill bars or rating dots.
- Standard section titles only: **Experience, Projects, Education, Certifications, Technical Skills, Languages**. Summary is unlabeled text under the headline.
- Contact lines sit in the body (the engine does this), never in a header or footer.
- Dates always `"Mon YYYY – Mon YYYY"` (engine-rendered) in **strict reverse-chronological order**. Never leave an Experience entry with 0 bullets.
- Plain characters in text: `•` bullets only, straight `-` or en dash, no emoji, arrows, or decorative symbols. `**bold lead-ins**` are supported by the renderer (`<strong>` in PDF, bold runs in DOCX, stripped in TXT).
- Include clickable project links (`github.com/<user>/<repo>`, `*.vercel.app`; lead projects per `personal/profile.md` §6) on featured projects; `pdf-html.ts` converts them to real PDF URI annotations.
- Job titles stay exact (engine restores them). Never rename a title to match the posting.

## PDF engine (machine-readable output)

- `cv applications export` and the page counts in `applications write` render through **headless Chrome**: a tagged PDF (structure tree with H1 name, H2 sections, H3 entries, real lists and clickable links), embedded font subsets with ToUnicode maps, a heading outline, `lang=en`, and plain-ASCII metadata.
- Upload the exported PDF **as is**. Never re-save it with pdf-lib, Preview, "print to PDF" or an online converter, and never rename it.
- The react-pdf fallback is never silent: `cv applications export` refuses with `PDF_ENGINE_FALLBACK`. Fix Chrome and re-export; never force `FOLIO_PDF_ENGINE=react-pdf`.
- If `ats-check.mjs` FAILs on **Fonts embedded**, **Tagged PDF**, **Project URLs clickable**, or **Experience reverse-chronological**, fix and re-export before uploading.
- If a portal reports a "corrupted" file despite passing `ats-check.mjs`, export `--formats docx` and upload that instead.
- Never re-export an `Applied` application: the tracker preserves the exact PDFs sent.

## Keywords (honest evidence beats 100% stuffing)

1. Extract the posting's top hard skills, tools, frameworks, and domain terms.
2. **Evidence-only rule (strict):** Never list a keyword in the **Headline**, **Summary**, or **Core Skills** unless you can also mention it honestly inside an **Experience** or **Projects** bullet. `cv applications write` rejects unbacked phantom skills and blocks `(hands-on, light)` facts from Summary and Core Skills.
3. **Headline = honest role family + 3–4 evidence-backed keywords:** e.g. `"Full-Stack Engineer · TypeScript, Python, Django, Next.js"`, `"Software Engineer · TypeScript, Python, Applied AI, PostgreSQL"`. Never claim Senior, Lead, Principal, Staff, Head, Director, or II/III.
4. **Target ≥ 75% honest match** of supported posting keywords — do **not** pad unbacked tools to manufacture 90–100%. If fewer than ~65% of the posting's core must-haves are genuinely supported by real Experience/Project facts, the job is a **skip**, not a stuffing exercise.
5. **Spelling:** Match the posting's spelling and casing (`Node.js` vs `NodeJS`, `PostgreSQL` vs `Postgres`) for skills you genuinely have. Write acronyms out once where natural (`CI/CD`, `REST APIs`).
6. **Core Skills row** first in Technical Skills, containing **only** verified, bullet-backed skills in the posting's order. Plain comma-separated text.
7. Never invent unsupported keywords, add hidden text, or list `(hands-on, light)` facts as core strengths.

## Verify (every CV and cover letter, before handover)

After export, run the parse check on the exact PDFs:

```bash
node scripts/ats-check.mjs "$OUT"/*_CV.pdf --title "<posting title>" --keywords "<comma list of supported must-have keywords>"
node scripts/ats-check.mjs "$OUT"/*_Cover_Letter.pdf --letter
```

Use the Node binary from `personal/profile.md` §1 instead of `node` if one is given.

`ats-check.mjs` verifies:
- Extractable text layer, ≤ 2 pages (CV) / 1 page (letter), email, phone, standard headings
- Embedded fonts, ToUnicode maps, tagged PDF structure, document language, plain-ASCII metadata
- No blank labels, no placeholder tokens, no internal markers (`(light)` / `hands-on`), no job-application bot mentions
- A named Languages line, matching the language rules in `personal/profile.md` §4 and any `FOLIO_REQUIRED_LANGUAGES` / `FOLIO_EXCLUDED_LANGUAGES` set in `.env.local` (§9)
- Parseable dates and **strict reverse-chronological Experience order**
- **Clickable PDF hyperlinks** for any `github.com/...` or `*.vercel.app` URL shown in the CV
- No seniority level in headline, honest role family, and **≥ 75% honest keyword match**

Fix every FAIL (edit JSON, `applications write`, re-export, re-run). **Never upload a CV or letter whose latest `ats-check` run has a FAIL.** Report the result as `"ATS parse check: N/N passed, honest keyword match X%"`.
