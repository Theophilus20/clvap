import { Component, lazy, Suspense, useEffect, useState, type ComponentType, type ReactNode } from "react";
import { BrowserRouter, Route, Routes, useLocation } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import { Layout } from "./components/Layout";
import { Loader } from "./components/Loader";
import { DataProvider, useData } from "./lib/data";
import { ThemeProvider } from "./lib/theme";
import { Overview } from "./pages/Overview";
import { Leaderboard } from "./pages/Leaderboard";
import { I18nProvider, useI18n } from "./lib/i18n";

// The landing pages ship in the main bundle; every other route is its own chunk, prefetched
// once the app has booted so navigation stays instant.
const loaders: (() => Promise<unknown>)[] = [];
const CHUNK_RELOAD = "clvap-chunk-reload";
function page<K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) {
  loaders.push(load);
  return lazy(() =>
    load().then((m) => {
      sessionStorage.removeItem(CHUNK_RELOAD); // a chunk loaded: a future deploy may auto-reload again
      return { default: m[name] };
    }),
  );
}
const L1Detail = page(() => import("./pages/L1Detail"), "L1Detail");
const Simulator = page(() => import("./pages/Simulator"), "Simulator");
const Integrate = page(() => import("./pages/Integrate"), "Integrate");
const Protocol = page(() => import("./pages/Protocol"), "Protocol");
const Docs = page(() => import("./pages/Docs"), "Docs");
const Legal = page(() => import("./pages/Legal"), "Legal");
const Status = page(() => import("./pages/Status"), "Status");
const Brand = page(() => import("./pages/Brand"), "Brand");
const Support = page(() => import("./pages/Support"), "Support");
const prefetchRoutes = () => loaders.forEach((load) => void load().catch(() => {}));

/**
 * A route chunk can fail to load after a new deploy removes old hashed files, or while offline.
 * Reload once to pick up the current build; if that already happened, show a retry instead of a blank page.
 */
class ChunkBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    if (!sessionStorage.getItem(CHUNK_RELOAD)) {
      sessionStorage.setItem(CHUNK_RELOAD, "1");
      location.reload();
    }
  }
  render() {
    return this.state.failed ? <ChunkError /> : this.props.children;
  }
}

function ChunkError() {
  const { t } = useI18n();
  return (
    <div className="container" style={{ minHeight: "60vh", display: "grid", placeItems: "center", textAlign: "center" }}>
      <div>
        <p style={{ color: "var(--text-2)", marginBottom: 16 }}>{t("This page could not be loaded. Check your connection and try again.")}</p>
        <button className="btn btn-secondary" onClick={() => location.reload()}>{t("Reload")}</button>
      </div>
    </div>
  );
}

// Tab titles; they match the prerendered pages (scripts/prerender.mjs). Docs and legal pages set their own.
const FULL_TITLE = "CLVAP · Cross-L1 Value Accrual Protocol";
const TITLES: Record<string, string> = {
  "/protocol": "How the protocol works", "/integrate": "Integrate your L1", "/leaderboard": "Contribution leaderboard",
  "/simulator": "Simulator", "/status": "Status", "/brand": "Brand", "/support": "Support",
};

function AnimatedRoutes() {
  const location = useLocation();
  useEffect(() => {
    const p = location.pathname.replace(/\/+$/, "") || "/";
    if (p.startsWith("/docs") || p.startsWith("/legal")) return;
    document.title = TITLES[p] ? `${TITLES[p]} · CLVAP` : FULL_TITLE;
  }, [location.pathname]);
  const key = location.pathname.startsWith("/docs") ? "/docs" : location.pathname;
  return (
    <AnimatePresence mode="wait">
      <motion.div key={key} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}>
        <ChunkBoundary>
        <Suspense fallback={<div style={{ minHeight: "70vh" }} />}>
        <Routes location={location}>
          <Route path="/" element={<Overview />} />
          <Route path="/leaderboard" element={<Leaderboard />} />
          <Route path="/l1/:id" element={<L1Detail />} />
          <Route path="/simulator" element={<Simulator />} />
          <Route path="/integrate" element={<Integrate />} />
          <Route path="/protocol" element={<Protocol />} />
          <Route path="/docs" element={<Docs />} />
          <Route path="/docs/:slug" element={<Docs />} />
          <Route path="/legal/:page" element={<Legal />} />
          <Route path="/status" element={<Status />} />
          <Route path="/brand" element={<Brand />} />
          <Route path="/support" element={<Support />} />
          <Route path="*" element={<Overview />} />
        </Routes>
        </Suspense>
        </ChunkBoundary>
      </motion.div>
    </AnimatePresence>
  );
}

function Boot() {
  const { status } = useData();
  const { ready: i18nReady } = useI18n();
  const [fonts, setFonts] = useState(false);
  const [booted, setBooted] = useState(false);
  useEffect(() => {
    document.fonts.ready.then(() => setFonts(true));
  }, []);
  return (
    <>
      <BrowserRouter>
        <Layout>
          <AnimatedRoutes />
        </Layout>
      </BrowserRouter>
      {!booted && (
        <Loader
          ready={fonts && i18nReady && status !== "loading"}
          onDone={() => {
            setBooted(true);
            ("requestIdleCallback" in window ? requestIdleCallback : setTimeout)(prefetchRoutes);
          }}
        />
      )}
    </>
  );
}

export function App() {
  return (
    <ThemeProvider>
      <I18nProvider>
        <DataProvider>
          <Boot />
        </DataProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}
