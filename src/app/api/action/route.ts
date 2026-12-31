import { dispatch } from '@/core/service';
import { checkRequest, failure } from '@/server/http';
export const runtime = 'nodejs';
export async function POST(request: Request) {
  try {
    checkRequest(request);
    const body = await request.json();
    return Response.json({ data: await dispatch(body.action, body.payload) });
  } catch (error) {
    return failure(error);
  }
}
