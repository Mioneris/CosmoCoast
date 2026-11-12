"""Сектор «Звёздные ясли» (nursery): тела, species.json, эмблема и сцена карты.

Запуск из корня репо: python3 docs/labs/sectors/nursery/draw.py
Пишет только в docs/labs/sectors/nursery/. Примитивы — tools/assets-gen/lib.py (только чтение).
"""
import os, sys, math, json, colorsys
import xml.etree.ElementTree as ET

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..', '..', '..', '..'))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'assets-gen'))
from lib import (n, pp, circ, ell, poly, path, line, ring, dots, g, glow, pol, ang, irr, rotp,
                 crescent, rim, spot, spark, shade_poly, rim_poly, smooth, svg, SH, W)

OUT = os.path.join(HERE, 'bodies')
os.makedirs(OUT, exist_ok=True)


# ---------- цвет (те же правила, что tools/assets-gen/build.py) ----------
def h2rgb(h): h = h.lstrip('#'); return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))
def rgb2h(r, g_, b): return '#%02X%02X%02X' % tuple(max(0, min(255, round(v * 255))) for v in (r, g_, b))
def adj(hexc, dh=0, dl=0):
    r, g_, b = h2rgb(hexc); h, l, s = colorsys.rgb_to_hls(r, g_, b)
    h = (h + dh / 360) % 1; l = max(.08, min(.97, l + dl))
    return rgb2h(*colorsys.hls_to_rgb(h, l, s))
def pal(base, shift=0):
    b = adj(base, shift)
    return {'base': b, 'light': adj(b, 0, .12), 'dark': adj(b, 0, -.18), 'glow': adj(b, 0, .12)}


# ---------- общие фигуры ----------
def drop(cx, cy, r, L, deg, fill, a=None):
    """Капля: круглая часть r в (cx,cy), острие на расстоянии L в сторону deg."""
    d = 'M0 %sQ%s %s %s 0A%s %s 0 0 1 %s 0Q%s %s 0 %sZ' % (
        n(-L), n(r * 1.05), n(-r * 1.1), n(r), n(r), n(r), n(-r), n(-r * 1.05), n(-r * 1.1), n(-L))
    return path(d, fill, a, ' transform="translate(%s %s) rotate(%s)"' % (n(cx), n(cy), n(deg + 90)))

def scallop(cx, cy, R, k, bump, rot=0):
    """Пушистый контур: k дуг-«кочек» по окружности R."""
    P = pol(cx, cy, R, k, rot)
    d = 'M' + pp([P[0]])
    for i in range(k):
        d += 'A%s %s 0 0 1 %s' % (n(bump), n(bump), pp([P[(i + 1) % k]]))
    return d + 'Z'

def spark4(x, y, r, fill, a=None, k=.28):
    P = [ang(x, y, r if i % 2 == 0 else r * k, -90 + 45 * i) for i in range(8)]
    return poly(P, fill, a)


# ---------- тела ----------
def comet_petal():
    hx = hy = 66
    E = glow(hx, hy, 14)
    # хвост: 5 лепестков-капель по оси 225°, острием к голове
    for i, (dist, off, r, col, a) in enumerate([(23, 5, 6.5, '{light}', .9), (33, -6, 5.6, '{base}', .85),
                                               (42, 4, 4.8, '{light}', .75), (50, -4, 4, '{base}', .65), (57, 2, 3.2, '{light}', .55)]):
        x = hx - dist * .7071 - off * .7071; y = hy - dist * .7071 + off * .7071
        E.append(drop(x, y, r, r * 2.3, 45 + off * 1.5, col, a))
    # голова-бутон: два чашелистика позади, бутон, складка лепестка
    E.append(drop(hx, hy, 9, 21, 200, '{dark}'))
    E.append(drop(hx, hy, 9, 21, 250, '{dark}'))
    E.append(circ(hx, hy, 13, '{base}'))
    E.append(drop(hx + 1, hy + 1, 7.5, 17, 225, '{light}', .9))
    E.append(crescent(hx, hy, 13))
    E.append(rim(hx, hy, 13))
    E.append(spot(hx, hy, 13, 2.4))
    return E, (hx, hy), 16

