import math
SH = '#0B1026'
W = '#FFFFFF'
U = (-0.70710678, -0.70710678)  # к источнику света (сверху-слева)

def n(v):
    s = '%.1f' % v
    if s.endswith('.0'): s = s[:-2]
    if s == '-0': s = '0'
    return s

def pp(P): return ' '.join(n(x) + ' ' + n(y) for x, y in P)
def pl(P): return ' '.join(n(x) + ',' + n(y) for x, y in P)
def _a(a): return '' if a is None else ' opacity="%s"' % (('%.2f' % a).lstrip('0').rstrip('0').rstrip('.') if a < 1 else '1')

def circ(cx, cy, r, fill, a=None):
    return '<circle cx="%s" cy="%s" r="%s" fill="%s"%s/>' % (n(cx), n(cy), n(r), fill, _a(a))

def ell(cx, cy, rx, ry, fill, a=None, rot=0):
    t = '' if not rot else ' transform="rotate(%s %s %s)"' % (n(rot), n(cx), n(cy))
    return '<ellipse cx="%s" cy="%s" rx="%s" ry="%s" fill="%s"%s%s/>' % (n(cx), n(cy), n(rx), n(ry), fill, _a(a), t)

def poly(P, fill, a=None):
    return '<polygon points="%s" fill="%s"%s/>' % (pl(P), fill, _a(a))

def path(d, fill, a=None, extra=''):
    return '<path d="%s" fill="%s"%s%s/>' % (d, fill, _a(a), extra)

def line(d, stroke, w=2, a=None, extra=''):
    return '<path d="%s" fill="none" stroke="%s" stroke-width="%s"%s%s/>' % (d, stroke, n(w), _a(a), extra)

def ring(cx, cy, r, stroke, w=2, a=None):
    return '<circle cx="%s" cy="%s" r="%s" fill="none" stroke="%s" stroke-width="%s"%s/>' % (n(cx), n(cy), n(r), stroke, n(w), _a(a))

def dots(P, color, w=3.2, a=None):
    d = ''.join('M%s %sl.1 0' % (n(x), n(y)) for x, y in P)
    return line(d, color, w, a)

def g(inner, transform):
    return '<g transform="%s">%s</g>' % (transform, ''.join(inner))

def glow(cx, cy, r, col='{glow}'):
    return [circ(cx, cy, min(r * 1.6, 48), col, .12), circ(cx, cy, min(r * 1.3, 39), col, .2)]

def pol(cx, cy, r, k, rot=0):
    return [(cx + r * math.cos(math.radians(rot + 360 * i / k)), cy + r * math.sin(math.radians(rot + 360 * i / k))) for i in range(k)]

def ang(cx, cy, r, deg):
    return (cx + r * math.cos(math.radians(deg)), cy + r * math.sin(math.radians(deg)))

def irr(cx, cy, radii, rot=0):
    k = len(radii)
    return [ang(cx, cy, radii[i], rot + 360 * i / k) for i in range(k)]

def star(cx, cy, radii, rot=-90):
    return irr(cx, cy, radii, rot)

def rotp(P, cx, cy, deg):
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
    return [(cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c) for x, y in P]

def crescent(cx, cy, R, d=None, u=U, col=SH, a=.3):
    d = d or 0.3 * R
    ux, uy = u
    mx, my = cx + ux * d / 2, cy + uy * d / 2
    h = math.sqrt(R * R - (d / 2) ** 2)
    vx, vy = -uy, ux
    p1 = (mx + vx * h, my + vy * h); p2 = (mx - vx * h, my - vy * h)
    q = (cx - ux * R, cy - uy * R)
    bc = (cx + ux * d, cy + uy * d)
    qb = (bc[0] - ux * R, bc[1] - uy * R)
    cr = lambda a, b: a[0] * b[1] - a[1] * b[0]
    s1 = 1 if cr((p1[0] - cx, p1[1] - cy), (q[0] - cx, q[1] - cy)) > 0 else 0
    s2 = 1 if cr((p2[0] - bc[0], p2[1] - bc[1]), (qb[0] - bc[0], qb[1] - bc[1])) > 0 else 0
    dd = 'M%sA%s %s 0 1 %d %sA%s %s 0 0 %d %sZ' % (pp([p1]), n(R), n(R), s1, pp([p2]), n(R), n(R), s2, pp([p1]))
    return path(dd, col, a)

def rim(cx, cy, R, a0=195, a1=255, inset=3, w=2, a=.5, col=W):
    r = R - inset
    p0 = ang(cx, cy, r, a0); p1 = ang(cx, cy, r, a1)
    return line('M%sA%s %s 0 0 1 %s' % (pp([p0]), n(r), n(r), pp([p1])), col, w, a)

def spot(cx, cy, R, r=None, a=.3):
    x, y = ang(cx, cy, R * .55, 225)
    return circ(x, y, r or max(2.5, R * .12), W, a)

