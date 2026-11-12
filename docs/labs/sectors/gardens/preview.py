"""Сектор «Дрейфующие сады»: контактный лист preview.png.

Запуск из корня репо:  python3 docs/labs/sectors/gardens/preview.py
Нужны rsvg-convert и Pillow. Читает тела из своего каталога и образцы из assets/ (только чтение).
"""
import io, json, os, re, subprocess
from PIL import Image, ImageChops, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", "..", ".."))
THEMES = [("Тихая ночь", "#0B1026", "#1B2550"), ("Синтвейв", "#0A0124", "#52106E"), ("Алая тревога", "#1A0000", "#7A0A1E")]
# рискованные пары: новый вид → существующие, с которыми он может путаться
RISKS = [
    ("ast-spore", ["star-spiky", "planet-spiky"]),
    ("junk-overgrown", ["junk-probe", "junk-satellite"]),
    ("planet-moss", ["nursery:ast-dust", "planet-toxic", "planet-jungle"]),
    ("anom-whale", ["ship-organic", "anom-water"]),
    ("anom-bloom", ["star-yellow", "planet-crystal"]),
    ("star-lantern", ["star-orange", "junk-capsule"]),
    ("planet-firefly", ["planet-dead", "blackhole"]),
    ("comet-seed", ["comet-wide", "comet-ghost"]),
    ("planet-isle", ["ast-rock", "planet-jungle"]),
    ("ast-coral", ["ast-geode", "planet-crystal"]),
]
# туманности: сектора 2–5 (STYLE.md) и новые (content-v2.md); пятно 1 внизу слева, пятно 2 вверху справа
NEBULAE = [("2 Туманность", "#7A5CFF", "#2FD6C4"), ("3 Пояс гигантов", "#FF8A4D", "#FFC46B"),
           ("4 Горячий рукав", "#FF4D8D", "#FF9A3D"), ("5 Край галактики", "#4D6BFF", "#E8F0FF"),
           ("Ясли", "#3DDC97", "#FFCF5C"), ("Руины", "#D9B98A", "#3B3FA8"), ("Гавань", "#8FA3C8", "#FFB45C"),
           ("Шторм", "#5A8CA8", "#F2F07A")]
# 5-й столбец: сады как в запросе (A) и запасной вариант с розовым вместо кораллового (B)
NEBULAE[4:4] = [("Сады A (штаб)", "#8FD16B", "#FF8F7A")]
NEBULAE.append(("Сады B (запас)", "#8FD16B", "#FF8FC0"))
GARDENS = ("#8FD16B", "#FF8F7A")  # зелёное внизу слева, коралловое вверху справа

FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
font = lambda s: ImageFont.truetype(FONT, s)
mine = {s["id"]: s for s in json.load(open(os.path.join(HERE, "species.json")))}
old = {s["id"]: s for s in json.load(open(os.path.join(ROOT, "assets", "species.json")))}
_cache = {}


def rsvg(svg, size):
    key = (svg, size)
    if key not in _cache:
        png = subprocess.run(["rsvg-convert", "-w", str(size), "-h", str(size)], input=svg.encode(), capture_output=True, check=True).stdout
        _cache[key] = Image.open(io.BytesIO(png)).convert("RGBA")
    return _cache[key]


def find(ref):
    """ref: 'id' (свой или из assets) либо 'slug:id' (черновик соседнего сектора). → (svg, species) или None."""
    if ":" in ref:
        slug, id_ = ref.split(":")
        base = os.path.join(HERE, "..", slug)
        try:
            sp = {s["id"]: s for s in json.load(open(os.path.join(base, "species.json")))}[id_]
            return open(os.path.join(base, "bodies", id_ + ".svg")).read(), sp
        except (OSError, KeyError, ValueError):
            return None
    if ref in mine:
        return open(os.path.join(HERE, "bodies", ref + ".svg")).read(), mine[ref]
    return open(os.path.join(ROOT, "assets", "bodies", ref + ".svg")).read(), old[ref]


def body(ref, size, pal=0):
    svg, sp = find(ref)
    p = sp["palettes"][min(pal, len(sp["palettes"]) - 1)]
    for k, v in p.items():
        svg = svg.replace("{" + k + "}", v)
    return rsvg(svg, size)


