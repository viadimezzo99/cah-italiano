#!/usr/bin/env python3
"""Scrive i campi "dom" (script della carta) e, per le nere, "fit" in data/cards.json, dalla tabella tools/humor/dom_raw.txt.

Uso:  python3 tools/humor/merge_dom.py
Lo script di una carta è il mondo in cui la frase è ambientata (nere) o che la risposta porta (bianche): vedi src/humor.js ("Script e opposizione").
Il resto delle carte non cambia. Da lanciare dopo classify_cards.mjs / merge_tags.py (che riscrivono lo stesso file).
"""
import json, pathlib

ROOT = pathlib.Path(__file__).resolve().parents[2]
cards_path = ROOT / "data" / "cards.json"
cards = json.loads(cards_path.read_text(encoding="utf-8"))
DOMS = set("ses mor cor tab irr viz sal sco lav fam cop cib via spo rel pol tvs tec sol ani sto fes gio gen".split())
rows = {}
for line in (ROOT / "tools" / "humor" / "dom_raw.txt").read_text(encoding="utf-8").splitlines():
    line = line.split("#")[0].strip()
    if not line:
        continue
    parts = line.split()
    assert parts[1] in DOMS, line
    if parts[0].startswith("b"):
        assert len(parts) == 3 and set(parts[2]) <= set("SPOAFL"), line
    else:
        assert len(parts) == 2, line
    rows[parts[0]] = parts[1:]
ids = {c["id"] for c in cards["white"]} | {c["id"] for c in cards["black"]}
assert set(rows) <= ids, sorted(set(rows) - ids)
n = 0
for c in cards["white"] + cards["black"]:
    r = rows.get(c["id"])
    if not r:
        continue
    c["dom"] = r[0]
    if c["id"].startswith("b"):
        c["fit"] = r[1]
    n += 1
cards_path.write_text(json.dumps(cards, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
print(f"{n} carte con script su {len(ids)}")
