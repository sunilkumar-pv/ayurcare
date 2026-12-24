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

/** Fetches from /api/v1 and checks the response against a schema from @ayurcare/shared. */
export async function apiGet<T>(
  path: string,
  schema: { parse: (value: unknown) => T },
  signal?: AbortSignal,
): Promise<T> {
  const res = await fetch(`/api/v1${path}`, { signal });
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
