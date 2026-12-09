import { Download } from "lucide-react";
import { CompoundMark } from "../components/Logo";
import { DotMatrix } from "../components/DotMatrix";
import { InView } from "../components/Motion";
import { msg, useT } from "../lib/i18n";

const ASSETS = [
  { file: "clvap-mark.svg", label: msg("Mark · primary"), bg: "#fbfaf8" },
  { file: "clvap-mark-white.svg", label: msg("Mark · reversed"), bg: "#0e0e10" },
  { file: "clvap-mark-mono-black.svg", label: msg("Mark · mono"), bg: "#eeece8" },
  { file: "clvap-app-icon.svg", label: msg("App icon"), bg: "#fbfaf8" },
  { file: "clvap-lockup.svg", label: msg("Lockup"), bg: "#fbfaf8", wide: true },
  { file: "clvap-lockup-white.svg", label: msg("Lockup · reversed"), bg: "#0e0e10", wide: true },
];

export function Brand() {
  const t = useT();
  return (
    <div className="container" style={{ paddingTop: 56, paddingBottom: 40 }}>
      <span className="label">{t("Brand kit")}</span>
      <h1 className="h-page" style={{ marginTop: 16 }}>{t("Compound")}</h1>
      <p className="lede">{t("Three pixel blocks grow 1 → 2 → 3 as they rise. Each is a contribution from a sovereign L1, compounding into the next until it becomes AVAX: the red block. Hover the mark to watch it re-assemble.")}</p>

      <div className="split-grid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginTop: 36 }}>
        <div className="card" style={{ display: "grid", placeItems: "center", minHeight: 320 }}>
          <CompoundMark size={150} />
        </div>
        <div className="card" style={{ display: "grid", gridTemplateRows: "repeat(3, 1fr)", overflow: "hidden" }}>
          {[[t("1 · Contribution"), t("A single L1 routes a share of its revenue.")], [t("2 · Compounding"), t("Contributions accrue and convert, block by block.")], [t("3 · AVAX"), t("Value lands on the Primary Network: burned, staked, locked.")]].map(([title, d], i) => (
            <div key={title} style={{ padding: "20px 24px", borderTop: i ? "1px solid var(--line)" : undefined, display: "flex", alignItems: "center", gap: 18 }}>
              <svg width="44" height="44" viewBox="0 0 6 6" aria-hidden>
                {[[0, 5, 1], [1, 3, 2], [3, 0, 3]].map(([x, y, s], j) => (
                  <rect key={j} x={x} y={y} width={s} height={s} fill={j > i ? "var(--line-strong)" : j === 2 ? "var(--brand)" : "var(--text)"} />
                ))}
              </svg>
              <div><div style={{ fontWeight: 600 }}>{title}</div><div className="muted" style={{ fontSize: 13 }}>{d}</div></div>
            </div>
          ))}
        </div>
      </div>

      <h2 className="section-title" style={{ margin: "48px 0 16px" }}>{t("Assets")}</h2>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 14 }}>
        {ASSETS.map((a) => (
          <InView key={a.file}>
            <div className="card" style={{ overflow: "hidden", gridColumn: a.wide ? "span 2" : undefined }}>
              <div style={{ background: a.bg, height: 170, display: "grid", placeItems: "center", borderBottom: "1px solid var(--line)" }}>
                <img src={`/brand/${a.file}`} alt={t(a.label)} style={{ height: a.wide ? 56 : 72 }} />
              </div>
              <div style={{ display: "flex", alignItems: "center", padding: "12px 16px" }}>
                <span style={{ fontSize: 13, fontWeight: 560 }}>{t(a.label)}</span>
                <a className="icon-btn" href={`/brand/${a.file}`} download style={{ marginLeft: "auto" }} aria-label={t("Download {name}", { name: t(a.label) })}><Download size={15} /></a>
              </div>
            </div>
          </InView>
        ))}
      </div>

      <h2 className="section-title" style={{ margin: "48px 0 16px" }}>{t("Colour & type")}</h2>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 14 }}>
        {[[t("Summit Red"), "#F2453D", "#0e0e10"], [t("Ink"), "#0E0E10", "#fff"], [t("Paper"), "#EEECE8", "#0e0e10"], [t("Snow"), "#FBFAF8", "#0e0e10"]].map(([n, h, fg]) => (
          <div key={n} style={{ background: h, color: fg, borderRadius: 16, padding: 18, height: 130, display: "grid", alignContent: "end", boxShadow: "0 0 0 1px var(--line)" }}>
            <div style={{ fontWeight: 600 }}>{n}</div><div className="mono" style={{ fontSize: 12, opacity: 0.7 }}>{h}</div>
          </div>
        ))}
      </div>
      <div className="card card-pad" style={{ marginTop: 14, display: "grid", gap: 18 }}>
        <div style={{ fontSize: 40, letterSpacing: "-0.045em" }}>{t("Inter · regular, tight")}</div>
        <div className="mono" style={{ fontSize: 14 }}>{t("JetBrains Mono · labels, data, code")}</div>
        <DotMatrix text={t("DOT MATRIX · DISPLAY")} dot={4} color="var(--text)" />
      </div>
    </div>
  );
}
