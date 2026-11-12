"""Сектор «Руины Древних»: генератор черновиков (тела, эмблема, сцена карты, species.json).

Запуск из корня репо:  python3 docs/labs/sectors/ruins/draw.py
Пишет только в свой каталог. Контактный лист строит preview.py.
"""
import colorsys
import json
import math
import os

HERE = os.path.dirname(os.path.abspath(__file__))
TEAL = "#62E8D4"   # «тёплый бирюзовый огонь» сектора, фиксированный
LAMP = "#FFD98A"   # окна города, фиксированный
NAVY = "#0B1026"
HEAD = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" '
        'stroke-linecap="round" stroke-linejoin="round">')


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


def glow(r1, r2, col="{glow}"):
    return circ(50, 50, r1, col, ".12") + circ(50, 50, r2, col, ".2")


def crescent(cx, cy, r, o=".3"):
    x1, y1 = pol(cx, cy, r, -54)
    x2, y2 = pol(cx, cy, r, 144)
    return (f'<path d="M{n(x1)} {n(y1)}A{n(r)} {n(r)} 0 1 1 {n(x2)} {n(y2)}'
            f'A{n(r)} {n(r)} 0 0 0 {n(x1)} {n(y1)}Z" fill="{NAVY}" opacity="{o}"/>')


def rim(cx, cy, r, a1=195, a2=255, o=".5"):
    x1, y1 = pol(cx, cy, r, a1)
    x2, y2 = pol(cx, cy, r, a2)
    return line(f"M{n(x1)} {n(y1)}A{n(r)} {n(r)} 0 0 1 {n(x2)} {n(y2)}", "#FFFFFF", 2, o)


def rot(lst, a, cx=50, cy=50):
    c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
    return [(cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c) for x, y in lst]


def radial(cx, cy, a, lst):
    """Точки (u — вдоль касательной, v — от центра) -> бокс."""
    out = []
    for u, v in lst:
        x, y = pol(cx, cy, v, a)
        tx, ty = pol(0, 0, u, a + 90)
        out.append((x + tx, y + ty))
    return out


def sparkle(x, y, s, col="#FFFFFF"):
    k = s * .22
    return poly([(x, y - s), (x + k, y - k), (x + s, y), (x + k, y + k),
                 (x, y + s), (x - k, y + k), (x - s, y), (x - k, y - k)], col)


# ---------- тела ----------
def gear_teeth(cx, cy, r0, r1, hw, angles):
    d = ""
    for a in angles:
        p = radial(cx, cy, a, [(-hw, r0), (-hw, r1), (hw, r1), (hw, r0)])
        d += "M" + "L".join(f"{n(x)} {n(y)}" for x, y in p) + "Z"
    return d


def planet_gear():
    lit = [15 + 30 * k for k in range(12) if not (0 <= (15 + 30 * k) <= 100)]
    shade = [15 + 30 * k for k in range(12) if 0 <= (15 + 30 * k) <= 100]
    s = glow(44.8, 36.4)
    s += f'<path d="{gear_teeth(50, 50, 19, 28.5, 4.3, lit)}" fill="{{base}}"/>'
    s += f'<path d="{gear_teeth(50, 50, 19, 28.5, 4.3, shade)}" fill="{{dark}}"/>'
    s += circ(50, 50, 21.5, "{base}")
    s += '<path d="M32.4 37.7L67.6 37.7A21.5 21.5 0 0 1 69.6 41.2L30.4 41.2A21.5 21.5 0 0 1 32.4 37.7Z" fill="{light}" opacity=".7"/>'
    s += f'<circle cx="50" cy="50" r="14" fill="none" stroke="{{dark}}" stroke-width="2" opacity=".85"/>'
    s += dots([pol(50, 50, 17.8, a) for a in (0, 60, 120, 180, 240, 300)], "{dark}", 3.2)
    s += circ(50, 50, 8.5, "{dark}") + circ(50, 50, 5.6, TEAL) + circ(48.4, 48.4, 1.8, "#FFFFFF", ".8")
    s += crescent(50, 50, 21.5) + rim(50, 50, 18.5)
    return s


