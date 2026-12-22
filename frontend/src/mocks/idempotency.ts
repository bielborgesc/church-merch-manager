import { HttpResponse, type JsonBodyType, type PathParams } from 'msw';

// Mirrors the contract's Idempotency-Key: a resend with the same key gets the first
// answer back instead of saving twice. Only successes are remembered.
const results = new Map<string, { status: number; body: JsonBodyType }>();

type ResolverInfo = { request: Request; params: PathParams };

export function idempotent(resolver: (info: ResolverInfo) => Promise<Response>) {
  return async (info: ResolverInfo): Promise<Response> => {
    const key = info.request.headers.get('Idempotency-Key');
    const saved = key ? results.get(key) : undefined;
    if (saved) return HttpResponse.json(saved.body, { status: saved.status });
    const response = await resolver(info);
    if (key && response.ok) results.set(key, { status: response.status, body: (await response.clone().json()) as JsonBodyType });
    return response;
  };
}