def silhouette(ref, size):
    """Чёрный силуэт: альфа > 0,5 (свечение α .12 + .2 отсекается, стекло α .55 остаётся)."""
    a = body(ref, size * 4).getchannel("A").point(lambda v: 255 if v > 128 else 0).resize((size, size), Image.LANCZOS)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.putalpha(a)
    return out


def gradient(w, h, top, bottom):
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}"><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">'
           f'<stop offset="0" stop-color="{top}"/><stop offset="1" stop-color="{bottom}"/></linearGradient>'
           f'<rect width="{w}" height="{h}" fill="url(#g)"/></svg>')
    png = subprocess.run(["rsvg-convert"], input=svg.encode(), capture_output=True, check=True).stdout
    return Image.open(io.BytesIO(png)).convert("RGBA")


def nebula(w, h, c1, c2, alpha=.25):
    """Фон «Тихая ночь» + 2 мягких пятна ADD: c1 внизу слева, c2 вверху справа."""
    bg = gradient(w, h, THEMES[0][1], THEMES[0][2]).convert("RGB")
    r = int(w * .62)
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}"><rect width="{w}" height="{h}" fill="#000"/>'
           + "".join(f'<radialGradient id="g{i}"><stop offset="0" stop-color="{col}" stop-opacity="{alpha}"/>'
                     f'<stop offset="1" stop-color="{col}" stop-opacity="0"/></radialGradient>'
                     f'<circle cx="{x}" cy="{y}" r="{r}" fill="url(#g{i})"/>'
                     for i, (col, x, y) in enumerate(((c1, w * .22, h * .72), (c2, w * .78, h * .24)))) + "</svg>")
    png = subprocess.run(["rsvg-convert"], input=svg.encode(), capture_output=True, check=True).stdout
    return ImageChops.add(bg, Image.open(io.BytesIO(png)).convert("RGB")).convert("RGBA")


