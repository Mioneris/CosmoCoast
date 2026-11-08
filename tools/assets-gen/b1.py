import math
from lib import *

def loc(x, y, hx, hy, deg=45):
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
    return (hx + x * c - y * s, hy + x * s + y * c)

def comet_ice(i):
    hx = hy = 66; R = 18
    e = glow(hx, hy, R)
    e.append(g([poly([(-6, -10), (-46, 0), (-6, 10)], '{light}', .55), poly([(-6, -5), (-34, 0), (-6, 5)], '{base}')], 'translate(66 66) rotate(45)'))
    hexa = pol(hx, hy, R, 6, 0)
    e.append(poly(hexa, '{base}'))
    e.append(line('M%sL%sM%sL%sM%sL%s' % (pp([(hx, hy)]), pp([hexa[0]]), pp([(hx, hy)]), pp([hexa[2]]), pp([(hx, hy)]), pp([hexa[4]])), '{dark}', 2, .45))
    e.append(shade_poly(hexa, hx, hy, .15, R))
    e.append(rim_poly(hexa, hx, hy, 2, .6, .4))
    e.append(spot(hx, hy, R, 2.6))
    s1 = loc(-24, -9, hx, hy); s2 = loc(-36, 7, hx, hy)
    e += [spark(s1[0], s1[1], 5), spark(s2[0], s2[1], 3.8)]
    return e

def flame(L, y0, w, c):
    d = 'M-4 %sC%s %s %s %s %s %sC%s %s %s %s -4 %sZ' % (
        n(-w), n(-L * .4), n(-w * 1.2 + y0 * .3), n(-L * .7), n(y0 - 5), n(-L), n(y0),
        n(-L * .7), n(y0 + 3), n(-L * .35), n(w * 1.1 + y0 * .2), n(w))
    return path(d, c)

def comet_fire(i):
    hx = hy = 66; R = 17
    e = glow(hx, hy, R)
    e.append(g([flame(50, -15, 8, '{dark}'), flame(50, 15, 8, '{dark}'), flame(66, 0, 10, '{light}')], 'translate(66 66) rotate(45)'))
    e += [circ(hx, hy, R, '{base}'), crescent(hx, hy, R), rim(hx, hy, R, 190, 255), spot(hx, hy, R)]
    return e

def ribbon(L, phase, w0, amp, col, a=None):
    N = 14; top = []; bot = []
    for k in range(N + 1):
        t = k / N; x = -5 - L * t
        yc = amp * (0.35 + t) * math.sin(2 * math.pi * 1.1 * t + phase)
        w = (w0 * (1 - t) + 2.4) / 2
        top.append((x, yc - w)); bot.append((x, yc + w))
    return poly(top + bot[::-1], col, a)

def comet_wide(i):
    hx = hy = 72; R = 13
    e = glow(hx, hy, R)
    e.append(g([ribbon(88, 0, 12, 7, '{base}', .92), ribbon(88, math.pi, 12, 7, '{light}', .92)], 'translate(72 72) rotate(45)'))
    e += [circ(hx, hy, R, '{base}'), crescent(hx, hy, R), rim(hx, hy, R, 190, 255), spot(hx, hy, R, 2.4)]
    return e

def comet_emerald(i):
    hx = hy = 68; R = 19
    e = glow(hx, hy, R)
    tail = [poly([(-8, -11), (-88, 0), (-8, 11)], '{base}', .45), poly([(-8, -5), (-68, 0), (-8, 5)], '{light}', .8)]
    e.append(g(tail, 'translate(68 68) rotate(45)'))
    o = pol(hx, hy, R, 8, 22.5); t = pol(hx, hy, 9.5, 8, 22.5)
    e.append(poly(o, '{base}'))
    e.append(line(''.join('M%sL%s' % (pp([t[k]]), pp([o[k]])) for k in range(8)), '{dark}', 2, .5))
    e.append(poly(t, '{light}'))
    e.append(shade_poly(o, hx, hy, .2, R))
    e.append(rim_poly(o, hx, hy, 2, .6, .4))
    e.append(spark(hx - 3, hy - 3, 5.5))
    for (x, y, r) in [(-34, -8, 5), (-52, 7, 4), (-70, -5, 3.4)]:
        px, py = loc(x, y, hx, hy); e.append(spark(px, py, r))
    return e

def rh(cx, cy, ln, w, deg, col, a=None):
    P = [(ln, 0), (0, w), (-ln * .35, 0), (0, -w)]
    P = [(cx + x, cy + y) for x, y in P]
    return poly(rotp(P, cx, cy, deg), col, a)

def comet_crystal(i):
    hx = hy = 66
    e = glow(hx, hy, 18)
    tr = []
    for (x, s, c, a) in [(-30, 8, '{light}', .8), (-47, 7, '{base}', .7), (-61, 6, '{light}', .6), (-73, 5, '{base}', .5)]:
        tr.append(poly([(x - s, 0), (x, -s * .62), (x + s, 0), (x, s * .62)], c, a))
    e.append(g(tr, 'translate(66 66) rotate(45)'))
    e += [rh(hx, hy, 24, 8, 90, '{base}', .6), rh(hx, hy, 24, 8, 210, '{light}', .6), rh(hx, hy, 24, 8, 330, '{base}', .6)]
    e += [circ(hx, hy, 5, W, .5), rim(hx, hy, 22, 195, 250, 2, 2, .5), spark(hx - 6, hy - 7, 5.5)]
    return e

