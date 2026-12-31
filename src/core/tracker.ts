import { get, list, update, assetPath, transaction } from './store';
import { statuses, type Entity } from './models';

export type Status = (typeof statuses)[number];
// Statuses that mean the application has actually been sent.
export const sentStatuses: Status[] = [
  'Applied',
  'No response',
  'Interview',
  'Offer',
  'Rejected',
  'Withdrawn',
];

// Appends a history entry only when the status actually changes, so the
// tracker can show when an application was sent and when it last moved.
export function withStatus(previous: Entity<'application'>, status: Status) {
  const history = previous.statusHistory || [];
  return previous.status === status
    ? history
    : [...history, { status, at: new Date().toISOString() }];
}

/** Local calendar date (YYYY-MM-DD) of an ISO timestamp, in this process's time zone. */
export function localDay(iso: string | Date = new Date()) {
  return new Date(iso).toLocaleDateString('en-CA');
}

/**
 * How many applications were sent on a local calendar day: distinct
 * applications with an `Applied` transition that day. Later status changes
 * (Rejected, re-Applied) don't change the count.
 */
export function sentOn(apps: Pick<Entity<'application'>, 'id' | 'statusHistory'>[], day: string) {
  return apps.filter((app) =>
    (app.statusHistory || []).some((h) => h.status === 'Applied' && localDay(h.at) === day),
  ).length;
}

/**
 * LinkedIn Easy Apply submissions on a local day: sent that day (as sentOn)
 * and the notes name the route "LinkedIn Easy Apply". Derived from the
 * tracker so a crashed run's submissions still count against the daily cap.
 */
export function linkedInSentOn(
  apps: Pick<Entity<'application'>, 'id' | 'statusHistory' | 'notes'>[],
  day: string,
) {
  return sentOn(
    apps.filter((app) => /linkedin easy apply/i.test(app.notes || '')),
    day,
  );
}

export function setApplicationStatus(id: string, status: Status) {
  return transaction(() => {
    const app = get('application', id);
    return update(
      'application',
      id,
      { ...app, status, statusHistory: withStatus(app, status) },
      app.version,
    );
  });
}

export function setApplicationNotes(id: string, notes: string) {
  return transaction(() => {
    const app = get('application', id);
    return update('application', id, { ...app, notes }, app.version);
  });
}

export function trackerRows() {
  const jobs = new Map(list('job').map((j) => [j.id, j]));
  const exports = list('export').sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return list('application')
    .map((app) => {
      const job = jobs.get(app.jobId);
      const history = app.statusHistory || [];
      // The latest export is exactly what was (or will be) sent.
      const latest = (suffix: string) => {
        const file = exports.find(
          (e) => e.applicationId === app.id && e.filename.endsWith(`_${suffix}.pdf`),
        );
        return file
          ? { id: file.id, filename: file.filename, path: assetPath(file.relativePath) }
          : null;
      };
      const appliedAt = history.find((h) => h.status === 'Applied')?.at || '';
      return {
        id: app.id,
        company: job?.company || '',
        title: job?.title || 'Untitled position',
        location: job?.location || '',
        url: job?.url || '',
        status: app.status,
        notes: app.notes,
        history,
        appliedAt,
        lastChange: history.at(-1)?.at || app.updatedAt,
        createdAt: app.createdAt,
        cv: latest('CV'),
        letter: latest('Cover_Letter'),
      };
    })
    .sort((a, b) => (b.appliedAt || b.lastChange).localeCompare(a.appliedAt || a.lastChange));
}
export type TrackerRow = ReturnType<typeof trackerRows>[number];
