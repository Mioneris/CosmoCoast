import math
from lib import *
from b3 import std
from b4 import *
import b3

def shard(cx, cy, L, w, deg, col, a):
    return b3.shard(cx, cy, L, w, deg, col, a)

def ast_geode(i):
    P = irr(50, 50, [26, 24, 27, 23, 26, 25, 27, 24], 8)
    e = glow(50, 50, 27) + [poly(P, '#7C7480'), ell(50, 51, 18, 13.5, '{dark}', 1, -25), ring(50, 51, 18, '{light}', 2, .55)]
    for (x, y, L, w, d, c) in [(42, 53, 9, 4.6, -30, '{base}'), (53, 46, 11, 5, 15, '{light}'), (59, 55, 8, 4, 50, '{base}'), (48, 58, 7, 3.6, -60, '{light}')]:
        e.append(shard(x, y, L, w, d, c, .9))
    e = [shard(66, 24, 12, 4.8, 30, '{base}', .9), shard(76, 33, 9, 4, 62, '{light}', .9), shard(57, 21, 8, 3.6, 8, '{light}', .9)] + e
    return e + [shade_poly(P, 50, 50, .15, 27), rim_poly(P, 50, 50, 2, .55, .4), spark(51, 42, 4.6)]

def junk_satellite(i):
    box = [(38, 38), (62, 38), (62, 62), (38, 62)]
    inner = [
        line('M38 50H31M62 50H69', '{dark}', 3), poly([(6, 38), (31, 38), (31, 62), (6, 62)], '{dark}'),
        line('M18.5 38V62M6 50H31', '{light}', 2, .6),
        poly([(69, 38), (94, 38), (94, 46), (87, 50), (90, 56), (82, 62), (69, 62)], '{dark}'), line('M81 38V57M69 50H86', '{light}', 2, .6),
        poly([(88, 66), (96, 68), (91, 75)], '{dark}'),
        line('M50 38L55 24', '{light}', 2.5), circ(55.5, 22.5, 3.4, '{light}'),
        poly(box, '{base}'), poly([(38, 41), (62, 41), (62, 47), (38, 47)], '{light}', .75), line('M38 55H62', '{dark}', 2),
        dots([(42, 59), (58, 59)], '{dark}', 3.4), shade_poly(box, 50, 50, .15, 17), line('M40.5 60V40.5H59', W, 2, .5)]
    return glow(50, 50, 28) + [g(inner, 'translate(50 50) rotate(-25) scale(.9) translate(-50 -50)')]

def junk_stage(i):
    body = [(39, 24), (44, 17), (48, 24), (53, 16), (58, 23), (61, 18), (61, 66), (39, 66)]
    inner = [poly([(43, 66), (57, 66), (63, 82), (37, 82)], '{dark}'), poly(body, '{base}'), poly([(39, 38), (61, 38), (61, 46), (39, 46)], '{dark}'),
             poly([(42, 26), (47, 26), (47, 64), (42, 64)], '{light}', .6), line('M39 54H61', '{dark}', 2), dots([(44, 59), (56, 59), (44, 32), (56, 32)], '{dark}', 3.4),
             poly([(54, 19), (61, 18), (61, 66), (54, 66)], SH, .3), line('M43 70H57', '{light}', 2, .5)]
    return glow(50, 50, 30) + [g(inner, 'rotate(-35 50 50)')]

def junk_capsule(i):
    P = [(43, 24), (48, 21), (52, 21), (57, 24), (74, 67), (62, 73), (50, 75), (38, 73), (26, 67)]
    inner = [poly(P, '{base}'), poly([(28.5, 62), (71.5, 62), (74, 67), (62, 73), (50, 75), (38, 73), (26, 67)], '{dark}'),
             circ(50, 42, 8.2, '{dark}'), circ(50, 42, 5.4, '#7EE8FF'), circ(48, 40, 1.8, W, .8), ell(61, 52, 4.6, 3, SH, .5, 35),
             line('M36 54H64', '{dark}', 2, .6), shade_poly(P, 50, 50, .12, 28), rim_poly(P, 50, 50, 2, .55, .4)]
    return glow(50, 50, 28) + [g(inner, 'rotate(-20 50 50)')]

def junk_probe(i):
    R = 15; cx, cy = 50, 57
    return glow(50, 50, 30) + [line('M38 66L24 80M62 66L76 80M65 57L84 52', '{dark}', 2.6), circ(24, 80, 3.8, '{dark}'), circ(76, 80, 3.8, '{dark}'), circ(84, 52, 3.8, '{dark}'),
            line('M50 40V32M50 28V19', '{light}', 2.5), path('M33 29Q50 47 67 29Z', '{dark}'), ell(50, 29, 17, 5.2, '{light}'), circ(50, 18.5, 2.8, '{light}'),
            circ(cx, cy, R, '{base}'), band(cx, cy, R, 47, 51, '{light}', .7), line('M35 58H65', '{dark}', 2), dots([(43, 66), (57, 66)], '{dark}', 3.4),
            crescent(cx, cy, R), rim(cx, cy, R, 195, 255, 2.5)]

