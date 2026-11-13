# Cosmo Coast — рост ×1,3, сектор 5: рисунки 11 тел (генератор).
# Импортируется из make_grow5.py. Примитивы — tools/assets-gen/lib.py (только чтение).
import math, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..', '..', '..', '..'))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'assets-gen'))
from lib import *


def world(pts, rot, cx=50, cy=50):
    """локальные точки (от центра) -> координаты бокса, поворот rot градусов вокруг центра"""
    return rotp([(cx + x, cy + y) for x, y in pts], cx, cy, rot)


def inset(P, cx, cy, k):
    return [(cx + (x - cx) * k, cy + (y - cy) * k) for x, y in P]


# ---------- планета ----------
def planet_tidal(i):
    cx = cy = 50; rot = 28
    N = 44; a, b, kk = 31, 21, .16
    loc = [(a * math.cos(2 * math.pi * j / N),
            b * math.sin(2 * math.pi * j / N) * (1 - kk * math.cos(2 * math.pi * j / N))) for j in range(N)]
    P = world(loc, rot)
    e = glow(cx, cy, 26)
    e.append(poly(P, '{base}'))
    e.append(ell(cx, cy, 27, 5.4, '{light}', .55, rot))              # светлый пояс по длинной оси
    for (x, y, r) in [(-13, -11.5, 3.3), (11, 11.5, 3.8), (-5, 10.5, 2.6)]:
        (sx, sy), = world([(x, y)], rot)
        e.append(circ(sx, sy, r, '{dark}'))
    e.append(shade_poly(P, cx, cy, .2, 24))
    r_ = rim_poly(inset(P, cx, cy, .88), cx, cy, 2, .5, .45)
    if r_: e.append(r_)
    (sx, sy), = world([(-13, -9)], rot)
    e.append(circ(sx, sy, 2.8, W, .3))
    return e


# ---------- астероид ----------
def ast_shard(i):
    rot = -48
    loc = [(-38, 4), (-22, -8), (4, -11), (26, -6), (40, 0), (24, 8), (0, 11), (-24, 8)]
    P = world(loc, rot)
    up = world([(-38, 4), (-22, -8), (4, -11), (26, -6), (40, 0)], rot)
    lo = world([(-38, 4), (40, 0), (24, 8), (0, 11), (-24, 8)], rot)
    tri = world([(-22, -8), (4, -11), (-6, 0)], rot)
    ridge = world([(-36, 4), (38, .3)], rot)
    e = glow(50, 50, 27)
    e += [poly(P, '{base}', .55), poly(up, '{light}', .35), poly(lo, '{dark}', .3), poly(tri, W, .25),
          line('M%sL%s' % (pp([ridge[0]]), pp([ridge[1]])), W, 2, .4),
          shade_poly(P, 50, 50, .15, 40)]
    r_ = rim_poly(inset(P, 50, 50, .93), 50, 50, 2, .55, .4)
    if r_: e.append(r_)
    (sx, sy), = world([(-12, -3)], rot)
    e.append(spark(sx, sy, 5.2))
    return e


# ---------- мусор ----------
def junk_sail(i):
    TL, TR, BR, BL = (22, 22), (72, 16), (80, 56), (30, 64)
    hub = (54, 86)
    e = glow(52, 48, 28)
    e.append(line(''.join('M%sL%s' % (pp([c]), pp([hub])) for c in (TL, TR, BR, BL)), '{dark}', 2, .9))
    sail = [TL, TR, BR, BL]
    e += [poly(sail, '{base}'), poly([TL, TR, BL], '{light}', .75),
          line('M%sL%s' % (pp([TR]), pp([BL])), '{dark}', 2, .55),
          line('M44 52L60 38', '{dark}', 2, .3),
          shade_poly(sail, 51, 40, .2, 32),
          line('M27 25L69 19', W, 2, .5),
          dots([TL, TR, BR, BL], '{dark}', 4.6),
          circ(hub[0], hub[1], 4.8, '{dark}'), circ(hub[0] - 1.4, hub[1] - 1.4, 1.7, W, .7)]
    return e


