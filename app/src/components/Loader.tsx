import { useEffect, useRef, useState } from "react";
import { DotMatrix } from "./DotMatrix";
import { cssVar } from "../lib/theme";
import { msg, useT } from "../lib/i18n";

/** Unicode spinner families (frames advance every tick). */
export const SPINNERS = {
  braille: "⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏",
  orbit: "⣾⣽⣻⢿⡿⣟⣯⣷",
  bounce: "⠁⠂⠄⡀⢀⠠⠐⠈",
  quadrant: "▖▘▝▗",
  square: "◰◳◲◱",
  arc: "◜◝◞◟",
  bar: "▁▂▃▄▅▆▇█▇▆▅▄▃▂",
  pulse: "·•●•",
};

/** The Compound mark on a 6×6 unit grid: blocks of size 1, 2, 3. */
const BLOCKS = [
  { x: 0, y: 5, s: 1 },
  { x: 1, y: 3, s: 2 },
  { x: 3, y: 0, s: 3 },
];
const CELLS = BLOCKS.flatMap((b, bi) =>
  Array.from({ length: b.s * b.s }, (_, i) => ({ x: b.x + (i % b.s), y: b.y + Math.floor(i / b.s), block: bi })),
);
const LOCK_AT = [0.18, 0.52, 0.86];

const STATUS = [
  msg("Resolving C-Chain · blockchain 0x0427…d652"),
  msg("Authenticating ICM · Teleporter v1"),
  msg("Reading Contribution Registry"),
  msg("Indexing sovereign L1s"),
  msg("Compounding into AVAX"),
];

export function Loader({ ready, onDone }: { ready: boolean; onDone: () => void }) {
  const t = useT();
  const [progress, setProgress] = useState(0);
  const [tick, setTick] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const start = useRef(performance.now());
  const rootRef = useRef<HTMLDivElement>(null);
  const reduce = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

  // progress eases toward the real readiness target; never finishes before data + fonts are ready
  useEffect(() => {
    if (reduce) {
      if (ready) onDone();
      return;
    }
    let raf = 0;
    const loop = () => {
      const elapsed = performance.now() - start.current;
      const timeTarget = Math.min(0.92, elapsed / 1500);
      const target = ready && elapsed > 1400 ? 1 : timeTarget;
      setProgress((p) => {
        const next = p + (target - p) * 0.09 + 0.002;
        return Math.min(target, next);
      });
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    const t = setInterval(() => setTick((x) => x + 1), 80);
    return () => {
      cancelAnimationFrame(raf);
      clearInterval(t);
    };
  }, [ready]);

  useEffect(() => {
    if (progress >= 0.999 && !leaving) {
      setLeaving(true);
      setTimeout(() => dissolve(rootRef.current, onDone), 260);
    }
  }, [progress, leaving]);

  if (reduce) return null;

  const pct = Math.round(progress * 100);
  const status = STATUS[Math.min(STATUS.length - 1, Math.floor(progress * STATUS.length))];
  const unit = 30;

  return (
    <div
      ref={rootRef}
      className="grid-bg"
      role="status"
      aria-label={t("Loading CLVAP {pct}%", { pct })}
      style={{ position: "fixed", inset: 0, zIndex: 10000, background: "var(--bg)", display: "grid", placeItems: "center" }}
    >
      <div style={{ display: "grid", justifyItems: "center", gap: 34, opacity: leaving ? 0 : 1, transition: "opacity .25s" }}>
        <div style={{ position: "relative", width: unit * 6, height: unit * 6 }}>
          {CELLS.map((c, i) => {
            const locked = progress >= LOCK_AT[c.block] + (i % 9) * 0.006;
            const red = c.block === 2;
            return (
              <div
                key={i}
                style={{
                  position: "absolute",
                  left: c.x * unit,
                  top: c.y * unit,
                  width: unit,
                  height: unit,
                  display: "grid",
                  placeItems: "center",
                  fontFamily: "var(--mono)",
                  fontSize: 17,
                  color: red ? "var(--brand)" : "var(--text)",
                  background: locked ? (red ? "var(--brand)" : "var(--ink)") : "transparent",
                  transform: locked ? "scale(1)" : "scale(.82)",
                  transition: "background .18s, transform .35s cubic-bezier(.34,1.56,.64,1)",
                }}
              >
                {!locked && SPINNERS.braille[(tick + i * 3) % SPINNERS.braille.length]}
              </div>
            );
          })}
        </div>

        <div style={{ display: "grid", justifyItems: "center", gap: 14 }}>
          <DotMatrix text={`${String(pct).padStart(3, "0")}%`} dot={6} reveal={false} color="var(--text)" ghost />
          <div className="mono" style={{ fontSize: 12, color: "var(--text-2)", display: "flex", gap: 10, alignItems: "center", minWidth: 340, justifyContent: "center" }}>
            <span style={{ color: "var(--brand)", width: 12 }}>{SPINNERS.orbit[tick % SPINNERS.orbit.length]}</span>
            {t(status)}
          </div>
        </div>
      </div>

      <div
        className="mono loader-row"
        style={{ position: "absolute", left: 0, right: 0, bottom: 28, display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 22, padding: "0 20px", fontSize: 14, color: "var(--text-3)", opacity: leaving ? 0 : 1, transition: "opacity .25s" }}
        aria-hidden
      >
        {Object.values(SPINNERS).map((frames, i) => (
          <span key={i}>{frames[(tick + i) % frames.length]}</span>
        ))}
        <span className="hide-sm" style={{ marginLeft: 8, letterSpacing: ".12em", fontSize: 10.5, alignSelf: "center" }}>CLVAP · {t("CROSS-L1 VALUE ACCRUAL")}</span>
      </div>
    </div>
  );
}

/** Replace the overlay with a cell grid that vanishes in a diagonal, noisy order. */
function dissolve(el: HTMLElement | null, done: () => void) {
  if (!el) return done();
  const canvas = document.createElement("canvas");
  const dpr = Math.min(2, devicePixelRatio || 1);
  const W = innerWidth, H = innerHeight;
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  Object.assign(canvas.style, { position: "fixed", inset: "0", width: "100vw", height: "100vh", zIndex: "10001", pointerEvents: "none" });
  document.body.appendChild(canvas);
  const ctx = canvas.getContext("2d")!;
  ctx.scale(dpr, dpr);
  const bg = cssVar("--bg");
  const ink = cssVar("--text");
  const size = 40;
  const cols = Math.ceil(W / size), rows = Math.ceil(H / size);
  const order = Array.from({ length: cols * rows }, (_, i) => {
    const c = i % cols, r = Math.floor(i / cols);
    return ((c / cols) * 0.55 + (1 - r / rows) * 0.25) + Math.random() * 0.3;
  });
  done(); // unmount the overlay; the canvas now covers the page
  const t0 = performance.now();
  const D = 700;
  const frame = (now: number) => {
    const p = (now - t0) / D;
    ctx.clearRect(0, 0, W, H);
    for (let i = 0; i < order.length; i++) {
      const k = order[i] - p * 1.1;
      if (k <= 0) continue;
      const x = (i % cols) * size, y = Math.floor(i / cols) * size;
      ctx.fillStyle = k < 0.06 ? ink : bg; // a thin ink edge leads the dissolve
      ctx.fillRect(x, y, size + 0.5, size + 0.5);
    }
    if (p < 1.05) requestAnimationFrame(frame);
    else canvas.remove();
  };
  requestAnimationFrame(frame);
}