def spark(x, y, r, fill=W, a=None):
    P = []
    for i in range(8):
        rr = r if i % 2 == 0 else r * .3
        P.append(ang(x, y, rr, -90 + 45 * i))
    return poly(P, fill, a)

def clip_half(P, nx, ny, t):
    out = []
    for i in range(len(P)):
        a = P[i]; b = P[(i + 1) % len(P)]
        da = nx * a[0] + ny * a[1] - t; db = nx * b[0] + ny * b[1] - t
        if da >= 0: out.append(a)
        if (da >= 0) != (db >= 0):
            s = da / (da - db)
            out.append((a[0] + s * (b[0] - a[0]), a[1] + s * (b[1] - a[1])))
    return out

def shade_poly(P, cx, cy, k=.2, R=None):
    R = R or max(math.hypot(x - cx, y - cy) for x, y in P)
    nx = ny = 0.70710678
    Q = clip_half(P, nx, ny, nx * cx + ny * cy + k * R)
    return poly(Q, SH, .3)

def rim_poly(P, cx, cy, w=2, a=.5, thr=.55):
    k = len(P); run = []
    flags = []
    for i in range(k):
        a_, b_ = P[i], P[(i + 1) % k]
        dx, dy = b_[0] - a_[0], b_[1] - a_[1]; L = math.hypot(dx, dy) or 1
        nxx, nyy = dy / L, -dx / L
        flags.append(nxx * U[0] + nyy * U[1] > thr)
    if not any(flags): return None
    # длиннейший циклический прогон
    best = (0, 0); i = 0
    start = next(i for i in range(k) if not flags[i]) if not all(flags) else 0
    cur = 0; cs = None
    for j in range(k):
        i = (start + j) % k
        if flags[i]:
            if cur == 0: cs = i
            cur += 1
            if cur > best[0]: best = (cur, cs)
        else: cur = 0
    cnt, s = best
    pts_ = [P[(s + t) % k] for t in range(cnt + 1)]
    return line('M' + pp(pts_[:1]) + ''.join('L' + pp([p]) for p in pts_[1:]), W, w, a)

def band(cx, cy, R, y1, y2, fill, a=None):
    def hw(y): return math.sqrt(max(R * R - (y - cy) ** 2, 0))
    d = 'M%sL%sA%s %s 0 0 1 %sL%sA%s %s 0 0 1 %sZ' % (
        pp([(cx - hw(y1), y1)]), pp([(cx + hw(y1), y1)]), n(R), n(R), pp([(cx + hw(y2), y2)]),
        pp([(cx - hw(y2), y2)]), n(R), n(R), pp([(cx - hw(y1), y1)]))
    return path(d, fill, a)

def cap_top(cx, cy, R, y, fill, a=None):
    hw = math.sqrt(R * R - (y - cy) ** 2)
    large = 1 if y > cy else 0
    d = 'M%sA%s %s 0 %d 1 %sZ' % (pp([(cx - hw, y)]), n(R), n(R), large, pp([(cx + hw, y)]))
    return path(d, fill, a)

def below_wave(cx, cy, R, y, amp, halves, fill, a=None):
    hw = math.sqrt(R * R - (y - cy) ** 2)
    x0, x1 = cx - hw, cx + hw
    seg = (x1 - x0) / halves
    d = 'M%s' % pp([(x0, y)])
    d += 'Q%s %s' % (pp([(x0 + seg / 2, y - 2 * amp)]), pp([(x0 + seg, y)]))
    for i in range(1, halves):
        d += 'T%s' % pp([(x0 + seg * (i + 1), y)])
    large = 0 if y > cy else 1
    d += 'A%s %s 0 %d 1 %sZ' % (n(R), n(R), large, pp([(x0, y)]))
    return path(d, fill, a)

def smooth(P, closed=True, t=.5):
    k = len(P); d = 'M%s' % pp([P[0]])
    rng = range(k) if closed else range(k - 1)
    for i in rng:
        p0 = P[(i - 1) % k] if (closed or i > 0) else P[i]
        p1 = P[i]; p2 = P[(i + 1) % k]
        p3 = P[(i + 2) % k] if (closed or i + 2 < k) else p2
        c1 = (p1[0] + (p2[0] - p0[0]) * t / 3, p1[1] + (p2[1] - p0[1]) * t / 3)
        c2 = (p2[0] - (p3[0] - p1[0]) * t / 3, p2[1] - (p3[1] - p1[1]) * t / 3)
        d += 'C%s %s %s' % (pp([c1]), pp([c2]), pp([p2]))
    return d + ('Z' if closed else '')

def svg(id_, elems, defs=''):
    body = ''.join(e for e in elems if e)
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" stroke-linecap="round" stroke-linejoin="round">'
            + defs + body + '</svg>')

def prefix(s, id_):
    return s
