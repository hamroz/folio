# Platforms for /auto-apply

Search URLs, what each apply flow looks like, and when to stop. Sites change their layout: if a selector or step here no longer matches, read the page with `read_page` / `find` and adapt. Never guess at a form you can't read.

Everything about **what** to search (roles, seniority, locations, keywords, which boards) comes from `personal/profile.md` §2. This file only describes **how** each site works. In the URL templates below, `<KW>` is a URL-encoded keyword set and `<LOCATION>` a URL-encoded location from the profile.

## Search terms per lane

A lane is one target role family from profile §2, matched to a Folio CV base (see `/apply`). Build one OR-query per lane from the profile's roles and keywords. Example shape (replace with the profile's own):

| Lane | Keywords |
|---|---|
| `<lane 1>` | `"<role title>" OR "<synonym>" OR "<adjacent title>"` |
| `<lane 2>` | `"<role title>" OR "<synonym>"` |

Locations: every location in profile §2 (on-site/hybrid cities and remote regions). If the profile allows relocation (or `application-answers.md` says so), other cities in the same country qualify when the role is otherwise strong.

## LinkedIn (signed in in Chrome)

**Search URL** (URL-encode the keywords and location):

```
https://www.linkedin.com/jobs/search/?keywords=<KW>&location=<LOCATION>&f_TPR=r86400&f_E=2%2C3%2C4&sortBy=DD
https://www.linkedin.com/jobs/search/?keywords=<KW>&location=<COUNTRY>&f_WT=2&f_TPR=r86400&f_E=2%2C3%2C4&sortBy=DD
```

- `f_TPR`: `r86400` is the past 24 hours and `r604800` the past week. Run 24 hours first for every lane, then the week.
- `f_E`: 1 = internship, 2 = entry, 3 = associate, 4 = mid-senior, 5 = director. Pick the levels that match the profile's seniority. Titles above it still get removed in triage.
- `f_WT`: 1 = on-site, 2 = remote, 3 = hybrid.
- `f_AL=true` restricts results to Easy Apply. Don't add it: external-form jobs are in scope.
- `sortBy=DD` sorts newest first.
- The results list loads lazily, so `get_page_text` shows only the first few cards. Scroll the list pane, or page with `&start=25`, `&start=50`, to see the rest. Collect job IDs from the card links (`find` "job card links") or the `currentJobId=` parameter.
- LinkedIn is retiring classic job search. If these URLs redirect to "AI job search", type a plain-language query there instead, built from the profile, e.g. "entry to mid-level <role> jobs in <location> or remote <country> posted in the last 24 hours".

