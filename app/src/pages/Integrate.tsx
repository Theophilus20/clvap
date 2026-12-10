import { useMemo, useState } from "react";
import { Boxes, Check, Coins, KeyRound, Radio, Rocket } from "lucide-react";
import { Code } from "../components/Code";
import { AllocationBar, Card, Reveal, Segmented } from "../components/Primitives";
import { fmtBps, LOCK_TIERS, packSplit, strategyOf } from "../lib/format";
import { SINKS, type Split } from "../lib/types";
import { msg, useT } from "../lib/i18n";

const STRATEGIES: { id: string; split: Split; desc: string }[] = [
  { id: "BURN", split: { burn: 10000, stake: 0, lock: 0, treasury: 0 }, desc: msg("Permanently reduce AVAX supply") },
  { id: "STAKE", split: { burn: 0, stake: 10000, lock: 0, treasury: 0 }, desc: msg("Protocol-owned security") },
  { id: "TIMELOCK", split: { burn: 0, stake: 0, lock: 10000, treasury: 0 }, desc: msg("Take AVAX out of circulation for a set term") },
  { id: "TREASURY", split: { burn: 0, stake: 0, lock: 0, treasury: 10000 }, desc: msg("Fund the ecosystem") },
  { id: "HYBRID", split: { burn: 5000, stake: 3000, lock: 2000, treasury: 0 }, desc: msg("Custom allocation vector") },
];

