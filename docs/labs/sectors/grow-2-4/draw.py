"""Рост каталога ×1,3, сектора 2–4: генератор 12 тел и species.json (запрос №9).

Запуск из корня репо:  python3 docs/labs/sectors/grow-2-4/draw.py
Пишет только в свой каталог (bodies/, species.json). Проверка правил — check.py,
контактный лист — preview.py.
"""
import colorsys
import json
import math
import os

HERE = os.path.dirname(os.path.abspath(__file__))
NAVY = "#0B1026"
HEAD = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" '
        'stroke-linecap="round" stroke-linejoin="round">')


# ---------- примитивы ----------
def n(v):
    return f"{v:.1f}".rstrip("0").rstrip(".")


def pol(cx, cy, r, a):
    a = math.radians(a)
    return cx + r * math.cos(a), cy + r * math.sin(a)


def pts(lst):
    return " ".join(f"{n(x)},{n(y)}" for x, y in lst)


def circ(cx, cy, r, fill, o=None, extra=""):
    op = f' opacity="{o}"' if o is not None else ""
    return f'<circle cx="{n(cx)}" cy="{n(cy)}" r="{n(r)}" fill="{fill}"{op}{extra}/>'


def poly(lst, fill, o=None, extra=""):
    op = f' opacity="{o}"' if o is not None else ""
    return f'<polygon points="{pts(lst)}" fill="{fill}"{op}{extra}/>'


def line(d, stroke, w, o=None, extra=""):
    op = f' opacity="{o}"' if o is not None else ""
    return f'<path d="{d}" fill="none" stroke="{stroke}" stroke-width="{n(w)}"{op}{extra}/>'


def dots(lst, stroke, w, o=None):
    return line("".join(f"M{n(x)} {n(y)}l.1 0" for x, y in lst), stroke, w, o)


def glow(r, cx=50, cy=50):
    """Свечение: два круга r×1.6 α .12 и r×1.3 α .20 цвета тела (STYLE, «Язык форм»)."""
    return circ(cx, cy, r * 1.6, "{glow}", ".12") + circ(cx, cy, r * 1.3, "{glow}", ".2")


def crescent(cx, cy, r, o=".3"):
    x1, y1 = pol(cx, cy, r, -54)
    x2, y2 = pol(cx, cy, r, 144)
    return (f'<path d="M{n(x1)} {n(y1)}A{n(r)} {n(r)} 0 1 1 {n(x2)} {n(y2)}'
            f'A{n(r)} {n(r)} 0 0 0 {n(x1)} {n(y1)}Z" fill="{NAVY}" opacity="{o}"/>')


def rim(cx, cy, r, a1=195, a2=255, o=".5", w=2):
    x1, y1 = pol(cx, cy, r, a1)
    x2, y2 = pol(cx, cy, r, a2)
    return line(f"M{n(x1)} {n(y1)}A{n(r)} {n(r)} 0 0 1 {n(x2)} {n(y2)}", "#FFFFFF", w, o)


def sparkle(x, y, s, col="#FFFFFF", o=None):
    k = s * .22
    return poly([(x, y - s), (x + k, y - k), (x + s, y), (x + k, y + k),
                 (x, y + s), (x - k, y + k), (x - s, y), (x - k, y - k)], col, o)


def band(cx, cy, r, y1, y2, col, o):
    """Полоса планеты между двумя хордами y1..y2 (края — дуги диска)."""
    def hx(y):
        return math.sqrt(max(r * r - (y - cy) ** 2, 0))
    a, b = hx(y1), hx(y2)
    return (f'<path d="M{n(cx - a)} {n(y1)}L{n(cx + a)} {n(y1)}A{n(r)} {n(r)} 0 0 1 {n(cx + b)} {n(y2)}'
            f'L{n(cx - b)} {n(y2)}A{n(r)} {n(r)} 0 0 1 {n(cx - a)} {n(y1)}Z" fill="{col}" opacity="{o}"/>')


