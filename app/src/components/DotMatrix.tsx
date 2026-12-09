import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useInView } from "motion/react";
import { foldForDots, glyph, SCRAMBLE } from "../lib/dotfont";

interface Props {
  text: string;
  /** dot diameter in px */
  dot?: number;
  /** centre-to-centre spacing in px (defaults to dot × 1.45) */
  pitch?: number;
  color?: string;
  /** colour for characters at these indices (e.g. a highlighted word) */
  accent?: { from: number; to: number; color: string };
  /** draw unlit dots faintly, like a real LED panel */
  ghost?: boolean;
  /** scan-in animation the first time it enters the viewport */
  reveal?: boolean;
  /** scramble glyphs on hover, then settle left → right */
  scramble?: boolean;
  shape?: "circle" | "square";
  className?: string;
  title?: string;
}

/**
 * Dot-matrix text. Every dot is a persistent element, so when `text` changes (live counters)
 * dots fade between glyphs instead of re-rendering — numbers visibly "re-light".
 */
export const DotMatrix = memo(function DotMatrix(props: Props) {
  const folded = foldForDots(props.text);
  if (folded === null) return <HalftoneText {...props} />;
  return <DotMatrixInner {...props} text={folded} />;
});

/** Any script the 5×7 font can't draw (CJK, Cyrillic, …) renders as dotted halftone type. */
function HalftoneText({ text, dot = 4, pitch, color = "currentColor", accent, className, title }: Props) {
  const p = pitch ?? dot * 1.45;
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const base = p * 7.4;
  // Shrink to fit the container (like the SVG variant), so long words in Cyrillic or CJK never
  // push the page wider than the screen. Re-measured on resize and whenever the text changes.
  const [size, setSize] = useState(base);
  useLayoutEffect(() => {
    const el = ref.current;
    const parent = el?.parentElement;
    if (!el || !parent) return;
    const fit = () => {
      el.style.fontSize = `${base}px`;
      const natural = el.scrollWidth;
      const room = parent.clientWidth;
      const next = natural > room && room > 0 ? Math.max(base * 0.35, (base * room) / natural) : base;
      el.style.fontSize = `${next}px`;
      setSize(next);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(parent);
    return () => ro.disconnect();
  }, [base, text]);
  const cell = Math.max(2.2, dot * 0.62);
  const paint = (c: string) => ({
    backgroundImage: `radial-gradient(circle, ${c} ${cell * 0.36}px, transparent ${cell * 0.44}px)`,
    backgroundSize: `${cell}px ${cell}px`,
    WebkitBackgroundClip: "text" as const,
    backgroundClip: "text" as const,
    color: "transparent",
  });
  const chars = [...text];
  return (
    <span
      ref={ref}
      className={className}
      role="img"
      aria-label={title ?? text}
      style={{ display: "inline-block", fontSize: size, lineHeight: 1.05, fontWeight: 800, letterSpacing: "0.02em", whiteSpace: "nowrap", maxWidth: "100%", opacity: inView ? 1 : 0, transform: inView ? "none" : "translateY(6px)", transition: "opacity .6s ease, transform .6s ease" }}
    >
      {accent ? (
        <>
          <span style={paint(color)}>{chars.slice(0, accent.from).join("")}</span>
          <span style={paint(accent.color)}>{chars.slice(accent.from, accent.to).join("")}</span>
          <span style={paint(color)}>{chars.slice(accent.to).join("")}</span>
        </>
      ) : (
        <span style={paint(color)}>{text}</span>
      )}
    </span>
  );
}

const DotMatrixInner = memo(function DotMatrixInner({
  text,
  dot = 4,
  pitch,
  color = "currentColor",
  accent,
  ghost = false,
  reveal = true,
  scramble = false,
  shape = "circle",
  className,
  title,
}: Props) {
  const p = pitch ?? dot * 1.45;
  const ref = useRef<SVGSVGElement>(null);
  const inView = useInView(ref, { once: true, margin: "0px 0px -10% 0px" });
  const [shown, setShown] = useState(text);
  const scrambling = useRef(false);

  useEffect(() => {
    if (!scrambling.current) setShown(text);
  }, [text]);

  const runScramble = () => {
    if (!scramble || scrambling.current || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    scrambling.current = true;
    const target = text;
    const start = performance.now();
    const dur = 520;
    const step = () => {
      const t = (performance.now() - start) / dur;
      const settled = Math.floor(t * target.length);
      setShown(
        target
          .split("")
          .map((ch, i) => (i < settled || ch === " " ? ch : SCRAMBLE[Math.floor(Math.random() * SCRAMBLE.length)]))
          .join(""),
      );
      if (t < 1) requestAnimationFrame(step);
      else {
        scrambling.current = false;
        setShown(target);
      }
    };
    requestAnimationFrame(step);
  };

  const layout = useMemo(() => {
    const cells: { key: string; x: number; y: number; on: boolean; ci: number }[] = [];
    let x = 0;
    // lay out by the *target* text widths so scrambling never shifts the line
    const chars = text.split("");
    chars.forEach((ch, ci) => {
      const gTarget = glyph(ch);
      const g = glyph(shown[ci] ?? ch);
      for (let r = 0; r < 7; r++)
        for (let c = 0; c < gTarget.w; c++) {
          const on = c < g.w ? g.dots[r][c] : false;
          cells.push({ key: `${ci}:${r}:${c}`, x: x + c * p, y: r * p, on, ci });
        }
      x += gTarget.w * p + p; // one dot column of tracking
    });
    return { cells, width: Math.max(0, x - p), height: 6 * p + dot };
  }, [text, shown, p, dot]);

  const animate = reveal ? inView : true;
  const W = layout.width + dot;
  return (
    <svg
      ref={ref}
      className={className}
      width={W}
      height={layout.height}
      viewBox={`${-dot / 2} ${-dot / 2} ${W} ${layout.height}`}
      role="img"
      aria-label={title ?? text}
      onMouseEnter={runScramble}
      style={{ display: "block", overflow: "visible", maxWidth: "100%", height: "auto" }}
    >
      {layout.cells.map((cell) => {
        const lit = cell.on && animate;
        const fill = accent && cell.ci >= accent.from && cell.ci < accent.to ? accent.color : color;
        const delay = reveal ? (cell.x / (W || 1)) * 700 + ((cell.y * 7 + cell.x) % 11) * 18 : 0;
        const style = {
          opacity: lit ? 1 : ghost ? 0.09 : 0,
          transition: `opacity ${lit ? 260 : 180}ms ease ${scrambling.current ? 0 : delay}ms`,
        };
        return shape === "square" ? (
          <rect key={cell.key} x={cell.x - dot / 2} y={cell.y - dot / 2} width={dot} height={dot} fill={fill} style={style} />
        ) : (
          <circle key={cell.key} cx={cell.x} cy={cell.y} r={dot / 2} fill={fill} style={style} />
        );
      })}
    </svg>
  );
});
