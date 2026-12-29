"use client";

import { useState } from "react";

export function ExpandText({ text, limit = 280 }: { text: string; limit?: number }) {
  const [open, setOpen] = useState(false);
  const clean = text.trim();
  if (!clean) return null;
  if (clean.length <= limit || open) {
    return (
      <p className="whitespace-pre-wrap text-sm leading-6">
        {clean}
        {clean.length > limit ? (
          <button type="button" className="ml-2 text-sm text-[var(--blue)]" onClick={() => setOpen(false)}>
            ver menos
          </button>
        ) : null}
      </p>
    );
  }
  const cut = clean.slice(0, limit).replace(/\s+\S*$/, "").trim() || clean.slice(0, limit);
  return (
    <p className="whitespace-pre-wrap text-sm leading-6">
      {cut}{" "}
      <button type="button" className="text-sm text-[var(--blue)]" onClick={() => setOpen(true)}>
        ver mais
      </button>
    </p>
  );
}
