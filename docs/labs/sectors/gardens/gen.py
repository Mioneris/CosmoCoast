"""Сектор «Дрейфующие сады»: генератор черновиков (тела, эмблема, сцена карты, species.json).

Запуск из корня репо:  python3 docs/labs/sectors/gardens/gen.py
Пишет только в свой каталог. Проверяет лимиты to-drawing.md (≤30 элементов, ≤3 КБ, префикс id).
"""
import colorsys, json, math, os, re

HERE = os.path.dirname(os.path.abspath(__file__))
HEAD = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" stroke-linecap="round" stroke-linejoin="round">'
NAVY = "#0B1026"


def f(v):
    return f"{v:.1f}".rstrip("0").rstrip(".")


def pol(cx, cy, r, a):
    a = math.radians(a)
    return cx + r * math.cos(a), cy + r * math.sin(a)


def c(x, y, r, fill, o=None):
    return f'<circle cx="{f(x)}" cy="{f(y)}" r="{f(r)}" fill="{fill}"' + (f' opacity="{o}"' if o else "") + "/>"


def glow(cx, cy, r):
    return c(cx, cy, min(r * 1.6, 48), "{glow}", ".12") + c(cx, cy, min(r * 1.3, 39), "{glow}", ".2")


def crescent(cx, cy, r, extra=""):
    x1, y1 = pol(cx, cy, r, -54)
    x2, y2 = pol(cx, cy, r, 144)
    return (f'<path d="M{f(x1)} {f(y1)}A{f(r)} {f(r)} 0 1 1 {f(x2)} {f(y2)}A{f(r)} {f(r)} 0 0 0 {f(x1)} {f(y1)}Z" '
            f'fill="{NAVY}" opacity=".3"{extra}/>')


def rim(cx, cy, r, w=2, o=".5"):
    x1, y1 = pol(cx, cy, r, 195)
    x2, y2 = pol(cx, cy, r, 255)
    return (f'<path d="M{f(x1)} {f(y1)}A{f(r)} {f(r)} 0 0 1 {f(x2)} {f(y2)}" fill="none" '
            f'stroke="#FFFFFF" stroke-width="{w}" opacity="{o}"/>')


def dots(pts, col, w, o=None):
    d = "".join(f"M{f(x)} {f(y)}l.1 0" for x, y in pts)
    return f'<path d="{d}" fill="none" stroke="{col}" stroke-width="{w}"' + (f' opacity="{o}"' if o else "") + "/>"


def blobs(lst, col, o=None):
    d = "".join(f"M{f(x - r)} {f(y)}a{f(r)} {f(r)} 0 1 0 {f(2 * r)} 0a{f(r)} {f(r)} 0 1 0 {f(-2 * r)} 0Z" for x, y, r in lst)
    return f'<path d="{d}" fill="{col}"' + (f' opacity="{o}"' if o else "") + "/>"


# ---------------- тела ----------------
def planet_moss():
    n, R, rb = 12, 24.5, 7
    pts = [pol(50, 50, R, 15 + i * 30) for i in range(n)]
    d = f"M{f(pts[0][0])} {f(pts[0][1])}" + "".join(f"A{rb} {rb} 0 0 1 {f(x)} {f(y)}" for x, y in pts[1:] + pts[:1]) + "Z"
    fl = [(40, 37), (60, 43), (45, 61), (63, 62)]
    petals = [(x + dx, y + dy) for x, y in fl for dx, dy in ((-2.6, 0), (2.6, 0), (0, -2.6), (0, 2.6))]
    return (HEAD + glow(50, 50, 28)
            + f'<clipPath id="c-planet-moss"><path d="{d}"/></clipPath><path d="{d}" fill="{{base}}"/>'
            + blobs([(53, 33, 5), (33, 52, 4.4), (56, 54, 5.6), (41, 70, 3.6)], "{dark}")
            + blobs([(36, 31, 4.6), (28, 43, 3.4), (47, 27, 3)], "{light}")
            + crescent(50, 50, 30, ' clip-path="url(#c-planet-moss)"')
            + dots(petals, "#FFE3F1", 3.6) + dots(fl, "#FFD36B", 3)
            + rim(50, 50, 24) + c(40, 44, 2.8, "#FFFFFF", ".3") + "</svg>")


