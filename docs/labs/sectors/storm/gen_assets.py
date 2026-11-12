"""Сектор «Штормовой фронт»: генератор черновиков (тела, эмблема, сцена карты, species.json).

Запуск: python3 docs/labs/sectors/storm/gen_assets.py
Пишет только в свой каталог. Детерминирован (без random).
"""
import colorsys, json, math, os

HERE = os.path.dirname(os.path.abspath(__file__))
HEAD = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" stroke-linecap="round" stroke-linejoin="round">'
SH = '#0B1026'   # тень-серп
BOLT = '#FFF3A0'  # молнии и искры (фиксированный, как пламя и иллюминаторы)


def n(v):
    s = f'{v:.1f}'
    return s[:-2] if s.endswith('.0') else s


def pol(cx, cy, r, a):
    a = math.radians(a)
    return cx + r * math.cos(a), cy + r * math.sin(a)


def pts(lst):
    return ' '.join(f'{n(x)},{n(y)}' for x, y in lst)


def line(lst):
    return 'M' + 'L'.join(f'{n(x)} {n(y)}' for x, y in lst)


def circ(x, y, r, f, o=None):
    return f'<circle cx="{n(x)}" cy="{n(y)}" r="{n(r)}" fill="{f}"' + (f' opacity="{o}"' if o else '') + '/>'


def poly(lst, f, o=None):
    return f'<polygon points="{pts(lst)}" fill="{f}"' + (f' opacity="{o}"' if o else '') + '/>'


def stroke(d, col, w, o=None):
    return f'<path d="{d}" fill="none" stroke="{col}" stroke-width="{n(w)}"' + (f' opacity="{o}"' if o else '') + '/>'


def glow(cx, cy, r):
    return circ(cx, cy, min(r * 1.6, 48), '{glow}', '.12') + circ(cx, cy, min(r * 1.3, 39), '{glow}', '.2')


def crescent(cx, cy, r, o='.3'):
    x1, y1 = pol(cx, cy, r, -54)
    x2, y2 = pol(cx, cy, r, 144)
    return (f'<path d="M{n(x1)} {n(y1)}A{n(r)} {n(r)} 0 1 1 {n(x2)} {n(y2)}A{n(r)} {n(r)} 0 0 0 {n(x1)} {n(y1)}Z" '
            f'fill="{SH}" opacity="{o}"/>')


def rim(cx, cy, r, o='.5'):
    rr = r - 3
    x1, y1 = pol(cx, cy, rr, 195)
    x2, y2 = pol(cx, cy, rr, 255)
    return stroke(f'M{n(x1)} {n(y1)}A{n(rr)} {n(rr)} 0 0 1 {n(x2)} {n(y2)}', '#FFFFFF', 2, o)


def spot(cx, cy, r):
    return circ(cx - r * .39, cy - r * .39, max(r * .12, 2.4), '#FFFFFF', '.3')


def band(cx, cy, r, y1, y2, col, o=None):
    def hx(y):
        return math.sqrt(max(r * r - (y - cy) ** 2, 0))
    a, b = hx(y1), hx(y2)
    d = f'M{n(cx - a)} {n(y1)}L{n(cx + a)} {n(y1)}A{n(r)} {n(r)} 0 0 1 {n(cx + b)} {n(y2)}L{n(cx - b)} {n(y2)}A{n(r)} {n(r)} 0 0 1 {n(cx - a)} {n(y1)}Z'
    return f'<path d="{d}" fill="{col}"' + (f' opacity="{o}"' if o else '') + '/>'


def spark(x, y, s, col='#FFFFFF'):
    k = s * .27
    return poly([(x, y - s), (x + k, y - k), (x + s, y), (x + k, y + k), (x, y + s), (x - k, y + k), (x - s, y), (x - k, y - k)], col)


def clip_half(points, c):
    """Часть многоугольника в полуплоскости x + y >= c (тень: свет сверху-слева)."""
    out = []
    for i, p in enumerate(points):
        q = points[(i + 1) % len(points)]
        dp, dq = p[0] + p[1] - c, q[0] + q[1] - c
        if dp >= 0:
            out.append(p)
        if (dp >= 0) != (dq >= 0):
            t = dp / (dp - dq)
            out.append((p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t))
    return out


def spiral(cx, cy, r0, k, turns, phase, step=30, dx=0, dy=0):
    out = []
    a = 0
    while a <= turns * 360 + .1:
        r = r0 + k * math.radians(a)
        x, y = pol(cx, cy, r, a + phase)
        out.append((x + dx, y + dy))
        a += step
    return out


