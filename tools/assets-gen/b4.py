import math
from lib import *
from b3 import std

def planet_iron(i):
    R = 26
    rv = dots([(33, 64), (43, 64), (53, 64), (63, 64), (36, 41), (66, 55.5)], '{dark}', 3.4)
    mast = [line('M40 30L36 13M52 25L53 8M63 29L69 15', '{dark}', 2.6), dots([(36, 13), (53, 8), (69, 15)], '{light}', 6)]
    return glow(50, 50, R) + mast + [circ(50, 50, R, '{base}'), band(50, 50, R, 33, 40, '{light}', .75),
            line('M25 47H75M25 59H75M44 47V59', '{dark}', 2, .8), rv,
            circ(60, 53, 5, '#0B1026'), ring(60, 53, 5.5, '{light}', 2, .8), circ(60, 53, 2.6, '#FFD36B')] + std(R)

def crystal(th, L, w, col, a, r0=12):
    P = [(-w, -r0), (-w, -(L - 10)), (0, -L), (w, -(L - 10)), (w, -r0)]
    H = [(-w, -r0), (-w, -(L - 10)), (0, -L), (0, -r0)]
    f = lambda Q: rotp([(50 + x, 50 + y) for x, y in Q], 50, 50, th + 90)
    return [poly(f(P), col, a), poly(f(H), W, .3)]

def planet_crystal(i):
    R = 19; e = glow(50, 50, 28)
    for (th, L, w, c) in [(-100, 46, 7.5, '{base}'), (-35, 42, 7, '#9BE8FF'), (35, 45, 7.5, '#FFE08A'), (125, 41, 7, '{light}'), (200, 44, 7.5, '#B79CFF')]:
        e += crystal(th, L, w, c, .6)
    return e + [circ(50, 50, R, '{base}')] + std(R)

def bitten(cx, cy, R, notches):
    segs = []
    for th, r in notches:
        dc = R + r * .35
        c = ang(cx, cy, dc, th)
        a = (R * R - r * r + dc * dc) / (2 * dc); h = math.sqrt(R * R - a * a)
        ux, uy = (c[0] - cx) / dc, (c[1] - cy) / dc
        mx, my = cx + ux * a, cy + uy * a
        p1 = (mx - uy * h, my + ux * h); p2 = (mx + uy * h, my - ux * h)
        segs.append((th, p1, p2, r))
    segs.sort()
    d = 'M%s' % pp([segs[0][2]])
    for k in range(len(segs)):
        nxt = segs[(k + 1) % len(segs)]
        d += 'A%s %s 0 0 1 %s' % (n(R), n(R), pp([nxt[1]]))
        d += 'A%s %s 0 0 0 %s' % (n(nxt[3]), n(nxt[3]), pp([nxt[2]]))
    return d + 'Z'

def planet_dead(i):
    R = 26
    body = path(bitten(50, 50, R, [(-40, 9), (60, 6.5), (150, 7.5), (215, 5)]), '{base}')
    return glow(50, 50, R) + [body, circ(38, 38, 5, '{dark}'), circ(56, 34, 3.4, '{dark}'), circ(60, 52, 5, '{dark}'),
            circ(40, 58, 4.2, '{dark}'), circ(51, 47, 2.6, '{dark}'), crescent(50, 50, R), rim(50, 50, R, 190, 262, 3, 3, .9), rim(50, 50, R, 200, 240, 8, 2, .45), spot(50, 50, R)]

def planet_split(i):
    R = 26; v = (.70710678, -.70710678); nn = (.70710678, .70710678)
    cA = (50 - 4 * nn[0] - 3 * v[0], 50 - 4 * nn[1] - 3 * v[1]); cB = (50 + 4 * nn[0] + 3 * v[0], 50 + 4 * nn[1] + 3 * v[1])
    pt = lambda c, s: (c[0] + s * R * v[0], c[1] + s * R * v[1])
    A = 'M%sA%s %s 0 0 0 %sZ' % (pp([pt(cA, 1)]), n(R), n(R), pp([pt(cA, -1)]))
    B = 'M%sA%s %s 0 0 0 %sZ' % (pp([pt(cB, -1)]), n(R), n(R), pp([pt(cB, 1)]))
    SB = 'M%sA%s %s 0 0 0 %sA%s %s -45 0 1 %sZ' % (pp([pt(cB, -1)]), n(R), n(R), pp([pt(cB, 1)]), n(R), n(R * .78), pp([pt(cB, -1)]))
    def band_(hw, col, a):
        k = lambda s, t: (50 + s * (R + 1) * v[0] + t * hw * nn[0], 50 + s * (R + 1) * v[1] + t * hw * nn[1])
        return poly([k(1, -1), k(1, 1), k(-1, 1), k(-1, -1)], col, a)
    tri = lambda x, y, r: poly([(x, y - r), (x + r, y + r * .8), (x - r, y + r * .6)], '{dark}')
    return glow(50, 50, 28) + [band_(11, '{glow}', .4), band_(4.5, '{light}', .9), path(A, '{base}'), path(B, '{base}'), circ(cA[0] - 5, cA[1] - 4, 4, '{dark}'),
            circ(cB[0] + 5, cB[1] + 1, 4.4, '{dark}'), circ(cB[0] - 3, cB[1] + 11, 3, '{dark}'), path(SB, SH, .3), rim(cA[0], cA[1], R, 165, 255, 3), spot(cA[0], cA[1], R, 2.8),
            tri(76, 22, 3.6), tri(24, 77, 3.2)]

