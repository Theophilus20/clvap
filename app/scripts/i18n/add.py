"""Add or update translations by key (the locale JSON files are the source of truth).

Usage: python scripts/i18n/add.py   - applies the ADD and DROP tables below, then run `npm run i18n:check`.
"""
import json, pathlib

ADD: dict[str, dict[str, str]] = {}

# Keys no longer used by the UI.
DROP: list[str] = [
    "Email us",
    "Prefer email? Write to the team directly. Send vulnerabilities only to the security address.",
    "General",
]

loc = pathlib.Path(__file__).resolve().parent.parent.parent / "src" / "locales"
for f in sorted(loc.glob("*.json")):
    lang = f.stem
    d = json.loads(f.read_text(encoding="utf-8"))
    for key in DROP:
        d.pop(key, None)
    for key, tr in ADD.items():
        if lang in tr:
            d[key] = tr[lang]
    f.write_text(json.dumps(dict(sorted(d.items(), key=lambda kv: kv[0].lower())), ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"updated {f.name}")
