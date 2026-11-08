import math
from lib import *
from b2 import epoint

def std(R, cx=50, cy=50, rr=None):
    return [crescent(cx, cy, R), rim(cx, cy, R, *(rr or (195, 255))), spot(cx, cy, R)]

def planet_rock(i):
    R = 26
    return glow(50, 50, R) + [circ(50, 50, R, '{base}'), circ(40, 56, 5.2, '{dark}'), circ(59, 43, 4.2, '{dark}'), circ(56, 62, 3.2, '{dark}')] + std(R)

def planet_ice(i):
    R = 26; y = 36; hw = math.sqrt(R * R - 14 * 14); x0, x1 = 50 - hw, 50 + hw
    zz = [(x0, y), (35, 44), (41, 37.5), (49, 46), (56, 38.5), (63, 44), (x1, y)]
    cap = 'M' + pp(zz[:1]) + ''.join('L' + pp([p]) for p in zz[1:]) + 'A26 26 0 0 0 %s Z' % pp([(x0, y)])
    crown = ''.join('M%sL%sL%sZ' % (pp([ang(50, 50, 22, a - 9)]), pp([ang(50, 50, t, a)]), pp([ang(50, 50, 22, a + 9)])) for a, t in [(-135, 34), (-112, 37), (-90, 33), (-66, 38), (-42, 34)])
    return glow(50, 50, R) + [path(crown, '{light}'), circ(50, 50, R, '{base}'), path(cap, '{light}'),
            line('M44 54L50 60L46 68M60 52L63 60L59 66L62 71', '{dark}', 2, .6)] + std(R)

def planet_gas(i):
    R = 28
    storm = [ell(62, 59, 9.5, 5.8, '#C94B3A'), ell(62, 59, 5, 2.8, '#E8705A')]
    return glow(50, 50, R) + [circ(50, 50, R, '{base}'), band(50, 50, R, 34, 41, '{dark}', .5), band(50, 50, R, 46, 55, '{light}', .65),
            band(50, 50, R, 64, 69, '{dark}', .5)] + storm + [crescent(50, 50, R), rim(50, 50, R), spot(50, 50, R)]

def planet_ring(i):
    R = 20
    def arc(t0, t1, rx, ry, col, w):
        return line('M%sA%s %s -20 1 1 %s' % (pp([epoint(t0, 50, 50, rx, ry)]), n(rx), n(ry), pp([epoint(t1, 50, 50, rx, ry)])), col, w)
    return glow(50, 50, 24) + [arc(160, 380, 42, 13, '#FFE08A', 3.5), arc(160, 380, 32, 8, '#FFB84D', 3.5), circ(50, 50, R, '{base}'),
            crescent(50, 50, R), arc(-10, 190, 42, 13, '#FFE08A', 3.5), arc(-10, 190, 32, 8, '#FFB84D', 3.5), rim(50, 50, R, 190, 250, 2.5), spot(50, 50, R, 2.4)]

def planet_lava(i):
    R = 26
    cr = line('M38 38L45 46L43 55L50 61L48 70M45 46L55 43L63 49L66 58M50 61L59 66L64 64M43 55L35 58L31 52', '{base}', 2.2)
    plume = path('M55 28L58 12L62 20L66 8L69 22L72 30Z', '{base}')
    return glow(50, 50, R) + [plume, path('M60 28L62 18L66 24L67 28Z', '{light}'), circ(50, 50, R, '#3A2323'), cr, ring(50, 50, R - 1, '{base}', 2, .35), crescent(50, 50, R), rim(50, 50, R, 195, 255, 3.5, 2, .65)]

def planet_ocean(i):
    R = 26
    wv = 'M33 42q4-4 8 0t8 0t8 0M38 54q4-4 8 0t8 0t8 0t4 0M38 66q4-4 8 0t8 0t8 0'
    return glow(50, 50, R) + [circ(17, 38, 3.6, '{base}'), circ(11, 48, 3, '{base}'), circ(15, 59, 2.6, '{base}'), circ(50, 50, R, '{base}'), line(wv, W, 2.2, .85), ell(38, 36, 8, 4.5, W, .35, -35),
            crescent(50, 50, R), rim(50, 50, R)]

