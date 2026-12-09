"""Add or update translations by key (the locale JSON files are the source of truth).

Usage: python scripts/i18n/add.py   - applies the NEW_STRINGS and DROP tables below, then run `npm run i18n:check`.
"""
import json, pathlib

NEW_STRINGS = {
    "Sort by": {"zh": "排序方式", "ja": "並べ替え", "ko": "정렬 기준", "fr": "Trier par", "es": "Ordenar por", "de": "Sortieren nach", "pt": "Ordenar por", "ru": "Сортировка"},
    "Rank": {"zh": "排名", "ja": "順位", "ko": "순위", "fr": "Rang", "es": "Posición", "de": "Rang", "pt": "Posição", "ru": "Место"},
    "Reverse order": {"zh": "反转顺序", "ja": "順序を逆にする", "ko": "순서 뒤집기", "fr": "Inverser l’ordre", "es": "Invertir el orden", "de": "Reihenfolge umkehren", "pt": "Inverter a ordem", "ru": "Обратный порядок"},
}

# Keys no longer used by the UI.
DROP: list[str] = []

loc = pathlib.Path(__file__).resolve().parent.parent.parent / "src" / "locales"
for f in sorted(loc.glob("*.json")):
    lang = f.stem
    d = json.loads(f.read_text(encoding="utf-8"))
    for key in DROP:
        d.pop(key, None)
    for key, tr in NEW_STRINGS.items():
        if lang in tr:
            d[key] = tr[lang]
    f.write_text(json.dumps(dict(sorted(d.items(), key=lambda kv: kv[0].lower())), ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"updated {f.name}")
