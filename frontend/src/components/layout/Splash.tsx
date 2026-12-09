import { MarketXMark } from "@/components/brand/MarketXMark";

/**
 * Deterministic loading splash. Rendered identically on the server and during
 * client hydration / dynamic-import loading, so it never causes a mismatch.
 */
export function Splash() {
  return (
    <div className="relative flex h-dvh w-screen items-center justify-center overflow-hidden bg-terminal-bg text-ink">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_42%,rgb(var(--accent-rgb)/0.14),transparent_34%)]" />
      <div className="relative flex flex-col items-center gap-5">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-brand/30 bg-brand/10 shadow-[0_0_44px_rgb(var(--accent-rgb)/0.16)]">
          <MarketXMark size={34} title="Market X" />
        </div>
        <div className="text-center">
          <div className="text-sm font-semibold tracking-[-0.01em]">Market X</div>
          <div className="mt-1 text-xs font-semibold uppercase tracking-[0.24em] text-ink-faint">Institutional workspace</div>
        </div>
        <div className="h-0.5 w-24 overflow-hidden rounded-full bg-terminal-border" aria-label="Loading terminal">
          <span className="block h-full w-1/2 animate-[splashProgress_1.1s_ease-in-out_infinite] rounded-full bg-brand" />
        </div>
      </div>
    </div>
  );
}
