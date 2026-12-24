import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  History,
  KeyRound,
  type LucideIcon,
  MonitorSmartphone,
  Pencil,
  Trash2,
  UserCheck,
  UserPlus,
  UserX,
} from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { Link } from "react-router";
import {
  Role,
  type UserListItem,
  userListResponseSchema,
  userResponseSchema,
} from "@ayurcare/shared";
import { ConfirmDialog } from "../components/ConfirmDialog.tsx";
import { LoadError } from "../components/LoadError.tsx";
import { Pager } from "../components/Pager.tsx";
import { SessionsDialog } from "../components/SessionsDialog.tsx";
import { Button } from "../components/ui/button.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "../components/ui/tooltip.tsx";
import { UserDialog } from "../components/UserDialog.tsx";
import { apiDelete, apiGet, apiPost } from "../lib/api.ts";

const PAGE_SIZE = 20;
const filterClass = "rounded-md border border-stone-300 bg-white px-3 py-2 text-sm";

type Action = "deactivate" | "activate" | "reset-password" | "delete";
type RowDialog = "edit" | "sessions" | Action;
type OpenDialog = { type: "add" } | { type: RowDialog; user: UserListItem };

const icons: Record<RowDialog, LucideIcon> = {
  edit: Pencil,
  sessions: MonitorSmartphone,
  "reset-password": KeyRound,
  deactivate: UserX,
  activate: UserCheck,
  delete: Trash2,
};

/** Texts of the confirmation dialogs, and the message shown afterwards. */
const actions: Record<Action, { title: string; label: string; text: string; done: string }> = {
  deactivate: {
    title: "Deactivate user",
    label: "Deactivate",
    text: "is signed out now and can't sign in until reactivated.",
    done: "Deactivated",
  },
  activate: {
    title: "Activate user",
    label: "Activate",
    text: "can sign in again.",
    done: "Activated",
  },
  "reset-password": {
    title: "Reset password",
    label: "Reset password",
    text: "is signed out now, gets the default password and must change it at the next sign-in.",
    done: "Reset the password of",
  },
  delete: {
    title: "Delete user",
    label: "Delete",
    text: "is signed out now and disappears from this list. This can't be undone here.",
    done: "Deleted",
  },
};

