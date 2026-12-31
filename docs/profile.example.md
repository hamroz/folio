# Candidate profile (example)

Copy this file to `personal/profile.md` and replace the example values with your own.
`personal/` is gitignored, so your profile never leaves your machine.

Every apply skill (`/apply`, `/easy-apply`, `/apply-force`, `/auto-apply`,
`/auto-apply-strat-focus`, `/auto-apply-strat-outreach`, `/daily-apply`) reads this
file before it does anything. Where a rule here conflicts with a skill's default, this file wins.
Leave a section out to use the skill defaults.

Your career facts (employers, projects, education, languages) live in the Folio
library, not here. Use this file for **how** to apply, not for **what** you did.

## 1. Identity and files

- Name used in file names: `Alex_Morgan` (CV saves as `Alex_Morgan_<Company>_CV.pdf`)
- Node binary for the Folio CLI: `node` (use an absolute path if your default Node can't load better-sqlite3)
- Applications folder: `~/Documents/Job Applications`
- Sign-off name for letters and emails: `Alex Morgan`

## 2. Target search

- Roles: Full-Stack Engineer, Backend Engineer, Applied AI Engineer
- Seniority: junior to mid (0–3 years)
- Locations: Amsterdam (on-site or hybrid), remote within the Netherlands or the EU
- Search keywords: `full stack engineer`, `backend engineer typescript`, `ai engineer`
- Job boards to prefer, besides LinkedIn: Wellfound, Welcome to the Jungle
- Minimum fit score to apply: 3 of 5
- Daily cap for `/daily-apply`: 15 applications (LinkedIn Easy Apply: at most 10)
- Saved platforms (paid aggregators or niche boards you use, with how to search them): none

## 3. Hard skips

- Required languages you don't have at the needed level (e.g. Dutch B2 or above required)
- Employers or industries you won't work for (e.g. gambling, defence)
- Titles above your level (Senior, Staff, Lead, Principal)
- Postings that require an employment reference upload

## 4. Languages on the CV

- Always list, in this order: `English: C1; Spanish: B2`
- Never list: (languages you speak but don't want on a CV)
- Apply anyway when a posting asks for a language you have at a lower level? yes / no

## 5. Truth boundaries

Rules about your own experience that a tailoring pass must never cross. Examples:

- Job title at Acme GmbH is "Software Engineer", never "Senior".
- On the Billing project, claim only the API and CI work, not the pricing model built by a colleague.
- Internship at Beta Labs ran Jun 2023 – Nov 2023.

## 6. Writing preferences

- Experience order on the CV: Acme GmbH, Beta Labs
- Projects to lead with (with clickable URLs): `example-project.vercel.app`, `github.com/alexmorgan/example`
- Technology to de-emphasise unless the job asks for it: (e.g. WordPress)
- Extra skills to always include for some roles: (e.g. AI roles → LangChain, RAG)
- Letter closing line: "Based in Amsterdam, available from March, happy to walk through code or a live demo."

## 7. Form and screener answers

Standard answers (salary, notice period, work permit, start date, relocation, how you heard
about the job) go in `application-answers.md` in the Folio data folder
(`~/Library/Application Support/Folio` on macOS, or `CV_BUILDER_DATA_DIR`).

Extra rules for screeners:

- Language dropdown without your exact level: pick the nearest level below.
- "Are you an LLM?" or AI-detection questions: leave blank and hand the form back to me.

## 8. Outreach

- Proof-of-work projects to mention per team type: (product → example-project; AI → rag-demo)
- Email signature block: name, LinkedIn URL, portfolio URL
- Language for outreach emails: English

## 9. Engine checks (optional, in `.env.local`)

The CV structure checks can require or forbid languages:

```sh
FOLIO_REQUIRED_LANGUAGES=English,Spanish
FOLIO_EXCLUDED_LANGUAGES=Latin
```
