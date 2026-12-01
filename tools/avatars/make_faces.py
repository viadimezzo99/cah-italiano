#!/usr/bin/env python3
"""Ritaglia il volto di ogni avatar per le schede dei giocatori (quadrato 144x144, da mostrare in un cerchio).

Uso:  python3 tools/avatars/make_faces.py
Legge i ritagli senza sfondo (tools/memory/cut per i primi quattro, tools/avatars/cut per gli altri) e scrive tools/avatars/face/<nome>.png.
FACES dà, per ogni avatar, il centro (x, y) e il lato del quadrato da ritagliare, sulla carta 280x400.
Un avatar nuovo: aggiungere una riga qui e il nome in tools/avatars/order.json (se non è dei primi quattro).
"""
import pathlib
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent
TOOLS = ROOT.parent
FILL = (42, 34, 28)     # fondo scuro caldo, lo stesso dei personaggi sulla carta del profilo
SIZE = 144
FACES = {
    "gatto": (140, 70, 124),
    "cactus": (150, 82, 104),
    "patata": (156, 68, 104),
    "pinguino": (163, 125, 96),
    "sigaretta": (115, 82, 130),
    "burro": (145, 80, 138),
    "formaggio": (158, 82, 130),
    "anguria": (157, 85, 130),
}
MEMORY = {"gatto", "cactus", "patata", "pinguino"}


def main():
    out = ROOT / "face"
    out.mkdir(exist_ok=True)
    for name, (cx, cy, side) in FACES.items():
        src = (TOOLS / "memory" / "cut" if name in MEMORY else ROOT / "cut") / f"{name}.png"
        cut = Image.open(src).convert("RGBA")
        box = (round(cx - side / 2), round(cy - side / 2), round(cx + side / 2), round(cy + side / 2))
        bg = Image.new("RGBA", (side, side), FILL + (255,))
        piece = cut.crop(box)                   # le parti fuori dalla carta restano trasparenti
        bg.alpha_composite(piece, (max(0, -box[0]), max(0, -box[1])) if False else (0, 0))
        bg.convert("RGB").resize((SIZE, SIZE), Image.LANCZOS).save(out / f"{name}.png", optimize=True)
        print("ok", name)


if __name__ == "__main__":
    main()
