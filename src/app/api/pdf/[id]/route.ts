import { get, initialize } from '@/core/store';
import { renderPdf } from '@/core/documents';
import { checkRequest, failure } from '@/server/http';
export const runtime = 'nodejs';
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    checkRequest(request);
    initialize();
    const { id } = await params;
    const document =
      new URL(request.url).searchParams.get('document') === 'letter' ? 'letter' : 'cv';
    const result = await renderPdf(get('revision', id), document);
    return new Response(new Uint8Array(result.buffer), {
      headers: {
        'Content-Type': 'application/pdf',
        'Cache-Control': 'private, no-store',
        'X-PDF-Pages': String(result.pages),
        'X-PDF-Warnings': encodeURIComponent(JSON.stringify(result.warnings)),
      },
    });
  } catch (error) {
    return failure(error);
  }
}
