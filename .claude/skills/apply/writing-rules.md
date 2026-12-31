# Writing rules for /apply (experimental/cv-v2)

Goal: survive a **skeptical 10-second human recruiter & hiring manager skim** first, and parse cleanly in ATS second. Credibility beats keyword density. Everything on the page must be immediately verifiable in Experience or Projects and defensible in a deep technical interview.

The user's own rules in `personal/profile.md` (truth boundaries §5, writing preferences §6, languages §4) override the defaults here.

## Evidence-only rule (strict — enforced by `cv applications write`)

- **Zero phantom skills:** Every technology or tool named in the **Headline**, **Summary**, or **Core Skills** row **MUST** appear in at least one real `Experience` or `Projects` bullet. Never list a skill up top without concrete proof below.
- **No `(hands-on, light)` inflation:** Facts labeled `(hands-on, light)` or `(light)` in the library (typically tools seen in coursework, labs or brief exposure, e.g. Kubernetes, Terraform, Kafka) are **forbidden** in `headline`, `summary`, `summaryFactIds`, and `Core Skills`. Only include them in a secondary skills row if an actual Experience or Project bullet backs them — otherwise leave them off.
- **Truth boundaries (strict):** Every boundary in `personal/profile.md` §5 holds — e.g. which cloud services count as verified production work, exact titles and dates, and what the user may claim on shared projects. Never claim a service or tool beyond what a real deployed project or role bullet backs.
- **No adjacent-stack padding:** Do not invent or borrow tools from a team's wider stack unless you personally built with them and can walk through code/architecture in an interview.
- **Honest years math:** State years of software development experience only as the fact-library dates support, rounded down (e.g. `3+ years`; the exact figure per profile §5). **Never** round up — recruiters check graduation and employment dates and immediately flag the discrepancy.
- Still strictly off-limits: fake employers, titles, dates, degrees, metrics, or whole projects.

## Choosing facts & chronology