export function UsersPage() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState({ q: "", role: "", status: "" });
  const [dialog, setDialog] = useState<OpenDialog>();
  const [message, setMessage] = useState("");

  function changeFilters(change: Partial<typeof filters>) {
    setFilters((current) => ({ ...current, ...change }));
    setPage(1);
  }

  // Search once typing pauses, not on every key.
  useEffect(() => {
    if (search === filters.q) return;
    const timer = setTimeout(() => changeFilters({ q: search }), 300);
    return () => clearTimeout(timer);
  }, [search, filters.q]);

  const { data, error, isPlaceholderData, refetch } = useQuery({
    queryKey: ["users", page, filters],
    queryFn: ({ signal }) => {
      const query = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
      for (const [name, value] of Object.entries(filters)) if (value) query.set(name, value);
      return apiGet(`/users?${query}`, userListResponseSchema, signal);
    },
    placeholderData: keepPreviousData,
  });

  function open(next: OpenDialog) {
    setMessage("");
    setDialog(next);
  }

  function finish(text: string) {
    void queryClient.invalidateQueries({ queryKey: ["users"] });
    setMessage(text);
    setDialog(undefined);
  }

  async function run(action: Action, user: UserListItem) {
    if (action === "delete") await apiDelete(`/users/${user.id}`);
    else await apiPost(`/users/${user.id}/${action}`, {}, userResponseSchema);
    finish(`${actions[action].done} ${user.name}.`);
  }

  function renderDialog(current: OpenDialog) {
    const onClose = () => setDialog(undefined);
    if (current.type === "add") {
      return (
        <UserDialog
          onClose={onClose}
          onSaved={(user) => finish(`Created ${user.name} (${user.role}).`)}
        />
      );
    }
    const { type, user } = current;
    if (type === "edit") {
      return (
        <UserDialog
          user={user}
          onClose={onClose}
          onSaved={(saved) => finish(`Saved ${saved.name}.`)}
        />
      );
    }
    if (type === "sessions") {
      return (
        <SessionsDialog
          user={user}
          onClose={onClose}
          onEnded={() => finish(`Signed ${user.name} out everywhere.`)}
        />
      );
    }
    const { title, label, text } = actions[type];
    return (
      <ConfirmDialog
        title={title}
        label={label}
        danger={type === "delete" || type === "deactivate"}
        onClose={onClose}
        onConfirm={() => run(type, user)}
      >
        <strong>{user.name}</strong> ({user.email}) {text}
      </ConfirmDialog>
    );
  }

  return (
    <>
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">Users</h1>
        <button
          type="button"
          onClick={() => open({ type: "add" })}
          className="inline-flex shrink-0 items-center gap-2 rounded-md bg-emerald-800 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-900"
        >
          <UserPlus className="size-4" aria-hidden="true" />
          Add user
        </button>
      </div>
      <div className="mt-6 flex flex-wrap gap-3">
        <input
          type="search"
          aria-label="Search by name or email"
          placeholder="Search by name or email"
          maxLength={100}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className={`${filterClass} w-full sm:w-72`}
        />
        <select
          aria-label="Role"
          value={filters.role}
          onChange={(event) => changeFilters({ role: event.target.value })}
          className={filterClass}
        >
          <option value="">All roles</option>
          <option value={Role.ADMIN}>Admin</option>
          <option value={Role.DOCTOR}>Doctor</option>
          <option value={Role.STAFF}>Staff</option>
          <option value={Role.PATIENT}>Patient</option>
        </select>
        <select
          aria-label="Status"
          value={filters.status}
          onChange={(event) => changeFilters({ status: event.target.value })}
          className={filterClass}
        >
          <option value="">Any status</option>
          <option value="active">Active</option>
          <option value="deactivated">Deactivated</option>
        </select>
      </div>
      <p role="status" className="mt-4 text-sm text-emerald-800 empty:hidden">
        {message}
      </p>
      {dialog && renderDialog(dialog)}
      {error ? (
        <LoadError error={error} onRetry={() => void refetch()} />
      ) : !data ? (
        <p className="mt-6 text-sm text-stone-600">Loading…</p>
      ) : (
        <>
          <div className="mt-4 overflow-x-auto rounded-xl border border-stone-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-stone-200 text-stone-600">
                <tr>
                  {["Name", "Email", "Phone", "Role", "Status", "Actions"].map((heading) => (
                    <th key={heading} scope="col" className="px-4 py-3 font-medium">
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {data.data.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-center text-stone-600">
                      No users found.
                    </td>
                  </tr>
                )}
                {data.data.map((user) => (
                  <tr key={user.id}>
                    <td className="px-4 py-3 font-medium">{user.name}</td>
                    <td className="px-4 py-3">{user.email}</td>
                    <td className="px-4 py-3 whitespace-nowrap">{user.phone ?? "—"}</td>
                    <td className="px-4 py-3 capitalize">{user.role ?? "None"}</td>
                    <td
                      className={`px-4 py-3 ${user.active ? "text-emerald-800" : "text-red-700"}`}
                    >
                      {user.active ? "Active" : "Deactivated"}
                    </td>
                    <td className="px-4 py-3">
                      <RowActions user={user} onOpen={open} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager
            meta={data.meta}
            page={page}
            noun={["user", "users"]}
            busy={isPlaceholderData}
            onChange={setPage}
          />
        </>
      )}
    </>
  );
}

function RowActions(props: { user: UserListItem; onOpen: (dialog: OpenDialog) => void }) {
  const { user, onOpen } = props;
  const types: RowDialog[] = user.isSystem
    ? ["edit", "sessions"]
    : ["edit", "sessions", "reset-password", user.active ? "deactivate" : "activate", "delete"];
  return (
    <div className="flex gap-1">
      {types.map((type) => {
        const Icon = icons[type];
        const label =
          type === "edit" ? "Edit" : type === "sessions" ? "Sessions" : actions[type].label;
        return (
          <IconAction key={type} label={label} danger={type === "delete"}>
            <button
              type="button"
              aria-label={`${label}: ${user.name}`}
              onClick={() => onOpen({ type, user })}
            >
              <Icon aria-hidden="true" />
            </button>
          </IconAction>
        );
      })}
      <IconAction label="Activity">
        <Link to={`/audit-log?userId=${user.id}`} aria-label={`Activity: ${user.name}`}>
          <History aria-hidden="true" />
        </Link>
      </IconAction>
    </div>
  );
}

/** Styles a button or link as an icon, and shows its label on hover and keyboard focus. */
function IconAction(props: { label: string; danger?: boolean; children: ReactNode }) {
  const { label, danger = false, children } = props;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          asChild
          variant="ghost"
          size="icon"
          className={
            danger
              ? "text-red-700 hover:bg-red-50 hover:text-red-800"
              : "text-emerald-800 hover:bg-emerald-50 hover:text-emerald-900"
          }
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
