import { state } from '@/core/service';
import { checkRequest, failure } from '@/server/http';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export async function GET(request: Request) {
  try {
    checkRequest(request);
    const query = new URL(request.url).searchParams;
    return Response.json(
      {
        data: state({
          applicationId: query.get('applicationId') || undefined,
          library: query.get('view') === 'library',
        }),
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    return failure(error);
  }
}
