"use client";

import { cn } from "@/utils/cn";

export function FieldRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid min-h-[36px] grid-cols-[1fr_auto] items-center gap-4">
      <div className="min-w-0 text-[14px] font-medium leading-5 text-ink-muted">
        {label}
      </div>
      {children}
    </div>
  );
}

export function CheckboxRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex min-h-[32px] cursor-pointer items-center gap-2 text-[14px] font-medium text-ink-muted">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="h-[18px] w-[18px] rounded-sm border-terminal-border-strong accent-brand"
      />
      <span className="min-w-0">{label}</span>
    </label>
  );
}

export function SelectControl({
  value,
  options,
  onChange,
  className,
}: {
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
  className?: string;
}) {
  return (
    <select
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className={cn(
        "h-[34px] min-w-[100px] shrink-0 rounded-md border border-terminal-border-strong bg-terminal-raised px-2 text-[14px] text-ink outline-hidden transition-colors focus:border-brand focus:ring-1 focus:ring-brand",
        className,
      )}
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}
