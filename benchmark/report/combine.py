#!/usr/bin/env python3
"""Put the two compiled reports into one HTML file, a tab each. No sessions, no spend.

    python3 report/combine.py        reads out/benchmark-report.html and out/judging-the-judges.html, writes out/index.html

Each report is a whole page of its own, with its own styles and scripts, so each sits in a frame inside the one file.
"""
import html
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "out"
PARTS = (("benchmark", "What the benchmark counted", "benchmark-report.html"), ("judges", "Checking the judges", "judging-the-judges.html"))

page = """<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Bunnyhug against Ponytail, Ken and no skill</title>
<style>
html, body { height: 100%; margin: 0; }
body { display: flex; flex-direction: column; font: 15px system-ui, sans-serif; background: #fcfcfb; color: #1b1a18; }
nav { display: flex; gap: 4px; padding: 8px 12px 0; border-bottom: 1px solid #e4e1db; flex: none; overflow-x: auto; }
nav button { font: inherit; padding: 8px 14px; border: 1px solid #e4e1db; border-bottom: 0; border-radius: 8px 8px 0 0; background: #f1efea; color: inherit; cursor: pointer; white-space: nowrap; }
nav button[aria-selected="true"] { background: #fff; font-weight: 600; }
iframe { flex: 1; width: 100%; border: 0; min-height: 0; }
iframe[hidden] { display: none; }
@media (prefers-color-scheme: dark) { body { background: #1a1a19; color: #f0efec; } nav { border-color: #34332f; } nav button { background: #242422; border-color: #34332f; } nav button[aria-selected="true"] { background: #34332f; } }
</style>
<nav role="tablist">TABS</nav>
FRAMES
<script>
document.querySelectorAll('nav button').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('nav button').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
  document.querySelectorAll('iframe').forEach((f) => { f.hidden = f.id !== b.dataset.frame; });
}));
</script></html>
"""
tabs = "".join(f'<button role="tab" data-frame="{k}" aria-selected="{"true" if i == 0 else "false"}">{html.escape(title)}</button>' for i, (k, title, _) in enumerate(PARTS))
frames = "\n".join(f'<iframe id="{k}" title="{html.escape(title)}"{"" if i == 0 else " hidden"} srcdoc="{html.escape((OUT / f).read_text(), quote=True)}"></iframe>' for i, (k, title, f) in enumerate(PARTS))
(OUT / "index.html").write_text(page.replace("TABS", tabs).replace("FRAMES", frames))
print("wrote", OUT / "index.html", f"{(OUT / 'index.html').stat().st_size:,} bytes")
