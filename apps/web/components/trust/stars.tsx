"use client";

import { useId } from "react";

const STAR = "M10 1.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8L10 14.9l-5.2 2.7 1-5.8L1.6 7.7l5.8-.8z";

/** Read-only 1–5 stars (screen readers hear "4 out of 5"). */
export function Stars({ value, size = 16, label }: { value: number; size?: number; label?: string }) {
  return (
    <span aria-label={`${label ? `${label}: ` : ""}${value} out of 5`} className="inline-flex items-center gap-0.5" role="img">
      {[1, 2, 3, 4, 5].map((n) => (
        <svg aria-hidden height={size} key={n} viewBox="0 0 20 20" width={size}>
          <path d={STAR} fill={n <= value ? "#F2A65A" : "#E6E6E6"} />
        </svg>
      ))}
    </span>
  );
}

/** 1–5 star picker: radio buttons underneath, so it works with the keyboard (arrow keys) and screen readers. */
export function StarInput({ value, onChange, label }: { value: number; onChange: (value: number) => void; label: string }) {
  const name = useId();
  const words = ["Poor", "Fair", "Good", "Very good", "Excellent"];
  return (
    <fieldset>
      <legend className="text-sm font-bold text-brand-text">{label}</legend>
      <div className="mt-2 flex items-center gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <label className="cursor-pointer rounded-md p-0.5 focus-within:ring-2 focus-within:ring-brand-blue-border" key={n} title={words[n - 1]}>
            <input checked={value === n} className="sr-only" name={name} onChange={() => onChange(n)} type="radio" value={n} />
            <svg aria-hidden height={30} viewBox="0 0 20 20" width={30}>
              <path d={STAR} fill={n <= value ? "#F2A65A" : "#E6E6E6"} />
            </svg>
            <span className="sr-only">
              {n} star{n === 1 ? "" : "s"}: {words[n - 1]}
            </span>
          </label>
        ))}
        <span className="ml-2 text-xs font-semibold text-brand-text-muted">{value ? words[value - 1] : "Choose 1 to 5 stars"}</span>
      </div>
    </fieldset>
  );
}
