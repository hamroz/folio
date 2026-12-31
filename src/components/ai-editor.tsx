'use client';
import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Check, MessageSquare, SendHorizontal, Sparkles, X } from 'lucide-react';
import { Badge, Button, Field, Input, Modal, Select, Textarea } from './ui';
import { RunProgress } from './run-progress';
import {
  boostCategories,
  type BoostSuggestion,
  type Data,
  type Entity,
  type Revision,
} from '@/core/models';

export function DocumentAssistant({
  document,
  value,
  onChange,
  onSubmit,
  busy,
  active,
  runs,
  onHistory,
}: {
  document: 'cv' | 'letter';
  value: string;
  onChange: (text: string) => void;
  onSubmit: () => Promise<void>;
  busy: boolean;
  active: boolean;
  runs: Entity<'run'>[];
  onHistory: () => void;
}) {
  const name = document === 'cv' ? 'CV' : 'cover letter';
  const history = runs
    .filter((r) => r.operation === 'edit' && (r.document || 'cv') === document)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const conversation = useRef<HTMLDivElement>(null);
  const last = history.at(-1);
  useEffect(() => {
    if (conversation.current) conversation.current.scrollTop = conversation.current.scrollHeight;
  }, [document, last?.id, last?.status]);
  const examples =
    document === 'cv'
      ? [
          'Make the summary shorter',
          'Emphasize the most relevant projects',
          'Make the bullets more specific',
        ]
      : [
          'Make the opening more direct',
          'Use a warmer, natural tone',
          'Shorten this to three paragraphs',
        ];
  return (
    <section className="ai-editor-panel" aria-label={`${name} AI editor`}>
      <div className="editor-section-heading">
        <div>
          <h2>{document === 'cv' ? 'CV assistant' : 'Cover letter assistant'}</h2>
          <p>Describe a change. AI applies it to this document and keeps a revision.</p>
        </div>
        <MessageSquare size={20} />
      </div>
      <div
        ref={conversation}
        className="ai-conversation"
        aria-label={`${name} edit history`}
        tabIndex={history.length ? 0 : undefined}
      >
        {!history.length ? (
          <div className="ai-welcome">
            <Sparkles size={19} />
            <p>What would you like to improve?</p>
            <span>The other document and your locked wording stay unchanged.</span>
          </div>
        ) : (
          history.map((run) => (
            <article className="ai-exchange" key={run.id}>
              <div className="ai-request">
                <span>
                  You ·{' '}
                  {new Date(run.createdAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
                <p>{run.instruction}</p>
              </div>
              <div className="ai-response">
                {run.status === 'completed' ? (
                  <>
                    <Check size={15} />
                    <div>
                      <strong>
                        {run.stage === 'Draft ready' ? `Updated your ${name}` : run.stage}
                      </strong>
                      <p>{run.model} · saved in revision history</p>
                      <button className="text-link" onClick={onHistory}>
                        Review changes <ArrowUpRight size={12} />
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="queue-progress">
                    <RunProgress run={run} />
                  </div>
                )}
              </div>
            </article>
          ))
        )}
      </div>
      <form
        className="ai-composer"
        onSubmit={(e) => {
          e.preventDefault();
          if (value.trim() && !busy && !active) void onSubmit();
        }}
      >
        <Field label={`Instructions for your ${name}`}>
          <Textarea
            rows={4}
            maxLength={12000}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={
              document === 'cv'
                ? 'For example: shorten the summary and move Projects above Experience.'
                : 'For example: make the opening less formal and focus on my API work.'
            }
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault();
                if (value.trim() && !busy && !active) void onSubmit();
              }
            }}
          />
        </Field>
        <div className="ai-composer-footer">
          <span>⌘ / Ctrl + Enter</span>
          <Button type="submit" variant="primary" busy={busy} disabled={active || !value.trim()}>
            <SendHorizontal size={15} />
            {`Apply to ${name}`}
          </Button>
        </div>
        {active ? (
          <p className="muted">
            An AI request is in progress. You can prepare your next instruction here.
          </p>
        ) : null}
      </form>
      {!history.length ? (
        <div className="ai-examples">
          {examples.map((text) => (
            <button key={text} onClick={() => onChange(text)}>
              {text}
            </button>
          ))}
        </div>
      ) : null}
    </section>
  );
}

