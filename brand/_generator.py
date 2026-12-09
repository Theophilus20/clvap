"""CLVAP brand generator — 'Compound' mark.
Three pixel blocks grow 1 → 2 → 3 as they rise: sovereign L1 value compounding into AVAX.
Grid: 6×6 units. Blocks: (0,5,1) (1,3,2) (3,0,3) as (x, y, size)."""
import os, sys
here = os.path.dirname(os.path.abspath(__file__))
pub = os.path.join(here, "..", "app", "public")
INK, RED, PAPER, SNOW = "#0E0E10", "#F2453D", "#EEECE8", "#FFFFFF"
BLOCKS = [(0, 5, 1), (1, 3, 2), (3, 0, 3)]

def mark(x0, y0, unit, l1, avax):
    out = []
    for i, (x, y, s) in enumerate(BLOCKS):
        fill = avax if i == 2 else l1
        out.append(f'<rect x="{x0+x*unit:g}" y="{y0+y*unit:g}" width="{s*unit:g}" height="{s*unit:g}" fill="{fill}"/>')
    return "".join(out)

def svg(w, h, body, label="CLVAP"):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" role="img" aria-label="{label}">{body}</svg>\n'

FONT = "font-family=\"'Inter Variable', Inter, 'Helvetica Neue', Arial, sans-serif\""
files = {
    "clvap-mark.svg": svg(60, 60, mark(0, 0, 10, INK, RED)),
    "clvap-mark-white.svg": svg(60, 60, mark(0, 0, 10, SNOW, RED)),
    "clvap-mark-mono-black.svg": svg(60, 60, mark(0, 0, 10, INK, INK)),
    "clvap-mark-mono-white.svg": svg(60, 60, mark(0, 0, 10, SNOW, SNOW)),
    "clvap-app-icon.svg": svg(128, 128, f'<rect width="128" height="128" rx="28" fill="{INK}"/>' + mark(31, 31, 11, SNOW, RED)),
    "clvap-app-icon-light.svg": svg(128, 128, f'<rect width="128" height="128" rx="28" fill="{PAPER}"/>' + mark(31, 31, 11, INK, RED)),
    "favicon.svg": svg(32, 32, f'<rect width="32" height="32" rx="7" fill="{INK}"/>' + mark(7, 7, 3, SNOW, RED)),
}
for name, wc, l1 in (("clvap-lockup.svg", INK, INK), ("clvap-lockup-white.svg", SNOW, SNOW)):
    files[name] = svg(262, 60, mark(0, 6, 8, l1, RED) +
        f'<text x="66" y="38" fill="{wc}" {FONT} font-size="30" font-weight="600" letter-spacing="-0.5">CLVAP</text>'
        f'<text x="67" y="52" fill="{wc}" fill-opacity=".55" font-family="ui-monospace, Menlo, Consolas, monospace" font-size="7.2" letter-spacing="1.2">CROSS-L1 VALUE ACCRUAL</text>')
for n, c in files.items():
    open(os.path.join(here, n), "w", encoding="utf-8").write(c)
    if n in ("clvap-mark.svg", "clvap-mark-white.svg", "clvap-app-icon.svg", "favicon.svg"):
        open(os.path.join(pub, n), "w", encoding="utf-8").write(c)

sheet = f'''<!doctype html><html><head><meta charset="utf-8"><title>CLVAP brand</title><style>
body{{margin:0;background:{PAPER};color:{INK};font:14px/1.5 Inter,'Helvetica Neue',Arial,sans-serif}}
.w{{max-width:1000px;margin:0 auto;padding:48px 24px}} h1{{font-size:40px;font-weight:400;letter-spacing:-.03em;margin:0}}
p{{color:#6b6b70;max-width:560px}} .g{{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;margin-top:28px}}
.c{{border-radius:18px;aspect-ratio:1.3;display:grid;place-items:center;position:relative;border:1px solid #0000000f}}
.c span{{position:absolute;left:14px;bottom:10px;font:11px ui-monospace,monospace;opacity:.55;text-transform:uppercase;letter-spacing:.08em}}
.wide{{grid-column:1/-1;aspect-ratio:auto;padding:60px 0}} .sw{{display:flex;gap:10px;margin-top:20px}} .sw div{{flex:1;border-radius:12px;padding:14px;font:12px ui-monospace,monospace}}
.story{{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-top:12px}} .story div{{background:#fff;border-radius:14px;padding:18px;font-size:13px}}
</style></head><body><div class="w">
<h1>Compound</h1>
<p>Three pixel blocks grow 1 → 2 → 3 as they rise. Each is a contribution from a sovereign L1, compounding into the next until it becomes AVAX (the red block). Growth, accrual and an avalanche, in one move.</p>
<div class="g">
<div class="c wide" style="background:#fff"><img src="clvap-lockup.svg" width="380"></div>
<div class="c" style="background:#fff"><img src="clvap-mark.svg" width="96"><span>Primary</span></div>
<div class="c" style="background:{INK}"><img src="clvap-mark-white.svg" width="96"><span style="color:#fff">Reversed</span></div>
<div class="c" style="background:{PAPER}"><img src="clvap-mark-mono-black.svg" width="96"><span>Mono</span></div>
<div class="c" style="background:#fff"><div style="display:flex;gap:16px;align-items:center"><img src="clvap-app-icon.svg" width="84"><img src="clvap-app-icon-light.svg" width="84"><img src="favicon.svg" width="24"><img src="favicon.svg" width="16"></div><span>App icon · favicon</span></div>
<div class="c wide" style="background:{INK}"><img src="clvap-lockup-white.svg" width="380"></div>
</div>
<div class="story"><div><b>1 · Contribution</b><br>A single L1 routes a share of its revenue.</div><div><b>2 · Compounding</b><br>Contributions accrue and convert, block by block.</div><div><b>3 · AVAX</b><br>Value lands on the Primary Network: burned, staked, locked.</div></div>
<div class="sw"><div style="background:{RED};color:#fff">Summit Red<br><b>{RED}</b></div><div style="background:{INK};color:#fff">Ink<br><b>{INK}</b></div><div style="background:{PAPER};border:1px solid #0001">Paper<br><b>{PAPER}</b></div><div style="background:#fff;border:1px solid #0001">Snow<br><b>{SNOW}</b></div></div>
</div></body></html>'''
open(os.path.join(here, "brand.html"), "w", encoding="utf-8").write(sheet)
print("ok", len(files))
