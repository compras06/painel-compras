"use client";

import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";

export function Button({
  variant = "secondary",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost" | "danger" }) {
  const styles = {
    primary: "bg-[var(--accent)] text-[#04130d] hover:bg-[var(--accent-hover)] border-transparent",
    secondary: "bg-[var(--surface-2)] text-[var(--text)] border-[var(--border)] hover:border-[var(--faint)]",
    ghost: "bg-transparent text-[var(--muted)] border-transparent hover:bg-[var(--surface-2)] hover:text-[var(--text)]",
    danger: "bg-[var(--surface)] text-[var(--rose)] border-[var(--rose-border)] hover:bg-[var(--rose-bg)]",
  }[variant];
  return (
    <button
      type="button"
      className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-md border px-3 text-[14px] font-medium transition-colors disabled:opacity-50 ${styles} ${className}`}
      {...props}
    />
  );
}

export function Badge({
  tone = "neutral",
  children,
}: {
  tone?: "neutral" | "ok" | "warn" | "danger" | "info";
  children: ReactNode;
}) {
  const styles = {
    neutral: "bg-[var(--surface-2)] text-[var(--text)]",
    ok: "bg-[var(--ok-bg)] text-[var(--ok)]",
    warn: "bg-[var(--amber-bg)] text-[var(--amber)]",
    danger: "bg-[var(--rose-bg)] text-[var(--rose)]",
    info: "bg-[var(--blue-bg)] text-[var(--blue)]",
  }[tone];
  return <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-[13px] font-medium ${styles}`}>{children}</span>;
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (value: T) => void;
  options: { id: T; label: string; count?: number }[];
}) {
  return (
    <div className="inline-flex max-w-full overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-0.5">
      {options.map((option) => {
        const active = option.id === value;
        return (
          <button
            key={option.id}
            type="button"
            onClick={() => onChange(option.id)}
            className={`min-h-10 shrink-0 whitespace-nowrap rounded-md px-3 text-[14px] font-medium ${
              active ? "bg-[var(--surface)] text-[var(--text)] shadow-sm" : "text-[var(--muted)] hover:text-[var(--text)]"
            }`}
          >
            {option.label}
            {option.count != null ? <span className="ml-1.5 tabular-nums text-[var(--faint)]">{option.count}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

export function Menu({
  label = "Mais ações",
  children,
}: {
  label?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function onDoc(event: MouseEvent) {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);
  return (
    <div className="relative" ref={ref}>
      <Button variant="ghost" aria-label={label} aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        ⋯
      </Button>
      {open ? (
        <div className="absolute right-0 z-20 mt-1 min-w-44 rounded-lg border border-[var(--border)] bg-[var(--surface)] py-1 shadow-lg">
          <div onClick={() => setOpen(false)}>{children}</div>
        </div>
      ) : null}
    </div>
  );
}

export function MenuItem({ children, onClick, danger }: { children: ReactNode; onClick: () => void; danger?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`block min-h-10 w-full px-3 py-2 text-left text-[14px] hover:bg-[var(--surface-2)] ${danger ? "text-[var(--rose)]" : "text-[var(--text)]"}`}
    >
      {children}
    </button>
  );
}

export function Empty({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="rounded-lg border border-dashed border-[var(--border)] px-4 py-10 text-center">
      <p className="text-[15px] font-medium">{title}</p>
      <p className="mt-1 text-[14px] text-[var(--muted)]">{detail}</p>
    </div>
  );
}

export function CompanyDot({ name }: { name: string }) {
  const lower = name.toLowerCase();
  const color = lower.includes("allservice") ? "var(--allservice)" : lower.includes("robótica") || lower.includes("robotica") ? "var(--robotica)" : "var(--muted)";
  return <span aria-hidden className="inline-block h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: color }} />;
}

export function companyTone(name: string): string {
  const lower = name.toLowerCase();
  if (lower.includes("allservice")) return "var(--allservice)";
  if (lower.includes("robótica") || lower.includes("robotica")) return "var(--robotica)";
  return "var(--border)";
}