def planet_firefly():
    on = [(38, 36), (52, 31), (64, 41), (33, 50), (48, 47), (61, 56), (40, 63), (54, 68), (68, 60)]
    out = [(17, 36), (80, 25), (83, 70)]
    return (HEAD + glow(50, 50, 26) + c(50, 50, 26, "#2E3A6B")
            + '<path d="M26 44A25 25 0 0 1 44 26A27 27 0 0 0 26 44Z" fill="#5568A8"/>'
            + crescent(50, 50, 26)
            + dots(on, "{glow}", 9.5, ".3") + dots(on, "{base}", 4.4) + dots(on[::2], "#FFFFFF", 2, ".9")
            + dots(out, "{glow}", 11, ".35") + dots(out, "{light}", 5)
            + rim(50, 50, 23, 3, ".9") + "</svg>")


ROCK, ROCK_D = "#C4A484", "#9C7F63"


def planet_isle():
    return (HEAD + glow(50, 50, 28)
            + '<path d="M70 50V63" fill="none" stroke="#9FE3FF" stroke-width="3.6"/>'
            + dots([(70, 70), (70, 76.5)], "#9FE3FF", 3.2) + dots([(70, 82.5)], "#9FE3FF", 2.4)
            + f'<polygon points="23,49 77,49 71,59 64,63 61,73 54,77 50,89 45,77 39,72 36,62 29,58" fill="{ROCK}"/>'
            + f'<path d="M33 58H47M41 67H55M47 76H52" fill="none" stroke="{ROCK_D}" stroke-width="2.2"/>'
            + f'<polygon points="50,49 77,49 71,59 64,63 61,73 54,77 50,89" fill="{NAVY}" opacity=".3"/>'
            + f'<polygon points="22,72 29,70 31,76 25,79" fill="{ROCK}"/>'
            + '<path d="M56 40V26" fill="none" stroke="#8C6A4A" stroke-width="4.4"/>'
            + c(57.5, 19.5, 10.5, "{dark}") + c(55.5, 17.5, 10, "{base}") + c(52, 14, 4.6, "{light}")
            + '<path d="M19 47C19 40 28 37 50 37C72 37 81 40 81 47C81 51 76 54 72 51C69 56 63 56 60 52C56 57 50 57 47 52'
              'C43 56 37 56 34 52C30 55 19 54 19 47Z" fill="{base}"/>'
            + '<path d="M50 37C72 37 81 40 81 47C81 51 76 54 72 51C69 56 63 56 60 52C56 57 50 57 50 52Z" fill="#0B1026" opacity=".18"/>'
            + '<path d="M24 43C30 40 38 39.5 46 39.5" fill="none" stroke="#FFFFFF" stroke-width="2" opacity=".55"/>'
            + "</svg>")


def star_lantern():
    return (HEAD + glow(50, 49, 28)
            + '<path d="M45 20Q50 9 55 20" fill="none" stroke="{dark}" stroke-width="2.6"/>'
            + '<path d="M50 76V86" fill="none" stroke="{dark}" stroke-width="2.6"/>' + c(50, 89, 3.4, "{base}")
            + '<ellipse cx="50" cy="49" rx="24" ry="24" fill="{base}"/>'
            + '<ellipse cx="50" cy="49" rx="14.5" ry="24" fill="{light}" opacity=".45"/>'
            + '<path d="M38 28.5C27 40 27 58 38 69.5M62 28.5C73 40 73 58 62 69.5M50 25V73" fill="none" stroke="{dark}" stroke-width="2.2" opacity=".85"/>'
            + c(50, 49, 12, "{light}") + c(50, 49, 6.5, "#FFFFFF", ".85")
            + '<rect x="39" y="20" width="22" height="6.5" rx="2.5" fill="{dark}"/>'
            + '<rect x="39" y="71.5" width="22" height="6.5" rx="2.5" fill="{dark}"/>'
            + c(38, 39, 3, "#FFFFFF", ".45") + "</svg>")


SEED, SEED_L = "#C9996A", "#EBCBA4"


