import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { type UserListItem, userSessionsResponseSchema } from "@ayurcare/shared";
import { apiDelete, apiErrorMessage, apiGet } from "../lib/api.ts";
import { authClient } from "../lib/auth-client.ts";
import { formatTime } from "../lib/format.ts";
import { Dialog, DialogActions } from "./Dialog.tsx";
import { LoadError } from "./LoadError.tsx";

type Props = { user: UserListItem; onClose: () => void; onEnded: () => void };

/** Where a user is signed in, with a button to sign them out everywhere. */
export function SessionsDialog({ user, onClose, onEnded }: Props) {
  const { data: session, refetch: refetchSession } = authClient.useSession();
  const isSelf = session?.user.id === user.id;
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string>();
  const { data, error, refetch } = useQuery({
    queryKey: ["users", user.id, "sessions"],
    queryFn: ({ signal }) =>
      apiGet(`/users/${user.id}/sessions`, userSessionsResponseSchema, signal),
  });

  async function endAll() {
    setBusy(true);
    setFailure(undefined);
    try {
      await apiDelete(`/users/${user.id}/sessions`);
      onEnded();
      // Notices that we are signed out too, which opens the login page.
      if (isSelf) void refetchSession();
    } catch (err) {
      setFailure(apiErrorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Dialog title={`Sessions of ${user.name}`} onClose={onClose}>
      {error ? (
        <LoadError error={error} onRetry={() => void refetch()} />
      ) : !data ? (
        <p className="mt-4 text-sm text-stone-600">Loading…</p>
      ) : data.data.length === 0 ? (
        <p className="mt-4 text-sm text-stone-600">Not signed in anywhere.</p>
      ) : (
        <div className="mt-4 space-y-4">
          <ul className="max-h-80 divide-y divide-stone-100 overflow-y-auto text-sm">
            {data.data.map((item) => (
              <li key={item.id} className="py-2">
                <div className="font-medium">{describeBrowser(item.userAgent)}</div>
                <div className="text-stone-600">
                  Signed in {formatTime(item.createdAt)} · Last active{" "}
                  {formatTime(item.lastActiveAt)}
                </div>
                <div className="text-stone-600">IP address: {item.ipAddress || "unknown"}</div>
              </li>
            ))}
          </ul>
          {isSelf && (
            <p className="text-sm text-stone-600">
              This is your own account, so you will be signed out here too.
            </p>
          )}
          {failure && (
            <p role="alert" className="text-sm text-red-700">
              {failure}
            </p>
          )}
          <DialogActions
            onCancel={onClose}
            onConfirm={() => void endAll()}
            busy={busy}
            label="Sign out everywhere"
            busyLabel="Please wait…"
            danger
          />
        </div>
      )}
    </Dialog>
  );
}

/** For example "Chrome on Windows". The order matters: Edge also calls itself Chrome. */
function describeBrowser(userAgent: string | null) {
  const find = (names: [pattern: string, name: string][]) =>
    names.find(([pattern]) => userAgent?.includes(pattern))?.[1];
  const browser = find([
    ["Edg", "Edge"],
    ["Firefox", "Firefox"],
    ["Chrome", "Chrome"],
    ["Safari", "Safari"],
  ]);
  const system = find([
    ["Windows", "Windows"],
    ["Android", "Android"],
    ["iPhone", "iPhone"],
    ["iPad", "iPad"],
    ["Mac OS", "Mac"],
    ["Linux", "Linux"],
  ]);
  return browser && system ? `${browser} on ${system}` : "Unknown device";
}