def tower(cx, cy, a, w, h, r0):
    st = h / 3
    return radial(cx, cy, a, [(-w / 2, r0), (-w / 2, r0 + st), (-w / 3, r0 + st), (-w / 3, r0 + 2 * st),
                              (-w / 6, r0 + 2 * st), (-w / 6, r0 + h), (w / 6, r0 + h), (w / 6, r0 + 2 * st),
                              (w / 3, r0 + 2 * st), (w / 3, r0 + st), (w / 2, r0 + st), (w / 2, r0)])


def planet_ruin():
    cx, cy, r = 50, 55, 23
    s = glow(46, 37.5)
    s += poly(tower(cx, cy, 287, 15, 18, 20), "{base}")
    s += poly(tower(cx, cy, 203, 12, 11, 20), "{light}")
    s += poly(tower(cx, cy, 340, 12, 12, 20), "{dark}")
    # арка-ворота: блок с проёмом, угол отколот
    s += poly(radial(cx, cy, 243, [(-7, 20), (-7, 31), (2.5, 31), (7, 27.5), (7, 20)]), "{light}")
    g = radial(cx, cy, 243, [(-3, 21), (-3, 25), (3, 25), (3, 21)])
    s += (f'<path d="M{n(g[0][0])} {n(g[0][1])}L{n(g[1][0])} {n(g[1][1])}A3 3 0 0 1 {n(g[2][0])} {n(g[2][1])}'
          f'L{n(g[3][0])} {n(g[3][1])}Z" fill="{NAVY}" opacity=".75"/>')
    s += circ(cx, cy, r, "{base}")
    s += circ(39, 51, 3.8, "{dark}") + circ(57, 47, 2.8, "{dark}") + circ(46, 68, 3.2, "{dark}")
    s += circ(60, 62, 2.4, "{dark}")
    s += dots([pol(cx, cy, 27.5, 287), pol(cx, cy, 33.5, 287), pol(cx, cy, 25.5, 203), pol(cx, cy, 26, 340)], TEAL, 3)
    s += crescent(cx, cy, r) + rim(cx, cy, r - 3.5, 170, 215) + circ(41, 43.5, 2.4, "#FFFFFF", ".3")
    return s


def planet_cutaway():
    g = '<g transform="rotate(32 50 50)">'
    g += '<path d="M57 24A26 26 0 0 0 57 76A13 26 0 0 0 57 24Z" fill="{base}"/>'
    g += circ(42, 40, 4, "{dark}") + circ(38.5, 55, 3, "{dark}") + circ(47.5, 66, 3.4, "{dark}")
    g += '<ellipse cx="57" cy="50" rx="13" ry="26" fill="{dark}"/>'
    g += '<ellipse cx="57.5" cy="50" rx="10" ry="21" fill="{light}"/>'
    g += '<ellipse cx="58" cy="50" rx="6.6" ry="14" fill="#1F8F8A"/>'
    g += f'<ellipse cx="58.3" cy="50" rx="4.4" ry="9.4" fill="{TEAL}"/>'
    g += '<ellipse cx="58.6" cy="50" rx="2.1" ry="4.6" fill="#FFFFFF"/>'
    g += line("M35.2 42A23 23 0 0 1 50 28.2", "#FFFFFF", 2, ".5")
    g += poly([(76, 34), (80.5, 36.5), (78, 41), (74.5, 38.5)], "{base}")
    g += poly([(77, 60), (81, 63.5), (77.5, 66.5)], "{dark}")
    g += "</g>"
    return glow(44.8, 36.4) + g


