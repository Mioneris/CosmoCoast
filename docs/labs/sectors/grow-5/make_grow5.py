#!/usr/bin/env python3
"""Cosmo Coast — рост ×1,3, сектор 5 (запрос R-10).
Собирает bodies/*.svg, species.json и preview.png в каталоге скрипта.
Нужны: python3, Pillow, rsvg-convert. Запуск: python3 docs/labs/sectors/grow-5/make_grow5.py
Не пишет в assets/. Контрольный каталог вывода: GROW5_OUT=/tmp/x python3 make_grow5.py
"""
import colorsys, io, json, os, re, subprocess, sys, xml.etree.ElementTree as ET
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from bodies_def import BODIES, META, CONFUSERS, ROOT, svg
OUT = os.environ.get('GROW5_OUT') or HERE
os.makedirs(OUT + '/bodies', exist_ok=True)
ASSETS = os.path.join(ROOT, 'assets')
MI = {m[0]: m for m in META}


# ---------- палитры (формулы из tools/assets-gen/build.py и STYLE «Палитры») ----------
def h2rgb(h): h = h.lstrip('#'); return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))
def rgb2h(r, g, b): return '#%02X%02X%02X' % tuple(max(0, min(255, round(v * 255))) for v in (r, g, b))
def adj(hexc, dh=0, dl=0):
    r, g, b = h2rgb(hexc); h, l, s = colorsys.rgb_to_hls(r, g, b)
    return rgb2h(*colorsys.hls_to_rgb((h + dh / 360) % 1, max(.08, min(.97, l + dl)), s))

def palettes(m):
    base, shift = m[4], m[5]
    mk = lambda b: {'base': b, 'light': adj(b, 0, .12), 'dark': adj(b, 0, -.18), 'glow': adj(b, 0, .12)}
    p = [mk(base)]
    if m[2] not in ('junk', 'anomaly'): p.append(mk(adj(base, shift)))
    return p

def subst(text, pal):
    for k, v in pal.items(): text = text.replace('{%s}' % k, v)
    return text


# ---------- проверка лимитов to-drawing.md ----------
BAD = {'linearGradient', 'radialGradient', 'filter', 'mask', 'text', 'image', 'pattern', 'style', 'script', 'foreignObject', 'clipPath'}
def validate(id_, text):
    errs = []
    if len(text.encode()) > 3072: errs.append('size %d > 3072' % len(text.encode()))
    root = ET.fromstring(text)
    els = [e for e in root.iter() if e is not root]
    if len(els) > 30: errs.append('elements %d > 30' % len(els))
    for e in els:
        t = e.tag.split('}')[1]
        if t in BAD: errs.append('forbidden <%s>' % t)
        sw = e.get('stroke-width')
        if sw and float(sw) < 2: errs.append('stroke-width %s < 2' % sw)
        if e.get('id') and not e.get('id').startswith(id_): errs.append('id without prefix')
        for k, v in e.attrib.items():
            if 'url(' in v: errs.append('url() in %s' % k)
    if '{base}' not in text: errs.append('no {base}')
    return errs, len(els)

def rsvg(text, px, bg=None):
    cmd = ['rsvg-convert', '-w', str(px), '-h', str(px), '-f', 'png']
    if bg: cmd += ['-b', bg]
    p = subprocess.run(cmd, input=text.encode(), capture_output=True)
    if p.returncode: raise RuntimeError(p.stderr.decode())
    return Image.open(io.BytesIO(p.stdout)).convert('RGBA')

def extent_warn(id_, text):
    pal = palettes(MI[id_])[0]
    im = rsvg(subst(text, pal), 200)
    bb = im.getchannel('A').point(lambda v: 255 if v > 6 else 0).getbbox()
    w = []
    if bb[0] < 1 or bb[1] < 1 or bb[2] > 199 or bb[3] > 199: w.append('касается края бокса %s' % (bb,))
    return w, bb

def p90_radius(text, hx=50, hy=50):
    """p90 расстояния видимой маски без свечения до центра (в единицах бокса) — для сверки hit_r"""
    t = re.sub(r'<circle[^>]*fill="\{glow\}"[^>]*/>', '', text)
    pal = palettes([m for m in META if m[0] == ID_CUR][0])[0]
    im = rsvg(subst(t, pal), 200).getchannel('A')
    px = im.load(); d = []
    for y in range(200):
        for x in range(200):
            if px[x, y] > 128: d.append(((x / 2 - hx) ** 2 + (y / 2 - hy) ** 2) ** .5)
    d.sort(); return d[int(len(d) * .9)] if d else 0


