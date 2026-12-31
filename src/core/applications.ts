import { randomUUID } from 'node:crypto';
import { diffLines } from 'diff';
import { create, get, list, update, transaction, AppError } from './store';
import {
  generationSchemaForFacts,
  boostSuggestionOutputSchema,
  boostFactSchema,
  resumeSchema,
  letterSchema,
  styleSchema,
  sectionTitles,
  type Fact,
  type Entity,
  type Generated,
  type Data,
  type Revision,
  type BoostSuggestion,
} from './models';
import { generate } from './providers';
import { readJob, analyzeJob } from './intake';
import {
  contactLines,
  isLanguageSection,
  languageLine,
  cleanLanguageDescription,
  formatPeriod,
  stripBold,
} from './presentation';
import {
  documentAuditSchemaForDraft,
  documentCopyTargets,
  applyEditorialRemovals,
  validateDocumentCopy,
} from './writing';
import { keepEditScope, protectBoostFields } from './refinement';

export function selectedFacts(base: Entity<'base'>, applicationId = '') {
  return list('fact').filter(
    (f) =>
      f.confirmed &&
      ((f.scope === 'application' && f.applicationId === applicationId) ||
        (f.scope === 'career' &&
          !base.excludedFactIds.includes(f.id) &&
          (base.factIds.length
            ? base.factIds.includes(f.id)
            : !f.tags.length || f.tags.includes(base.direction)))),
  );
}
export function snapshots(baseId: string, applicationId = '') {
  const profile = get('profile', 'me'),
    base = get('base', baseId),
    facts = selectedFacts(base, applicationId);
  return { profile, base, facts };
}
export function buildDraft(application: Entity<'application'>): Generated {
  const { profile, base, facts } = snapshots(application.baseId, application.id);
  const job = get('job', application.jobId);
  const sections = base.sectionOrder
    .map((category) => ({
      id: category,
      title: sectionTitles[category],
      entries: facts
        .filter((f) => f.category === category)
        .sort((a, b) =>
          category === 'language'
            ? base.factIds.length
              ? base.factIds.indexOf(a.id) - base.factIds.indexOf(b.id)
              : a.label.localeCompare(b.label)
            : (b.endDate === 'Present' ? '9999' : b.startDate).localeCompare(
                a.endDate === 'Present' ? '9999' : a.startDate,
              ),
        )
        .map((f) => ({
          id: f.id,
          heading: f.label,
          subheading: f.organization,
          meta: [f.location, formatPeriod(f.startDate, f.endDate)].filter(Boolean).join(' · '),
          text:
            f.category === 'language'
              ? cleanLanguageDescription(base.preferredWording[f.id] || f.description)
              : base.preferredWording[f.id] || f.description,
          sourceFactIds: [f.id],
          locked: false,
          bullets: f.bullets.map((text, i) => ({
            id: `${f.id}-bullet-${i}`,
            text,
            sourceFactIds: [f.id],
            locked: false,
          })),
        })),
    }))
    .filter((s) => s.entries.length);
  return {
    resume: {
      name: profile.name,
      headline: base.headline || profile.headline,
      summary: base.summary,
      summaryLocked: false,
      summaryFactIds: facts.map((f) => f.id),
      contact: [profile.email, profile.phone, profile.location, ...profile.links].filter(Boolean),
      photoAssetId: profile.photoAssetId,
      sections,
    },
    letter: {
      recipient: job.company,
      subject: `Application for ${job.title}`,
      date: new Date().toLocaleDateString('en-GB', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      }),
      greeting: 'Dear Hiring Team,',
      paragraphs: [
        {
          id: randomUUID(),
          text: `I am applying for the ${job.title} position${job.company ? ` at ${job.company}` : ''}.`,
          sourceFactIds: [],
          locked: false,
        },
      ],
      signoff: 'Kind regards,',
      name: profile.name,
    },
    coverage: job.requirements.map((requirement, i) => ({
      id: `req-${i}`,
      requirement,
      status: 'not evidenced' as const,
      sourceFactIds: [],
      reason:
        'Generate a tailored draft to analyze this requirement, or assess it during your review.',
      eligibility: /language|fluen|german|deutsch|visa|permit|relocat|degree/i.test(requirement),
    })),
    questions: [],
    checks: [
      ...(!profile.name ? ['Add your name to the career profile.'] : []),
      ...(!profile.email && !profile.phone ? ['Add an email address or phone number.'] : []),
      ...(!facts.length ? ['Add confirmed career facts to create a substantive CV.'] : []),
      'This is an unreviewed base draft. Tailor or edit it before export.',
    ],
  };
}
export function createApplication(jobId: string, baseId?: string, batchId = '') {
  const job = get('job', jobId);
  const base = get('base', baseId || job.suggestedBaseId || 'full-stack');
  return transaction(() => {
    let app = create('application', { jobId, baseId: base.id, batchId });
    const draft = buildDraft(app);
    const snapshot = snapshots(base.id, app.id);
    const revision = create('revision', {
      ...draft,
      applicationId: app.id,
      parentId: '',
      style: get('settings', 'local').style,
      reason: 'Created from base',
      sourceSnapshot: { ...snapshot, job },
      provider: 'manual',
      model: '',
      usage: {},
    });
    app = update('application', app.id, { ...app, currentRevisionId: revision.id }, app.version);
    return app;
  });
}
export function currentRevision(id: string) {
  const app = get('application', id);
  return get('revision', app.currentRevisionId);
}
export function isReviewed(revisionId: string) {
  return list('review').some((r) => r.revisionId === revisionId);
}
export function approveRevision(applicationId: string, revisionId: string) {
  return transaction(() => {
    const app = get('application', applicationId);
    const revision = get('revision', revisionId);
    if (revision.applicationId !== app.id || app.currentRevisionId !== revisionId)
      throw new AppError('Approve the current document revision.', 409);
    if (!revision.resume.name.trim())
      throw new AppError('Add your name before approving this application.');
    if (isReviewed(revisionId)) return list('review').find((r) => r.revisionId === revisionId)!;
    return create('review', { applicationId, revisionId });
  });
}
export function saveRevision(
  applicationId: string,
  input: {
    expectedRevisionId: string;
    resume?: unknown;
    letter?: unknown;
    style?: unknown;
    reason?: string;
    coverage?: Generated['coverage'];
    questions?: Generated['questions'];
    sourceSnapshot?: Revision['sourceSnapshot'];
    checks?: string[];
    boostSuggestions?: BoostSuggestion[];
  },
) {
  return transaction(() => {
    const app = get('application', applicationId);
    if (app.currentRevisionId !== input.expectedRevisionId)
      throw new AppError(
        'This application changed elsewhere. Reload it to keep both sets of edits.',
        409,
        'VERSION_CONFLICT',
      );
    const previous = get('revision', app.currentRevisionId);
    const data = {
      ...previous,
      resume: input.resume ? resumeSchema.parse(input.resume) : previous.resume,
      letter: input.letter ? letterSchema.parse(input.letter) : previous.letter,
      style: input.style ? styleSchema.parse(input.style) : previous.style,
      coverage: input.coverage || previous.coverage,
      boostSuggestions: input.boostSuggestions ?? previous.boostSuggestions ?? [],
      questions: input.questions || previous.questions,
      parentId: previous.id,
      reason: input.reason || 'Manual edit',
      provider: 'manual',
      model: '',
      usage: {},
    };
    const sourceSnapshot = structuredClone(input.sourceSnapshot || previous.sourceSnapshot);
    const referenced = new Set([
      ...data.resume.summaryFactIds,
      ...data.resume.sections.flatMap((s) =>
        s.entries.flatMap((e) => [
          ...e.sourceFactIds,
          ...e.bullets.flatMap((b) => b.sourceFactIds),
        ]),
      ),
      ...data.letter.paragraphs.flatMap((p) => p.sourceFactIds),
    ]);
    if (!input.sourceSnapshot)
      for (const fact of list('fact'))
        if (referenced.has(fact.id) && !sourceSnapshot.facts.some((f) => f.id === fact.id))
          sourceSnapshot.facts.push(fact);
    const revision = create('revision', {
      ...data,
      sourceSnapshot,
      checks: input.checks || previous.checks,
    });
    update('application', app.id, { ...app, currentRevisionId: revision.id }, app.version);
    return revision;
  });
}
export function restoreRevision(
  applicationId: string,
  revisionId: string,
  expectedRevisionId: string,
) {
  const revision = get('revision', revisionId);
  if (revision.applicationId !== applicationId)
    throw new AppError('Revision belongs to another application.');
  return saveRevision(applicationId, {
    expectedRevisionId,
    resume: revision.resume,
    letter: revision.letter,
    style: revision.style,
    coverage: revision.coverage,
    questions: revision.questions,
    sourceSnapshot: revision.sourceSnapshot,
    checks: revision.checks,
    boostSuggestions: revision.boostSuggestions || [],
    reason: `Restored revision ${revisionId.slice(0, 8)}`,
  });
}
export function resolveBoostSuggestion(
  applicationId: string,
  input: {
    expectedRevisionId: string;
    suggestionId: string;
    action: 'include' | 'dismiss';
    fact?: Data<'fact'>;
    letterText?: string;
  },
) {
  return transaction(() => {
    const previous = currentRevision(applicationId);
    if (previous.id !== input.expectedRevisionId)
      throw new AppError(
        'The application changed. Reload the suggestions before reviewing.',
        409,
        'VERSION_CONFLICT',
      );
    const suggestion = (previous.boostSuggestions || []).find((s) => s.id === input.suggestionId);
    if (!suggestion) throw new AppError('Suggestion not found in this revision.', 404);
    const resume = structuredClone(previous.resume);
    const letter = structuredClone(previous.letter);
    const snapshot = structuredClone(previous.sourceSnapshot);
    if (input.action === 'include') {
      if (!input.fact)
        throw new AppError('Review and provide the experience details before adding them.');
      const data = boostFactSchema.parse(input.fact);
      const fact = create('fact', {
        ...data,
        scope: 'application',
        applicationId,
        confirmed: true,
        source: 'User-confirmed application-only experience from a Boost suggestion',
      });
      snapshot.facts.push(fact);
      let section = resume.sections.find((s) => s.id === fact.category);
      if (!section) {
        section = { id: fact.category, title: sectionTitles[fact.category], entries: [] };
        const before = resume.sections.findIndex((s) =>
          ['education', 'certification', 'language'].includes(s.id),
        );
        resume.sections.splice(before < 0 ? resume.sections.length : before, 0, section);
      }
      section.entries.push({
        id: fact.id,
        heading: fact.label,
        subheading: fact.organization,
        meta: [fact.location, formatPeriod(fact.startDate, fact.endDate)]
          .filter(Boolean)
          .join(' · '),
        text: fact.description,
        sourceFactIds: [fact.id],
        locked: false,
        bullets: fact.bullets.map((text) => ({
          id: randomUUID(),
          text,
          sourceFactIds: [fact.id],
          locked: false,
        })),
      });
      if (input.letterText?.trim())
        letter.paragraphs.push({
          id: randomUUID(),
          text: input.letterText.trim(),
          sourceFactIds: [fact.id],
          locked: false,
        });
    }
    return saveRevision(applicationId, {
      expectedRevisionId: previous.id,
      resume,
      letter,
      sourceSnapshot: snapshot,
      boostSuggestions: (previous.boostSuggestions || []).filter((s) => s.id !== suggestion.id),
      reason:
        input.action === 'include'
          ? 'Confirmed and added Boost suggestion'
          : 'Dismissed Boost suggestion',
    });
  });
}
export function documentText(
  revision: Pick<Revision, 'resume' | 'letter'>,
  document: 'cv' | 'letter' = 'cv',
) {
  if (document === 'letter') {
    const l = revision.letter;
    return [
      revision.resume.name,
      contactLines(revision.resume.contact)
        .map((line) => line.join(' | '))
        .join('\n'),
      l.date,
      l.recipient,
      l.subject,
      l.greeting,
      ...l.paragraphs.map((p) => p.text),
      l.signoff,
      l.name,
    ]
      .filter(Boolean)
      .join('\n\n');
  }
  const r = revision.resume;
  return [
    r.name,
    r.headline,
    contactLines(r.contact)
      .map((line) => line.join(' | '))
      .join('\n'),
    stripBold(r.summary),
    ...r.sections.flatMap((s) => [
      s.title,
      ...(isLanguageSection(s)
        ? [languageLine(s)]
        : s.entries.flatMap((e) => [
            e.heading,
            e.subheading,
            e.meta,
            stripBold(e.text),
            ...e.bullets.map((b) => `• ${stripBold(b.text)}`),
          ])),
    ]),
  ]
    .filter(Boolean)
    .join('\n');
}
export function revisionDiff(applicationId: string, fromId?: string) {
  const to = currentRevision(applicationId);
  const revisions = list('revision')
    .filter((r) => r.applicationId === applicationId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const from = fromId
    ? get('revision', fromId)
    : to.parentId
      ? get('revision', to.parentId)
      : revisions[0];
  if (from.applicationId !== applicationId)
    throw new AppError('Revision belongs to another application.');
  const base = buildDraft(get('application', applicationId));
  return {
    fromId: from.id,
    toId: to.id,
    cv: diffLines(documentText(from), documentText(to)),
    letter: diffLines(documentText(from, 'letter'), documentText(to, 'letter')),
    base: diffLines(documentText(base), documentText(to)),
  };
}
export function applyLocks(next: Generated, previous: Generated): Generated {
  const result = structuredClone(next);
  if (previous.resume.summaryLocked) {
    result.resume.summary = previous.resume.summary;
    result.resume.summaryLocked = true;
    result.resume.summaryFactIds = previous.resume.summaryFactIds;
  }
  for (const section of previous.resume.sections) {
    for (const entry of section.entries) {
      if (!entry.locked && !entry.bullets.some((b) => b.locked)) continue;
      let targetSection = result.resume.sections.find((s) => s.id === section.id);
      if (!targetSection) {
        targetSection = { ...section, entries: [] };
        result.resume.sections.push(targetSection);
      }
      let index = targetSection.entries.findIndex((e) => e.id === entry.id);
      if (entry.locked || index < 0) {
        if (index < 0) targetSection.entries.push(structuredClone(entry));
        else targetSection.entries[index] = structuredClone(entry);
        continue;
      }
      const target = targetSection.entries[index];
      for (const bullet of entry.bullets.filter((b) => b.locked)) {
        const i = target.bullets.findIndex((b) => b.id === bullet.id);
        if (i < 0) target.bullets.push(structuredClone(bullet));
        else target.bullets[i] = structuredClone(bullet);
      }
    }
  }
  for (const paragraph of previous.letter.paragraphs.filter((p) => p.locked)) {
    const i = result.letter.paragraphs.findIndex((p) => p.id === paragraph.id);
    if (i < 0) result.letter.paragraphs.push(structuredClone(paragraph));
    else result.letter.paragraphs[i] = structuredClone(paragraph);
  }
  return result;
}
export function validateSources(result: Generated, facts: Fact[]) {
  const known = new Set(facts.map((f) => f.id));
  const refs = [
    ...result.resume.summaryFactIds,
    ...result.resume.sections.flatMap((s) =>
      s.entries.flatMap((e) => [...e.sourceFactIds, ...e.bullets.flatMap((b) => b.sourceFactIds)]),
    ),
    ...result.letter.paragraphs.flatMap((p) => p.sourceFactIds),
    ...result.coverage.flatMap((c) => c.sourceFactIds),
  ];
  if (refs.some((id) => !known.has(id)))
    throw new AppError(
      'Generation referenced unknown career facts. The previous draft was preserved.',
      502,
      'UNSUPPORTED_CLAIM',
    );
  for (const entry of result.resume.sections.flatMap((s) => s.entries)) {
    if (!entry.sourceFactIds.length)
      throw new AppError(
        'A generated CV entry has no supporting career fact.',
        502,
        'UNSUPPORTED_CLAIM',
      );
    if (entry.bullets.some((b) => b.text && !b.sourceFactIds.length))
      throw new AppError(
        'A generated CV bullet has no supporting career fact.',
        502,
        'UNSUPPORTED_CLAIM',
      );
    const source = facts.find((f) => f.id === entry.id);
    if (source && !entry.locked) {
      entry.heading = source.label;
      entry.subheading = source.organization;
      entry.meta = [source.location, formatPeriod(source.startDate, source.endDate)]
        .filter(Boolean)
        .join(' · ');
    }
  }
  result.coverage = result.coverage.map((c) =>
    c.status === 'supported' && !c.sourceFactIds.length
      ? { ...c, status: 'not evidenced', reason: 'No supporting career fact was supplied.' }
      : c,
  );
}
export function enqueue(
  applicationId: string,
  input: {
    provider?: 'codex' | 'openrouter';
    model?: string;
    operation?: 'generate' | 'rewrite' | 'edit' | 'boost';
    document?: 'cv' | 'letter';
    expectedRevisionId?: string;
    instruction?: string;
    targetId?: string;
  } = {},
) {
  const app = get('application', applicationId);
  if (input.expectedRevisionId && input.expectedRevisionId !== app.currentRevisionId)
    throw new AppError(
      'The application changed. Reload it before asking AI to edit.',
      409,
      'VERSION_CONFLICT',
    );
  if (input.operation === 'edit' && !input.instruction?.trim())
    throw new AppError('Describe the change you want.');
  const settings = get('settings', 'local');
  const provider = input.provider || settings.provider;
  if (
    list('run').some(
      (r) =>
        r.applicationId === applicationId && ['running', 'queued', 'paused'].includes(r.status),
    )
  )
    throw new AppError('This application already has a queued or running request.', 409);
  return create('run', {
    ...input,
    applicationId,
    provider,
    model: input.model ?? (provider === 'codex' ? settings.codexModel : settings.openrouterModel),
    inputRevisionId: app.currentRevisionId,
    inputApplicationVersion: app.version,
  });
}
export function controlRun(
  id: string,
  action: 'pause' | 'resume' | 'cancel' | 'retry',
  selection: { provider?: 'codex' | 'openrouter'; model?: string } = {},
) {
  const run = get('run', id);
  const allowed =
    action === 'pause'
      ? ['queued', 'running']
      : action === 'resume'
        ? ['paused']
        : action === 'cancel'
          ? ['queued', 'running', 'paused']
          : ['failed', 'cancelled', 'interrupted'];
  if (!allowed.includes(run.status))
    throw new AppError(`Cannot ${action} a ${run.status} request.`);
  const status = action === 'pause' ? 'paused' : action === 'cancel' ? 'cancelled' : 'queued';
  const app = get('application', run.applicationId);
  const restarting = status === 'queued';
  if (!restarting && (selection.provider !== undefined || selection.model !== undefined))
    throw new AppError('Choose a provider/model when retrying or resuming.');
  const provider = selection.provider ?? run.provider;
  const settings = get('settings', 'local');
  const model =
    selection.model ??
    (provider !== run.provider
      ? provider === 'codex'
        ? settings.codexModel
        : settings.openrouterModel
      : run.model);
  return update(
    'run',
    id,
    {
      ...run,
      status,
      stage: status === 'queued' ? 'Waiting' : status,
      provider,
      model,
      startedAt: restarting ? '' : run.startedAt,
      completedAt: restarting ? '' : run.completedAt,
      resultRevisionId: restarting ? '' : run.resultRevisionId,
      error: '',
      inputRevisionId: app.currentRevisionId,
      inputApplicationVersion: app.version,
    },
    run.version,
  );
}
export async function executeRun(id: string, signal?: AbortSignal) {
  const run = get('run', id);
  const app = get('application', run.applicationId);
  const previous = get('revision', run.inputRevisionId);
  if (app.currentRevisionId !== run.inputRevisionId)
    throw new AppError(
      'The application was edited while queued. Retry to generate from the current revision.',
      409,
      'VERSION_CONFLICT',
    );
  const snapshot = snapshots(app.baseId, app.id);
  // Document edits/boosts start from the displayed revision, including facts
  // still referenced there after the user changes a base selection.
  if (['edit', 'boost'].includes(run.operation))
    for (const old of previous.sourceSnapshot.facts)
      if (old.confirmed) {
        const index = snapshot.facts.findIndex((fact) => fact.id === old.id);
        if (index < 0) snapshot.facts.push(old as Fact);
        else if (
          run.operation === 'boost' &&
          ['language', 'education', 'certification'].includes(String(old.category))
        )
          snapshot.facts[index] = old as Fact;
      }
  let job = get('job', app.jobId);
  // Keep factual provenance for intentionally locked historical wording.
  const lockedIds = new Set([
    ...(previous.resume.summaryLocked ? previous.resume.summaryFactIds : []),
    ...previous.resume.sections.flatMap((s) =>
      s.entries.flatMap((e) => [
        ...(e.locked || e.bullets.some((b) => b.locked) ? e.sourceFactIds : []),
        ...e.bullets.filter((b) => e.locked || b.locked).flatMap((b) => b.sourceFactIds),
      ]),
    ),
    ...previous.letter.paragraphs.filter((p) => p.locked).flatMap((p) => p.sourceFactIds),
  ]);
  for (const old of previous.sourceSnapshot.facts)
    if (lockedIds.has(String(old.id))) {
      const index = snapshot.facts.findIndex((f) => f.id === old.id);
      if (index < 0) snapshot.facts.push(old as Fact);
      else snapshot.facts[index] = old as Fact;
    }
  if (!snapshot.facts.length)
    throw new AppError(
      'Add confirmed career facts before generating. You can still edit this application manually.',
    );
  const progress = (stage: string) => {
    const current = get('run', id);
    if (current.status === 'running') update('run', id, { ...current, stage }, current.version);
  };
  if (!job.company || job.title === 'Untitled position') {
    progress('Reading the job requirements');
    job = await analyzeJob(job.id, { provider: run.provider, model: run.model, signal });
  }
  const outputSchema = generationSchemaForFacts(snapshot.facts.map((fact) => fact.id));
  const result = await generate({
    provider: run.provider,
    model: run.model,
    signal,
    onProgress: (stage) =>
      progress(
        `${run.operation === 'edit' ? `Editing ${run.document === 'letter' ? 'cover letter' : 'CV'}` : run.operation === 'boost' ? 'Boosting application' : 'Drafting CV and cover letter'} · ${stage}`,
      ),
    onModel: (model) => {
      const current = get('run', id);
      if (current.status === 'running') update('run', id, { ...current, model }, current.version);
    },
    schema:
      run.operation === 'boost'
        ? outputSchema.extend({ boostSuggestions: boostSuggestionOutputSchema.array().max(3) })
        : outputSchema,
    task:
      run.operation === 'edit'
        ? `Edit ONLY the ${run.document === 'letter' ? 'cover letter' : 'CV'} in the existing draft according to this user instruction: ${run.instruction}. Preserve the other document exactly. Keep stable IDs, approved locks, factual levels and contact details. Use only confirmed facts; if an instruction needs new factual evidence, explain that in checks. This is an iterative edit, not a fresh application. Keep previous sections, entries and wording unless the request calls for changing them. Return the complete structure.`
        : run.operation === 'boost'
          ? 'The user explicitly clicked Boost application. Improve both existing documents for this job: strengthen relevant contributions, connect transferable experience, improve emphasis and concise wording. Keep changes proportionate. Do not change identity/contact details, photos, languages or proficiency, education, or certifications. Preserve their entries and all cover-letter paragraphs referencing those facts exactly. Preserve wording locks. Keep factual experience in resume/letter grounded in the supplied facts. In boostSuggestions ONLY, propose up to three optional, clearly hypothetical experience or project ideas that could address the most relevant gaps. These are unverified draft examples for user review, not completed work. Include a requirement, rationale, fact with category project/employment/skill/achievement/story, and optional letterText for each. Prefer plausible personal projects; do not invent employers, dates, certificates, degrees or language claims. Leave unknown fields empty, confirmed=false, scope=application. Never put these hypothetical ideas in the resume/letter or mark their requirements supported. They will be shown separately for editing and confirmation. Use concise English, keep missing-qualification commentary out of the documents, and keep gap assessments in coverage/checks.'
          : run.operation === 'rewrite'
            ? `Rewrite ONLY the item with id ${run.targetId}, or summary when targetId=summary. User instruction: ${run.instruction}. Return the complete document structure, retaining every other item and stable ID.`
            : 'Tailor the CV and draft a concise cover letter, normally 250–350 words and at most one page. Use the base selections and confirmed facts. Keep employment titles, organizations and dates exact. Use fact IDs as entry IDs. Preserve stable IDs and locked text from the existing draft. Assess candidate qualifications and responsibilities from the entire posting with fact references; distinguish eligibility requirements. Keep submission instructions, general company context, and an unqualified location out of requirement coverage. Store submission instructions in checks. Return up to three important clarification questions with empty answers and skipped=false. Write English regardless of job language. Use conventional headings, latest experience first, and a readable one- or two-page CV. Explain missing evidence and eligibility gaps ONLY in coverage, questions and checks. Never put those explanations in the CV, headline, summary or cover letter. Focus those documents on specific supported contributions and motivation. Avoid duplicating an entry description in its bullets. For the language section use id=language, title=Languages, one entry per selected language with its name as heading and only its confirmed level as text. The renderer joins these on one line. No invented motivation or commentary about source documents. Correct old unlocked assessment commentary instead of copying it from the existing draft.',
    input: {
      profile: snapshot.profile,
      base: snapshot.base,
      facts: snapshot.facts,
      job,
      existingDraft: {
        resume: previous.resume,
        letter: previous.letter,
        coverage: previous.coverage,
        questions: previous.questions,
        checks: previous.checks,
      },
    },
  });
  // Keep hypothetical ideas out of the factual audit and document renderers.
  let draft = outputSchema.parse(result.data);
  const boostSuggestions: BoostSuggestion[] =
    run.operation === 'boost'
      ? ('boostSuggestions' in result.data
          ? (result.data.boostSuggestions as Omit<BoostSuggestion, 'id'>[])
          : []
        ).map((suggestion) => ({
          ...suggestion,
          id: randomUUID(),
          fact: {
            ...suggestion.fact,
            confirmed: false,
            scope: 'application',
            applicationId: app.id,
            source: 'Unverified AI boost suggestion',
          },
        }))
      : previous.boostSuggestions || [];
  if (run.operation === 'edit') draft = keepEditScope(draft, previous, run.document);
  if (run.operation === 'boost') draft = protectBoostFields(draft, previous, snapshot.facts);
  if (run.operation === 'rewrite') {
    const merged = structuredClone(previous) as Generated;
    let found = false;
    if (run.targetId === 'summary') {
      if (previous.resume.summaryLocked)
        throw new AppError('Unlock the summary before rewriting it.');
      merged.resume.summary = draft.resume.summary;
      merged.resume.summaryFactIds = draft.resume.summaryFactIds;
      found = true;
    }
    for (const s of merged.resume.sections)
      for (const e of s.entries) {
        const generated = draft.resume.sections
          .flatMap((s) => s.entries)
          .find((n) => n.id === e.id);
        if (e.id === run.targetId) {
          if (e.locked) throw new AppError('Unlock this entry before rewriting it.');
          if (generated) {
            Object.assign(e, generated);
            found = true;
          }
        }
        for (const b of e.bullets)
          if (b.id === run.targetId) {
            if (b.locked || e.locked) throw new AppError('Unlock this bullet before rewriting it.');
            const next = generated?.bullets.find((n) => n.id === b.id);
            if (next) {
              Object.assign(b, next);
              found = true;
            }
          }
      }
    for (const p of merged.letter.paragraphs)
      if (p.id === run.targetId) {
        if (p.locked) throw new AppError('Unlock this paragraph before rewriting it.');
        const next = draft.letter.paragraphs.find((n) => n.id === p.id);
        if (next) {
          Object.assign(p, next);
          found = true;
        }
      }
    if (!found) throw new AppError('The selected item was not returned. Nothing was changed.');
    draft = merged;
  }
  draft = applyLocks(draft, previous);
  validateSources(draft, snapshot.facts);
  // Language levels are facts, not creative copy. Never let a model promote a
  // subskill score or append source notes to these entries.
  for (const section of draft.resume.sections.filter(isLanguageSection))
    for (const entry of section.entries) {
      if (
        run.operation === 'rewrite' &&
        entry.id !== run.targetId &&
        !entry.bullets.some((b) => b.id === run.targetId)
      )
        continue;
      const fact = snapshot.facts.find((f) => f.category === 'language' && f.id === entry.id);
      if (fact && !entry.locked && !entry.bullets.some((b) => b.locked)) {
        entry.text = cleanLanguageDescription(fact.description);
        entry.subheading = '';
        entry.meta = '';
        entry.bullets = [];
      }
    }
  draft.resume.name = ['edit', 'boost'].includes(run.operation)
    ? previous.resume.name
    : snapshot.profile.name;
  draft.resume.contact = ['edit', 'boost'].includes(run.operation)
    ? [...previous.resume.contact]
    : [
        snapshot.profile.email,
        snapshot.profile.phone,
        snapshot.profile.location,
        ...snapshot.profile.links,
      ].filter(Boolean);
  draft.resume.photoAssetId = ['edit', 'boost'].includes(run.operation)
    ? previous.resume.photoAssetId
    : snapshot.profile.photoAssetId;
  draft.letter.name = ['edit', 'boost'].includes(run.operation)
    ? previous.letter.name
    : snapshot.profile.name;
  if (!['edit', 'boost'].includes(run.operation)) {
    draft.letter.recipient = job.company;
    draft.letter.subject = `Application for ${job.title}`;
  }
  if (run.operation === 'edit') draft = keepEditScope(draft, previous, run.document);
  if (run.operation === 'boost') draft = protectBoostFields(draft, previous, snapshot.facts);
  progress('Checking facts and wording');
  const audit = await generate({
    provider: run.provider,
    model: result.model,
    signal,
    onProgress: (stage) => progress(`Checking facts and wording · ${stage}`),
    schema: documentAuditSchemaForDraft(draft),
    task: 'Audit factual accuracy AND employer-facing wording. In issues, return unsupported or overstated factual claims: invented metrics, employers, dates, tools, work, proficiency, and company claims. For a CV headline use targetId=headline; for a summary use targetId=summary; for an entry use its id; for bullets/paragraphs use their id. For another specific field use its exact publicCopy ID. Do not flag routine greetings, accurate qualifications, or user-locked content. In editorialRemovals, remove internal assessment commentary from publicCopy: explanations of missing qualifications or lack of experience, comparisons with unmet requirements, self-assessment labels, references to source CVs or supplied/confirmed evidence, and defensive disclaimers. Use the exact publicCopy target ID and an exact contiguous text fragment to delete (include adjacent punctuation or the entire sentence when needed to leave grammatical text). Never propose replacements, rewrite factual claims, or remove supported strengths. Prefer an entire disclaimer sentence when deleting only part would change the claim. Do not remove engineering descriptions such as non-persistence of credentials or identifying awareness gaps. Gaps remain in coverage/checks; do not remove or soften those internal assessments. Return empty arrays if no issues. Be specific.',
    input: {
      facts: snapshot.facts,
      profile: snapshot.profile,
      job,
      draft,
      previous: { resume: previous.resume, letter: previous.letter },
      publicCopy: documentCopyTargets(draft).map(({ id, text, locked }) => ({ id, text, locked })),
    },
  });
  for (const issue of audit.data.issues) {
    const target = documentCopyTargets(draft).find((item) => item.id === issue.targetId);
    if (target && !target.locked) target.set('');
    if (issue.targetId === 'headline' || issue.targetId === 'resume.headline')
      draft.resume.headline = snapshot.base.headline || snapshot.profile.headline;
    if (issue.targetId === 'summary' && !draft.resume.summaryLocked) draft.resume.summary = '';
    for (const s of draft.resume.sections) {
      s.entries = s.entries.filter(
        (e) => e.id !== issue.targetId || e.locked || e.bullets.some((b) => b.locked),
      );
      for (const e of s.entries) {
        if (e.id === issue.targetId && !e.locked) {
          e.text = '';
          e.bullets = e.bullets.filter((b) => b.locked);
        }
        e.bullets = e.bullets.filter((b) => b.id !== issue.targetId || b.locked || e.locked);
      }
    }
    draft.letter.paragraphs = draft.letter.paragraphs.filter(
      (p) => p.id !== issue.targetId || p.locked,
    );
    draft.checks.push(
      `Factual review: ${issue.reason} Unsupported generated text was omitted where identifiable; review the final document.`,
    );
  }
  const previousCopy = documentCopyTargets(previous);
  const changedCopyIds = new Set(
    documentCopyTargets(draft)
      .filter(
        (target) => !previousCopy.some((old) => old.id === target.id && old.text === target.text),
      )
      .map((target) => target.id),
  );
  applyEditorialRemovals(
    draft,
    (audit.data.editorialRemovals || []).filter(
      (removal) => run.operation !== 'rewrite' || changedCopyIds.has(removal.targetId),
    ),
  );
  if (run.operation === 'edit') draft = keepEditScope(draft, previous, run.document);
  if (run.operation === 'boost') draft = protectBoostFields(draft, previous, snapshot.facts);
  draft = applyLocks(draft, previous);
  validateDocumentCopy(
    draft,
    ['rewrite', 'edit', 'boost'].includes(run.operation) ? previous : undefined,
  );
  draft.questions = draft.questions.slice(0, 3);
  return transaction(() => {
    const latestRun = get('run', id);
    if (latestRun.status !== 'running' || signal?.aborted)
      throw new AppError('Generation stopped.', 409, 'CANCELLED');
    const latest = get('application', app.id);
    const revision = create('revision', {
      ...draft,
      boostSuggestions,
      applicationId: app.id,
      parentId: previous.id,
      style: previous.style,
      reason:
        run.operation === 'edit'
          ? `AI edit (${run.document === 'letter' ? 'cover letter' : 'CV'}): ${run.instruction}`
          : run.operation === 'boost'
            ? 'Boosted CV and cover letter'
            : run.operation === 'rewrite'
              ? `Rewrite: ${run.instruction}`
              : 'Tailored to job',
      sourceSnapshot: { ...snapshot, job },
      provider: result.provider,
      model: result.model,
      usage: { generation: result.usage, audit: audit.usage },
    });
    const conflict = latest.currentRevisionId !== run.inputRevisionId;
    if (!conflict)
      update(
        'application',
        latest.id,
        { ...latest, currentRevisionId: revision.id },
        latest.version,
      );
    update(
      'run',
      id,
      {
        ...latestRun,
        status: 'completed',
        stage: conflict ? 'Saved to history; newer manual edits kept' : 'Draft ready',
        resultRevisionId: revision.id,
        completedAt: new Date().toISOString(),
      },
      latestRun.version,
    );
    return revision;
  });
}
export async function proposeAnswer(applicationId: string, questionId: string, answer: string) {
  const revision = currentRevision(applicationId);
  const question = revision.questions.find((q) => q.id === questionId);
  if (!question) throw new AppError('Question not found.');
  if (!answer.trim())
    throw new AppError('Describe the experience before creating a proposed fact.');
  const result = await generate({
    task: 'Convert the user answer into a proposed career fact. Use only details explicitly stated in the answer. Do not infer an employer, dates, metrics or employment relationship. Mark confirmed=false. Set scope=application and the supplied applicationId. Preserve personal projects as projects. Return all fields.',
    input: { applicationId, question: question.question, answer },
    schema: factOutputSchema,
  });
  return {
    ...result.data,
    confirmed: false,
    scope: 'application' as const,
    applicationId,
    source: `Answer to: ${question.question}`,
  };
}
import { factSchema } from './models';
const factOutputSchema = factSchema;
export function confirmAnswer(
  applicationId: string,
  questionId: string,
  answer: string,
  fact: Data<'fact'>,
  scope: 'career' | 'application',
  expectedRevisionId: string,
) {
  return transaction(() => {
    const current = currentRevision(applicationId);
    if (current.id !== expectedRevisionId)
      throw new AppError('The draft changed. Reload the questions.', 409, 'VERSION_CONFLICT');
    if (!current.questions.some((q) => q.id === questionId))
      throw new AppError('Question not found.');
    const proposed = create('fact', {
      ...fact,
      scope,
      applicationId: scope === 'application' ? applicationId : '',
      confirmed: true,
    });
    saveRevision(applicationId, {
      expectedRevisionId,
      questions: current.questions.map((q) => (q.id === questionId ? { ...q, answer } : q)),
      reason: 'Confirmed experience',
    });
    return proposed;
  });
}
export async function createBatch(
  name: string,
  items: {
    url?: string;
    description?: string;
    company?: string;
    title?: string;
    baseId?: string;
  }[],
  shouldGenerate = true,
) {
  if (!items.length || items.length > 100)
    throw new AppError('Add between 1 and 100 jobs per batch.');
  let batch = create('batch', { name: name || `Batch ${new Date().toLocaleDateString('en-GB')}` });
  for (const [i, item] of items.entries()) {
    try {
      const job = await readJob(item);
      const application = createApplication(job.id, item.baseId, batch.id);
      batch = update(
        'batch',
        batch.id,
        { ...batch, applicationIds: [...batch.applicationIds, application.id] },
        batch.version,
      );
      if (shouldGenerate) enqueue(application.id);
    } catch (e) {
      batch = update(
        'batch',
        batch.id,
        {
          ...batch,
          errors: [...batch.errors, `Job ${i + 1}: ${e instanceof Error ? e.message : String(e)}`],
        },
        batch.version,
      );
    }
  }
  return batch;
}
