interface Point { x: number; y: number }

interface Props {
  from: Point;
  to: Point;
  /** True while the cursor is over a valid target. */
  valid: boolean;
}

/** Quadratic Bézier from the source to the cursor, with an animated arrowhead. */
export function TargetingArrow({ from, to, valid }: Props) {
  const mx = (from.x + to.x) / 2;
  const cx = mx + (to.y - from.y) * 0.12;
  const cy = Math.min(from.y, to.y) - Math.min(120, Math.hypot(to.x - from.x, to.y - from.y) * 0.35);
  // direction at the end of a quadratic curve = end - control point
  const angle = (Math.atan2(to.y - cy, to.x - cx) * 180) / Math.PI;
  const color = valid ? "#ef4444" : "#f5f5f4";
  return (
    <svg data-testid="targeting-arrow" className="fixed inset-0 w-screen h-screen pointer-events-none z-50">
      <style>{`@keyframes arrow-march { to { stroke-dashoffset: -28; } }
        @keyframes arrow-pulse { 0%,100% { transform: scale(1); } 50% { transform: scale(1.25); } }`}</style>
      <path d={`M ${from.x} ${from.y} Q ${cx} ${cy} ${to.x} ${to.y}`} fill="none" stroke="#000" strokeOpacity={0.4}
        strokeWidth={12} strokeLinecap="round" />
      <path d={`M ${from.x} ${from.y} Q ${cx} ${cy} ${to.x} ${to.y}`} fill="none" stroke={color} strokeWidth={7}
        strokeLinecap="round" strokeDasharray="14 14" style={{ animation: "arrow-march 0.6s linear infinite" }} />
      <g transform={`translate(${to.x} ${to.y}) rotate(${angle})`}>
        <polygon points="0,0 -26,-15 -20,0 -26,15" fill={color} stroke="#000" strokeOpacity={0.5} strokeWidth={2}
          style={{ transformOrigin: "-12px 0", animation: valid ? "arrow-pulse 0.5s ease-in-out infinite" : undefined }} />
      </g>
    </svg>
  );
}