def comet_lava(i):
    hx = hy = 66; R = 17
    e = glow(hx, hy, R)
    emb = [poly([(-8, -11), (-82, 0), (-8, 11)], '{base}', .22)]
    for (x, y, r, c) in [(-26, -3, 5.5, '{base}'), (-39, 4, 4.5, '{light}'), (-50, -4, 4, '{base}'), (-61, 3, 3.3, '{light}'), (-71, -1, 2.8, '{base}'), (-80, 3, 2.3, '{light}')]:
        emb.append(circ(x, y, r, c))
    e.append(g(emb, 'translate(66 66) rotate(45)'))
    e.append(circ(hx, hy, R, '#3A2323'))
    e.append(line('M%sL%sL%sM%sL%sL%sM%sL%s' % (pp([(hx - 9, hy - 6)]), pp([(hx - 2, hy - 1)]), pp([(hx + 3, hy - 9)]),
             pp([(hx - 2, hy - 1)]), pp([(hx + 1, hy + 6)]), pp([(hx + 8, hy + 9)]), pp([(hx + 1, hy + 6)]), pp([(hx - 6, hy + 11)])), '{base}', 2.2))
    e += [crescent(hx, hy, R), rim(hx, hy, R, 190, 255, 2, 2, .6)]
    return e

def comet_spiral(i):
    hx = hy = 68; R = 15
    e = glow(hx, hy, R)
    def strand(sgn, col):
        k = sgn * 20
        return line('M-6 0Q-16 %s -26 0T-46 0T-66 0T-86 0' % n(k), col, 4)
    e.append(g([strand(1, '{light}'), strand(-1, '{base}')], 'translate(68 68) rotate(45)'))
    e += [circ(hx, hy, R, '{base}'),
          line('M%sA8 8 0 1 1 %s' % (pp([(hx - 8, hy)]), pp([(hx, hy + 8)])), '{dark}', 2.2, .8),
          line('M%sA3.5 3.5 0 1 1 %s' % (pp([(hx - 3.5, hy)]), pp([(hx, hy + 3.5)])), '{dark}', 2.2, .8),
          crescent(hx, hy, R), rim(hx, hy, R, 190, 255), spot(hx, hy, R, 2.4)]
    return e

def comet_ghost(i):
    hx = hy = 70; R = 17
    sk = 'M0 -17A17 17 0 0 1 0 17L-20 17Q-26 11.5 -20 6Q-26 0 -20 -6Q-26 -11.5 -20 -17Z'
    e = glow(hx, hy, R)
    e += [circ(hx - 40 * .7071, hy - 40 * .7071, 10.5, '{base}', .12), circ(hx - 24 * .7071, hy - 24 * .7071, 13, '{base}', .25)]
    e += [g([path(sk, '{base}', .6)], 'translate(70 70) rotate(45)'), crescent(hx, hy, R), rim(hx, hy, R, 190, 255, 3, 2, .6),
          ell(hx - 4.5, hy - 1.5, 2.4, 3.8, SH, .55), ell(hx + 4.5, hy - 1.5, 2.4, 3.8, SH, .55)]
    return e

def meteor(i):
    hx = hy = 64
    e = glow(hx, hy, 17)
    e.append(g([poly([(-4, -16), (-50, 0), (-4, 16)], '{base}'), poly([(-4, -8), (-36, 0), (-4, 8)], '{light}')], 'translate(64 64) rotate(45)'))
    rock = irr(hx, hy, [17, 14, 18, 15, 17, 13, 16], 10)
    e += [poly(rock, '{dark}'), circ(hx + 2, hy + 3, 3.6, SH, .3), circ(hx - 5, hy + 6, 2.6, SH, .3),
          shade_poly(rock, hx, hy, .15, 17), rim_poly(rock, hx, hy, 2, .55, .4), spot(hx, hy, 17, 2.6)]
    return e

def meteor_bolide(i):
    hx = hy = 68
    e = glow(hx, hy, 18)
    tail = [poly([(-6, -10), (-84, 0), (-6, 10)], '{base}', .5), poly([(-6, -4.5), (-70, 0), (-6, 4.5)], W, .85)]
    for (x, y, r) in [(-32, -15, 5), (-48, 14, 5.5), (-62, -12, 4.2)]:
        tail.append(poly([(x, y - r), (x + r, y + r * .8), (x - r, y + r * .6)], '{dark}'))
    e.append(g(tail, 'translate(68 68) rotate(45)'))
    sp = star(hx, hy, [19, 9] * 8, -90)
    e += [poly(sp, '{base}'), circ(hx, hy, 8, '{light}'), circ(hx, hy, 4.5, W)]
    return e

BODIES = {k.replace('_', '-'): v for k, v in dict(comet_ice=comet_ice, comet_fire=comet_fire, comet_wide=comet_wide,
         comet_emerald=comet_emerald, comet_crystal=comet_crystal, comet_lava=comet_lava, comet_spiral=comet_spiral,
         comet_ghost=comet_ghost, meteor=meteor, meteor_bolide=meteor_bolide).items()}