export function BoostSuggestions({
  revision,
  busy,
  onResolve,
}: {
  revision: Revision;
  busy: boolean;
  onResolve: (
    suggestionId: string,
    action: 'include' | 'dismiss',
    fact?: Data<'fact'>,
    letterText?: string,
  ) => Promise<void>;
}) {
  const [editing, setEditing] = useState<BoostSuggestion>();
  const suggestions = revision.boostSuggestions || [];
  if (!suggestions.length && !editing) return null;
  const setFact = (field: keyof Data<'fact'>, value: unknown) =>
    setEditing((current) =>
      current ? { ...current, fact: { ...current.fact, [field]: value } } : current,
    );
  return (
    <section className="boost-suggestions" aria-label="Boost suggestions">
      <div className="boost-suggestions-heading">
        <Sparkles size={17} />
        <h3>Ideas to review</h3>
        <Badge tone="amber">{suggestions.length}</Badge>
      </div>
      <p>
        Optional, unverified additions from Boost. They are kept out of your documents until you
        review and add them.
      </p>
      {suggestions.map((suggestion) => (
        <article className="boost-suggestion" key={suggestion.id}>
          <div>
            <Badge tone="amber">Unverified idea</Badge>
            <Button
              size="icon"
              variant="ghost"
              aria-label={`Dismiss ${suggestion.fact.label}`}
              disabled={busy}
              onClick={() => void onResolve(suggestion.id, 'dismiss').catch(() => {})}
            >
              <X size={15} />
            </Button>
          </div>
          <h4>{suggestion.fact.label}</h4>
          <p>{suggestion.fact.description}</p>
          <p className="muted">{suggestion.rationale}</p>
          <details>
            <summary>Requirement and draft details</summary>
            <p>{suggestion.requirement}</p>
            <ul>
              {suggestion.fact.bullets.map((text, i) => (
                <li key={i}>{text}</li>
              ))}
            </ul>
            {suggestion.letterText ? <p>{suggestion.letterText}</p> : null}
          </details>
          <Button size="sm" onClick={() => setEditing(structuredClone(suggestion))}>
            Review & add
          </Button>
        </article>
      ))}
      <Modal
        open={!!editing}
        onOpenChange={(open) => {
          if (!open && !busy) setEditing(undefined);
        }}
        title="Review the proposed experience"
        description="Edit this idea to describe your experience. Confirming adds it only to this application; your bases and career library stay unchanged."
      >
        {editing ? (
          <form
            className="form-stack"
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await onResolve(editing.id, 'include', editing.fact, editing.letterText);
                setEditing(undefined);
              } catch {}
            }}
          >
            <div className="form-grid">
              <Field label="Kind of experience">
                <Select
                  value={editing.fact.category}
                  onChange={(e) => setFact('category', e.target.value)}
                >
                  {boostCategories.map((category) => (
                    <option key={category} value={category}>
                      {category[0].toUpperCase() + category.slice(1)}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Title">
                <Input
                  required
                  value={editing.fact.label}
                  onChange={(e) => setFact('label', e.target.value)}
                />
              </Field>
            </div>
            <Field label="Organization (if applicable)">
              <Input
                value={editing.fact.organization}
                onChange={(e) => setFact('organization', e.target.value)}
              />
            </Field>
            <div className="form-grid">
              <Field label="Start date">
                <Input
                  value={editing.fact.startDate}
                  onChange={(e) => setFact('startDate', e.target.value)}
                />
              </Field>
              <Field label="End date">
                <Input
                  value={editing.fact.endDate}
                  onChange={(e) => setFact('endDate', e.target.value)}
                />
              </Field>
            </div>
            <Field label="CV description">
              <Textarea
                rows={4}
                value={editing.fact.description}
                onChange={(e) => setFact('description', e.target.value)}
              />
            </Field>
            <Field label="CV bullets" hint="One per line.">
              <Textarea
                rows={4}
                value={editing.fact.bullets.join('\n')}
                onChange={(e) => setFact('bullets', e.target.value.split('\n').filter(Boolean))}
              />
            </Field>
            <Field label="Optional cover-letter paragraph">
              <Textarea
                rows={4}
                value={editing.letterText}
                onChange={(e) => setEditing({ ...editing, letterText: e.target.value })}
              />
            </Field>
            <Button type="submit" variant="primary" busy={busy}>
              Confirm & add to application
            </Button>
          </form>
        ) : null}
      </Modal>
    </section>
  );
}