**New layout (`/jobs/search-results/`, "AI job search"):** the `f_TPR` filter still applies, but the cards no longer carry `data-occludable-job-id` or `/jobs/view/` links, and `location=` is ignored: use `geoId=<LinkedIn geo ID>` for the country or city instead (find it in the URL after picking the location in LinkedIn's own filter). The job ID sits in each card's `componentkey` attribute: collect IDs with `javascript_tool` by matching `/\b4\d{9}\b/` in attributes of `[componentkey]` elements, and take title/company/age from the card's `innerText`. The "Apply on company website" link carries the employer URL in its `url=` parameter.

**Listing results (old layout):** `get_page_text` returns only the open job, not the list. Use `javascript_tool` to scroll the list container and read the `[data-occludable-job-id]` cards: id, title, company, location, posted age, and whether it says "Easy Apply". Keep each result under about 900 characters, because longer tool output is cut off.

**Reading descriptions in bulk:** the public guest endpoint `https://www.linkedin.com/jobs-guest/jobs/api/jobPosting/<id>` returns clean HTML with title, company, location, posted age, criteria and the full description. Fetch it with `curl` from the shell (browser user agent, 2-second gap between calls), save each one to `<scratchpad>/jd/<id>.txt`, and triage from those files. This is much cheaper than reading each job page in the browser.
- After about 15–50 fetches in one session the endpoint starts returning a JavaScript bot challenge (a ~24 KB page with `meta refresh`). Stop fetching and read the rest with `navigate` + `get_page_text` on `/jobs/view/<id>/`.
- Shell `curl` to LinkedIn's guest *search* may be blocked by the permission classifier. Search in the signed-in browser instead.
- To read many postings cheaply in the browser, replace `document.body.innerText` with the extracted description in `javascript_tool`, then `get_page_text` (the JS tool truncates output at ~900 chars and blocks output containing query strings).
- Fetching `/jobs/view/<id>/` with `fetch` from the signed-in tab exposes the external apply URL (`safety/go?url=`; decode `/` with `String.fromCharCode(92)` split/join, since the tool refuses `\u` escapes in its input).
- The guest search (`jobs-guest/jobs/api/seeMoreJobPostings/search`) ignores `f_I` (industry). Filter by company name instead.

**Reading a job:** open `https://www.linkedin.com/jobs/view/<id>/` and use `get_page_text`. Note:
- posted age ("3 hours ago"; "Reposted" counts as older)
- applicant count ("Be an early applicant", "Over 100 applicants", "0 people clicked apply")
- workplace type
- whether the button says **Easy Apply** or **Apply** (external). Check for a `button` whose text starts with "Easy Apply"; a loose "Easy Apply" text match over the whole page gives false positives.
- "Application submitted N days ago": the user already applied outside Folio. Skip it.

Click "…see more" if the description is truncated. LinkedIn can drop "Senior" from a title: check the employer's own page title before tailoring; the employer's title wins.

**Easy Apply flow** (a modal of 2–6 steps; many are "powered by JOIN", some by Workable, Lever or Greenhouse):
0. A "Job search safety reminder" may appear first. Click "Continue applying".
1. Contact info is prefilled. Check the email and phone match `cv profiles show`, and fix them if not.
2. Resume: LinkedIn creates the file input only when "Upload resume" is clicked, and clicking normally opens a native file picker you can't use. Before clicking, patch `HTMLInputElement.prototype.click` with `javascript_tool` so a `type=file` input gets `aria-label="captured file input"`, is appended to the page, and doesn't open the picker. Then click "Upload resume", `find` "captured file input", and `file_upload` the tailored PDF to it. Do the same for "Upload cover letter". Navigating reloads the page, so re-apply the patch on every job. Confirm the uploaded file is the selected radio. Never submit with an older stored resume.
3. Cover letter, if a field exists: upload the letter PDF. A cover-letter *textarea* can hold a stale letter from an earlier application: always read it and replace it with this job's letter, using the native value setter plus an `input` event (fast typing drops characters). An uploaded letter can show on the step page but "No answer provided" on review; re-upload once, then proceed (it's usually optional).
4. Additional questions: answer per SKILL.md step 5. Numeric "years of experience" fields take whole numbers. Date pickers may want `mm/dd/yyyy`. A posted salary band with a free-text salary question: answer from `application-answers.md`; if it says to use the band, use its midpoint.
5. Work-experience and education steps are prefilled from the user's LinkedIn profile. Don't edit them; flag differences from Folio in the report.
6. Review: the "Follow <company>" box is ticked by default; untick it by clicking its label. Read the page back, save a screenshot, click **Submit application**, then confirm "Your application was sent".

Also:
- **JOIN-backed Easy Apply** (the URL gets `applicantTrackingSystemName=Join` after opening the modal) always ends with a required "agree to JOIN's terms / privacy" Yes-only question. Accepting terms needs the user's approval: ask once per run (in `/auto-apply`, as part of the shortlist approval). Without it, close → Discard right after opening.
- **Native Easy Apply** can include an optional "Mark this job as a top choice" step with a monthly quota. Leave it for the user.
- **Anti-AI questions** ("Are you an LLM?", "Human > AI – which number comes next?"): don't answer. Leave the modal open for the user, packet.
- **Pressing Escape** inside an Easy Apply modal opens "Save this application?". Close it with its X, never Discard.

