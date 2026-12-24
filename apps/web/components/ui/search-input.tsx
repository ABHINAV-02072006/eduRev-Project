"use client";

import { IconSearch, IconX } from "@/components/ui/icons";

/** Search box for lists: magnifier icon, a clear (×) button, and Esc clears. See lib/search.ts for matching. */
export function SearchInput({
  value,
  onChange,
  placeholder,
  label,
  className = "",
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  /** Accessible name (screen readers). */
  label: string;
  className?: string;
}) {
  return (
    <div className={`relative w-full max-w-md ${className}`}>
      <IconSearch aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-brand-text-muted" size={16} />
      <input
        aria-label={label}
        className="w-full rounded-xl border border-brand-border bg-white py-2 pl-9 pr-9 text-sm text-brand-text outline-none placeholder:text-brand-text-muted focus:border-brand-blue focus:ring-2 focus:ring-brand-blue-border"
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && value) {
            e.stopPropagation();
            onChange("");
          }
        }}
        placeholder={placeholder}
        enterKeyHint="search"
        type="text"
        value={value}
      />
      {value && (
        <button
          aria-label="Clear search"
          className="absolute right-2 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-full text-brand-text-muted hover:bg-brand-border/60 hover:text-brand-text"
          onClick={() => onChange("")}
          type="button"
        >
          <IconX size={14} />
        </button>
      )}
    </div>
  );
}
