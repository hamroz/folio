---
name: apply
description: Apply to jobs from pasted links or job descriptions — triage fit, tailor a CV and cover letter from the Folio fact library, check, export PDFs and prepare form answers. Use when the user pastes job URLs/postings, says "apply", "tailor my CV for", "is this job a fit", or reports that they applied/got a reply.
---

# /apply — chat-driven job applications

You (Claude) are the writer. No Codex or other provider is involved: never run `applications generate`, `boost`, `rewrite` or `ai-edit`. Folio is the store, checker and renderer.

**Before anything, read `personal/profile.md`** (create it from `docs/profile.example.md` if missing; if it is missing in an unattended run, use the defaults). Its rules override the defaults in this skill. Section references below (`profile §N`) point to its numbered sections.

## Setup (every run)

```bash
cd "${CLAUDE_PROJECT_DIR:-.}"   # the project root
cv() { node --no-warnings --import tsx src/cli.ts --json "$@"; }
DATA="${CV_BUILDER_DATA_DIR:-$HOME/Library/Application Support/Folio}"
```

If profile §1 gives a Node binary (an absolute path), use it instead of `node` everywhere in these skills, including `scripts/ats-check.mjs` and `npm run dev`. The default Node must be able to load `better-sqlite3`.

Read before writing anything:
- `personal/profile.md` — the user's targets, hard skips, language line, truth boundaries and writing preferences.
- `cv facts list` — the fact library, the ONLY source of claims.
- `cv profiles show` — name, contact, links.
- `"$DATA/application-answers.md"` — salary, start date, work authorization, relocation.
- [writing-rules.md](writing-rules.md) — tailoring and style rules. Follow them exactly.
- [document-format.md](document-format.md) — JSON shape for `applications write`.
- [ats-rules.md](ats-rules.md) — format and keyword rules so the CV passes recruiter ATS. Follow them in every mode.

### Name the chat (every mode)

As soon as the company and role are known (right after the first fetch), rename this session so the sidebar shows the company first: call `mcp__ccd_session_mgmt__set_session_title` (Claude desktop app only; skip this step if the tool isn't available) (load it with ToolSearch `select:mcp__ccd_session_mgmt__set_session_title` if it isn't loaded) with `session_id: "self"` and title `<Company> – <Role>`, e.g. `Acme GmbH – Full Stack Engineer`. Company name first, then the role, nothing else: no "Apply to", no location, no job ID. For several jobs in one chat, use the first company and add ` +N` (e.g. `Acme GmbH – Full Stack Engineer +2`). If the company is unknown, fall back to the role alone.

## 1. Fetch

For each link:
1. Try `cv jobs add --url "<url>"`. It stores the posting and returns a job ID.
2. If that fails or the text is thin (JavaScript pages: Workday, Personio, SmartRecruiters, join.com), read it with WebFetch or the built-in browser, save the text to the scratchpad, and run `cv jobs add --file <txt> --company "<Company>" --title "<Title>" --location "<Location>" --url "<url>"`.
3. LinkedIn and Indeed block automated reading. Ask the user to paste the description.

Check `cv jobs list` first so the same posting isn't added twice.

## 2. Triage, then STOP

Show one table, then wait for the user to pick:

| # | Company — Role | Lane | Fit (1–5) | Blockers | Salary answer | Verdict |

- **Lane**: the Folio base that best matches the posting and the target roles in profile §2 (e.g. `full-stack`, `ai`). Lanes the profile reserves for explicit requests are used only when the user asks for them.
- **Blockers** are hard requirements the library cannot meet. Typical ones: a required language at a level the user doesn't have (levels from the fact library; thresholds and exceptions per profile §3–4), security clearance, a specific degree, > 3 years required in a must-have the library lacks, deep production ownership of a core technology without evidence, or on-site work outside the locations in profile §2. Employers and industries listed in profile §3 are also **skip**.
- **Fit** means how many of the top 5 must-have requirements are backed by **real Experience or Project facts** (not `(hands-on, light)` skill tags).
- **Salary answer** comes from `application-answers.md` for that role type, or the midpoint of the posting's band if one is stated.
- **Verdict**: apply (fit 4–5) / stretch (fit 3 only at small startups ≤ 50 people when the gap is a nice-to-have) / skip, each with a one-line reason. The minimum fit in profile §2 overrides these thresholds. Check `cv tracker` for **90-day company-level dedupe**: never apply to a second role at a company already applied to in the last 90 days.