# ---------- звёзды ----------
def star_lonely(i):
    e = [circ(50, 50, r, '{glow}', a) for r, a in [(47, .05), (41, .06), (34, .08), (27, .10), (20, .14)]]
    e += [circ(50, 50, 7, '{base}'), circ(50, 50, 4.2, '{light}'), circ(48.6, 48.6, 1.8, W, .8)]
    return e


def _tongue(cx, cy, phi, rb, L, delta, sweep, belly):
    b1 = ang(cx, cy, rb, phi - delta); b2 = ang(cx, cy, rb, phi + delta); t = ang(cx, cy, L, phi + sweep)
    am = ang(cx, cy, (rb + L) / 2, phi + sweep / 2)

    def ctrl(p, q):
        mx, my = (p[0] + q[0]) / 2, (p[1] + q[1]) / 2
        dx, dy = mx - am[0], my - am[1]; l = math.hypot(dx, dy) or 1
        return (mx + dx / l * belly, my + dy / l * belly)
    c1 = ctrl(b1, t); c2 = ctrl(t, b2)
    return 'M%sQ%s %sQ%s %sZ' % (pp([b1]), pp([c1]), pp([t]), pp([c2]), pp([b2]))


def star_crown(i):
    cx = cy = 50
    Ls = [46, 36, 42, 34, 46, 37, 41, 35, 44]
    d_long = ''.join(_tongue(cx, cy, -90 + 40 * k, 13, Ls[k], 15, 9, 3.2) for k in range(9))
    d_in = ''.join(_tongue(cx, cy, -90 + 40 * k, 12, 12 + (Ls[k] - 12) * .6, 12, 7, 2) for k in range(9))
    e = glow(cx, cy, 26)
    e += [path(d_long, '{base}', .8), path(d_in, '{light}', .9),
          circ(cx, cy, 15.5, '{base}'), circ(cx, cy, 10, '{light}'), circ(46, 46, 3.2, W, .5)]
    return e


# ---------- комета ----------
def comet_far(i):
    hx = hy = 80; R = 11
    e = glow(hx, hy, R)
    tail = [poly([(-4, -5.5), (-40, -3.2), (-40, 3.2), (-4, 5.5)], '{light}', .55),
            poly([(-40, -3.2), (-72, -2), (-72, 2), (-40, 3.2)], '{light}', .38),
            poly([(-72, -2), (-98, -1), (-98, 1), (-72, 2)], '{light}', .22),
            poly([(-4, -2), (-50, -1), (-50, 1), (-4, 2)], '{base}', .7)]
    e.append(g(tail, 'translate(80 80) rotate(45)'))
    e += [circ(hx, hy, R, '{base}'), crescent(hx, hy, R), rim(hx, hy, R, 190, 255), spot(hx, hy, R, 2)]
    return e


# ---------- планета ★ ----------
def planet_moons(i):
    cx = cy = 50; R = 13
    moons = [(200, 22, 2.6), (235, 34, 4.4), (265, 25, 2.2), (300, 38, 2.8), (330, 27, 3.6), (10, 36, 2.2),
             (35, 23, 4.2), (65, 37, 3.0), (95, 27, 2.4), (125, 35, 4.0), (160, 30, 2.6)]
    cols = ['{light}', W, '{light}', '{base}', '{light}', W, '{light}', '{light}', W, '{light}', '{base}']
    e = glow(cx, cy, 24)
    e += [circ(cx, cy, R, '{base}'), band(cx, cy, R, 47, 52.5, '{dark}', .5), crescent(cx, cy, R), rim(cx, cy, R, 190, 255), spot(cx, cy, R, 2.2)]
    for (a_, d_, r_), col in zip(moons, cols):
        x, y = ang(cx, cy, d_, a_)
        e.append(circ(x, y, r_, col, .95 if col == W else None))
        if r_ >= 3.5:
            e.append(crescent(x, y, r_, a=.3))
    return e


