# Verification

Verified on 12 September 2026 on macOS with Node 26.8.2 and Codex CLI 0.153.4. Synthetic people, employers, and job postings were used in isolated temporary data directories.

## Automated checks

`npm run typecheck` passes. `npm test` passes **37 tests** across six suites:

- Original-file retention, overlapping import conflicts, explicit resolution, PDF/DOCX text extraction, and scanned/empty PDF detection.
- Career/base isolation, immutable revisions, stale-edit rejection, exact reviewed exports, locked content, factual source references, and an independent factual audit.
- Reusable confirmed answers, restored fact snapshots, preserved original job text, and revision-specific filenames.
- Per-job batch failure isolation, successful neighboring jobs, explicit retry, pause/resume/cancel, stale worker recovery, and provider failures preserving existing work.
- All six PDF templates with short and long CVs, an oversized individual bullet, extracted text in reading order, and page-bound checks. DOCX text matches the source content. Combined PDF and ZIP bundles contain the expected documents.
- Backup/restore of history and files, exclusion of the API key, and path traversal rejection.
- Private/local address rejection, duplicate detection, structured JobPosting extraction, and validation of redirect destinations.
- OpenRouter structured results, malformed output, authentication errors, rate limits, and cancellation, using mocked responses without paid API calls.
- CLI/UI shared records and selective browser history loading.

`npm run build` creates the Next.js production application. `npm run format:check` checks the maintained source; generated Next.js files are excluded. Dependency installation reported zero known vulnerabilities at verification time.

## Generation recovery update — 17 September 2026

- The updated suite passes **46 tests across seven suites**, including the new recovery cases below.
- Added regression coverage for Codex protocol progress, recovered stream errors, bounded timeout/cancellation, descendant-process cleanup, incomplete exits and sanitized diagnostics.
- Provider output schemas restrict career references to the confirmed facts selected for that application. Invalid references are still rejected before any revision is saved.
- Dead workers are detected when workspace state is loaded, including a missing process with a fresh heartbeat. Live workers and paused requests remain untouched, and recovery does not start provider requests automatically.
- Resume/retry supports an explicit provider/model choice and clears attempt timestamps. Without explicit overrides, CLI retries retain the original provider; there is no automatic paid fallback.
- A real application completed with `gpt-5.6-sol` through drafting and factual audit. The browser reflected live progress, then displayed the new revision and its PDF without errors. Earlier revisions remained available. No personal test data was added to the repository.
- TypeScript and formatting checks pass. The production build was not repeated during this update because the user's development server was running; the updated application was compiled and exercised through that server.

## Application wording and layout update — 17 September 2026

- **53 tests across eight suites** cover the existing behavior plus employer-facing copy validation, exact editorial removals, locked wording, factual headline corrections, canonical language levels, and all six templates' contact/language layout.
- Generation and import rules keep provenance notes out of visible language descriptions. Missing qualifications and eligibility concerns remain in requirement coverage and review checks. The audit identifies factual issues by known document IDs and checks wording separately; malformed or lingering assessment copy cannot silently replace the previous revision.
- A live Codex generation produced clean CV and cover-letter copy. The restored base headline and corrected languages were verified in the saved revision. The actual PDF rendered as two CV pages and one cover-letter page, without overflow warnings. All three pages were visually inspected, including two contact rows and the single language line. Earlier revisions and exported files remain available.
- PDF text coordinates confirm that LinkedIn/GitHub share a second contact line; their hyperlinks remain intact. DOCX and plain text contain matching contact groups and inline languages across all templates. The development-server preview displayed the new revision with no browser errors. TypeScript and formatting checks pass.

## Live checks

### AI editing and Boost update — 17 September 2026

- **60 tests across nine suites** pass. New cases exercise independent CV/letter edits, locks, attempts to modify protected fields, hypothetical suggestions staying outside documents, application-only confirmation, dismissal, stale reviews, and late results preserving newer manual changes.
- Live Codex checks with `gpt-5.6-sol` passed for a CV edit, a cover-letter edit, and Boost, using fictional data in a temporary directory. Boost retained the original protected sections and created an unverified project suggestion separately. `npm run test:live-refinement` repeats these checks and consumes subscription quota.
- A production build passed from an isolated source copy while the user's development server stayed running. Browser checks verified separate instructions/history, enabled/disabled actions, the live PDF, and the proposal review form. Confirming edited test material updated both documents and removed the suggestion. The 390px layout kept the assistant controls usable; no browser errors were observed.
- TypeScript and formatting checks pass. Personal applications and career facts were not used for these provider tests or modified by verification.