def anom_water(i):
    pts = [ang(50, 50, 24 + dlt, 45 * k + 10) for k, dlt in enumerate([0, 1.5, -1, 1, 0, -1.5, 1, -.5])]
    return glow(50, 50, 28) + [path(smooth(pts), '{base}'), crescent(50, 50, 22.5), crescent(50, 50, 20, 6, (.70710678, .70710678), '{light}', .85),
            circ(57, 57, 4.6, '{light}', .5), circ(43, 61, 3, '{light}', .5), circ(60, 43, 2.6, '{light}', .5), spot(50, 50, 24, 3, .5),
            circ(80, 33, 5.6, '{base}'), circ(78, 31, 1.8, W, .7), circ(22, 74, 4.2, '{base}'), circ(20.8, 72.8, 1.5, W, .7)]

def anom_eye(i):
    R = 27
    veins = line('M25 54L33 52L36 55M76 45L67 48M57 76L55 68M43 24L45 31M71 62L65 58', '#FF8FA0', 2, .75)
    return glow(50, 50, R) + [line('M66 68Q80 70 82 84', '#FF8FA0', 6), circ(82, 85, 3.4, '#FF8FA0'), circ(50, 50, R, '#EAF6FF'), veins, circ(50, 50, 15, '{base}'), ring(50, 50, 15, '{dark}', 2), ring(50, 50, 9.5, '{light}', 2, .75),
            ell(50, 50, 3.6, 11, '#0B1026'), circ(44.5, 44.5, 3.2, W), crescent(50, 50, R), rim(50, 50, R, 195, 255)]

def ship_shuttle(i):
    body = 'M50 12C58 22 61 38 60 56L58 74H42L40 56C39 38 42 22 50 12Z'
    inner = [path('M45 79Q50 98 55 79Z', '#FF9F43'), path('M47 79Q50 91 53 79Z', '#FFE066'),
             path('M41 50L12 76L12 82L42 72Z', '{dark}'), path('M59 50L88 76L88 82L58 72Z', '{dark}'), path('M12 76L12 82L22 78.5Z', '#4C7DFF'), path('M88 76L88 82L78 78.5Z', '#4C7DFF'),
             path('M44 74H56L55 79H45Z', '{dark}'), path(body, '{base}'), path('M41 58H59L58.6 63H41.4Z', '#4C7DFF'), ell(50, 34, 5.2, 8, '#4C7DFF'), ell(48.2, 31, 1.8, 3.4, W, .7),
             path('M50 12C58 22 61 38 60 56L58 74H52C54 56 54 30 50 12Z', SH, .3), line('M46 17C42 27 41 40 41.6 56', W, 2, .55)]
    return glow(50, 50, 30) + [g(inner, 'rotate(25 50 50)')]

def ship_ufo(i):
    cy = 42
    inner = [poly([(36, 54), (64, 54), (84, 95), (16, 95)], '{light}', .25), ell(50, cy, 38, 12, '{base}'), path('M12 %d A38 12 0 0 0 88 %d Z' % (cy, cy), '{dark}'),
             path('M33 %d A17 17 0 0 1 67 %d Z' % (cy - 4, cy - 4), W, .55), path('M33 %d A17 17 0 0 1 67 %d Z' % (cy - 4, cy - 4), '{light}', .35),
             dots([(24, cy + 7), (50, cy + 11), (76, cy + 7)], '#FFE066', 4.6), dots([(37, cy + 10), (63, cy + 10)], '#FF9BD0', 4.6),
             line('M37 %d A17 17 0 0 1 49 %d' % (cy - 10, cy - 20), W, 2.2, .7), line('M16 %d A38 12 0 0 1 36 %d' % (cy - 3, cy - 10), W, 2, .55)]
    return glow(50, 50, 28) + inner

def ship_organic(i):
    body = 'M50 10C64 20 68 44 62 62C58 74 54 80 50 84C46 80 42 74 38 62C32 44 36 20 50 10Z'
    inner = [path('M38 52C26 52 16 62 14 76C26 72 34 66 40 62Z', '{light}'), path('M62 52C74 52 84 62 86 76C74 72 66 66 60 62Z', '{light}'),
             line('M50 84Q43 94 51 94', '{dark}', 3), path(body, '{base}'), line('M38 30Q50 24 62 30M36 42Q50 35 64 42M36 54Q50 48 64 54', '{dark}', 2.2, .7),
             path('M50 10C64 20 68 44 62 62C58 74 54 80 50 84C54 60 54 30 50 10Z', SH, .3),
             dots([(43.5, 23), (56.5, 23), (50, 30)], '{glow}', 11, .45), dots([(43.5, 23), (56.5, 23), (50, 30)], W, 5.4), line('M46 14C39 24 37 40 40 58', W, 2, .5)]
    return glow(50, 50, 30) + [g(inner, 'rotate(25 50 50)')]

BODIES = {'ast-geode': ast_geode, 'junk-satellite': junk_satellite, 'junk-stage': junk_stage, 'junk-capsule': junk_capsule, 'junk-probe': junk_probe,
          'anom-water': anom_water, 'anom-eye': anom_eye, 'ship-shuttle': ship_shuttle, 'ship-ufo': ship_ufo, 'ship-organic': ship_organic}
