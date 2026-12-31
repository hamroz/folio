'use client';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { RunProgress, retryLabel } from './run-progress';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutGrid,
  KanbanSquare,
  Library,
  Layers,
  Palette,
  Settings,
  Plus,
  Search,
  Command,
  ArrowUpRight,
  ChevronRight,
  FileText,
  Check,
  BriefcaseBusiness,
  Upload,
  ArrowRight,
  MoreHorizontal,
  Copy,
  Trash2,
  Sun,
  Moon,
  PanelLeftClose,
  Menu,
  FolderOpen,
  Download,
  Pause,
  Play,
  RefreshCw,
  X,
  Loader2,
  Terminal,
  ChevronDown,
  Sparkles,
  Shield,
  Code2,
} from 'lucide-react';
import { Button, Modal, Input, Textarea, Select, Field, Badge, Empty, cn } from './ui';
import { api, upload, errorText, fileUrl } from './api';
import type { AppState } from '@/core/service';
import { statuses, templates, palettes, styleSchema, type Entity, type Style } from '@/core/models';
import { LibraryScreen, BaseScreen, ImportReview } from './library';
import { ApplicationEditor } from './editor';
import { TrackerScreen } from './tracker';

export type ScreenProps = {
  state: AppState;
  refresh: () => Promise<void>;
  notify: (message: string, error?: boolean) => void;
};
const nav = [
  { href: '/tracker', label: 'Tracker', icon: KanbanSquare },
  { href: '/', label: 'Applications', icon: LayoutGrid },
  { href: '/library', label: 'Career library', icon: Library },
  { href: '/bases', label: 'Base CVs', icon: Layers },
  { href: '/templates', label: 'Templates', icon: Palette },
  { href: '/settings', label: 'Settings', icon: Settings },
];
export default function Workspace() {
  const [state, setState] = useState<AppState>();
  const [initialError, setInitialError] = useState('');
  const [toast, setToast] = useState<{ text: string; error: boolean }>();
  const [newOpen, setNewOpen] = useState(false);
  const [batchOpen, setBatchOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const path = usePathname();
  const router = useRouter();
  const requestSequence = useRef(0);
  const notify = useCallback((text: string, error = false) => {
    setToast({ text, error });
  }, []);
  const refresh = useCallback(async () => {
    const sequence = ++requestSequence.current;
    const query = new URLSearchParams();
    if (path.startsWith('/applications/'))
      query.set('applicationId', decodeURIComponent(path.split('/')[2]));
    if (path === '/library') query.set('view', 'library');
    const response = await fetch(`/api/state?${query}`, { cache: 'no-store' });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    if (sequence !== requestSequence.current) return;
    setState(result.data);
    setInitialError('');
  }, [path]);
  useEffect(() => {
    refresh().catch((e) => setInitialError(errorText(e)));
    const timer = setInterval(() => refresh().catch((e) => setInitialError(errorText(e))), 3500);
    return () => clearInterval(timer);
  }, [refresh]);
  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(undefined), toast.error ? 12000 : 4000);
      return () => clearTimeout(timer);
    }
  }, [toast]);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === 'k') {
        event.preventDefault();
        setCommandOpen((v) => !v);
      }
      if ((event.metaKey || event.ctrlKey) && event.key === 'j') {
        event.preventDefault();
        setNewOpen(true);
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  useEffect(() => {
    if (!state) return;
    const theme = state.settings.theme;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () =>
      (document.documentElement.dataset.theme =
        theme === 'system' ? (media.matches ? 'dark' : 'light') : theme);
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [state?.settings.theme]);
  const props = state ? { state, refresh, notify } : undefined;
  const applicationId = path.startsWith('/applications/')
    ? decodeURIComponent(path.split('/')[2])
    : undefined;
  const label = applicationId
    ? 'Application workspace'
    : nav.find((n) => n.href === path)?.label || 'Settings';
  return (
    <div className="app-shell">
      <aside className={cn('sidebar', sidebarOpen && 'sidebar-open')}>
        <Link href="/" className="brand">
          <span className="brand-mark">
            <span />
            <span />
          </span>
          <span>
            folio<span className="brand-period">.</span>
          </span>
        </Link>
        <div className="workspace-switch">
          <span className="workspace-avatar">P</span>
          <div>
            <strong>Personal workspace</strong>
            <small>Just for you</small>
          </div>
          <ChevronDown size={14} />
        </div>
        <div className="sidebar-label">WORKSPACE</div>
        <nav>
          {nav.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              onClick={() => setSidebarOpen(false)}
              className={cn(
                'nav-item',
                (path === href || (href === '/' && !!applicationId)) && 'active',
              )}
            >
              <Icon size={18} />
              <span>{label}</span>
              {href === '/' && state ? (
                <span className="nav-count">{state.applications.length}</span>
              ) : null}
            </Link>
          ))}
        </nav>
        <button className="quick-command" onClick={() => setCommandOpen(true)}>
          <Search size={16} />
          <span>Quick command</span>
          <kbd>⌘ K</kbd>
        </button>
        <div className="sidebar-bottom">
          <div className="local-card">
            <span className="local-symbol">
              <Terminal size={17} />
            </span>
            <div>
              <strong>Made for your workflow</strong>
              <p>
                Browser or terminal.
                <br />
                One shared workspace.
              </p>
            </div>
          </div>
          <div className="sidebar-footer">
            <span className="local-status" />
            Local on your Mac<span className="version">v1.0</span>
          </div>
        </div>
      </aside>
      {sidebarOpen ? (
        <button
          className="sidebar-backdrop"
          aria-label="Close navigation"
          onClick={() => setSidebarOpen(false)}
        />
      ) : null}
      <main className={cn('main-shell', applicationId && 'main-editor')}>
        <header className="topbar">
          <div className="breadcrumb">
            <Button
              size="icon"
              variant="ghost"
              className="mobile-menu"
              aria-label="Open navigation"
              onClick={() => setSidebarOpen(true)}
            >
              <Menu size={20} />
            </Button>
            <span>Workspace</span>
            <ChevronRight size={13} />
            <strong>{label}</strong>
          </div>
          <div className="topbar-right">
            <span className="topbar-hint">A little more intentional.</span>
            <Button
              size="icon"
              variant="ghost"
              aria-label="Toggle theme"
              onClick={async () => {
                if (!state) return;
                try {
                  await api('save', {
                    kind: 'settings',
                    version: state.settings.version,
                    data: {
                      ...state.settings,
                      theme: document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark',
                    },
                  });
                  await refresh();
                } catch (e) {
                  notify(errorText(e), true);
                }
              }}
            >
              <Sun size={17} />
            </Button>
            <span className="user-avatar">
              {state?.profile.name
                .split(' ')
                .map((s) => s[0])
                .join('')
                .slice(0, 2) || 'ME'}
            </span>
          </div>
        </header>
        {props && initialError ? (
          <div className="notice" role="alert">
            Connection lost. Displayed progress may be outdated; reconnecting to your local
            workspace…
          </div>
        ) : null}
        {!props ? (
          <div className="loading-workspace">
            {initialError ? (
              <>
                <h2>Could not open your workspace</h2>
                <p>{initialError}</p>
                <Button onClick={() => refresh().catch((e) => setInitialError(errorText(e)))}>
                  Try again
                </Button>
              </>
            ) : (
              <>
                <Loader2 className="spin" size={24} />
                <span>Opening your workspace…</span>
              </>
            )}
          </div>
        ) : applicationId ? (
          <ApplicationEditor {...props} applicationId={applicationId} />
        ) : path === '/tracker' ? (
          <TrackerScreen {...props} />
        ) : path === '/library' ? (
          <LibraryScreen {...props} />
        ) : path === '/bases' ? (
          <BaseScreen {...props} />
        ) : path === '/templates' ? (
          <TemplatesScreen {...props} />
        ) : path === '/settings' ? (
          <SettingsScreen {...props} />
        ) : (
          <ApplicationsScreen
            {...props}
            onNew={() => setNewOpen(true)}
            onBatch={() => setBatchOpen(true)}
          />
        )}
      </main>
      {props ? (
        <>
          <NewApplication {...props} open={newOpen} onOpenChange={setNewOpen} />
          <BatchDialog {...props} open={batchOpen} onOpenChange={setBatchOpen} />
          <CommandMenu
            {...props}
            open={commandOpen}
            onOpenChange={setCommandOpen}
            onNew={() => {
              setCommandOpen(false);
              setNewOpen(true);
            }}
          />
        </>
      ) : null}
      {toast ? (
        <div
          role={toast.error ? 'alert' : 'status'}
          className={cn('toast', toast.error && 'toast-error')}
        >
          {toast.error ? <X size={18} /> : <Check size={18} />}
          <span>{toast.text}</span>
          <button aria-label="Dismiss notification" onClick={() => setToast(undefined)}>
            <X size={16} />
          </button>
        </div>
      ) : null}
    </div>
  );
}
export function PageHeading({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow?: string;
  title: string;
  description: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        {eyebrow ? <div className="eyebrow">{eyebrow}</div> : null}
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      <div className="heading-actions">{children}</div>
    </div>
  );
}
export function StatusBadge({ status }: { status: string }) {
  return (
    <Badge
      tone={
        status === 'Ready' || status === 'Offer'
          ? 'green'
          : status === 'Interview'
            ? 'purple'
            : status === 'Applied'
              ? 'blue'
              : status === 'Rejected'
                ? 'red'
                : status === 'No response'
                  ? 'amber'
                  : 'neutral'
      }
    >
      {status}
    </Badge>
  );
}
function relativeDate(date: string) {
  const days = Math.floor((Date.now() - new Date(date).getTime()) / 86400000);
  return days === 0
    ? 'Today'
    : days === 1
      ? 'Yesterday'
      : new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}