def ast_carved():
    body = [(31, 41), (42, 27), (60, 24), (73, 35), (76, 51), (63, 55), (63, 69), (51, 77), (35, 71), (26, 57)]
    s = glow(43.2, 35.1)
    s += f'<clipPath id="c-ast-carved"><polygon points="{pts(body)}"/></clipPath>'
    s += poly(body, "{base}")
    s += '<g clip-path="url(#c-ast-carved)">'
    s += poly(rot([(10, 47), (90, 47), (90, 56), (10, 56)], -18), "{dark}", ".75")
    s += poly([(92, 22), (92, 92), (30, 92)], NAVY, ".3")
    s += "</g>"
    s += line("M33 57.5L39.5 55.4M45.5 53.4L52 51.3M58 49.3L64.5 47.2", TEAL, 2.4)
    s += line("M48 31.5L54.5 38L48 44.5L41.5 38Z", TEAL, 2.2) + circ(48, 38, 1.7, TEAL)
    s += dots([(42, 65), (49, 67.5), (56, 65)], TEAL, 2.8)
    s += line("M26 57L31 41L42 27L60 24", "#FFFFFF", 2, ".55")
    return s


def ast_hollow():
    g = '<g transform="rotate(24 50 50)">'
    g += '<ellipse cx="50" cy="47" rx="27" ry="7.5" fill="#1B1F4A"/>'
    g += poly([(29, 31), (37, 31), (37, 50), (29, 50)], "{dark}")
    g += poly([(39, 19), (43, 13), (47, 19), (51, 19), (51, 50), (39, 50)], "{light}")
    g += poly([(53, 27), (61, 27), (61, 50), (53, 50)], "{base}")
    g += poly([(63, 36), (70, 33), (70, 50), (63, 50)], "{dark}")
    g += dots([(33, 36), (33, 42), (57, 32), (57, 38), (57, 44), (66.5, 41)], LAMP, 2.8)
    g += dots([(45, 25), (45, 31), (45, 37), (45, 43)], "#FFF3D0", 2.8)
    g += circ(43, 12.5, 2.1, TEAL)
    g += '<path d="M21 46Q50 56 79 46L81 57L73 70L59 80L42 80L28 71L20 57Z" fill="{base}"/>'
    g += circ(36, 63, 3.6, "{dark}") + circ(53, 70, 3, "{dark}") + circ(64, 60, 2.6, "{dark}")
    g += poly([(79, 46), (81, 57), (73, 70), (59, 80), (50, 80), (72, 49.2)], NAVY, ".3")
    g += line("M21 46.5Q36 51.5 50 51.5", "#FFFFFF", 2, ".55")
    g += "</g>"
    return glow(46, 37.5) + g


def junk_relic():
    body = "M41 40C29 46 30 63 43 75L44 80L56 80L57 75C70 63 71 46 59 40Z"
    g = '<g transform="rotate(-24 50 51)">'
    g += f'<clipPath id="c-junk-relic"><path d="{body}M44 23H56L59 40H41Z"/></clipPath>'
    g += line("M44.5 27C31 26 30 43 37.5 47", "{dark}", 3.6)
    g += line("M55.5 27C60 27 63 28.5 64.5 31M63.5 46L66 43", "{dark}", 3.6)
    g += poly([(44, 23), (56, 23), (59, 40), (41, 40)], "{base}")
    g += f'<path d="{body}" fill="{{base}}"/>'
    g += '<path d="M40.5 45C35 51 36 61 43 70L46 70C40 61 39.5 51 44 45Z" fill="{light}" opacity=".6"/>'
    g += f'<rect x="52" y="18" width="24" height="66" fill="{NAVY}" opacity=".3" clip-path="url(#c-junk-relic)"/>'
    g += line("M33.2 52Q50 57 66.8 52", TEAL, 2.4) + line("M37.2 66.5Q50 70.5 62.8 66.5", TEAL, 2.4)
    g += dots([(42, 60.2), (50, 61.6), (58, 60.2)], "{dark}", 3.2)
    g += '<rect x="40" y="19" width="20" height="5.4" rx="2.4" fill="{light}"/>'
    g += '<rect x="42" y="79" width="16" height="4.6" rx="1.6" fill="{dark}"/>'
    g += line("M42.5 38.5H57.5", TEAL, 2.2)
    g += line("M35.4 48C31.6 54 33 62 38.4 69", "#FFFFFF", 2, ".5")
    g += "</g>"
    return glow(46, 37.5) + g


