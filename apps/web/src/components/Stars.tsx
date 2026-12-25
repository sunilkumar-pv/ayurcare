import { Star } from "lucide-react";

export function Stars({ value }: { value: number }) {
  return (
    <span role="img" aria-label={`${value} out of 5 stars`} className="inline-flex gap-0.5">
      {[1, 2, 3, 4, 5].map((star) => (
        <Star key={star} aria-hidden="true" className={`size-4 ${starColor(star <= value)}`} />
      ))}
    </span>
  );
}

export const starColor = (filled: boolean) =>
  filled ? "fill-amber-400 text-amber-500" : "text-stone-300";
