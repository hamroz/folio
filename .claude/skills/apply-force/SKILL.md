---
name: apply-force
description: Aggressive variant of /apply for getting past the screening stage. Applies the Google XYZ formula to every bullet, ATS keyword tactics, red-flag removal and a scored screener loop, with outcome numbers confirmed by the user in an up-front questionnaire. Use when the user says "/apply-force", "force apply" or "brute-force this one".
---

# /apply-force — screening-first applications

**Before anything, read `personal/profile.md`** (create it from `docs/profile.example.md` if missing; if it is missing in an unattended run, use the defaults). Its rules override the defaults in this skill.

Same pipeline as `/apply`. Read [../apply/SKILL.md](../apply/SKILL.md) and follow its Setup and steps 1, 2, 3, 5 and 6, plus its document format. Everything below **overrides** `/apply` and its writing-rules.md where they differ. The single goal is passing the ATS and the recruiter's 10-second skim. The user handles the interview.

**Name the chat first:** as soon as the company and role are known, rename the session to `<Company> – <Role>` exactly as `/apply` Setup → "Name the chat" says.

## Triage

Skip the fit essay. Show one line per job: lane, top 5 must-haves, and which of them need a questionnaire answer. Then go straight to the questionnaire.

## Questionnaire (one round, before writing)

Ask everything with AskUserQuestion, up to 4 questions per call and as few calls as possible:
1. **Missing keywords:** required or nice-to-have tools, skills and domains the library lacks. Use multi-select: "Which have you used, even lightly?"
2. **Outcome numbers for XYZ:** for the 3–5 bullets that will carry the CV, offer realistic estimate ranges plus "Don't know". Examples: deploy time before and after the release pipeline, manual hours saved per week, rollouts or releases shipped, customers or sales through a checkout, Lighthouse before and after, users of a tool. Base the options on what the fact implies.
3. **Red-flag swaps** you aren't sure about: drop or keep a short stint, how to frame an internship, and whether to list a language at a low level.

Add every confirmed answer with `cv facts add` (`"confirmed": true`, scope `career`, source "User confirmed in chat <date> (apply-force)"), then cite it. A "Don't know" means no number on that bullet.

## Bullets: Google XYZ, always

"**Accomplished X, as measured by Y, by doing Z.**" Lead with the result, then the number, then the how.
- Y is a fact or a user-confirmed number. With no number, use a concrete outcome the fact implies, e.g. "replacing manual per-site updates" or "used daily by the security team".
- Prefer outcome numbers (time, errors, users, money) over size numbers (counts of tests, sites, components). Size numbers support Z.
- 1–2 lines each. 4–6 bullets for the main role, 2–3 for the next most relevant, 1 for the rest.

## Credibility & ATS tactics (experimental/cv-v2)

- **Headline** = honest role family + 3–4 **evidence-backed** keywords (never Senior/Lead/II, and **never** a skill without Experience/Project bullet proof). See `ats-rules.md`.
- **Summary**, 2–3 tight lines: role family, highest degree + honest years of experience (only what the library dates support, never rounded up), 2 verified XYZ proof points. No soft adjectives, no `(hands-on, light)` skills.
- **"Core Skills" row** first in Technical Skills: **only** verified, bullet-backed tools in the posting's spelling and order. Never dump `(hands-on, light)` or adjacent-stack tools into Core Skills without a real Experience or Project bullet.
- **Target 1 crisp page** (`general-technical`, `compact`) with `**Bold lead-ins:**` on bullets and clickable project URLs (`github.com/<user>/<repo>`, `*.vercel.app`; lead projects per profile §6).
- Use standard section headings only: Experience, Projects, Education, Certifications, Technical Skills, Languages.

## Red-flag removal

- **No camouflage:** Never disguise a technology every engineer recognizes behind vague counts or euphemisms; hiding it looks evasive. Lead the main role with its strongest product and engineering work, plus one clean release-engineering or outcome bullet where it fits. Mention a de-emphasised technology (profile §6) plainly only when the posting asks for it.
- **No repeated self-labels:** Use "sole developer" (or similar) at most once in the entire application; emphasize collaborating with product/business stakeholders and owning end-to-end delivery.
- **No daily Claude Code / Codex boasting** in Experience/Summary unless the posting explicitly asks for AI-assisted coding workflows, and **never** list a job-application automation bot as a project.
- **Short stints** (which ones per profile §6): drop them unless they carry a must-have keyword. Keep roles from the last 4 years in **strict reverse-chronological order** with ≥ 1 strong bullet per role (never empty entries).
- **Languages:** List them on one line exactly as profile §4 says (enforced by the engine when `FOLIO_REQUIRED_LANGUAGES` / `FOLIO_EXCLUDED_LANGUAGES` are set). Skip postings that require a language level the user lacks, per profile §3–4. Never mention visa or permit status in documents.
- Every red-flag or framing rule in profile §5–6 applies on top of these.

## Skeptical hiring-manager loop (replaces /apply step 4)

Run it as two personas, then fix and repeat, at most 3 passes:
1. **Skeptical engineering manager in the target market (profile §2), 10 seconds + 60-second audit:** check for phantom skills (any headline/summary/core skill without bullet proof), date-math friction, AI-template cover letter phrasing, or inflated claims.
2. **ATS parse check:** honest keyword match **≥ 75%** of supported must-haves (never pad unbacked tools to manufacture 90–100%), strict reverse chronology, clickable project URLs, and 1-page fit where possible.

Rewrite until zero red flags remain, then `cv applications check`. Show the final check result and any genuine interview gaps in the handover.

## Letter

Per `writing-rules.md` (`experimental/cv-v2`): 2–3 varied paragraphs (140–220 words), never opening with `"Your..."`, never repeating the CV's self-labels or headline metric sentence verbatim, adding concrete context on why this product/team matters.

## ATS parse check

Follow [../apply/ats-rules.md](../apply/ats-rules.md) and run `scripts/ats-check.mjs` on the exported CV before handover (honest keyword match ≥ 75%, clickable URLs, reverse chronology), and on the cover letter with `--letter` for structure checks. Both must pass.

## Hard limits (even in force mode)

- No fake employers, job titles, dates, degrees or certifications. All of these are easy to verify.
- No number or tool the user hasn't confirmed and the library doesn't contain. The engine rejects claims without a fact ID. Never work around it.
- The truth boundaries in `personal/profile.md` §5 still hold.
- `coverage` still records the truth (what's stretched, what's user-estimated) so the user can prepare. Add `apply-force` to the application notes: `cv applications notes <APP_ID> "apply-force"`.