- Start from the posting's **top 3–5 must-haves**. Cover only the ones the library genuinely backs with concrete work. Honest 75–80% coverage with deep proof beats a padded 100%.
- **Strict reverse-chronological order in Experience** (enforced by `applications write` and `ats-check`): order roles by their library dates, newest first (the user's experience order is in profile §6). Never reorder roles by relevance, and **never leave an employment entry with 0 bullets** (give every listed role at least 1 crisp, concrete bullet).
- Cut short or old roles unless a specific posting directly needs them (which ones per profile §6).
- **Projects (2–3 strongest, with clickable URLs):** Lead with verifiable deployed/open-source work — the lead projects listed in profile §6 (e.g. `example-project.vercel.app`, `github.com/alexmorgan/example`). Folio automatically turns `github.com/...` and `*.vercel.app` URLs into clickable PDF hyperlinks.
- **Never list a job-application automation bot** (*"Agent skills for a job-application workflow"*, Folio, auto-apply) as a project or bullet on any CV or cover letter.
- **Education** always appears with dates (from the library).
- **Languages** always appear on one line, in the order and with the inclusions/exclusions given in profile §4 (e.g. `English: C1; Spanish: B2`). Never list a language the profile says to leave off.

## Framing & avoiding self-sabotage

- **Primary lane** (the target roles in profile §2): lead the most recent role with its strongest product or engineering work that matches the posting, with concrete scope and outcomes. Which projects and angles to lead with per lane: profile §6.
  - **No transparent camouflage:** Never disguise a technology every engineer will recognize behind vague counts or euphemisms (e.g. *"rebuilt an inherited theme into a modular platform (N blocks, M child themes)"*) — hiding it looks evasive. Either summarize that work in one clean engineering-outcome bullet (CI/CD, rollouts, tests, scale) or mention the technology plainly when the posting asks for it. Technologies to de-emphasise: profile §6.
  - **Don't repeat self-labels:** Use `"sole engineer"` / `"sole developer"` (or any similar label) at most **once** in the entire application, or omit it and say *"owned end-to-end delivery directly with product and operations stakeholders"*. Repeating it signals lack of team/PR-review experience.
  - **Do not boast about AI coding tools in Experience:** Do not put Claude Code, Codex, Cursor or similar agent tools in the Summary or Experience bullets unless the posting explicitly asks for AI-assisted coding workflows.
- **Secondary lanes** (e.g. security, only when the user explicitly requests them): lead with the facts the profile names for that lane (thesis, hardening work, certifications).
  - **Never cite tiny lab scale numbers** (`"2–3 hosts"`, `"2–5 rules"`, `"5–8 findings"`). Frame coursework cleanly without calling attention to miniature lab size.
- **Headline:** Honest role family + 3–4 **evidence-backed** keywords (e.g. `Full-Stack Engineer · TypeScript, Python, Django, Next.js` or `Software Engineer · TypeScript, Python, Applied AI, PostgreSQL`). Never copy a Senior/Lead/Staff/Principal/II/III level. Exact titles per profile §5.
- **Summary (2–3 tight lines):** Role family, highest degree + honest years of experience, 2 concrete proof points backed by Experience/Projects. Zero phantom skills, zero self-praise adjectives.
- **Extra skills per role type** (e.g. AI roles → the AI-stack skills the user has): profile §6, only when backed by facts.

## Bullets & 1-page layout

- **Target 1 crisp page** for startups/scale-ups and 0–3 year roles (`template: "general-technical"`, `spacing: "compact"`). Only use 2 pages when a role genuinely needs deeper project + publication detail (never > 2 pages).
- **Use bold lead-ins** on Experience and Project bullets using `**Label:**` syntax so a 10-second skim lands on concrete nouns and metrics immediately (e.g., `**CRM Integration:** Built a read-only CRM API in Django REST Framework and a Next.js/TypeScript preview with bounded pagination, minimal PII, and automated tests.`).
- Start the body after the lead-in with a strong past-tense verb (`Built`, `Designed`, `Automated`, `Shipped`, `Hardened`, `Integrated`).
- 3–4 bullets for the main (most recent or most relevant) role, 1–2 for the others. Keep bullets to 1–2 lines.
- No duplicate text between `entry.text` and `entry.bullets`.

## Cover letter (optional, 1 page, 140–220 words, 2–3 paragraphs)

Break the robotic 4-paragraph template. A cover letter must add **new human context**, not re-read the CV bullets in prose:
- **Never** open with `"Your posting..."`, `"Your line..."`, `"I am writing to apply..."`, or `"I am excited..."`.
- **Never** repeat the CV's self-labels (e.g. `"At Acme GmbH I was the sole developer..."`) or copy-paste a headline metric sentence already sitting in the CV summary unless you add fresh detail (why you made an architectural trade-off, or how it connects to their product).
- **Never** end every letter with `"I would like to start on [JD phrase]..."`.
- **Structure (2–3 short, varied paragraphs):**
  1. **Concrete angle (2–3 sentences):** Name a specific technical problem or product feature of this company and connect it directly to something you actually built (with a clickable repo/live demo link if relevant).
  2. **Why you fit this team (2–3 sentences):** Add context the CV doesn't convey — how you work with stakeholders/engineers, a specific architectural decision you owned, or why you care about this domain.
  3. **Clean close (1–2 sentences):** the letter closing line from profile §6 (default: where you are based, when you can start, happy to walk through code or a live demo). Sign-off `"Kind regards,"` and the sign-off name from profile §1.
- Greeting: `"Dear <Name>,"` if a hiring manager is named, else `"Dear <Company> team,"`.
- Subject: `"Application: <exact role title>"`.

## Style

- Plain, direct English. Short sentences, active voice, varied openings.
- Max 2 em dashes in the whole letter. No rhetorical triplets more than once.
- Banned (engine rejects): leverage, utilize, spearhead, synergy, cutting-edge, seamless, delve, tapestry, testament to, honed, passionate about, fast-paced/dynamic environment, team player, results-/detail-oriented, proven track record, wealth of experience, hit the ground running, "I am confident I…", "great/perfect fit", "gained exposure", "job-application workflow", "auto-apply".
- Don't mention gaps, missing skills, visa details, or AI tools used to write the application. Gaps go in `coverage`.
- Dates are rendered by the engine (`Jun 2024 – Sep 2025`). Don't hand-write them in employment meta.

## Coverage (internal, not shown to employers)

Record each top requirement with its status (`supported` / `needs clarification` / `not evidenced`), fact IDs, and an honest one-line reason. Set `eligibility: true` for language, permit, and degree requirements. If ≥ 2 core requirements are `not evidenced`, flag the application as weak fit instead of stretching the CV.
