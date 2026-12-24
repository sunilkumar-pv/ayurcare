import { type ReactNode, useState } from "react";
import { apiErrorMessage } from "../lib/api.ts";
import { Dialog, DialogActions } from "./Dialog.tsx";

type Props = {
  title: string;
  label: string;
  danger?: boolean;
  onClose: () => void;
  /** Runs when confirmed. If it fails, the dialog stays open and shows the error. */
  onConfirm: () => Promise<void>;
  children: ReactNode;
};

export function ConfirmDialog({ title, label, danger, onClose, onConfirm, children }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function confirm() {
    setBusy(true);
    setError(undefined);
    try {
      await onConfirm();
    } catch (err) {
      setError(apiErrorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Dialog title={title} onClose={onClose}>
      <div className="mt-3 space-y-4">
        <p className="text-sm text-stone-600">{children}</p>
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        <DialogActions
          onCancel={onClose}
          onConfirm={() => void confirm()}
          busy={busy}
          label={label}
          busyLabel="Please wait…"
          danger={danger}
        />
      </div>
    </Dialog>
  );
}