def comet_seed():
    hx = hy = 68
    ends = []
    for a, L in ((-32, 42), (-16, 51), (0, 57), (16, 51), (32, 42)):
        ends.append((-L * math.cos(math.radians(a)), L * math.sin(math.radians(a))))
    stalks = "".join(f"M-8 0L{f(x)} {f(y)}" for x, y in ends)
    tufts = "".join(c(x, y, 6.4, "{base}", ".95") for x, y in ends)
    return (HEAD + glow(hx, hy, 17)
            + f'<g transform="translate({hx} {hy}) rotate(45)">'
            + f'<path d="{stalks}" fill="none" stroke="{{dark}}" stroke-width="2.2"/>'
            + dots(ends, "{glow}", 19, ".3") + tufts
            + dots([(x + 1.6, y - 1.6) for x, y in ends], "#FFFFFF", 4.4, ".8")
            + f'<ellipse cx="0" cy="0" rx="15.5" ry="10" fill="{SEED}"/>'
            + f'<path d="M-9 -3Q-2 -7 6 -4" fill="none" stroke="{SEED_L}" stroke-width="3"/>'
            + f'<path d="M2 -9.9A15.5 10 0 0 1 2 9.9Q-3 0 2 -9.9Z" fill="{NAVY}" opacity=".3"/>'
            + '<path d="M-13 3Q-13 -6 -4 -8" fill="none" stroke="#FFFFFF" stroke-width="2" opacity=".55"/>'
            + "</g></svg>")


def ast_spore():
    # ворсинки — короткие толстые «пеньки» со скруглёнными концами (не иглы): длина 4,5–6,5 ед. при толщине 5,6
    d = ""
    for i in range(14):
        a = 8 + i * 360 / 14
        x1, y1 = pol(50, 50, 19, a)
        x2, y2 = pol(50, 50, 25.5 if i % 2 else 23.5, a)
        d += f"M{f(x1)} {f(y1)}L{f(x2)} {f(y2)}"
    return (HEAD + glow(50, 50, 28)
            + f'<path d="{d}" fill="none" stroke="{{dark}}" stroke-width="5.6"/>'
            + c(50, 50, 21, "{base}")
            + c(43, 45, 4.6, "{dark}") + c(58, 50, 3.8, "{dark}") + c(47, 61, 3.2, "{dark}")
            + crescent(50, 50, 21) + rim(50, 50, 18) + c(42, 41, 2.4, "#FFFFFF", ".3")
            + c(80, 24, 4.2, "{base}") + c(87, 35, 2.8, "{base}") + "</svg>")


STONE, STONE_D = "#8F88A6", "#6E6787"


def ast_coral():
    cor = ("M50 54V15M50 42L40 31V22M50 35L60 25V17"
           "M31 56V35M31 47L23 39V33M31 41L37 33"
           "M69 56V31M69 47L78 39V32M69 40L63 32")
    tips = [(50, 15), (40, 22), (60, 17), (31, 35), (23, 33), (37, 33), (69, 31), (78, 32), (63, 32)]
    return (HEAD + glow(50, 50, 28)
            + f'<path d="{cor}" fill="none" stroke="{{dark}}" stroke-width="6.4"/>'
            + f'<path d="{cor}" fill="none" stroke="{{base}}" stroke-width="4.4"/>'
            + dots(tips, "{light}", 4.4)
            + f'<polygon points="21,63 30,53 46,49 64,51 79,59 77,73 61,82 38,82 24,75" fill="{STONE}"/>'
            + blobs([(37, 67, 4.2), (57, 71, 3.4), (66, 61, 2.6)], STONE_D)
            + f'<polygon points="79,59 77,73 61,82 38,82 33,80.5 73,55.8" fill="{NAVY}" opacity=".3"/>'
            + '<path d="M24 75L21 63L30 53L46 49" fill="none" stroke="#FFFFFF" stroke-width="2" opacity=".55"/>'
            + "</svg>")


VINE, LEAF = "#5FB04F", "#9BE07A"


