/**
 * The Market X brand mark: a solid purple candle beside a taller orange-gold one,
 * on a rounded black plate.
 *
 * Kept as a live SVG rather than a bitmap so it stays sharp at every size from a
 * 16px favicon to a 512px store icon. Geometry and gradient stops mirror
 * `logo/v4-final/marketx-mark.svg` (viewBox 0 0 128 128), which is the single
 * design source of truth — edit that file and this one together.
 *
 * `bare` drops the black plate for use on an already-dark surface.
 */
export type MarketXMarkProps = {
  size?: number;
  /** "plate" = black rounded square (default), "bare" = candles only. */
  variant?: "plate" | "bare";
  className?: string;
  title?: string;
  /** Suffix for the gradient ids so several marks can coexist in one document. */
  idSuffix?: string;
};

export function MarketXMark({
  size = 28,
  variant = "plate",
  className,
  title,
  idSuffix = "",
}: MarketXMarkProps) {
  const purpleId = `mx-purple${idSuffix}`;
  const goldId = `mx-gold${idSuffix}`;
  return (
    <svg
      viewBox="0 0 128 128"
      width={size}
      height={size}
      className={className}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      {title ? <title>{title}</title> : null}
      <defs>
        {/* Lavender top-left fading into deep violet bottom-right. */}
        <linearGradient
          id={purpleId}
          x1="33.9"
          y1="53.7"
          x2="55.3"
          y2="83.7"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#9B7BF7" />
          <stop offset="1" stopColor="#6A2FD4" />
        </linearGradient>
        {/* Warm yellow at the top wick down to orange at the bottom wick. */}
        <linearGradient
          id={goldId}
          x1="78.6"
          y1="12"
          x2="78.6"
          y2="116"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#FBBF4A" />
          <stop offset="1" stopColor="#F97316" />
        </linearGradient>
      </defs>

      {variant === "plate" ? <rect width="128" height="128" rx="28" ry="28" fill="#000000" /> : null}

      {/* Gold candle, right and tall. Wicks first so the body covers their join. */}
      <g stroke={`url(#${goldId})`} strokeWidth="6" strokeLinecap="round">
        <line x1="78.6" y1="12" x2="78.6" y2="40" />
        <line x1="78.6" y1="88" x2="78.6" y2="116" />
      </g>
      <rect x="63.2" y="29.8" width="30.9" height="65.8" rx="2.8" fill={`url(#${goldId})`} />

      {/* Purple candle, left and short. */}
      <g stroke={`url(#${purpleId})`} strokeWidth="5" strokeLinecap="round">
        <line x1="44.1" y1="42.3" x2="44.1" y2="60" />
        <line x1="44.1" y1="78" x2="44.1" y2="92.3" />
      </g>
      <rect x="33.9" y="53.7" width="21.4" height="30" rx="2.6" fill={`url(#${purpleId})`} />
    </svg>
  );
}
