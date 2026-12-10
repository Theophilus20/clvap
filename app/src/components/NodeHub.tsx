import { useEffect, useRef, useState } from "react";
import { useData } from "../lib/data";
import { msg, useT } from "../lib/i18n";

/**
 * Protocol hub: revenue sources (left) → the CLVAP core (centre keycap) → AVAX sinks (right).
 * Packets ride every edge; a real contribution makes the core "press" like a key.
 */

const W = 940;
const H = 300;
const CX = W / 2;
const CY = H / 2;

const LEFT = [
  { y: 70, tags: [msg("Gas fees"), "RewardManager"] },
  { y: 230, tags: [msg("App revenue"), msg("MEV share")] },
];
const RIGHT = [
  { y: 70, tags: [msg("Burn"), msg("Stake")] },
  { y: 230, tags: [msg("Lock"), msg("Treasury"), msg("Registry")] },
];

function tagWidth(s: string) {
  let w = 22;
  for (const ch of s) w += /[ᄀ-￿]/.test(ch) ? 11 : 6.6;
  return w;
}

export function NodeHub() {
  const narrow = useNarrow();
  return narrow ? <NodeHubMobile /> : <NodeHubWide />;
}

function useNarrow(query = "(max-width: 720px)") {
  const [m, setM] = useState(() => typeof window !== "undefined" && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setM(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [query]);
  return m;
}

/** Vertical hub for phones: sources → core → sinks, packets flowing down the rails. */
function NodeHubMobile() {
  const t = useT();
  const inputs = LEFT.flatMap((r) => r.tags);
  const outputs = RIGHT.flatMap((r) => r.tags);
  return (
    <div className="hub-m" role="img" aria-label={t("Revenue flows from each L1 into the protocol, then out to burn, stake, lock and treasury")}>
      <div className="hub-m-tags">{inputs.map((x) => <span key={x} className="tag">{t(x)}</span>)}</div>
      <div className="hub-m-rail"><i /><i /></div>
      <div className="hub-m-cap">
        <div>
          <svg width="56" height="56" viewBox="0 0 6 6" aria-hidden>
            <rect x="0" y="5" width="1" height="1" fill="var(--text)" />
            <rect x="1" y="3" width="2" height="2" fill="var(--text)" />
            <rect x="3" y="0" width="3" height="3" fill="var(--brand)" />
          </svg>
        </div>
      </div>
      <span className="label">{t("CLVAP RECEIVER · C-CHAIN")}</span>
      <div className="hub-m-rail brand"><i /><i /></div>
      <div className="hub-m-tags">{outputs.map((x) => <span key={x} className="tag">{t(x)}</span>)}</div>
    </div>
  );
}

function NodeHubWide() {
  const { eco } = useData();
  const t = useT();
  const [pressed, setPressed] = useState(false);
  const latest = eco.feed[0]?.id;
  const seen = useRef(latest);
  useEffect(() => {
    if (!latest || latest === seen.current) return;
    seen.current = latest;
    setPressed(true);
    const t = setTimeout(() => setPressed(false), 260);
    return () => clearTimeout(t);
  }, [latest]);

  const edge = (side: -1 | 1, y: number) => {
    const x0 = side < 0 ? 400 : W - 400;
    const xEnd = side < 0 ? CX - 78 : CX + 78;
    const yEnd = CY + (y < CY ? -36 : 36);
    return `M${x0} ${y} C ${x0 + side * -40} ${y}, ${xEnd + side * 40} ${yEnd}, ${xEnd} ${yEnd}`;
  };

  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: "block", overflow: "visible" }} role="img" aria-label={t("Revenue flows from each L1 into the protocol, then out to burn, stake, lock and treasury")}>
      <defs>
        <filter id="capShadow" x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="0" dy="8" stdDeviation="10" floodOpacity=".14" />
        </filter>
      </defs>

      {/* rails */}
      {[...LEFT.map((r) => ({ ...r, side: -1 as const })), ...RIGHT.map((r) => ({ ...r, side: 1 as const }))].map((row, i) => {
        const d = edge(row.side, row.y);
        const railFrom = row.side < 0 ? 40 : W - 400;
        const railTo = row.side < 0 ? 400 : W - 40;
        let x = row.side < 0 ? 400 - 30 : W - 400 + 30;
        const tags = (row.side < 0 ? [...row.tags].reverse() : row.tags).map((x) => t(x));
        return (
          <g key={i}>
            <line x1={railFrom} x2={railTo} y1={row.y} y2={row.y} stroke="var(--line-strong)" />
            <path id={`edge${i}`} d={d} fill="none" stroke="var(--line-strong)" />
            <circle cx={row.side < 0 ? 400 : W - 400} cy={row.y} r={4} fill="var(--text)" />
            <circle cx={row.side < 0 ? 52 : W - 52} cy={row.y} r={4} fill="var(--text)" />
            {tags.map((t) => {
              const w = tagWidth(t);
              const tx = row.side < 0 ? x - w : x;
              x += row.side < 0 ? -(w + 14) : w + 14;
              return (
                <g key={t} transform={`translate(${tx} ${row.y - 11})`}>
                  <rect width={w} height={22} rx={11} fill="var(--card)" stroke="var(--line-strong)" />
                  <text x={w / 2} y={14.5} textAnchor="middle" fontFamily="var(--mono)" fontSize="10.5" fill="var(--text-2)">{t}</text>
                </g>
              );
            })}
            {/* packets: inbound on the left, outbound on the right */}
            {[0, 1, 2].map((k) => (
              <rect key={k} width={6} height={6} x={-3} y={-3} fill={row.side < 0 ? "var(--text)" : "var(--brand)"}>
                <animateMotion dur={`${2.4 + i * 0.25}s`} begin={`${k * 0.8 + i * 0.3}s`} repeatCount="indefinite" keyPoints={row.side < 0 ? "0;1" : "1;0"} keyTimes="0;1" calcMode="linear">
                  <mpath href={`#edge${i}`} />
                </animateMotion>
              </rect>
            ))}
          </g>
        );
      })}

      {/* keycap core */}
      <g filter="url(#capShadow)">
        <rect x={CX - 78} y={CY - 78} width={156} height={156} rx={30} fill="var(--card-2)" stroke="var(--line)" />
        <g style={{ transform: pressed ? "translateY(3px) scale(.97)" : "none", transformOrigin: `${CX}px ${CY}px`, transition: "transform .22s cubic-bezier(.34,1.56,.64,1)" }}>
          <rect x={CX - 60} y={CY - 62} width={120} height={120} rx={22} fill="var(--card)" stroke="var(--line-strong)" />
          {/* Compound mark */}
          <g transform={`translate(${CX - 30} ${CY - 32})`}>
            <rect x={0} y={50} width={10} height={10} fill="var(--text)" />
            <rect x={10} y={30} width={20} height={20} fill="var(--text)" />
            <rect x={30} y={0} width={30} height={30} fill="var(--brand)" />
          </g>
        </g>
      </g>
      <text x={CX} y={CY + 104} textAnchor="middle" fontFamily="var(--mono)" fontSize="10.5" fill="var(--text-3)" letterSpacing=".08em">
        {t("CLVAP RECEIVER · C-CHAIN")}
      </text>
    </svg>
  );
}
