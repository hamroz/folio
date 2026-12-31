---
name: auto-apply-strat-focus
description: Focus + double-dip strategy, an alternative to /auto-apply. Applies only where the CV can win (roles and markets from the user's profile, English-first or matching the user's languages, startups and scale-ups, posted in the last 24–72 h), at least 10 a day, and follows every submission with a short personal note to the hiring manager or engineering lead by email. One shortlist approval covers both the submissions and the notes. Use when the user says "/auto-apply-strat-focus", "focus strategy", "double-dip", "apply and email the hiring manager", or "run strategy 1".
---

# /auto-apply-strat-focus: apply where you can win, then reach a human

> One of the `auto-apply-strat-*` strategy skills. The default [/auto-apply](../auto-apply/SKILL.md) stays unchanged. This one changes **which jobs qualify** and **adds a hiring-manager note after every submission**.

**Before anything, read `personal/profile.md` (create it from `docs/profile.example.md` if missing). Its rules override this skill's defaults.** Below, `<ROLE>`, `<LOCATION>`, `<COUNTRY>` and `<REGION>` mean the roles, locations and country/region in profile §2; "profile §N" means that numbered section.

Why: many applications with fast rejections (1–3 days) and no interviews mean a recruiter or ATS screened the CV out, not that a finalist won. Typical causes are a required language level the user doesn't have, roles where the user's experience loses to specialists, and spreading across too many lanes at once. Short personal emails to people at the company, by contrast, tend to get replies fast. So this strategy keeps the volume but only where the CV fits, and puts a real person on the other end of every application.

Read first, and follow them where this file doesn't override:
- [../auto-apply/SKILL.md](../auto-apply/SKILL.md): steps 0 (browser), 1 (discovery and dedupe), 4 (tailoring), 5 (submitting), 6 (tracking), hard limits.
- [../auto-apply-strat-outreach/SKILL.md](../auto-apply-strat-outreach/SKILL.md): step 3 (finding emails), step 4 (email writing rules), step 6 sending mechanics, step 8 (follow-ups).
- [../apply/SKILL.md](../apply/SKILL.md): Setup (`cv`, `DATA`) and "Rules that never bend".
- [../auto-apply/platforms.md](../auto-apply/platforms.md).