The Codex provider was exercised using saved ChatGPT authentication through both the shared engine and the browser's detached queue. The UI run extracted Cedar Systems and the Full-stack Engineer role, generated both documents in English, preserved a manually locked summary verbatim, and left unsupported Kubernetes and English-proficiency claims out.

`npm run test:live-codex` reproduces the optional provider smoke test and consumes subscription quota. `npm run test:live-url` verifies actual public HTTPS retrieval against example.com, including the pinned DNS transport path. Both passed. OpenRouter was validated with mock responses; a paid live OpenRouter generation was not run because no API key was configured.

## Browser and document review

The local application was exercised in the Codex in-app browser:

1. Entered a profile and confirmed employment fact through the UI.
2. Created a manual draft from pasted job text without AI.
3. Edited and locked the summary, then queued Codex generation.
4. Inspected requirement assessments and opened supporting fact snapshots.
5. Reviewed actual CV and cover-letter PDFs, switched design and palette, and exported separate PDF/DOCX/TXT files plus a combined PDF and ZIP.
6. Exported that same reviewed revision from the CLI, with the application still marked Draft.
7. Navigated with the command palette using Cmd+K, text entry, Tab, and Return.
8. Checked light/dark appearance, the desktop layout, narrow-screen edit/preview tabs, and accessible labels on icon-only controls.
9. Temporarily enlarged the application's root text size to 200%, inspected the list and editor, and confirmed no horizontal page overflow. Removed the temporary override; relative font sizes and layout fixes remain.
10. Inspected browser error logs; no browser errors remained during the final review.

The exported German Classic DOCX CV and cover letter were opened by the bundled LibreOffice renderer. Both rendered as clean single-page documents, and their page images were inspected. The six-template suite separately checks PDF bounds and DOCX content. Word pagination may vary between word processors.

Test profiles, original files, and exports were kept outside the default user workspace. Fresh workspaces start empty and ready for career material. Personal imports are runtime data, separate from the source repository.

## Settings and credentials

- Settings is in the primary navigation and command palette. Model preferences use optimistic version checks.
- Codex model discovery and explicit recommended-model invocation are covered by a protocol fixture.
- Credential tests cover save/replace/delete, workspace isolation, environment precedence, locked-store errors and absence of secrets from responses, state and backups. Native macOS Keychain save/read/delete was also verified using a temporary synthetic value and cleaned up.
- The user’s career data is runtime data outside the repository; no personal fixture or seed is shipped.
- Added regression coverage for slotted link buttons: the Settings backup link previously caused the page to crash.
- A live fictional application generation passed using the resolved `gpt-6-astra` model after the model-picker change.

- Browser verification confirmed masked key entry, empty input after save, saved status after reload, removal of the temporary key, successful preference saving, and navigation to populated bases.

## Career Ops integration (2026-09-17)

Removed on 29 September 2026 in favour of the chat-driven `/apply` workflow; the notes below are historical.


- Full suite: 11 files, 80 tests passed. Type checking, formatting, and production build passed.
- Pinned runtime installation succeeded in an isolated temporary data folder using the installed Codex CLI 0.153.4 and saved ChatGPT login.
- Real Codex evaluation and CV/cover-letter generation completed with synthetic candidate/job data. Both PDFs were rendered to images and visually inspected; each is a readable single page. Missing context produced a persistent Needs input result before the synthetic answers were supplied.
- Real Codex answer drafting and deterministic filling passed against a synthetic local application form. Submission was never invoked. Separate fixtures cover the three ATS families, hidden exact-field uploads, manual controls, changed fields, cancellation, and partial failures.
- The unchanged upstream scanner ran against synthetic HTTP fixtures for Greenhouse, Lever, and Ashby. A second scan added zero jobs and reported three duplicates; a broken fourth board was retained as an individual source error. No evaluation was started by scanning.
- The production UI was inspected in Chrome at desktop and mobile sizes: no page errors or horizontal page overflow. The shared PDF preview rendered selectable document text. The setup action remained disabled until review confirmation.
- A detached worker finished an import after the initiating CLI command exited; a subsequent command read the completed durable result.
- No real employer form was submitted, and no production candidate snapshot was imported. Live employer variations remain experimental and may require the saved-answer/manual handoff.
