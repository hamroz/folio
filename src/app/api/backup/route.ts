import { backup } from '@/core/backup';
import { initialize } from '@/core/store';
import { checkRequest, failure } from '@/server/http';
export const runtime = 'nodejs';
export async function GET(request: Request) {
  try {
    checkRequest(request);
    initialize();
    return new Response(new Uint8Array(await backup()), {
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="Folio_Backup_${new Date().toISOString().slice(0, 10)}.zip"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    return failure(error);
  }
}