def zig(cx, cy, ang, r1, r2, amp):
    """Мягкая молния вдоль луча: 5 точек, без шага назад; изломы скругляет stroke-linejoin."""
    ux, uy = math.cos(math.radians(ang)), math.sin(math.radians(ang))
    vx, vy = -uy, ux
    L = r2 - r1
    loc = [(0, 0), (L * .3, -amp), (L * .5, amp * .8), (L * .72, -amp * .6), (L, 0)]
    return [(cx + (r1 + a) * ux + b * vx, cy + (r1 + a) * uy + b * vy) for a, b in loc]


# ---------------------------------------------------------------- тела
def planet_storm():
    cx, cy, r = 50, 50, 27
    s = glow(cx, cy, r)
    # облачные «шапки» на краю диска — примета силуэта
    for a, rr in ((-66, 6.5), (-38, 7.5), (118, 6.5), (146, 7.5)):
        x, y = pol(cx, cy, r - 1.5, a)
        s += circ(x, y, rr, '{base}')
    s += circ(cx, cy, r, '{base}')
    s += band(cx, cy, r, 46, 53, '{light}', '.4') + band(cx, cy, r, 66, 71, '{dark}', '.5')
    for x, y in ((39, 37), (60, 60)):
        s += f'<ellipse cx="{x}" cy="{y}" rx="10" ry="7" fill="{{dark}}" opacity=".6"/>'
        s += stroke(f'M{x - 6.5} {y}A6.5 4.5 0 1 1 {x} {y + 4.5}A3.2 2.3 0 1 1 {x - 2.8} {y + .4}', '{light}', 2.6)
    s += stroke(line([(45, 42), (52, 45), (47, 50), (55, 54)]), BOLT, 3.2)
    s += crescent(cx, cy, r) + rim(cx, cy, r) + spot(cx, cy, r)
    return s, 28, ['M', 'L']


RAINBOW = ['#FFB3D1', '#FFD0A8', '#FFF1A8', '#B8F0C0', '#A8DCFF', '#CDB8FF']


def planet_rainbow():
    cx, cy, r = 50, 54, 26
    s = glow(50, 50, 30)
    # радужная арка над диском — примета силуэта (палитра красит внешнюю дугу)
    for rr, col in ((41, '{base}'), (36.5, '#FFF1A8'), (32, '#A8DCFF')):
        x1, y1 = pol(cx, cy, rr, -150)
        x2, y2 = pol(cx, cy, rr, -30)
        s += stroke(f'M{n(x1)} {n(y1)}A{n(rr)} {n(rr)} 0 0 1 {n(x2)} {n(y2)}', col, 3.2)
    s += circ(cx, cy, r, RAINBOW[0])
    h = 2 * r / 6
    for i in range(1, 6):
        y1 = cy - r + h * i
        s += band(cx, cy, r, y1, min(y1 + h + .3, cy + r), RAINBOW[i])
    s += crescent(cx, cy, r) + rim(cx, cy, r, '.6') + spot(cx, cy, r)
    return s, 30, ['M', 'L']


def planet_diamond():
    cx, cy, r, ri = 50, 45, 27, 13
    out = [pol(cx, cy, r, -90 + i * 360 / 7) for i in range(7)]
    inn = [pol(cx, cy, ri, -90 + i * 360 / 7) for i in range(7)]

    def facet(i):
        j = (i + 1) % 7
        return [out[i], out[j], inn[j], inn[i]]
    s = glow(cx, cy, r)
    s += poly(out, '#2A3150')
    s += poly(facet(6), '{light}') + poly(facet(5), '{base}', '.75') + poly(facet(0), '{base}', '.5')
    s += poly(facet(4), '{base}', '.22') + poly(facet(2), SH, '.35') + poly(facet(3), SH, '.35')
    s += poly(inn, '{dark}', '.45')
    s += stroke(line([out[4], out[5], out[6], out[0], out[1]]), '#FFFFFF', 2, '.7')
    s += spark(44, 40, 6.5)
    # «алмазный дождь»: три ромба под телом
    for x, y, k in ((31, 80, 1), (50, 88, 1.15), (69, 80, 1)):
        s += poly([(x, y - 6 * k), (x + 3.8 * k, y), (x, y + 6 * k), (x - 3.8 * k, y)], '{light}')
    return s, 29, ['S', 'M', 'L']


def star_thunder():
    cx, cy = 50, 50
    s = glow(cx, cy, 30)
    d = ''.join(line(zig(cx, cy, -90 + i * 72, 23, 43, 4.2)) for i in range(5))
    s += stroke(d, '{base}', 4.4)
    s += circ(cx, cy, 18, '{base}') + circ(cx, cy, 11.5, '{light}')
    s += circ(45, 45, 3.4, '#FFFFFF', '.45')
    return s, 30, ['S', 'M']


