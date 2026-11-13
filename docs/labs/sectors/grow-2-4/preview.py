"""Контактный лист новых видов секторов 2–4 (запрос №9) -> preview.png.

Запуск из корня репо:  python3 docs/labs/sectors/grow-2-4/preview.py
Нужны rsvg-convert и Pillow. Читает черновики из своего каталога и существующие тела из assets/.
"""
import io
import json
import os
import subprocess

from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", "..", ".."))
K = 2  # масштаб листа: размеры в подписях — логические px, пиксели ×2 (как телефон с DPR 2)
THEMES = [("Тихая ночь", "#0B1026", "#1B2550"), ("Синтвейв", "#0A0124", "#52106E"),
          ("Алая тревога", "#1A0000", "#7A0A1E")]
SIZES = [160, 80, 60]
RISK = {  # новый вид -> существующие, с которыми может путаться (риски запроса №9)
    "meteor-shower": ["meteor", "meteor-bolide"],
    "planet-moonlet": ["planet-ring", "planet-ice"],
    "ast-twin": ["ast-swarm", "ast-rock"],
    "star-white": ["star-blue", "star-pulsar"],
    "anom-prism": ["anom-wormhole", "planet-glass"],
    "star-ringed": ["planet-ring", "star-yellow"],
    "planet-ash": ["planet-dead", "planet-gas"],
    "planet-vent": ["planet-lava", "planet-rock"],
    "ast-ember": ["planet-lava", "ast-iron"],
    "junk-shield": ["junk-capsule", "junk-probe"],
    "anom-fountain": ["anom-water", "anom-eye"],
    "star-magnet": ["star-pulsar", "anom-wormhole"],
}
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
_cache = {}


def rgb(h):
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))


def raster(svg, px):
    key = (svg, px)
    if key not in _cache:
        out = subprocess.run(["rsvg-convert", "-w", str(px * K), "-h", str(px * K)], input=svg.encode(),
                             capture_output=True, check=True).stdout
        _cache[key] = Image.open(io.BytesIO(out)).convert("RGBA")
    return _cache[key]


def body(path, pal, px):
    svg = open(path).read()
    for k, v in pal.items():
        svg = svg.replace("{" + k + "}", v)
    return raster(svg, px)


def silhouette(img):
    """Чёрный силуэт: всё, что заметно (alpha > 40 %), без свечения."""
    a = img.getchannel("A").point(lambda v: 255 if v > 102 else 0)
    out = Image.new("RGBA", img.size, (0, 0, 0, 0))
    out.paste((10, 12, 24, 255), mask=a)
    return out


def gradient(w, h, top, bottom):
    t, b = rgb(top), rgb(bottom)
    col = Image.new("RGB", (1, h))
    for y in range(h):
        f = y / max(h - 1, 1)
        col.putpixel((0, y), tuple(round(t[i] + (b[i] - t[i]) * f) for i in range(3)))
    return col.resize((w, h))


def blob(size, color, alpha):
    """Мягкое пятно как nebula-blob: ступени, ADD."""
    im = Image.new("RGB", (size, size))
    d = ImageDraw.Draw(im)
    steps = 14
    for i in range(steps):
        r = size / 2 * (1 - i / steps)
        f = alpha * (i + 1) / steps
        d.ellipse([size / 2 - r, size / 2 - r, size / 2 + r, size / 2 + r], fill=tuple(round(c * f) for c in rgb(color)))
    return im


def add(dst, src, x, y):
    from PIL import ImageChops
    box = (x, y, x + src.width, y + src.height)
    dst.paste(ImageChops.add(dst.crop(box), src), box)