def main():
    ids = list(mine)
    COL, PAD, W = 172, 24, 24 * 2 + 172 * 10
    rows = [(160, 0, "160 px"), (80, 0, "80"), (60, 0, "60"), (80, 1, "80, палитра 2")]
    panel_h = 30 + sum(s + 14 for s, _, _ in rows) + 10
    sil_h = 40 + 80 + 14 + 60 + 20
    risk_h = 40 + 5 * 112
    last_h = 500
    H = PAD + 3 * (panel_h + 16) + sil_h + 16 + risk_h + 16 + last_h + PAD
    img = Image.new("RGBA", (W, H), "#05070F")
    d = ImageDraw.Draw(img)
    y = PAD
    # --- контактные листы на трёх фонах ---
    for name, top, bottom in THEMES:
        img.alpha_composite(gradient(W - 2 * PAD, panel_h, top, bottom), (PAD, y))
        d.text((PAD + 10, y + 6), f"«{name}» {top} → {bottom}", font=font(15), fill="#F4F6FF")
        yy = y + 30
        for size, pal, label in rows:
            for i, id_ in enumerate(ids):
                img.alpha_composite(body(id_, size, pal), (PAD + i * COL + (COL - size) // 2, yy))
            d.text((PAD + 6, yy + size - 14), label, font=font(11), fill="#A9B1E0")
            yy += size + 14
        y += panel_h + 16
    # --- силуэты ---
    d.rectangle((PAD, y, W - PAD, y + sil_h), fill="#C9CED8")
    d.text((PAD + 10, y + 8), "Чёрные силуэты, 80 и 60 px (как закрытая карточка)", font=font(15), fill="#0B1026")
    for i, id_ in enumerate(ids):
        x = PAD + i * COL
        img.alpha_composite(silhouette(id_, 80), (x + (COL - 80) // 2, y + 36))
        img.alpha_composite(silhouette(id_, 60), (x + (COL - 60) // 2, y + 36 + 94))
        d.text((x + COL // 2, y + sil_h - 8), id_, font=font(11), fill="#0B1026", anchor="mb")
    y += sil_h + 16
    # --- риски путаницы ---
    cw = (W - 2 * PAD) // 2
    img.alpha_composite(gradient(W - 2 * PAD, risk_h, THEMES[0][1], THEMES[0][2]), (PAD, y))
    d.text((PAD + 10, y + 8), "Риски путаницы: новый вид (слева) и существующие — 80 px, 60 px, силуэт 60 px", font=font(15), fill="#F4F6FF")
    for n, (id_, others) in enumerate(RISKS):
        x0, y0 = PAD + (n % 2) * cw + 10, y + 40 + (n // 2) * 112
        for k, ref in enumerate([id_] + [o for o in others if find(o)]):
            x = x0 + k * 215
            if k == 1:
                d.line((x - 8, y0 + 4, x - 8, y0 + 84), fill="#A9B1E0", width=1)
            img.alpha_composite(body(ref, 80), (x, y0))
            img.alpha_composite(body(ref, 60), (x + 82, y0 + 10))
            d.rounded_rectangle((x + 144, y0 + 10, x + 204, y0 + 70), 6, fill="#C9CED8")
            img.alpha_composite(silhouette(ref, 60), (x + 144, y0 + 10))
            d.text((x + 4, y0 + 84), ref.split(":")[-1], font=font(11), fill="#F4F6FF" if k == 0 else "#A9B1E0")
    y += risk_h + 16
    # --- эмблема, сцена карты, туманность ---
    d.rectangle((PAD, y, W - PAD, y + last_h), fill="#101533")
    emb = open(os.path.join(HERE, "emblem.svg")).read()
    d.text((PAD + 10, y + 8), "Эмблема: 24 и 88 px; рядом сектора 1–5", font=font(15), fill="#F4F6FF")
    d.rounded_rectangle((PAD + 10, y + 40, PAD + 400, y + 150), 28, fill="#1B1F4A")
    img.alpha_composite(rsvg(emb, 88), (PAD + 26, y + 51))
    d.rounded_rectangle((PAD + 140, y + 76, PAD + 380, y + 116), 20, fill="#161B3F")
    img.alpha_composite(rsvg(emb, 24), (PAD + 150, y + 84))
    for n in range(1, 6):
        e = open(os.path.join(ROOT, "assets", "emblems", f"sector-{n}.svg")).read()
        img.alpha_composite(rsvg(e, 24), (PAD + 150 + n * 34, y + 84))
        img.alpha_composite(rsvg(e, 48), (PAD + 10 + (n - 1) * 56, y + 164))
    img.alpha_composite(rsvg(emb, 48), (PAD + 10 + 5 * 56, y + 164))
    # сцена карты на тумане
    d.text((PAD + 10, y + 232), "Сцена карты, 160 px и 80 px, туман #1A1F3D; справа region-3", font=font(15), fill="#F4F6FF")
    d.rectangle((PAD + 10, y + 258, PAD + 560, y + 258 + 200), fill="#1A1F3D")
    reg = open(os.path.join(HERE, "region.svg")).read()
    img.alpha_composite(rsvg(reg, 160), (PAD + 30, y + 278))
    img.alpha_composite(rsvg(reg, 80), (PAD + 210, y + 318))
    img.alpha_composite(rsvg(open(os.path.join(ROOT, "assets", "map", "region-3.svg")).read(), 160), (PAD + 370, y + 278))
    # туманность сектора с телами + соседи
    x0 = PAD + 600
    d.text((x0, y + 8), f"Туманность {GARDENS[0]} (внизу слева) + {GARDENS[1]} (вверху справа), ADD α .25, тела 72 px; справа — другие сектора", font=font(15), fill="#F4F6FF")
    img.alpha_composite(nebula(260, 440, *GARDENS), (x0, y + 40))
    # худшие случаи: зелёные тела на зелёном пятне, коралл и фонарик — на коралловом
    spots = [(14, 316), (10, 176), (96, 360), (88, 96), (12, 16), (170, 280), (166, 20), (88, 236), (176, 150), (176, 362)]
    for id_, (sx, sy) in zip(ids, spots):
        img.alpha_composite(body(id_, 72), (x0 + sx, y + 40 + sy))
    for n, (name, c1, c2) in enumerate(NEBULAE):
        x, yy = x0 + 280 + (n % 5) * 150, y + 40 + (n // 5) * 226
        img.alpha_composite(nebula(120, 204, c1, c2), (x, yy))
        d.text((x + 6, yy + 4), name, font=font(11), fill="#F4F6FF")
        d.text((x + 6, yy + 186), c1, font=font(11), fill=c1)
        d.text((x + 62, yy + 20), c2, font=font(11), fill=c2)
    img.convert("RGB").save(os.path.join(HERE, "preview.png"), optimize=True)
    print("preview.png", img.size)


if __name__ == "__main__":
    main()