def star_cocoon():
    cx, cy = 50, 52
    egg = smooth([(50, 17), (63, 25), (69, 46), (66, 68), (50, 82), (34, 68), (31, 46), (37, 25)])
    E = [circ(50, 50, 44, '{glow}', .12), circ(50, 50, 36, '{glow}', .2)]
    E.append(path(egg, '{dark}'))
    E.append(ell(50, 54, 15, 19, '{base}', .55))
    # трещины: светлое ядро светит наружу
    cr = 'M33 44L41 47L38 54L47 58L44 66M60 28L57 37L64 42L58 49M67 57L59 60L61 67'
    E.append(line(cr, '{light}', 5))
    E.append(line(cr, W, 2, .9))
    # скол сверху справа: окно в ядро
    E.append(poly([(55, 24), (63, 28), (66, 35), (58, 33)], '{light}'))
    E.append(circ(62, 31, 2.6, W))
    # отлетевшие осколки скорлупы
    E.append(poly([(70, 18), (76, 16), (74, 22)], '{dark}'))
    E.append(poly([(79, 27), (84, 28), (80, 32)], '{dark}', .8))
    E.append(line('M34.5 36A24 24 0 0 1 44 25.5', W, 2, .5))
    return E, None, 27

def star_cluster():
    E = [circ(50, 50, 46, '{glow}', .12), circ(50, 50, 37, '{glow}', .2)]
    # мягкое облако
    for x, y, r, a in [(44, 54, 21, .35), (60, 46, 17, .3), (50, 40, 14, .25), (38, 42, 11, .25)]:
        E.append(circ(x, y, r, '{base}', a))
    # 5 звёзд разной величины: 4-лучевой блик + ядро
    for x, y, r in [(48, 48, 15), (66, 38, 9), (32, 60, 9.5), (62, 63, 7), (34, 33, 6)]:
        E.append(circ(x, y, r * .55, '{light}', .45))
        E.append(spark4(x, y, r, '{light}'))
        E.append(circ(x, y, r * .2, W))
    return E, None, 30

def star_flare():
    cx = cy = 50; R = 19
    E = [circ(cx, cy, 31, '{glow}', .12), circ(cx, cy, 25, '{glow}', .2)]
    loops = []
    for deg, h, w in [(-65, 22, 26), (60, 18, 22), (180, 20, 24)]:
        a0, a1 = deg - w / 2, deg + w / 2
        p0, p1 = ang(cx, cy, R - 1, a0), ang(cx, cy, R - 1, a1)
        c0, c1 = ang(cx, cy, R + h * 1.35, a0 - 6), ang(cx, cy, R + h * 1.35, a1 + 6)
        loops.append('M%sC%s %s %s' % (pp([p0]), pp([c0]), pp([c1]), pp([p1])))
    d = ''.join(loops)
    E.append(line(d, '{base}', 6))
    E.append(line(d, '{light}', 2.5))
    E.append(circ(cx, cy, R, '{base}'))
    E.append(circ(cx, cy, 13, '{light}'))
    E.append(circ(cx, cy, 7.5, W))
    E.append(rim(cx, cy, R, w=2, a=.6))
    # искры у петель
    E.append(dots([(84, 24), (16, 46), (78, 80)], '{light}', 3.2))
    return E, None, 25

def planet_proto():
    cx = cy = 50; R = 21
    E = glow(cx, cy, R)
    E.append(circ(cx, cy, R, '{base}'))
    # расплавленные пятна
    E.append(ell(43, 44, 8, 5, '{light}', .9, -30))
    E.append(ell(57, 57, 6, 3.5, '{light}', .7, -30))
    E.append(ell(56, 41, 3.5, 2.5, '{light}', .8))
    E.append(crescent(cx, cy, R))
    E.append(rim(cx, cy, R))
    E.append(spot(cx, cy, R))
    # рассыпь камешков, не кольцо: разный радиус и размер
    rocks = [(20, 34, 5), (75, 21, 4), (84, 47, 3.2), (78, 76, 4.5), (52, 85, 3.4), (22, 74, 3.8), (13, 55, 2.6), (40, 14, 3)]
    for i, (x, y, r) in enumerate(rocks):
        P = irr(x, y, [r, r * .8, r * .95, r * .7, r * .9], i * 37)
        E.append(poly(P, '{dark}' if i % 2 else '{base}'))
    E.append(dots([(30, 22), (88, 34), (66, 88)], '{light}', 2.4))
    return E, None, 26