def clip_half(poly_pts, nx, ny, d):
    """Часть многоугольника с (x·nx + y·ny) >= d (Сазерленд — Ходжман)."""
    out = []
    m = len(poly_pts)
    for i in range(m):
        p, q = poly_pts[i], poly_pts[(i + 1) % m]
        fp = p[0] * nx + p[1] * ny - d
        fq = q[0] * nx + q[1] * ny - d
        if fp >= 0:
            out.append(p)
        if (fp >= 0) != (fq >= 0):
            t = fp / (fp - fq)
            out.append((p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t))
    return out


def ellipse_pt(cx, cy, rx, ry, rot, t):
    """Точка эллипса по параметру t (градусы) с поворотом rot вокруг центра."""
    t = math.radians(t)
    x, y = rx * math.cos(t), ry * math.sin(t)
    c, s = math.cos(math.radians(rot)), math.sin(math.radians(rot))
    return cx + x * c - y * s, cy + x * s + y * c


def ell_arc(cx, cy, rx, ry, rot, t1, t2):
    """Дуга эллипса от t1 до t2 по часовой (вниз по экрану при росте t)."""
    x1, y1 = ellipse_pt(cx, cy, rx, ry, rot, t1)
    x2, y2 = ellipse_pt(cx, cy, rx, ry, rot, t2)
    large = 1 if (t2 - t1) % 360 > 180 else 0
    return f"M{n(x1)} {n(y1)}A{n(rx)} {n(ry)} {n(rot)} {large} 1 {n(x2)} {n(y2)}"


def bez(p0, c1, c2, p3, t):
    u = 1 - t
    return tuple(u ** 3 * a + 3 * u * u * t * b + 3 * u * t * t * c + t ** 3 * d
                 for a, b, c, d in zip(p0, c1, c2, p3))


def taper(p0, c1, c2, p3, w0, w1, k=16):
    """Сужающаяся струя по кубической кривой: ширина w0 -> w1."""
    left, right = [], []
    for i in range(k + 1):
        t = i / k
        x, y = bez(p0, c1, c2, p3, t)
        x2, y2 = bez(p0, c1, c2, p3, min(1, t + .01))
        x1, y1 = bez(p0, c1, c2, p3, max(0, t - .01))
        dx, dy = x2 - x1, y2 - y1
        d = math.hypot(dx, dy) or 1
        w = (w0 + (w1 - w0) * t) / 2
        left.append((x - dy / d * w, y + dx / d * w))
        right.append((x + dy / d * w, y - dx / d * w))
    return left + right[::-1]


def rock(cx, cy, radii, a0=0.0):
    """Угловатый камень: радиусы по кругу, углы равномерно."""
    m = len(radii)
    return [pol(cx, cy, r, a0 + 360 * i / m) for i, r in enumerate(radii)]


def lit_edge(p, i0, i1):
    """Ломаная по вершинам i0..i1 (по кругу) — освещённый край камня."""
    m = len(p)
    out = []
    i = i0
    while True:
        out.append(p[i % m])
        if i % m == i1 % m:
            break
        i += 1
    return "M" + "L".join(f"{n(x)} {n(y)}" for x, y in out)


def shaded(p, o=".3"):
    """Тень-серп камня: нижне-правая часть, свет сверху-слева."""
    cx = sum(x for x, _ in p) / len(p)
    cy = sum(y for _, y in p) / len(p)
    k = .7071
    return poly(clip_half(p, k, k, (cx + cy) * k + 2.5), NAVY, o)


# ---------- тела ----------
def meteor_shower():
    hx = hy = 66
    s = glow(15, hx, hy)
    tails = ""
    for a, ln, fill, o, hw in ((-14, 52, "{base}", ".55", 3.4), (14, 56, "{base}", ".55", 3.4),
                               (0, 64, "{base}", ".7", 4.2)):
        tails += (f'<g transform="rotate({a})">'
                  f'<polygon points="-5,-{hw} -{ln},0 -5,{hw}" fill="{fill}" opacity="{o}"/>'
                  f'<polygon points="-5,-1.4 -{ln - 8},0 -5,1.4" fill="{{light}}" opacity=".9"/></g>')
    s += f'<g transform="translate({hx} {hy}) rotate(45)">{tails}</g>'
    s += dots([(41, 41), (30, 49), (49, 29), (38, 56)], "#FFFFFF", 3, ".8")
    s += circ(hx, hy, 10.5, "{base}") + circ(hx, hy, 7, "{light}")
    s += circ(hx - 2.6, hy - 2.6, 2.6, "#FFFFFF", ".85")
    s += crescent(hx, hy, 10.5, ".22") + rim(hx, hy, 9, 195, 255, ".7")
    return s