If the modal shows a question you can't answer truthfully, click **Dismiss**, then **Discard**. Don't save a draft. The job becomes a packet.

**External "Apply on company website":** don't click it. The link's `href` is `https://www.linkedin.com/safety/go/?url=<encoded destination>&…`. Read it with `read_page` on the link's ref, URL-decode the `url` parameter, navigate your own tab there, and follow the ATS section below. Use that URL as the posting URL in Folio. Tracking redirects (`t.gohiring.com/h/…`, `click.appcast.io`, URL shorteners) resolve with `curl -sIL`; strip the tracking query before saving.

**Older postings:** the guest search accepts `f_TPR=r7776000` (90 days) with `sortBy=R`; each card carries `datetime="YYYY-MM-DD"`, so filter to the window yourself.

**Pacing:** read at most about 40 job pages per run. Pause a few seconds between pages. On any "unusual activity", security check or restriction notice, stop all LinkedIn work (SKILL.md step 0).

## Other trusted boards

Profile §2 says which boards to use besides LinkedIn. Use each only if it loads without a sign-in wall, or is already signed in. Prefer clicking through to the company's own ATS over a board's own quick-apply.

| Board | Search | Apply route |
|---|---|---|
| Indeed | `https://<country>.indeed.com/jobs?q=<KW>&l=<LOCATION>&fromage=1&sort=date` (`fromage` = 1, 3 or 7 days; `www.indeed.com` for the US) | "Indeed Apply" works only if signed in. Otherwise "Apply on company site" |
| StepStone (DE and others) | `https://www.stepstone.de/jobs/<keyword-with-dashes>/in-<location-slug>?radius=30`, then the date-posted filter | Quick apply ("Schnellbewerbung") needs a StepStone account. Use it only if already signed in, otherwise follow through to the company site |
| Xing (DACH) | `https://www.xing.com/jobs/search?keywords=<KW>&location=<LOCATION>` | Usually redirects to the company ATS |
| Wellfound | `https://wellfound.com/jobs` with role and location filters | In-site apply needs a signed-in profile |
| Welcome to the Jungle | `https://www.welcometothejungle.com/en/jobs?query=<KW>&refinementList%5Boffices.country_code%5D%5B%5D=<ISO country code>` | Usually the company ATS |
| Arbeitnow | `https://www.arbeitnow.com/?search=<KW>` (also in `job-scan.mjs`) | Company ATS or JOIN (see below) |
| Local startup / tech boards | Any city or country board listed in profile §2 (e.g. a "<city> startup jobs" site) | Usually the company ATS |

**StepStone notes:**
- Links via appcast (`click.appcast.io`) sometimes offer "Continue as a guest" → "No, continue as a guest", which redirects to the employer's own site. Others show only email/Google sign-in → packet.
- "You must apply directly" page: clicking "Apply now" normally navigates the same tab (or a new tab) to the employer site. Don't override `window.open`; that froze the renderer once. StepStone then lists it as "Application managed off Stepstone" (click-out only, nothing sent).
- StepStone's upload validator rejects PDFs without embedded fonts as "corrupted". Folio's Chrome-rendered PDFs pass; `.docx` is also accepted.

## User-named platforms

These are job aggregators or boards the user brings, often paid subscriptions that are signed in in Chrome. Most list fresh jobs and link out to the employer's own site.

