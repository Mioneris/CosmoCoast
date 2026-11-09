import os
import sys, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *
from lib import _a
import build
R = build.ROOT
INK, ACC, DUST, RARE, RED, OK, DK = '#F4F6FF', '#7EE8FF', '#FFD36B', '#FF7AD9', '#FF5A5A', '#6BE3A0', '#0B1026'

def rrect(x, y, w, h, r, fill, extra=''):
    return '<rect x="%s" y="%s" width="%s" height="%s" rx="%s" fill="%s"%s/>' % (n(x), n(y), n(w), n(h), n(r), fill, extra)
def fs(P, fill, w=8, a=None):  # залитая фигура с круглой обводкой того же цвета
    return '<polygon points="%s" fill="%s" stroke="%s" stroke-width="%s"%s/>' % (pl(P), fill, fill, n(w), _a(a))
def pfs(d, fill, w=8):
    return '<path d="%s" fill="%s" stroke="%s" stroke-width="%s"/>' % (d, fill, fill, n(w))
def spiral(cx, cy, r0, r1, turns, a0=0, k=28):
    return [ang(cx, cy, r0 + (r1 - r0) * t / k, a0 + 360 * turns * t / k) for t in range(k + 1)]
def sv(elems, vb='0 0 100 100'):
    return svg('x', elems).replace('viewBox="0 0 100 100"', 'viewBox="%s"' % vb)

F = {}
# ---------- луна, FX, фон ----------
F['bodies/moon'] = sv(glow(50, 50, 24, '#E6E9FF') + [circ(50, 50, 24, '#E6E9FF'), circ(42, 56, 4.4, '#C4C9EE'), circ(58, 44, 3.4, '#C4C9EE'), circ(56, 60, 2.6, '#C4C9EE'),
                   crescent(50, 50, 24), rim(50, 50, 24), spot(50, 50, 24)])
F['fx/glow'] = sv([circ(50, 50, r, W, .1) for r in (48, 41, 34, 27, 20, 13, 7)])
F['fx/spark'] = sv([poly([(50, 8), (72, 50), (50, 92), (28, 50)], W)])
F['fx/streak'] = sv([path('M12.5 2Q23 30 12.5 98Q2 30 12.5 2Z', W)], '0 0 25 100')
F['fx/chunk'] = sv([poly(irr(50, 50, [42, 30, 44, 28, 40, 32], 10), W), poly(irr(50, 50, [20, 14, 22], 40), '#C9D0F5', .6)])
F['fx/ring-shock'] = sv([ring(50, 50, 45, W, 6)])
F['fx/sparkle4'] = sv([poly(star(50, 50, [48, 7] * 4, -90), W)])
F['fx/dust'] = sv([poly([(50, 10), (80, 40), (50, 90), (20, 40)], DUST), poly([(50, 10), (80, 40), (50, 40)], '#FFF0B8', .8), line('M20 40H80', '#E0A83A', 3, .7)])
F['fx/dot'] = sv([circ(50, 50, 40, W)])
F['bg/nebula-blob'] = sv([circ(50, 50, r, W, .06) for r in (48, 43, 38, 33, 28, 23, 18, 13, 8)])
F['bg/star-dot'] = sv([circ(50, 50, 40, W, .22), circ(50, 50, 22, W)])
F['bg/star-spark'] = sv([poly(star(50, 50, [48, 6] * 4, -90), W), circ(50, 50, 8, W)])

# ---------- иконки (viewBox 100, обводка 8, round) ----------
spk = lambda x, y, r, c: poly([ang(x, y, r if i % 2 == 0 else r * .3, -90 + 45 * i) for i in range(8)], c)
I = {}
I['pause'] = [rrect(24, 20, 18, 60, 6, INK), rrect(58, 20, 18, 60, 6, INK)]
I['play'] = [fs([(34, 24), (34, 76), (78, 50)], INK)]
spk_body = lambda: fs([(20, 40), (32, 40), (50, 24), (50, 76), (32, 60), (20, 60)], INK, 8)
I['sound-on'] = [spk_body(), line('M64 38Q74 50 64 62M74 26Q92 50 74 74', INK, 8)]
I['sound-off'] = [spk_body(), line('M64 38L88 62M88 38L64 62', RED, 8)]
I['music-note'] = [line('M41 70V26M77 62V16', INK, 8), line('M41 28L77 18', INK, 12), ell(27, 74, 15, 11, INK, None, -20), ell(63, 66, 15, 11, INK, None, -20)]
I['atlas'] = [line('M50 26Q34 18 16 24V76Q34 70 50 78Q66 70 84 76V24Q66 18 50 26ZM50 26V78', INK, 8), spk(68, 50, 11, ACC)]
I['themes'] = [line('M50 14C28 14 12 30 12 50C12 70 28 86 48 86C58 86 58 76 52 72C46 66 52 58 62 58H76C86 58 90 50 88 44C84 26 70 14 50 14Z', INK, 8),
               circ(30, 50, 6.5, RARE), circ(44, 32, 6.5, DUST), circ(66, 32, 6.5, ACC)]