def ast_rock(i):
    P = irr(50, 50, [24, 19, 25, 18, 24, 20, 23], 20)
    return glow(50, 50, 26) + [poly(P, '{base}'), circ(42, 56, 4.6, '{dark}'), circ(58, 44, 3.6, '{dark}'), circ(57, 61, 3, '{dark}'),
            shade_poly(P, 50, 50, .15, 25), rim_poly(P, 50, 50, 2, .55, .4), spot(50, 50, 24, 2.6)]

def ast_iron(i):
    P = rotp([(50 + (x - 50) * 1.3, 50 + (y - 50) * .72) for x, y in irr(50, 50, [25, 21, 24, 21, 25, 19, 24, 22], 5)], 50, 50, -30)
    return glow(50, 50, 30) + [poly(P, '{base}'), poly(rotp([(26, 45), (44, 38), (50, 41), (30, 49)], 50, 50, -30), '{light}', .85),
            line('M54 58l10-4M50 63l12-3', '{light}', 2, .5), shade_poly(P, 50, 50, .1, 30), rim_poly(P, 50, 50, 2, .6, .4)]

def ast_ice(i):
    P = irr(50, 50, [27, 19, 26, 18, 28, 20], 10)
    C = (50, 50)
    return glow(50, 50, 27) + [poly(P, '{base}', .6), poly([C, P[0], P[1]], '{light}', .35), poly([C, P[2], P[3]], '{light}', .35), poly([C, P[4], P[5]], '{light}', .35),
            shade_poly(P, 50, 50, .2, 27), rim_poly(P, 50, 50, 2, .6, .4), spark(40, 38, 6), spark(60, 58, 4.6), spark(31, 60, 3.8)]

def ast_swarm(i):
    e = glow(50, 50, 30)
    for k, (x, y, r, c) in enumerate([(41, 40, 12, '{base}'), (64, 46, 9.5, '{dark}'), (49, 65, 10, '{base}'), (29, 60, 7, '{dark}'), (71, 68, 6.5, '{base}'), (57, 26, 6, '{dark}')]):
        P = irr(x, y, [r, r * .82, r * 1.05, r * .8, r * .96, r * .86], 12 + 37 * k)
        e += [poly(P, c), shade_poly(P, x, y, .1, r)]
    return e + [circ(37, 42, 3.4, '{dark}', .8), rim(41, 40, 12, 195, 255, 2.5, 2, .55)]

def ast_gold(i):
    pts = [ang(50, 50, r, 20 + 45 * k) for k, r in enumerate([22, 27, 21, 26, 20, 28, 22, 25])]
    P = pts
    return glow(50, 50, 28) + [path(smooth(pts, True, 1.0), '#8C7B6B'), line('M31 41L43 46L50 58L63 62M43 46L52 38M50 58L44 70', '{base}', 2.6),
            path(smooth([ang(50, 50, r, 20 + 45 * k) for k, r in enumerate([17, 22, 16, 21, 15, 22, 17, 20])], True, 1.0), SH, .0) if False else '',
            circ(60, 44, 3.2, '{base}', .0) if False else '', crescent(50, 50, 24), rim(50, 50, 27, 195, 255, 3, 2, .55), spark(37, 37, 5.4), spark(62, 60, 4.4), spark(58, 37, 3.6)]

BODIES = {'planet-iron': planet_iron, 'planet-crystal': planet_crystal, 'planet-dead': planet_dead, 'planet-split': planet_split,
          'ast-rock': ast_rock, 'ast-iron': ast_iron, 'ast-ice': ast_ice, 'ast-swarm': ast_swarm, 'ast-gold': ast_gold}
