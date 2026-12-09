import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useData } from "../lib/data";
import { standings } from "../lib/derive";
import { fmtAvax } from "../lib/format";
import { useThemeColors } from "../lib/theme";
import { useT } from "../lib/i18n";

/**
 * The ecosystem rendered as glyphs. Each L1 is an island whose size and density follow its
 * 30-day AVAX contribution; characters flicker as value moves. Hover an island to inspect it,
 * click to open the L1.
 */

const RAMP = " ·.:-+*=%#▓█";
const CELL_W = 9;
const CELL_H = 12;

function hash(n: number) {
  n = Math.imul(n ^ (n >>> 15), 2246822507);
  n = Math.imul(n ^ (n >>> 13), 3266489909);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export function GlyphField({ height = 420 }: { height?: number }) {
  const { eco } = useData();
  const nav = useNavigate();
  const t = useT();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const colors = useThemeColors({ text: "--text", dim: "--text-3", brand: "--brand" });
  const colorsRef = useRef(colors);
  colorsRef.current = colors;
  const [hover, setHover] = useState<{ i: number; x: number; y: number } | null>(null);
  const hoverRef = useRef<number | null>(null);
  hoverRef.current = hover?.i ?? null;

  const rows = useMemo(() => standings(eco, 30), [eco]);
  const islands = useMemo(() => {
    const max = Math.max(...rows.map((r) => r.window), 1);
    // golden-angle layout, biggest contributors toward the right-hand mass
    return rows.map((r, i) => {
      const a = i * 2.39996;
      const rad = 0.08 + Math.sqrt(i / rows.length) * 0.42;
      return {
        id: r.l1.id,
        name: r.l1.name,
        value: r.window,
        nx: 0.62 + Math.cos(a) * rad * 0.62,
        ny: 0.5 + Math.sin(a) * rad * 0.9,
        size: 0.05 + 0.13 * Math.sqrt(r.window / max),
      };
    });
  }, [rows]);
  const islandsRef = useRef(islands);
  islandsRef.current = islands;

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    let raf = 0, W = 0, H = 0, visible = true;
    const resize = () => {
      const r = canvas.getBoundingClientRect();
      const dpr = Math.min(2, devicePixelRatio || 1);
      W = r.width;
      H = r.height;
      canvas.width = W * dpr;
      canvas.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const draw = (now: number) => {
      const c = colorsRef.current;
      const t = now / 1000;
      ctx.clearRect(0, 0, W, H);
      ctx.font = `500 10.5px "JetBrains Mono Variable", ui-monospace, monospace`;
      ctx.textBaseline = "top";
      const cols = Math.floor(W / CELL_W), rws = Math.floor(H / CELL_H);
      const isl = islandsRef.current;
      const hv = hoverRef.current;
      for (let r = 0; r < rws; r++) {
        for (let col = 0; col < cols; col++) {
          const nx = col / cols, ny = r / rws;
          let d = 0, owner = -1;
          for (let k = 0; k < isl.length; k++) {
            const s = isl[k];
            const dx = (nx - s.nx) * (W / H), dy = ny - s.ny;
            const wob = 1 + 0.25 * Math.sin(col * 0.7 + k + t * 0.6) * Math.cos(r * 0.5 - t * 0.4);
            const v = Math.max(0, 1 - Math.hypot(dx, dy) / (s.size * wob));
            if (v > d) {
              d = v;
              owner = k;
            }
          }
          const h = hash(col * 7919 + r * 104729 + Math.floor(t * 3 + col * 0.13));
          if (d <= 0) {
            if (h > 0.985) {
              ctx.fillStyle = c.dim;
              ctx.globalAlpha = 0.5;
              ctx.fillText(h > 0.993 ? "+" : "·", col * CELL_W, r * CELL_H);
            }
            continue;
          }
          const idx = Math.min(RAMP.length - 1, Math.floor((d * 0.85 + h * 0.25) * RAMP.length));
          const ch = RAMP[idx];
          if (ch === " ") continue;
          ctx.fillStyle = owner === hv ? c.brand : c.text;
          ctx.globalAlpha = owner === hv ? 1 : 0.35 + d * 0.65;
          ctx.fillText(ch, col * CELL_W, r * CELL_H);
        }
      }
      ctx.globalAlpha = 1;
    };
    const loop = (now: number) => {
      if (visible) draw(now);
      raf = requestAnimationFrame(loop);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    io.observe(canvas);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) draw(0);
    else raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
    };
  }, []);

  const pick = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - r.left) / r.width, ny = (e.clientY - r.top) / r.height;
    let best = -1, bd = Infinity;
    islands.forEach((s, i) => {
      const d = Math.hypot((nx - s.nx) * (r.width / r.height), ny - s.ny) / s.size;
      if (d < 1 && d < bd) {
        bd = d;
        best = i;
      }
    });
    setHover(best >= 0 ? { i: best, x: e.clientX - r.left, y: e.clientY - r.top } : null);
  };

  const h = hover ? islands[hover.i] : null;
  return (
    <div style={{ position: "relative", height }}>
      <canvas
        ref={canvasRef}
        style={{ width: "100%", height: "100%", display: "block", cursor: h ? "pointer" : "default" }}
        onPointerMove={pick}
        onPointerLeave={() => setHover(null)}
        onClick={() => h && nav(`/l1/${h.id}`)}
        role="img"
        aria-label={t("Glyph map of {n} L1s sized by 30-day AVAX contribution", { n: islands.length })}
      />
      {h && hover && (
        <div className="tag" style={{ position: "absolute", left: hover.x + 14, top: hover.y - 10, pointerEvents: "none", height: 26, fontSize: 11, boxShadow: "var(--shadow-pop)" }}>
          <span style={{ width: 6, height: 6, background: "var(--brand)" }} />
          {h.name} · {t("{n} AVAX / 30d", { n: fmtAvax(h.value, 0) })}
        </div>
      )}
    </div>
  );
}