function ApplicationsScreen({
  state,
  refresh,
  notify,
  onNew,
  onBatch,
}: ScreenProps & { onNew: () => void; onBatch: () => void }) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('All applications');
  const [selection, setSelection] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [quick, setQuick] = useState('');
  const router = useRouter();
  const ready = state.applications.filter((a) =>
    state.reviews.some((r) => r.revisionId === a.currentRevisionId),
  );
  const pipeline = state.applications.filter((a) =>
    ['Applied', 'Interview', 'Offer'].includes(a.status),
  );
  const activeRuns = state.runs.filter((r) =>
    ['running', 'queued', 'paused', 'failed', 'interrupted'].includes(r.status),
  );
  const applications = state.applications.filter((a) => {
    const job = state.jobs.find((j) => j.id === a.jobId);
    return (
      (!search ||
        `${job?.title} ${job?.company} ${a.notes}`.toLowerCase().includes(search.toLowerCase())) &&
      (filter === 'All applications' ||
        (filter === 'Ready to export' ? ready.some((r) => r.id === a.id) : a.status === filter))
    );
  });
  async function quickCreate() {
    if (!quick.trim()) {
      onNew();
      return;
    }
    setBusy(true);
    try {
      const job = await api<Entity<'job'>>(
        'job.add',
        /^https?:\/\//i.test(quick.trim()) ? { url: quick.trim() } : { description: quick.trim() },
      );
      const app = await api<Entity<'application'>>('application.create', {
        jobId: job.id,
        generate: state.facts.some((f) => f.confirmed),
      });
      await refresh();
      router.push(`/applications/${app.id}`);
    } catch (e) {
      notify(errorText(e), true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="page-content">
      <PageHeading
        eyebrow="YOUR NEXT CHAPTER"
        title="Applications"
        description="Your experience, thoughtfully prepared for every opportunity."
      >
        <Button onClick={onBatch}>
          <Layers size={16} />
          Add a batch
        </Button>
        <Button variant="primary" onClick={onNew}>
          <Plus size={17} />
          New application
        </Button>
      </PageHeading>
      <div className="stats-grid">
        {[
          {
            label: 'Total applications',
            value: state.applications.length,
            icon: BriefcaseBusiness,
            note: 'Every opportunity, in one place',
          },
          {
            label: 'Ready to export',
            value: ready.length,
            icon: Check,
            note: 'Reviewed and ready for the next step',
          },
          {
            label: 'In your pipeline',
            value: pipeline.length,
            icon: ArrowUpRight,
            note: 'Applied, interviewing, or an offer',
          },
        ].map(({ label, value, icon: Icon, note }) => (
          <div className="stat-card" key={label}>
            <div className="stat-label">
              {label}
              <Icon size={17} />
            </div>
            <div className="stat-value">{value.toString().padStart(2, '0')}</div>
            <p>{note}</p>
          </div>
        ))}
      </div>
      <div className="quick-create">
        <div className="quick-create-symbol">
          <FileText size={22} />
        </div>
        <div className="quick-create-copy">
          <strong>Found something promising?</strong>
          <span>Drop in a job link or description to get started.</span>
        </div>
        <Input
          aria-label="Quick job URL or description"
          placeholder="Paste a job link or description…"
          value={quick}
          onChange={(e) => setQuick(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') quickCreate();
          }}
        />
        <Button variant="primary" busy={busy} onClick={quickCreate}>
          Create draft
          <ArrowRight size={16} />
        </Button>
      </div>
      {activeRuns.length ? (
        <div className="queue-strip">
          <div>
            <Loader2
              size={16}
              className={activeRuns.some((r) => r.status === 'running') ? 'spin' : ''}
            />
            <strong>Draft queue</strong>
            <span>
              {activeRuns.filter((r) => r.status === 'running').length} running ·{' '}
              {activeRuns.filter((r) => r.status === 'queued').length} waiting
            </span>
          </div>
          <details>
            <summary>View {activeRuns.length} requests</summary>
            <div className="queue-list">
              {activeRuns.map((run) => {
                const app = state.applications.find((a) => a.id === run.applicationId);
                const job = state.jobs.find((j) => j.id === app?.jobId);
                return (
                  <div key={run.id}>
                    <Link href={`/applications/${run.applicationId}`}>
                      {job?.company || job?.title || 'Application'}
                    </Link>
                    <div className="queue-progress">
                      <RunProgress run={run} />
                    </div>
                    {run.status === 'queued' || run.status === 'running' ? (
                      <Button
                        size="sm"
                        onClick={async () => {
                          await api('run.control', { id: run.id, action: 'pause' });
                          await refresh();
                        }}
                      >
                        Pause
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        onClick={async () => {
                          try {
                            await api('run.control', {
                              id: run.id,
                              action: run.status === 'paused' ? 'resume' : 'retry',
                              provider: state.settings.provider,
                              model:
                                state.settings.provider === 'codex'
                                  ? state.settings.codexModel
                                  : state.settings.openrouterModel,
                            });
                            await refresh();
                          } catch (e) {
                            notify(errorText(e), true);
                          }
                        }}
                      >
                        {retryLabel(run, state.settings)}
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          </details>
        </div>
      ) : null}
      <div className="list-toolbar">
        <div className="tabs">
          {['All applications', 'Ready to export', 'Applied', 'Interview'].map((tab) => (
            <button
              key={tab}
              onClick={() => setFilter(tab)}
              className={filter === tab ? 'selected' : ''}
            >
              {tab}
              {tab === 'All applications' ? <span>{state.applications.length}</span> : null}
            </button>
          ))}
        </div>
        <div className="search-box">
          <Search size={16} />
          <Input
            aria-label="Search applications"
            placeholder="Search applications"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <kbd>/</kbd>
        </div>
      </div>
      {selection.length ? (
        <div className="selection-bar">
          <strong>{selection.length} selected</strong>
          <Button
            size="sm"
            busy={busy}
            onClick={async () => {
              setBusy(true);
              try {
                const results = await api<
                  { applicationId: string; files?: Entity<'export'>[]; error?: string }[]
                >('export.bulk', { ids: selection, formats: ['pdf', 'docx', 'txt'] });
                const errors = results.filter((r) => r.error);
                notify(
                  errors.length
                    ? `${errors.length} applications need review. Exported files are saved in each application.`
                    : 'Application bundles saved. Open an application to download.',
                  !!errors.length,
                );
                await refresh();
              } catch (e) {
                notify(errorText(e), true);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Download size={14} />
            Export reviewed applications
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setSelection([])}>
            Clear
          </Button>
        </div>
      ) : null}
      <div className="application-table">
        <div className="table-head">
          <span />
          <span>OPPORTUNITY</span>
          <span>BASE CV</span>
          <span>STATUS</span>
          <span>UPDATED</span>
          <span />
        </div>
        {applications.map((app) => {
          const job = state.jobs.find((j) => j.id === app.jobId)!;
          const base = state.bases.find((b) => b.id === app.baseId);
          const reviewed = ready.some((r) => r.id === app.id);
          return (
            <div className="application-row" key={app.id}>
              <input
                type="checkbox"
                aria-label={`Select ${job.company || job.title}`}
                checked={selection.includes(app.id)}
                onChange={(e) =>
                  setSelection((s) =>
                    e.target.checked ? [...s, app.id] : s.filter((i) => i !== app.id),
                  )
                }
              />
              <Link className="opportunity" href={`/applications/${app.id}`}>
                <div className="company-avatar">
                  {(job.company || job.title)
                    .split(' ')
                    .map((s) => s[0])
                    .join('')
                    .slice(0, 2)}
                </div>
                <div>
                  <strong>{job.title}</strong>
                  <span>
                    {job.company || 'Company not set'}
                    {job.location ? ` · ${job.location}` : ''}
                    {reviewed ? <Check size={13} /> : null}
                  </span>
                </div>
              </Link>
              <span className="base-label">
                <Layers size={13} />
                {base?.name}
              </span>
              <StatusBadge status={app.status} />
              <span className="updated">{relativeDate(app.updatedAt)}</span>
              <Link
                className="row-open"
                href={`/applications/${app.id}`}
                aria-label={`Open ${job.title}`}
              >
                <ArrowUpRight size={17} />
              </Link>
            </div>
          );
        })}
        {!applications.length ? (
          <Empty
            icon={FolderOpen}
            title={
              state.applications.length
                ? 'No matching applications'
                : 'Room for your next opportunity'
            }
            description={
              state.applications.length
                ? 'Try another search or filter.'
                : 'Add a job posting and turn your experience into a tailored CV and cover letter.'
            }
          >
            <Button variant="primary" onClick={onNew}>
              <Plus size={16} />
              Create your first application
            </Button>
          </Empty>
        ) : null}
      </div>
      {!state.facts.length ? (
        <div className="getting-started">
          <div className="getting-started-title">
            <Library size={19} />
            <div>
              <strong>Start with what makes you, you.</strong>
              <p>Import your existing CV once. Reuse your experience in every application.</p>
            </div>
          </div>
          <Link href="/library" className="text-link">
            Build your career library
            <ArrowRight size={16} />
          </Link>
        </div>
      ) : null}
      {state.batches.length ? (
        <details className="batch-history">
          <summary>
            Batch history <span>{state.batches.length}</span>
          </summary>
          {state.batches.map((batch) => (
            <div className="batch-item" key={batch.id}>
              <div>
                <strong>{batch.name}</strong>
                <span>
                  {batch.applicationIds.length} applications
                  {batch.errors.length ? ` · ${batch.errors.length} could not be imported` : ''}
                </span>
                {batch.errors.map((error, i) => (
                  <p className="error-text" key={i}>
                    {error}
                  </p>
                ))}
              </div>
              <div className="inline-actions">
                {['pause', 'resume', 'retry', 'cancel'].map((action) => (
                  <Button
                    key={action}
                    size="sm"
                    variant="ghost"
                    onClick={async () => {
                      try {
                        await api('batch.control', { id: batch.id, action });
                        await refresh();
                      } catch (e) {
                        notify(errorText(e), true);
                      }
                    }}
                  >
                    {action}
                  </Button>
                ))}
              </div>
            </div>
          ))}
        </details>
      ) : null}
      <div className="page-footer">
        <span>Built around your experience. Always yours.</span>
        <span>English documents · Local storage</span>
      </div>
    </div>
  );
}
function NewApplication({
  state,
  refresh,
  notify,
  open,
  onOpenChange,
}: ScreenProps & { open: boolean; onOpenChange: (v: boolean) => void }) {
  const [tab, setTab] = useState<'text' | 'url'>('text');
  const [description, setDescription] = useState('');
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [company, setCompany] = useState('');
  const [baseId, setBaseId] = useState('');
  const [ai, setAi] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const router = useRouter();
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const job = await api<Entity<'job'>>('job.add', {
        ...(tab === 'url' ? { url } : { description }),
        company,
        title,
      });
      const app = await api<Entity<'application'>>('application.create', {
        jobId: job.id,
        baseId: baseId || undefined,
        generate: ai && state.facts.some((f) => f.confirmed),
      });
      await refresh();
      onOpenChange(false);
      setDescription('');
      setUrl('');
      setTitle('');
      setCompany('');
      router.push(`/applications/${app.id}`);
      if (job.duplicateIds.length)
        notify(
          'This may duplicate an existing job. Check its source in the application workspace.',
        );
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="A new opportunity"
      description="Start with the posting. We’ll bring your experience into focus."
    >
      <form onSubmit={submit} className="form-stack">
        <div className="segmented">
          <button
            type="button"
            className={tab === 'text' ? 'selected' : ''}
            onClick={() => setTab('text')}
          >
            Paste description
          </button>
          <button
            type="button"
            className={tab === 'url' ? 'selected' : ''}
            onClick={() => setTab('url')}
          >
            Job URL
          </button>
        </div>
        {tab === 'text' ? (
          <Field label="Job description">
            <Textarea
              rows={7}
              placeholder="Paste the responsibilities, requirements, and application instructions…"
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </Field>
        ) : (
          <Field
            label="Public job URL"
            hint="If the page cannot be read, switch to the description tab."
          >
            <Input
              type="url"
              placeholder="https://company.com/careers/…"
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
          </Field>
        )}
        <div className="form-grid">
          <Field label="Position" hint="Optional; extracted when available.">
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. AI Engineer"
            />
          </Field>
          <Field label="Company">
            <Input
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              placeholder="e.g. Acme"
            />
          </Field>
        </div>
        <Field label="Base CV">
          <Select value={baseId} onChange={(e) => setBaseId(e.target.value)}>
            <option value="">Suggest the closest base</option>
            {state.bases.map((base) => (
              <option key={base.id} value={base.id}>
                {base.name}
              </option>
            ))}
          </Select>
        </Field>
        <label className="checkbox-label">
          <input type="checkbox" checked={ai} onChange={(e) => setAi(e.target.checked)} />
          Generate a tailored draft with{' '}
          {state.settings.provider === 'codex' ? 'Codex' : 'OpenRouter'}
        </label>
        {!state.facts.length ? (
          <div className="notice">
            Add confirmed career facts to enable AI tailoring. You can create and edit this
            application now.
          </div>
        ) : null}
        {error ? (
          <p role="alert" className="error-text">
            {error}
          </p>
        ) : null}
        <div className="modal-footer">
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" busy={busy}>
            Create application
            <ArrowRight size={16} />
          </Button>
        </div>
      </form>
    </Modal>
  );
}
function BatchDialog({
  state,
  refresh,
  notify,
  open,
  onOpenChange,
}: ScreenProps & { open: boolean; onOpenChange: (v: boolean) => void }) {
  const [name, setName] = useState('');
  const [input, setInput] = useState('');
  const [base, setBase] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="Add a batch"
      description="Prepare drafts together, then review each application at your pace."
    >
      <form
        className="form-stack"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError('');
          try {
            const items = input.trim().startsWith('[')
              ? JSON.parse(input)
              : input
                  .split('\n')
                  .filter((l) => l.trim())
                  .map((url) => ({ url: url.trim(), baseId: base || undefined }));
            const batch = await api<Entity<'batch'>>('batch.create', {
              name,
              items,
              generate: state.facts.some((f) => f.confirmed),
            });
            await refresh();
            onOpenChange(false);
            setInput('');
            notify(
              `${batch.applicationIds.length} applications created${batch.errors.length ? `; ${batch.errors.length} need pasted descriptions` : ''}.`,
            );
          } catch (e) {
            setError(errorText(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label="Batch name">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="This week’s opportunities"
          />
        </Field>
        <Field
          label="Job URLs or JSON"
          hint={
            'One public URL per line, or an array of {"description":"…","title":"…","company":"…","baseId":"ai"}.'
          }
        >
          <Textarea
            rows={8}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            required
            placeholder="https://company.com/careers/role-one&#10;https://company.com/careers/role-two"
          />
        </Field>
        <label className="file-link">
          <Upload size={15} />
          Load a JSON file
          <input
            type="file"
            accept=".json"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (file) setInput(await file.text());
            }}
          />
        </label>
        <Field label="Default base for URL list">
          <Select value={base} onChange={(e) => setBase(e.target.value)}>
            <option value="">Suggest for each job</option>
            {state.bases.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </Select>
        </Field>
        {error ? <p className="error-text">{error}</p> : null}
        <div className="modal-footer">
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" busy={busy}>
            <Layers size={16} />
            Create batch
          </Button>
        </div>
      </form>
    </Modal>
  );
}
export function StyleControls({
  value,
  onChange,
}: {
  value: Style;
  onChange: (style: Style) => void;
}) {
  return (
    <div className="form-stack">
      <Field label="Template">
        <Select
          value={value.template}
          onChange={(e) => onChange({ ...value, template: e.target.value as Style['template'] })}
        >
          {templates.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Color palette">
        <div className="palette-options">
          {Object.entries(palettes).map(([name, color]) => (
            <button
              type="button"
              key={name}
              aria-label={`${name} palette`}
              aria-pressed={value.palette === name}
              onClick={() => onChange({ ...value, palette: name as Style['palette'] })}
              className={value.palette === name ? 'selected' : ''}
            >
              <span style={{ background: color }} />
              {name}
              {value.palette === name ? <Check size={13} /> : null}
            </button>
          ))}
        </div>
      </Field>
      <div className="form-grid">
        <Field label="Page size">
          <Select
            value={value.pageSize}
            onChange={(e) => onChange({ ...value, pageSize: e.target.value as Style['pageSize'] })}
          >
            <option value="A4">A4</option>
            <option value="LETTER">US Letter</option>
          </Select>
        </Field>
        <Field label="Spacing">
          <Select
            value={value.spacing}
            onChange={(e) => onChange({ ...value, spacing: e.target.value as Style['spacing'] })}
          >
            <option value="compact">Compact</option>
            <option value="comfortable">Comfortable</option>
            <option value="relaxed">Relaxed</option>
          </Select>
        </Field>
      </div>
      <label className="checkbox-label">
        <input
          type="checkbox"
          checked={value.photo}
          onChange={(e) => onChange({ ...value, photo: e.target.checked })}
        />
        Include profile photo when available
      </label>
    </div>
  );
}
function MiniDocument({ template }: { template: (typeof templates)[number] }) {
  return (
    <div
      className={cn('mini-document', template.font.startsWith('Times') && 'mini-serif')}
      style={
        {
          '--doc-accent': template.id.includes('minimal') ? '#242833' : '#315582',
        } as React.CSSProperties
      }
    >
      <div className="mini-name">Alex Morgan</div>
      <div className="mini-role">Software Engineer</div>
      <div className="mini-contact">Amsterdam, Netherlands · alex@example.com</div>
      <div className="mini-rule" />
      <div className="mini-lines">
        <i />
        <i />
        <i style={{ width: '76%' }} />
      </div>
      {['EXPERIENCE', 'PROJECTS', 'EDUCATION'].map((title, i) => (
        <div className="mini-section" key={title}>
          <strong style={{ borderBottom: template.rule ? '1px solid #e2e5e9' : 'none' }}>
            {title}
          </strong>
          <b>{['Software Engineer', 'Selected projects', 'Computer Science'][i]}</b>
          <div className="mini-lines">
            <i />
            <i style={{ width: '87%' }} />
            {i !== 2 ? <i style={{ width: '68%' }} /> : null}
          </div>
        </div>
      ))}
      <div className="mini-section">
        <strong>SKILLS</strong>
        <div className="mini-lines">
          <i style={{ width: '85%' }} />
        </div>
      </div>
    </div>
  );
}
function TemplatesScreen({ state, refresh, notify }: ScreenProps) {
  const [market, setMarket] = useState('All templates');
  const [selected, setSelected] = useState<Style>();
  return (
    <div className="page-content">
      <PageHeading
        eyebrow="THE FINISHING TOUCH"
        title="A good first impression"
        description="Six considered designs. Your experience takes center stage."
      />
      <div className="tabs template-tabs">
        {['All templates', 'Germany', 'General'].map((item) => (
          <button
            key={item}
            className={market === item ? 'selected' : ''}
            onClick={() => setMarket(item)}
          >
            {item}
          </button>
        ))}
      </div>
      <div className="template-grid">
        {templates
          .filter((t) => market === 'All templates' || t.market === market)
          .map((t) => (
            <button
              className={cn(
                'template-card',
                state.settings.style.template === t.id && 'template-default',
              )}
              key={t.id}
              onClick={() => setSelected({ ...state.settings.style, template: t.id })}
            >
              <div className="template-preview">
                <MiniDocument template={t} />
                <span className="template-market">{t.market}</span>
                {state.settings.style.template === t.id ? (
                  <span className="template-chosen">
                    <Check size={13} />
                    Your default
                  </span>
                ) : null}
              </div>
              <div className="template-info">
                <h3>
                  {t.name}
                  <ArrowUpRight size={17} />
                </h3>
                <p>{t.description}</p>
              </div>
            </button>
          ))}
      </div>
      <div className="notice template-note">
        <FileText size={18} />
        <span>
          Every template includes a matching cover letter. English text, readable type, selectable
          PDF content, and optional photos. Preview names are illustrative.
        </span>
      </div>
      <Modal
        open={!!selected}
        onOpenChange={(v) => {
          if (!v) setSelected(undefined);
        }}
        title="Make it your default"
        description="You can change the design for any application before exporting."
      >
        {selected ? (
          <>
            <StyleControls value={selected} onChange={setSelected} />
            <div className="modal-footer">
              <Button
                variant="primary"
                onClick={async () => {
                  try {
                    await api('save', {
                      kind: 'settings',
                      version: state.settings.version,
                      data: { ...state.settings, style: selected },
                    });
                    await refresh();
                    setSelected(undefined);
                    notify('Default design saved.');
                  } catch (e) {
                    notify(errorText(e), true);
                  }
                }}
              >
                Save default
                <Check size={15} />
              </Button>
            </div>
          </>
        ) : null}
      </Modal>
    </div>
  );
}
type ConnectionStatus = {
  codex: string;
  openrouter: string;
  credentials: { configured: boolean; saved: boolean; environment: boolean; available: boolean };
};
function SettingsScreen({ state, refresh, notify }: ScreenProps) {
  const [settings, setSettings] = useState(state.settings);
  const [status, setStatus] = useState<ConnectionStatus>();
  const [models, setModels] = useState<{ id: string; name: string }[]>([]);
  const [codexModels, setCodexModels] = useState<
    { id: string; name: string; isDefault: boolean }[]
  >([]);
  const [apiKey, setApiKey] = useState('');
  const [keyBusy, setKeyBusy] = useState(false);
  const [modelsBusy, setModelsBusy] = useState(false);
  const refreshStatus = () => api<ConnectionStatus>('providers.status').then(setStatus);
  const loadCodexModels = async () => {
    setModelsBusy(true);
    try {
      setCodexModels(await api('providers.codexModels'));
    } catch (e) {
      notify(errorText(e), true);
    } finally {
      setModelsBusy(false);
    }
  };
  const [busy, setBusy] = useState(false);
  const [restoreFile, setRestoreFile] = useState<File>();
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    refreshStatus().catch(() => {});
    loadCodexModels();
  }, []);
  return (
    <div className="page-content settings-content">
      <PageHeading title="Settings" description="Your models, preferences, and local workspace." />
      <div className="settings-section">
        <div>
          <h2>AI generation</h2>
          <p>
            Codex uses your saved ChatGPT login. OpenRouter uses your own API key. Switching
            providers is always your choice.
          </p>
        </div>
        <div className="settings-fields">
          <div className="provider-cards">
            {(['codex', 'openrouter'] as const).map((provider) => (
              <button
                key={provider}
                className={cn('provider-card', settings.provider === provider && 'selected')}
                onClick={() => setSettings({ ...settings, provider })}
              >
                <div>
                  <Terminal size={21} />
                  {settings.provider === provider ? <Check size={16} /> : null}
                </div>
                <strong>{provider === 'codex' ? 'Codex subscription' : 'OpenRouter API'}</strong>
                <small>{status?.[provider] || 'Checking connection…'}</small>
              </button>
            ))}
          </div>
          <Field label="Codex executable">
            <Input
              value={settings.codexPath}
              onChange={(e) => setSettings({ ...settings, codexPath: e.target.value })}
            />
          </Field>
          <Field
            label="Codex model"
            hint="Recommended follows the Codex catalog. Choose a specific model to keep it fixed. Save preferences to apply."
          >
            <div className="input-action">
              <Select
                value={settings.codexModel}
                onChange={(e) => setSettings({ ...settings, codexModel: e.target.value })}
              >
                <option value="">
                  Recommended
                  {codexModels.find((m) => m.isDefault)
                    ? ` · ${codexModels.find((m) => m.isDefault)?.name}`
                    : ' · load models to resolve'}
                </option>
                {settings.codexModel && !codexModels.some((m) => m.id === settings.codexModel) ? (
                  <option value={settings.codexModel}>{settings.codexModel}</option>
                ) : null}
                {codexModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </Select>
              <Button onClick={loadCodexModels} busy={modelsBusy}>
                Refresh models
              </Button>
            </div>
          </Field>
          <details>
            <summary>Advanced Codex model ID</summary>
            <Input
              aria-label="Custom Codex model ID"
              placeholder="Exact model ID"
              value={settings.codexModel}
              onChange={(e) => setSettings({ ...settings, codexModel: e.target.value })}
            />
          </details>
          <Field label="OpenRouter model">
            <div className="input-action">
              <Input
                list="model-options"
                placeholder="provider/model-name"
                value={settings.openrouterModel}
                onChange={(e) => setSettings({ ...settings, openrouterModel: e.target.value })}
              />
              <Button
                onClick={async () => {
                  try {
                    setModels(await api('providers.models'));
                    notify('Loaded models supporting structured output.');
                  } catch (e) {
                    notify(errorText(e), true);
                  }
                }}
              >
                Load models
              </Button>
            </div>
            <datalist id="model-options">
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </datalist>
          </Field>
          <Field
            label="OpenRouter API key"
            hint="Stored in your OS credential store (macOS Keychain on this Mac). The saved key is never sent back to the browser or included in backups."
          >
            <Input
              type="password"
              autoComplete="new-password"
              spellCheck={false}
              placeholder={
                status?.credentials.saved
                  ? 'Key saved · enter a replacement'
                  : 'Paste your OpenRouter API key'
              }
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
            />
          </Field>
          <div className="inline-actions">
            <Button
              disabled={!apiKey.trim()}
              busy={keyBusy}
              onClick={async () => {
                setKeyBusy(true);
                try {
                  await api('credentials.save', { key: apiKey });
                  setApiKey('');
                  await refreshStatus();
                  notify('API key saved securely.');
                } catch (e) {
                  notify(errorText(e), true);
                } finally {
                  setKeyBusy(false);
                }
              }}
            >
              {status?.credentials.saved ? 'Replace key' : 'Save API key'}
            </Button>
            {status?.credentials.saved ? (
              <Button
                variant="ghost"
                busy={keyBusy}
                onClick={async () => {
                  setKeyBusy(true);
                  try {
                    await api('credentials.delete');
                    setApiKey('');
                    await refreshStatus();
                    notify('Saved API key removed.');
                  } catch (e) {
                    notify(errorText(e), true);
                  } finally {
                    setKeyBusy(false);
                  }
                }}
              >
                Remove saved key
              </Button>
            ) : null}
          </div>
          {status?.credentials.environment ? (
            <div className="notice">
              OPENROUTER_API_KEY is set in the server environment and takes precedence. Remove it
              and restart the app/worker to use a saved key.
            </div>
          ) : null}
          {status && !status.credentials.available ? (
            <div className="notice">
              Unlock your operating system credential store to save or use a stored key.
            </div>
          ) : null}
          <div className="code-note">
            Saving a key does not switch providers. Select OpenRouter, choose a model, and save
            preferences when you want to use it.
          </div>
        </div>
      </div>
      <div className="settings-section">
        <div>
          <h2>Appearance</h2>
          <p>Keep your workspace comfortable.</p>
        </div>
        <div className="settings-fields">
          <Field label="Theme">
            <Select
              value={settings.theme}
              onChange={(e) =>
                setSettings({ ...settings, theme: e.target.value as typeof settings.theme })
              }
            >
              <option value="light">Light</option>
              <option value="dark">Dark</option>
              <option value="system">Match system</option>
            </Select>
          </Field>
        </div>
      </div>
      <div className="settings-save">
        <Button
          variant="primary"
          busy={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const saved = await api<typeof settings>('save', {
                kind: 'settings',
                version: settings.version,
                data: settings,
              });
              setSettings(saved);
              await refresh();
              notify('Preferences saved.');
            } catch (e) {
              notify(errorText(e), true);
            } finally {
              setBusy(false);
            }
          }}
        >
          Save preferences
        </Button>
      </div>
      <div className="settings-section">
        <div>
          <h2>Your data</h2>
          <p>Keep a portable copy of your career library, applications, and original documents.</p>
        </div>
        <div className="settings-fields">
          <div className="backup-card">
            <FolderOpen size={25} />
            <div>
              <strong>Everything stays on this Mac</strong>
              <p>
                Generation sends the selected facts and job text to your chosen provider. Manual
                editing and existing exports work offline.
              </p>
            </div>
          </div>
          <div className="inline-actions">
            <Button asChild>
              <a href="/api/backup">
                <Download size={16} />
                Download backup
              </a>
            </Button>
            <Button onClick={() => ref.current?.click()}>
              <Upload size={16} />
              Restore backup
            </Button>
            <input
              ref={ref}
              type="file"
              accept=".zip"
              hidden
              onChange={(e) => setRestoreFile(e.target.files?.[0])}
            />
          </div>
          <div className="worker-control">
            <span>Worker: {state.worker.running ? 'running' : 'idle'}</span>
            {state.worker.running ? (
              <Button
                size="sm"
                variant="ghost"
                onClick={async () => {
                  try {
                    await api('worker.stop');
                    await refresh();
                    notify('Worker stopping. Interrupted requests can be retried.');
                  } catch (e) {
                    notify(errorText(e), true);
                  }
                }}
              >
                Stop worker
              </Button>
            ) : null}
          </div>
        </div>
      </div>
      <div className="settings-section">
        <div>
          <h2>At home in your terminal</h2>
          <p>The same workspace, without opening the browser.</p>
        </div>
        <div className="settings-fields terminal-card">
          <code>npm run cv -- --help</code>
          <code>npm run cv -- applications list --json</code>
          <code>npm run cv -- doctor</code>
          <p>
            Set <code>CV_BUILDER_DATA_DIR</code> to use another data directory.
          </p>
        </div>
      </div>
      <Modal
        open={!!restoreFile}
        onOpenChange={(v) => {
          if (!v) setRestoreFile(undefined);
        }}
        title="Restore your workspace"
        description="This replaces your current library and application records. A safety backup is saved locally first."
      >
        <div className="form-stack">
          <p>{restoreFile?.name}</p>
          <p>Stop the worker before restoring. Original files are retained.</p>
          <div className="modal-footer">
            <Button onClick={() => setRestoreFile(undefined)}>Cancel</Button>
            <Button
              variant="danger"
              busy={busy}
              onClick={async () => {
                if (!restoreFile) return;
                setBusy(true);
                try {
                  await upload(restoreFile, 'restore');
                  await refresh();
                  setRestoreFile(undefined);
                  notify('Workspace restored.');
                } catch (e) {
                  notify(errorText(e), true);
                } finally {
                  setBusy(false);
                }
              }}
            >
              Restore backup
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
function CommandMenu({
  state,
  open,
  onOpenChange,
  onNew,
}: ScreenProps & { open: boolean; onOpenChange: (v: boolean) => void; onNew: () => void }) {
  const [query, setQuery] = useState('');
  const router = useRouter();
  const results = [
    { label: 'New application', action: onNew },
    ...nav.map((n) => ({ label: n.label, action: () => router.push(n.href) })),
    ...state.applications.map((a) => {
      const j = state.jobs.find((j) => j.id === a.jobId);
      return {
        label: `${j?.title} · ${j?.company}`,
        action: () => router.push(`/applications/${a.id}`),
      };
    }),
  ].filter((r) => r.label.toLowerCase().includes(query.toLowerCase()));
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="Quick command"
      description="Jump to a page or an application."
    >
      <Input
        autoFocus
        placeholder="Where would you like to go?"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="command-results">
        {results.slice(0, 12).map((r, i) => (
          <button
            key={i}
            onClick={() => {
              r.action();
              onOpenChange(false);
              setQuery('');
            }}
          >
            <span>{r.label}</span>
            <ArrowRight size={15} />
          </button>
        ))}
      </div>
    </Modal>
  );
}