def junk_overgrown():
    def leaf(x, y, a):
        return f'<ellipse cx="{x}" cy="{y}" rx="6" ry="3.2" transform="rotate({a} {x} {y})" fill="{LEAF}"/>'
    return (HEAD + glow(50, 50, 30)
            + '<polygon points="27,53 15,53 19,57 13,60 18,64 27,64" fill="{dark}"/>'
            + '<path d="M58 44L65 32" fill="none" stroke="{dark}" stroke-width="3.4"/>'
            + '<g transform="translate(70 25) rotate(40)"><path d="M-16 0Q0 18 16 0Z" fill="{dark}"/>'
              '<ellipse cx="0" cy="0" rx="16" ry="5" fill="{light}"/>'
              '<path d="M0 0V-9" fill="none" stroke="{light}" stroke-width="2.4"/><circle cx="0" cy="-10" r="2.8" fill="{light}"/></g>'
            + '<rect x="26" y="42" width="38" height="33" rx="5" fill="{base}"/>'
            + '<rect x="26" y="48" width="38" height="5" fill="{light}" opacity=".7"/>'
            + '<path d="M45 58V75" fill="none" stroke="{dark}" stroke-width="2"/>'
            + dots([(32, 69), (58, 69)], "{dark}", 3.4)
            + f'<path d="M64 44V70A5 5 0 0 1 59 75H33Z" fill="{NAVY}" opacity=".3"/>'
            + '<path d="M27 56V47A5 5 0 0 1 32 43H42" fill="none" stroke="#FFFFFF" stroke-width="2" opacity=".5"/>'
            + f'<path d="M19 86C24 74 34 80 39 69C44 58 34 56 43 48C51 41 58 50 63 39C66 32 74 36 77 30" fill="none" stroke="{VINE}" stroke-width="3.6"/>'
            + leaf(17, 80, -55) + leaf(31, 71, 20) + leaf(45, 62, -60) + leaf(37, 49, -30) + leaf(56, 51, 35) + leaf(69, 41, 60)
            + c(47, 44, 3.4, "#FF9BD0") + c(47, 44, 1.5, "#FFE9B0") + "</svg>")


def anom_bloom():
    pet = "".join(f'<path d="M50 45C61 36 61 20 50 9C39 20 39 36 50 45Z" transform="rotate({k * 60} 50 50)" fill="{{base}}" opacity=".55"/>'
                  for k in range(6))
    sep = " ".join(f"{f(x)},{f(y)}" for i in range(12) for x, y in [pol(50, 50, 31 if i % 2 == 0 else 13, -60 + i * 30)])
    ribs = "".join(f"M{f(x1)} {f(y1)}L{f(x2)} {f(y2)}" for k in range(6)
                   for (x1, y1), (x2, y2) in [(pol(50, 50, 16, -90 + k * 60), pol(50, 50, 30, -90 + k * 60))])
    pollen = [pol(50, 50, 41, -60 + k * 60) for k in range(6)]
    return (HEAD + glow(50, 50, 30)
            + f'<polygon points="{sep}" fill="{{dark}}" opacity=".5"/>' + pet
            + f'<path d="{ribs}" fill="none" stroke="{{light}}" stroke-width="2" opacity=".7"/>'
            + c(50, 50, 12, "{glow}", ".55") + c(50, 50, 8, "#FFE9B0") + c(50, 50, 4.2, "#FFFFFF", ".9")
            + dots(pollen, "#FFF1A8", 3.6) + dots([pol(50, 50, 44, a) for a in (-90, 30, 150)], "#FFF1A8", 2.4, ".8")
            + "</svg>")


WHALE = ("M12 55C12 40 29 30 47 31C59 32 67 39 72 46C76 44 78 41 79 37C75 34 73 29 75 23C79 27 83 29 85 33"
         "C88 29 92 26 97 27C96 33 92 38 87 41C86 49 82 57 74 61C66 68 53 73 40 73C24 73 12 67 12 55Z")


def anom_whale():
    return (HEAD + glow(50, 50, 30)
            + f'<clipPath id="c-anom-whale"><path d="{WHALE}"/></clipPath>'
            + '<path d="M38 68C39 78 47 85 57 83C53 79 51 73 50 67Z" fill="{dark}"/>'
            + f'<path d="{WHALE}" fill="{{base}}"/>'
            + '<ellipse cx="34" cy="74" rx="30" ry="15" fill="{light}" clip-path="url(#c-anom-whale)"/>'
            + '<path d="M17 65Q30 62 44 68M22 71Q33 68 48 73" fill="none" stroke="{base}" stroke-width="2.2" clip-path="url(#c-anom-whale)"/>'
            + '<path d="M45 29C60 29 70 38 74 46C80 52 84 44 87 41C86 49 82 57 74 61C66 68 53 73 40 73C62 68 66 45 45 29Z" fill="#0B1026" opacity=".22" clip-path="url(#c-anom-whale)"/>'
            + dots([(40, 41), (55, 44), (63, 55), (47, 55), (31, 47)], "#FFFFFF", 3, ".9")
            + '<path d="M52 36V42M49 39H55" fill="none" stroke="#FFFFFF" stroke-width="2"/>'
            + c(22, 53, 2.6, NAVY)
            + '<path d="M18 44C24 36 34 33 44 33" fill="none" stroke="#FFFFFF" stroke-width="2" opacity=".5"/>'
            + dots([(27, 24)], "{light}", 4.6) + dots([(22, 16)], "{light}", 3.6) + dots([(29, 10)], "{light}", 2.6)
            + "</svg>")