I['supernova'] = [pfs('M' + 'L'.join(pp([ang(50, 50, 40 if k % 2 == 0 else 19, -90 + 22.5 * k)]) for k in range(16)) + 'Z', DUST, 6), circ(50, 50, 13, INK)]
I['rewarded-badge'] = [rrect(12, 12, 76, 76, 22, DUST), fs([(42, 34), (42, 66), (68, 50)], DK, 8)]
I['lock'] = [line('M33 46V34A17 17 0 0 1 67 34V46', INK, 8), rrect(20, 44, 60, 42, 12, INK), circ(50, 62, 6, DK), line('M50 64V74', DK, 6)]
I['check'] = [line('M20 52L42 74L82 28', OK, 8)]
I['star-rare'] = [fs(star(50, 52, [40, 17] * 5, -90), RARE, 8)]
I['dust-gem'] = [fs([(50, 14), (82, 40), (50, 88), (18, 40)], DUST, 8), line('M18 40H82M36 40L50 14L64 40L50 88', '#E0A83A', 4, .8)]
# перчатка скафандра (запрос №6, вариант D): контур как у иконок UI (обводка 8), манжета залита акцентом; кончик пальца (40, 10)
I['hand'] = [g([line('M36 46V16a7 7 0 0 1 14 0V46M50 44a7 7 0 0 1 14 2v2M64 48a7 7 0 0 1 14 2v8M36 50l-10-6a7 7 0 0 0-9 10l11 16'
                     'M28 70Q32 82 40 80H72Q80 80 80 68V58', INK, 8), line('M38 28H48', INK, 4, .6), rrect(30, 80, 54, 16, 8, ACC)],
               'translate(-3 1)')]
I['arrow-right'] = [line('M16 50H80M56 26L82 50L56 74', INK, 8)]
I['close'] = [line('M24 24L76 76M76 24L24 76', INK, 8)]
B = '{base}'
I['type-comet'] = [g([fs([(-4, -15), (-66, 0), (-4, 15)], B, 8)], 'translate(66 66) rotate(45)'), pfs('M66 49A17 17 0 1 1 65.9 49Z', B, 8)]
I['type-star'] = [circ(50, 50, 20, B), line(''.join('M%sL%s' % (pp([ang(50, 50, 32, 45 * k)]), pp([ang(50, 50, 42, 45 * k)])) for k in range(8)), B, 8)]
I['type-planet'] = [circ(50, 50, 22, B), '<ellipse cx="50" cy="50" rx="42" ry="13" fill="none" stroke="{base}" stroke-width="8" transform="rotate(-20 50 50)"/>']
I['type-asteroid'] = [fs(irr(50, 50, [34, 28, 36, 26, 35, 29, 33], 12), B, 8), circ(42, 56, 6, DK, .55), circ(60, 44, 4.6, DK, .55)]
I['type-meteor'] = [line('M54 46L16 16M46 56L12 40M56 54L36 86', B, 8), fs(irr(64, 64, [20, 16, 21, 15, 20, 17], 20), B, 8)]
I['type-junk'] = [line('M50 36V22M50 22L58 14', B, 8), rrect(34, 34, 32, 32, 6, B), rrect(4, 40, 24, 20, 3, B), rrect(72, 40, 24, 20, 3, B), line('M28 50H34M66 50H72', B, 8), line('M16 40V60', DK, 3, .6)]
I['type-anomaly'] = [line(smooth(spiral(50, 50, 6, 40, 2.2, 200, 30), False), B, 8), circ(50, 50, 6, B)]
I['type-ship'] = [pfs('M32 46A18 18 0 0 1 68 46Z', B, 8), '<ellipse cx="50" cy="56" rx="38" ry="12" fill="{base}" stroke="{base}" stroke-width="8"/>', dots([(30, 60), (50, 63), (70, 60)], DK, 6, .6)]
I['new-badge'] = [circ(50, 50, 40, RED), spk(50, 50, 26, W)]
I['question'] = [line('M32 38C32 18 68 18 68 38C68 54 50 54 50 68', INK, 8), circ(50, 86, 6, INK)]
for k, v in I.items(): F['icons/' + k] = sv(v)