def junk_beacon():
    g = '<g transform="rotate(14 50 50)">'
    g += poly([(53.5, 28.5), (8, 17), (5, 43)], TEAL, ".16")
    g += poly([(53.5, 28.5), (10, 23.5), (9, 36.5)], "#D8FFF6", ".32")
    g += poly([(50, 78), (53.5, 83), (57, 77), (60.5, 83.5), (64, 78), (61, 39), (53, 39)], "{base}")
    g += poly([(51.6, 57), (62.4, 57), (62.8, 62.5), (51.2, 62.5)], "{dark}")
    g += poly([(50.6, 70), (63.4, 70), (63.8, 75), (50.2, 75)], "{dark}")
    g += poly([(53, 41), (56, 41), (53.6, 76), (50.6, 76)], "{light}", ".6")
    g += poly([(58.6, 39), (61, 39), (64, 78), (61.5, 82), (59.6, 80)], NAVY, ".3")
    g += '<rect x="48" y="35.6" width="18" height="4.6" rx="2" fill="{dark}"/>'
    g += '<rect x="51" y="22.5" width="12" height="13.5" fill="#1B1F4A"/>'
    g += circ(57, 29, 6.4, TEAL) + circ(57, 29, 3, "#FFFFFF")
    g += poly([(48.5, 23), (65.5, 23), (57, 13.5)], "{base}")
    g += poly([(57, 13.5), (65.5, 23), (59.5, 23)], NAVY, ".3")
    g += circ(57, 12.6, 2, "{light}")
    g += line("M50.2 22L55.6 15.8", "#FFFFFF", 2, ".55")
    g += "</g>"
    return glow(46, 37.5) + g


def junk_arch():
    cx, cy, ro, ri = 60, 55, 34, 19
    oe = pol(cx, cy, ro, 292)
    ie = pol(cx, cy, ri, 300)
    mid = pol(cx, cy, 27.5, 304)
    d = (f"M{n(cx - ro)} {n(cy)}A{ro} {ro} 0 0 1 {n(oe[0])} {n(oe[1])}L{n(mid[0])} {n(mid[1])}L{n(ie[0])} {n(ie[1])}"
         f"A{ri} {ri} 0 0 0 {n(cx - ri)} {n(cy)}V{n(cy + 22)}H{n(cx - ro)}Z")
    s = glow(46, 37.5)
    s += f'<path d="{d}" fill="{{base}}"/>'
    # тень: внутренняя кромка арки и правая грань опоры
    a1 = pol(cx, cy, ri + 4.5, 300)
    s += (f'<path d="M{n(cx - ri - 4.5)} {n(cy + 22)}V{n(cy)}A{n(ri + 4.5)} {n(ri + 4.5)} 0 0 1 {n(a1[0])} {n(a1[1])}'
          f'L{n(ie[0])} {n(ie[1])}A{ri} {ri} 0 0 0 {n(cx - ri)} {n(cy)}V{n(cy + 22)}Z" fill="{NAVY}" opacity=".3"/>')
    seams = ""
    for a in (214, 252):
        p, q = pol(cx, cy, ri, a), pol(cx, cy, ro, a)
        seams += f"M{n(p[0])} {n(p[1])}L{n(q[0])} {n(q[1])}"
    seams += f"M{n(cx - ro)} {n(cy + 4)}H{n(cx - ri)}"
    s += line(seams, "{dark}", 2.2)
    s += f'<rect x="{n(cx - ro - 3)}" y="{n(cy + 21)}" width="21" height="7" rx="1.6" fill="{{dark}}"/>'
    s += f'<rect x="{n(cx - ro - 2)}" y="{n(cy - 3.5)}" width="19" height="5" rx="1.6" fill="{{light}}"/>'
    k = pol(cx, cy, 28, 233)
    s += f'<circle cx="{n(k[0])}" cy="{n(k[1])}" r="4.4" fill="none" stroke="{TEAL}" stroke-width="2.4"/>'
    s += dots([pol(cx, cy, 28, 197), pol(cx, cy, 28, 271), (cx - 28, cy + 13)], TEAL, 3.2)
    s += rim(cx, cy, ro - 1.6, 186, 262, ".55")
    s += poly([(79, 30), (84.5, 33.5), (81.5, 39.5), (76, 36)], "{base}")
    s += poly([(74, 47), (78.5, 50.5), (73.5, 53)], "{dark}")
    return s