def planet_cloud():
    cx = cy = 50
    E = glow(cx, cy, 27)
    # слои: тень (сдвиг вниз-вправо) → основной → светлый → белый — поверхности нет
    E.append(path(scallop(52.5, 52.5, 22, 7, 11, 10), '{dark}'))
    E.append(path(scallop(cx, cy, 22, 7, 11, 10), '{base}'))
    E.append(path(scallop(46, 46, 14, 6, 7, 0), '{light}', .9))
    E.append(path(scallop(43, 42, 7, 5, 4, 20), W, .45))
    E.append(path(smooth([(30, 56), (44, 60), (58, 58), (70, 54), (66, 62), (48, 66), (34, 64)]), '{light}', .55))
    E.append(path(smooth([(40, 70), (54, 70), (62, 66), (58, 74), (44, 75)]), '{dark}', .5))
    return E, None, 28

def planet_amber():
    cx = cy = 50
    P = [(72, 18), (70, 34), (75, 50), (71, 66), (58, 77), (41, 77), (28, 66), (25, 50), (31, 36), (46, 29), (60, 25)]
    d = smooth(P)
    E = [circ(50, 50, 42, '{glow}', .12), circ(50, 50, 34, '{glow}', .2)]
    E.append(path(d, '{base}', .65))
    E.append(path(d, 'none', None, ' stroke="{light}" stroke-width="2.5" opacity=".7"'))
    # грань светлее
    E.append(path(smooth([(34, 33), (49, 27), (56, 33), (44, 44), (32, 47)]), '{light}', .4))
    # «мушка»: тельце, крылья, лапки
    E.append(ell(46, 55, 7, 4.5, '#FFFFFF', .55, -35))
    E.append(ell(55, 52, 6, 4, '#FFFFFF', .45, 20))
    E.append(ell(51, 58, 6, 3.2, '#3A2323', .9, -20))
    E.append(circ(57, 56, 2.6, '#3A2323', .9))
    E.append(line('M48 61L45 66M52 62L51 67', '#3A2323', 2, .8))
    # пузырьки
    for x, y, r in [(62, 40, 3.4), (36, 60, 2.6), (60, 66, 2.2), (68, 52, 1.8)]:
        E.append(ring(x, y, r, W, 2, .55))
    E.append(path(smooth([(72, 52), (71, 66), (58, 77), (41, 77), (29, 67), (46, 71), (63, 66)]), SH, .3))
    E.append(line('M30 42A24 24 0 0 1 42 28', W, 2, .55))
    E.append(spark(40, 35, 4.5))
    return E, None, 26

def planet_aurora():
    cx = cy = 50; R = 21
    BODY = '#22306B'
    E = glow(cx, cy, R + 8)
    E.append(circ(cx, cy, R, BODY))
    E.append(circ(cx, cy, R - 7, '#2C3C80', .8))
    def wave_arc(r, a0, a1, amp, k):
        pts = []
        steps = 24
        for i in range(steps + 1):
            t = i / steps; a = a0 + (a1 - a0) * t
            rr = r + amp * math.sin(t * math.pi * k)
            pts.append(ang(cx, cy, rr, a))
        return 'M' + pp(pts[:1]) + ''.join('L' + pp([p]) for p in pts[1:])
    north = wave_arc(R + 6, 215, 325, 2.6, 4)
    south = wave_arc(R + 6, 35, 145, 2.6, 4)
    for d in (north, south):
        E.append(line(d, '{base}', 7, .45))
        E.append(line(d, '{base}', 3.5))
        E.append(line(d, '{light}', 2, .9))
    # отсвет сияний на диске
    E.append(ell(50, 33, 10, 3, '{base}', .45))
    E.append(ell(50, 67, 10, 3, '{base}', .35))
    E.append(crescent(cx, cy, R))
    E.append(rim(cx, cy, R, a=.7))
    E.append(spot(cx, cy, R, a=.35))
    return E, None, 27

