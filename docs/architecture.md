# Architecture

Folio is a local Node application with two interfaces. Next.js App Router serves the browser. Commander provides the CLI. Both call the framework-independent dispatcher and TypeScript services under `src/core`.

## Boundaries

- `models.ts`: shared Zod schemas and template definitions.
- `store.ts`: SQLite/Drizzle persistence, initialization, optimistic record versions, immutable revisions and exports.
- `intake.ts`: original-file storage, PDF/DOCX text extraction, conflict detection, safe public URL retrieval, structured job extraction.
- `applications.ts`: base selection, snapshots, manual editing, comparison, locks, generation, source checks, optional questions, batches.
- `providers.ts`: structured Codex and OpenRouter adapters. OpenRouter credentials live in the OS credential store through `credentials.ts`, with explicit environment-variable precedence; Codex uses its existing authentication storage. No secret is part of the SQLite schema. `codex-models.ts` reads the model catalog without creating a thread and resolves the recommended model before generation.
- `queue.ts` and `worker.ts`: a persisted sequential queue with a SQLite worker lease, heartbeat, cancellation, and explicit interrupted-run recovery.
- `documents.tsx`: common PDF, Word, text, combined PDF, and ZIP export services.
- `backup.ts`: versioned ZIP snapshots containing validated database records and files.
- `service.ts`: one operation dispatcher used by route handlers and CLI.
- `components`: browser workspace, career library, bases, editor, PDF.js canvas and selectable text layer, templates, and settings.

Records live in a typed generic SQLite table with a composite kind/ID key. JSON payloads are validated through their corresponding schema. SQLite uses WAL, a busy timeout, transactions, and conditional version updates. Schema migration version 1 is recorded; future incompatible schema changes should introduce an explicit migration rather than relying only on Zod defaults.

A manual edit creates a new immutable document revision and atomically updates the application head. Each revision contains both documents, style, source snapshots, requirement coverage, questions, provider metadata, and a parent revision ID. Review approval references that exact revision. Exports reference immutable revision IDs and never resolve content from another application's head.

Generation reads confirmed facts and the selected base, preserves locked wording and its historical fact sources, validates structured output and fact references, then performs a separate factual audit. A late result is saved to history if the current head changed during generation. The career library and base are never silently updated by tailoring.

The queue records the input revision and selected provider/model. A run is claimed transactionally. Pause or cancel aborts the current provider request; errors are recorded without deleting previous documents. A replacement worker marks abandoned running requests Interrupted instead of spending provider quota by replaying them automatically.

Public job retrieval resolves and pins an approved public IP address, validates each redirect, rejects local/private destinations and unusual ports, and limits body size and time. JSON-LD JobPosting data is preferred to readable HTML. Scripts are not executed. Imported text and job descriptions are sent to AI as data.

The HTTP surface accepts localhost hosts and matching origins; mutations also require a custom client header. It is intended for one trusted local user and is not a multi-user or internet-facing service. There is no Redis, remote database, authentication system, or deployment layer.

## Extending the app

Add a new core operation and expose it through both `service.ts` and `cli.ts`, then connect a UI control. Keep browser code free of credentials and filesystem imports. Add Zod output schemas for any new AI task. Preserve provider selection explicitly and never add an automatic paid fallback.

Template changes should be tested with short and very long documents, including text extraction, page bounds, links, DOCX content, and the actual browser PDF preview. Content selections belong to bases; template styling belongs to revisions.