HEX_D = 11.2


def hexagon(x, y, r, a0=30):
    return [pol(x, y, r, a0 + 60 * k) for k in range(6)]


def anom_dyson():
    gone = {(0, 0), (-1, 0), (0, -1), (3, -3)}
    lit, dark = "", ""
    for q in range(-3, 4):
        for r in range(-3, 4):
            x = 50 + HEX_D * (q + r / 2)
            y = 50 + HEX_D * math.sqrt(3) / 2 * r
            if (q, r) in gone or math.hypot(x - 50, y - 50) > 33:
                continue
            p = "M" + "L".join(f"{n(a)} {n(b)}" for a, b in hexagon(x, y, 5.2)) + "Z"
            if (x - 50) + (y - 50) < -9:
                lit += p
            else:
                dark += p
    s = glow(46.4, 37.7)
    s += '<clipPath id="c-anom-dyson"><circle cx="50" cy="50" r="27.5"/></clipPath>'
    s += circ(50, 50, 27.5, "{base}")
    s += circ(43, 44, 11.5, "{light}") + circ(43, 44, 6.2, "#FFFFFF")
    s += sparkle(43, 44, 11)
    s += f'<g clip-path="url(#c-anom-dyson)"><path d="{dark}" fill="#3D4675"/><path d="{lit}" fill="#5F6BAA"/></g>'
    s += poly(hexagon(77, 21, 5.2, 14), "#5F6BAA")
    s += crescent(50, 50, 27.5, ".25") + rim(50, 50, 24.5)
    return s


def arc(cx, cy, r, a1, a2):
    x1, y1 = pol(cx, cy, r, a1)
    x2, y2 = pol(cx, cy, r, a2)
    return f"M{n(x1)} {n(y1)}A{n(r)} {n(r)} 0 0 1 {n(x2)} {n(y2)}"


def anom_lens():
    s = glow(46, 37.5)
    s += line(arc(50, 50, 31, 196, 250) + arc(50, 50, 35, 300, 352) + arc(50, 50, 30.5, 68, 128), "{light}", 3, ".9")
    s += dots([pol(50, 50, 31, 196), pol(50, 50, 31, 250), pol(50, 50, 35, 300),
               pol(50, 50, 30.5, 128), pol(50, 50, 30.5, 68)], "#FFFFFF", 4.6)
    x, y = pol(50, 50, 35, 352)
    s += sparkle(x, y, 6.5)
    s += circ(50, 50, 19, "{base}", ".3")
    s += sparkle(45.5, 46, 8.5)
    s += circ(58, 58.5, 2, "#FFFFFF", ".9")
    s += '<circle cx="50" cy="50" r="19" fill="none" stroke="{base}" stroke-width="5.4"/>'
    s += '<circle cx="50" cy="50" r="22.6" fill="none" stroke="{dark}" stroke-width="2"/>'
    s += line(arc(50, 50, 19, 190, 262), "#FFFFFF", 2.4, ".75")
    return s