def build_bodies():
    out = {}; bad = 0
    global ID_CUR
    for m in META:
        id_ = m[0]; ID_CUR = id_
        r = BODIES[id_](id_)
        text = svg(id_, r)
        errs, cnt = validate(id_, text)
        w, bb = extent_warn(id_, text)
        out[id_] = text
        open('%s/bodies/%s.svg' % (OUT, id_), 'w').write(text)
        hx = m[6] or 50; hy = m[7] or 50
        print('%-14s %4d Б %2d эл  p90=%4.1f hit_r=%2d  %s %s' % (id_, len(text.encode()), cnt, p90_radius(text, hx, hy), m[8],
              ('ОШИБКА: ' + '; '.join(errs)) if errs else 'ok', ('· ' + '; '.join(w)) if w else ''))
        bad += bool(errs)
    return out, bad


def build_species():
    arr = []
    for m in META:
        id_, name, kind, tier, base, shift, hx, hy, hit, sizes = m
        arr.append({'id': id_, 'name': name, 'kind': kind, 'tier': tier, 'palettes': palettes(m), 'hx': hx, 'hy': hy,
                    'hit_r': hit, 'sizes': sizes, 'sector': 5})
    json.dump(arr, open(OUT + '/species.json', 'w'), ensure_ascii=False, indent=1)
    return arr


# ---------- контактный лист ----------
FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
FONTB = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
BGS = [('Тихая ночь', '#0B1026', '#1B2550'), ('Синтвейв', '#0A0124', '#52106E'), ('Алая тревога', '#1A0000', '#7A0A1E')]

def gradient(w, h, c0, c1):
    a, b = h2rgb(c0), h2rgb(c1)
    im = Image.new('RGB', (w, h))
    dr = ImageDraw.Draw(im)
    for y in range(h):
        t = y / max(1, h - 1)
        dr.line([(0, y), (w, y)], fill=tuple(round((a[k] + (b[k] - a[k]) * t) * 255) for k in range(3)))
    return im

def existing(id_):
    sp = [s for s in json.load(open(ASSETS + '/species.json')) if s['id'] == id_][0]
    return open('%s/bodies/%s.svg' % (ASSETS, id_)).read(), sp['palettes'][0]

def silhouette(text, pal, px):
    t = re.sub(r'<circle[^>]*fill="\{glow\}"[^>]*/>', '', text)
    for k in ('base', 'light', 'dark'): t = t.replace('{%s}' % k, '#000000')
    t = re.sub(r'fill="#(?!000000)[0-9A-Fa-f]{6}"', 'fill="#000000"', t)
    t = re.sub(r'stroke="#(?!000000)[0-9A-Fa-f]{6}"', 'stroke="#000000"', t)
    a = rsvg(t, px).getchannel('A').point(lambda v: 255 if v > 40 else 0)
    im = Image.new('RGB', (px, px), '#E8ECF8'); im.paste(Image.new('RGB', (px, px), '#000000'), (0, 0), a)
    return im

def paste(canvas, im, x, y):
    canvas.paste(im, (x, y), im)

