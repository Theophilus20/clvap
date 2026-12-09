"""Split translated doc bundles (scripts/i18n/docs/<lang>.md) into docs/i18n/<lang>/<path>.md.

Bundle format: each file starts with a line `=== <relative path> ===` (e.g. `=== legal/terms.md ===`).
Usage: python scripts/i18n/split-docs.py zh ja ...
"""
import pathlib, re, sys

here = pathlib.Path(__file__).resolve().parent
root = here.parent.parent.parent
for lang in sys.argv[1:]:
    text = (here / "docs" / f"{lang}.md").read_text(encoding="utf-8")
    parts = re.split(r"^=== (.+?) ===\s*$", text, flags=re.M)
    count = 0
    for i in range(1, len(parts), 2):
        rel, body = parts[i].strip(), parts[i + 1].strip() + "\n"
        out = root / "docs" / "i18n" / lang / rel
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(body, encoding="utf-8")
        count += 1
    print(f"{lang}: wrote {count} files")