def comet_ion():
    hx = hy = 68
    r = 14
    s = glow(hx, hy, r + 1)
    s += f'<g transform="translate({hx} {hy}) rotate(45)">'
    s += poly([(-6, -12), (-78, -13.5), (-6, -5)], '{light}', '.85')
    s += stroke(line([(-8, 7), (-24, 15), (-30, 4), (-46, 15), (-52, 5), (-70, 14)]), '{base}', 4.2)
    s += '</g>'
    s += circ(hx, hy, r, '{base}') + circ(hx, hy, 7, '{light}')
    s += crescent(hx, hy, r) + rim(hx, hy, r) + spot(hx, hy, r)
    s += spark(30, 60, 4.2) + spark(57, 31, 3.4)
    return s, 16, ['S', 'M', 'L'], hx, hy


def meteor_hail():
    hx = hy = 64
    s = glow(hx, hy, 16)
    s += f'<g transform="translate({hx} {hy}) rotate(45)">'
    s += poly([(-10, -18), (-70, 0), (-10, 18)], '{light}', '.3')
    s += poly([(-8, -5), (-56, 0), (-8, 5)], '{light}', '.55')
    s += f'<path d="M-36 -15L-62 -7M-36 15L-62 7" fill="none" stroke="{{light}}" stroke-width="4.4" stroke-dasharray=".1 11"/>'
    for ox, oy, k in ((-15, -15, .85), (-15, 15, .85), (5, 0, 1.3)):
        P = lambda x, y: (ox + x * k, oy + y * k)
        tip, top, back, bot = P(14, 0), P(1, -8), P(-11, 0), P(1, 8)
        s += poly([tip, top, back, bot], '{base}')
        s += poly([tip, top, back], '{light}')
        s += poly([tip, P(0, 0), bot], SH, '.3')
        s += stroke(line([back, top]), '#FFFFFF', 2, '.7')
    s += '</g>'
    s += spark(33, 48, 3.6)
    return s, 22, ['S', 'M', 'L'], hx, hy


def ast_charged():
    cx, cy = 50, 51
    shape = [(340, 29), (20, 23), (60, 25), (100, 29), (140, 22), (180, 24), (220, 29), (262, 22), (300, 24)]
    P = [pol(cx, cy, r, a) for a, r in shape]
    s = glow(cx, cy, 27)
    s += poly(P, '{base}')
    s += circ(44, 49, 4.4, '{dark}') + circ(56, 58, 3.4, '{dark}') + circ(57, 43, 2.8, '{dark}')
    s += poly(clip_half(P, 108), SH, '.3')
    s += stroke(line([P[4], P[5], P[6], P[7]]), '#FFFFFF', 2, '.55')
    # три искры-дуги между выступами (вне камня — видны в силуэте)
    for a1 in (346, 106, 226):
        q = [pol(cx, cy, rr, a1 + 64 * t) for t, rr in ((0, 32), (.28, 38), (.5, 30), (.74, 37), (1, 29))]
        s += stroke(line(q), BOLT, 3)
    return s, 27, ['S', 'M', 'L']


def anom_ball():
    cx, cy, r = 50, 50, 23
    s = glow(cx, cy, 30)
    d = ''.join(line(zig(cx, cy, a, r - 1, r + 16, 3.6)) for a in (-75, 40, 165))
    s += stroke(d, '{light}', 3.2)
    s += circ(cx, cy, r, '{base}', '.6')
    s += stroke(f'M{cx - r + 1.5} {cy}A{r - 1.5} {r - 1.5} 0 1 1 {cx - r + 1.5} {cy + .1}', '{light}', 2, '.7')
    s += circ(cx, cy, 10, '{light}', '.5')
    s += stroke(line([(34, 54), (43, 41), (47, 54), (55, 38), (58, 55), (66, 44)]), '#FFFFFF', 2.6, '.95')
    s += stroke(line([(37, 61), (46, 64), (50, 57), (58, 66), (64, 57)]), '{dark}', 2.4, '.9')
    s += circ(cx, cy, 4.5, '#FFFFFF')
    s += rim(cx, cy, r, '.6')
    s += spark(20, 30, 3.6) + spark(82, 68, 3.2)
    return s, 27, ['S', 'M', 'L']


