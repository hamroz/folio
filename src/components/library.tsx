'use client';
import React, { useEffect, useRef, useState } from 'react';
import {
  Plus,
  Upload,
  Library,
  FileText,
  ArrowRight,
  ArrowUp,
  ArrowDown,
  Copy,
  Layers,
  Sparkles,
  Shield,
  Code2,
  Check,
  Trash2,
  Pencil,
  Download,
  Search,
  X,
  UserRound,
  ArrowUpRight,
  LockKeyhole,
} from 'lucide-react';
import { Button, Modal, Field, Input, Textarea, Select, Badge, Empty, cn } from './ui';
import { api, upload, errorText, fileUrl, downloadJSON } from './api';
import { PageHeading, type ScreenProps } from './workspace';
import {
  categories,
  factSchema,
  baseSchema,
  sectionTitles,
  type Data,
  type Entity,
} from '@/core/models';

export function FactFields({
  value,
  onChange,
}: {
  value: Data<'fact'>;
  onChange: (v: Data<'fact'>) => void;
}) {
  const set = (field: string, next: unknown) => onChange({ ...value, [field]: next });
  return (
    <div className="form-stack">
      <div className="form-grid">
        <Field label="Kind of experience">
          <Select value={value.category} onChange={(e) => set('category', e.target.value)}>
            {categories.map((c) => (
              <option value={c} key={c}>
                {c[0].toUpperCase() + c.slice(1)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Title or skill">
          <Input
            value={value.label}
            onChange={(e) => set('label', e.target.value)}
            placeholder="e.g. Software Engineer"
            required
          />
        </Field>
      </div>
      <div className="form-grid">
        <Field label="Organization">
          <Input
            value={value.organization}
            onChange={(e) => set('organization', e.target.value)}
            placeholder="Company, school, or project"
          />
        </Field>
        <Field label="Location">
          <Input
            value={value.location}
            onChange={(e) => set('location', e.target.value)}
            placeholder="City, Country"
          />
        </Field>
      </div>
      <div className="form-grid">
        <Field label="Start date">
          <Input
            value={value.startDate}
            onChange={(e) => set('startDate', e.target.value)}
            placeholder="2023-06"
          />
        </Field>
        <Field label="End date">
          <Input
            value={value.endDate}
            onChange={(e) => set('endDate', e.target.value)}
            placeholder="Present or 2025-12"
          />
        </Field>
      </div>
      <Field label="Description">
        <Textarea
          rows={3}
          value={value.description}
          onChange={(e) => set('description', e.target.value)}
          placeholder="Describe what you actually did, built, or learned."
        />
      </Field>
      <Field
        label="Achievements and details"
        hint="One bullet per line. Use figures only when you can support them."
      >
        <Textarea
          rows={4}
          value={value.bullets.join('\n')}
          onChange={(e) => set('bullets', e.target.value.split('\n'))}
          placeholder="Built…&#10;Improved…"
        />
      </Field>
      <div className="form-grid">
        <Field label="Tools and skills" hint="Comma separated.">
          <Input
            value={value.skills.join(', ')}
            onChange={(e) =>
              set(
                'skills',
                e.target.value.split(',').map((s) => s.trim()),
              )
            }
          />
        </Field>
        <Field label="Directions" hint="ai, cybersecurity, full-stack. Empty means shared.">
          <Input
            value={value.tags.join(', ')}
            onChange={(e) =>
              set(
                'tags',
                e.target.value.split(',').map((s) => s.trim()),
              )
            }
          />
        </Field>
      </div>
    </div>
  );
}
function ProfileFields({
  value,
  onChange,
}: {
  value: Data<'profile'>;
  onChange: (v: Data<'profile'>) => void;
}) {
  return (
    <div className="form-stack">
      <div className="form-grid">
        <Field label="Full name">
          <Input
            value={value.name}
            onChange={(e) => onChange({ ...value, name: e.target.value })}
            placeholder="Your full name"
          />
        </Field>
        <Field label="Professional headline">
          <Input
            value={value.headline}
            onChange={(e) => onChange({ ...value, headline: e.target.value })}
            placeholder="e.g. Software Engineer"
          />
        </Field>
      </div>
      <div className="form-grid">
        <Field label="Email">
          <Input
            type="email"
            value={value.email}
            onChange={(e) => onChange({ ...value, email: e.target.value })}
          />
        </Field>
        <Field label="Phone">
          <Input
            value={value.phone}
            onChange={(e) => onChange({ ...value, phone: e.target.value })}
          />
        </Field>
      </div>
      <Field label="Location">
        <Input
          value={value.location}
          onChange={(e) => onChange({ ...value, location: e.target.value })}
          placeholder="City, Country"
        />
      </Field>
      <Field label="Links" hint="One full URL per line: portfolio, GitHub, LinkedIn…">
        <Textarea
          rows={3}
          value={value.links.join('\n')}
          onChange={(e) => onChange({ ...value, links: e.target.value.split('\n') })}
        />
      </Field>
    </div>
  );
}
export function LibraryScreen({ state, refresh, notify }: ScreenProps) {
  const [tab, setTab] = useState('Facts');
  const [category, setCategory] = useState('All');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<{ id?: string; version?: number; data: Data<'fact'> }>();
  const [busy, setBusy] = useState(false);
  const [reviewId, setReviewId] = useState<string>();
  const [profile, setProfile] = useState(state.profile);
  const input = useRef<HTMLInputElement>(null);
  const photo = useRef<HTMLInputElement>(null);
  const facts = state.facts.filter(
    (f) =>
      f.scope === 'career' &&
      (category === 'All' || f.category === category) &&
      `${f.label} ${f.organization} ${f.description}`.toLowerCase().includes(search.toLowerCase()),
  );
  async function doImport(file: File) {
    setBusy(true);
    try {
      const item = await upload<Entity<'import'>>(file);
      await refresh();
      setReviewId(item.id);
    } catch (e) {
      notify(errorText(e), true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="page-content">
      <PageHeading
        eyebrow="THE SOURCE OF YOUR STORY"
        title="Career library"
        description="Add it once. Bring the right experience to every application."
      >
        <Button onClick={() => input.current?.click()} busy={busy}>
          <Upload size={16} />
          Import a CV
        </Button>
        <Button
          variant="primary"
          onClick={() =>
            setEditing({
              data: factSchema.parse({ category: 'employment', label: 'New experience' }),
            })
          }
        >
          <Plus size={16} />
          Add experience
        </Button>
        <input
          ref={input}
          hidden
          type="file"
          accept=".pdf,.docx,.txt,.md"
          onChange={(e) => {
            if (e.target.files?.[0]) doImport(e.target.files[0]);
            e.target.value = '';
          }}
        />
      </PageHeading>
      <div className="library-profile-strip">
        <span className="profile-avatar">
          <UserRound size={24} />
        </span>
        <div>
          <strong>{state.profile.name || 'Your professional profile'}</strong>
          <span>
            {state.profile.headline || 'Your contact details and voice, shared across every CV.'}
          </span>
        </div>
        <Badge tone="blue">
          {state.facts.filter((f) => f.scope === 'career').length} career facts
        </Badge>
        <Button variant="ghost" size="sm" onClick={() => setTab('Profile & voice')}>
          Edit profile
          <ArrowUpRight size={15} />
        </Button>
      </div>
      <div className="list-toolbar">
        <div className="tabs">
          {['Facts', 'Profile & voice', 'Imports'].map((t) => (
            <button className={tab === t ? 'selected' : ''} key={t} onClick={() => setTab(t)}>
              {t}
              {t === 'Imports' && state.imports.some((i) => i.status === 'pending') ? (
                <span>{state.imports.filter((i) => i.status === 'pending').length}</span>
              ) : null}
            </button>
          ))}
        </div>
        {tab === 'Facts' ? (
          <div className="search-box">
            <Search size={15} />
            <Input
              aria-label="Search career facts"
              placeholder="Search your experience"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        ) : null}
      </div>
      {tab === 'Facts' ? (
        <>
          <div className="chip-filters">
            {['All', ...categories].map((c) => (
              <button
                key={c}
                className={c === category ? 'selected' : ''}
                onClick={() => setCategory(c)}
              >
                {c === 'All' ? 'All facts' : sectionTitles[c]}
              </button>
            ))}
          </div>
          <div className="fact-list">
            {facts.map((f) => (
              <article className="fact-card" key={f.id}>
                <div className="fact-category-icon">
                  {f.category === 'skill' ? (
                    <Code2 size={20} />
                  ) : f.category === 'project' ? (
                    <Layers size={20} />
                  ) : (
                    <FileText size={20} />
                  )}
                </div>
                <div className="fact-card-content">
                  <div className="fact-card-title">
                    <h3>{f.label}</h3>
                    <Badge>{f.category}</Badge>
                  </div>
                  <p className="fact-meta">
                    {[
                      f.organization,
                      [f.startDate, f.endDate].filter(Boolean).join(' – '),
                      f.location,
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'Details ready to add'}
                  </p>
                  {f.description ? <p className="fact-description">{f.description}</p> : null}
                  {f.bullets.length ? (
                    <ul>
                      {f.bullets
                        .filter(Boolean)
                        .slice(0, 2)
                        .map((bullet, i) => (
                          <li key={i}>{bullet}</li>
                        ))}
                    </ul>
                  ) : null}
                  <div className="fact-card-bottom">
                    <span>
                      <Check size={12} />
                      User confirmed
                    </span>
                    {f.tags.filter(Boolean).map((t) => (
                      <span className="tag" key={t}>
                        {t}
                      </span>
                    ))}
                    <span className="fact-source" title={f.source}>
                      {f.source}
                    </span>
                  </div>
                </div>
                <div className="fact-actions">
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Edit ${f.label}`}
                    onClick={() => setEditing({ id: f.id, version: f.version, data: f })}
                  >
                    <Pencil size={15} />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Delete ${f.label}`}
                    onClick={async () => {
                      try {
                        await api('delete', { kind: 'fact', id: f.id, version: f.version });
                        await refresh();
                        notify('Fact removed. Saved document revisions are preserved.');
                      } catch (e) {
                        notify(errorText(e), true);
                      }
                    }}
                  >
                    <Trash2 size={15} />
                  </Button>
                </div>
              </article>
            ))}
          </div>
          {!facts.length ? (
            <div className="library-empty">
              <Empty
                icon={Library}
                title={state.facts.length ? 'No matching experience' : 'The good stuff starts here'}
                description="Import your existing CV, or add work, projects, and skills yourself. You’ll review every fact before it’s used."
              >
                <div className="inline-actions">
                  <Button variant="primary" onClick={() => input.current?.click()}>
                    <Upload size={16} />
                    Import your CV
                  </Button>
                  <Button
                    onClick={() =>
                      setEditing({
                        data: factSchema.parse({ category: 'employment', label: 'New experience' }),
                      })
                    }
                  >
                    Add manually
                  </Button>
                </div>
              </Empty>
              <div className="supported-files">
                PDF · DOCX · TXT · Markdown <span>Originals always preserved</span>
              </div>
            </div>
          ) : null}
        </>
      ) : null}
      {tab === 'Profile & voice' ? (
        <div className="profile-editor">
          <div className="section-intro">
            <h2>The essentials</h2>
            <p>
              Keep contact details current. Personal details such as your birth date are left out.
            </p>
          </div>
          <ProfileFields value={profile} onChange={(v) => setProfile({ ...profile, ...v })} />
          <div className="profile-photo">
            <div>
              {profile.photoAssetId ? (
                <img src={fileUrl('asset', profile.photoAssetId)} alt="Your profile photograph" />
              ) : (
                <UserRound size={28} />
              )}
            </div>
            <section>
              <strong>Optional photograph</strong>
              <p>Off by default. Choose to include it when styling an application.</p>
              <Button size="sm" onClick={() => photo.current?.click()}>
                Choose photo
              </Button>
              {profile.photoAssetId ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setProfile({ ...profile, photoAssetId: '' })}
                >
                  Remove
                </Button>
              ) : null}
              <input
                hidden
                ref={photo}
                type="file"
                accept="image/png,image/jpeg"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  try {
                    const asset = await upload<Entity<'asset'>>(file, 'photo');
                    await refresh();
                    setProfile((p) => ({ ...p, photoAssetId: asset.id }));
                    notify('Photo saved.');
                  } catch (e) {
                    notify(errorText(e), true);
                  }
                }}
              />
            </section>
          </div>
          <div className="section-intro">
            <h2>Sound like yourself</h2>
            <p>Add a short writing sample or notes about your preferred voice.</p>
          </div>
          <Field label="Writing samples and preferences">
            <Textarea
              rows={6}
              value={profile.writingSamples}
              onChange={(e) => setProfile({ ...profile, writingSamples: e.target.value })}
              placeholder="Paste something you wrote, or describe your preferred tone…"
            />
          </Field>
          <div className="settings-save">
            <Button
              variant="primary"
              busy={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await api('save', {
                    kind: 'profile',
                    version: state.profile.version,
                    data: { ...profile, links: profile.links.filter(Boolean) },
                  });
                  await refresh();
                  notify(
                    'Profile saved. Existing applications keep their saved details until regenerated.',
                  );
                } catch (e) {
                  notify(errorText(e), true);
                } finally {
                  setBusy(false);
                }
              }}
            >
              Save profile
              <Check size={16} />
            </Button>
          </div>
        </div>
      ) : null}
      {tab === 'Imports' ? (
        <div>
          {state.imports.map((item) => (
            <div className="import-row" key={item.id}>
              <FileText size={22} />
              <div>
                <strong>{item.filename}</strong>
                <span>
                  {item.proposals.length} proposed facts ·{' '}
                  {new Date(item.createdAt).toLocaleDateString()}
                </span>
              </div>
              <Badge tone={item.status === 'reviewed' ? 'green' : 'blue'}>
                {item.status === 'reviewed' ? 'Confirmed' : 'Needs review'}
              </Badge>
              <Button variant="ghost" size="icon" asChild>
                <a
                  href={fileUrl('asset', item.assetId)}
                  aria-label={`Download original ${item.filename}`}
                >
                  <Download size={16} />
                </a>
              </Button>
              {item.status === 'pending' ? (
                <Button size="sm" onClick={() => setReviewId(item.id)}>
                  Review
                  <ArrowRight size={15} />
                </Button>
              ) : null}
            </div>
          ))}
          {!state.imports.length ? (
            <Empty
              icon={Upload}
              title="Your originals, safely kept"
              description="Imported CVs will appear here alongside the facts you extracted from them."
            >
              <Button onClick={() => input.current?.click()}>Import a CV</Button>
            </Empty>
          ) : null}
        </div>
      ) : null}
      <Modal
        open={!!editing}
        onOpenChange={(v) => {
          if (!v) setEditing(undefined);
        }}
        title={editing?.id ? 'Edit experience' : 'Add to your career library'}
        description="Write what you know to be true. You can tailor the wording later."
        wide
      >
        {editing ? (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                await api('save', {
                  kind: 'fact',
                  id: editing.id,
                  version: editing.version,
                  data: {
                    ...editing.data,
                    skills: editing.data.skills.filter(Boolean),
                    bullets: editing.data.bullets.filter(Boolean),
                  },
                });
                await refresh();
                setEditing(undefined);
                notify('Experience saved to your library.');
              } catch (e) {
                notify(errorText(e), true);
              } finally {
                setBusy(false);
              }
            }}
          >
            <FactFields
              value={editing.data}
              onChange={(data) => setEditing({ ...editing, data })}
            />
            <div className="modal-footer">
              <Button type="button" variant="ghost" onClick={() => setEditing(undefined)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" busy={busy}>
                Save experience
                <Check size={16} />
              </Button>
            </div>
          </form>
        ) : null}
      </Modal>
      {reviewId && state.imports.find((i) => i.id === reviewId) ? (
        <ImportReview
          state={state}
          refresh={refresh}
          notify={notify}
          item={state.imports.find((i) => i.id === reviewId)!}
          onClose={() => setReviewId(undefined)}
        />
      ) : null}
    </div>
  );
}
export function ImportReview({
  state,
  refresh,
  notify,
  item,
  onClose,
}: ScreenProps & { item: Entity<'import'>; onClose: () => void }) {
  const [draft, setDraft] = useState(item);
  const [resolutions, setResolutions] = useState<Record<string, string>>({});
  const [includeProfile, setIncludeProfile] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function analyze() {
    setBusy(true);
    setError('');
    try {
      const saved = await api<Entity<'import'>>('save', {
        kind: 'import',
        id: draft.id,
        version: draft.version,
        data: draft,
      });
      setDraft(saved);
      const analyzed = await api<Entity<'import'>>('import.analyze', { id: draft.id });
      setDraft(analyzed);
      await refresh();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  function mergeProfile() {
    const result = { ...state.profile };
    for (const key of ['name', 'headline', 'email', 'phone', 'location', 'writingSamples'] as const)
      if (draft.profile[key]) result[key] = draft.profile[key];
    if (draft.profile.links.length) result.links = draft.profile.links;
    return result;
  }
  return (
    <Modal
      open
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
      title="Review your imported CV"
      description={item.filename}
      wide
    >
      <div className="form-stack">
        {draft.warnings.map((w) => (
          <div key={w} className="notice">
            {w}
          </div>
        ))}
        <details open={!draft.proposals.length}>
          <summary>Extracted document text</summary>
          <Textarea
            aria-label="Extracted document text"
            rows={8}
            value={draft.text}
            onChange={(e) => setDraft({ ...draft, text: e.target.value })}
          />
          <div className="inline-actions">
            <Button onClick={analyze} busy={busy}>
              <Sparkles size={15} />
              Extract facts with {state.settings.provider === 'codex' ? 'Codex' : 'OpenRouter'}
            </Button>
            <Button variant="ghost" asChild>
              <a href={fileUrl('asset', item.assetId)}>
                <Download size={15} />
                Original file
              </a>
            </Button>
          </div>
        </details>
        <div className="proposal-heading">
          <h3>{draft.proposals.length} proposed facts</h3>
          <Button
            size="sm"
            onClick={() =>
              setDraft({
                ...draft,
                proposals: [
                  ...draft.proposals,
                  factSchema.parse({
                    category: 'employment',
                    label: 'New experience',
                    confirmed: false,
                  }),
                ],
              })
            }
          >
            <Plus size={14} />
            Add manually
          </Button>
        </div>
        {draft.proposals.map((proposal, index) => (
          <details key={index} className="proposal-card">
            <summary>
              <span>
                <Badge>{proposal.category}</Badge>
                <strong>{proposal.label}</strong>
                <small>{proposal.organization}</small>
              </span>
              {draft.conflicts.some((c) => c.proposalIndex === index) ? (
                <Badge tone="amber">Resolve conflict</Badge>
              ) : (
                <span>Edit details</span>
              )}
            </summary>
            <FactFields
              value={proposal}
              onChange={(value) =>
                setDraft({
                  ...draft,
                  proposals: draft.proposals.map((p, i) => (i === index ? value : p)),
                })
              }
            />
            {draft.conflicts
              .filter((c) => c.proposalIndex === index)
              .map((c) => (
                <div className="notice" key={c.existingId}>
                  {c.reason}
                  <br />
                  Existing: {state.facts.find((f) => f.id === c.existingId)?.label} ·{' '}
                  {state.facts.find((f) => f.id === c.existingId)?.startDate} –{' '}
                  {state.facts.find((f) => f.id === c.existingId)?.endDate}
                </div>
              ))}
            <Field label="Import action">
              <Select
                value={resolutions[index] || ''}
                onChange={(e) => setResolutions({ ...resolutions, [index]: e.target.value })}
              >
                <option value="">
                  {draft.conflicts.some((c) => c.proposalIndex === index)
                    ? 'Choose a resolution'
                    : 'Add this fact'}
                </option>
                <option value="add">Add as a separate fact</option>
                <option value="skip">Skip this proposal</option>
                {draft.conflicts
                  .filter((c) => c.proposalIndex === index)
                  .map((c) => (
                    <option key={c.existingId} value={c.existingId}>
                      Replace existing fact: {state.facts.find((f) => f.id === c.existingId)?.label}
                    </option>
                  ))}
              </Select>
            </Field>
          </details>
        ))}
        <details>
          <summary>Profile details from this CV</summary>
          <ProfileFields
            value={draft.profile}
            onChange={(profile) => setDraft({ ...draft, profile })}
          />
        </details>
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={includeProfile}
            onChange={(e) => setIncludeProfile(e.target.checked)}
          />
          Use non-empty imported profile details (review them above)
        </label>
        {error ? (
          <p className="error-text" role="alert">
            {error}
          </p>
        ) : null}
        <div className="modal-footer">
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
          <Button
            onClick={async () => {
              setBusy(true);
              try {
                setDraft(
                  await api('save', {
                    kind: 'import',
                    id: draft.id,
                    version: draft.version,
                    data: draft,
                  }),
                );
                await refresh();
                notify('Import review saved.');
              } catch (e) {
                setError(errorText(e));
              } finally {
                setBusy(false);
              }
            }}
            busy={busy}
          >
            Save progress
          </Button>
          <Button
            variant="primary"
            disabled={!draft.proposals.length}
            busy={busy}
            onClick={async () => {
              setBusy(true);
              setError('');
              try {
                await api('import.confirm', {
                  id: draft.id,
                  version: draft.version,
                  proposals: draft.proposals,
                  resolutions,
                  profile: includeProfile ? mergeProfile() : undefined,
                });
                await refresh();
                onClose();
                notify('Confirmed facts added to your career library.');
              } catch (e) {
                setError(errorText(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            Confirm selected facts
            <Check size={16} />
          </Button>
        </div>
      </div>
    </Modal>
  );
}
const baseIcons: Record<string, typeof Sparkles> = {
  ai: Sparkles,
  cybersecurity: Shield,
  'full-stack': Code2,
};
export function BaseScreen({ state, refresh, notify }: ScreenProps) {
  const [editing, setEditing] = useState<{ id?: string; version?: number; data: Data<'base'> }>();
  const [busy, setBusy] = useState(false);
  return (
    <div className="page-content">
      <PageHeading
        eyebrow="DIFFERENT DIRECTIONS. SAME YOU."
        title="Your base CVs"
        description="A focused starting point for each kind of role."
      >
        <Button
          variant="primary"
          onClick={() =>
            setEditing({ data: baseSchema.parse({ name: 'New base', direction: 'general' }) })
          }
        >
          <Plus size={16} />
          New base CV
        </Button>
      </PageHeading>
      <div className="bases-grid">
        {state.bases.map((base) => {
          const Icon = baseIcons[base.direction] || Layers;
          const selected = state.facts.filter(
            (f) =>
              f.scope === 'career' &&
              !base.excludedFactIds.includes(f.id) &&
              (base.factIds.length
                ? base.factIds.includes(f.id)
                : !f.tags.length || f.tags.includes(base.direction)),
          );
          return (
            <article className="base-card" key={base.id}>
              <div className={cn('base-icon', `base-${base.direction}`)}>
                <Icon size={26} />
              </div>
              <div className="base-card-top">
                <Badge>{base.direction}</Badge>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Duplicate ${base.name}`}
                  onClick={async () => {
                    try {
                      await api('base.duplicate', { id: base.id });
                      await refresh();
                      notify('Base duplicated.');
                    } catch (e) {
                      notify(errorText(e), true);
                    }
                  }}
                >
                  <Copy size={16} />
                </Button>
              </div>
              <h2>{base.name}</h2>
              <p>{base.emphasis || 'Your experience, with a different focus.'}</p>
              <div className="base-contents">
                <span>
                  <Library size={14} />
                  {selected.filter((f) => f.confirmed).length} confirmed facts
                </span>
                <span>
                  <FileText size={14} />
                  {base.sectionOrder.length} section types
                </span>
              </div>
              {selected.some((f) => !f.confirmed) ? (
                <Badge tone="amber">
                  {selected.filter((f) => !f.confirmed).length} awaiting confirmation
                </Badge>
              ) : null}
              <div className="base-card-footer">
                <Button
                  onClick={() => setEditing({ id: base.id, version: base.version, data: base })}
                >
                  Edit base
                  <ArrowRight size={15} />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Delete base ${base.name}`}
                  onClick={async () => {
                    try {
                      await api('delete', { kind: 'base', id: base.id, version: base.version });
                      await refresh();
                    } catch (e) {
                      notify(errorText(e), true);
                    }
                  }}
                >
                  <Trash2 size={15} />
                </Button>
              </div>
            </article>
          );
        })}
      </div>
      <div className="notice">
        <Layers size={18} />
        <span>
          Bases choose content and emphasis. Pick a visual template when you’re ready to export.
          Existing application versions keep their original content.
        </span>
      </div>
      <Modal
        open={!!editing}
        onOpenChange={(v) => {
          if (!v) setEditing(undefined);
        }}
        title="Shape your starting point"
        description="Choose the experience, order, and emphasis for this direction."
        wide
      >
        {editing ? (
          <form
            className="form-stack"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                await api('save', {
                  kind: 'base',
                  id: editing.id,
                  version: editing.version,
                  data: editing.data,
                });
                await refresh();
                setEditing(undefined);
                notify('Base CV saved.');
              } catch (e) {
                notify(errorText(e), true);
              } finally {
                setBusy(false);
              }
            }}
          >
            <div className="form-grid">
              <Field label="Base name">
                <Input
                  value={editing.data.name}
                  onChange={(e) =>
                    setEditing({ ...editing, data: { ...editing.data, name: e.target.value } })
                  }
                  required
                />
              </Field>
              <Field label="Direction tag">
                <Input
                  value={editing.data.direction}
                  onChange={(e) =>
                    setEditing({ ...editing, data: { ...editing.data, direction: e.target.value } })
                  }
                />
              </Field>
            </div>
            <Field label="Headline">
              <Input
                value={editing.data.headline}
                onChange={(e) =>
                  setEditing({ ...editing, data: { ...editing.data, headline: e.target.value } })
                }
                placeholder="Uses your profile headline when blank"
              />
            </Field>
            <Field label="Base summary">
              <Textarea
                rows={3}
                value={editing.data.summary}
                onChange={(e) =>
                  setEditing({ ...editing, data: { ...editing.data, summary: e.target.value } })
                }
              />
            </Field>
            <Field label="What to emphasize">
              <Textarea
                rows={2}
                value={editing.data.emphasis}
                onChange={(e) =>
                  setEditing({ ...editing, data: { ...editing.data, emphasis: e.target.value } })
                }
              />
            </Field>
            <div className="field">
              <span>Section order</span>
              <div className="reorder-list">
                {editing.data.sectionOrder.map((c, i) => (
                  <div key={c}>
                    <span>{sectionTitles[c]}</span>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label={`Move ${sectionTitles[c]} up`}
                      disabled={i === 0}
                      onClick={() => {
                        const order = [...editing.data.sectionOrder];
                        [order[i - 1], order[i]] = [order[i], order[i - 1]];
                        setEditing({ ...editing, data: { ...editing.data, sectionOrder: order } });
                      }}
                    >
                      <ArrowUp size={14} />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label={`Move ${sectionTitles[c]} down`}
                      disabled={i === editing.data.sectionOrder.length - 1}
                      onClick={() => {
                        const order = [...editing.data.sectionOrder];
                        [order[i + 1], order[i]] = [order[i], order[i + 1]];
                        setEditing({ ...editing, data: { ...editing.data, sectionOrder: order } });
                      }}
                    >
                      <ArrowDown size={14} />
                    </Button>
                  </div>
                ))}
              </div>
            </div>
            <Field
              label="Select specific facts"
              hint="Without an explicit selection, use shared facts and facts matching this direction. Excluded facts are always omitted."
            >
              <div className="fact-selector">
                {state.facts
                  .filter((f) => f.scope === 'career')
                  .map((f) => (
                    <div key={f.id}>
                      <label className="checkbox-label">
                        <input
                          type="checkbox"
                          checked={editing.data.factIds.includes(f.id)}
                          onChange={(e) =>
                            setEditing({
                              ...editing,
                              data: {
                                ...editing.data,
                                factIds: e.target.checked
                                  ? [...editing.data.factIds, f.id]
                                  : editing.data.factIds.filter((id) => id !== f.id),
                              },
                            })
                          }
                        />
                        <span>
                          {f.label}
                          <small>
                            {f.organization}
                            {!f.confirmed ? ' · Awaiting confirmation' : ''}
                          </small>
                        </span>
                      </label>
                      <label className="checkbox-label small">
                        <input
                          type="checkbox"
                          checked={editing.data.excludedFactIds.includes(f.id)}
                          onChange={(e) =>
                            setEditing({
                              ...editing,
                              data: {
                                ...editing.data,
                                excludedFactIds: e.target.checked
                                  ? [...editing.data.excludedFactIds, f.id]
                                  : editing.data.excludedFactIds.filter((id) => id !== f.id),
                              },
                            })
                          }
                        />
                        Exclude
                      </label>
                    </div>
                  ))}
              </div>
            </Field>
            <details>
              <summary>Preferred wording by fact</summary>
              <div className="form-stack">
                {state.facts
                  .filter((f) => f.scope === 'career')
                  .map((f) => (
                    <Field key={f.id} label={f.label}>
                      <Textarea
                        rows={2}
                        value={editing.data.preferredWording[f.id] || ''}
                        onChange={(e) =>
                          setEditing({
                            ...editing,
                            data: {
                              ...editing.data,
                              preferredWording: {
                                ...editing.data.preferredWording,
                                [f.id]: e.target.value,
                              },
                            },
                          })
                        }
                        placeholder={f.description || 'Optional wording for this base'}
                      />
                    </Field>
                  ))}
              </div>
            </details>
            <div className="modal-footer">
              <Button variant="ghost" type="button" onClick={() => setEditing(undefined)}>
                Cancel
              </Button>
              <Button variant="primary" type="submit" busy={busy}>
                Save base CV
                <Check size={16} />
              </Button>
            </div>
          </form>
        ) : null}
      </Modal>
    </div>
  );
}