def shard(cx, cy, L, w, deg, col, a):
    P = [(0, -L), (w, -L * .45), (w, L * .45), (0, L), (-w, L * .45), (-w, -L * .45)]
    P = rotp([(cx + x, cy + y) for x, y in P], cx, cy, deg)
    return poly(P, col, a)

def planet_glass(i):
    R = 26
    e = glow(50, 50, R) + [shard(17, 22, 8, 4.2, 35, '{light}', .6), shard(84, 79, 7, 3.8, -30, '{light}', .6), shard(76, 20, 5, 2.8, 20, '{light}', .45), circ(50, 50, R, '{base}', .55), ring(50, 50, R - 1, '{light}', 2, .6)]
    for (x, y, L, w, d) in [(40, 54, 12, 5.5, -22), (57, 50, 14, 6, 14), (49, 65, 9, 4.5, 40)]:
        e += [shard(x, y, L, w, d, '{light}', .5), shard(x - 1.5, y - 1, L * .8, w * .35, d, W, .35)]
    return e + [crescent(50, 50, R), rim(50, 50, R, 195, 250, 4), spark(38, 37, 6)]

def planet_spiky(i):
    R = 21; tips = [ang(50, 50, 44, -90 + 36 * k) for k in range(10)]
    P = []; lit = []
    for k in range(10):
        th = -90 + 36 * k
        P += [tips[k], ang(50, 50, 23, th + 18)]
        s = 18 if math.sin(math.radians(225 - th)) > 0 else -18
        lit.append('M%sL%sL%sZ' % (pp([tips[k]]), pp([ang(50, 50, 23, th + s)]), pp([ang(50, 50, 15, th)])))
    return glow(50, 50, 28) + [poly(P, '{dark}'), path(''.join(lit), '{base}'), circ(50, 50, R, '{base}')] + std(R)

def planet_desert(i):
    R = 26
    return glow(50, 50, R) + [line('M68 64Q82 68 91 58M64 72Q76 82 88 76', '{base}', 4.2, .85), circ(50, 50, R, '{base}'), circ(60, 38, 4.6, '{dark}', .75), below_wave(50, 50, R, 46, 3, 4, '{dark}', .3),
            below_wave(50, 50, R, 56, 3, 4, '{dark}', .4), below_wave(50, 50, R, 66, 2.5, 4, '{dark}', .55)] + std(R)

def planet_jungle(i):
    R = 26
    a = smooth([(30, 42), (36, 34), (46, 36), (50, 44), (44, 52), (34, 52)])
    b = smooth([(54, 52), (62, 50), (70, 56), (68, 66), (58, 68), (52, 62)])
    puffs = [circ(26, 69, 5.6, W, .92), circ(35, 77, 5, W, .92), circ(21, 59, 4.6, W, .92), circ(45, 80, 4, W, .92)]
    return glow(50, 50, R) + [circ(50, 50, R, '#2F6FD0'), path(a, '{base}'), path(b, '{base}'), circ(38, 66, 4.2, '{base}'),
            line('M33 60q5-4 10 0M55 41q5-4 10 0M44 30q4-3 8 0', W, 2.5, .75)] + std(R) + puffs

def planet_toxic(i):
    R = 25
    e = [line('M62 24q6-5 1-10q-5-5 2-10', '{light}', 3, .55), line('M72 30q6-5 1-10q-5-5 2-9', '{light}', 3, .4)]
    return glow(50, 50, R) + e + [circ(50, 50, R, '{base}'), ell(56, 62, 8, 4, '{dark}', .5, -20), ell(38, 44, 5, 3, '{dark}', .5, 30),
            circ(42, 54, 6, '{light}', .55), circ(58, 45, 4.2, '{light}', .55), circ(55, 59, 3.2, '{light}', .55), circ(47, 39, 2.6, '{light}', .55),
            circ(40, 52, 1.8, W, .7), circ(57, 43.6, 1.5, W, .7)] + std(R)

BODIES = {'planet-rock': planet_rock, 'planet-ice': planet_ice, 'planet-gas': planet_gas, 'planet-ring': planet_ring, 'planet-lava': planet_lava,
          'planet-ocean': planet_ocean, 'planet-glass': planet_glass, 'planet-spiky': planet_spiky, 'planet-desert': planet_desert, 'planet-jungle': planet_jungle,
          'planet-toxic': planet_toxic}