def anom_cyclone():
    cx, cy = 50, 50
    s = glow(cx, cy, 30)
    for ph in (0, 180):
        sp = dict(cx=cx, cy=cy, r0=6, k=4.3, turns=1.05, phase=ph)
        s += stroke(line(spiral(dx=1.6, dy=1.6, **sp)), '{dark}', 8.5)
        # облачные клубы на внешнем витке: бугристый край, не кольцо
        for a, rr in ((205, 5.6), (255, 6.2), (305, 5.8), (350, 4.6)):
            x, y = pol(cx, cy, 6 + 4.3 * math.radians(a) + 2, a + ph)
            s += circ(x, y, rr, '{base}')
        s += stroke(line(spiral(**sp)), '{base}', 8.5)
        s += stroke(line(spiral(dx=-1.3, dy=-1.3, **sp)[2:12]), '{light}', 2.2, '.9')
    s += circ(cx, cy, 8, '{light}') + circ(cx, cy, 5, '#FFFFFF')
    return s, 31, ['S', 'M', 'L']


def junk_sonde():
    s = glow(50, 50, 30)
    s += stroke('M39 45L44 68M61 45L56 68', '{dark}', 2.2)
    s += stroke('M60 74L84 74M50 82L50 91', '{dark}', 2.6)
    s += poly([(84, 74), (93, 66.5), (93, 81.5)], '{base}') + circ(50, 92, 2.8, '{dark}')
    s += poly([(46, 50), (54, 50), (50, 57)], '{dark}')
    s += circ(50, 31, 20, '{base}')
    s += stroke('M50 11Q38 31 50 51M50 11Q62 31 50 51', '{dark}', 2, '.55')
    s += crescent(50, 31, 20) + rim(50, 31, 20, '.7')
    s += '<rect x="39" y="66" width="22" height="16" rx="3" fill="{dark}"/>'
    s += '<rect x="39" y="69" width="22" height="3.4" fill="{light}" opacity=".8"/>'
    s += circ(46, 77, 2.8, '#7EE8FF') + stroke('M53 77l.1 0M57 77l.1 0', '#3D4A7A', 3.2)
    return s, 32, ['S', 'M', 'L']


BODIES = [
    ('planet-storm', 'Штормовой мир', 'planet', 'common', '#6E8FB8', -25, planet_storm),
    ('planet-rainbow', 'Радужный гигант', 'planet', 'rare', '#FFB3D1', -25, planet_rainbow),
    ('planet-diamond', 'Мир-алмаз', 'planet', 'rare', '#D9F2FF', 25, planet_diamond),
    ('star-thunder', 'Грозовая звезда', 'star', 'common', '#F2F07A', -25, star_thunder),
    ('comet-ion', 'Ионная комета', 'comet', 'common', '#7EC8FF', 25, comet_ion),
    ('meteor-hail', 'Градина', 'meteor', 'common', '#CFE8FF', 25, meteor_hail),
    ('ast-charged', 'Заряженный астероид', 'asteroid', 'common', '#8A90B0', -25, ast_charged),
    ('anom-ball', 'Шаровая молния', 'anomaly', 'common', '#B8F0FF', None, anom_ball),
    ('anom-cyclone', 'Космический вихрь', 'anomaly', 'rare', '#9FB8E0', None, anom_cyclone),
    ('junk-sonde', 'Метеозонд', 'junk', 'common', '#F4F6FF', None, junk_sonde),
]


# ---------------------------------------------------------------- палитры (правила docs/STYLE.md, «Палитры»)
def hx2hls(h):
    r, g, b = (int(h[i:i + 2], 16) / 255 for i in (1, 3, 5))
    return colorsys.rgb_to_hls(r, g, b)


def hls2hx(h, l, s):
    r, g, b = colorsys.hls_to_rgb(h % 1, min(max(l, 0), .97), s)
    return '#%02X%02X%02X' % tuple(round(v * 255) for v in (r, g, b))


def palette(base, shift=0):
    h, l, s = hx2hls(base)
    h += shift / 360
    b = hls2hx(h, l, s) if shift else base
    return {'base': b, 'light': hls2hx(h, l + .12, s), 'dark': hls2hx(h, l - .18, s), 'glow': hls2hx(h, l + .12, s)}


# ---------------------------------------------------------------- эмблема и сцена карты
MAIN, SECOND = '#4A9CC4', '#F2F07A'
CLOUD_L, CLOUD_D = '#8CC6E0', '#2F6F92'


