import { useMemo, useState } from "react";
import { useElementWidth } from "./Primitives";
import { fmtAvax, fmtDate, fmtUsd } from "../lib/format";
import { SINKS, type DayPoint, type SinkKey } from "../lib/types";
import { useT } from "../lib/i18n";

function niceTicks(max: number, count = 4): number[] {
  if (max <= 0) return [0];
  const raw = max / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = 0; v <= max + step * 0.001; v += step) out.push(v);
  if (out[out.length - 1] < max) out.push(out[out.length - 1] + step);
  return out;
}

/** Monotone cubic interpolation (Fritsch–Carlson) — smooth without overshooting. */
function monotonePath(pts: [number, number][]): string {
  const n = pts.length;
  if (n < 2) return "";
  const dx: number[] = [], m: number[] = [], t: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx[i] = pts[i + 1][0] - pts[i][0];
    m[i] = (pts[i + 1][1] - pts[i][1]) / (dx[i] || 1);
  }
  t[0] = m[0];
  t[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (3 * (dx[i - 1] + dx[i])) / ((2 * dx[i] + dx[i - 1]) / m[i - 1] + (dx[i] + 2 * dx[i - 1]) / m[i]);
  let d = `M${pts[0][0].toFixed(2)} ${pts[0][1].toFixed(2)}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += `C${(pts[i][0] + h).toFixed(2)} ${(pts[i][1] + h * t[i]).toFixed(2)} ${(pts[i + 1][0] - h).toFixed(2)} ${(pts[i + 1][1] - h * t[i + 1]).toFixed(2)} ${pts[i + 1][0].toFixed(2)} ${pts[i + 1][1].toFixed(2)}`;
  }
  return d;
}

export function StackedArea({
  data,
  height = 280,
  showLegend = true,
  xFormat = (t: number) => fmtDate(t),
  titleFormat = (t: number) => fmtDate(t, { weekday: "short", month: "short", day: "numeric", year: "numeric" }),
  showUsd = true,
  label,
}: {
  data: DayPoint[];
  height?: number;
  showLegend?: boolean;
  xFormat?: (t: number) => string;
  titleFormat?: (t: number) => string;
  showUsd?: boolean;
  label?: string;
}) {
  const t = useT();
  label = label ?? t("Daily AVAX contributed, by destination");
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const [hidden, setHidden] = useState<Set<SinkKey>>(new Set());
  const [hover, setHover] = useState<number | null>(null);

  const keys = SINKS.filter((s) => !hidden.has(s.key));
  const m = { l: 52, r: 12, t: 12, b: 26 };
  const iw = Math.max(0, width - m.l - m.r);
  const ih = height - m.t - m.b;

  const geo = useMemo(() => {
    const stacks = data.map((d) => {
      let acc = 0;
      return keys.map((k) => {
        const y0 = acc;
        acc += d[k.key];
        return [y0, acc] as const;
      });
    });
    const max = Math.max(1e-9, ...stacks.map((s) => (s.length ? s[s.length - 1][1] : 0)));
    const ticks = niceTicks(max);
    const yMax = ticks[ticks.length - 1] || 1;
    const x = (i: number) => m.l + (data.length <= 1 ? iw / 2 : (i / (data.length - 1)) * iw);
    const y = (v: number) => m.t + ih - (v / yMax) * ih;
    const layers = keys.map((k, li) => {
      const top = stacks.map((s, i) => [x(i), y(s[li][1])] as [number, number]);
      const bot = stacks.map((s, i) => [x(i), y(s[li][0])] as [number, number]).reverse();
      const topPath = monotonePath(top);
      const botPath = monotonePath(bot).replace(/^M/, "L");
      return { key: k, area: `${topPath}${botPath}Z`, line: topPath };
    });
    return { stacks, ticks, yMax, x, y, layers };
  }, [data, keys.map((k) => k.key).join(), iw, ih]);

  const xTicks = useMemo(() => {
    const n = Math.min(6, data.length);
    return Array.from({ length: n }, (_, i) => Math.round((i / Math.max(1, n - 1)) * (data.length - 1)));
  }, [data.length]);

  const onMove = (e: React.PointerEvent<SVGRectElement>) => {
    const rect = (e.currentTarget as SVGRectElement).getBoundingClientRect();
    const px = e.clientX - rect.left;
    const i = Math.round((px / rect.width) * (data.length - 1));
    setHover(Math.max(0, Math.min(data.length - 1, i)));
  };

  const hd = hover != null ? data[hover] : null;
  const hTotal = hd ? keys.reduce((s, k) => s + hd[k.key], 0) : 0;
  const tipLeft = hover != null ? geo.x(hover) : 0;
  const flip = tipLeft > width - 230;

  return (
    <div>
      {showLegend && (
        <div className="legend" style={{ marginBottom: 14 }}>
          {SINKS.map((s) => (
            <span key={s.key} className="legend-item">
              <button
                className={hidden.has(s.key) ? "off" : ""}
                aria-pressed={!hidden.has(s.key)}
                onClick={() => {
                  const n = new Set(hidden);
                  n.has(s.key) ? n.delete(s.key) : n.add(s.key);
                  if (n.size < SINKS.length) setHidden(n);
                }}
              >
                <span className="swatch" style={{ background: s.color }} />
                {t(s.label)}
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="chart" ref={ref} style={{ height }}>
        {width > 0 && (
          <svg width={width} height={height} role="img" aria-label={label}>
            <g className="axis">
              {geo.ticks.map((t) => (
                <g key={t}>
                  <line className="grid-line" x1={m.l} x2={width - m.r} y1={geo.y(t)} y2={geo.y(t)} />
                  <text x={m.l - 10} y={geo.y(t) + 4} textAnchor="end">
                    {fmtAvax(t, t < 10 && t > 0 ? 1 : 0)}
                  </text>
                </g>
              ))}
              {xTicks.map((i) => (
                <text key={i} x={geo.x(i)} y={height - 6} textAnchor={i === 0 ? "start" : i === data.length - 1 ? "end" : "middle"}>
                  {data[i] ? xFormat(data[i].t) : ""}
                </text>
              ))}
            </g>
            {geo.layers.map((l) => (
              <g key={l.key.key}>
                <path d={l.area} fill={l.key.color} fillOpacity={0.26} />
                <path d={l.line} fill="none" stroke="var(--bg-elev)" strokeWidth={4} />
                <path d={l.line} fill="none" stroke={l.key.color} strokeWidth={2} strokeLinejoin="round" />
              </g>
            ))}
            {hover != null && (
              <g pointerEvents="none">
                <line x1={geo.x(hover)} x2={geo.x(hover)} y1={m.t} y2={m.t + ih} stroke="var(--line-strong)" strokeDasharray="3 3" />
                {keys.map((k, li) => (
                  <circle key={k.key} cx={geo.x(hover)} cy={geo.y(geo.stacks[hover][li][1])} r={4.5} fill={k.color} stroke="var(--bg-elev)" strokeWidth={2} />
                ))}
              </g>
            )}
            <rect x={m.l} y={m.t} width={iw} height={ih} fill="transparent" onPointerMove={onMove} onPointerLeave={() => setHover(null)} />
          </svg>
        )}
        {hd && (
          <div className="tooltip" style={{ left: flip ? tipLeft - 206 : tipLeft + 14, top: 8 }}>
            <div className="tooltip-title">{titleFormat(hd.t)}</div>
            {[...keys].reverse().map((k) => (
              <div className="tooltip-row" key={k.key}>
                <span className="swatch" style={{ background: k.color }} />
                {t(k.label)}
                <span className="v">{fmtAvax(hd[k.key])} AVAX</span>
              </div>
            ))}
            <div className="tooltip-row tooltip-total">
              {t("Total")}
              <span className="v">
                {fmtAvax(hTotal)} AVAX {showUsd && <span className="faint">· {fmtUsd(hd.usd)}</span>}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