def planet_moonlet():
    """«Мир-вихрь» (id оставлен): без луны и орбиты (спутники даёт игра, запрос №11).
    Фишка — тёмный глаз-вихрь бури, широкая светлая полоса по диагонали и облачные кучи на лимбе
    (бугры в силуэте)."""
    cx, cy, r = 50, 53, 22
    cid = "planet-moonlet-c"
    s = glow(r + 2, cx, cy)
    s += circ(cx, cy, r, "{base}")
    s += f'<clipPath id="{cid}"><circle cx="{cx}" cy="{cy}" r="{r}"/></clipPath>'
    s += f'<g clip-path="url(#{cid})">'
    s += '<rect x="14" y="40" width="72" height="11" fill="{light}" opacity=".5" transform="rotate(-18 50 53)"/>'
    s += '<rect x="14" y="70" width="72" height="5" fill="{dark}" opacity=".45" transform="rotate(-18 50 53)"/>'
    s += '<ellipse cx="59" cy="61" rx="13" ry="9.5" fill="none" stroke="{light}" stroke-width="2.4" opacity=".6" transform="rotate(-18 59 61)"/>'
    s += '<ellipse cx="59" cy="61" rx="9" ry="6.2" fill="{dark}" opacity=".9" transform="rotate(-18 59 61)"/>'
    s += line("M53 62Q58 67 64 62Q66 58 60 56", "{light}", 2, ".85")
    s += "</g>"
    s += crescent(cx, cy, r) + rim(cx, cy, r * .84)
    s += "".join(circ(x, y, rr, "{light}", ".8") for x, y, rr in ((30.5, 63, 6.5), (27, 55, 5), (36, 71.5, 5.5), (26, 47, 3.4)))
    s += circ(cx - 8, cy - 9, 2.6, "#FFFFFF", ".3")
    return s


def ast_twin():
    a = rock(36, 56, [17, 19.5, 15, 18.5, 17, 18, 15.5, 17.5], 12)
    b = rock(65, 44, [14, 15.5, 12.5, 15, 13.5, 14.5, 12.5], 30)
    s = glow(28, 50, 50)
    s += poly(b, "{dark}") + shaded(b)
    s += line(lit_edge(b, 3, 5), "#FFFFFF", 2, ".5")
    s += poly(a, "{base}") + shaded(a)
    s += circ(31, 51, 5.4, "{dark}") + circ(30, 50, 3, "{base}", ".5")
    s += circ(40, 66, 2.6, "{dark}", ".8")
    s += line(lit_edge(a, 3, 5), "#FFFFFF", 2, ".55")
    s += circ(26, 44, 2.4, "#FFFFFF", ".3")
    return s


def star_white():
    c = 50
    s = glow(20)
    s += circ(c, c, 22, "none", None, ' stroke="{base}" stroke-width="2" opacity=".4"')
    s += circ(c, c, 22, "{base}", ".14")
    s += poly([(50, 20), (52.2, 47.8), (80, 50), (52.2, 52.2), (50, 80), (47.8, 52.2), (20, 50), (47.8, 47.8)],
              "{light}")
    s += circ(c, c, 12, "{base}") + circ(c, c, 8, "#FFFFFF")
    return s


def anom_prism():
    front = [(36, 22), (11, 68), (60, 68)]
    s = glow(24, 44, 50)
    s += poly([(36, 22), (60, 68), (69, 62), (45, 16)], "{dark}", ".6") + poly(front, "{base}", ".55")
    s += poly([(36, 22), (11, 68), (28, 68)], "{light}", ".35")
    s += line("M36 22L60 68L11 68Z", "{light}", 2, ".6")
    ox, oy = 52, 44
    cols = ["#FF6B6B", "#FFA94D", "#FFE066", "#6BE3A0", "#6BC8FF", "#B58CFF"]
    for i, col in enumerate(cols):
        a1, a2 = -24 + 8 * i, -24 + 8 * (i + 1)
        y1 = oy + (98 - ox) * math.tan(math.radians(a1))
        y2 = oy + (98 - ox) * math.tan(math.radians(a2))
        s += poly([(ox, oy), (98, y1), (98, y2)], col, ".92")
    s += poly([(1, 55), (26, 49), (26, 55)], "#FFFFFF", ".85")
    s += sparkle(28, 44, 5, "#FFFFFF", ".9")
    s += line("M33 29L17 61", "#FFFFFF", 2, ".55")
    return s