BODIES = {
    "planet-moss": planet_moss, "planet-firefly": planet_firefly, "planet-isle": planet_isle,
    "star-lantern": star_lantern, "comet-seed": comet_seed, "ast-spore": ast_spore, "ast-coral": ast_coral,
    "junk-overgrown": junk_overgrown, "anom-bloom": anom_bloom, "anom-whale": anom_whale,
}

# id, name, kind, tier, base, сдвиг оттенка 2-й палитры (None — одна), hx, hy, hit_r, sizes
SPECIES = [
    ("planet-moss", "Мшистый мир", "planet", "common", "#8FD16B", 25, None, None, 28, "SML"),
    ("planet-firefly", "Мир светлячков", "planet", "common", "#FFE08A", 25, None, None, 27, "SML"),
    ("planet-isle", "Летучий остров", "planet", "rare", "#7CC46A", -25, None, None, 32, "SML"),
    ("star-lantern", "Звезда-фонарик", "star", "common", "#FFB46B", -25, None, None, 27, "SM"),
    ("comet-seed", "Комета-семечко", "comet", "common", "#F4EEDC", -25, 68, 68, 17, "SML"),
    ("ast-spore", "Спора", "asteroid", "common", "#8FDCCB", 25, None, None, 27, "SM"),
    ("ast-coral", "Коралловый астероид", "asteroid", "common", "#FF8F7A", -25, None, None, 31, "SML"),
    ("junk-overgrown", "Заросший зонд", "junk", "common", "#9FB0C8", None, None, None, 32, "SML"),
    ("anom-bloom", "Космический цветок", "anomaly", "rare", "#FF9BD0", None, None, None, 34, "SML"),
    ("anom-whale", "Звёздный кит", "anomaly", "rare", "#6E8FE0", None, None, None, 34, "ML"),
]


def shade(hex_, dl=0.0, dh=0.0):
    r, g, b = (int(hex_[i:i + 2], 16) / 255 for i in (1, 3, 5))
    h, l, s = colorsys.rgb_to_hls(r, g, b)
    r, g, b = colorsys.hls_to_rgb((h + dh / 360) % 1, min(1, max(0, l + dl)), s)
    return "#" + "".join(f"{round(v * 255):02X}" for v in (r, g, b))


def palette(base):
    return {"base": base, "light": shade(base, .12), "dark": shade(base, -.18), "glow": shade(base, .12)}


def species():
    out = []
    for id_, name, kind, tier, base, dh, hx, hy, hit, sizes in SPECIES:
        pals = [palette(base)] + ([palette(shade(base, 0, dh))] if dh else [])
        out.append({"id": id_, "name": name, "kind": kind, "tier": tier, "palettes": pals,
                    "hx": hx, "hy": hy, "hit_r": hit, "sizes": list(sizes), "sector": None})
    return out


# ---------------- эмблема и сцена карты ----------------
G1, G1L, G2, G2D, FLY = "#8FD16B", "#B9E6A0", "#FF8F7A", "#D96E5C", "#FFE08A"


def emblem():
    fl = [(23, 40), (77, 31), (74, 64)]
    return (HEAD + c(50, 50, 46, "#161B3F")
            + '<circle cx="50" cy="50" r="46" fill="none" stroke="#FFFFFF" stroke-width="3" opacity=".25"/>'
            + f'<polygon points="28,56 72,56 63,67 57,71 50,84 44,71 37,66" fill="{G2}"/>'
            + f'<polygon points="50,56 72,56 63,67 57,71 50,84" fill="{NAVY}" opacity=".3"/>'
            + '<path d="M54 49V37" fill="none" stroke="#E8C9A0" stroke-width="4.6"/>'
            + c(54, 27, 11.5, G1) + c(50.5, 23.5, 5, G1L)
            + f'<path d="M23 54C23 48 33 46 50 46C67 46 77 48 77 54C77 58 71 60 67 57C63 61 56 61 52 57C47 61 40 61 36 57C31 60 23 59 23 54Z" fill="{G1}"/>'
            + dots(fl, FLY, 11, ".3") + dots(fl, FLY, 5.4) + "</svg>")


