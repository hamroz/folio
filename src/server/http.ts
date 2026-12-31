import { AppError } from '@/core/store';
import { ZodError } from 'zod';
export function checkRequest(request: Request, maxBytes = 16_000_000) {
  const url = new URL(request.url);
  const host = request.headers.get('host') || url.host;
  if (!/^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(host))
    throw new AppError('Local requests only.', 403);
  const origin = request.headers.get('origin');
  if (origin && origin !== `http://${host}` && origin !== `https://${host}`)
    throw new AppError('Request origin is not allowed.', 403);
  if (request.method !== 'GET' && request.headers.get('x-folio-client') !== '1')
    throw new AppError('Missing local client header.', 403);
  if (Number(request.headers.get('content-length') || 0) > maxBytes)
    throw new AppError('Request is too large.', 413);
}
export function failure(error: unknown) {
  const message =
    error instanceof ZodError
      ? error.issues
          .map((i) => `${i.path.join('.')}: ${i.message}`)
          .slice(0, 4)
          .join('; ')
      : error instanceof Error
        ? error.message
        : 'Something went wrong.';
  return Response.json(
    { error: message, code: error instanceof AppError ? error.code : 'ERROR' },
    { status: error instanceof AppError ? error.status : error instanceof ZodError ? 400 : 500 },
  );
}