def swirl(cx, cy, k, w, turns=1.25, ph=0, hi=True):
    s = ''
    for p in (ph, ph + 180):
        sp = dict(cx=cx, cy=cy, r0=w * .55, k=k, turns=turns, phase=p)
        s += stroke(line(spiral(**sp)), MAIN, w)
        if hi:
            s += stroke(line(spiral(dx=-w * .16, dy=-w * .16, **sp)[1:-2]), CLOUD_L, max(w * .28, 2), '.9')
    return s


def emblem():
    s = circ(50, 50, 46, '#161B3F') + '<circle cx="50" cy="50" r="46" fill="none" stroke="#FFFFFF" stroke-width="3" opacity=".25"/>'
    s += swirl(44, 44, 4.6, 9, turns=1.1, ph=200)
    s += circ(44, 44, 6.5, '#E6F4FF')
    s += poly([(63, 44), (48, 64), (58, 64), (51, 84), (74, 58), (63, 58), (70, 44)], '#161B3F')
    s += f'<polygon points="{pts([(63, 46), (52, 62), (61, 62), (55, 79), (70, 60), (60, 60), (66, 46)])}" fill="{SECOND}" stroke="{SECOND}" stroke-width="3"/>'
    return HEAD + s + '</svg>'


def region():
    s = circ(50, 50, 46, MAIN, '.07') + circ(50, 50, 38, MAIN, '.09') + circ(50, 50, 29, MAIN, '.11')
    s += stroke('M14 24l.1 0M88 40l.1 0M30 90l.1 0M70 10l.1 0M92 78l.1 0', '#FFFFFF', 3, '.7')
    # штормовой газовый шар с вихрем
    cx, cy, r = 42, 55, 23
    s += circ(cx, cy, r + 4, MAIN, '.2') + circ(cx, cy, r, MAIN)
    s += band(cx, cy, r, 42, 47, CLOUD_L, '.55') + band(cx, cy, r, 66, 71, CLOUD_D, '.7')
    s += f'<ellipse cx="46" cy="57" rx="11" ry="7.5" fill="{CLOUD_D}" opacity=".75"/>'
    s += stroke('M39 57A7 4.8 0 1 1 46 61.8A3.4 2.4 0 1 1 43 57.4', CLOUD_L, 2.2)
    s += stroke(line([(30, 48), (36, 51), (32, 55), (38, 58)]), SECOND, 2.6)
    s += crescent(cx, cy, r) + rim(cx, cy, r)
    # облачная спираль рядом
    s += swirl(76, 26, 2.3, 5, turns=1.15, ph=20, hi=False) + circ(76, 26, 3.6, '#E6F4FF')
    # две шаровые молнии
    for x, y, rr in ((78, 68, 6.5), (20, 22, 4.6)):
        s += circ(x, y, rr * 1.7, SECOND, '.16') + circ(x, y, rr, SECOND, '.75') + circ(x, y, rr * .45, '#FFFFFF')
        s += stroke(''.join(line(zig(x, y, a, rr + 1.5, rr + 7, 2.2)) for a in (-60, 60, 180)), SECOND, 2)
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" stroke-linecap="round" stroke-linejoin="round">' + s + '</svg>'


# ---------------------------------------------------------------- запись
def main():
    os.makedirs(os.path.join(HERE, 'bodies'), exist_ok=True)
    species = []
    for bid, name, kind, tier, base, shift, fn in BODIES:
        res = fn()
        svg = HEAD + res[0] + '</svg>'
        els = svg.count('<') - svg.count('</') - 1
        assert els <= 30, (bid, els)
        assert len(svg.encode()) <= 3072, (bid, len(svg))
        open(os.path.join(HERE, 'bodies', bid + '.svg'), 'w').write(svg)
        pals = [palette(base)] + ([palette(base, shift)] if shift else [])
        hx, hy = (res[3], res[4]) if len(res) > 3 else (None, None)
        species.append({'id': bid, 'name': name, 'kind': kind, 'tier': tier, 'palettes': pals,
                        'hx': hx, 'hy': hy, 'hit_r': res[1], 'sizes': res[2], 'sector': None})
        print(f'{bid:16} {els:2} эл. {len(svg.encode()):5} Б')
    with open(os.path.join(HERE, 'species.json'), 'w') as f:
        f.write('[\n' + ',\n'.join('  ' + json.dumps(s, ensure_ascii=False) for s in species) + '\n]\n')
    for name, fn, lim in (('emblem.svg', emblem, 3072), ('region.svg', region, 4096)):
        svg = fn()
        assert len(svg.encode()) <= lim, (name, len(svg))
        open(os.path.join(HERE, name), 'w').write(svg)
        print(f'{name:16} {svg.count("<") - 2:2} эл. {len(svg.encode()):5} Б')


if __name__ == '__main__':
    main()
