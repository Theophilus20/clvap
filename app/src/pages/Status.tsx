import { useEffect, useState } from "react";
import { createPublicClient, http } from "viem";
import { CheckCircle2, CircleAlert, Loader2 } from "lucide-react";
import { useData, useNow } from "../lib/data";
import { timeAgo } from "../lib/format";
import { DotMatrix } from "../components/DotMatrix";
import { useT } from "../lib/i18n";

type Check = { label: string; state: "ok" | "warn" | "pending"; detail: string };

/** Live health checks against whichever data source the app is using. */
export function Status() {
  const { eco, source, deployment, status } = useData();
  const t = useT();
  const now = useNow(1000);
  const [rpc, setRpc] = useState<{ block?: bigint; latency?: number; error?: string }>({});

  useEffect(() => {
    if (!deployment) return;
    let cancelled = false;
    const ping = async () => {
      const t0 = performance.now();
      try {
        const block = await createPublicClient({ transport: http(deployment.rpcUrl) }).getBlockNumber();
        if (!cancelled) setRpc({ block, latency: Math.round(performance.now() - t0) });
      } catch (e) {
        if (!cancelled) setRpc({ error: (e as Error).message.split("\n")[0] });
      }
    };
    ping();
    const t = setInterval(ping, 5000);
    return () => { cancelled = true; clearInterval(t); };
  }, [deployment]);

  const last = eco.feed[0];
  const ref = source === "local" ? eco.now : now;
  const lastAge = last ? ref - last.at : Infinity;
  const checks: Check[] = [
    { label: t("Data source"), state: source === "simulation" || status === "ready" ? "ok" : status === "loading" ? "pending" : "warn", detail: source === "simulation" ? t("Deterministic simulation (fictional L1s)") : t("ContributionRegistry on chain {id}", { id: deployment?.chainId ?? "" }) },
    { label: t("RPC endpoint"), state: !deployment ? "ok" : rpc.error ? "warn" : rpc.block !== undefined ? "ok" : "pending", detail: !deployment ? t("Not required in simulation") : rpc.error ?? (rpc.block !== undefined ? t("block #{n} · {ms}ms", { n: String(rpc.block), ms: rpc.latency ?? 0 }) : t("pinging…")) },
    { label: t("Contribution flow"), state: lastAge < 86400 ? "ok" : "warn", detail: last ? t("last contribution {ago}", { ago: timeAgo(last.at, ref) }) : t("no contributions yet") },
    { label: t("Registered L1s"), state: eco.l1s.length > 0 ? "ok" : "warn", detail: t("{a} active of {n}", { a: eco.l1s.filter((l) => l.active).length, n: eco.l1s.length }) },
    { label: t("Price oracle"), state: eco.avaxPrice > 0 ? "ok" : "warn", detail: `AVAX ≈ $${eco.avaxPrice.toFixed(2)} ${source === "simulation" ? t("(modelled)") : t("(from recorded USD)")}` },
  ];
  const allOk = checks.every((c) => c.state === "ok");

  return (
    <div className="container" style={{ paddingTop: 56, paddingBottom: 40, maxWidth: 900 }}>
      <span className="label">{t("System status")}</span>
      <h1 style={{ margin: "18px 0 10px", fontSize: "inherit", lineHeight: 0 }}>
        <DotMatrix text={allOk ? t("OPERATIONAL") : t("DEGRADED")} dot={6} color={allOk ? "var(--good)" : "var(--critical)"} />
      </h1>
      <p className="lede" style={{ marginBottom: 32 }}>{t("These checks run live in your browser against the data source the dashboard is using right now.")}</p>
      <div className="card">
        {checks.map((c, i) => (
          <div key={c.label} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 14, padding: "16px 22px", borderTop: i ? "1px solid var(--line)" : undefined }}>
            {c.state === "ok" ? <CheckCircle2 size={18} color="var(--good)" /> : c.state === "pending" ? <Loader2 size={18} className="spin" /> : <CircleAlert size={18} color="var(--critical)" />}
            <span style={{ fontWeight: 560 }}>{c.label}</span>
            <span className="muted mono" style={{ marginLeft: "auto", fontSize: 12.5, textAlign: "right" }}>{c.detail}</span>
            <span className={`badge ${c.state === "ok" ? "badge-good" : ""}`}>{c.state === "ok" ? t("Operational") : c.state === "pending" ? t("Checking") : t("Attention")}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
