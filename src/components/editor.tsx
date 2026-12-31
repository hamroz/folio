'use client';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { PdfPreview } from './pdf-preview';
import { RunProgress, retryLabel } from './run-progress';
import { DocumentAssistant, BoostSuggestions } from './ai-editor';
import {
  ArrowLeft,
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  FileText,
  History,
  Layers,
  LockKeyhole,
  LockKeyholeOpen,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Undo2,
  ZoomIn,
  ZoomOut,
  AlertCircle,
  ExternalLink,
  PanelRight,
  Copy,
  X,
  Loader2,
  MessageSquare,
  ShieldCheck,
  Eye,
  Pencil,
  ArrowUpRight,
  WandSparkles,
} from 'lucide-react';
import { Button, Modal, Input, Textarea, Select, Field, Badge, Empty, cn } from './ui';
import { api, errorText, fileUrl, downloadJSON } from './api';
import { StyleControls, StatusBadge, type ScreenProps } from './workspace';
import { FactFields } from './library';
import {
  statuses,
  type Revision,
  type Entity,
  type Generated,
  type Data,
  type Style,
} from '@/core/models';

function useDraft(initial: Revision, refresh: () => Promise<void>) {
  const [draft, setDraft] = useState(initial);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const ref = useRef(initial),
    base = useRef(initial.id),
    sequence = useRef(0),
    dirtyRef = useRef(false),
    promise = useRef<Promise<Revision> | null>(null),
    undoStack = useRef<Revision[]>([]);
  useEffect(() => {
    if (
      !dirtyRef.current &&
      !promise.current &&
      initial.id !== base.current &&
      initial.createdAt >= ref.current.createdAt
    ) {
      ref.current = initial;
      base.current = initial.id;
      setDraft(initial);
    }
  }, [initial]);
  const change = useCallback((fn: (copy: Revision) => void) => {
    undoStack.current.push(structuredClone(ref.current));
    if (undoStack.current.length > 60) undoStack.current.shift();
    const next = structuredClone(ref.current);
    fn(next);
    ref.current = next;
    sequence.current++;
    dirtyRef.current = true;
    setDraft(next);
    setDirty(true);
    setError('');
  }, []);
  const persist = useCallback(async (): Promise<Revision> => {
    while (dirtyRef.current || promise.current) {
      if (promise.current) {
        await promise.current;
        continue;
      }
      const current = ref.current,
        seq = sequence.current;
      setSaving(true);
      const task = (async () => {
        try {
          const saved = await api<Revision>('revision.save', {
            id: current.applicationId,
            expectedRevisionId: base.current,
            resume: current.resume,
            letter: current.letter,
            style: current.style,
            questions: current.questions,
            coverage: current.coverage,
            reason: 'Manual edit',
          });
          base.current = saved.id;
          ref.current = {
            ...ref.current,
            id: saved.id,
            parentId: saved.parentId,
            createdAt: saved.createdAt,
            updatedAt: saved.updatedAt,
          };
          if (sequence.current === seq) {
            ref.current = saved;
            dirtyRef.current = false;
            setDirty(false);
          }
          setDraft(ref.current);
          await refresh();
          return saved;
        } catch (e) {
          setError(errorText(e));
          throw e;
        } finally {
          promise.current = null;
          setSaving(false);
        }
      })();
      promise.current = task;
      await task;
    }
    return ref.current;
  }, [refresh]);
  useEffect(() => {
    if (!dirty || error) return;
    const timer = setTimeout(() => persist().catch(() => {}), 850);
    return () => clearTimeout(timer);
  }, [draft, dirty, error, persist]);
  useEffect(() => {
    const before = (e: BeforeUnloadEvent) => {
      if (dirtyRef.current) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', before);
    return () => window.removeEventListener('beforeunload', before);
  }, []);
  const undo = () => {
    const previous = undoStack.current.pop();
    if (previous) {
      ref.current = { ...previous, id: base.current };
      sequence.current++;
      dirtyRef.current = true;
      setDraft(ref.current);
      setDirty(true);
      setError('');
    }
  };
  const reload = () => {
    ref.current = initial;
    base.current = initial.id;
    dirtyRef.current = false;
    setDraft(initial);
    setDirty(false);
    setError('');
  };
  return { draft, change, persist, dirty, saving, error, undo, reload };
}
export function ApplicationEditor(props: ScreenProps & { applicationId: string }) {
  const app = props.state.applications.find((a) => a.id === props.applicationId);
  const revision = props.state.revisions.find((r) => r.id === app?.currentRevisionId);
  if (app && !revision)
    return (
      <div className="loading-workspace">
        <Loader2 size={24} className="spin" />
        Loading your document…
      </div>
    );
  if (!app || !revision)
    return (
      <div className="page-content">
        <Empty
          icon={FileText}
          title="Application not found"
          description="Choose an application from your workspace."
        >
          <Link href="/">Back to applications</Link>
        </Empty>
      </div>
    );
  return <Editor key={app.id} {...props} app={app} initial={revision} />;
}
function Editor({
  state,
  refresh,
  notify,
  app,
  initial,
}: ScreenProps & { app: Entity<'application'>; initial: Revision }) {
  const job = state.jobs.find((j) => j.id === app.jobId)!;
  const { draft, change, persist, dirty, saving, error, undo, reload } = useDraft(initial, refresh);
  const [inspectedFact, setInspectedFact] = useState<Record<string, unknown>>();
  const [document, setDocument] = useState<'cv' | 'letter'>('cv');
  const [panel, setPanel] = useState<'content' | 'assistant' | 'insights' | 'history' | 'job'>(
    'content',
  );
  const [aiInstructions, setAiInstructions] = useState({ cv: '', letter: '' });
  const [mobileView, setMobileView] = useState<'edit' | 'preview'>('edit');
  const [exportOpen, setExportOpen] = useState(false);
  const [rewrite, setRewrite] = useState<{ id: string; label: string }>();
  const [instruction, setInstruction] = useState('');
  const [busy, setBusy] = useState(false);
  const [diff, setDiff] = useState<{
    cv: { value: string; added?: boolean; removed?: boolean }[];
    letter: { value: string; added?: boolean; removed?: boolean }[];
    base: { value: string; added?: boolean; removed?: boolean }[];
  }>();
  const [answer, setAnswer] = useState<{ id: string; text: string }>();
  const [proposed, setProposed] = useState<Data<'fact'>>();
  const [answerScope, setAnswerScope] = useState<'career' | 'application'>('career');
  const [addFact, setAddFact] = useState(false);
  const [notes, setNotes] = useState(app.notes);
  const [jobEdit, setJobEdit] = useState(false);
  const [jobData, setJobData] = useState(job);
  const applicationRuns = state.runs.filter((r) => r.applicationId === app.id);
  const run =
    applicationRuns.find((r) => ['running', 'queued', 'paused'].includes(r.status)) ||
    (['failed', 'interrupted'].includes(applicationRuns[0]?.status)
      ? applicationRuns[0]
      : undefined);
  const activeRun = run && ['queued', 'running', 'paused'].includes(run.status);
  const reviewed = state.reviews.some((r) => r.revisionId === draft.id) && !dirty;
  const revisions = state.revisions.filter((r) => r.applicationId === app.id);
  async function act(action: string, payload: unknown) {
    try {
      const result = await api(action, payload);
      await refresh();
      return result;
    } catch (e) {
      notify(errorText(e), true);
      throw e;
    }
  }
  async function generateDraft() {
    setBusy(true);
    try {
      await persist();
      await act('application.generate', { id: app.id });
      notify('Draft queued. You can keep working while it’s prepared.');
    } catch {
    } finally {
      setBusy(false);
    }
  }
  async function requestAi(operation: 'edit' | 'boost') {
    const selectedDocument = document;
    const originalInstruction = aiInstructions[selectedDocument];
    const text = originalInstruction.trim();
    if (operation === 'edit' && !text) return;
    setBusy(true);
    try {
      const saved = await persist();
      await act('application.generate', {
        id: app.id,
        expectedRevisionId: saved.id,
        operation,
        document: selectedDocument,
        instruction: operation === 'edit' ? text : '',
      });
      if (operation === 'edit')
        setAiInstructions((current) => ({
          ...current,
          [selectedDocument]:
            current[selectedDocument] === originalInstruction ? '' : current[selectedDocument],
        }));
      setPanel('assistant');
      notify(
        operation === 'boost'
          ? 'Boost queued for both documents. Optional additions will appear for review.'
          : 'Your edit is queued.',
      );
    } catch {
    } finally {
      setBusy(false);
    }
  }
  async function resolveSuggestion(
    suggestionId: string,
    action: 'include' | 'dismiss',
    fact?: Data<'fact'>,
    letterText?: string,
  ) {
    setBusy(true);
    try {
      const saved = await persist();
      await act('boost.suggestion', {
        id: app.id,
        expectedRevisionId: saved.id,
        suggestionId,
        action,
        fact,
        letterText,
      });
      notify(
        action === 'include' ? 'Experience added to this application.' : 'Suggestion dismissed.',
      );
    } finally {
      setBusy(false);
    }
  }
  function changeEntry(
    sectionIndex: number,
    entryIndex: number,
    fn: (e: Revision['resume']['sections'][number]['entries'][number]) => void,
  ) {
    change((d) => fn(d.resume.sections[sectionIndex].entries[entryIndex]));
  }
  useEffect(() => {
    const listener = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 's') {
        e.preventDefault();
        persist().catch(() => {});
      }
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key === 'z' &&
        !(e.target instanceof HTMLInputElement) &&
        !(e.target instanceof HTMLTextAreaElement)
      ) {
        e.preventDefault();
        undo();
      }
    };
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  });
  return (
    <div className="application-workspace">
      <div className="application-heading">
        <Link href="/" className="back-link" aria-label="Back to applications">
          <ArrowLeft size={19} />
        </Link>
        <div className="application-title">
          <div>
            {job.company || 'Your opportunity'}
            {job.location ? <span> · {job.location}</span> : null}
          </div>
          <h1>{job.title}</h1>
        </div>
        <div className="application-heading-actions">
          <Select
            aria-label="Application status"
            value={app.status}
            onChange={(e) =>
              act('save', {
                kind: 'application',
                id: app.id,
                version: app.version,
                data: { ...app, status: e.target.value },
              }).catch(() => {})
            }
          >
            {statuses.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </Select>
          <Button
            aria-label="Tailor with AI"
            busy={busy}
            disabled={!!activeRun}
            onClick={generateDraft}
          >
            <Sparkles size={16} />
            <span>Tailor with AI</span>
          </Button>
          <Button
            aria-label="Boost application"
            title="Improve both documents and suggest optional additions. Contacts, languages, education and certifications stay unchanged."
            disabled={busy || !!activeRun}
            onClick={() => void requestAi('boost')}
          >
            <WandSparkles size={16} />
            <span>Boost</span>
          </Button>
          <Button
            aria-label="Export"
            variant="primary"
            onClick={async () => {
              try {
                await persist();
                setExportOpen(true);
              } catch {
                notify('Resolve unsaved edits before exporting.', true);
              }
            }}
          >
            <Download size={16} />
            <span>Export</span>
          </Button>
        </div>
      </div>
      <div className="document-topline">
        <div className="document-tabs">
          <button className={document === 'cv' ? 'selected' : ''} onClick={() => setDocument('cv')}>
            <FileText size={15} />
            Curriculum vitae
          </button>
          <button
            className={document === 'letter' ? 'selected' : ''}
            onClick={() => setDocument('letter')}
          >
            <MessageSquare size={15} />
            Cover letter
          </button>
        </div>
        <div className="document-saved">
          {saving ? (
            <>
              <Loader2 size={13} className="spin" />
              Saving
            </>
          ) : error ? (
            <>
              <AlertCircle size={13} />
              Unsaved changes
            </>
          ) : dirty ? (
            'Editing…'
          ) : (
            <>
              <Check size={14} />
              All changes saved
            </>
          )}
          <span className="divider" />
          <Badge tone={reviewed ? 'green' : 'neutral'}>{reviewed ? 'Reviewed' : 'Draft'}</Badge>
        </div>
      </div>
      {run ? (
        <div
          className={cn(
            'generation-status',
            ['failed', 'interrupted'].includes(run.status) && 'generation-error',
          )}
        >
          <div>
            {run.status === 'running' ? (
              <Loader2 size={15} className="spin" />
            ) : (
              <Sparkles size={15} />
            )}
            <RunProgress run={run} />
          </div>
          <div className="inline-actions">
            {['running', 'queued'].includes(run.status) ? (
              <>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    act('run.control', { id: run.id, action: 'pause' }).catch(() => {})
                  }
                >
                  Pause
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    act('run.control', { id: run.id, action: 'cancel' }).catch(() => {})
                  }
                >
                  Cancel
                </Button>
              </>
            ) : (
              <Button
                size="sm"
                onClick={() =>
                  act('run.control', {
                    id: run.id,
                    action: run.status === 'paused' ? 'resume' : 'retry',
                    provider: state.settings.provider,
                    model:
                      state.settings.provider === 'codex'
                        ? state.settings.codexModel
                        : state.settings.openrouterModel,
                  }).catch(() => {})
                }
              >
                {retryLabel(run, state.settings)}
              </Button>
            )}
          </div>
        </div>
      ) : null}
      {error ? (
        <div className="save-error" role="alert">
          <span>{error} Your local edits are still here.</span>
          <Button size="sm" onClick={() => downloadJSON(draft, 'unsaved-draft.json')}>
            Save a local copy
          </Button>
          <Button size="sm" onClick={reload}>
            Reload saved version
          </Button>
        </div>
      ) : null}
      <div className="mobile-editor-toggle">
        <button
          className={mobileView === 'edit' ? 'selected' : ''}
          onClick={() => setMobileView('edit')}
        >
          Edit
        </button>
        <button
          className={mobileView === 'preview' ? 'selected' : ''}
          onClick={() => setMobileView('preview')}
        >
          Preview PDF
        </button>
      </div>
      <div className={cn('editor-layout', `mobile-view-${mobileView}`)}>
        <section className="content-editor">
          <div className="editor-panel-tabs">
            {[
              { id: 'content', icon: Pencil, label: 'Content' },
              { id: 'assistant', icon: MessageSquare, label: 'AI edit' },
              { id: 'insights', icon: ShieldCheck, label: 'Job match' },
              { id: 'history', icon: History, label: 'History' },
              { id: 'job', icon: BriefcaseIcon, label: 'Job' },
            ].map(({ id, icon: Icon, label }) => (
              <button
                key={id}
                className={panel === id ? 'selected' : ''}
                onClick={() => setPanel(id as typeof panel)}
              >
                <Icon size={15} />
                {label}
              </button>
            ))}
          </div>
          <div className="editor-scroll">
            {panel === 'assistant' ? (
              <>
                <DocumentAssistant
                  document={document}
                  value={aiInstructions[document]}
                  onChange={(text) =>
                    setAiInstructions((current) => ({ ...current, [document]: text }))
                  }
                  onSubmit={() => requestAi('edit')}
                  busy={busy}
                  active={!!activeRun}
                  runs={state.runs.filter((r) => r.applicationId === app.id)}
                  onHistory={() => setPanel('history')}
                />
                <div className="ai-boost-note">
                  <WandSparkles size={16} />
                  <p>
                    <strong>Boost both documents</strong>
                    <br />
                    Use Boost above to strengthen fit and explore optional experience ideas. Contact
                    details, languages, education and certifications stay fixed.
                  </p>
                </div>
                <BoostSuggestions
                  revision={draft}
                  busy={busy || !!activeRun}
                  onResolve={resolveSuggestion}
                />
              </>
            ) : null}
            {panel === 'content' ? (
              <>
                <div className="editor-section-heading">
                  <div>
                    <h2>{document === 'cv' ? 'Make it yours' : 'A personal introduction'}</h2>
                    <p>
                      {document === 'cv'
                        ? 'Edit freely. Your base CV stays unchanged.'
                        : 'Connect your experience to this opportunity.'}
                    </p>
                    <button className="text-link" onClick={() => setPanel('assistant')}>
                      Ask AI to edit this {document === 'cv' ? 'CV' : 'cover letter'}{' '}
                      <Sparkles size={12} />
                    </button>
                  </div>
                  <Button size="icon" variant="ghost" aria-label="Undo last edit" onClick={undo}>
                    <Undo2 size={17} />
                  </Button>
                </div>
                {document === 'cv' ? (
                  <>
                    <details className="editor-block" open>
                      <summary>
                        <span>Personal details</span>
                        <ChevronDown size={15} />
                      </summary>
                      <div className="form-stack">
                        <Field label="Name">
                          <Input
                            value={draft.resume.name}
                            onChange={(e) =>
                              change((d) => {
                                d.resume.name = e.target.value;
                              })
                            }
                          />
                        </Field>
                        <Field label="Headline">
                          <Input
                            value={draft.resume.headline}
                            onChange={(e) =>
                              change((d) => {
                                d.resume.headline = e.target.value;
                              })
                            }
                          />
                        </Field>
                        <Field label="Contact details" hint="One item per line.">
                          <Textarea
                            rows={3}
                            value={draft.resume.contact.join('\n')}
                            onChange={(e) =>
                              change((d) => {
                                d.resume.contact = e.target.value.split('\n');
                              })
                            }
                          />
                        </Field>
                      </div>
                    </details>
                    <details className="editor-block" open>
                      <summary>
                        <span>Professional summary</span>
                        <ChevronDown size={15} />
                      </summary>
                      <Textarea
                        aria-label="Professional summary"
                        rows={5}
                        value={draft.resume.summary}
                        onChange={(e) =>
                          change((d) => {
                            d.resume.summary = e.target.value;
                          })
                        }
                        placeholder="A concise introduction, grounded in your experience."
                      />
                      <div className="block-actions">
                        <LockButton
                          locked={draft.resume.summaryLocked}
                          onClick={() =>
                            change((d) => {
                              d.resume.summaryLocked = !d.resume.summaryLocked;
                            })
                          }
                        />
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={draft.resume.summaryLocked}
                          onClick={() =>
                            setRewrite({ id: 'summary', label: 'Professional summary' })
                          }
                        >
                          <Sparkles size={13} />
                          Rewrite
                        </Button>
                      </div>
                    </details>
                    {draft.resume.sections.map((section, si) => (
                      <details className="editor-block" key={section.id} open>
                        <summary>
                          <span>
                            {section.title}
                            <small>{section.entries.length}</small>
                          </span>
                          <ChevronDown size={15} />
                        </summary>
                        <div className="section-tools">
                          <Input
                            aria-label={`${section.title} section heading`}
                            value={section.title}
                            onChange={(e) =>
                              change((d) => {
                                d.resume.sections[si].title = e.target.value;
                              })
                            }
                          />
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label={`Move ${section.title} up`}
                            disabled={si === 0}
                            onClick={() =>
                              change((d) => {
                                [d.resume.sections[si - 1], d.resume.sections[si]] = [
                                  d.resume.sections[si],
                                  d.resume.sections[si - 1],
                                ];
                              })
                            }
                          >
                            <ArrowUp size={14} />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label={`Move ${section.title} down`}
                            disabled={si === draft.resume.sections.length - 1}
                            onClick={() =>
                              change((d) => {
                                [d.resume.sections[si + 1], d.resume.sections[si]] = [
                                  d.resume.sections[si],
                                  d.resume.sections[si + 1],
                                ];
                              })
                            }
                          >
                            <ArrowDown size={14} />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label={`Remove ${section.title}`}
                            onClick={() =>
                              change((d) => {
                                d.resume.sections.splice(si, 1);
                              })
                            }
                          >
                            <Trash2 size={14} />
                          </Button>
                        </div>
                        {section.entries.map((entry, ei) => (
                          <div key={entry.id} className="entry-editor">
                            <div className="entry-title">
                              <strong>{entry.heading || 'New entry'}</strong>
                              <div>
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  aria-label="Move entry up"
                                  disabled={ei === 0}
                                  onClick={() =>
                                    change((d) => {
                                      const entries = d.resume.sections[si].entries;
                                      [entries[ei - 1], entries[ei]] = [
                                        entries[ei],
                                        entries[ei - 1],
                                      ];
                                    })
                                  }
                                >
                                  <ArrowUp size={13} />
                                </Button>
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  aria-label="Remove entry"
                                  onClick={() =>
                                    change((d) => {
                                      d.resume.sections[si].entries.splice(ei, 1);
                                    })
                                  }
                                >
                                  <X size={14} />
                                </Button>
                              </div>
                            </div>
                            <div className="form-stack compact">
                              <Field label="Title">
                                <Input
                                  value={entry.heading}
                                  onChange={(e) =>
                                    changeEntry(si, ei, (item) => {
                                      item.heading = e.target.value;
                                    })
                                  }
                                />
                              </Field>
                              <Field label="Organization">
                                <Input
                                  value={entry.subheading}
                                  onChange={(e) =>
                                    changeEntry(si, ei, (item) => {
                                      item.subheading = e.target.value;
                                    })
                                  }
                                />
                              </Field>
                              <Field label="Dates and location">
                                <Input
                                  value={entry.meta}
                                  onChange={(e) =>
                                    changeEntry(si, ei, (item) => {
                                      item.meta = e.target.value;
                                    })
                                  }
                                />
                              </Field>
                              <Field label="Description">
                                <Textarea
                                  rows={2}
                                  value={entry.text}
                                  onChange={(e) =>
                                    changeEntry(si, ei, (item) => {
                                      item.text = e.target.value;
                                    })
                                  }
                                />
                              </Field>
                            </div>
                            {entry.bullets.map((bullet, bi) => (
                              <div className="bullet-editor" key={bullet.id}>
                                <span className="bullet-mark">•</span>
                                <Textarea
                                  aria-label={`Bullet ${bi + 1} for ${entry.heading}`}
                                  rows={3}
                                  value={bullet.text}
                                  onChange={(e) =>
                                    changeEntry(si, ei, (item) => {
                                      item.bullets[bi].text = e.target.value;
                                    })
                                  }
                                />
                                <div className="bullet-tools">
                                  <LockButton
                                    locked={bullet.locked}
                                    compact
                                    onClick={() =>
                                      changeEntry(si, ei, (item) => {
                                        item.bullets[bi].locked = !item.bullets[bi].locked;
                                      })
                                    }
                                  />
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    aria-label="Rewrite bullet"
                                    disabled={entry.locked || bullet.locked}
                                    onClick={() =>
                                      setRewrite({ id: bullet.id, label: 'Experience bullet' })
                                    }
                                  >
                                    <Sparkles size={13} />
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    aria-label="Remove bullet"
                                    onClick={() =>
                                      changeEntry(si, ei, (item) => {
                                        item.bullets.splice(bi, 1);
                                      })
                                    }
                                  >
                                    <X size={13} />
                                  </Button>
                                </div>
                              </div>
                            ))}
                            <div className="block-actions">
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() =>
                                  changeEntry(si, ei, (item) => {
                                    item.bullets.push({
                                      id: crypto.randomUUID(),
                                      text: '',
                                      sourceFactIds: entry.sourceFactIds,
                                      locked: false,
                                    });
                                  })
                                }
                              >
                                <Plus size={13} />
                                Bullet
                              </Button>
                              <LockButton
                                locked={entry.locked}
                                onClick={() =>
                                  changeEntry(si, ei, (item) => {
                                    item.locked = !item.locked;
                                  })
                                }
                              />
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={entry.locked}
                                onClick={() => setRewrite({ id: entry.id, label: entry.heading })}
                              >
                                <Sparkles size={13} />
                                Rewrite
                              </Button>
                            </div>
                            {entry.sourceFactIds.length ? (
                              <div className="source-facts">
                                Source:{' '}
                                {entry.sourceFactIds
                                  .map(
                                    (id) =>
                                      state.facts.find((f) => f.id === id)?.label ||
                                      'Saved career fact',
                                  )
                                  .join(', ')}
                              </div>
                            ) : (
                              <div className="source-facts">
                                Manual entry · not added to your career library
                              </div>
                            )}
                          </div>
                        ))}
                        <Button
                          size="sm"
                          onClick={() =>
                            change((d) => {
                              d.resume.sections[si].entries.push({
                                id: crypto.randomUUID(),
                                heading: 'New entry',
                                subheading: '',
                                meta: '',
                                text: '',
                                sourceFactIds: [],
                                locked: false,
                                bullets: [],
                              });
                            })
                          }
                        >
                          <Plus size={14} />
                          Add entry
                        </Button>
                      </details>
                    ))}
                    <div className="add-content-actions">
                      <Button onClick={() => setAddFact(true)}>
                        <LibraryIcon size={15} />
                        Add from library
                      </Button>
                      <Button
                        onClick={() =>
                          change((d) => {
                            d.resume.sections.push({
                              id: crypto.randomUUID(),
                              title: 'Additional experience',
                              entries: [],
                            });
                          })
                        }
                      >
                        <Plus size={15} />
                        Add section
                      </Button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="form-stack">
                      <Field label="Recipient">
                        <Input
                          value={draft.letter.recipient}
                          onChange={(e) =>
                            change((d) => {
                              d.letter.recipient = e.target.value;
                            })
                          }
                        />
                      </Field>
                      <Field label="Subject">
                        <Input
                          value={draft.letter.subject}
                          onChange={(e) =>
                            change((d) => {
                              d.letter.subject = e.target.value;
                            })
                          }
                        />
                      </Field>
                      <Field label="Date">
                        <Input
                          value={draft.letter.date}
                          onChange={(e) =>
                            change((d) => {
                              d.letter.date = e.target.value;
                            })
                          }
                        />
                      </Field>
                      <Field label="Greeting">
                        <Input
                          value={draft.letter.greeting}
                          onChange={(e) =>
                            change((d) => {
                              d.letter.greeting = e.target.value;
                            })
                          }
                        />
                      </Field>
                    </div>
                    <div className="letter-paragraphs">
                      {draft.letter.paragraphs.map((paragraph, i) => (
                        <div className="letter-paragraph" key={paragraph.id}>
                          <div className="entry-title">
                            <strong>Paragraph {i + 1}</strong>
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label="Remove paragraph"
                              onClick={() =>
                                change((d) => {
                                  d.letter.paragraphs.splice(i, 1);
                                })
                              }
                            >
                              <X size={14} />
                            </Button>
                          </div>
                          <Textarea
                            aria-label={`Cover letter paragraph ${i + 1}`}
                            rows={6}
                            value={paragraph.text}
                            onChange={(e) =>
                              change((d) => {
                                d.letter.paragraphs[i].text = e.target.value;
                              })
                            }
                          />
                          <div className="block-actions">
                            <LockButton
                              locked={paragraph.locked}
                              onClick={() =>
                                change((d) => {
                                  d.letter.paragraphs[i].locked = !d.letter.paragraphs[i].locked;
                                })
                              }
                            />
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={paragraph.locked}
                              onClick={() =>
                                setRewrite({ id: paragraph.id, label: `Paragraph ${i + 1}` })
                              }
                            >
                              <Sparkles size={13} />
                              Rewrite
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                    <Button
                      onClick={() =>
                        change((d) => {
                          d.letter.paragraphs.push({
                            id: crypto.randomUUID(),
                            text: '',
                            sourceFactIds: [],
                            locked: false,
                          });
                        })
                      }
                    >
                      <Plus size={15} />
                      Add paragraph
                    </Button>
                    <div className="form-stack letter-signoff">
                      <Field label="Sign-off">
                        <Input
                          value={draft.letter.signoff}
                          onChange={(e) =>
                            change((d) => {
                              d.letter.signoff = e.target.value;
                            })
                          }
                        />
                      </Field>
                      <Field label="Name">
                        <Input
                          value={draft.letter.name}
                          onChange={(e) =>
                            change((d) => {
                              d.letter.name = e.target.value;
                            })
                          }
                        />
                      </Field>
                    </div>
                    <p className="word-count">
                      {
                        draft.letter.paragraphs
                          .map((p) => p.text)
                          .join(' ')
                          .trim()
                          .split(/\s+/)
                          .filter(Boolean).length
                      }{' '}
                      words · Aim for a concise, one-page letter.
                    </p>
                  </>
                )}
              </>
            ) : null}
            {panel === 'insights' ? (
              <>
                <BoostSuggestions
                  revision={draft}
                  busy={busy || !!activeRun}
                  onResolve={resolveSuggestion}
                />
                <div className="editor-section-heading">
                  <div>
                    <h2>A stronger application</h2>
                    <p>Evidence, useful questions, and a final check.</p>
                  </div>
                </div>
                <div className="coverage-summary">
                  <div>
                    <strong>{draft.coverage.filter((c) => c.status === 'supported').length}</strong>
                    <span>supported</span>
                  </div>
                  <div>
                    <strong>
                      {draft.coverage.filter((c) => c.status === 'needs clarification').length}
                    </strong>
                    <span>to clarify</span>
                  </div>
                  <div>
                    <strong>
                      {draft.coverage.filter((c) => c.status === 'not evidenced').length}
                    </strong>
                    <span>not evidenced</span>
                  </div>
                </div>
                <details className="insight-section" open>
                  <summary>
                    Requirements <span>{draft.coverage.length}</span>
                  </summary>
                  {!draft.coverage.length ? (
                    <p className="muted">
                      Tailor this application to analyze the job requirements.
                    </p>
                  ) : null}
                  {draft.coverage.map((c, i) => (
                    <div key={c.id} className="requirement-card">
                      <div>
                        <Badge
                          tone={
                            c.status === 'supported'
                              ? 'green'
                              : c.status === 'needs clarification'
                                ? 'amber'
                                : 'neutral'
                          }
                        >
                          {c.status}
                        </Badge>
                        {c.eligibility ? <span className="eligibility">Eligibility</span> : null}
                      </div>
                      <strong>{c.requirement}</strong>
                      <p>{c.reason}</p>
                      {c.sourceFactIds.length ? (
                        <div className="source-facts">
                          {c.sourceFactIds.map((id) => {
                            const fact =
                              draft.sourceSnapshot.facts.find((f) => f.id === id) ||
                              state.facts.find((f) => f.id === id);
                            return (
                              <button
                                key={id}
                                className="text-link"
                                onClick={() => fact && setInspectedFact(fact)}
                              >
                                {String(fact?.label || 'Saved fact')}
                                <ArrowUpRight size={12} />
                              </button>
                            );
                          })}
                        </div>
                      ) : null}
                      <details>
                        <summary>Update assessment</summary>
                        <Field label="Assessment">
                          <Select
                            value={c.status}
                            onChange={(e) =>
                              change((d) => {
                                d.coverage[i].status = e.target.value as typeof c.status;
                              })
                            }
                          >
                            <option>supported</option>
                            <option>needs clarification</option>
                            <option>not evidenced</option>
                          </Select>
                        </Field>
                        <Field label="Reason">
                          <Textarea
                            rows={2}
                            value={c.reason}
                            onChange={(e) =>
                              change((d) => {
                                d.coverage[i].reason = e.target.value;
                              })
                            }
                          />
                        </Field>
                      </details>
                    </div>
                  ))}
                </details>
                <details className="insight-section" open>
                  <summary>
                    Useful follow-ups{' '}
                    <span>{draft.questions.filter((q) => !q.answer && !q.skipped).length}</span>
                  </summary>
                  {draft.questions
                    .filter((q) => !q.skipped)
                    .map((q) => (
                      <div className="question-card" key={q.id}>
                        <MessageSquare size={18} />
                        <strong>{q.question}</strong>
                        {q.answer ? (
                          <p>{q.answer}</p>
                        ) : (
                          <div className="inline-actions">
                            <Button
                              size="sm"
                              onClick={() => {
                                setAnswer({ id: q.id, text: '' });
                                setProposed(undefined);
                              }}
                            >
                              Add experience
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                change((d) => {
                                  const found = d.questions.find((item) => item.id === q.id);
                                  if (found) found.skipped = true;
                                })
                              }
                            >
                              Skip
                            </Button>
                          </div>
                        )}
                      </div>
                    ))}
                  {!draft.questions.length ? (
                    <p className="muted">Focused follow-up questions appear after tailoring.</p>
                  ) : null}
                </details>
                <details className="insight-section" open>
                  <summary>
                    Before you send <span>{draft.checks.length}</span>
                  </summary>
                  {draft.checks.map((check, i) => (
                    <p className="check-note" key={i}>
                      <AlertCircle size={15} />
                      {check}
                    </p>
                  ))}
                  <p className="muted">
                    Review names, dates, claims, and the final layout yourself. Matching a
                    requirement is not a hiring prediction.
                  </p>
                </details>
              </>
            ) : null}
            {panel === 'history' ? (
              <>
                <div className="editor-section-heading">
                  <div>
                    <h2>Your document history</h2>
                    <p>Every saved version stays available.</p>
                  </div>
                </div>
                <Button
                  onClick={async () => {
                    try {
                      await persist();
                      setDiff(await api('revision.diff', { id: app.id }));
                    } catch (e) {
                      notify(errorText(e), true);
                    }
                  }}
                >
                  <Layers size={15} />
                  Compare with previous & base
                </Button>
                <div className="history-list">
                  {revisions.map((r) => (
                    <div key={r.id} className={cn('history-item', r.id === draft.id && 'current')}>
                      <div className="history-point" />
                      <div>
                        <strong>{r.reason}</strong>
                        <small>
                          {new Date(r.createdAt).toLocaleString()} · {r.provider}
                          {r.model ? ` / ${r.model}` : ''}
                        </small>
                        {state.reviews.some((review) => review.revisionId === r.id) ? (
                          <Badge tone="green">Reviewed</Badge>
                        ) : null}
                        {r.id === draft.id ? (
                          <Badge tone="blue">Current</Badge>
                        ) : (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={async () => {
                              try {
                                const saved = await persist();
                                await act('revision.restore', {
                                  id: app.id,
                                  revisionId: r.id,
                                  expectedRevisionId: saved.id,
                                });
                                notify('Version restored as a new revision.');
                              } catch {}
                            }}
                          >
                            Restore
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
                <h3 className="subheading">Saved exports</h3>
                {state.exports
                  .filter((e) => e.applicationId === app.id)
                  .map((item) => (
                    <a className="export-link" key={item.id} href={fileUrl('export', item.id)}>
                      <FileText size={16} />
                      <span>
                        {item.filename}
                        <small>{new Date(item.createdAt).toLocaleString()}</small>
                      </span>
                      <Download size={15} />
                    </a>
                  ))}
              </>
            ) : null}
            {panel === 'job' ? (
              <>
                <div className="editor-section-heading">
                  <div>
                    <h2>The opportunity</h2>
                    <p>Keep the original posting for reference.</p>
                  </div>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label="Edit job details"
                    onClick={() => {
                      setJobData(job);
                      setJobEdit(true);
                    }}
                  >
                    <Pencil size={16} />
                  </Button>
                </div>
                {job.duplicateIds.length ? (
                  <div className="notice">
                    Possible duplicate job.{' '}
                    {job.duplicateIds.map((id) => {
                      const other = state.applications.find((a) => a.jobId === id);
                      return other ? (
                        <Link key={id} href={`/applications/${other.id}`}>
                          Open saved application ↗
                        </Link>
                      ) : null;
                    })}
                  </div>
                ) : null}
                <Field label="Application status">
                  <Select
                    value={app.status}
                    onChange={(e) =>
                      act('save', {
                        kind: 'application',
                        id: app.id,
                        version: app.version,
                        data: { ...app, status: e.target.value },
                      }).catch(() => {})
                    }
                  >
                    {statuses.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </Select>
                </Field>
                <Field label="Base CV">
                  <Select
                    value={app.baseId}
                    onChange={(e) =>
                      act('save', {
                        kind: 'application',
                        id: app.id,
                        version: app.version,
                        data: { ...app, baseId: e.target.value },
                      }).catch(() => {})
                    }
                  >
                    {state.bases.map((base) => (
                      <option key={base.id} value={base.id}>
                        {base.name}
                      </option>
                    ))}
                  </Select>
                  <small>Used on the next full generation.</small>
                </Field>
                {job.url ? (
                  <a href={job.url} target="_blank" rel="noreferrer" className="text-link">
                    Open original posting
                    <ExternalLink size={14} />
                  </a>
                ) : null}
                <div className="job-description">{job.description}</div>
                <details className="insight-section">
                  <summary>Original posting</summary>
                  <div className="job-description">
                    {job.originalDescription || job.description}
                  </div>
                </details>
                <Button
                  busy={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await act('job.analyze', { id: job.id });
                      notify('Job details analyzed.');
                    } catch {
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  <Sparkles size={15} />
                  Analyze job details
                </Button>
                <Field label="Application notes">
                  <Textarea
                    rows={5}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    onBlur={() => {
                      if (notes !== app.notes)
                        act('save', {
                          kind: 'application',
                          id: app.id,
                          version: app.version,
                          data: { ...app, notes },
                        }).catch(() => {});
                    }}
                    placeholder="Contacts, context, or things to remember…"
                  />
                </Field>
              </>
            ) : null}
          </div>
        </section>
        <section className="preview-panel">
          <PdfPreview
            revisionId={dirty ? initial.id : draft.id}
            document={document}
            saving={dirty || saving}
          />
        </section>
      </div>
      <Modal
        open={!!inspectedFact}
        onOpenChange={(v) => {
          if (!v) setInspectedFact(undefined);
        }}
        title="Supporting career fact"
        description="The fact version used for this document."
      >
        {inspectedFact ? (
          <div className="form-stack">
            <strong>{String(inspectedFact.label)}</strong>
            <p>
              {[inspectedFact.organization, inspectedFact.startDate, inspectedFact.endDate]
                .filter(Boolean)
                .join(' · ')}
            </p>
            <p>{String(inspectedFact.description || '')}</p>
            {Array.isArray(inspectedFact.bullets) ? (
              <ul>
                {inspectedFact.bullets.map((b, i) => (
                  <li key={i}>{String(b)}</li>
                ))}
              </ul>
            ) : null}
            <small>
              Source: {String(inspectedFact.source || 'User supplied')} · Version{' '}
              {String(inspectedFact.version || 1)}
            </small>
            <Link className="text-link" href="/library">
              Open career library
              <ArrowUpRight size={14} />
            </Link>
          </div>
        ) : null}
      </Modal>
      <ExportDialog
        {...{ state, refresh, notify }}
        open={exportOpen}
        onOpenChange={setExportOpen}
        draft={draft}
        change={change}
        persist={persist}
      />
      <Modal
        open={!!rewrite}
        onOpenChange={(v) => {
          if (!v) {
            setRewrite(undefined);
            setInstruction('');
          }
        }}
        title="Refine the wording"
        description={rewrite?.label || 'Choose a specific improvement.'}
      >
        <div className="form-stack">
          <Field label="What would you like to change?">
            <Textarea
              autoFocus
              rows={4}
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              placeholder="e.g. Shorten this and emphasize the security work, without adding claims."
            />
          </Field>
          <div className="suggestion-chips">
            {[
              'Make it more concise',
              'Use plainer language',
              'Emphasize the technical contribution',
            ].map((s) => (
              <button key={s} onClick={() => setInstruction(s)}>
                {s}
              </button>
            ))}
          </div>
          <div className="modal-footer">
            <Button
              variant="primary"
              busy={busy}
              disabled={!instruction.trim() || !!activeRun}
              onClick={async () => {
                if (!rewrite) return;
                setBusy(true);
                try {
                  await persist();
                  await act('application.generate', {
                    id: app.id,
                    operation: 'rewrite',
                    targetId: rewrite.id,
                    instruction,
                  });
                  setRewrite(undefined);
                  setInstruction('');
                  notify('Targeted rewrite queued.');
                } catch {
                } finally {
                  setBusy(false);
                }
              }}
            >
              <Sparkles size={15} />
              Rewrite this part
            </Button>
          </div>
        </div>
      </Modal>
      <Modal
        open={!!diff}
        onOpenChange={(v) => {
          if (!v) setDiff(undefined);
        }}
        title="See what changed"
        description="Green text was added. Red text was removed."
        wide
      >
        {diff ? (
          <div className="diff-view">
            {[
              { title: 'CV: previous version', value: diff.cv },
              { title: 'Cover letter: previous version', value: diff.letter },
              { title: 'CV: current base', value: diff.base },
            ].map(({ title, value }) => (
              <details key={title} open={title.startsWith('CV: previous')}>
                <summary>{title}</summary>
                <pre>
                  {value.map((part, i) => (
                    <span
                      key={i}
                      className={part.added ? 'diff-added' : part.removed ? 'diff-removed' : ''}
                    >
                      {part.value}
                    </span>
                  ))}
                </pre>
              </details>
            ))}
          </div>
        ) : null}
      </Modal>
      <Modal
        open={!!answer}
        onOpenChange={(v) => {
          if (!v) {
            setAnswer(undefined);
            setProposed(undefined);
          }
        }}
        title="A little more of your experience"
        description={
          draft.questions.find((q) => q.id === answer?.id)?.question ||
          'Describe what you actually did.'
        }
        wide
      >
        {answer ? (
          <div className="form-stack">
            <Field label="Your experience">
              <Textarea
                rows={5}
                value={answer.text}
                onChange={(e) => setAnswer({ ...answer, text: e.target.value })}
                placeholder="What did you do? Where, when, and with which tools? Only add details you can support."
              />
            </Field>
            {proposed ? (
              <>
                <div className="notice">Review the proposed fact before adding it.</div>
                <FactFields value={proposed} onChange={setProposed} />
                <Field label="Where to save it">
                  <Select
                    value={answerScope}
                    onChange={(e) => setAnswerScope(e.target.value as typeof answerScope)}
                  >
                    <option value="career">
                      Career library — available to future applications
                    </option>
                    <option value="application">Only this application</option>
                  </Select>
                </Field>
                <Button
                  variant="primary"
                  busy={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      const saved = await persist();
                      await act('question.confirm', {
                        id: app.id,
                        questionId: answer.id,
                        answer: answer.text,
                        fact: proposed,
                        scope: answerScope,
                        expectedRevisionId: saved.id,
                      });
                      setAnswer(undefined);
                      setProposed(undefined);
                      notify(
                        'Experience saved. Tailor again or add it from the library to update the CV.',
                      );
                    } catch {
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  Confirm this experience
                  <Check size={15} />
                </Button>
              </>
            ) : (
              <Button
                busy={busy}
                disabled={!answer.text.trim()}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await persist();
                    setProposed(
                      await api('question.propose', {
                        id: app.id,
                        questionId: answer.id,
                        answer: answer.text,
                      }),
                    );
                  } catch (e) {
                    notify(errorText(e), true);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <Sparkles size={15} />
                Prepare a fact for review
              </Button>
            )}
          </div>
        ) : null}
      </Modal>
      <Modal
        open={addFact}
        onOpenChange={setAddFact}
        title="Add from your career library"
        description="Include another confirmed experience in this application."
      >
        <div className="fact-picker">
          {state.facts
            .filter((f) => f.confirmed && (f.scope === 'career' || f.applicationId === app.id))
            .map((f) => (
              <button
                key={f.id}
                onClick={() => {
                  change((d) => {
                    let section = d.resume.sections.find((s) => s.id === f.category);
                    if (!section) {
                      section = {
                        id: f.category,
                        title: sectionTitlesMap[f.category] || f.category,
                        entries: [],
                      };
                      d.resume.sections.push(section);
                    }
                    section.entries.push({
                      id: crypto.randomUUID(),
                      heading: f.label,
                      subheading: f.organization,
                      meta: [f.startDate, f.endDate, f.location].filter(Boolean).join(' · '),
                      text: f.description,
                      sourceFactIds: [f.id],
                      locked: false,
                      bullets: f.bullets.map((text) => ({
                        id: crypto.randomUUID(),
                        text,
                        sourceFactIds: [f.id],
                        locked: false,
                      })),
                    });
                  });
                  setAddFact(false);
                }}
              >
                <div>
                  <strong>{f.label}</strong>
                  <span>{f.organization || f.category}</span>
                </div>
                <Plus size={16} />
              </button>
            ))}
        </div>
      </Modal>
      <Modal
        open={jobEdit}
        onOpenChange={setJobEdit}
        title="Edit job details"
        description="Edit the working details. The original posting remains preserved."
      >
        <div className="form-stack">
          <Field label="Position">
            <Input
              value={jobData.title}
              onChange={(e) => setJobData({ ...jobData, title: e.target.value })}
            />
          </Field>
          <Field label="Company">
            <Input
              value={jobData.company}
              onChange={(e) => setJobData({ ...jobData, company: e.target.value })}
            />
          </Field>
          <Field label="Location">
            <Input
              value={jobData.location}
              onChange={(e) => setJobData({ ...jobData, location: e.target.value })}
            />
          </Field>
          <Field label="Application instructions">
            <Textarea
              rows={3}
              value={jobData.instructions}
              onChange={(e) => setJobData({ ...jobData, instructions: e.target.value })}
            />
          </Field>
          <Field label="Working description">
            <Textarea
              rows={6}
              value={jobData.description}
              onChange={(e) => setJobData({ ...jobData, description: e.target.value })}
            />
          </Field>
          <div className="modal-footer">
            <Button
              variant="primary"
              onClick={async () => {
                try {
                  await act('save', {
                    kind: 'job',
                    id: job.id,
                    version: job.version,
                    data: jobData,
                  });
                  setJobEdit(false);
                } catch {}
              }}
            >
              Save details
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
import { BriefcaseBusiness as BriefcaseIcon, Library as LibraryIcon } from 'lucide-react';
import { sectionTitles as sectionTitlesMap } from '@/core/models';
function LockButton({
  locked,
  onClick,
  compact = false,
}: {
  locked: boolean;
  onClick: () => void;
  compact?: boolean;
}) {
  return (
    <Button
      size={compact ? 'icon' : 'sm'}
      variant="ghost"
      onClick={onClick}
      aria-label={locked ? 'Unlock wording' : 'Lock wording'}
      title={locked ? 'AI will preserve this wording' : 'Keep this wording in future generations'}
      className={locked ? 'is-locked' : ''}
    >
      {locked ? <LockKeyhole size={13} /> : <LockKeyholeOpen size={13} />}{' '}
      {!compact ? (locked ? 'Locked' : 'Lock wording') : null}
    </Button>
  );
}

function ExportDialog({
  state,
  refresh,
  notify,
  open,
  onOpenChange,
  draft,
  change,
  persist,
}: ScreenProps & {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  draft: Revision;
  change: (fn: (copy: Revision) => void) => void;
  persist: () => Promise<Revision>;
}) {
  const [formats, setFormats] = useState(['pdf']);
  const [combined, setCombined] = useState(false);
  const [zip, setZip] = useState(true);
  const [remember, setRemember] = useState(true);
  const [approved, setApproved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [files, setFiles] = useState<Entity<'export'>[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    if (open) {
      setFiles([]);
      setError('');
      setApproved(state.reviews.some((r) => r.revisionId === draft.id));
    }
  }, [open]);
  useEffect(() => {
    setApproved(false);
  }, [
    draft.style.template,
    draft.style.palette,
    draft.style.pageSize,
    draft.style.spacing,
    draft.style.photo,
  ]);
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="Ready for the next step"
      description="Confirm the design, review your documents, and take them with you."
      wide
    >
      <div className="export-dialog-grid">
        <div>
          <StyleControls
            value={draft.style}
            onChange={(style) =>
              change((d) => {
                d.style = style;
              })
            }
          />
          <label className="checkbox-label remember-style">
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
            />
            Remember this design for new applications
          </label>
        </div>
        <div className="export-options">
          <h3>Your application package</h3>
          <p>Separate CV and cover letter files, tied to this exact document version.</p>
          <div className="format-choices">
            {[
              { id: 'pdf', title: 'PDF', description: 'Ready to upload' },
              {
                id: 'docx',
                title: 'Word document',
                description: 'Editable in Word or LibreOffice',
              },
              { id: 'txt', title: 'Plain text', description: 'For application forms' },
            ].map((f) => (
              <label key={f.id}>
                <input
                  type="checkbox"
                  checked={formats.includes(f.id)}
                  onChange={(e) =>
                    setFormats((prev) =>
                      e.target.checked ? [...prev, f.id] : prev.filter((v) => v !== f.id),
                    )
                  }
                />
                <FileText size={18} />
                <span>
                  <strong>{f.title}</strong>
                  <small>{f.description}</small>
                </span>
              </label>
            ))}
          </div>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={combined}
              onChange={(e) => setCombined(e.target.checked)}
            />
            Also create one combined PDF
          </label>
          <label className="checkbox-label">
            <input type="checkbox" checked={zip} onChange={(e) => setZip(e.target.checked)} />
            Bundle everything in a ZIP
          </label>
          <div className="review-checkbox">
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={approved}
                onChange={(e) => setApproved(e.target.checked)}
              />
              <span>I’ve reviewed the content and layout of these documents.</span>
            </label>
          </div>
          <p className="muted">
            Exporting keeps your application status unchanged. Mark it Applied after you submit it.
          </p>
        </div>
      </div>
      {error ? (
        <p className="error-text" role="alert">
          {error}
        </p>
      ) : null}
      {files.length ? (
        <div className="export-results">
          <h3>
            <Check size={18} />
            Your files are ready
          </h3>
          {files.map((file) => (
            <div key={file.id}>
              <a href={fileUrl('export', file.id)} className="export-link">
                <FileText size={17} />
                <span>{file.filename}</span>
                <Download size={16} />
              </a>
              {file.warnings.map((w) => (
                <p key={w} className="warning-text">
                  {w}
                </p>
              ))}
            </div>
          ))}
        </div>
      ) : null}
      <div className="modal-footer">
        <Button variant="ghost" onClick={() => onOpenChange(false)}>
          Back to documents
        </Button>
        <Button
          variant="primary"
          busy={busy}
          disabled={!approved || !formats.length}
          onClick={async () => {
            setBusy(true);
            setError('');
            try {
              const saved = await persist();
              await api('revision.approve', { id: draft.applicationId, revisionId: saved.id });
              if (remember)
                await api('save', {
                  kind: 'settings',
                  version: state.settings.version,
                  data: { ...state.settings, style: saved.style },
                });
              setFiles(
                await api('export', {
                  id: draft.applicationId,
                  revisionId: saved.id,
                  formats,
                  combined,
                  zip,
                }),
              );
              await refresh();
              notify('Application files saved.');
            } catch (e) {
              setError(errorText(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          <Download size={16} />
          Export application
        </Button>
      </div>
    </Modal>
  );
}