Do not write documents until the user replies (e.g. "go 1, 3").

## 2b. Questionnaire before writing (every job, one round)

Before step 3, collect every open question for the chosen jobs and ask them all at once with AskUserQuestion. Up to 4 questions per call, multi-select where it fits. Then write without further back-and-forth. Ask about:
- Required or nice-to-have tools, skills or domains the library doesn't show ("Which of these have you used, even lightly?"). Add what the user confirms with `cv facts add` (confirmed, source "User confirmed in chat <date>").
- Judgment calls: which angle or lane to lead with, borderline facts (include or drop), optional uploads, form answers that depart from `application-answers.md`.
- Anything else you're unsure about.

Skip the questionnaire only when nothing is unclear. If the user sends a job with "apply" already, show the triage line and go straight to the questionnaire.

## 3. Write

For each chosen job:
1. `cv applications create <JOB_ID> --base <lane-base>` gives the application ID.
2. Pick the facts using writing-rules.md, then write the complete `resume`, `letter` and `coverage` JSON (see document-format.md) to `<scratchpad>/<slug>.json`.
3. `cv applications write <APP_ID> --file <scratchpad>/<slug>.json`
   - The engine rejects unsourced claims, banned phrasing, blank labels, placeholder tokens, empty employment entries, out-of-order employment dates, `(hands-on, light)` facts in Summary/Core Skills, and unbacked phantom skills in Headline/Summary/Core Skills; restores titles, employers, dates and language names from the library; and reports page counts.
   - If it fails, fix the listed issues honestly and write again. Never work around the checks.
4. Needs: **1 page preferred for startups/scale-ups** (hard max: CV ≤ 2 pages, letter exactly 1 page). Always include `"style": {"template": "general-technical", "spacing": "compact", "palette": "navy", "pageSize": "A4"}`. Use `**Bold lead-ins:**` on bullets and include clickable project URLs (`github.com/<user>/<repo>`, `*.vercel.app`; lead projects per profile §6). If over target length, cut the weakest bullets. Never shrink fonts.

## 4. Skeptical hiring manager pass (do it, don't skip)

Re-read the CV as a skeptical engineering manager in the target market (profile §2) giving it a 10-second skim, then a 60-second audit:
- **Zero phantom skills:** Does EVERY technology in the headline, summary, and Core Skills have concrete proof in an Experience or Project bullet?
- **Honest math & chronology:** Does the summary state years of experience the fact-library dates actually support (rounded down, e.g. `3+ years`; the exact figure per profile §5), are roles strictly reverse-chronological, and does every listed role have ≥ 1 strong bullet?
- **No self-sabotage:** No transparent euphemisms for a technology every engineer will recognize (de-emphasised technologies per profile §6), no repeated self-labels such as "sole developer", no daily Claude Code/Codex boasting unless asked, no job-application bot project, no AI-template cover letter starting with "Your…".
- **Truth boundaries:** every rule in profile §5 holds.
- **Form-answer consistency:** Do the drafted answers in `form-answers.md` match every claim on the CV with zero contradictions?

Fix what you find with one more `applications write`, then run `cv applications check <APP_ID>`.

## 5. Export and hand over

```bash
APPS="<applications folder from profile §1, default ~/Documents/Job Applications>"
OUT="$APPS/$(date +%F) <Company> – <Role>"
cv applications export <APP_ID> --use-saved-style --formats pdf --approve --out "$OUT"
```