# ---------- эмблемы секторов ----------
def emb(inner, bg='#161B3F'):
    return sv([circ(50, 50, 46, bg), ring(50, 50, 46, W, 3, .25)] + inner)
dots_w = lambda P, a=.85, w=4: dots(P, W, w, a)
F['emblems/sector-1'] = emb([dots_w([(22, 30), (74, 24), (80, 62), (26, 72), (62, 78), (34, 46)], .8), circ(50, 52, 15, '#C98B5E'), crescent(50, 52, 15), rim(50, 52, 15), circ(72, 40, 3.6, '#E6E9FF')])
cl = lambda x, y, s, c, a: [circ(x, y, 9 * s, c, a), circ(x + 9 * s, y + 3 * s, 7 * s, c, a), circ(x - 9 * s, y + 3 * s, 7 * s, c, a), circ(x, y + 6 * s, 8 * s, c, a)]
F['emblems/sector-2'] = emb(cl(40, 62, 1.2, '#7A5CFF', .9) + cl(62, 38, 1.1, '#2FD6C4', .85) + [dots_w([(24, 28), (76, 66), (50, 20), (30, 82)], .8, 3.6)])
F['emblems/sector-3'] = emb([ring(50, 50, 38, '#FFC46B', 2.5, .0) if False else '', circ(50, 50, 26, '#FF8A4D'), band(50, 50, 26, 40, 46, '#E56A33', .8), band(50, 50, 26, 54, 62, '#FFC46B', .6), crescent(50, 50, 26), rim(50, 50, 26),
                             dots([ang(50, 50, 38, t) for t in range(0, 360, 30)], '#FFC46B', 4.4, .95)])
F['emblems/sector-4'] = emb([line(smooth(spiral(50, 50, 8, 38, 1.1, 200), False), '#FF4D8D', 8), line(smooth(spiral(50, 50, 8, 38, 1.1, 20), False), '#FF9A3D', 8),
                             circ(50, 50, 15, '#FF9A3D', .35), circ(50, 50, 9, '#FFE0B0'), dots([(22, 26), (78, 76), (74, 24), (24, 74)], '#FFB3CE', 3.6, .85)], '#2A0E2A')
sp = lambda a0, c, w: line(smooth(spiral(50, 50, 6, 34, .9, a0), False), c, w)
F['emblems/sector-5'] = emb(['<g transform="rotate(-25 50 50) translate(50 50) scale(1 .55) translate(-50 -50)">%s%s%s</g>' % (sp(0, '#4D6BFF', 5), sp(180, '#4D6BFF', 5), circ(50, 50, 9, '#E8F0FF')),
                             dots([(20, 24), (80, 30), (74, 78), (26, 74), (84, 56), (16, 52)], '#E8F0FF', 3.2, .8)], '#070A1C')

import os, xml.etree.ElementTree as ET
bad = 0
for k, v in F.items():
    os.makedirs(os.path.dirname('%s/%s.svg' % (R, k)), exist_ok=True)
    open('%s/%s.svg' % (R, k), 'w').write(v)
    root = ET.fromstring(v); els = [e for e in root.iter() if e is not root]
    errs = []
    if len(v.encode()) > 3072: errs.append('size')
    if len(els) > 30: errs.append('el %d' % len(els))
    for e in els:
        t = e.tag.split('}')[1]
        if t in ('linearGradient', 'radialGradient', 'filter', 'mask', 'text', 'image'): errs.append(t)
        if e.get('stroke-width') and float(e.get('stroke-width')) < 2: errs.append('sw')
    if errs: print(k, errs); bad += 1
print(len(F), 'файлов, ошибок', bad)