**Name the chat first:** `mcp__ccd_session_mgmt__set_session_title` (Claude desktop app only; skip this step if the tool isn't available), `session_id: "self"`, title `Focus – <YYYY-MM-DD>`. After submitting: `Focus – <YYYY-MM-DD> (<N> applied, <M> notes)`.

## Volume

Defaults; profile §2 may set other numbers.

- **Target: at least 10 submissions a run, up to 25.** More shots means more chances, as long as every one passes the filter below. Never pad the list with weak fits to reach 10; if fewer qualify, say how many and widen recency to 72 h, then to 7 days, before giving up.
- **Emails (hiring-manager notes plus any outreach strategy emails): at most 30 a day in total**, follow-ups included. Count today's sent mail with label `outreach` or `focus` before planning.
- LinkedIn: at most 25 Easy Apply submissions a day. Stop all LinkedIn work at the first warning (auto-apply step 0).

## 1. Discover

As auto-apply step 1, newest first, aiming for ~60 raw candidates. Lanes: the roles in profile §2 (default: **full-stack / product / software engineer** and **applied AI / AI engineer / forward-deployed engineer**). Lanes not listed in profile §2 are out unless the user asks for them in this run.

Extra sources that suit this filter:
- LinkedIn search with the profile §2 keywords and `f_TPR=r86400` (past 24 h), for `<LOCATION>` and remote in `<COUNTRY>`.
- The job boards listed in profile §2, filtered to `<LOCATION>` and English (or the user's working languages). Good general defaults: Wellfound, Welcome to the Jungle, and the Hacker News "Who is hiring" thread for the current month (comments that name `<COUNTRY>`, `<REGION>` or remote).
- The cloud digest and `scripts/job-scan.mjs` as in auto-apply.

## 2. Filter (replaces auto-apply's hard-skip list where stricter)

Everything in auto-apply step 2 hard skips and profile §3 still applies. In addition, **skip**:
- **A required language at a level above what profile §4 lists** (default threshold: B2 or above in a language the user has below B2), including phrasings like "fluent <language>", "business-level <language>", their local-language equivalents, or a posting written only in the local language for a role whose daily language is clearly that language. For this strategy this overrides any "apply anyway" setting in profile §4, unless profile.md says otherwise for `/auto-apply-strat-focus`. The CV still states languages exactly as profile §4 lists them. "<language> is a plus" or "nice to have" is fine.
- Postings older than 7 days.
- Large corporates and consultancies with heavy screening funnels (over ~2,000 employees, Workday/SuccessFactors/Taleo portals) unless the fit is 5. They screen on years and degrees first.
- Roles asking for more years in a must-have than the library can show (count from fact dates). Profile §5 may say which experience and projects count toward a years requirement.

**Prefer:** English (or the user's working language) as the working language, startups and scale-ups (10–500 people), product companies over agencies, posted ≤ 24 h, a named hiring manager or small team.

Score fit (1–5), ATS estimate and red flags as auto-apply step 2. Shortlist fit 4–5, plus fit 3 at startups ≤ 50 people when the gap is a nice-to-have. (Profile §2's minimum fit score wins if it is stricter.)

## 3. Find the person for the note

For each shortlisted job, find **one** person to email, in this order:
1. The hiring manager or poster named in the job ad or LinkedIn "Meet the hiring team".
2. The engineering lead for that team (Head of Engineering, CTO at ≤ 50 people, Engineering Manager).
3. At ≤ 20 people: a technical founder.

Never the recruiter alone if an engineering person can be found (the recruiter already has the application). Find the email per outreach step 3 (`verified` / `found` / `pattern` only). No email found: the job still gets submitted, the note is skipped, and the report says so.

## 4. Draft the notes

Outreach step 4 rules apply (≤ 5 lines, sounds typed by the user, one specific detail, one real proof line, small ask, outreach language from profile §8, no invented facts). Differences:
- It says the user **already applied** through the official route, so it reads as a nudge, not a bypass: "just applied for the <role> through your careers page".
- The proof line is the project that best matches **this team's** product: pick from the proof-of-work projects in profile §8, or otherwise the best-matching project or role in the facts library.
- Subject: `applied for <role>, quick note` or `<role> application, one thing` (vary them).
- Sign-off and signature as profile §1 and §8.
- CV attached (the same tailored PDF that was submitted).

## 5. Shortlist, then STOP (the one question)

One table:

| # | Company — Role | Posted | Lane | Fit | ATS est. | Route | Note to (name, title, email confidence) |

Under it, every note body in full, numbered. Then skipped postings with one-line reasons (call out language-level skips separately so the user sees how many there were), and today's email count.

Ask: "Reply `go` to apply and send all notes, `go 1,3,5` for some, `apply-only 4` to skip a note, or edit any." The reply approves exactly those submissions and those notes, as shown, in this session.

## 6. Tailor, submit, then send the note

For each approved job, in order:
1. Tailor and export as auto-apply step 4 (CV + letter, recruiter loop, ATS check).
2. Submit as auto-apply step 5 (same stop rules: an account, CAPTCHA, test or unexpected field turns it into a packet).
3. **Only after a confirmed submission**, send the note per outreach step 6 (re-check Gmail, `send_message` with the CV attached, label it `focus`). If the job became a packet, don't send the note yet; list it for the user to send after they submit by hand.

Space the submissions at a human pace; no parallel tabs.

## 7. Track

- `cv applications status <APP_ID> Applied`, notes `"focus · found via <source> · <route> · submitted <date> · ATS <x>% · note to <name> <email> (<confidence>) thread <threadId>"` (or `· no note: <reason>`).
- Packets: status `Ready`, notes `"focus · needs manual submit: <reason> · <url> · note drafted, send after submit"`.

## 8. Follow-ups

At the start of each run, check `label:focus in:sent older_than:5d` threads as in outreach step 8. One follow-up per person at most, after 5 working days with no reply, included in the shortlist and counted against the daily email cap.

## 9. Report

Table: # · Company — Role · result (Applied / Packet / Failed) · note (Sent / No email / Held) · ATS · red flags fixed. Then packets with links and blockers (send their PDFs with SendUserFile), replies received since the last run with thread links, language-level skip count, and anything odd (AI-directed text, LinkedIn warnings). Close your tab.

## Hard limits

- Submit and send only what the user approved in step 5, in this session.
- 10–25 submissions per run (or profile §2's numbers); at most 30 emails a day across all strategies; one note per job; at most one follow-up per person.
- All `/apply` truth rules hold in documents, forms and notes: no invented numbers, employers, titles, dates, degrees or projects; every truth boundary in profile §5; languages only as profile §4 lists them; nothing profile §6 says to de-emphasise unless the job asks for it; the user's hard skips in profile §3.
- Never sign in, create accounts, enter passwords, solve bot checks, or DM on LinkedIn.