def star_ringed():
    c, rot, rx, ry = 50, 25, 40, 12.5
    s = glow(17)
    s += line(ell_arc(c, c, rx, ry, rot, 180, 360), "{base}", 6, ".45")
    s += line(ell_arc(c, c, rx - 2, ry - 1, rot, 190, 350), "{light}", 2, ".7")
    s += poly([(50, 24), (52.4, 47.6), (76, 50), (52.4, 52.4), (50, 76), (47.6, 52.4), (24, 50), (47.6, 47.6)],
              "{light}", ".85")
    s += circ(c, c, 12, "{base}") + circ(c, c, 8, "{light}") + circ(c, c, 3.8, "#FFFFFF")
    s += line(ell_arc(c, c, rx, ry, rot, 58, 180), "{base}", 6, ".6")
    s += line(ell_arc(c, c, rx - 2, ry - 1, rot, 64, 176), "{light}", 2, ".8")
    gx = [ellipse_pt(c, c, rx, ry, rot, t) for t in (90, 130, 240, 300)]
    s += "".join(circ(x, y, 2.6, "{light}", ".95") for x, y in gx)
    return s


def planet_ash():
    cx, cy, r = 50, 50, 25
    cid = "planet-ash-c"
    s = glow(r)
    s += f'<clipPath id="{cid}"><circle cx="50" cy="50" r="25"/></clipPath>'
    s += circ(cx, cy, r, "{base}")
    s += f'<g clip-path="url(#{cid})">'
    s += line("M20 37Q35 31 50 37T80 37", "{dark}", 5, ".55")
    s += line("M20 50Q35 56 50 50T80 50", "{light}", 4, ".4")
    s += line("M20 64Q35 58 50 64T80 64", "{dark}", 5, ".5")
    s += "</g>"
    s += line("M36 56L42 62L40 68", "#FF8A4D", 2, ".55") + line("M57 40L62 46L58 52L64 57", "#FF8A4D", 2, ".55")
    s += crescent(cx, cy, r) + rim(cx, cy, r * .88, 195, 255, ".8", 3)
    s += circ(38, 38, 3, "#FFFFFF", ".3")
    return s


def planet_vent():
    cx, cy, r = 50, 64, 21
    s = glow(r + 6, 50, 52)
    angs = (-126, -86, -46)
    for a, ln, bend in zip(angs, (20, 26, 19), (-5, 4, -4)):
        ux, uy = math.cos(math.radians(a)), math.sin(math.radians(a))
        px, py = -uy, ux
        b = (cx + ux * (r - 3), cy + uy * (r - 3))
        c1 = (cx + ux * (r + ln * .35) + px * bend, cy + uy * (r + ln * .35) + py * bend)
        c2 = (cx + ux * (r + ln * .7) - px * bend, cy + uy * (r + ln * .7) - py * bend)
        t = (cx + ux * (r + ln) + px * bend * .5, cy + uy * (r + ln) + py * bend * .5)
        s += poly(taper(b, c1, c2, t, 4, 15, 8), "#FFFFFF", ".42")
        s += circ(t[0], t[1], 7, "#FFFFFF", ".3")
    s += circ(cx, cy, r, "{base}")
    s += circ(43, 70, 4, "{dark}") + circ(59, 72, 3, "{dark}") + circ(52, 58, 2.4, "{dark}")
    s += "".join(f'<ellipse cx="{n(x)}" cy="{n(y)}" rx="3.4" ry="2.2" fill="{{dark}}" '
                 f'transform="rotate({a + 90} {n(x)} {n(y)})"/>'
                 for (x, y), a in ((pol(cx, cy, r - 1.5, a), a) for a in angs))
    s += crescent(cx, cy, r) + rim(cx, cy, r * .82)
    s += circ(cx - 8, cy - 8, 2.6, "#FFFFFF", ".3")
    return s