def ast_dust():
    cx = cy = 50
    radii = [24, 18, 24, 18.5, 25, 18, 23.5, 17.5, 24.5, 18.5, 23, 17.5]
    P = irr(cx, cy, radii, 8)
    E = glow(cx, cy, 22)
    E.append(path(smooth(P, t=.9), '{base}'))
    for x, y, r, col, a in [(42, 44, 7, '{light}', .55), (58, 40, 5, '{light}', .45), (55, 59, 7.5, '{dark}', .6),
                            (40, 60, 5, '{dark}', .5), (62, 52, 3.5, '{light}', .4)]:
        E.append(circ(x, y, r, col, a))
    E.append(shade_poly(P, cx, cy, .25))
    E.append(rim(cx, cy, 22, a=.45))
    # отставшие комочки и искры-крупинки
    for x, y, r in [(77, 36, 3.6), (22, 70, 3), (74, 72, 2.4)]:
        E.append(circ(x, y, r, '{base}', .85))
    E.append(spark4(26, 30, 5, W))
    E.append(spark4(80, 58, 4, W, .85))
    E.append(spark4(46, 82, 3.6, W, .8))
    return E, None, 23

def junk_greenhouse():
    E = [circ(50, 52, 42, '{glow}', .12), circ(50, 52, 34, '{glow}', .2)]
    # купол-стекло
    dome = 'M26 60A24 24 0 0 1 74 60Z'
    E.append(path(dome, '{base}', .5))
    # росток
    E.append(line('M50 60C49 52 52 47 50 40', '#4FAE5A', 3))
    E.append(ell(44, 45, 6, 3, '#7FD66B', None, -30))
    E.append(ell(56, 41, 5.5, 2.8, '#7FD66B', None, 30))
    E.append(circ(50, 39, 2.2, '#7FD66B'))
    # каркас купола
    E.append(line('M26 60A24 24 0 0 1 74 60M50 36L50 60M33 43Q42 52 42 60M67 43Q58 52 58 60', '{dark}', 2.5))
    # разбитая панель: дыра с рваным краем и осколок
    E.append(poly([(60, 38), (66, 41), (63, 46), (68, 50), (61, 49), (58, 44)], '#0B1026', .55))
    E.append(poly([(76, 26), (82, 29), (77, 33)], '{light}', .8))
    E.append(poly([(84, 37), (88, 38), (85, 42)], '{light}', .6))
    # модуль-основание, металл
    base = [(22, 60), (78, 60), (74, 74), (26, 74)]
    E.append(poly(base, '#A9B4C8'))
    E.append(path('M23 63L77 63L76.2 66L23.8 66Z', '#CED5E0'))
    E.append(line('M38 66L38 74M62 66L62 74', '#7183A4', 2))
    E.append(circ(31, 70, 1.6, '#7183A4'))
    E.append(circ(69, 70, 1.6, '#7183A4'))
    E.append(shade_poly(base, 50, 67, .1))
    E.append(line('M30 52A22 22 0 0 1 44 39', W, 2, .55))
    E.append(spark(36, 47, 3.6))
    return E, None, 27

def anom_jelly():
    E = [circ(50, 46, 44, '{glow}', .12), circ(50, 44, 34, '{glow}', .2)]
    # щупальца
    tent = ''
    for i, x in enumerate([33, 42, 50, 58, 67]):
        s = -1 if i % 2 else 1
        tent += 'M%s 54Q%s 64 %s 72T%s 90' % (n(x), n(x + 6 * s), n(x), n(x))
    E.append(line(tent, '{base}', 3, .8))
    # колокол со волнистым краем
    bell = 'M24 52C24 30 36 20 50 20C64 20 76 30 76 52Q71 57 66 53Q60 58 55 53Q50 58 45 53Q40 58 34 53Q29 57 24 52Z'
    E.append(path(bell, '{base}', .55))
    E.append(path('M32 46C32 33 40 26 50 26C60 26 68 33 68 46Q59 50 50 47Q41 50 32 46Z', '{light}', .4))
    E.append(path('M60 24C70 28 76 38 76 52Q71 57 66 53C70 42 67 31 60 24Z', SH, .25))
    E.append(line('M31 38A22 22 0 0 1 42 25', W, 2, .55))
    # огоньки по краю колокола и в щупальцах
    E.append(dots([(30, 55), (40, 56), (50, 56), (60, 56), (70, 55)], '{light}', 3.4))
    E.append(dots([(36, 74), (56, 80), (44, 86)], W, 2.6, .8))
    E.append(circ(44, 34, 2.4, W, .5))
    return E, None, 27