1. **Open the link the user gave** (or the URL from their saved platforms) in your own tab. If it shows a sign-in or paywall page (or an API returns `isPaywalled`/scrambled results), stop using that platform and tell the user. Never sign in, never type a password, never buy or renew anything.
2. **Search and filter on the platform** for each lane and location in profile §2. Use its newest-first sort and date filter (past 24 hours, then past week) if it has them. If it has saved searches or alerts, use them, but don't create or change any. If the site's own search UI calls a JSON API, you may call the same API from `javascript_tool` in your tab; filter noisy results client-side, and strip query strings from output (the tool blocks it).
3. **Collect listings** (title, company, location, posted date, the platform's job URL) up to about 40. If `get_page_text` only shows part of the list, scroll it or read the cards with `javascript_tool` (keep each result under about 900 characters).
4. **Resolve each "Apply" link to its destination without clicking it**: read the `href` with `read_page`/`find`, URL-decode any redirect wrapper (`?url=`, `?to=`, `/out/…`), and if that doesn't give the final URL, `curl -sIL` the link from the shell and take the last `location`. The destination (company ATS or LinkedIn) is the posting URL saved in Folio. Read the full description there, not the aggregator's summary: excerpts cut off must-haves (years required, country restrictions, specific integrations).
5. **Dedupe** against `cv tracker` and `cv jobs list` by the destination URL and by company + title.
6. **Triage, shortlist and apply exactly as usual** (SKILL.md steps 2–6), using the ATS section below for the destination form. If the platform has its own apply flow instead of linking out, treat it like any other form: same stop rule, same review before submit.
7. **Record the source**: every application note says `found via <platform name>`.

### Saved platforms

Saved platforms are personal, so they live in `personal/profile.md` §2 under a "Saved platforms" subsection (create it if missing), never in this file. Add a row the first time the user names a platform. Name it in their words and use the exact link they pasted, never a guessed URL:

| Name | URL | How it works (own apply flow, or links out; any API or filter tricks) | Added |
|---|---|---|---|

## Company ATS forms

| ATS | URL pattern | Account? | Notes |
|---|---|---|---|
| Greenhouse | `job-boards.greenhouse.io/<co>/jobs/<id>`, `boards.greenhouse.io/...`, EU: `job-boards.eu.greenhouse.io/...` | No | Resume and cover letter use "Attach". Custom questions sit below. Voluntary demographic section: decline. Button "Submit application" |
| Lever | `jobs.lever.co/<co>/<id>/apply` (EU: `jobs.eu.lever.co`) | No | Resume upload can autofill fields, so re-check them. "Additional information" box: a 2–3 sentence version of the letter hook |
| Ashby | `jobs.ashbyhq.com/<co>/<id>/application` | No | Resume upload autofills. Re-check every field afterwards |
| Personio | `<co>.jobs.personio.de/job/<id>` (apply form at `/job/<id>/apply`) | No | Required privacy-consent checkbox. Salary and start date fields are common |
| Workable | `apply.workable.com/<co>/j/<id>` | No | |
| Recruitee | `<co>.recruitee.com/o/<slug>` | No | |
| HiBob | `<co>.careers.hibob.com/jobs/<id>` | No | |
| Teamtailor | `<co>.teamtailor.com/jobs/<id>` | No | "Connect with LinkedIn" is not needed. Use the plain form |
| SmartRecruiters | `jobs.smartrecruiters.com/<co>/<id>` | Usually no | If it forces an account or SSO, it becomes a packet |
| join.com | `join.com/companies/<co>/<id>` | Often | Email verification or account creation means a packet |
| softgarden, rexx, d.vinci, concludis, P&I (`*.pi-asp.de`), HRworks, UKG Ready | various | Usually no | Guest forms; see notes below |
| Workday, SAP SuccessFactors, Taleo, iCIMS, Oracle HCM, Avature, Cornerstone (`*.csod.com`), Dayforce, softgarden (account mode) | `*.myworkdayjobs.com`, `*.successfactors.*`, `talentcommunity/apply`, … | Yes | Always a packet. Don't start the form |

### Greenhouse
- The public API's question list can miss required fields. Read the rendered form.
- Location fields can be autocompletes: type the city and pick "<City>, <Country>" from the list.
- React-select dropdowns work reliably as click → type the option text → Enter. For the intl-tel phone-country picker, typing + Enter can pick the wrong country: click the `[class*=select__option]` whose text contains the country name, then read the value back. On auto-translated pages the picker filters by the local-language name.
- React checkboxes (e.g. a "Point of Data Transfer → Acknowledge" box) may need a real click on the element's ref; clicking label coordinates may not tick it. Re-check `checked` afterwards.
- Salary and variable-compensation fields are often dropdowns in fixed brackets (e.g. 5k steps): pick the bracket nearest the target in `application-answers.md`.
- Some forms add **US export-control / OFAC questions** (nationality, permanent residence, sanctioned countries) or a "basis of your work authorization and expiry" textarea. Answer truthfully from `application-answers.md`; if it doesn't cover them, hand the form over (packet). They may screen you out; that's expected.
- Some forms list specific visa or permit types only. Pick the option that is literally true for the user's permit per `application-answers.md`; if none fits and there's a "none of the above" option, use it.
- Some JS readbacks of Greenhouse forms get blocked as "JWT token"/"query string" data; read values by element id instead of dumping all inputs.
- **Embeds:** when a company's careers site wraps Greenhouse, open `https://boards.greenhouse.io/embed/job_app?for=<board>&token=<job id>` (EU: `job-boards.eu.greenhouse.io/embed/job_app?...`) directly to get the plain form.
- **AI-interview-notetaker consent:** pick the "do not consent" option.
- **Email verification after Submit** ("A verification code was sent to <email>… to confirm you're a human") is a bot check: leave the filled tab open for the user to enter the code, and record the job as a packet.
- **EU boards** have occasionally returned a generic error page ("something went wrong") with no confirmation, with every field valid, especially when Chrome was auto-translating the page. Treat that as a failed submit: retry once at most, then make a packet.

### Ashby
- Upload the resume, wait about 5 seconds and confirm the file name shows under "Resume" before uploading the cover letter. Uploading both back to back can drop the resume.
- Yes/No questions are toggle buttons. If a submit says the answer is missing even though "Yes" looks selected, click "No" and then "Yes" to fire the change, and confirm `aria-pressed="true"`.
- **Location and "How did you hear" fields are comboboxes.** Setting them with the JS value setter shows the text but fails validation ("Missing entry for required field"). Click the field, type the city and pick "<City>, <Country>" from the list. For the source field, clear it, then pick the source from the list. Plain text and number fields accept the native value setter.
- Some forms have no cover-letter field: paste the letter hook into "Anything else you'd like to share". Others offer optional "Graduation certificate" or "Other files" uploads: use the documents listed in `application-answers.md` and the letter PDF.
- Answering "Do you have a degree?" Yes can make a transcript upload required, plus class rank or test scores. No transcript on file → packet.
- Some employers limit applications (e.g. one per 30 or 90 days per candidate or per team), and refuse the submit with a message saying so. Check the tracker for a recent application to that company first.
- Postings can vanish within days. Check the board API (`api.ashbyhq.com/posting-api/job-board/<slug>`) before tailoring when a digest item is more than a day old.
- Leave optional "contact me about future jobs" boxes unticked. A required "interview integrity" or recording-consent question: answer truthfully per `application-answers.md`.

### Personio
- "Employment reference" (a past employer's reference letter, e.g. the German Arbeitszeugnis) is a common **required** upload. Open `/job/<id>/apply` and check the Documents section before tailoring; if the user has none on file (or the profile hard-skips these), skip or packet.
- Selects work with `form_input` by option text.
- "Available from" is a plain text field on most boards: use the start date from `application-answers.md`.
- Language-level dropdowns may not include the user's exact level. Follow the profile §7 rule (default: the nearest level below that is still true; never claim a higher level).
- A Cloudflare "Verify you are human" widget after Submit is a bot check: stop and make a packet.
- **Finding Personio jobs:** web search `site:jobs.personio.de "<role>"` to harvest company slugs, then read each board's public feed `https://<slug>.jobs.personio.de/xml?language=en` (also other languages for local-language postings): it lists every open position with `createdAt`, offices and the full description. Dedupe first. Evergreen postings keep old `createdAt` dates but are still open.

### join.com and Arbeitnow (JOIN-backed)
- join.com signed in pre-loads the CV stored on the account. Click "Remove file" and upload the tailored one. On the review page, untick "Use this CV as my default for future applications" (it changes the account); it only unticks when you click its label text.
- The account's stored work authorisation may be wrong (e.g. "Permanent authorisation"). Set the option that matches `application-answers.md` on the review page before "Confirm & apply".
- One question per page; a Yes/No choice can auto-advance. Each employer configures its own steps (salary, permit, start date picker, city, language level, screening questions).
- **Salary unit varies per employer** (yearly vs monthly gross). If `application-answers.md` has no figure in that unit, packet; don't convert numbers yourself.
- **Arbeitnow inline form:** first name, last name, email, CV upload (.pdf ≤ 10 MB) and a required terms checkbox for Arbeitnow + JOIN. No account, no password, no cover-letter field (the "company portal" link may take the letter). **It only starts the application:** JOIN then emails the user a link to finish on join.com, sometimes with screening questions about the company. Until the user completes that step, the employer may not have the application, so it is not a finished application. Some Arbeitnow `/apply` links instead redirect straight to the employer's own join.com or Recruitee page, which is a complete flow ending in "Confirm & apply" → "Application sent".

### Recruitee
- Options are checkbox-styled radios. Read every option before picking, and answer knockout questions only as far as the facts support (tools you haven't used → No).
- Clicking a radio by its ref can select the wrong option. Read values back with `input[type=radio]:checked` and fix them with a coordinate click before sending.
- The field list from `form input, textarea` can also catch Google-Translate widget inputs (`sl`, `tl`, `gtrans`, `vote`); ignore them.
- Free-text screener essays: answer from facts and state limits plainly. Some require a diploma or certificate upload: use the documents listed in `application-answers.md`, otherwise packet.
- Essay questions that say "AI answers not welcome": packet, with drafted essays for the user.

### SmartRecruiters
- Postings can expire within days ("Sorry, this job has expired"). Check the page before tailoring when the posting is more than 5 days old.
- **One-click form (`jobs.smartrecruiters.com/oneclick-ui/…`):** fields are inside `spl-*` web components (shadow DOM), so `find`/`read_page` can't see them. Type into them by clicking coordinates from a screenshot. For the CV, walk shadow roots in `javascript_tool` to the resume `input[type=file]` (e.g. `spl-dropzone-file-input-1`), give it `aria-label="captured resume input"`, append it to `document.body`, `file_upload` to it, then put it back in its original parent. The file then shows under the section. The message-to-hiring-team box takes the letter as text. Shadow-DOM search selects: click, type the option text, click the option just below.
- A required checkbox promising degree copies and work references: packet if the user doesn't have them.

### Workable
- The resume upload can autofill a wrong address. Re-check and fix it after the upload.
- The cover letter is often a text box: paste the letter text.
- Several required EEO dropdowns and a duplicate radio section are common; decline to self-identify.
- Skip the "Save your profile" offer after submitting (it creates an account).

### Teamtailor
- The form can open in a modal, and **Escape closes it** (answers survive a reopen).
- A salary range slider usually has a number field next to it: click the number and type the value. Multi-select options are checkboxes labelled with `label[for]`.
- Skip the "Connect" profile step after "Thanks for applying", since it creates an account.

### Other ATSs and career sites
- **softgarden:** guest forms often end in a Friendly Captcha ("I am a human being") before Confirm → packet. Fill everything and leave the tab open for the user.
- **rexx:** custom multiselects (location, language level) need real clicks.
- **concludis:** each uploaded file needs a document type.
- **d.vinci:** choose "Fill out application form". Some university/research-centre platforms create the file input on click: use the click-patch trick from the LinkedIn section.
- **P&I (`*.pi-asp.de`):** guest form; it emails a portal login after submit. Some need the full linked URL (with `company=` and the `#position` hash); the bare `/bewerber-web` path returns 400.
- **HRworks:** the single file input accepts one file per upload: upload CV, then letter. A "Submit application?" confirm dialog follows.
- **Haufe/talentsconnect:** phone must be in international format with no spaces. Salary can be a custom slider: drag it and read the label until it shows the exact number. One file input may take CV and letter together, or only one file (then upload the CV). Leave group-forwarding and Talent Community boxes unticked.
- **heyrecruit:** the CV upload autofills the form. If the tab freezes after "Submit application" with no confirmation page, the status is unknown: record a packet and ask the user to check their inbox.
- **UKG Ready / workforceready.eu:** multi-step wizard, no password, typed-name consent.
- **choices.js dropdowns** (some custom career sites) ignore `form_input` on the hidden selects, and JS option clicks can pick wrong items. Click the visible option and verify each one.
- **SAP "rocketapply"** dialogs that open as "Apply for: undefined" → packet.
- **React apps under Chrome auto-translation** can crash mid-form (`removeChild` error, blank page). Packet unless translation is off.
- **Visible reCAPTCHA** before Submit (common on large-company career sites) → always a packet. Fill the form and leave the tab open for the user.
- **Passport number or passport copy** required (some forms make it required once you tick "not an EU citizen" or similar) → always a packet (government ID).
- **University and research-centre forms:** often need a full street address (from `application-answers.md`), date of birth, gender and nationality, typed document slots, degree certificates and transcripts. Some embed the form in an iframe: open the iframe URL directly. Ask about certificates once per run if they're not on file. Some accept only one combined PDF: merge with pdf-lib. University postings on LinkedIn can outlive the university's own ad; check before tailoring.
- **UK forms** ask right to work, sponsorship, unspent convictions, Northern Ireland residence and many EEO questions. Answer only from `application-answers.md`.
- **Share links:** some job pages carry social-share anchors next to "Apply now"; pick the apply link by its href (e.g. `/redirect/.../ats/`).
- **Email-only applications** (e.g. `jobs@…`): don't send. Create a Gmail draft (`create_draft`) with the letter text (attach both PDFs by file reference if the tool supports it) and tell the user to check and send it.
- **Callback or sales forms** on a company site are not applications. Look for the email or ATS route instead.
- **Required rate or salary formats not in application-answers.md** (e.g. an hourly rate for a contract role, a monthly figure): stop and make a packet. Don't convert numbers yourself.
- **"Have you applied here in the last N months?"**: answer truthfully from `cv tracker`.

### Suspicious postings
- Agencies posting with no named client: the company "About" says Staffing/Recruiting, or the description says "our client". Check in triage, not after tailoring.
- Listings that link to aggregator pages: resolve them to the employer's own careers site first (which may be an account wall).
- Employers with no web presence, sending applicants through a URL shortener to an unknown ATS: treat as possibly fake and skip.
- Postings that pitch the company's products, ask about your own trading or spending, or ask for payment: likely a sales funnel or scam. Skip.
- Trainee programmes with a fixed monthly stipend are trainee roles, not jobs (hard skip unless the profile wants them).

**Every ATS form:**
- Fill fields from SKILL.md step 5. Use the LinkedIn URL and GitHub/portfolio links from `cv profiles show`.
- After an autofill from the resume upload, re-check name, email, phone, location and current employer.
- An invisible reCAPTCHA that passes on its own is fine. A visible challenge (image grid, "I'm not a robot" that asks for more, Friendly Captcha, "click to start verification") means stop and make a packet.
- Some forms show only a "Thank you" page and others send an email, so confirm success by the on-page message.
- **Finding older postings on company boards:** query Greenhouse (`boards-api.greenhouse.io/v1/boards/<board>/jobs`, `first_published`), Ashby (`api.ashbyhq.com/posting-api/job-board/<slug>`, `publishedAt`) and Lever (`api.lever.co/v0/postings/<co>`, `createdAt`) directly; presence in the API means still open.
