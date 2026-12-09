import { CopyButton } from "./Primitives";
import { useT } from "../lib/i18n";

const KW = /\b(contract|function|returns|return|external|public|view|memory|calldata|new|import|from|const|await|let|struct|pragma|solidity|emit|address|uint16|uint8|uint64|uint128|uint40|bytes32|bool|true|false|export|default|type|interface)\b/;

/** Tiny tokenizer: good-enough highlighting for Solidity / TS snippets without a dependency. */
function highlight(src: string) {
  const re = /(\/\/[^\n]*)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`[^`]*`)|(\b0x[0-9a-fA-F]+\b|\b\d[\d_]*(?:\.\d+)?(?:e\d+)?\b)|(\b[A-Za-z_]\w*(?=\s*\())|(\b[A-Za-z_]\w*\b)/g;
  const out: React.ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = re.exec(src))) {
    if (m.index > last) out.push(src.slice(last, m.index));
    const [tok, c, s, n, f, w] = m;
    const cls = c ? "tok-c" : s ? "tok-s" : n ? "tok-n" : f ? "tok-f" : w && KW.test(w) ? "tok-k" : w && /^[A-Z]/.test(w) ? "tok-t" : "";
    out.push(cls ? <span key={k++} className={cls}>{tok}</span> : tok);
    last = m.index + tok.length;
  }
  out.push(src.slice(last));
  return out;
}

export function Code({ code, title, lang }: { code: string; title: string; lang?: string }) {
  const t = useT();
  return (
    <div className="code">
      <div className="code-head">
        <span style={{ display: "flex", gap: 6 }}>
          <i style={{ width: 9, height: 9, borderRadius: 9, background: "#2a2c34" }} />
          <i style={{ width: 9, height: 9, borderRadius: 9, background: "#2a2c34" }} />
          <i style={{ width: 9, height: 9, borderRadius: 9, background: "#2a2c34" }} />
        </span>
        <span className="mono">{title}</span>
        {lang && <span className="badge" style={{ height: 18 }}>{lang}</span>}
        <span style={{ marginLeft: "auto" }}>
          <CopyButton text={code} label={t("Copy code")} />
        </span>
      </div>
      <pre>
        <code>{highlight(code)}</code>
      </pre>
    </div>
  );
}
