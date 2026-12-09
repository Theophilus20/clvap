import { useEffect, useRef } from "react";
import { useData } from "../lib/data";
import { useThemeColors } from "../lib/theme";

/**
 * Interactive pixel field (hero). An ink mass of value drifts across a paper grid; light cells
 * bordering it show how many ink neighbours they touch, minesweeper-style. Live contributions
 * bloom new ink, the cursor carves through it, and a click drops a contribution ripple.
 */

const CELL = 26;

function hash(x: number, y: number) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function vnoise(x: number, y: number) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

interface Ripple {
  c: number;
  r: number;
  t0: number;
  amp: number;
}

export function PixelField({ className, avoid = [] }: { className?: string; avoid?: React.RefObject<HTMLElement | null>[] }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const colors = useThemeColors({ on: "--pixel-on", off: "--pixel-off", num: "--pixel-num", brand: "--brand" });
  const colorsRef = useRef(colors);
  colorsRef.current = colors;
  const ripples = useRef<Ripple[]>([]);
  const mouse = useRef<{ x: number; y: number; active: boolean }>({ x: -1, y: -1, active: false });
  const dims = useRef({ cols: 0, rows: 0 });
  // text blocks the field must keep clear (measured from the DOM, so it works at every viewport)
  const avoidRef = useRef(avoid);
  avoidRef.current = avoid;
  const clearRects = useRef<{ c0: number; c1: number; r0: number; r1: number }[]>([]);
  const { eco } = useData();

  // every new contribution blooms ink somewhere along the value band
  const latest = eco.feed[0]?.id;
  const seen = useRef(latest);
  useEffect(() => {
    if (!latest || latest === seen.current) return;
    seen.current = latest;
    const { cols, rows } = dims.current;
    if (!cols) return;
    const nx = 0.35 + Math.random() * 0.55;
    const ny = 0.78 - 0.42 * nx + (Math.random() - 0.5) * 0.25;
    ripples.current.push({ c: nx * cols, r: ny * rows, t0: performance.now(), amp: 0.55 });
  }, [latest]);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let visible = true;
    let W = 0, H = 0, dpr = 1;
    let ink: Uint8Array = new Uint8Array(0);

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(2, devicePixelRatio || 1);
      W = rect.width;
      H = rect.height;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      dims.current = { cols: Math.ceil(W / CELL), rows: Math.ceil(H / CELL) };
      ink = new Uint8Array(dims.current.cols * dims.current.rows);
    };

    const measure = () => {
      const base = canvas.getBoundingClientRect();
      clearRects.current = avoidRef.current
        .map((r) => r.current?.getBoundingClientRect())
        .filter((r): r is DOMRect => !!r && r.width > 0)
        .map((r) => ({
          c0: Math.floor((r.left - base.left) / CELL) - 1,
          c1: Math.ceil((r.right - base.left) / CELL),
          r0: Math.floor((r.top - base.top) / CELL) - 1,
          r1: Math.ceil((r.bottom - base.top) / CELL),
        }));
    };
    let lastMeasure = 0;

    const draw = (now: number) => {
      const { cols, rows } = dims.current;
      if (now - lastMeasure > 400) {
        measure();
        lastMeasure = now;
      }
      const clear = clearRects.current;
      const t = now / 1000;
      const c = colorsRef.current;
      const th = 0.6 + 0.035 * Math.sin(t * 0.35);
      const m = mouse.current;
      const mc = m.x / CELL, mr = m.y / CELL;
      ripples.current = ripples.current.filter((rp) => now - rp.t0 < 3200);

      for (let r = 0; r < rows; r++) {
        const ny = r / rows;
        for (let col = 0; col < cols; col++) {
          const nx = col / cols;
          const base = 0.62 * vnoise(col * 0.12 + t * 0.06, r * 0.12 - t * 0.02) + 0.38 * vnoise(col * 0.31 - t * 0.04, r * 0.31 + 9.7);
          const band = smooth(0, 1, 1 - Math.abs(ny - (0.8 - 0.42 * nx)) / 0.48);
          const clearHead = (1 - smooth(0.34, 0.5, nx)) * (1 - smooth(0.42, 0.62, ny)) * 0.75;
          const clearFoot = smooth(0.66, 0.78, nx) * smooth(0.7, 0.84, ny) * 0.65;
          let v = base * 0.5 + band * 0.78 - (clear.length ? 0 : clearHead + clearFoot);
          for (const z of clear) {
            if (col >= z.c0 && col <= z.c1 && r >= z.r0 && r <= z.r1) {
              v -= 2;
              break;
            }
          }
          for (const rp of ripples.current) {
            const age = (now - rp.t0) / 3200;
            const d = Math.hypot(col - rp.c, r - rp.r);
            const ring = Math.exp(-((d - age * 9) ** 2) / 3) * (1 - age);
            const core = Math.exp(-(d * d) / 6) * (1 - age);
            v += rp.amp * (core + ring * 0.8);
          }
          if (m.active) {
            const d = Math.hypot(col + 0.5 - mc, r + 0.5 - mr);
            v -= 0.55 * Math.exp(-(d * d) / 5.5);
          }
          ink[r * cols + col] = v > th ? 1 : 0;
        }
      }

      ctx.fillStyle = c.off;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = c.on;
      for (let i = 0; i < ink.length; i++) {
        if (ink[i]) ctx.fillRect((i % cols) * CELL, Math.floor(i / cols) * CELL, CELL + 0.5, CELL + 0.5);
      }
      // neighbour counts on light cells touching ink
      ctx.fillStyle = c.num;
      ctx.font = `500 9px "JetBrains Mono Variable", ui-monospace, monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (let r = 0; r < rows; r++)
        for (let col = 0; col < cols; col++) {
          if (ink[r * cols + col]) continue;
          let n = 0;
          for (let dr = -1; dr <= 1; dr++)
            for (let dc = -1; dc <= 1; dc++) {
              if (!dr && !dc) continue;
              const rr = r + dr, cc = col + dc;
              if (rr >= 0 && rr < rows && cc >= 0 && cc < cols && ink[rr * cols + cc]) n++;
            }
          if (n) ctx.fillText(String(n), col * CELL + CELL / 2, r * CELL + CELL / 2 + 0.5);
        }
      // cursor cell glow
      if (m.active) {
        const gc = Math.floor(mc), gr = Math.floor(mr);
        ctx.save();
        ctx.shadowColor = c.brand;
        ctx.shadowBlur = 26;
        ctx.globalAlpha = 0.85 + 0.15 * Math.sin(t * 6);
        ctx.fillStyle = c.brand;
        ctx.fillRect(gc * CELL, gr * CELL, CELL, CELL);
        ctx.restore();
      }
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
    if (reduce) draw(performance.now());
    else raf = requestAnimationFrame(loop);

    const onTheme = () => requestAnimationFrame(() => draw(performance.now()));
    window.addEventListener("clvap:theme", onTheme);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      window.removeEventListener("clvap:theme", onTheme);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className={className}
      aria-hidden
      style={{ position: "absolute", inset: 0, width: "100%", height: "100%", display: "block", cursor: "none" }}
      onPointerMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        mouse.current = { x: e.clientX - r.left, y: e.clientY - r.top, active: true };
      }}
      onPointerLeave={() => (mouse.current.active = false)}
      onPointerDown={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        ripples.current.push({ c: (e.clientX - r.left) / CELL, r: (e.clientY - r.top) / CELL, t0: performance.now(), amp: 0.9 });
      }}
    />
  );
}