**Run the ATS parse check from ats-rules.md on the exported CV PDF, and its structure checks (fonts, ToUnicode, tags, language, metadata) on the cover letter PDF. Fix any failure before handover.** Exports are tagged PDFs with embedded fonts (see "PDF engine" in ats-rules.md); hand them over unmodified. Files come out as `<Name>_<Company>_CV.pdf` and `…_Cover_Letter.pdf` (`<Name>` per profile §1). **Default deliverables are only these two PDFs plus `form-answers.md`.** Do not generate `.docx` or `.txt` versions unless the user explicitly asks (then re-run export with `--formats pdf,docx,txt` as needed). Then mark it prepared so it shows in the tracker:

```bash
cv applications status <APP_ID> Ready
```

Also write `$OUT/form-answers.md` containing:
- Standard answers from `application-answers.md`: salary (for this role type), start date, work authorization, relocation.
- Drafted answers to this posting's likely or visible form questions ("Why us?", "Why this role?", motivation), under the same writing rules, 60–120 words each. Screener rules in profile §7 apply.
- The posting URL and the application ID.

Send the user the PDFs with SendUserFile, plus a 3-line summary per job: angle taken, strongest match, any gap to prepare for in interview.

## 6. Submit and track

- The user submits. If asked to fill a form in Chrome, confirm first and fill field by field. Never click Submit.
- Statuses: Draft, Ready, Applied, No response, Interview, Offer, Rejected, Withdrawn. Every change is timestamped in the application's `statusHistory`.
- When the user reports progress in chat ("applied to X", "X rejected me", "interview with Y on Friday"): `cv applications status <APP_ID> <Status>`, and put details such as dates or names in `cv applications notes <APP_ID> "<text>"`.
- The user also changes statuses and notes in the **Tracker** page of the Folio web app (http://127.0.0.1:3000/tracker). It writes to the same database, so always read the current state with `cv tracker` before answering questions about applications. It returns company, role, posting URL, status, history, applied date, notes and the exact exported CV/letter PDFs.
- To open the tracker for the user, start the `folio` configuration in `.claude/launch.json` with the preview tool, then navigate to `/tracker`. In a terminal: `npm run dev` (with the Node from profile §1 first on `PATH` if one is given).
- Suggest "No response" for applications that have been Applied for 21+ days without a change.

## Daily digest

A cloud routine ("Daily job digest") runs `scripts/job-scan.mjs` every morning, judges fit, and pushes `job-digest/latest.md` plus dated copies to the branch `claude/job-digest`. The seen-URL list lives there as `job-digest/seen.txt`.

When the user asks for today's jobs or the digest:

```bash
git fetch -q origin claude/job-digest && git show origin/claude/job-digest:job-digest/latest.md
```

Show it, then run triage (step 2) on whichever links the user picks. Company boards to scan are listed in `scripts/job-sources.json`; add a Greenhouse or Ashby slug there when the user names a new target company.

## Rules that never bend

- The goal is the interview — through **credibility**, not keyword stuffing. Never put `(hands-on, light)` skills or unbacked tools in the Headline, Summary, or Core Skills.
- Every claim traces to a confirmed fact, and every headline/summary/core skill is backed by a real Experience or Project bullet. Never invent employers, titles, dates, degrees, metrics, or whole projects.
- The truth boundaries in profile §5 always hold (titles, dates, what the user may and may not claim on shared projects).
- State years of experience only as the fact-library dates support (never round up), keep Experience strictly reverse-chronological with ≥ 1 bullet per role, and never list a job-application automation bot on a CV or letter.
- When the posting wants something the library doesn't show, ask in the step 2b questionnaire — and only promote it into Core Skills if the user has real project or production work backing it (not light exposure).
- If fit is weak (≥ 2 unsupported core requirements, or a required language level the user lacks per profile §3–4), skip plainly. Never inflate experience or stuff keywords to raise a fit score.
- Current roles show the real date format, never the word "present".
- Date letters with today's local date (`date +%F`), not tomorrow's.
- "Why us?" and motivation answers cite at least two specifics from the posting or the company's product, never generic praise. Keep them short so the user can edit.
- On team or shared projects, claim only what the user built; never claim colleagues' work. Project-specific boundaries live in profile §5.
- New facts the user mentions mid-conversation: add them with `cv facts add`, marked confirmed only after the user sees the wording.
