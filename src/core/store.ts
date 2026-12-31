import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { sqliteTable, text, integer, primaryKey } from 'drizzle-orm/sqlite-core';
import { and, eq, desc, sql } from 'drizzle-orm';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { schemas, type Kind, type Data, type Entity } from './models';

export class AppError extends Error {
  constructor(
    message: string,
    public status = 400,
    public code = 'INVALID_INPUT',
  ) {
    super(message);
  }
}
export const records = sqliteTable(
  'records',
  {
    kind: text('kind').notNull(),
    id: text('id').notNull(),
    version: integer('version').notNull(),
    data: text('data').notNull(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.kind, t.id] })],
);
export function dataDir() {
  return path.resolve(
    process.env.CV_BUILDER_DATA_DIR ||
      path.join(
        homedir(),
        process.platform === 'darwin' ? 'Library/Application Support/Folio' : '.local/share/folio',
      ),
  );
}
let active: { dir: string; sqlite: Database.Database; db: ReturnType<typeof drizzle> } | undefined;
export function connection() {
  const dir = dataDir();
  if (active?.dir === dir) return active;
  active?.sqlite.close();
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  for (const name of ['originals', 'exports', 'scratch'])
    mkdirSync(path.join(dir, name), { recursive: true, mode: 0o700 });
  const sqlite = new Database(path.join(dir, 'folio.sqlite'));
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('busy_timeout = 5000');
  sqlite.pragma('foreign_keys = ON');
  sqlite.exec(`CREATE TABLE IF NOT EXISTS records (kind TEXT NOT NULL,id TEXT NOT NULL,version INTEGER NOT NULL,data TEXT NOT NULL,created_at TEXT NOT NULL,updated_at TEXT NOT NULL,PRIMARY KEY(kind,id));
  CREATE INDEX IF NOT EXISTS records_kind_updated ON records(kind,updated_at);
  CREATE INDEX IF NOT EXISTS records_application ON records(kind,json_extract(data,'$.applicationId'));
  CREATE TABLE IF NOT EXISTS worker_lock (id INTEGER PRIMARY KEY CHECK(id=1),pid INTEGER NOT NULL,heartbeat INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS migrations (version INTEGER PRIMARY KEY); INSERT OR IGNORE INTO migrations VALUES(1);`);
  active = { dir, sqlite, db: drizzle(sqlite) };
  return active;
}
export function closeStore() {
  active?.sqlite.close();
  active = undefined;
}
function entity<K extends Kind>(row: typeof records.$inferSelect): Entity<K> {
  return {
    ...JSON.parse(row.data),
    id: row.id,
    version: row.version,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
export function list<K extends Kind>(kind: K): Entity<K>[] {
  return connection()
    .db.select()
    .from(records)
    .where(eq(records.kind, kind))
    .orderBy(desc(records.updatedAt))
    .all()
    .map(entity<K>);
}
export function get<K extends Kind>(kind: K, id: string): Entity<K> {
  const row = connection()
    .db.select()
    .from(records)
    .where(and(eq(records.kind, kind), eq(records.id, id)))
    .get();
  if (!row) throw new AppError(`${kind} not found: ${id}`, 404, 'NOT_FOUND');
  return entity<K>(row);
}
export function listForApplication<K extends Kind>(kind: K, applicationId: string): Entity<K>[] {
  return connection()
    .db.select()
    .from(records)
    .where(
      and(
        eq(records.kind, kind),
        sql`json_extract(${records.data}, '$.applicationId') = ${applicationId}`,
      ),
    )
    .orderBy(desc(records.updatedAt))
    .all()
    .map(entity<K>);
}
export function maybe<K extends Kind>(kind: K, id: string): Entity<K> | undefined {
  try {
    return get(kind, id);
  } catch (e) {
    if (e instanceof AppError && e.status === 404) return undefined;
    throw e;
  }
}
export function create<K extends Kind>(
  kind: K,
  input: unknown,
  id = randomUUID() as string,
): Entity<K> {
  const data = schemas[kind].parse(input);
  const now = new Date().toISOString();
  connection()
    .db.insert(records)
    .values({ kind, id, version: 1, data: JSON.stringify(data), createdAt: now, updatedAt: now })
    .run();
  return get(kind, id);
}
export function update<K extends Kind>(
  kind: K,
  id: string,
  input: unknown,
  expectedVersion: number,
): Entity<K> {
  if (kind === 'revision' || kind === 'export' || kind === 'review')
    throw new AppError('Saved revisions, reviews, and exports are immutable.');
  const data = schemas[kind].parse(input);
  const result = connection()
    .db.update(records)
    .set({
      data: JSON.stringify(data),
      version: expectedVersion + 1,
      updatedAt: new Date().toISOString(),
    })
    .where(and(eq(records.kind, kind), eq(records.id, id), eq(records.version, expectedVersion)))
    .run();
  if (!result.changes)
    throw new AppError(
      'This item changed elsewhere. Reload before saving.',
      409,
      'VERSION_CONFLICT',
    );
  return get(kind, id);
}
export function transaction<T>(fn: () => T): T {
  return connection().sqlite.transaction(fn)();
}
export function remove(kind: Kind, id: string) {
  connection()
    .db.delete(records)
    .where(and(eq(records.kind, kind), eq(records.id, id)))
    .run();
}
export function initialize() {
  transaction(() => {
    if (!maybe('profile', 'me')) create('profile', {}, 'me');
    const firstRun = !maybe('settings', 'local');
    if (firstRun) create('settings', {}, 'local');
    for (const [id, name, direction, emphasis] of [
      ['ai', 'AI', 'ai', 'Machine learning, AI products, data, and evaluation'],
      [
        'cybersecurity',
        'Cybersecurity',
        'cybersecurity',
        'Security engineering, risk, infrastructure, and incident response',
      ],
      [
        'full-stack',
        'Full-stack',
        'full-stack',
        'End-to-end products, frontend, backend, and delivery',
      ],
    ]) {
      if (firstRun && !maybe('base', id)) create('base', { name, direction, emphasis }, id);
    }
  });
}
export function assetPath(relativePath: string) {
  const root = dataDir();
  const absolute = path.resolve(root, relativePath);
  if (!absolute.startsWith(root + path.sep)) throw new AppError('Invalid file path');
  return absolute;
}
export function serializable<K extends Kind>(kind: K, value: Entity<K>): Data<K> {
  return schemas[kind].parse(value) as Data<K>;
}
