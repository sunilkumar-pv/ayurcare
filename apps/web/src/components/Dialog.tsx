import { type ReactNode, useEffect, useRef } from "react";

type Props = {
  title: string;
  onClose: () => void;
  /** For long forms with fields side by side. */
  wide?: boolean;
  children: ReactNode;
};

/** Modal dialog. Render it to open it. */
export function Dialog({ title, onClose, wide = false, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-labelledby="dialog-title"
      className={`m-auto w-full rounded-xl bg-white p-6 text-stone-800 shadow-lg backdrop:bg-black/40 ${wide ? "max-w-3xl" : "max-w-md"}`}
    >
      <h2 id="dialog-title" className="text-xl font-semibold">
        {title}
      </h2>
      {children}
    </dialog>
  );
}

type ActionsProps = {
  onCancel: () => void;
  busy: boolean;
  label: string;
  busyLabel: string;
  danger?: boolean;
  /** Without it, the main button submits the surrounding form. */
  onConfirm?: () => void;
};

export function DialogActions(props: ActionsProps) {
  const { onCancel, busy, label, busyLabel, danger = false, onConfirm } = props;
  const color = danger ? "bg-red-700 hover:bg-red-800" : "bg-emerald-800 hover:bg-emerald-900";
  return (
    <div className="flex justify-end gap-3 pt-2">
      <button
        type="button"
        onClick={onCancel}
        className="rounded-md border border-stone-300 px-4 py-2 font-medium hover:bg-stone-100"
      >
        Cancel
      </button>
      <button
        type={onConfirm ? "button" : "submit"}
        onClick={onConfirm}
        disabled={busy}
        className={`rounded-md px-4 py-2 font-medium text-white disabled:opacity-60 ${color}`}
      >
        {busy ? busyLabel : label}
      </button>
    </div>
  );
}