# ---------- метеор ★ ----------
def meteor_glass(i):
    hx = hy = 66; R = 15
    o0, o1, i0, i1 = (-6, 11), (-78, 0), (-6, 2.2), (-64, -.3)
    lerp = lambda a, b, s: (a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s)
    cols = ['#FF9FD6', '#FFE49A', '#9FFFC8', '#9FD0FF']
    tail = [poly([(-6, -11), (-78, 0), (-6, 11)], '{base}', .45)]
    for k in range(4):
        tail.append(poly([lerp(o0, i0, k / 4), lerp(o1, i1, k / 4), lerp(o1, i1, (k + 1) / 4), lerp(o0, i0, (k + 1) / 4)], cols[k], .85))
    e = glow(hx, hy, R)
    e.append(g(tail, 'translate(66 66) rotate(45)'))
    e += [circ(hx, hy, R, '{base}', .55), circ(hx + 2, hy + 2, 9, '{light}', .35), crescent(hx, hy, R),
          rim(hx, hy, R, 190, 255, 3, 2, .6), spark(hx - 5, hy - 5, 5)]
    return e


# ---------- астероид ★ ----------
def _chord(P, nx, ny, t):
    pts = []
    for j in range(len(P)):
        a, b = P[j], P[(j + 1) % len(P)]
        da = nx * a[0] + ny * a[1] - t; db = nx * b[0] + ny * b[1] - t
        if (da >= 0) != (db >= 0):
            s = da / (da - db); pts.append((a[0] + s * (b[0] - a[0]), a[1] + s * (b[1] - a[1])))
    return pts


def ast_mirror(i):
    cx = cy = 50; R0 = 25; N = 40
    P = [ang(cx, cy, R0 * (1 + .14 * math.cos(3 * t + .8) + .04 * math.cos(2 * t) + .02 * math.cos(5 * t)), math.degrees(t))
         for t in [2 * math.pi * j / N for j in range(N)]]
    h = math.hypot(.28, .96); nx, ny = .28 / h, .96 / h
    t0 = nx * cx + ny * cy + 3
    lower = clip_half(P, nx, ny, t0); tint = clip_half(P, nx, ny, t0 - 9)
    ch = _chord(P, nx, ny, t0)
    e = glow(cx, cy, 27)
    e += [poly(P, '{base}'), poly(tint, '#8FB0F0', .5), poly(lower, '{dark}', .85)]
    if len(ch) == 2:
        (x1, y1), (x2, y2) = ch; ux, uy = x2 - x1, y2 - y1; l = math.hypot(ux, uy); ux, uy = ux / l * 3.5, uy / l * 3.5
        e.append(line('M%sL%s' % (pp([(x1 + ux, y1 + uy)]), pp([(x2 - ux, y2 - uy)])), W, 2, .75))
    e += [ell(38, 36, 6.5, 3.4, W, .55, -35), shade_poly(P, cx, cy, .28, R0)]
    r_ = rim_poly(inset(P, cx, cy, .9), cx, cy, 2, .55, .5)
    if r_: e.append(r_)
    e.append(spark(60, 63, 5))
    return e


# ---------- аномалии ★ ----------
def anom_echo(i):
    e = glow(50, 50, 28)
    e += [ring(55, 55, 34, '{base}', 3.2, .45), ring(43, 43, 24, '{base}', 3.8, .7), ring(31, 31, 14, '{light}', 4.2, .95),
          spark(55, 55, 5, '{light}', .25), spark(43, 43, 6.5, '{light}', .45),
          circ(31, 31, 6, '{base}'), spark(31, 31, 9.5), circ(31, 31, 3, W)]
    return e


def _ribbon(ct, cb, wt, wb, bend, hem):
    return ('M%s -32Q%s 0 %s 29Q%s %s %s %sT%s 29Q%s 0 %s -32Z' % (
        n(ct - wt / 2), n(ct - wt / 2 + bend), n(cb - wb / 2), n(cb - wb / 4), n(29 + hem), n(cb), n(29 - hem * .2),
        n(cb + wb / 2), n(cb + wb / 2 + bend), n(ct + wt / 2)))


