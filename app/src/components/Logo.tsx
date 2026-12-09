import { motion } from "motion/react";

/** The Compound mark: blocks 1 → 2 → 3 rising; the AVAX block is Summit Red. Re-assembles on hover. */
export function CompoundMark({ size = 24, animate = true }: { size?: number; animate?: boolean }) {
  const u = size / 6;
  const blocks = [
    { x: 0, y: 5, s: 1, fill: "var(--text)" },
    { x: 1, y: 3, s: 2, fill: "var(--text)" },
    { x: 3, y: 0, s: 3, fill: "var(--brand)" },
  ];
  return (
    <motion.svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} initial="rest" whileHover="hover" animate="rest" aria-hidden style={{ display: "block", overflow: "visible" }}>
      {blocks.map((b, i) => (
        <motion.rect
          key={i}
          x={b.x * u}
          y={b.y * u}
          width={b.s * u}
          height={b.s * u}
          fill={b.fill}
          variants={
            animate
              ? {
                  rest: { x: 0, y: 0, scale: 1 },
                  hover: { x: [0, -u * (2 - i) * 0.6, 0], y: [0, u * (2 - i) * 0.6, 0], scale: [1, 0.6, 1], transition: { duration: 0.6, delay: i * 0.08, ease: [0.22, 1, 0.36, 1] } },
                }
              : undefined
          }
          style={{ transformBox: "fill-box", transformOrigin: "center" }}
        />
      ))}
    </motion.svg>
  );
}

export function Logo({ size = 22, wordmark = true }: { size?: number; wordmark?: boolean }) {
  return (
    <span className="brand">
      <CompoundMark size={size} />
      {wordmark && <span>CLVAP</span>}
    </span>
  );
}
