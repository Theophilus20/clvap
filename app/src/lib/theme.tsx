import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

export type Theme = "light" | "dark";
interface ThemeState {
  theme: Theme;
  toggle: (origin?: { x: number; y: number }) => void;
  set: (t: Theme, origin?: { x: number; y: number }) => void;
}

const Ctx = createContext<ThemeState | null>(null);
const KEY = "clvap-theme";

function initial(): Theme {
  const stored = localStorage.getItem(KEY);
  if (stored === "light" || stored === "dark") return stored;
  return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/** Pixel-wipe theme transition: a wave of cells floods out from the toggle, the theme flips
 *  underneath, then the cells dissolve in the same order. */
function pixelWipe(origin: { x: number; y: number }, nextBg: string, flip: () => void) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return flip();
  const canvas = document.createElement("canvas");
  const dpr = Math.min(2, devicePixelRatio || 1);
  const W = innerWidth, H = innerHeight;
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  Object.assign(canvas.style, { position: "fixed", inset: "0", width: "100vw", height: "100vh", zIndex: "9999", pointerEvents: "none" });
  document.body.appendChild(canvas);
  const ctx = canvas.getContext("2d")!;
  ctx.scale(dpr, dpr);
  const size = 36;
  const cols = Math.ceil(W / size), rows = Math.ceil(H / size);
  const maxD = Math.hypot(Math.max(origin.x, W - origin.x), Math.max(origin.y, H - origin.y));
  const order: number[] = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const d = Math.hypot(c * size + size / 2 - origin.x, r * size + size / 2 - origin.y) / maxD;
      order.push(Math.min(1, d * 0.82 + Math.random() * 0.18));
    }
  const IN = 420, OUT = 420;
  const t0 = performance.now();
  let flipped = false;
  const frame = (now: number) => {
    const t = now - t0;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = nextBg;
    const pIn = Math.min(1, t / IN);
    const pOut = Math.max(0, (t - IN - 60) / OUT);
    for (let i = 0; i < order.length; i++) {
      const on = order[i] <= pIn && !(order[i] < pOut);
      if (on) ctx.fillRect((i % cols) * size, Math.floor(i / cols) * size, size + 0.5, size + 0.5);
    }
    if (!flipped && pIn >= 1) {
      flipped = true;
      flip();
    }
    if (pOut < 1) requestAnimationFrame(frame);
    else canvas.remove();
  };
  requestAnimationFrame(frame);
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(initial);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#0a0a0b" : "#eeece8");
    window.dispatchEvent(new CustomEvent("clvap:theme", { detail: theme }));
  }, [theme]);

  const set = useCallback((t: Theme, origin?: { x: number; y: number }) => {
    if (t === theme) return;
    localStorage.setItem(KEY, t);
    const o = origin ?? { x: innerWidth - 60, y: 40 };
    pixelWipe(o, t === "dark" ? "#0a0a0b" : "#eeece8", () => setTheme(t));
  }, [theme]);

  const toggle = useCallback((origin?: { x: number; y: number }) => set(theme === "dark" ? "light" : "dark", origin), [theme, set]);

  return <Ctx.Provider value={{ theme, toggle, set }}>{children}</Ctx.Provider>;
}

export function useTheme() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useTheme outside ThemeProvider");
  return v;
}

/** Resolved CSS colours for canvas renderers; refreshes on theme change. */
export function useThemeColors<T extends Record<string, string>>(vars: T): Record<keyof T, string> {
  const read = () => Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, cssVar(v)])) as Record<keyof T, string>;
  const [colors, setColors] = useState(read);
  useEffect(() => {
    const on = () => requestAnimationFrame(() => setColors(read()));
    window.addEventListener("clvap:theme", on);
    return () => window.removeEventListener("clvap:theme", on);
  }, []);
  return colors;
}
