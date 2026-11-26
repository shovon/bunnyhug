#!/usr/bin/env python3
"""Compile the benchmark report into one HTML file that opens on its own. No sessions, no spend.

    python3 report/standalone.py [out.html]        default: out/benchmark-report.html

report/index.html is written for a dashboard runtime that hands it data and redraws its charts. This wraps it in a
small stand-in for that runtime with the rows of report/*.json inlined. d3 comes from a CDN.
"""
import json, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else HERE.parent / "out" / "benchmark-report.html"
DATA = ("single_tasks", "sequences", "arms", "tickets", "undo_depth", "traps", "haiku20", "haiku20_tickets", "haiku20_steps")

SHELL = """<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Bunnyhug benchmark report</title>
<style>:root{--color-fg:#1c1b19;--color-fg-muted:#6b6a65;--color-bg:#fff;--color-panel:#f6f5f2;--color-border-line:#e3e1da;--color-bad:#c0392b;--cds-chart-muted:#a9a7a0;--cds-chart-grid:#ececec;--cds-chart-axis:#bbb;--cds-chart-status-critical:#c0392b;--font-anthropic-sans:system-ui;--font-anthropic-serif:Georgia}
body{margin:0;padding:24px;background:var(--color-bg);color:var(--color-fg);font:14px system-ui}</style>
<script src="https://cdnjs.cloudflare.com/ajax/libs/d3/7.9.0/d3.min.js"></script>
<script>
const DATA=/*DATA*/; const draws={}; let params={model:'opus'}; const ond=[];
window.dash={colors:['#2a78d6','#d9822b','#3a9d6e','#8a5cc2'],data:(id)=>({status:DATA[id]?'ok':'missing',data:DATA[id]||[]}),
 draw:(n,f)=>{if(f)draws[n]=f; else run();},onData:(f)=>ond.push(f),params:()=>params,setParams:(p)=>{Object.assign(params,p);run();}};
function run(){ond.forEach(f=>f());document.querySelectorAll('[data-draw]').forEach(el=>{const f=draws[el.dataset.draw]; if(f) f(el);});}
window.addEventListener('load',run); window.addEventListener('resize',run);
</script><div id="dash-root"><!--PAGE--></div></html>
"""

data = {k: json.loads((HERE / f"{k}.json").read_text())["rows"] for k in DATA}
OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text(SHELL.replace("/*DATA*/", json.dumps(data, separators=(",", ":")).replace("</", "<\\/")).replace("<!--PAGE-->", (HERE / "index.html").read_text()))
print("wrote", OUT, f"{OUT.stat().st_size:,} bytes", {k: len(v) for k, v in data.items()})
