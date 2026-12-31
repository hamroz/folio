'use client';
import React, { useCallback, useEffect, useState } from 'react';
import { ExternalLink, FileText, History, Inbox, Send, MessagesSquare, Trophy } from 'lucide-react';
import { Button, Modal, Select, Textarea, Empty } from './ui';
import { PdfPreview } from './pdf-preview';
import { api, errorText, fileUrl } from './api';
import { statuses } from '@/core/models';
import type { TrackerRow } from '@/core/tracker';
import { PageHeading, StatusBadge, type ScreenProps } from './workspace';

type Status = (typeof statuses)[number];
const sent: Status[] = ['Applied', 'No response', 'Interview', 'Offer', 'Rejected', 'Withdrawn'];
const views: [string, Status[]][] = [
  ['Active', ['Ready', 'Applied', 'Interview', 'Offer']],
  ['To send', ['Draft', 'Ready']],
  ['Waiting', ['Applied']],
  ['Interviews', ['Interview']],
  ['Offers', ['Offer']],
  ['Closed', ['Rejected', 'No response', 'Withdrawn']],
  ['All', [...statuses]],
];
// After three weeks without a reply, suggest closing the application.
const staleDays = 21;

const day = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const daysSince = (iso: string) => Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);

export function TrackerScreen({ refresh, notify }: ScreenProps) {
  const [rows, setRows] = useState<TrackerRow[] | null>(null);
  const [view, setView] = useState('Active');
  const [open, setOpen] = useState<string[]>([]);
  const [viewer, setViewer] = useState<{ title: string; id: string } | null>(null);

  const load = useCallback(async () => {
    try {
      setRows(await api<TrackerRow[]>('tracker'));
    } catch (e) {
      notify(errorText(e), true);
    }
  }, [notify]);
  useEffect(() => {
    load();
  }, [load]);

  async function setStatus(row: TrackerRow, status: Status) {
    try {
      await api('application.status', { id: row.id, status });
      notify(`${row.company || row.title}: ${status}`);
      await Promise.all([load(), refresh()]);
    } catch (e) {
      notify(errorText(e), true);
    }
  }
  async function saveNotes(row: TrackerRow, notes: string) {
    if (notes === row.notes) return;
    try {
      await api('application.notes', { id: row.id, notes });
      await load();
    } catch (e) {
      notify(errorText(e), true);
    }
  }

  const all = rows || [];
  const count = (list: Status[]) => all.filter((r) => list.includes(r.status)).length;
  const sentCount = count(sent);
  const replied = count(['Interview', 'Offer', 'Rejected']);
  const shown = all.filter((r) =>
    (views.find(([name]) => name === view)?.[1] || []).includes(r.status),
  );

  return (
    <div className="page-content">
      <PageHeading
        eyebrow="APPLICATION TRACKER"
        title="Tracker"
        description="Where you applied, exactly what you sent, and what came back."
      />
      <div className="stats-grid tracker-stats">
        {[
          {
            label: 'Sent',
            value: sentCount,
            icon: Send,
            note: `${count(['Draft', 'Ready'])} prepared, not sent yet`,
          },
          { label: 'Waiting', value: count(['Applied']), icon: Inbox, note: 'No reply yet' },
          {
            label: 'Interviews',
            value: count(['Interview']),
            icon: MessagesSquare,
            note: 'In conversation',
          },
          {
            label: 'Offers',
            value: count(['Offer']),
            icon: Trophy,
            note: sentCount
              ? `${Math.round((replied / sentCount) * 100)}% response rate`
              : 'Response rate appears once you apply',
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
      <div className="list-toolbar">
        <div className="tabs">
          {views.map(([name, list]) => (
            <button
              key={name}
              onClick={() => setView(name)}
              className={view === name ? 'selected' : ''}
            >
              {name}
              <span>{count(list)}</span>
            </button>
          ))}
        </div>
      </div>
      {rows && !shown.length ? (
        <Empty
          icon={Inbox}
          title="Nothing here yet"
          description="Applications appear here as soon as /apply prepares them. Change a status and it is saved for Claude too."
        />
      ) : (
        <div className="application-table tracker-table">
          <div className="table-head tracker-row">
            <span>OPPORTUNITY</span>
            <span>APPLIED</span>
            <span>STATUS</span>
            <span>DOCUMENTS</span>
            <span />
          </div>
          {shown.map((row) => {
            const age = row.appliedAt ? daysSince(row.appliedAt) : 0;
            const stale = row.status === 'Applied' && age >= staleDays;
            const expanded = open.includes(row.id);
            return (
              <div key={row.id} className="tracker-item">
                <div className="tracker-row">
                  <div className="opportunity">
                    <span className="company-avatar">
                      {(row.company || row.title).slice(0, 2).toUpperCase()}
                    </span>
                    <div>
                      <strong>{row.title}</strong>
                      <span>{[row.company, row.location].filter(Boolean).join(' · ')}</span>
                    </div>
                  </div>
                  <div className="tracker-when">
                    {row.appliedAt ? (
                      <>
                        {day(row.appliedAt)}
                        <small>
                          {age === 0 ? 'today' : `${age} day${age === 1 ? '' : 's'} ago`}
                        </small>
                      </>
                    ) : (
                      <small>Not sent yet</small>
                    )}
                  </div>
                  <div className="tracker-status">
                    <Select
                      aria-label={`Status for ${row.company || row.title}`}
                      value={row.status}
                      onChange={(e) => setStatus(row, e.target.value as Status)}
                    >
                      {statuses.map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </Select>
                    {stale ? (
                      <button
                        className="tracker-stale"
                        onClick={() => setStatus(row, 'No response')}
                      >
                        No reply for {age} days · mark No response
                      </button>
                    ) : null}
                  </div>
                  <div className="tracker-docs">
                    {[
                      ['CV', row.cv],
                      ['Letter', row.letter],
                    ].map(([label, file]) =>
                      file && typeof file === 'object' ? (
                        <Button
                          key={label as string}
                          size="sm"
                          onClick={() =>
                            setViewer({
                              title: `${label} · ${row.company || row.title}`,
                              id: file.id,
                            })
                          }
                        >
                          <FileText size={14} />
                          {label as string}
                        </Button>
                      ) : null,
                    )}
                    {!row.cv && !row.letter ? <small>Not exported</small> : null}
                  </div>
                  <div className="tracker-actions">
                    {row.url ? (
                      <Button asChild size="icon" variant="ghost">
                        <a
                          href={row.url}
                          target="_blank"
                          rel="noreferrer"
                          aria-label="Open job posting"
                        >
                          <ExternalLink size={16} />
                        </a>
                      </Button>
                    ) : null}
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label="History and notes"
                      aria-expanded={expanded}
                      onClick={() =>
                        setOpen((o) =>
                          expanded ? o.filter((id) => id !== row.id) : [...o, row.id],
                        )
                      }
                    >
                      <History size={16} />
                    </Button>
                  </div>
                </div>
                {expanded ? (
                  <div className="tracker-detail">
                    <ol className="tracker-history">
                      <li>
                        <span>{day(row.createdAt)}</span> Prepared
                      </li>
                      {row.history.map((h) => (
                        <li key={h.at}>
                          <span>{day(h.at)}</span> <StatusBadge status={h.status} />
                        </li>
                      ))}
                    </ol>
                    <label className="field">
                      <span>Notes</span>
                      <Textarea
                        defaultValue={row.notes}
                        placeholder="Recruiter name, interview dates, what they asked…"
                        onBlur={(e) => saveNotes(row, e.target.value)}
                      />
                    </label>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
      <Modal
        open={!!viewer}
        onOpenChange={(v) => !v && setViewer(null)}
        title={viewer?.title || ''}
        description="The exact file exported for this application. Read-only."
        wide
      >
        {viewer ? (
          <>
            <div className="tracker-pdf">
              <PdfPreview
                revisionId={viewer.id}
                document="cv"
                saving={false}
                sourceUrl={fileUrl('export', viewer.id)}
              />
            </div>
            <a
              className="tracker-open"
              href={`${fileUrl('export', viewer.id)}?inline=1`}
              target="_blank"
              rel="noreferrer"
            >
              Open in a new tab
            </a>
          </>
        ) : null}
      </Modal>
    </div>
  );
}
