import math
from lib import *

def star_yellow(i):
    e = glow(50, 50, 28)
    e.append(line(''.join('M%sL%s' % (pp([ang(50, 50, 24, 45 * k)]), pp([ang(50, 50, 30, 45 * k)])) for k in range(8)), '{base}', 6.5))
    e += [circ(50, 50, 19, '{base}'), circ(50, 50, 12, '{light}'), circ(45, 45, 3.4, W, .45)]
    return e

def star_orange(i):
    e = glow(50, 50, 28)
    e += [ring(50, 50, 26.5, '{light}', 2.5, .6), ring(50, 50, 33, '{light}', 2, .3), circ(50, 50, 20, '{base}'), circ(50, 50, 12, '{light}'),
          circ(38, 58, 3.6, '{dark}', .7), circ(62, 60, 2.8, '{dark}', .7), circ(44, 43, 3, W, .4)]
    return e

def star_blue(i):
    e = glow(50, 50, 16)
    e += [poly(star(50, 50, [29, 4.5] * 4, -45), '{base}', .85), poly(star(50, 50, [45, 5.8] * 4, -90), '{light}'),
          circ(50, 50, 10, '{base}'), circ(50, 50, 5.5, W)]
    return e

def star_red(i):
    e = glow(50, 50, 29)
    P = [ang(50, 50, 25, 30 * k) for k in range(12)]
    d = 'M%s' % pp([P[0]]) + ''.join('A6.8 6.8 0 0 1 %s' % pp([P[(k + 1) % 12]]) for k in range(12)) + 'Z'
    e += [path(d, '{dark}'), circ(50, 50, 22, '{base}'), circ(50, 50, 13, '{light}'), circ(40, 46, 3.8, '{dark}', .6), circ(58, 41, 3, '{dark}', .6), circ(57, 60, 3.4, '{dark}', .6), circ(44, 40, 3, W, .35)]
    return e

def star_pulsar(i):
    e = glow(50, 50, 22)
    jets = g([poly([(-4.5, 0), (0, -46), (4.5, 0)], '{light}'), poly([(-4.5, 0), (0, 46), (4.5, 0)], '{light}')], 'rotate(25 50 50) translate(50 50)')
    e.append(jets)
    e.append('<ellipse cx="50" cy="50" rx="21" ry="7" fill="none" stroke="{base}" stroke-width="3" transform="rotate(25 50 50)"/>')
    e += [circ(50, 50, 8, '{light}'), circ(50, 50, 4, W)]
    return e

def star_binary(i):
    bx, by, br = 38, 45, 18; sx, sy, sr = 69, 59, 11
    dx, dy = sx - bx, sy - by; L = math.hypot(dx, dy); ux, uy = dx / L, dy / L; px, py = -uy, ux
    mx, my = (bx + sx) / 2, (by + sy) / 2
    br_ = poly([(bx + px * 8, by + py * 8), (mx + px * 3.4, my + py * 3.4), (sx + px * 5.5, sy + py * 5.5), (sx - px * 5.5, sy - py * 5.5), (mx - px * 3.4, my - py * 3.4), (bx - px * 8, by - py * 8)], '{dark}', .8)
    e = glow(52, 52, 27)
    e += [br_, circ(bx, by, br, '{base}'), circ(bx, by, 10, W, .55), circ(sx, sy, sr, '{light}'), circ(sx, sy, 5.5, W, .6), circ(bx - 5, by - 5, 3, W, .5)]
    return e

def star_spiky(i):
    e = glow(50, 50, 27)
    e += [path(''.join('M%sL%sL%sZ' % (pp([ang(50, 50, 18, 360 * k / 14 - 90 - 5.5)]), pp([ang(50, 50, [46, 36, 41, 31, 44, 34, 39][k % 7], 360 * k / 14 - 90)]), pp([ang(50, 50, 18, 360 * k / 14 - 90 + 5.5)])) for k in range(14)), '{dark}'), circ(50, 50, 18, '{base}'), circ(50, 50, 10.5, '{light}'), circ(45.5, 45.5, 3, W, .45)]
    return e

RAIN = ['#FF6B8B', '#FF9F5A', '#FFE066', '#6BE3A0', '#5CE1E6', '#6B9BFF', '#B58CFF', '#FF8AD8']
def star_gem(i):
    tip = [ang(50, 50, 32, 45 * k) for k in range(8)]; val = [ang(50, 50, 24.5, 45 * k + 22.5) for k in range(8)]
    tb = [ang(50, 50, 14, 45 * k) for k in range(8)]
    e = glow(50, 50, 30)
    for k in range(8):
        e.append(poly([tb[k], val[k - 1], tip[k], val[k]], RAIN[k]))
    gaps = ''.join('M%sL%sL%sZ' % (pp([tb[k]]), pp([val[k]]), pp([tb[(k + 1) % 8]])) for k in range(8))
    e += [path(gaps, W, .55), poly(tb, '{base}'), line('M' + pp([tb[0]]) + ''.join('L' + pp([p]) for p in tb[1:]) + 'Z', W, 2, .7), spark(45, 45, 8)]
    return e

def epoint(t, cx=50, cy=50, rx=38, ry=11, phi=-20):
    c, s = math.cos(math.radians(phi)), math.sin(math.radians(phi)); a, b = math.cos(math.radians(t)), math.sin(math.radians(t))
    return (cx + rx * a * c - ry * b * s, cy + rx * a * s + ry * b * c)

def blackhole(i):
    e = glow(50, 50, 29)
    def arc(t0, t1, col, w, a, large):
        return line('M%sA42 8 -8 %d 1 %s' % (pp([epoint(t0, 50, 50, 42, 8, -8)]), large, pp([epoint(t1, 50, 50, 42, 8, -8)])), col, w, a)
    e += [arc(160, 380, '{base}', 6, .8, 1), arc(160, 380, '{light}', 2, .8, 1),
          circ(50, 50, 15, '#05060F'), ring(50, 50, 15, '{light}', 2, .9), ring(50, 50, 23, '{base}', 3.5, .8),
          arc(-10, 190, '{base}', 6.5, 1, 1), arc(-10, 190, '{light}', 2.5, .95, 1)]
    return e

def wormhole(i):
    e = glow(50, 50, 29)
    bl = ''.join('M%sQ%s %sQ%s %sZ' % (pp([ang(50, 50, 26, t)]), pp([ang(50, 50, 40, t + 30)]), pp([ang(50, 50, 36, t + 62)]), pp([ang(50, 50, 33, t + 38)]), pp([ang(50, 50, 28, t + 40)])) for t in (0, 90, 180, 270))
    e += [path(bl, '{base}', .9), circ(50, 50, 30, '#140B2E', .9), ring(50, 50, 27, '{base}', 3.5), ring(52, 52, 20, '{light}', 3.5, .95), ring(54, 54, 13, '{base}', 3.5), ring(55.5, 55.5, 7, '{light}', 3),
          circ(56.5, 56.5, 4, W), rim(50, 50, 30, 200, 250, 3.5, 2, .5)]
    return e

BODIES = {'star-yellow': star_yellow, 'star-orange': star_orange, 'star-blue': star_blue, 'star-red': star_red, 'star-pulsar': star_pulsar,
          'star-binary': star_binary, 'star-spiky': star_spiky, 'star-gem': star_gem, 'blackhole': blackhole, 'anom-wormhole': wormhole}