def region():
    def petal(k):
        return f'<ellipse cx="76" cy="20.5" rx="4.2" ry="7" transform="rotate({k * 60} 76 29)" fill="#FF9BD0" opacity=".8"/>'
    fl = [(16, 38), (25, 27), (12, 54), (30, 84), (84, 62), (90, 74), (76, 80), (64, 88)]
    s = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">'
    s += c(50, 50, 46, G1, ".07") + c(50, 50, 37.7, G1, ".09") + c(50, 50, 29.4, G1, ".11")
    s += '<path d="M40 12l.1 0M92 44l.1 0M8 74l.1 0M52 92l.1 0M60 6l.1 0" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round" opacity=".75"/>'
    # остров
    s += '<path d="M62 56V68" fill="none" stroke="#9FE3FF" stroke-width="3" stroke-linecap="round"/>'
    s += '<path d="M62 74l.1 0M62 80l.1 0" stroke="#9FE3FF" stroke-width="2.8" stroke-linecap="round"/>'
    s += '<path d="M62 85.5l.1 0" stroke="#9FE3FF" stroke-width="2" stroke-linecap="round"/>'
    s += f'<polygon points="20,56 68,56 61,66 55,69 52,78 46,81 43,91 39,80 34,76 31,67 25,63" fill="{G2}"/>'
    s += f'<path d="M30 63H42M36 72H48" fill="none" stroke="{G2D}" stroke-width="2" stroke-linecap="round"/>'
    s += f'<polygon points="43,56 68,56 61,66 55,69 52,78 46,81 43,91" fill="{NAVY}" opacity=".3"/>'
    s += f'<polygon points="14,74 20,72 22,77 17,80" fill="{G2}"/>'
    s += '<path d="M48 48V36" fill="none" stroke="#E8C9A0" stroke-width="3.6" stroke-linecap="round"/>'
    s += c(49, 29, 9.5, "#6FB552") + c(47.5, 27.5, 9, G1) + c(44.5, 24.5, 4, G1L)
    s += (f'<path d="M16 54C16 48 26 45 44 45C62 45 72 48 72 54C72 58 67 60 64 57C61 61 55 61 52 58C48 62 42 62 39 58'
          f'C35 61 29 61 26 58C22 60 16 59 16 54Z" fill="{G1}"/>')
    s += '<path d="M21 50C27 47.5 34 47 41 47" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".5"/>'
    # цветок
    s += c(76, 29, 15, "#FF9BD0", ".16") + "".join(petal(k) for k in range(6))
    s += c(76, 29, 4.2, "#FFE9B0") + c(76, 29, 2, "#FFFFFF")
    # светлячки
    d = "".join(f"M{x} {y}l.1 0" for x, y in fl)
    s += f'<path d="{d}" stroke="{FLY}" stroke-width="7.5" stroke-linecap="round" opacity=".3"/>'
    s += f'<path d="{d}" stroke="{FLY}" stroke-width="3.4" stroke-linecap="round"/>'
    return s + "</svg>"


def n_elements(svg):
    return len(re.findall(r"<(circle|path|polygon|ellipse|rect|line|clipPath)\b", svg))


def main():
    os.makedirs(os.path.join(HERE, "bodies"), exist_ok=True)
    for id_, fn in BODIES.items():
        svg = fn()
        n, size = n_elements(svg), len(svg.encode())
        ids = re.findall(r'id="([^"]+)"', svg)
        assert n <= 30 and size <= 3072, (id_, n, size)
        assert all(i == "c-" + id_ for i in ids), (id_, ids)
        assert not re.search(r"<(text|image|use|filter|mask|linearGradient|radialGradient)", svg)
        open(os.path.join(HERE, "bodies", id_ + ".svg"), "w").write(svg)
        print(f"{id_:16} {n:2} эл. {size:5} Б")
    for name, svg, lim in (("emblem.svg", emblem(), 3072), ("region.svg", region(), 4096)):
        assert len(svg.encode()) <= lim and n_elements(svg) <= 60
        assert not re.search(r"<(text|image|use|filter|mask|linearGradient|radialGradient)", svg)
        open(os.path.join(HERE, name), "w").write(svg)
        print(f"{name:16} {n_elements(svg):2} эл. {len(svg.encode()):5} Б")
    with open(os.path.join(HERE, "species.json"), "w") as fp:
        json.dump(species(), fp, ensure_ascii=False, indent=1)
        fp.write("\n")


if __name__ == "__main__":
    main()