def ast_ember():
    p = rock(50, 51, [23, 25, 21, 24.5, 22, 25, 21.5, 24, 22.5], 8)
    s = glow(25)
    s += poly(p, "{base}") + circ(40, 61, 4.4, "{dark}") + circ(60, 64, 3.2, "{dark}")
    s += shaded(p) + line(lit_edge(p, 5, 7), "#FFFFFF", 2.5, ".55")
    veins = ["M31 40L41 49L39 60L49 66", "M41 49L54 45L63 54", "M49 66L61 70L67 62"]
    for v in veins:
        s += line(v, "#FF9A4D", 4.6, ".28")
    for v in veins:
        s += line(v, "#FFB070", 2, ".95")
    return s


def junk_shield():
    cx, cy, r = 49, 49, 25
    def P(rr, a, dx=0, dy=0):
        x, y = pol(cx + dx, cy + dy, rr, a)
        return f"{n(x)} {n(y)}"
    face = f"M{P(r, 78)}A{r} {r} 0 1 1 {P(r, 12)}L{P(13, 12)}A13 13 0 0 0 {P(13, 78)}Z"
    qx, qy = cx + 7, cy + 8
    plate = [pol(qx, qy, 25, 16), pol(qx, qy, 25, 45), pol(qx, qy, 25, 74),
             pol(qx, qy, 14.5, 72), pol(qx, qy, 14.5, 44), pol(qx, qy, 14.5, 18)]
    s = glow(r + 3)
    s += circ(cx + 3, cy + 4, r, "{dark}")
    s += f'<path d="{face}" fill="{{base}}"/>'
    s += circ(cx, cy, 18.5, "none", None, ' stroke="#3A2A24" stroke-width="3" opacity=".7"')
    s += circ(cx, cy, 10.5, "none", None, ' stroke="#3A2A24" stroke-width="2.5" opacity=".55"')
    s += circ(cx, cy, 4.5, "{dark}")
    s += line("".join(f"M{P(10.5, a)}L{P(25, a)}" for a in (95, 160, 230, 300)), "{dark}", 2, ".8")
    s += poly(plate, "{dark}")
    s += line(f"M{n(plate[0][0])} {n(plate[0][1])}L{n(cx + 24)} {n(cy + 14)}L{n(cx + 20)} {n(cy + 18)}"
              f"L{n(cx + 23)} {n(cy + 24)}", "#3A2A24", 2, ".9")
    s += crescent(cx, cy, r) + dots([pol(cx, cy, 22, a) for a in (100, 170, 240, 300)], "{light}", 3.4, ".9")
    s += rim(cx, cy, r * .86, 190, 262, ".55")
    return s


def anom_fountain():
    s = glow(30, 50, 50)
    main = taper((20, 80), (16, 30), (54, 4), (72, 46), 9, 2.6)
    inner = taper((26, 82), (28, 52), (44, 28), (58, 48), 4.4, 2)
    s += poly(main, "{base}") + poly(inner, "{light}", ".95")
    s += "".join(circ(x, y, r, "{base}") for x, y, r in
                 ((75, 56, 3.4), (78, 66, 2.8), (80, 75, 2.3), (62, 61, 2.4), (33, 14, 2.2), (86, 49, 2.1)))
    s += '<ellipse cx="26" cy="83" rx="16" ry="5.5" fill="{base}" opacity=".9"/>'
    s += '<ellipse cx="26" cy="82" rx="9" ry="3.2" fill="{light}"/>'
    s += circ(26, 81.5, 2.6, "#FFFFFF") + circ(45, 80, 2.2, "{base}") + circ(10, 79, 2, "{base}")
    return s


