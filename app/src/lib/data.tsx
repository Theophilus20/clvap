import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { buildSimulation, simulateTick } from "./sim";
import { fetchDeployment, type Deployment } from "./deployment";
import { mulberry32 } from "./rng";
import type { Ecosystem } from "./types";

type Source = "simulation" | "local";

interface DataState {
  eco: Ecosystem;
  source: Source;
  setSource: (s: Source) => void;
  deployment: Deployment | null;
  status: "ready" | "loading" | "error";
  error?: string;
  l1ById: (id: string) => Ecosystem["l1s"][number] | undefined;
}

const Ctx = createContext<DataState | null>(null);

export function DataProvider({ children }: { children: ReactNode }) {
  const [sim, setSim] = useState<Ecosystem>(() => buildSimulation());
  const [local, setLocal] = useState<Ecosystem | null>(null);
  const [source, setSourceState] = useState<Source>("simulation");
  const [deployment, setDeployment] = useState<Deployment | null>(null);
  const [status, setStatus] = useState<DataState["status"]>("ready");
  const [error, setError] = useState<string>();
  const rand = useRef(mulberry32(Date.now() & 0xffff));

  useEffect(() => {
    fetchDeployment().then((d) => {
      setDeployment(d);
      if (d && new URLSearchParams(location.search).get("source") === "local") setSourceState("local");
    });
  }, []);

  // simulation heartbeat: a new cross-L1 flush every few seconds
  useEffect(() => {
    if (source !== "simulation") return;
    let timer: number;
    const loop = () => {
      timer = window.setTimeout(() => {
        setSim((e) => simulateTick(e, rand.current, Math.floor(Date.now() / 1000)));
        loop();
      }, 2200 + rand.current() * 2600);
    };
    loop();
    return () => clearTimeout(timer);
  }, [source]);

  // local chain: poll the registry
  useEffect(() => {
    if (source !== "local" || !deployment) return;
    let cancelled = false;
    const load = async (first: boolean) => {
      if (first) setStatus("loading");
      try {
        const { loadLocal } = await import("./live");
        const e = await loadLocal(deployment);
        if (!cancelled) {
          setLocal(e);
          setStatus("ready");
          setError(undefined);
        }
      } catch (err) {
        if (!cancelled) {
          setStatus("error");
          setError(err instanceof Error ? err.message.split("\n")[0] : String(err));
        }
      }
    };
    load(true);
    const t = window.setInterval(() => load(false), 5000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [source, deployment]);

  const setSource = useCallback((s: Source) => setSourceState(s), []);
  const eco = source === "local" && local ? local : sim;
  const byId = useMemo(() => new Map(eco.l1s.map((l) => [l.id, l])), [eco]);

  const value = useMemo<DataState>(
    () => ({ eco, source, setSource, deployment, status, error, l1ById: (id) => byId.get(id) }),
    [eco, source, setSource, deployment, status, error, byId],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useData() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useData outside DataProvider");
  return v;
}

/** Re-render every `ms` so relative timestamps stay fresh. */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => {
    const t = setInterval(() => setNow(Math.floor(Date.now() / 1000)), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}