def main():
    sp = json.load(open(os.path.join(HERE, "species.json")))
    old = {s["id"]: s for s in json.load(open(os.path.join(ROOT, "assets", "species.json")))}
    f1, f2 = ImageFont.truetype(FONT, 13 * K), ImageFont.truetype(FONT, 10 * K)

    row_h, label_w = 172, 150
    theme_w = sum(SIZES) + 36
    sil_w, risk_w = 310, 420
    w = label_w + theme_w * 3 + 100 + sil_w + risk_w
    top = 44
    bottom = 24
    h = top + row_h * len(sp) + bottom
    sheet = Image.new("RGB", (w * K, h * K), "#05060F")
    d = ImageDraw.Draw(sheet)

    def text(x, y, s, f=f2, fill="#A9B1E0"):
        d.text((x * K, y * K), s, font=f, fill=fill)

    x0 = label_w
    for name, a, b in THEMES:
        sheet.paste(gradient(theme_w * K - 8, row_h * len(sp) * K, a, b), (x0 * K, top * K))
        text(x0 + 8, 14, f"{name}: 160 / 80 / 60 px", f1, "#F4F6FF")
        x0 += theme_w
    pal2_x = x0
    sheet.paste(gradient(100 * K - 8, row_h * len(sp) * K, THEMES[0][1], THEMES[0][2]), (pal2_x * K, top * K))
    text(pal2_x + 6, 14, "палитра 2", f1, "#F4F6FF")
    sil_x = pal2_x + 100
    d.rectangle([sil_x * K, top * K, (sil_x + sil_w) * K - 8, (top + row_h * len(sp)) * K], fill="#E6E9FF")
    text(sil_x + 8, 14, "силуэты 160 / 80 / 60", f1, "#F4F6FF")
    risk_x = sil_x + sil_w
    sheet.paste(gradient(risk_w * K, row_h * len(sp) * K, THEMES[0][1], THEMES[0][2]), (risk_x * K, top * K))
    text(risk_x + 8, 14, "с чем может путаться (80 px, силуэт 60 px)", f1, "#F4F6FF")

    for i, s in enumerate(sp):
        y = top + i * row_h
        path = os.path.join(HERE, "bodies", s["id"] + ".svg")
        star = " ★" if s["tier"] == "rare" else ""
        text(8, y + 62, s["id"], f1, "#F4F6FF")
        text(8, y + 82, s["name"] + star)
        text(8, y + 98, f"hit_r {s['hit_r']}")
        x0 = label_w
        for _ in THEMES:
            x = x0 + 4
            for px in SIZES:
                im = body(path, s["palettes"][0], px)
                sheet.paste(im, (x * K, (y + (row_h - px) // 2) * K), im)
                x += px + 8
            x0 += theme_w
        if len(s["palettes"]) > 1:
            im = body(path, s["palettes"][1], 80)
            sheet.paste(im, ((pal2_x + 8) * K, (y + 46) * K), im)
        x = sil_x + 4
        for px in SIZES:
            im = silhouette(body(path, s["palettes"][0], px))
            sheet.paste(im, (x * K, (y + (row_h - px) // 2) * K), im)
            x += px + 6
        x = risk_x + 8
        im = body(path, s["palettes"][0], 80)
        sheet.paste(im, (x * K, (y + 20) * K), im)
        sl = silhouette(body(path, s["palettes"][0], 60))
        d.rectangle([(x + 10) * K, (y + 104) * K, (x + 70) * K, (y + 164) * K], fill="#E6E9FF")
        sheet.paste(sl, ((x + 10) * K, (y + 104) * K), sl)
        text(x + 4, y + 6, "новый", fill="#7EE8FF")
        x += 110
        for oid in RISK[s["id"]]:
            op = os.path.join(ROOT, "assets", "bodies", oid + ".svg")
            im = body(op, old[oid]["palettes"][0], 80)
            sheet.paste(im, (x * K, (y + 20) * K), im)
            sl = silhouette(body(op, old[oid]["palettes"][0], 60))
            d.rectangle([(x + 10) * K, (y + 104) * K, (x + 70) * K, (y + 164) * K], fill="#E6E9FF")
            sheet.paste(sl, ((x + 10) * K, (y + 104) * K), sl)
            text(x + 4, y + 6, oid)
            x += 110

    sheet.save(os.path.join(HERE, "preview.png"), optimize=True)
    print("preview.png", sheet.size)


if __name__ == "__main__":
    main()