def anom_pillar():
    E = [circ(50, 40, 42, '{glow}', .12), circ(50, 30, 26, '{glow}', .2)]
    # столб: широкое клубящееся основание, сужается кверху, чуть наклонён
    P = [(22, 90), (27, 78), (25, 68), (33, 60), (32, 50), (39, 43), (38, 34), (45, 27), (53, 26), (59, 31),
         (58, 40), (64, 47), (63, 57), (70, 64), (71, 76), (79, 90)]
    E.append(path(smooth(P, t=.7), '#4A3346'))
    # освещённый левый край (тёмному телу — светлая дуга)
    E.append(line('M25 84C27 74 26 68 33 61C33 52 33 48 39 43C38 37 40 31 45 27', '{base}', 3.5, .9))
    E.append(path(smooth([(50, 90), (54, 70), (58, 52), (63, 57), (70, 64), (71, 76), (79, 90)], t=.6), '#2E2030', .75))
    # клубы газа внутри
    for x, y, r, a in [(38, 74, 7, .35), (47, 58, 5.5, .3), (44, 42, 4.5, .3), (58, 80, 6, .2)]:
        E.append(circ(x, y, r, '{dark}', a))
    E.append(ell(50, 93, 30, 4, '{base}', .25))
    # три молодые звезды на верхушке
    for x, y, r in [(50, 20, 12), (36, 31, 7), (64, 32, 6)]:
        E.append(circ(x, y, r * .5, '{light}', .55))
        E.append(spark4(x, y, r, '{light}'))
        E.append(circ(x, y, r * .2, W))
    return E, None, 28


BODIES = [
    # id, имя, тип, тир, основной hex, сдвиг 2-й палитры, fn, размеры
    ('comet-petal', 'Лепестковая комета', 'comet', 'common', '#FFB3D1', -25, comet_petal, ['S', 'M', 'L']),
    ('star-cocoon', 'Звёздный кокон', 'star', 'common', '#FFC857', 25, star_cocoon, ['S', 'M', 'L']),
    ('star-cluster', 'Молодое скопление', 'star', 'common', '#BFE8FF', 25, star_cluster, ['M', 'L']),
    ('star-flare', 'Вспышка', 'star', 'rare', '#FFB36B', -25, star_flare, ['M', 'L']),
    ('planet-proto', 'Протопланета', 'planet', 'common', '#FF9F5C', -25, planet_proto, ['S', 'M', 'L']),
    ('planet-cloud', 'Облачный мир', 'planet', 'common', '#F3E3FF', 25, planet_cloud, ['M', 'L']),
    ('planet-amber', 'Янтарный мир', 'planet', 'common', '#E8A93C', -25, planet_amber, ['S', 'M', 'L']),
    ('planet-aurora', 'Мир сияний', 'planet', 'rare', '#5CFFC0', 25, planet_aurora, ['M', 'L']),
    ('ast-dust', 'Пылевой ком', 'asteroid', 'common', '#C8B6A0', 25, ast_dust, ['S', 'M', 'L']),
    ('junk-greenhouse', 'Оранжерея', 'junk', 'common', '#A8E6A1', 0, junk_greenhouse, ['S', 'M', 'L']),
    ('anom-jelly', 'Космическая медуза', 'anomaly', 'common', '#8FE8FF', 0, anom_jelly, ['S', 'M', 'L']),
    ('anom-pillar', 'Газовый столп', 'anomaly', 'rare', '#FFB48A', 0, anom_pillar, ['M', 'L']),
]


def validate(id_, text):
    errs = []
    if len(text.encode()) > 3072: errs.append('size %d > 3072' % len(text.encode()))
    root = ET.fromstring(text)
    els = [e for e in root.iter() if e is not root]
    if len(els) > 30: errs.append('elements %d > 30' % len(els))
    for e in els:
        t = e.tag.split('}')[1]
        if t in {'linearGradient', 'radialGradient', 'filter', 'mask', 'text', 'image', 'pattern', 'style', 'script'}:
            errs.append('forbidden <%s>' % t)
        sw = e.get('stroke-width')
        if sw and float(sw) < 2: errs.append('stroke-width %s < 2' % sw)
        if e.get('id') and not e.get('id').startswith(id_): errs.append('id без префикса')
        if any('url(' in v for v in e.attrib.values()): errs.append('url()')
    if '{base}' not in text: errs.append('no {base}')
    return errs, len(els)


