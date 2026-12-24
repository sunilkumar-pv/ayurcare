import type { ApiError } from "@ayurcare/shared";

export class ApiRequestError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ApiRequestError";
  }
}

type Schema<T> = { parse: (value: unknown) => T };

/** Calls /api/v1 and checks the response against a schema from @ayurcare/shared. */
async function request<T>(path: string, schema: Schema<T>, init: RequestInit): Promise<T> {
  const res = await fetch(`/api/v1${path}`, init);
  if (!res.ok) {
    // A proxy or gateway error may not be JSON.
    const body = (await res.json().catch(() => null)) as Partial<ApiError> | null;
    throw new ApiRequestError(
      res.status,
      body?.error?.code ?? "UNKNOWN",
      body?.error?.message ?? "Something went wrong",
    );
  }
  return schema.parse(await res.json());
}

export function apiGet<T>(path: string, schema: Schema<T>, signal?: AbortSignal) {
  return request(path, schema, { signal });
}

export function apiPost<T>(path: string, body: unknown, schema: Schema<T>) {
  return request(path, schema, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}
