const buttonClass =
  "rounded-md border border-stone-300 bg-white px-3 py-1.5 font-medium hover:bg-stone-100 disabled:opacity-60";

type Props = {
  meta: { page: number; pageSize: number; total: number };
  page: number;
  /** What is listed, for example ["user", "users"]. */
  noun: [singular: string, plural: string];
  busy: boolean;
  onChange: (page: number) => void;
};

/** Total count, with previous and next buttons when there is more than one page. */
export function Pager({ meta, page, noun, busy, onChange }: Props) {
  const pageCount = Math.max(1, Math.ceil(meta.total / meta.pageSize));
  return (
    <div className="mt-4 flex items-center justify-between text-sm text-stone-600">
      <span>
        {meta.total} {meta.total === 1 ? noun[0] : noun[1]}
      </span>
      {(pageCount > 1 || page > 1) && (
        <div className="flex items-center gap-3">
          <button
            type="button"
            className={buttonClass}
            disabled={busy || page <= 1}
            onClick={() => onChange(page - 1)}
          >
            Previous
          </button>
          <span>
            Page {page} of {pageCount}
          </span>
          <button
            type="button"
            className={buttonClass}
            disabled={busy || page >= pageCount}
            onClick={() => onChange(page + 1)}
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
