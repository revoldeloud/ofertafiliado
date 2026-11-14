export class ApiError extends Error {
  constructor(public code: string, public status: number) { super(code); }
}
/** Mesma origem; o Worker do frontend repassa /v1/* à API por service binding. */
export async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { method, credentials: 'same-origin', headers: { 'x-requested-with': 'ofertafiliado', ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
  } catch { throw new ApiError('NETWORK', 0); }
  let data: any = null;
  try { data = await res.json(); } catch { /* corpo vazio */ }
  if (!res.ok) throw new ApiError(String(data?.code ?? 'SERVER_ERROR'), res.status);
  return data as T;
}
