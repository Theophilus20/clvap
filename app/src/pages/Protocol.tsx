import { CheckCircle2, ShieldCheck } from "lucide-react";
import { Card, Reveal } from "../components/Primitives";
import { msg, useT } from "../lib/i18n";

const LIFECYCLE = [
  { n: "01", t: msg("Capture"), c: "AccrualModule.sol · L1", d: msg("Revenue arrives as native fees through RewardManager, as pushed or synced ERC20s, or as an MEV share. The module keeps rateBps and forwards the remainder to the L1 treasury in the same call.") },
  { n: "02", t: msg("Convert"), c: "Adapter · Dutch auction", d: msg("Keepers swap through allow-listed adapters behind balance-delta slippage guards, or open decaying-price intents that solvers fill, including partial fills. Every conversion extends a hash chain.") },
  { n: "03", t: msg("Transport"), c: "ICTT sendAndCall", d: msg("flush() burns the AVAX remote on the L1 and sends value and payload together. The C-Chain NativeTokenHome releases native AVAX to the receiver along with the payload.") },
  { n: "04", t: msg("Authenticate"), c: "CLVAPReceiver.sol", d: msg("Four checks: a trusted token home, a registered and active source chain, the registered module as origin sender, and the registered AVAX remote as transferrer. If any check fails, the AVAX goes to the fallback treasury and nothing is credited.") },
  { n: "05", t: msg("Execute"), c: "StrategyRouter + executors", d: msg("The split happens in one transaction, and any rounding remainder goes to the largest share. Burn sends to the C-Chain blackhole, stake mints protocol-owned sAVAX, lock holds AVAX for 1, 2 or 4 years, and treasury forwards to governance.") },
  { n: "06", t: msg("Record"), c: "ContributionRegistry.sol", d: msg("Each contribution records a nonce nullifier, lifetime and USD-normalised totals, per-destination totals and daily ring-buffer windows. Any contract can read these values on-chain.") },
];

const THREATS = [
  [msg("Burn target rejects transfers"), msg("The real C-Chain blackhole holds code that reverts on plain transfers. Burns move AVAX through a self-destructing incinerator that credits it without running its code, verified against a mainnet fork."), msg("Mitigated")],
  [msg("Fake contribution reporting"), msg("The registry counts only AVAX that actually arrives: the msg.value released by the trusted ICTT home, from the registered module and remote, attested by BLS-signed ICM."), msg("Eliminated")],
  [msg("Replay of ICM messages"), msg("Teleporter delivers each message only once, and the registry also nullifies (blockchainId, nonce) permanently across receiver upgrades."), msg("Mitigated")],
  [msg("Conversion MEV / sandwich"), msg("Keeper-only adapter path with minOut checked against the module's own balance delta. Dutch auctions route surplus to the protocol through solver competition."), msg("Mitigated")],
  [msg("Malicious rate setting"), msg("Immutable global bounds (1–20%), a ≥7-day on-chain timelock, and permissionless execute. Every change is announced to the C-Chain over Teleporter."), msg("Mitigated")],
  [msg("Oracle manipulation / outage"), msg("USD values are for accounting only and never block a payment. If the price feed is stale or broken, the registry records $0 and the AVAX still reaches its destinations."), msg("Contained")],
  [msg("Out-of-order relaying"), msg("Config messages apply only if their nonce is strictly newer, and contributions are order-independent."), msg("Mitigated")],
  [msg("Receiver or registry bug"), msg("Receivers can rotate without touching history because all state lives in the registry. A guardian can pause, and paused deliveries fall back to the treasury."), msg("Contained")],
  [msg("L1 module compromise"), msg("Blast radius is limited to that L1's accrued, unflushed balance. The admin can't drain funds because the module has no arbitrary-withdraw path."), msg("Contained")],
];

