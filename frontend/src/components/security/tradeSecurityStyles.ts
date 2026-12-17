export const inputClass =
  "h-11 w-full rounded-xl border border-terminal-border-strong bg-terminal-panel px-3 pr-11 text-sm font-medium text-ink outline-hidden focus:border-brand focus:ring-2 focus:ring-brand/15";

export function validTradePasswordLength(password: string): boolean {
  const characters = Array.from(password).length;
  return (
    characters >= 8 &&
    characters <= 128 &&
    new TextEncoder().encode(password).length <= 512
  );
}
