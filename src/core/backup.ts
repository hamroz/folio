import JSZip from 'jszip';
import { readFile, readdir, writeFile, mkdir, copyFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { connection, dataDir, AppError, transaction } from './store';
import { schemas, type Kind } from './models';
import { workerStatus } from './queue';

export async function backup() {
  const zip = new JSZip();
  const rows = connection().sqlite.prepare('SELECT * FROM records ORDER BY kind,id').all();
  zip.file(
    'manifest.json',
    JSON.stringify(
      { format: 'folio-backup', version: 1, createdAt: new Date().toISOString(), records: rows },
      null,
      2,
    ),
  );
  async function visit(relative: string) {
    for (const entry of await readdir(path.join(dataDir(), relative), { withFileTypes: true })) {
      const file = path.join(relative, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) await visit(file);
      else zip.file(file, await readFile(path.join(dataDir(), file)));
    }
  }
  await visit('originals');
  await visit('exports');
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
export async function restore(buffer: Buffer) {
  if (workerStatus().running) throw new AppError('Stop the worker before restoring a backup.');
  const zip = await JSZip.loadAsync(buffer);
  const file = zip.file('manifest.json');
  if (!file) throw new AppError('Not a Folio backup.');
  const manifest = JSON.parse(await file.async('string'));
  if (
    manifest.format !== 'folio-backup' ||
    manifest.version !== 1 ||
    !Array.isArray(manifest.records)
  )
    throw new AppError('Unsupported backup format.');
  let size = 0;
  const assets: { name: string; buffer: Buffer }[] = [];
  for (const [name, item] of Object.entries(zip.files)) {
    if (item.dir || name === 'manifest.json') continue;
    if (
      !/^(originals|exports)\//.test(name) ||
      name.split('/').some((p) => p === '..') ||
      path.isAbsolute(name) ||
      (item as unknown as { unsafeOriginalName?: string }).unsafeOriginalName?.includes('..')
    )
      throw new AppError('Backup contains unsafe file paths.');
    const bytes = await item.async('nodebuffer');
    size += bytes.length;
    if (size > 250_000_000) throw new AppError('Backup exceeds 250 MB.');
    assets.push({ name, buffer: bytes });
  }
  for (const row of manifest.records) {
    if (!(row.kind in schemas) || typeof row.id !== 'string' || !Number.isInteger(row.version))
      throw new AppError('Backup records are invalid.');
    schemas[row.kind as Kind].parse(JSON.parse(row.data));
  }
  const safety = await backup();
  await writeFile(path.join(dataDir(), `before-restore-${Date.now()}.zip`), safety, {
    mode: 0o600,
  });
  // Copy immutable assets before replacing records. An interrupted restore never deletes originals.
  for (const asset of assets) {
    const destination = path.join(dataDir(), asset.name);
    await mkdir(path.dirname(destination), { recursive: true });
    await writeFile(destination, asset.buffer, { mode: 0o600 });
  }
  transaction(() => {
    const db = connection().sqlite;
    db.prepare('DELETE FROM records').run();
    const insert = db.prepare(
      'INSERT INTO records (kind,id,version,data,created_at,updated_at) VALUES(?,?,?,?,?,?)',
    );
    for (const row of manifest.records)
      insert.run(row.kind, row.id, row.version, row.data, row.created_at, row.updated_at);
    db.prepare('DELETE FROM worker_lock').run();
  });
  return { restored: manifest.records.length, files: assets.length };
}
