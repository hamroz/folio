import { readFile } from 'node:fs/promises';
import { get, assetPath, initialize, AppError } from '@/core/store';
import { checkRequest, failure } from '@/server/http';
export const runtime = 'nodejs';
export async function GET(
  request: Request,
  { params }: { params: Promise<{ kind: string; id: string }> },
) {
  try {
    checkRequest(request);
    initialize();
    const { kind, id } = await params;
    if (kind !== 'asset' && kind !== 'export') throw new AppError('File not found.', 404);
    const file = get(kind, id);
    const buffer = await readFile(assetPath(file.relativePath));
    const mime =
      kind === 'asset'
        ? 'mime' in file
          ? String(file.mime)
          : 'application/octet-stream'
        : file.filename.endsWith('.pdf')
          ? 'application/pdf'
          : file.filename.endsWith('.zip')
            ? 'application/zip'
            : file.filename.endsWith('.docx')
              ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
              : 'text/plain';
    // PDFs open inline only when asked (the tracker's read-only viewer).
    const inline =
      mime === 'image/png' ||
      mime === 'image/jpeg' ||
      (mime === 'application/pdf' && new URL(request.url).searchParams.has('inline'));
    return new Response(new Uint8Array(buffer), {
      headers: {
        'Content-Type': mime,
        'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (error) {
    return failure(error);
  }
}