BODIES = [
    # id, имя, kind, tier, base, сдвиг оттенка 2-й палитры (None — одна), hit_r, функция
    ("planet-gear", "Механический мир", "planet", "common", "#C9A25B", -25, 29, planet_gear),
    ("planet-ruin", "Мир-руины", "planet", "common", "#B8A68A", -25, 30, planet_ruin),
    ("planet-cutaway", "Мир в разрезе", "planet", "rare", "#E0A872", 25, 27, planet_cutaway),
    ("ast-carved", "Резной астероид", "asteroid", "common", "#BFA77A", -25, 26, ast_carved),
    ("ast-hollow", "Астероид-город", "asteroid", "rare", "#8A7CC8", -25, 30, ast_hollow),
    ("junk-relic", "Реликвия", "junk", "common", "#D9B98A", None, 29, junk_relic),
    ("junk-beacon", "Древний маяк", "junk", "common", "#9FB0C8", None, 30, junk_beacon),
    ("junk-arch", "Обломок арки", "junk", "common", "#BFA77A", None, 31, junk_arch),
    ("anom-dyson", "Сфера Дайсона", "anomaly", "rare", "#FFE29A", None, 31, anom_dyson),
    ("anom-lens", "Космическая линза", "anomaly", "common", "#9BD3FF", None, 30, anom_lens),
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
    for sid, name, kind, tier, base, dh, hit, _ in BODIES:
        pals = [palette(base)] + ([palette(shift(base, dh=dh))] if dh else [])
        out.append({"id": sid, "name": name, "kind": kind, "tier": tier, "palettes": pals,
                    "hx": None, "hy": None, "hit_r": hit, "sizes": ["S", "M", "L"], "sector": None})
    return out


# ---------- эмблема и сцена карты ----------
STONE, STONE_D, BRONZE, BRONZE_D = "#D9B98A", "#A8875C", "#C9A25B", "#9A7636"


def emblem():
    s = circ(50, 50, 46, "#161B3F")
    s += '<circle cx="50" cy="50" r="46" fill="none" stroke="#FFFFFF" stroke-width="3" opacity=".25"/>'
    s += dots([(20, 38), (80, 34), (84, 62), (16, 62)], "#FFFFFF", 4, ".8")
    s += f'<path d="M24 78V46A26 26 0 0 1 76 46V58L70 54L64 59V46A14 14 0 0 0 36 46V78Z" fill="{STONE}"/>'
    s += f'<path d="M30.5 78V46A19.5 19.5 0 0 1 69.5 46V54.4L64 59V46A14 14 0 0 0 36 46V78Z" fill="{NAVY}" opacity=".3"/>'
    s += f'<rect x="20" y="74" width="20" height="7" rx="2" fill="{STONE_D}"/>'
    s += poly([(63, 72), (72, 69), (76, 77), (66, 80)], STONE_D)
    s += circ(50, 26.5, 6.6, "#161B3F") + f'<circle cx="50" cy="26.5" r="5" fill="none" stroke="{TEAL}" stroke-width="3.4"/>'
    s += sparkle(50, 56, 10, "#FFE8A8")
    s += line("M27.4 44A22.8 22.8 0 0 1 43 23.6", "#FFFFFF", 2, ".5")
    return HEAD + s + "</svg>"


def region():
    def c(x, y, r, f, o=1):
        return f'<circle cx="{n(x)}" cy="{n(y)}" r="{n(r)}" fill="{f}" opacity="{o}"/>'
    s = c(50, 50, 46, BRONZE, .07) + c(50, 50, 37.7, BRONZE, .09) + c(50, 50, 29.4, BRONZE, .11)
    s += '<path d="' + "".join(f"M{x} {y}l.1 0" for x, y in [(14, 30), (30, 12), (88, 26), (90, 56), (56, 90), (12, 58)]) \
        + '" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round" opacity="0.7"/>'
    # мир-шестерня
    gx, gy = 54, 44
    lit = [15 + 30 * k for k in range(12) if not (0 <= (15 + 30 * k) <= 100)]
    shade = [15 + 30 * k for k in range(12) if 0 <= (15 + 30 * k) <= 100]
    s += c(gx, gy, 27, BRONZE, .18)
    s += f'<path d="{gear_teeth(gx, gy, 15, 23.5, 3.5, lit)}" fill="{BRONZE}"/>'
    s += f'<path d="{gear_teeth(gx, gy, 15, 23.5, 3.5, shade)}" fill="{BRONZE_D}"/>'
    s += c(gx, gy, 17.5, BRONZE)
    s += f'<circle cx="{gx}" cy="{gy}" r="11.4" fill="none" stroke="{BRONZE_D}" stroke-width="2" opacity=".85"/>'
    s += c(gx, gy, 7, BRONZE_D) + c(gx, gy, 4.6, TEAL) + c(gx - 1.3, gy - 1.3, 1.5, "#FFFFFF", .8)
    x1, y1 = pol(gx, gy, 17.5, -54)
    x2, y2 = pol(gx, gy, 17.5, 144)
    s += (f'<path d="M{n(x1)} {n(y1)}A17.5 17.5 0 1 1 {n(x2)} {n(y2)}A17.5 17.5 0 0 0 {n(x1)} {n(y1)}Z" '
          f'fill="{NAVY}" opacity="0.3"/>')
    x1, y1 = pol(gx, gy, 14.6, 195)
    x2, y2 = pol(gx, gy, 14.6, 255)
    s += (f'<path d="M{n(x1)} {n(y1)}A14.6 14.6 0 0 1 {n(x2)} {n(y2)}" fill="none" stroke="#fff" '
          'stroke-width="2" stroke-linecap="round" opacity=".5"/>')
    # обломок арки (слева внизу)
    s += f'<path d="M12 86V70A13 13 0 0 1 36.4 64L31.6 67.6L29.4 66A6.4 6.4 0 0 0 19 70V86Z" fill="{STONE}"/>'
    s += f'<path d="M16 86V70A9.4 9.4 0 0 1 31.6 67.6L29.4 66A6.4 6.4 0 0 0 19 70V86Z" fill="{NAVY}" opacity="0.3"/>'
    s += f'<rect x="9.5" y="84" width="12" height="4.4" rx="1.4" fill="{STONE_D}"/>'
    s += c(15.5, 76, 1.7, TEAL) + f'<polygon points="36,74 40,76.4 37.6,80.4 33.8,78" fill="{STONE_D}"/>'
    # маяк с лучом (справа внизу)
    s += f'<polygon points="80,65 47,74 50,88" fill="{TEAL}" opacity="0.22"/>'
    s += '<polygon points="77.4,90 84.6,90 83,70 79,70" fill="#9FB0C8"/>'
    s += f'<polygon points="81.6,70 83,70 84.6,90 82.6,90" fill="{NAVY}" opacity="0.3"/>'
    s += '<rect x="76.6" y="68" width="8.8" height="3" rx="1.2" fill="#6F86A8"/>'
    s += c(81, 65, 3.6, TEAL) + c(81, 65, 1.6, "#FFFFFF") + '<polygon points="76.6,62 85.4,62 81,56.6" fill="#9FB0C8"/>'
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' + s + "</svg>"


def main():
    os.makedirs(os.path.join(HERE, "bodies"), exist_ok=True)
    for sid, *_, fn in BODIES:
        svg = HEAD + fn() + "</svg>"
        els = svg.count("<") - svg.count("</") - 1
        assert len(svg.encode()) <= 3072 and els <= 30, (sid, len(svg), els)
        open(os.path.join(HERE, "bodies", sid + ".svg"), "w").write(svg)
        print(f"{sid:16s} {len(svg):5d} Б  {els:2d} эл.")
    for name, svg in (("emblem.svg", emblem()), ("region.svg", region())):
        assert len(svg.encode()) <= (3072 if name == "emblem.svg" else 4096), (name, len(svg))
        open(os.path.join(HERE, name), "w").write(svg)
        print(f"{name:16s} {len(svg):5d} Б")
    with open(os.path.join(HERE, "species.json"), "w") as f:
        json.dump(species(), f, ensure_ascii=False, indent=1)
        f.write("\n")


if __name__ == "__main__":
    main()
