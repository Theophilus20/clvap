"""Build src/locales/<lang>.json from scripts/i18n-keys.json + scripts/i18n/<lang>.py (index-aligned lists).

Usage: python scripts/i18n/build.py zh ja ko ...
Fails if a list's length differs from the key count, or a placeholder set differs at any index.
"""
import json, re, sys, importlib.util, pathlib

here = pathlib.Path(__file__).resolve().parent
app = here.parent.parent
keys = json.loads((here.parent / "i18n-keys.json").read_text(encoding="utf-8"))
ph = lambda s: sorted(re.findall(r"\{\w+\}", s))

ok = True
for lang in sys.argv[1:]:
    spec = importlib.util.spec_from_file_location(lang, here / f"{lang}.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    T = mod.T
    if len(T) != len(keys):
        print(f"✖ {lang}: {len(T)} translations for {len(keys)} keys")
        ok = False
        continue
    bad = [(i, k, v) for i, (k, v) in enumerate(zip(keys, T)) if ph(k) != ph(v)]
    if bad:
        ok = False
        print(f"✖ {lang}: placeholder mismatch (likely misalignment) at:")
        for i, k, v in bad[:8]:
            print(f"   [{i}] {k!r} → {v!r}")
        continue
    out = dict(zip(keys, T))
    (app / "src" / "locales" / f"{lang}.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"✔ {lang}: {len(out)} strings")
sys.exit(0 if ok else 1)