def anom_veil(i):
    e = glow(50, 50, 21)
    under = _ribbon(2, 0, 62, 70, 2, 9)
    r1 = _ribbon(-14, -18, 20, 28, 7, 7)
    r2 = _ribbon(3, 5, 24, 32, -6, 8)
    r3 = _ribbon(19, 22, 18, 26, 6, 7)
    inner = [path(under, '{base}', .16), path(r1, '{base}', .5), path(r3, '{base}', .5), path(r2, '{light}', .45),
             line('M-4 -28Q-12 0 -10 27', '{light}', 2.4, .65), line('M12 -28Q20 1 15 28', '{dark}', 2.4, .4)]
    e.append(g(inner, 'translate(50 50) rotate(-10)'))
    e += [spark(28, 26, 5, W, .85), spark(72, 68, 4, W, .7)]
    return e


BODIES = {
    'planet-tidal': planet_tidal, 'ast-shard': ast_shard, 'junk-sail': junk_sail, 'star-lonely': star_lonely,
    'comet-far': comet_far, 'planet-moons': planet_moons, 'star-crown': star_crown, 'meteor-glass': meteor_glass,
    'ast-mirror': ast_mirror, 'anom-echo': anom_echo, 'anom-veil': anom_veil,
}

# id, название, тип, тир, base, сдвиг оттенка второй палитры (None — одна палитра), hx, hy, hit_r, sizes
META = [
    ('planet-tidal', 'Приливной мир', 'planet', 'common', '#9FB4D9', 25, None, None, 27, ['S', 'M', 'L']),
    ('ast-shard', 'Осколок', 'asteroid', 'common', '#A9C4D6', 25, None, None, 24, ['S', 'M', 'L']),
    ('junk-sail', 'Солнечный парус', 'junk', 'common', '#E8D9B0', None, None, None, 30, ['S', 'M', 'L']),
    ('star-lonely', 'Одинокая звезда', 'star', 'common', '#CFE0FF', 25, None, None, 26, ['M', 'L']),
    ('comet-far', 'Дальняя комета', 'comet', 'common', '#D9E6FF', -25, 80, 80, 16, ['S', 'M', 'L']),
    ('planet-moons', 'Мир тысячи лун', 'planet', 'rare', '#C9B8F0', 25, None, None, 32, ['M', 'L']),
    ('star-crown', 'Коронная звезда', 'star', 'rare', '#FFE9A8', -25, None, None, 30, ['M', 'L']),
    ('meteor-glass', 'Стеклянный метеор', 'meteor', 'rare', '#B8F0FF', 25, 66, 66, 19, ['S', 'M', 'L']),
    ('ast-mirror', 'Зеркальный астероид', 'asteroid', 'rare', '#D5DCE8', 25, None, None, 26, ['S', 'M', 'L']),
    ('anom-echo', 'Эхо', 'anomaly', 'rare', '#8FB8FF', None, None, None, 30, ['M', 'L']),
    ('anom-veil', 'Вуаль', 'anomaly', 'rare', '#A8F0D0', None, None, None, 28, ['M', 'L']),
]

# с чем может путаться (существующие виды из assets/species.json)
CONFUSERS = {
    'planet-tidal': ['planet-split', 'planet-rock'],
    'ast-shard': ['ast-geode', 'ast-ice'],
    'junk-sail': ['junk-capsule', 'junk-satellite'],
    'star-lonely': ['star-yellow', 'star-orange'],
    'comet-far': ['comet-ghost', 'comet-wide'],
    'planet-moons': ['ast-swarm', 'planet-ring'],
    'star-crown': ['star-spiky', 'star-gem', 'star-red'],
    'meteor-glass': ['meteor-bolide', 'meteor'],
    'ast-mirror': ['ast-geode', 'ast-iron'],
    'anom-echo': ['anom-wormhole', 'anom-eye'],
    'anom-veil': ['anom-wormhole', 'anom-eye'],
}
