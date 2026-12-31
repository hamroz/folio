# Folio

A personal, local CV and application builder. Import your career history once, select a content base, tailor an English CV and cover letter to a job, review them, and export. The browser and CLI share the same SQLite database, document revisions, AI providers, and queue.

## Start

Requires Node.js **22.13 or newer** and npm. Node 24 LTS is a sensible default. Run commands from this project directory.

```sh
npm install
npm run dev
```

Open [Folio](http://127.0.0.1:3000). For a production build:

```sh
npm run build
npm start
```

The server binds to `127.0.0.1`. There is no account system or cloud deployment. Do not put this personal application behind a public proxy.

The default data location on macOS is `~/Library/Application Support/Folio`. Set `CV_BUILDER_DATA_DIR` in your shell or `.env.local` to change it. UI, CLI, and worker must use the same directory. Originals and exports are outside the repository by default.

## First application

1. Open **Career library → Import a CV**. PDF, DOCX, TXT, and Markdown are supported. Review the extracted text, ask the selected AI to propose facts, resolve any overlapping entries, and confirm the facts. You can also add and edit facts manually without AI.
2. Complete **Profile & voice** with your name, contact details, links, and optional writing sample. Photos are optional and excluded by default.
3. Adjust **Base CVs**. AI, Cybersecurity, and Full-stack are starting selections; create or duplicate more. Direction tags select relevant facts automatically unless you make explicit selections. Visual templates remain separate.
4. Create an application from a public URL or pasted job description. Choose a base or accept the suggestion. A manual draft is available immediately; AI tailoring runs in the persistent local queue.
5. Review **Job match** and the source facts behind each assessment. Answer useful follow-ups if you want; confirm proposed facts as reusable career material or application-only experience. Skipped questions do not add claims.
6. Edit the CV and cover letter, reorder sections, include/exclude experience, or rewrite a specific part. **AI edit** accepts natural-language instructions for the selected document, with separate CV and cover-letter histories. Lock wording you want regeneration to retain. Changes autosave as immutable revisions.
7. Open **Export**, select a design, return to the document preview if you change styling, and review both documents. Approve the exact revision and export PDF, editable DOCX, plain text, a combined PDF, or a ZIP package.

Exporting does not mark an application Applied. Track submission separately using Draft, Ready, Applied, Interview, Offer, Rejected, or Withdrawn. Notes, history, original postings, and exact exported files stay with the application.

## Apply from Claude Code (skills)

The repository ships Claude Code skills in `.claude/skills/`. Open this folder in Claude Code and they load automatically:

| Skill | What it does |
|---|---|
| `/auto-apply` | Searches job boards, triages every posting, shows one shortlist for your approval, then tailors a CV and letter for each job and submits through LinkedIn Easy Apply or the company's own form in your browser |
| `/apply` | Tailors a CV, cover letter and form answers for job links or descriptions you paste |
| `/easy-apply` | Same as `/apply`, but decides everything itself and asks nothing |
| `/apply-force` | `/apply` with stricter ATS and screening tactics for a role you really want |
| `/auto-apply-strat-focus` | Applies only to recent, high-fit postings and follows each one with a short note to the hiring manager |
| `/auto-apply-strat-outreach` | Finds newly funded companies and writes to them directly |
| `/daily-apply` | Unattended daily run of the auto-apply pipeline with a written report |

Set them up once:

1. Install and fill the career library (see **Start** and **First application** above). The skills only ever use confirmed facts from it.
2. Copy the profile template and edit it. It holds your search targets, skips, language rules and writing preferences:

   ```sh
   mkdir -p personal && cp docs/profile.example.md personal/profile.md
   ```

3. Put standard form answers (salary, notice period, work permit, start date) in `application-answers.md` in the Folio data folder.
4. Optional: copy `scripts/job-sources.json` to `personal/job-sources.json` and list the company boards for your market. Set CV language rules in `.env.local` (see `.env.example`).
5. For `/auto-apply`, connect the Claude in Chrome extension and sign in to LinkedIn and the job boards you use. Claude asks before it submits anything, hands CAPTCHAs and sign-ins to you, and never enters passwords.

`personal/` and `.env.local` are gitignored, so your profile, notes and answers stay on your machine.

## AI providers

**Codex is the default.** It uses the installed `codex` CLI and saved ChatGPT authentication. This implementation was exercised with `codex-cli 0.153.4`.

```sh
codex login
npm run cv -- doctor
```

Open **Settings** in the main sidebar. Select an executable path and a Codex model, then **Save preferences**. **Recommended** resolves the default from your installed Codex model catalog; selecting a named model pins it. Each generation records the resolved model. **Refresh models** reloads your available choices; an advanced field accepts an exact model ID. Generation launches non-interactive Codex in a temporary directory with read-only isolation, disabled tools and integrations, an app-controlled configuration, and a validated output schema. The CLI must support the configured isolation flags; older CLI versions should be upgraded. [Codex non-interactive documentation](https://learn.chatgpt.com/docs/non-interactive-mode)

The app does not bypass subscription usage limits. If authentication, quota, cancellation, or validation fails, previous documents remain available. Retry explicitly when ready.

Generation shows the resolved model, elapsed time, and separate drafting and factual-review stages. Each Codex request has a four-minute limit, with forced process cleanup on cancellation or timeout. Source references are constrained to the selected confirmed facts in the model's output schema and validated again before saving.

**OpenRouter is optional.** In **Settings → AI generation**, paste your key into **OpenRouter API key** and click **Save API key**. Folio stores it in the OS credential store (macOS Keychain on Mac), clears the input, and never returns the saved value to the browser. You can replace or remove it there. Select **OpenRouter API**, choose a compatible model with **Load models**, then **Save preferences**. Saving a key alone does not change providers. No restart is needed for a stored key.

Keys are scoped to the data-directory path and excluded from the database, exports and backups. Restoring to a different directory requires saving the key again. A configured `OPENROUTER_API_KEY` environment variable takes precedence and is identified in Settings; changes to environment variables require restarting the server/worker. Headless environments without an OS credential store can use that variable. API usage can incur charges; Folio never switches providers automatically.

CLI equivalents: `npm run cv -- settings models --provider codex` (or `openrouter`), `settings set --file settings.json`, `settings key-set` (raw key via stdin, never a command argument), and `settings key-delete`. Prefer the masked Settings field for interactive key entry.

AI actions send the selected career facts, posting, document, and relevant writing samples to the explicitly selected provider. Manual editing, reading, and existing document export work without an AI connection. Generation checks source references and runs a second factual audit; review the final wording yourself.

CVs and cover letters focus on supported strengths. Missing qualifications, eligibility gaps and source notes belong in Job match and review checks. The audit also checks employer-facing wording, removes identified commentary, and preserves locked text. Language entries use confirmed levels and render together as `English: C1; Spanish: B2`. Contact details occupy the first line; website links begin on the second line in PDF, DOCX and text exports.

### Edit with AI and Boost

Inside an application, select **Curriculum vitae** or **Cover letter**, then **AI edit**. Describe the change and click **Apply**, or press Cmd/Ctrl+Enter. Each request edits only the selected document, preserves locked wording, and saves a revision with the instruction and model. The two panels keep separate request histories and unsent instructions. Manual edits made while AI is running remain current; the AI result is saved in History for review.

**Boost**, beside **Tailor with AI**, is a separate, explicit action for improving both documents together. It strengthens wording and relevant transferable experience. The engine preserves contact details, identity, languages, education, certifications, and locked content. Boost uses the provider/model selected in Settings and shares the existing pause, cancel and retry controls.

Boost can also propose up to three unverified experience/project ideas for uncovered requirements. These appear under **Ideas to review** in AI edit and Job match, outside the CV and cover letter. **Review & add** lets you edit the proposed details and optional cover-letter paragraph; **Confirm & add to application** saves the reviewed material only to that application. Dismiss an idea to leave it out. Bases and reusable career facts stay unchanged. Boost does not promise a complete match or alter eligibility requirements.

## CLI

The browser does not need to be running. Prefix commands with `npm run cv --`; for clean machine-readable stdout, use `node --import tsx src/cli.ts --json` directly. `--help` is available for each group and command.

```sh
npm run cv -- profiles show
npm run cv -- profiles import ./my-cv.pdf --analyze
npm run cv -- imports show IMPORT_ID
npm run cv -- imports confirm IMPORT_ID --file reviewed-import.json

npm run cv -- facts add --file fact.json
npm run cv -- bases list
npm run cv -- bases duplicate full-stack --name "Platform engineering"

npm run cv -- jobs add --url "https://example.com/public-job"
npm run cv -- jobs add --file job-description.txt --company "Company" --title "Engineer"
npm run cv -- applications create JOB_ID --base full-stack --generate
npm run cv -- runs list
npm run cv -- runs wait RUN_ID
npm run cv -- applications show APPLICATION_ID
npm run cv -- applications edit APPLICATION_ID --file document-edit.json
npm run cv -- applications rewrite APPLICATION_ID --target summary --instruction "Make this more concise" --wait
npm run cv -- applications ai-edit APPLICATION_ID --document cv --instruction "Shorten the summary and lead with my API work" --wait
npm run cv -- applications ai-edit APPLICATION_ID --document letter --instruction "Make the opening more direct" --wait
npm run cv -- applications ai-history APPLICATION_ID --document letter
npm run cv -- applications boost APPLICATION_ID --wait
npm run cv -- applications suggestions APPLICATION_ID
npm run cv -- applications review-suggestion APPLICATION_ID SUGGESTION_ID --file reviewed-suggestion.json
npm run cv -- applications review-suggestion APPLICATION_ID SUGGESTION_ID --dismiss
npm run cv -- applications diff APPLICATION_ID
npm run cv -- applications approve APPLICATION_ID
npm run cv -- applications export APPLICATION_ID --use-saved-style --formats pdf,docx,txt --combined --zip --out ./application-files
npm run cv -- applications status APPLICATION_ID Applied
```

Structured edits accept `--file path.json`, `--file -` for stdin, or `--data '{"field":"value"}'`. Include a record `version` or document `expectedRevisionId` when working from a previously read copy to detect concurrent edits. Partial **record** fields merge into the current record; document edits replace the supplied complete `resume`, `letter`, or `style` structure.

`applications ai-edit` also accepts structured input containing `document`, `instruction`, and optional `expectedRevisionId`. A reviewed Boost suggestion file contains `fact` (the edited fact object), optional `letterText`, and optional `expectedRevisionId`. The engine always scopes accepted Boost facts to the application and rejects language, education and certification categories.

Example `fact.json`:

```json
{
  "category": "project",
  "label": "My project",
  "description": "Describe the work you actually did.",
  "skills": ["TypeScript"],
  "tags": ["full-stack"],
  "confirmed": true
}
```

For an import confirmation, provide `version`, `proposals`, optionally `profile`, and `resolutions`. A resolution maps the proposal index to `skip`, `add`, or the existing fact ID to replace. The `imports show` output provides proposed facts and conflict IDs.

```json
{
  "version": 2,
  "proposals": [],
  "resolutions": {"0": "skip"}
}
```

Populate `proposals` with the reviewed facts; an empty array imports no facts. Question answers have separate `applications answer` and `applications confirm-answer` commands so suggested facts are never silently confirmed. All UI actions are also accessible through `cv call ACTION --file payload.json`; the dispatcher is in `src/core/service.ts`.

Non-interactive export requires `--use-saved-style` or `--template ID`. Changing a style creates a new revision that must be approved. `--approve` explicitly approves it during export; otherwise use `applications approve` separately.

## Batches and recovery

```sh
npm run cv -- batches create --name "This week" --file jobs.json
npm run cv -- batches list
npm run cv -- batches pause BATCH_ID
npm run cv -- batches resume BATCH_ID
npm run cv -- batches retry BATCH_ID
npm run cv -- batches export BATCH_ID --formats pdf,docx,txt
```

```json
[
  {"url": "https://example.com/job-one", "baseId": "ai"},
  {"company": "Company", "title": "Engineer", "description": "Paste the full posting", "baseId": "full-stack"}
]
```

The UI also accepts multiple URLs, one per line. Batches support up to 100 postings. One failed import or generation does not discard completed work. Bulk export reports per-application errors and creates separate ZIPs for reviewed applications.

One detached Node worker processes the persisted queue sequentially. UI and CLI start the same worker when needed. Pausing an active generation cancels that attempt; resuming restarts it. Runs interrupted by shutdown are marked Interrupted and require an explicit retry. A worker exits after two idle minutes; `worker stop` stops it earlier. A stale worker lease expires after 15 seconds.

Opening or refreshing the workspace detects dead workers, so interrupted work offers a retry instead of remaining on a writing status. If the browser loses its connection, it identifies displayed progress as stale while reconnecting. Resume/retry buttons explicitly show and use the current Settings provider and model. CLI retries retain the original selection unless you pass `--provider` or `--model`, for example `runs retry RUN_ID --provider codex --model MODEL_ID`. There is no automatic fallback to a paid provider.

New facts affect subsequent runs. Existing documents change only when edited or regenerated. If you edit while generation is running, its result is retained in history instead of overwriting your newer revision.

## Templates and export details

Six original matching CV/letter sets: German Classic, German Modern, German Compact, General Minimal, General Professional, and General Technical. Choose monochrome, navy, charcoal, or restrained teal; A4 or US Letter; compact, comfortable, or relaxed spacing.

Defaults are English headings, A4, no photo, reverse chronological experience, and conventional single-column reading order. Birth date, marital status, and nationality are excluded. German presets are practical choices, not promises of universal acceptance. [Federal Employment Agency guidance](https://web.arbeitsagentur.de/bildung/bewerbung/lebenslauf), [Make it in Germany](https://www.make-it-in-germany.com/en/working-in-germany/job/application), [Greenhouse parsing guidance](https://support.greenhouse.io/hc/en-us/articles/200989175-Unsuccessful-resume-parse)

The PDF preview and PDF export use the same renderer and saved revision. PDFs are built for machine readers first: Folio renders semantic HTML (one `h1`, `h2` sections, `h3` entries, real lists and links) through headless Chrome, producing a tagged PDF with embedded font subsets, ToUnicode maps, a heading outline, `lang=en` and plain-ASCII metadata, so ATS and AI parsers read the text and structure exactly. Chrome, Chromium, Edge or Brave is found automatically (or set `FOLIO_CHROME_PATH`); without one, Folio falls back to react-pdf with embedded TrueType fonts (`FOLIO_PDF_ENGINE=react-pdf` forces this). Text stays selectable, contact links remain clickable, and longer content flows onto additional pages. The app warns when a CV exceeds two pages or a cover letter exceeds one; it does not silently discard content or reduce font sizes. DOCX uses corresponding fonts, colors, and content; pagination can differ between Word and LibreOffice. Plain text is useful for application forms.

## Tracker

**Tracker** in the sidebar (`/tracker`) lists every application with its posting link, status, date sent, status history, notes and a read-only viewer for the exact CV and cover letter PDFs exported for it. Changing a status there records it in the application's history. The CLI shares the same data: `npm run cv -- tracker`, `npm run cv -- applications status APPLICATION_ID Applied`, `npm run cv -- applications notes APPLICATION_ID "text"`. Statuses: Draft, Ready, Applied, No response, Interview, Offer, Rejected, Withdrawn.

## Backups

Use Settings to download a backup, or:

```sh
npm run cv -- backup create ./folio-backup.zip
npm run cv -- worker stop
npm run cv -- backup restore ./folio-backup.zip --replace
```

Backups include records, revision history, originals, photos, and exports. Environment files, credentials, and Codex authentication are excluded. Restore validates files and writes a safety backup into the data directory before replacing records. Allow the worker to stop and avoid edits from another UI/CLI session during restore. The restore limit is 250 MB of uncompressed file content.

## Development and checks

```sh
npm run typecheck
npm test
npm run build
npm run format:check
# Optional: consumes your Codex subscription quota using synthetic test data
npm run test:live-codex
npm run test:live-refinement
```

See [architecture](docs/architecture.md) and [verification notes](docs/verification.md). The production application has no runtime dependency on a browser testing service.

Keyboard: Cmd/Ctrl+K opens the command palette; Cmd/Ctrl+J creates an application; Cmd/Ctrl+S saves the current document. Cmd/Ctrl+Z uses native undo inside inputs, and document undo outside inputs. The editor's Undo button restores prior local edits; History restores saved revisions. Narrow screens switch editor and PDF preview into tabs.

Known limits: scanned PDF OCR is not included; paste the text instead. Blocked, login-only, and unsupported JavaScript job pages also require pasted text. Imports preserve content and originals, not the old document's visual design. Imported files are limited to 12 MB; extraction uses up to 120,000 characters with a warning for larger text. No automatic submissions, scheduled job scraping, detector scores, or universal ATS score are included.
