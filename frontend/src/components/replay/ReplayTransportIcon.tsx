/** Thin transport glyphs share a 28px canvas and a 1px visible outline. */
export function ReplayTransportIcon({ kind }: { kind: "select" | "play" | "pause" | "next" | "live" }) {
  return (
    <svg aria-hidden width="28" height="28" viewBox="0 0 28 28" fill="none" stroke="currentColor" strokeWidth="1" strokeLinejoin="round">
      {kind === "select" ? <><rect x="7.5" y="5.5" width="3" height="17" rx=".5" /><path d="M23 14H13m4-4-4 4 4 4" /></> : null}
      {kind === "play" ? <path d="M10 7.5 18 14 10 20.5Z" /> : null}
      {kind === "pause" ? <><path d="M10 7v14M18 7v14" /></> : null}
      {kind === "next" || kind === "live" ? <><path d="M8.5 8 15.5 14 8.5 20Z" /><path d={kind === "live" ? "M18.5 6v16M21.5 6v16" : "M20.5 6v16"} /></> : null}
    </svg>
  );
}
