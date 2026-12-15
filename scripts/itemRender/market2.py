"""Imagens dos itens liberados no mercado em 2026-12-15 (pena e packs de joias).

- Loch's Feather (13:14 +0): Quest04.bmd.
- Crest of Monarch (13:14 +1): o client desenha MODEL_EVENT+16 = DarkLordSleeve.bmd.
- Packs de Bless/Soul (12:30/12:31, Lahap) e de Life (14:90, /pack): três
  joias empilhadas do modelo da joia avulsa (Jewel01, Jewel02 e Jewel91, que
  usa a mesma textura wolf02 da Jewel of Life).
As asas de 2º nível e a Cape of Lord já tinham imagem em "Capas e Asas".

    python market2.py [pasta de saída]
"""
import os
import sys
from render import render

D = sys.argv[1] if len(sys.argv) > 1 else r"C:\projects\mu-api\docs\imgs_shop"
JEWEL = [["x", -90], ["y", 30], ["x", 15], ["z", -25]]
FEATHER = [["x", -90], ["z", 45], ["x", 15]]
CREST = [["x", -90], ["y", 30], ["x", 15]]

os.makedirs(os.path.join(D, "Outros"), exist_ok=True)
os.makedirs(os.path.join(D, "Jewels"), exist_ok=True)

render("Quest04", FEATHER, os.path.join(D, "Outros", "Loch's Feather.jpg"), box=(70, 105), yoff=2)
render("DarkLordSleeve", CREST, os.path.join(D, "Outros", "Crest of Monarch.jpg"), box=(70, 90), yoff=2)
print("Loch's Feather, Crest of Monarch")

# Pilha: duas joias atrás (esquerda e direita, mais acima) e uma na frente.
PACKS = [("Pack of Jewel of Bless", "Jewel01", 1.0), ("Pack of Jewel of Soul", "Jewel02", 1.0),
         ("Pack of Jewel of Life", "Jewel91", 1.7)]
for name, model, bright in PACKS:
    out = os.path.join(D, "Jewels", name + ".jpg")
    render(model, JEWEL, out, box=(40, 58), yoff=-14, xoff=-14, bright=bright)
    render(model, JEWEL, out, box=(40, 58), yoff=-14, xoff=14, bright=bright, base=out)
    render(model, JEWEL, out, box=(46, 66), yoff=14, bright=bright, base=out)
    print(name)