export function Integrate() {
  const t = useT();
  const [name, setName] = useState("MyL1");
  const [rate, setRate] = useState(1000);
  const [strategy, setStrategy] = useState("BURN");
  const [hybrid, setHybrid] = useState<Split>(STRATEGIES[4].split);
  const [tier, setTier] = useState(1);
  const [threshold, setThreshold] = useState(250);
  const [interval, setIntervalH] = useState<6 | 24 | 72>(24);
  const [tab, setTab] = useState<"deploy" | "register" | "operate">("deploy");

  const split = strategy === "HYBRID" ? hybrid : STRATEGIES.find((s) => s.id === strategy)!.split;
  const valid = split.burn + split.stake + split.lock + split.treasury === 10000;

  const code = useMemo(() => {
    const deploy = `// scripts/deploy-accrual-module.ts — run on your L1 (Hardhat 3 + viem)
import { network } from "hardhat";
import { parseEther } from "viem";

const { viem } = await network.create();
const [deployer] = await viem.getWalletClients();

const module = await viem.deployContract("AccrualModule", [
  {
    avax: AVAX_TOKEN_REMOTE,          // ICTT ERC20TokenRemote for AVAX on ${name}
    wrappedNative: WRAPPED_GAS_TOKEN, // WETH9-style wrapper of ${name}'s gas token
    teleporter: TELEPORTER_MESSENGER, // same address on every chain
    cChainBlockchainId: C_CHAIN_BLOCKCHAIN_ID,
    cChainTokenHome: AVAX_NATIVE_TOKEN_HOME,
    minRateBps: 100,                  // global bounds, immutable
    maxRateBps: 2000,
    configDelay: 7 * 86400,           // >= 7 days, enforced on-chain
  },
  L1_GOVERNANCE_TIMELOCK,             // admin
  L1_TREASURY,                        // receives the non-accrued ${fmtBps(10000 - rate)}
  ${rate},                               // accrual rate: ${fmtBps(rate)}
  { burnBps: ${split.burn}, stakeBps: ${split.stake}, lockBps: ${split.lock}, treasuryBps: ${split.treasury} }, // ${strategyOf(split)} · packed ${packSplit(split)}
  ${tier},                                  // lock tier: ${LOCK_TIERS[tier]}
  {
    receiver: CLVAP_RECEIVER,          // C-Chain
    fallbackRecipient: CLVAP_TREASURY, // ICTT fallback if the receiver rejects
    requiredGasLimit: 300_000n,
    recipientGasLimit: 2_000_000n,
    flushThreshold: parseEther("${threshold}"),
    maxFlushInterval: ${interval * 3600}, // ${interval}h
  },
]);
console.log("AccrualModule", module.address);`;

    const register = `// 1. On ${name}: route block fees to the module (Subnet-EVM RewardManager precompile)
IRewardManager(0x0200000000000000000000000000000000000004).setRewardAddress(accrualModule);

// 2. On the C-Chain: governance registers ${name} (executed through the CLVAP TimelockController)
registry.registerL1(
    ${name.toUpperCase()}_BLOCKCHAIN_ID,  // bytes32 Avalanche blockchain ID
    accrualModule,                         // origin sender authenticated by ICM
    avaxTokenRemote,                       // origin transferrer authenticated by ICTT
    "${name}"
);

// 3. On ${name}: announce the live config so the registry's rate log is ICM-authenticated
accrualModule.announceConfig();`;

    const operate = `// Revenue (any mix, all permissionless):
accrualModule.harvestNative();            // block fees credited by RewardManager
accrualModule.sync(USDC);                 // app revenue transferred directly
accrualModule.deposit(USDC, amount);      // push model

// Conversion (KEEPER_ROLE), path A: allow-listed DEX adapter, slippage-guarded
accrualModule.convert(USDC, amountIn, uniV2Adapter, minAvaxOut, deadline, abi.encode(path, deadline));

// Conversion, path B: Dutch-auction intent, filled by competing solvers
uint256 id = accrualModule.openAuction(USDC, amountIn, startOut, floorOut, 1 hours);
accrualModule.fill(id, amountIn, maxAvaxIn);   // any solver; partial fills supported

// Flush to the C-Chain once ≥ ${threshold} AVAX or every ${interval}h (anyone can call)
accrualModule.flush();

// Change rate / strategy: time-locked 7 days, then announced over Teleporter
accrualModule.proposeConfig(${Math.min(2000, rate + 200)}, Split(${split.burn}, ${split.stake}, ${split.lock}, ${split.treasury}), ${tier});
accrualModule.executeConfig();            // permissionless after the delay`;
    return { deploy, register, operate };
  }, [name, rate, split, tier, threshold, interval]);

  const steps = [
    { icon: Rocket, title: t("Deploy the Accrual Module"), body: t("One contract on your L1. Global rate bounds and the 7-day config delay can't be changed after deployment.") },
    { icon: Coins, title: t("Route revenue to it"), body: t("Point the RewardManager fee recipient at the module, or push or sync ERC20 app revenue. Only the accrual share stays, and the rest forwards to your treasury in the same transaction.") },
    { icon: KeyRound, title: t("Register with governance"), body: t("The registry links your blockchain ID to your module and AVAX remote. That link is what the receiver authenticates.") },
    { icon: Boxes, title: t("Configure conversion"), body: t("Allow-list DEX adapters for keepers, or open Dutch-auction intents that any solver can fill.") },
    { icon: Radio, title: t("Flush and verify"), body: t("Anyone can call flush. AVAX and the payload travel together in one ICTT sendAndCall, and your contributions appear on the leaderboard.") },
  ];

  return (
    <div className="container" style={{ padding: "44px 28px 64px" }}>
      <Reveal>
        <span className="label">{t("Integrate · about 30 minutes for EVM L1s")}</span>
        <h1 className="h-page" style={{ marginTop: 16 }}>{t("Integrate your L1")}</h1>
        <p className="lede">{t("Configure your Accrual Module and copy the deployment code. Your L1 keeps its own gas token and its own governance. The protocol only receives the share of revenue you choose to route.")}</p>
      </Reveal>

      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 380px) minmax(0, 1fr)", gap: 14, marginTop: 28 }} className="split-grid">
        <Card title={t("Module configuration")}>
          <div className="card-pad" style={{ display: "grid", gap: 20 }}>
            <div className="field">
              <label htmlFor="l1name">{t("L1 name")}</label>
              <input id="l1name" className="input" value={name} onChange={(e) => setName(e.target.value.replace(/[^\w]/g, "").slice(0, 24) || "MyL1")} />
            </div>

            <div className="field">
              <div className="field-row">
                <label>{t("Accrual rate")}</label>
                <span className="field-value">{fmtBps(rate)}</span>
              </div>
              <input type="range" min={100} max={2000} step={25} value={rate} onChange={(e) => setRate(Number(e.target.value))} aria-label={t("Accrual rate")} style={{ ["--pct" as string]: `${((rate - 100) / 1900) * 100}%` }} />
              <div className="faint" style={{ fontSize: 12, display: "flex", justifyContent: "space-between" }}>
                <span>{t("1% min")}</span>
                <span>{t("20% max · governance bounds")}</span>
              </div>
            </div>

            <div className="field">
              <label>{t("Strategy")}</label>
              <div style={{ display: "grid", gap: 6 }}>
                {STRATEGIES.map((s) => {
                  const on = s.id === strategy;
                  return (
                    <button
                      key={s.id}
                      onClick={() => setStrategy(s.id)}
                      aria-pressed={on}
                      style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 12px", borderRadius: 10, border: `1px solid ${on ? "var(--brand-line)" : "var(--line)"}`, background: on ? "var(--brand-soft)" : "transparent", textAlign: "left", transition: "all .15s" }}
                    >
                      <span style={{ width: 16, height: 16, borderRadius: 16, border: `1.5px solid ${on ? "var(--brand)" : "var(--text-3)"}`, display: "grid", placeItems: "center" }}>
                        {on && <span style={{ width: 8, height: 8, borderRadius: 8, background: "var(--brand)" }} />}
                      </span>
                      <span style={{ flex: 1 }}>
                        <span className="mono" style={{ fontSize: 12.5, fontWeight: 600 }}>{s.id}</span>
                        <span className="faint" style={{ display: "block", fontSize: 12 }}>{t(s.desc)}</span>
                      </span>
                      <AllocationBar split={s.id === "HYBRID" ? hybrid : s.split} width={56} />
                    </button>
                  );
                })}
              </div>
            </div>

            {strategy === "HYBRID" && (
              <div className="field">
                <div className="field-row">
                  <label>{t("Allocation vector")}</label>
                  <span className="field-value" style={{ color: valid ? undefined : "var(--critical)" }}>{fmtBps(split.burn + split.stake + split.lock + split.treasury)}</span>
                </div>
                {SINKS.map((s, i) => {
                  const k = (["burn", "stake", "lock", "treasury"] as const)[i];
                  return (
                    <div key={s.key} style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <span className="swatch" style={{ background: s.color }} />
                      <span style={{ width: 70, fontSize: 12.5 }} className="muted">{t(s.label)}</span>
                      <input type="range" min={0} max={10000} step={500} value={hybrid[k]} onChange={(e) => setHybrid({ ...hybrid, [k]: Number(e.target.value) })} aria-label={t("{sink} share", { sink: t(s.label) })} style={{ ["--pct" as string]: `${hybrid[k] / 100}%`, ["--track" as string]: s.color }} />
                      <span className="mono" style={{ width: 44, textAlign: "right", fontSize: 12 }}>{fmtBps(hybrid[k])}</span>
                    </div>
                  );
                })}
                {!valid && <div style={{ color: "var(--critical)", fontSize: 12 }}>{t("Must sum to 100%. Otherwise the module reverts with InvalidAllocation().")}</div>}
              </div>
            )}

            {split.lock > 0 && (
              <div className="field">
                <label>{t("Lock tier")}</label>
                <Segmented value={tier} onChange={setTier} label={t("Lock tier")} options={LOCK_TIERS.map((x, i) => ({ value: i, label: t(x) }))} />
              </div>
            )}

            <div className="field">
              <div className="field-row">
                <label>{t("Flush threshold")}</label>
                <span className="field-value">{threshold} AVAX</span>
              </div>
              <input type="range" min={10} max={2000} step={10} value={threshold} onChange={(e) => setThreshold(Number(e.target.value))} aria-label={t("Flush threshold")} style={{ ["--pct" as string]: `${((threshold - 10) / 1990) * 100}%` }} />
            </div>
            <div className="field">
              <label>{t("Max flush interval")}</label>
              <Segmented value={interval} onChange={setIntervalH} label={t("Max flush interval")} options={[6, 24, 72].map((h) => ({ value: h as 6 | 24 | 72, label: t("{n}h", { n: h }) }))} />
            </div>
          </div>
        </Card>

        <div style={{ display: "grid", gap: 14, alignContent: "start", minWidth: 0 }}>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12 }}>
            <Segmented value={tab} onChange={setTab} label={t("Snippet")} options={[{ value: "deploy", label: t("1 · Deploy") }, { value: "register", label: t("2 · Register") }, { value: "operate", label: t("3 · Operate") }]} />
            <span className={`badge ${valid ? "badge-good" : ""}`} style={{ marginLeft: "auto" }}>
              {valid ? <><Check size={12} /> {t("Valid config")}</> : t("Invalid allocation")}
            </span>
          </div>
          {tab === "deploy" && <Code code={code.deploy} title="deploy-accrual-module.ts" lang="TypeScript" />}
          {tab === "register" && <Code code={code.register} title="register.sol" lang="Solidity" />}
          {tab === "operate" && <Code code={code.operate} title="operate.sol" lang="Solidity" />}

          <Card title={t("Integration path")}>
            <div className="card-pad" style={{ display: "grid", gap: 0 }}>
              {steps.map((s, i) => (
                <div key={s.title} style={{ display: "grid", gridTemplateColumns: "34px 1fr", gap: 14 }}>
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
                    <span style={{ width: 30, height: 30, borderRadius: 9, display: "grid", placeItems: "center", background: "var(--bg-elev-2)", border: "1px solid var(--line-strong)" }}>
                      <s.icon size={15} />
                    </span>
                    {i < steps.length - 1 && <span style={{ flex: 1, width: 1, background: "var(--line-strong)", margin: "4px 0" }} />}
                  </div>
                  <div style={{ paddingBottom: 18 }}>
                    <div style={{ fontWeight: 600, fontSize: 13.5, marginTop: 5 }}>{s.title}</div>
                    <div className="muted" style={{ fontSize: 13, marginTop: 2 }}>{s.body}</div>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