const CONTRACTS = [
  ["AccrualModule", "L1", msg("Revenue capture, time-locked config, adapter and auction conversion, hash-chain digest, ICTT flush")],
  ["UniswapV2Adapter", "L1", msg("Stateless multi-hop swap adapter for any V2-style AMM")],
  ["CLVAPReceiver", "C-Chain", msg("ICTT INativeSendAndCallReceiver + ITeleporterReceiver with layered authentication")],
  ["StrategyRouter", "C-Chain", msg("Atomic allocation-vector split with a conservation guarantee")],
  ["Burn / Stake / Timelock / Treasury", "C-Chain", msg("Destination contracts that only the router can call")],
  ["ContributionRegistry", "C-Chain", msg("Shared record: replay protection, rolling windows, leaderboard, rate history, USD values")],
];

export function Protocol() {
  const t = useT();
  const trust = [
    t("Avalanche ICM security: a BLS-signed stake-weighted quorum of the source L1's validators"),
    t("Correct ICTT token home and remote pair for AVAX"),
    t("Liveness of keepers, solvers and relayers. Their failure delays value but can't redirect it"),
    t("Governance (a TimelockController) registers L1s and sets destinations"),
  ];
  return (
    <div className="container" style={{ paddingTop: 48, paddingBottom: 40 }}>
      <Reveal>
        <span className="label">{t("Protocol")}</span>
        <h1 className="h-page" style={{ marginTop: 16 }}>{t("How CLVAP works")}</h1>
        <p className="lede">{t("An opt-in protocol built only on Avalanche's native interoperability. You can check every part on-chain, and the contracts count only AVAX that actually arrives, with no trusted relayers.")}</p>
      </Reveal>

      <div style={{ marginTop: 28 }}>
        <Card title={t("Architecture")} sub={t("One L1 shown. Every participating L1 runs its own Accrual Module.")}>
          <div style={{ padding: 18, overflowX: "auto" }}>
            <Architecture />
          </div>
        </Card>
      </div>

      <h2 className="section-title" style={{ margin: "44px 0 16px" }}>{t("Contribution lifecycle")}</h2>
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))" }}>
        {LIFECYCLE.map((step) => (
          <div key={step.n} className="card card-pad">
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span className="mono" style={{ color: "var(--brand-ink)", fontSize: 12, fontWeight: 600 }}>{step.n}</span>
              <span style={{ fontWeight: 600, fontSize: 15 }}>{t(step.t)}</span>
              <span className="tag" style={{ marginLeft: "auto" }}>{step.c}</span>
            </div>
            <p className="muted" style={{ margin: "10px 0 0", fontSize: 13 }}>{t(step.d)}</p>
          </div>
        ))}
      </div>

      <h2 className="section-title" style={{ margin: "44px 0 16px" }}>{t("Threat model")}</h2>
      <div className="card" style={{ overflowX: "auto" }}>
        <table className="table">
          <thead>
            <tr>
              <th>{t("Threat")}</th>
              <th>{t("Mitigation in this implementation")}</th>
              <th className="r">{t("Status")}</th>
            </tr>
          </thead>
          <tbody>
            {THREATS.map(([threat, mitigation, status]) => (
              <tr key={threat}>
                <td style={{ fontWeight: 560, verticalAlign: "top", whiteSpace: "normal", minWidth: 180 }}>{t(threat)}</td>
                <td className="muted" style={{ whiteSpace: "normal", fontSize: 13, maxWidth: 640 }}>{t(mitigation)}</td>
                <td className="r" style={{ verticalAlign: "top" }}>
                  <span className={`badge ${status === "Eliminated" ? "badge-good" : ""}`}>
                    {status === "Eliminated" ? <ShieldCheck size={12} /> : <CheckCircle2 size={12} />} {t(status)}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.4fr) minmax(0, 1fr)", gap: 14, marginTop: 44 }} className="split-grid">
        <Card title={t("Contracts")} sub="Solidity 0.8.28 · OpenZeppelin 5 · via-IR">
          <div className="table-wrap">
          <table className="table">
            <tbody>
              {CONTRACTS.map(([name, chain, desc]) => (
                <tr key={name}>
                  <td style={{ fontWeight: 580 }} className="mono">{name}</td>
                  <td><span className="badge">{chain}</span></td>
                  <td className="muted" style={{ whiteSpace: "normal", fontSize: 13 }}>{t(desc)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </Card>
        <Card title={t("Trust assumptions")}>
          <div className="card-pad" style={{ display: "grid", gap: 12, fontSize: 13 }}>
            {trust.map((line) => (
              <div key={line} style={{ display: "flex", gap: 10 }}>
                <CheckCircle2 size={15} color="var(--text-3)" style={{ flex: "none", marginTop: 2 }} />
                <span className="muted">{line}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────────────────
   Architecture diagram — strict grid, orthogonal routing, collision-free labels
   ───────────────────────────────────────────────────────────────────────── */

const DW = 1120;
const DH = 430;
const CARD_W = 210;
const CARD_H = 124;
const COL = [24, 274, 650, 890]; // x of each card column
const ROW = [72, 262]; // y of each card row
const BRIDGE_X = 562;

type Node = { x: number; y: number; title: string; chain: "l1" | "c"; lines: string[]; strong?: boolean };

const NODES: Record<string, Node> = {
  revenue: { x: COL[0], y: ROW[0], chain: "l1", title: msg("Revenue sources"), lines: [msg("Gas fees · RewardManager"), msg("App revenue · ERC20"), msg("Sequencer & MEV share")] },
  module: { x: COL[1], y: ROW[0], chain: "l1", title: msg("Accrual Module"), lines: [msg("rateBps split → treasury"), msg("7-day time-locked config"), msg("Push, pull & native harvest")], strong: true },
  solvers: { x: COL[0], y: ROW[1], chain: "l1", title: msg("Keepers & solvers"), lines: [msg("Execute adapter swaps"), msg("Fill Dutch auctions"), msg("Call permissionless flush")] },
  convert: { x: COL[1], y: ROW[1], chain: "l1", title: msg("Conversion engine"), lines: [msg("Allow-listed DEX adapters"), msg("Decaying-price intents"), msg("Digest hash chain")] },
  receiver: { x: COL[2], y: ROW[0], chain: "c", title: msg("CLVAP Receiver"), lines: [msg("Trusted ICTT token home"), msg("Registered source chain"), msg("Origin module + AVAX remote")], strong: true },
  router: { x: COL[3], y: ROW[0], chain: "c", title: msg("Strategy Router"), lines: [msg("Allocation vector split"), msg("Atomic, dust-safe"), msg("Σ destinations = msg.value")] },
  registry: { x: COL[2], y: ROW[1], chain: "c", title: msg("Contribution Registry"), lines: [msg("Nonce nullifiers"), msg("AVAX + USD · 30/90/365d"), msg("Rate log · leaderboard()")] },
};

const SINK_ROWS = [
  { label: msg("Burn"), detail: msg("blackhole"), color: "var(--sink-burn)" },
  { label: msg("Stake"), detail: msg("sAVAX"), color: "var(--sink-stake)" },
  { label: msg("Lock"), detail: msg("1 · 2 · 4y"), color: "var(--sink-lock)" },
  { label: msg("Treasury"), detail: msg("governed"), color: "var(--sink-treasury)" },
];

const mid = (n: Node) => ({ cx: n.x + CARD_W / 2, cy: n.y + CARD_H / 2, r: n.x + CARD_W, b: n.y + CARD_H });

/** Orthogonal path through points with rounded corners. */
function ortho(pts: [number, number][], radius = 10): string {
  let d = `M${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], [x2, y2] = pts[i + 1];
    const r = Math.min(radius, Math.hypot(x1 - x0, y1 - y0) / 2, Math.hypot(x2 - x1, y2 - y1) / 2);
    const ax = x1 - Math.sign(x1 - x0) * r, ay = y1 - Math.sign(y1 - y0) * r;
    const bx = x1 + Math.sign(x2 - x1) * r, by = y1 + Math.sign(y2 - y1) * r;
    d += ` L${ax} ${ay} Q${x1} ${y1} ${bx} ${by}`;
  }
  const last = pts[pts.length - 1];
  return d + ` L${last[0]} ${last[1]}`;
}

function DiagramCard({ n }: { n: Node }) {
  const t = useT();
  return (
    <g transform={`translate(${n.x} ${n.y})`}>
      <rect width={CARD_W} height={CARD_H} rx={14} fill="var(--card)" stroke={n.strong ? "var(--text)" : "var(--line-strong)"} strokeWidth={n.strong ? 1.25 : 1} />
      <rect x={16} y={20} width={8} height={8} fill={n.chain === "c" ? "var(--brand)" : "var(--text)"} />
      <text x={32} y={28} fontSize="13" fontWeight="600" fill="var(--text)">{t(n.title)}</text>
      {n.lines.map((l, i) => (
        <text key={l} x={16} y={58 + i * 21} fontSize="11.5" fill="var(--text-2)">
          <tspan fill="var(--text-3)" fontFamily="var(--mono)">{"0" + (i + 1)}</tspan>
          <tspan dx={8}>{t(l)}</tspan>
        </text>
      ))}
    </g>
  );
}

function EdgeLabel({ x, y, text, tone = "ink" }: { x: number; y: number; text: string; tone?: "ink" | "brand" }) {
  let w = 18;
  for (const ch of text) w += /[\u1100-\uffff]/.test(ch) ? 10.5 : 6.3;
  return (
    <g transform={`translate(${x - w / 2} ${y - 11})`}>
      <rect width={w} height={22} rx={11} fill="var(--card)" stroke={tone === "brand" ? "var(--brand-line)" : "var(--line-strong)"} />
      <text x={w / 2} y={14.5} textAnchor="middle" fontFamily="var(--mono)" fontSize="10" fill={tone === "brand" ? "var(--brand-ink)" : "var(--text-2)"}>{text}</text>
    </g>
  );
}

function Edge({ id, d, tone = "ink", packets = 2, dur = 2.6, label }: { id: string; d: string; tone?: "ink" | "brand"; packets?: number; dur?: number; label?: React.ReactNode }) {
  const color = tone === "brand" ? "var(--brand)" : "var(--text)";
  return (
    <g>
      <path id={id} d={d} fill="none" stroke={tone === "brand" ? "var(--brand)" : "var(--line-strong)"} strokeWidth={tone === "brand" ? 1.5 : 1.25} markerEnd={`url(#arrow-${tone})`} />
      {Array.from({ length: packets }, (_, k) => (
        <rect key={k} x={-3} y={-3} width={6} height={6} fill={color}>
          <animateMotion dur={`${dur}s`} begin={`${(k * dur) / packets}s`} repeatCount="indefinite" rotate="auto">
            <mpath href={`#${id}`} />
          </animateMotion>
        </rect>
      ))}
      {label}
    </g>
  );
}

function Architecture() {
  const t = useT();
  const N = NODES;
  const m = Object.fromEntries(Object.entries(N).map(([k, v]) => [k, mid(v)])) as Record<keyof typeof N, ReturnType<typeof mid>>;
  const sinks = { x: COL[3], y: ROW[1] };
  const gap = 6; // stop arrows just short of the card edge
  return (
    <svg viewBox={`0 0 ${DW} ${DH}`} width="100%" style={{ minWidth: 900, display: "block" }} role="img" aria-label={t("CLVAP architecture. On the L1: revenue sources feed the Accrual Module, which feeds the conversion engine operated by keepers and solvers. Across Avalanche ICM: config travels by Teleporter and value by ICTT sendAndCall to the CLVAP Receiver on the C-Chain, which routes it through the Strategy Router to four destinations (burn, stake, lock, treasury) and records it in the Contribution Registry.")}>
      <defs>
        <pattern id="dots" width="16" height="16" patternUnits="userSpaceOnUse">
          <circle cx="1" cy="1" r="1" fill="var(--line-strong)" />
        </pattern>
        {(["ink", "brand"] as const).map((t) => (
          <marker key={t} id={`arrow-${t}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M1 1L9 5L1 9" fill="none" stroke={t === "brand" ? "var(--brand)" : "var(--text-3)"} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </marker>
        ))}
      </defs>

      <rect width={DW} height={DH} fill="url(#dots)" opacity=".55" />

      {/* zone headers + ICM bridge */}
      <g fontFamily="var(--mono)" fontSize="10.5" letterSpacing=".1em">
        <rect x={COL[0]} y={28} width={8} height={8} fill="var(--text)" />
        <text x={COL[0] + 16} y={36} fill="var(--text-2)">{t("AVALANCHE L1")}</text>
        <rect x={COL[2]} y={28} width={8} height={8} fill="var(--brand)" />
        <text x={COL[2] + 16} y={36} fill="var(--text-2)">{t("AVALANCHE C-CHAIN")}</text>
        <text x={BRIDGE_X} y={36} textAnchor="middle" fill="var(--text-3)">{t("AVALANCHE ICM")}</text>
      </g>
      <line x1={BRIDGE_X} x2={BRIDGE_X} y1={50} y2={DH - 20} stroke="var(--line-strong)" strokeDasharray="2 5" />

      {/* L1-internal edges */}
      <Edge id="e-rev" d={ortho([[m.revenue.r, m.revenue.cy], [N.module.x - gap, m.module.cy]])} />
      <Edge id="e-solv" d={ortho([[m.solvers.r, m.solvers.cy], [N.convert.x - gap, m.convert.cy]])} />
      <Edge id="e-conv" d={ortho([[m.module.cx, m.module.b], [m.convert.cx, N.convert.y - gap]])} dur={2} />

      {/* cross-chain edges: config (Teleporter) on the top row, value (ICTT) on the bottom row */}
      <Edge
        id="e-tele"
        d={ortho([[m.module.r, N.module.y + 40], [N.receiver.x - gap, N.receiver.y + 40]])}
        dur={3}
        packets={1}
        label={<EdgeLabel x={BRIDGE_X} y={N.module.y + 40} text={t("TELEPORTER · CONFIG")} />}
      />
      <Edge
        id="e-ictt"
        d={ortho([[m.convert.r, m.convert.cy], [BRIDGE_X + 62, m.convert.cy], [BRIDGE_X + 62, N.receiver.y + 88], [N.receiver.x - gap, N.receiver.y + 88]], 12)}
        tone="brand"
        dur={2.8}
        packets={3}
        label={<EdgeLabel x={(m.convert.r + BRIDGE_X + 62) / 2} y={m.convert.cy} text="ICTT SENDANDCALL" tone="brand" />}
      />

      {/* C-Chain edges */}
      <Edge id="e-route" d={ortho([[m.receiver.r, m.receiver.cy], [N.router.x - gap, m.router.cy]])} tone="brand" dur={1.6} />
      <Edge id="e-record" d={ortho([[m.receiver.cx, m.receiver.b], [m.registry.cx, N.registry.y - gap]])} dur={2} />
      <Edge id="e-sinks" d={ortho([[m.router.cx, m.router.b], [m.router.cx, sinks.y - gap]])} tone="brand" dur={1.6} />

      {Object.entries(N).map(([k, n]) => (
        <DiagramCard key={k} n={n} />
      ))}

      {/* sinks card */}
      <g transform={`translate(${sinks.x} ${sinks.y})`}>
        <rect width={CARD_W} height={CARD_H} rx={14} fill="var(--card)" stroke="var(--line-strong)" />
        {SINK_ROWS.map((s, i) => (
          <g key={s.label} transform={`translate(0 ${10 + i * 26})`}>
            {i > 0 && <line x1={14} x2={CARD_W - 14} y1={0} y2={0} stroke="var(--line)" />}
            <rect x={16} y={9} width={8} height={8} fill={s.color} />
            <text x={32} y={17} fontSize="12" fontWeight="560" fill="var(--text)">{t(s.label)}</text>
            <text x={CARD_W - 16} y={17} textAnchor="end" fontFamily="var(--mono)" fontSize="10.5" fill="var(--text-3)">{t(s.detail)}</text>
          </g>
        ))}
      </g>

      {/* legend */}
      <g transform={`translate(${COL[0]} ${DH - 22})`} fontFamily="var(--mono)" fontSize="10" fill="var(--text-3)">
        <rect y={-6} width={6} height={6} fill="var(--brand)" />
        <text x={12} y={0}>{t("VALUE (AVAX)")}</text>
        <rect x={110} y={-6} width={6} height={6} fill="var(--text)" />
        <text x={122} y={0}>{t("DATA & CONTROL")}</text>
      </g>
    </svg>
  );
}
