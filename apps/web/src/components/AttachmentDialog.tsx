import { type SubmitEvent, useState } from "react";
import {
  ATTACHMENT_MAX_BYTES,
  ATTACHMENT_MIME_TYPES,
  attachmentResponseSchema,
  type Visit,
} from "@ayurcare/shared";
import { apiErrorMessage, apiUpload } from "../lib/api.ts";
import { attachmentCategoryLabels } from "../lib/clinical.ts";
import { Dialog, DialogActions } from "./Dialog.tsx";
import { FormError } from "./FormError.tsx";
import { LabelOptions } from "./LabelOptions.tsx";
import { SelectField } from "./SelectField.tsx";
import { TextField } from "./TextField.tsx";

type Props = {
  patientId: string;
  /** The visit the file belongs to, if any. */
  visit?: Visit;
  onClose: () => void;
  onSaved: () => void;
};

export function AttachmentDialog({ patientId, visit, onClose, onSaved }: Props) {
  const [file, setFile] = useState<File>();
  const [category, setCategory] = useState("");
  const [errors, setErrors] = useState<{ file?: string; category?: string; root?: string }>({});
  const [busy, setBusy] = useState(false);

  async function upload() {
    const fileError = !file
      ? "Choose a file"
      : file.size > ATTACHMENT_MAX_BYTES
        ? "The file is larger than 10 MB"
        : undefined;
    const categoryError = category ? undefined : "Choose a category";
    setErrors({ file: fileError, category: categoryError });
    if (!file || fileError || categoryError) return;

    const form = new FormData();
    form.set("category", category);
    if (visit) form.set("visitId", visit.id);
    form.set("file", file);
    setBusy(true);
    try {
      await apiUpload(`/patients/${patientId}/attachments`, form, attachmentResponseSchema);
      onSaved();
    } catch (err) {
      setErrors({ root: apiErrorMessage(err) });
      setBusy(false);
    }
  }

  function onSubmit(event: SubmitEvent) {
    event.preventDefault();
    void upload();
  }

  return (
    <Dialog title="Upload file" onClose={onClose}>
      {visit && <p className="mt-1 text-sm text-stone-600">For visit {visit.visitCode}</p>}
      <form noValidate onSubmit={onSubmit} className="mt-6 space-y-4">
        <TextField
          name="file"
          label="File (PDF, JPG or PNG, up to 10 MB)"
          type="file"
          accept={ATTACHMENT_MIME_TYPES.join(",")}
          onChange={(event) => setFile(event.target.files?.[0])}
          error={errors.file}
        />
        <SelectField
          name="category"
          label="Category"
          value={category}
          onChange={(event) => setCategory(event.target.value)}
          error={errors.category}
        >
          <LabelOptions labels={attachmentCategoryLabels} empty="Choose a category" />
        </SelectField>
        <FormError message={errors.root} />
        <DialogActions onCancel={onClose} busy={busy} label="Upload" busyLabel="Uploading…" />
      </form>
    </Dialog>
  );
}
