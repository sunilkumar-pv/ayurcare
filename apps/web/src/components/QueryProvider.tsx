import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { ApiRequestError } from "../lib/api.ts";

/** Give it `key={userId}`, so one user's cached data is never shown to the next. */
export function QueryProvider({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            // Retrying a rejected request (4xx) won't help.
            retry: (failures, error) =>
              failures < 2 && !(error instanceof ApiRequestError && error.status < 500),
          },
        },
      }),
  );
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