def write_bodies():
    species, bad = [], 0
    for id_, name, kind, tier, base, shift, fn, sizes in BODIES:
        elems, head, hit = fn()
        text = svg(id_, elems)
        errs, cnt = validate(id_, text)
        open(os.path.join(OUT, id_ + '.svg'), 'w').write(text)
        print('%-16s %4dB %2d el %s' % (id_, len(text.encode()), cnt, 'ERR ' + '; '.join(errs) if errs else 'ok'))
        bad += bool(errs)
        pals = [pal(base)] if kind in ('junk', 'anomaly', 'ship') else [pal(base), pal(base, shift)]
        species.append({'id': id_, 'name': name, 'kind': kind, 'tier': tier, 'palettes': pals,
                        'hx': head[0] if head else None, 'hy': head[1] if head else None,
                        'hit_r': hit, 'sizes': sizes, 'sector': None})
    with open(os.path.join(HERE, 'species.json'), 'w') as f:
        json.dump(species, f, ensure_ascii=False, indent=1); f.write('\n')
    return bad


# ---------- эмблема и сцена карты ----------
NEB = ('#3DDC97', '#FFCF5C')          # туманность сектора: основной, второй
MAIN, SECOND = NEB
MAIN_L, SECOND_L = adj(MAIN, 0, .14), adj(SECOND, 0, .1)

def emblem():
    E = [circ(50, 50, 46, '#161B3F'), ring(50, 50, 46, W, 3, .25)]
    # облако-кокон: тёплое нутро, мятная пушистая оболочка
    E.append(ell(50, 58, 26, 20, SECOND, .35))
    for x, y, r in [(30, 64, 11), (42, 72, 12), (58, 72, 12), (70, 63, 11), (50, 64, 9)]:
        E.append(circ(x, y, r, MAIN, .9))
    for x, y, r in [(36, 60, 6), (64, 59, 6)]:
        E.append(circ(x, y, r, MAIN_L, .9))
    # три молодые звезды разной величины
    for x, y, r in [(50, 42, 17), (30, 36, 9), (70, 34, 7.5)]:
        E.append(circ(x, y, r * .45, SECOND, .5))
        E.append(spark4(x, y, r, '#FFF4D6', None, .3))
    E.append(dots([(22, 26), (80, 50), (52, 16)], W, 3.2, .7))
    return svg('emblem-nursery', E)

def region():
    E = [circ(48, 54, 46, MAIN, .07), circ(48, 54, 37.7, MAIN, .09), circ(48, 54, 29.4, MAIN, .11)]
    E.append(circ(48, 50, 26, SECOND, .1))
    # звёзды проклёвываются из облака (рисуются до передних клубов)
    for x, y, r in [(46, 40, 14), (28, 47, 8), (64, 47, 9)]:
        E.append(circ(x, y, r * .55, SECOND, .45))
        E.append(spark4(x, y, r, '#FFF4D6', None, .3))
        E.append(circ(x, y, r * .18, W))
    # пушистое облако-ясли
    for x, y, r in [(22, 62, 12), (35, 66, 14), (50, 64, 13), (64, 63, 12), (75, 67, 9), (44, 75, 11), (28, 74, 9), (60, 74, 10)]:
        E.append(circ(x, y, r, MAIN, .9))
    for x, y, r in [(30, 59, 6), (46, 58, 6.5), (62, 58, 5)]:
        E.append(circ(x, y, r, MAIN_L, .9))
    # протопланета с рассыпью камешков (вверху справа)
    px, py, R = 76, 26, 9
    E.append(circ(px, py, R * 1.5, '#FF9F5C', .14))
    E.append(circ(px, py, R, '#FF9F5C'))
    E.append(ell(73, 24, 3.5, 2.2, '#FFC29A', .9, -30))
    E.append(crescent(px, py, R))
    E.append(rim(px, py, R, inset=2))
    E.append(dots([(62, 18), (88, 14), (90, 36), (66, 34), (82, 42)], '#D9824A', 3.2, .95))
    E.append(dots([(14, 30), (88, 84), (18, 88), (36, 14)], W, 3, .75))
    return svg('region-nursery', E)


if __name__ == '__main__':
    bad = write_bodies()
    for name, fn in (('emblem.svg', emblem), ('region.svg', region)):
        t = fn(); open(os.path.join(HERE, name), 'w').write(t)
        cnt = len(list(ET.fromstring(t).iter())) - 1
        print('%-16s %4dB %2d el' % (name, len(t.encode()), cnt))
    sys.exit(1 if bad else 0)
