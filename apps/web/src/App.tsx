import { useEffect, useState } from "react";
import { healthResponseSchema, type HealthResponse } from "@ayurcare/shared";

type State =
  | { kind: "loading" }
  | { kind: "ok"; data: HealthResponse }
  | { kind: "error"; message: string };

export function App() {
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/v1/health", { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        setState({ kind: "ok", data: healthResponseSchema.parse(await res.json()) });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setState({ kind: "error", message: err instanceof Error ? err.message : String(err) });
      });
    return () => controller.abort();
  }, []);

  return (
    <main className="min-h-screen grid place-items-center bg-stone-50 text-stone-800">
      <div className="rounded-xl border border-stone-200 bg-white p-8 shadow-sm">
        <h1 className="text-2xl font-semibold text-emerald-800">AyurCare</h1>
        <p className="mt-2 text-sm text-stone-600">
          API status:{" "}
          {state.kind === "loading" && <span>checking…</span>}
          {state.kind === "ok" && <span className="font-medium text-emerald-700">{state.data.status}</span>}
          {state.kind === "error" && <span className="font-medium text-red-700">unreachable ({state.message})</span>}
        </p>
      </div>
    </main>
  );
}
