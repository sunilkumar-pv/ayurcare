import type { ApiError } from "@ayurcare/shared";

export class ApiRequestError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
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
      body?.error?.details,
    );
  }
  return schema.parse(res.status === 204 ? undefined : await res.json());
}

/** The server's message for a rejected request, otherwise a general one. */
export function apiErrorMessage(err: unknown) {
  return err instanceof ApiRequestError
    ? err.message
    : "Unable to reach the server. Please try again.";
}

export function apiGet<T>(path: string, schema: Schema<T>, signal?: AbortSignal) {
  return request(path, schema, { signal });
}

function send<T>(method: string, path: string, body: unknown, schema: Schema<T>) {
  return request(path, schema, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function apiPost<T>(path: string, body: unknown, schema: Schema<T>) {
  return send("POST", path, body, schema);
}

export function apiPostCsv<T>(path: string, file: ArrayBuffer, schema: Schema<T>) {
  const headers = { "content-type": "text/csv" };
  return request(path, schema, { method: "POST", headers, body: file });
}

/** Sends a form with a file. The browser sets the content type, which includes the boundary. */
export function apiUpload<T>(path: string, form: FormData, schema: Schema<T>) {
  return request(path, schema, { method: "POST", body: form });
}

export function apiPatch<T>(path: string, body: unknown, schema: Schema<T>) {
  return send("PATCH", path, body, schema);
}

export function apiPut<T>(path: string, body: unknown, schema: Schema<T>) {
  return send("PUT", path, body, schema);
}

export async function apiDelete(path: string): Promise<void> {
  await request(path, { parse: () => undefined }, { method: "DELETE" });
}
