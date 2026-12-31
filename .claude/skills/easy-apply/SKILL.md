---
name: easy-apply
description: Hands-off variant of /apply. Takes job links or descriptions, makes every decision itself to maximise ATS pass and recruiter screening, asks the user nothing unless truly blocked, and delivers CV + letter PDFs and form answers. Use when the user says "/easy-apply", "easy apply", or "just do it" for a job.
---

# /easy-apply — no-questions applications

**Before anything, read `personal/profile.md`** (create it from `docs/profile.example.md` if missing; if it is missing in an unattended run, use the defaults). Its rules override the defaults in this skill.

Same pipeline as `/apply`. Read [../apply/SKILL.md](../apply/SKILL.md) and follow its Setup and steps 1, 3, 5 and 6, plus [../apply/document-format.md](../apply/document-format.md), [../apply/writing-rules.md](../apply/writing-rules.md) and [../apply/ats-rules.md](../apply/ats-rules.md). Everything below **overrides** them where they differ. The goal is a CV that clears the ATS and the recruiter's skim, with the user answering nothing.

**Name the chat first:** as soon as the company and role are known, rename the session to `<Company> – <Role>` exactly as `/apply` Setup → "Name the chat" says. This needs no question to the user.

## Do not ask. Decide.

Skip the triage table stop and the step 2b questionnaire. For each job: fetch it, decide the lane, write, check, export, hand over, in one run. Make these calls yourself:

- **Lane / base:** the best-fitting lane among the target roles in profile §2 (e.g. full-stack, applied-AI, security).
- **Which facts, projects and angle:** by the posting's top must-haves (writing-rules.md).
- **Missing keywords:** use only what the library, the adjacent-stack rule and existing confirmed facts support. If a must-have is unsupported, leave it out and note it in `coverage`; don't ask.
- **Numbers:** only those in facts. No number means strong wording without one. Never invent estimates.
- **Form answers:** draft from `application-answers.md`; salary from the role type or posting band. Screener rules in profile §7 apply.
- **Optional extras** (portfolio links, uploads): include what the library has, skip the rest.

## The only reasons to stop and ask (use AskUserQuestion, once, minimal)

1. The posting can't be read (LinkedIn/Indeed block, login wall): ask for a paste.
2. A hard blocker the user must see: a required language level the user lacks (profile §3–4), clearance, a specific degree, or on-site work outside the locations in profile §2. Don't write documents; say why in one line and move on to the next job.
3. An employer or industry on the hard-skip list in profile §3: skip it, one line.
4. A fact is needed that no rule can cover and its absence would sink the application (e.g. the posting's single core requirement is a tool with no evidence anywhere). Ask one yes/no question.

Anything else: decide and note the decision in the handover.

## ATS-safe, credibility-first writing

- Apply every rule in `ats-rules.md` and `writing-rules.md` (`experimental/cv-v2`): honest role family + evidence-backed keywords in the headline, **zero phantom skills** (every Headline/Summary/Core Skill backed by a real Experience or Project bullet), no `(hands-on, light)` facts in Summary or Core Skills, strict reverse-chronological Experience with ≥ 1 bullet per role, and clickable project URLs (`github.com/<user>/<repo>`, `*.vercel.app`; lead projects per profile §6).
- **Target 1 crisp page** for startups/scale-ups (`general-technical`, `compact`), using `**Bold lead-ins:**` on bullets.
- Summary: role family, highest degree + honest years of experience (only what the library dates support, never rounded up), 2 verified proof points.
- Follow the truth boundaries (profile §5), the writing preferences (profile §6: no camouflaged technologies, no repeated "sole developer", no daily Claude Code boasting unless asked, never list a job-application bot), and the languages line (profile §4).
- Letter: per `writing-rules.md` — 2–3 natural paragraphs (140–220 words), never starting with "Your…", adding fresh context beyond the CV.

## Skeptical hiring-manager loop (replaces /apply step 4)

Silently audit the CV twice: ATS parse safety and a skeptical 10-second/60-second engineering manager check. Verify zero phantom skills, ≥ 75% honest keyword match (never stuff unbacked tools to reach 90–100%), strict chronology, and no AI-template cover letter tells (max 3 passes). Then `cv applications check <APP_ID>`, export, and run `scripts/ats-check.mjs` per `ats-rules.md` on the CV and the cover letter with `--letter`. Fix any FAIL. Hand over the exported PDFs unmodified.

## Handover (short)

Per job, one block: Company — Role, lane, ATS parse check result and keyword match %, the 2–3 decisions you made for the user (angle, anything omitted, anything stretched), and the interview gap to prepare. Send the PDFs with SendUserFile. Output stays `OUT` folder with the two PDFs plus `form-answers.md`, status `Ready`, notes `cv applications notes <APP_ID> "easy-apply"`.

## Hard limits

No fake employers, titles, dates, degrees, certifications, metrics or whole projects. Never work around the engine's fact checks. Never click Submit.
