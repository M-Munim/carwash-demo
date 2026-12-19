import { Star } from 'lucide-react';

/** 1–5 stars, read only. Low ratings (1–2) in red, others in amber. */
export default function Stars({ value, size = 'w-3.5 h-3.5', label }) {
  const n = Math.max(0, Math.min(5, Math.round(Number(value) || 0)));
  const color = n <= 2 ? 'text-red-500 fill-red-500' : 'text-amber-400 fill-amber-400';
  return (
    <span className="inline-flex items-center gap-0.5" role="img" aria-label={label || `${n} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} className={`${size} ${i <= n ? color : 'text-gray-300'}`} aria-hidden="true" />
      ))}
    </span>
  );
}
