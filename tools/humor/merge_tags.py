#!/usr/bin/env python3
"""Scrive il campo "hum" (tipo di umorismo) nelle carte bianche di data/cards.json, dalla tabella tools/humor/tags_raw.txt.

Uso:  python3 tools/humor/merge_tags.py
Ogni riga della tabella è "numero codici": i = ignorante, f = forbito, s = sessuale, c = cupo (umorismo nero), a = assurdo, x = scorretto, t = satirico, n = nerd; il primo
codice è il principale (fino a quattro). Una carta senza riga è neutra ("hum" vuoto).
Da lanciare dopo classify_cards.mjs (che riscrive le carte): lo stesso file, un campo in più.
"""
import json, pathlib

ROOT = pathlib.Path(__file__).resolve().parents[2]
cards_path = ROOT / "data" / "cards.json"
cards = json.loads(cards_path.read_text(encoding="utf-8"))
tags = {}
for line in (ROOT / "tools" / "humor" / "tags_raw.txt").read_text(encoding="utf-8").splitlines():
    line = line.split("#")[0].strip()
    if not line:
        continue
    n, code = line.split()
    assert set(code) <= set("ifscaxtn") and 1 <= len(code) <= 4 and len(set(code)) == len(code), (n, code)
    tags[f"w{n}"] = code
ids = {c["id"] for c in cards["white"]}
assert set(tags) <= ids, sorted(set(tags) - ids)
for c in cards["white"]:
    # Le carte senza riga sono neutre in modo esplicito ("hum" vuoto): il gioco non prova a indovinarne l'umorismo dalle parole.
    c["hum"] = tags.get(c["id"], "")
cards_path.write_text(json.dumps(cards, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
print(f"{len(tags)} carte con umorismo su {len(ids)}, le altre sono neutre")
