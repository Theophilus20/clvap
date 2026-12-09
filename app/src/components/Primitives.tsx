import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { animate, motion, useMotionValue, useTransform } from "motion/react";
import { Check, Copy } from "lucide-react";
import { avatarBg, fmtBps } from "../lib/format";
import { SINKS, type Split } from "../lib/types";
import { useT } from "../lib/i18n";

export { Logo } from "./Logo";

export function Avatar({ name, hue, size = "md" }: { name: string; hue: number; size?: "md" | "lg" }) {
  return (
    <span className={`avatar ${size === "lg" ? "avatar-lg" : ""}`} style={{ background: avatarBg(hue) }} aria-hidden>
      {name.slice(0, 1)}
    </span>
  );
}

/** Smoothly tweens to the latest value — numbers feel alive as contributions land. */
export function AnimatedNumber({ value, format }: { value: number; format: (n: number) => string }) {
  const mv = useMotionValue(value);
  const text = useTransform(mv, (v) => format(v));
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      mv.set(0);
    }
    const c = animate(mv, value, { duration: 1.1, ease: [0.22, 1, 0.36, 1] });
    return () => c.stop();
  }, [value, mv]);
  return <motion.span className="num">{text}</motion.span>;
}

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label?: string;
}) {
  const id = useId();
  return (
    <div className="seg" role="tablist" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.value)} role="tab" aria-selected={o.value === value} className={o.value === value ? "on" : ""} onClick={() => onChange(o.value)}>
          {o.value === value && <motion.span layoutId={id} className="seg-pill" transition={{ type: "spring", stiffness: 500, damping: 38 }} />}
          <span>{o.label}</span>
        </button>
      ))}
    </div>
  );
}

export function AllocationBar({ split, width }: { split: Split; width?: number }) {
  const t = useT();
  const parts = [split.burn, split.stake, split.lock, split.treasury];
  const label = SINKS.map((s, i) => `${t(s.label)} ${fmtBps(parts[i])}`).filter((_, i) => parts[i] > 0).join(" · ");
  return (
    <div className="alloc" style={{ width }} title={label} role="img" aria-label={label}>
      {parts.map((p, i) => (p > 0 ? <div key={i} style={{ flex: p, background: SINKS[i].color }} /> : null))}
    </div>
  );
}

export function Sparkline({ data, width = 96, height = 28, color = "var(--text-2)" }: { data: number[]; width?: number; height?: number; color?: string }) {
  const id = useId().replace(/:/g, "");
  if (data.length < 2) return <svg width={width} height={height} />;
  const max = Math.max(...data) || 1;
  const pts = data.map((v, i) => [(i / (data.length - 1)) * width, height - 3 - (v / max) * (height - 6)] as const);
  const d = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");
  return (
    <svg width={width} height={height} aria-hidden style={{ overflow: "visible" }}>
      <defs>
        <linearGradient id={`sp${id}`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity=".22" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${d}L${width} ${height}L0 ${height}Z`} fill={`url(#sp${id})`} />
      <path d={d} fill="none" stroke={color} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r="2.5" fill={color} />
    </svg>
  );
}

export function CopyButton({ text, label }: { text: string; label?: string }) {
  const t = useT();
  label = label ?? t("Copy");
  const [done, setDone] = useState(false);
  return (
    <button
      className="icon-btn"
      aria-label={label}
      title={label}
      onClick={(e) => {
        e.stopPropagation();
        navigator.clipboard?.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1400);
      }}
    >
      {done ? <Check size={14} color="#59d771" /> : <Copy size={14} />}
    </button>
  );
}

export function Card({ title, sub, right, children, pad = false, className = "", style }: { title?: ReactNode; sub?: ReactNode; right?: ReactNode; children: ReactNode; pad?: boolean; className?: string; style?: React.CSSProperties }) {
  return (
    <section className={`card ${className}`} style={style}>
      {(title || right) && (
        <header className="card-head">
          <div>
            {title && <div className="card-title">{title}</div>}
            {sub && <div className="card-sub">{sub}</div>}
          </div>
          {right && <div style={{ marginLeft: "auto", display: "flex", gap: 8, alignItems: "center" }}>{right}</div>}
        </header>
      )}
      <div className={pad ? "card-pad" : undefined} style={style?.display === "flex" ? { flex: 1, minHeight: 0, display: "flex", flexDirection: "column" } : undefined}>{children}</div>
    </section>
  );
}

export function useElementWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

export function Reveal({ children, delay = 0 }: { children: ReactNode; delay?: number }) {
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay, ease: [0.22, 1, 0.36, 1] }}>
      {children}
    </motion.div>
  );
}