def sheet(texts):
    f = lambda s, b=False: ImageFont.truetype(FONTB if b else FONT, s)
    PAD = 10; LAB = 190
    c160 = 3 * (160 + PAD); c80 = 3 * (80 + PAD); c60 = 3 * (60 + PAD); p2 = 80 + PAD
    CMP = 4 * 72
    W = PAD + LAB + c160 + c80 + c60 + p2 + CMP + PAD
    ROW = 160 + 30; HEAD = 70; FOOT = 330
    H = HEAD + ROW * len(META) + FOOT
    img = Image.new('RGB', (W, H), '#05070F'); dr = ImageDraw.Draw(img)
    dr.text((PAD, 8), 'Cosmo Coast — рост ×1,3, сектор 5 «Край галактики»: 11 новых видов (R-10)', font=f(20, True), fill='#F4F6FF')
    dr.text((PAD, 36), 'слева направо: 160 px · 80 px · 60 px на трёх фонах, 2-я палитра (80 px), справа — риск путаницы: новый / существующий на 60 px (цвет и силуэт)',
            font=f(13), fill='#A9B1E0')
    x0 = PAD + LAB
    heads = [(x0, c160, '160 px'), (x0 + c160, c80, '80 px'), (x0 + c160 + c80, c60, '60 px'), (x0 + c160 + c80 + c60, p2, 'палитра 2'),
             (x0 + c160 + c80 + c60 + p2, CMP, 'путается с…')]
    for x, w, t in heads: dr.text((x, HEAD - 22), t, font=f(13, True), fill='#7EE8FF')
    bgs = {}
    for px in (160, 80, 60, 40):
        bgs[px] = [gradient(px, px, c0, c1) for _, c0, c1 in BGS]
    for r, m in enumerate(META):
        id_ = m[0]; y = HEAD + r * ROW; pals = palettes(m)
        t = texts[id_]
        dr.text((PAD, y + 4), id_, font=f(14, True), fill='#FFFFFF')
        dr.text((PAD, y + 24), m[1], font=f(13), fill='#A9B1E0')
        dr.text((PAD, y + 44), '%s · %s' % (m[2], 'ТИР: ★' if m[3] == 'rare' else 'обычный'), font=f(12), fill='#FF7AD9' if m[3] == 'rare' else '#A9B1E0')
        dr.text((PAD, y + 62), 'hit_r %d · %s' % (m[8], ','.join(m[9])), font=f(12), fill='#A9B1E0')
        dr.text((PAD, y + 80), '%d Б' % len(t.encode()), font=f(12), fill='#A9B1E0')
        pal = pals[0]
        x = x0
        for px, base_x in ((160, x0), (80, x0 + c160), (60, x0 + c160 + c80)):
            for b in range(3):
                cx = base_x + b * (px + PAD)
                img.paste(bgs[px][b], (cx, y))
                paste(img, rsvg(subst(t, pal), px), cx, y)
        # палитра 2
        pal2 = pals[-1]
        cx = x0 + c160 + c80 + c60
        img.paste(bgs[80][0], (cx, y)); paste(img, rsvg(subst(t, pal2), 80), cx, y)
        if len(pals) == 1: dr.text((cx + 4, y + 84), 'одна палитра', font=f(10), fill='#A9B1E0')
        # риск путаницы: новый 60 (цвет, силуэт) + существующие 60 (цвет, силуэт)
        cmpx = x0 + c160 + c80 + c60 + p2
        items = [('новый', t, pal, id_)] + [(o, *existing(o), o) for o in CONFUSERS[id_]]
        for k, it in enumerate(items):
            lab = it[0]; txt, pl = it[1], it[2]
            cx = cmpx + k * 72
            img.paste(bgs[60][0], (cx, y)); paste(img, rsvg(subst(txt, pl), 60), cx, y)
            img.paste(silhouette(subst(txt, pl) if False else txt, pl, 60), (cx, y + 64))
            dr.text((cx, y + 126), lab if lab != 'новый' else 'НОВЫЙ', font=f(9, lab == 'новый'), fill='#FFD36B' if lab == 'новый' else '#A9B1E0')
    # низ: ряд силуэтов
    y = HEAD + ROW * len(META) + 6
    dr.text((PAD, y), 'Чёрные силуэты (маска без свечения), 80 и 60 px', font=f(14, True), fill='#7EE8FF')
    for k, m in enumerate(META):
        t = texts[m[0]]
        img.paste(silhouette(t, palettes(m)[0], 80), (PAD + k * 100, y + 26))
        img.paste(silhouette(t, palettes(m)[0], 60), (PAD + k * 100, y + 112))
        dr.text((PAD + k * 100, y + 176), m[0], font=f(9), fill='#A9B1E0')
    # ещё одна строка: все 11 вместе на одном экране в реальном размере 70 px, ночь
    y2 = y + 196
    dr.text((PAD, y2), 'Все 11 вместе, 70 px, «Тихая ночь» (как в игре, в одной сцене)', font=f(14, True), fill='#7EE8FF')
    strip = gradient(W - 2 * PAD, 76, '#0B1026', '#1B2550'); img.paste(strip, (PAD, y2 + 22))
    for k, m in enumerate(META):
        paste(img, rsvg(subst(texts[m[0]], palettes(m)[0]), 70), PAD + 10 + k * 106, y2 + 25)
    img.save(OUT + '/preview.png', optimize=True)
    print('preview.png', img.size)


if __name__ == '__main__':
    texts, bad = build_bodies()
    arr = build_species()
    print(len(arr), 'видов в species.json')
    if '--no-sheet' not in sys.argv: sheet(texts)
    sys.exit(1 if bad else 0)
