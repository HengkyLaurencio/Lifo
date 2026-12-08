"""Bikin design system bisa dibuka lokal: tokens.css, <link> di tiap preview, dan index.html.
Jalankan ulang setelah tokens.json atau komponen berubah:  python design-system/build.py"""
import json, os, re, html

ROOT = os.path.dirname(os.path.abspath(__file__))
COMP = os.path.join(ROOT, "components")
t = json.load(open(os.path.join(ROOT, "tokens.json"), encoding="utf-8"))

# 1. tokens.css: variabel tetap di :root, variabel bertema per [data-theme]
fixed, light, dark = [], [], []
for group in ("color", "spacing", "radius", "shadow"):
    for tok in t[group]["tokens"]:
        v = tok["value"]
        if isinstance(v, dict):
            light.append(f"  --{tok['name']}: {v['light']};")
            dark.append(f"  --{tok['name']}: {v['dark']};")
        else:
            v = re.sub(r"^\{([\w-]+)\}$", r"var(--\1)", v)  # referensi token, mis. {action}
            fixed.append(f"  --{tok['name']}: {v};")
for k, v in t["type"]["families"].items():
    fixed.append(f"  --font-{k}: {v};")
css = (":root {\n" + "\n".join(fixed) + "\n}\n"
       ":root, [data-theme=\"light\"] {\n" + "\n".join(light) + "\n}\n"
       "[data-theme=\"dark\"] {\n" + "\n".join(dark) + "\n}\n")
open(os.path.join(ROOT, "tokens.css"), "w", encoding="utf-8", newline="\n").write(css)

# 2. <link> + tema dari hash URL (#dark) di tiap preview; idempoten
HEAD = ('<link rel="stylesheet" href="../../tokens.css"><link rel="stylesheet" href="../bundle.css">'
        '<script>(onhashchange=()=>document.documentElement.dataset.theme=location.hash.slice(1)||"light")()</script>')
cards = []
for name in sorted(os.listdir(COMP)):
    p = os.path.join(COMP, name, "preview.html")
    if not os.path.isfile(p):
        continue
    s = open(p, encoding="utf-8").read()
    if "../bundle.css" not in s:
        s = s.replace("<head>", "<head>" + HEAD, 1)
        open(p, "w", encoding="utf-8", newline="\n").write(s)
    meta = re.search(r"@dsCard([^>]*)-->", s).group(1)
    get = lambda k, d=None: (re.search(k + r'="?([\w ]+?)"?(?:\s|$)', meta) or [None, d])[1]
    cards.append(dict(name=name, group=get("group", "Lainnya"), page=" page" in meta,
                      w=int(get("width", 0)), h=int(get("height", 200))))

# 3. index.html: semua komponen per grup, dengan tombol tema
order = ["Mockup", "Fondasi", "Identitas", "Layout", "Navigasi", "Aksi", "Form", "Data", "List",
         "Grafik", "Modul", "Status", "Feedback", "Overlay", "Lainnya"]
groups = {}
for c in cards:
    groups.setdefault(c["group"], []).append(c)
body = []
for g in sorted(groups, key=lambda g: order.index(g) if g in order else 99):
    body.append(f'<h2>{html.escape(g)}</h2><div class="grid">')
    for c in groups[g]:
        wide = ' class="card wide"' if c["page"] else ' class="card"'
        style = f'width:{c["w"]}px;height:{c["h"]}px' if c["page"] else f'height:{c["h"]}px'
        src = f'components/{c["name"]}/preview.html'
        body.append(f'<section{wide}><header><b>{c["name"]}</b>'
                    f'<a href="{src}" target="_blank">buka</a> · <a href="components/{c["name"]}/README.md">README</a></header>'
                    f'<div class="frame"><iframe data-src="{src}" style="{style}" loading="lazy" title="{c["name"]}"></iframe></div></section>')
    body.append("</div>")

page = f"""<!doctype html>
<html lang="id"><head><meta charset="utf-8"><title>Lifo Design System</title>
<link rel="stylesheet" href="tokens.css"><link rel="stylesheet" href="components/bundle.css">
<style>
body{{padding:24px 32px;max-width:1700px;margin:0 auto}}
.top{{display:flex;align-items:center;gap:16px;justify-content:space-between}}
h1{{font-family:var(--font-display);margin:0}} h2{{font-family:var(--font-display);margin:32px 0 12px}}
.grid{{display:grid;grid-template-columns:repeat(auto-fill,minmax(420px,1fr));gap:16px}}
.card{{background:var(--surface);border-radius:var(--radius-lg);overflow:hidden;box-shadow:var(--shadow-card)}}
.card.wide{{grid-column:1/-1}}
.card header{{display:flex;gap:8px;align-items:center;padding:12px 16px;border-bottom:1px solid var(--line);color:var(--ink-muted);font-size:13px}}
.card header b{{color:var(--ink);margin-right:auto}} .card a{{color:var(--ink-muted)}}
.frame{{overflow:auto}} iframe{{display:block;border:0;width:100%}}
.toggle button{{font:inherit;padding:8px 14px;border-radius:var(--radius-pill);border:1px solid var(--line-strong);background:var(--surface);color:var(--ink);cursor:pointer}}
.toggle button[aria-pressed=true]{{background:var(--action);color:var(--on-action);border-color:var(--action)}}
</style></head>
<body>
<div class="top"><h1>Lifo Design System</h1>
<div class="toggle" role="group" aria-label="Tema"><button data-t="light">Terang</button> <button data-t="dark">Gelap</button></div></div>
<p style="color:var(--ink-muted)">{len(cards)} komponen. Aturan pemakaian: <a href="README.md">README.md</a>. Dibuat oleh build.py, jangan diedit manual.</p>
{''.join(body)}
<script>
function setTheme(t){{
  document.documentElement.dataset.theme=t; localStorage.lifoTheme=t;
  document.querySelectorAll('.toggle button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.t===t));
  document.querySelectorAll('iframe').forEach(f=>f.src=f.dataset.src+'#'+t);
}}
document.querySelectorAll('.toggle button').forEach(b=>b.onclick=()=>setTheme(b.dataset.t));
setTheme(localStorage.lifoTheme||'light');
</script>
</body></html>
"""
open(os.path.join(ROOT, "index.html"), "w", encoding="utf-8", newline="\n").write(page)
print(f"tokens.css, {len(cards)} preview, index.html OK")