def star_magnet():
    s = glow(15)
    s += '<g transform="rotate(14 50 50)">'
    for sign in (1, -1):
        def m(v):
            return 50 + sign * (v - 50)
        s += line(f"M50 40C{n(m(94))} 10 {n(m(94))} 90 50 60", "{base}", 3.2, ".7")
        s += line(f"M50 40C{n(m(76))} 26 {n(m(76))} 74 50 60", "{base}", 3.2, ".9")
        s += line(f"M50 40C{n(m(62))} 35 {n(m(62))} 65 50 60", "{light}", 2.6)
    s += circ(50, 36.5, 3, "#FFFFFF") + circ(50, 63.5, 3, "#FFFFFF")
    s += "</g>"
    s += circ(50, 50, 10, "{base}") + circ(50, 50, 6.5, "{light}") + circ(50, 50, 3, "#FFFFFF")
    return s


# id, название, тип, тир, основной hex, сдвиг оттенка второй палитры (None — одна палитра), hit_r, sector, hx/hy, функция
BODIES = [
    ("meteor-shower", "Звездопад", "meteor", "common", "#BFD9FF", -25, 19, 2, 66, meteor_shower),
    ("planet-moonlet", "Мир-вихрь", "planet", "common", "#9DB8E8", 25, 28, 3, None, planet_moonlet),
    ("ast-twin", "Двойной астероид", "asteroid", "common", "#B7A99A", 25, 29, 3, None, ast_twin),
    ("star-white", "Белый карлик", "star", "common", "#E9F2FF", -25, 25, 3, None, star_white),
    ("anom-prism", "Призма", "anomaly", "rare", "#CFE6FF", None, 30, 3, None, anom_prism),
    ("star-ringed", "Звезда в кольце газа", "star", "common", "#FFC27A", -25, 30, 4, None, star_ringed),
    ("planet-ash", "Пепельный мир", "planet", "common", "#8D8680", 25, 25, 4, None, planet_ash),
    ("planet-vent", "Мир гейзеров", "planet", "common", "#D9A27A", -25, 28, 4, None, planet_vent),
    ("ast-ember", "Тлеющий астероид", "asteroid", "common", "#6E5A52", 25, 25, 4, None, ast_ember),
    ("junk-shield", "Опалённый щит", "junk", "common", "#B08A6E", None, 28, 4, None, junk_shield),
    ("anom-fountain", "Фонтан плазмы", "anomaly", "rare", "#FF9E6B", None, 28, 4, None, anom_fountain),
    ("star-magnet", "Магнитная звезда", "star", "rare", "#B58CFF", -25, 28, 4, None, star_magnet),
]


# ---------- палитры (docs/STYLE.md, «Палитры») ----------
def shift(hexc, dl=0.0, dh=0.0):
    r, g, b = (int(hexc[i:i + 2], 16) / 255 for i in (1, 3, 5))
    h, l, s = colorsys.rgb_to_hls(r, g, b)
    r, g, b = colorsys.hls_to_rgb((h + dh / 360) % 1, min(1, max(0, l + dl)), s)
    return "#%02X%02X%02X" % (round(r * 255), round(g * 255), round(b * 255))


def palette(base):
    return {"base": base, "light": shift(base, .12), "dark": shift(base, -.18), "glow": shift(base, .12)}


def species():
    out = []
    for sid, name, kind, tier, base, dh, hit, sector, head, _ in BODIES:
        pals = [palette(base)] + ([palette(shift(base, dh=dh))] if dh else [])
        out.append({"id": sid, "name": name, "kind": kind, "tier": tier, "palettes": pals,
                    "hx": head, "hy": head, "hit_r": hit, "sizes": ["S", "M", "L"], "sector": sector})
    return out


def main():
    os.makedirs(os.path.join(HERE, "bodies"), exist_ok=True)
    for sid, *_, fn in BODIES:
        svg = HEAD + fn() + "</svg>"
        els = svg.count("<") - svg.count("</") - 1
        assert len(svg.encode()) <= 3072 and els <= 30, (sid, len(svg), els)
        open(os.path.join(HERE, "bodies", sid + ".svg"), "w").write(svg)
        print(f"{sid:16s} {len(svg):5d} Б  {els:2d} эл.")
    with open(os.path.join(HERE, "species.json"), "w") as f:
        json.dump(species(), f, ensure_ascii=False, indent=1)
        f.write("\n")


if __name__ == "__main__":
    main()
