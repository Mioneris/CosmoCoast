"""Контактный лист сектора «Звёздные ясли» → preview.png.

Запуск из корня репо (после draw.py): python3 docs/labs/sectors/nursery/preview.py
Нужны rsvg-convert, Pillow, numpy. Пишет только preview.png в этом каталоге.
"""
import os, json, subprocess, tempfile
import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..', '..', '..', '..'))
TMP = tempfile.mkdtemp(prefix='nursery-')
NEW = json.load(open(os.path.join(HERE, 'species.json')))
OLD = {s['id']: s for s in json.load(open(os.path.join(ROOT, 'assets', 'species.json')))}
FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
F = ImageFont.truetype(FONT, 15) if os.path.exists(FONT) else ImageFont.load_default()
FB = ImageFont.truetype(FONT.replace('Sans.ttf', 'Sans-Bold.ttf'), 22) if os.path.exists(FONT) else F

THEMES = [('Тихая ночь', '#0B1026', '#1B2550'), ('Синтвейв', '#0A0124', '#52106E'), ('Алая тревога', '#1A0000', '#7A0A1E')]
NEB = ('#3DDC97', '#FFCF5C')
FOG = '#1A1F3D'
# рискованная пара: новый вид → существующие, с которыми может путаться
RISK = [('star-cluster', ['ast-swarm', 'star-binary']), ('planet-cloud', ['planet-gas', 'anom-water']),
        ('anom-jelly', ['anom-water', 'ship-ufo']), ('planet-amber', ['planet-glass', 'planet-desert']),
        ('ast-dust', ['ast-rock', 'ast-swarm']), ('star-flare', ['star-red', 'star-orange']),
        ('planet-proto', ['planet-lava', 'planet-rock']), ('comet-petal', ['comet-fire', 'comet-wide']),
        ('star-cocoon', ['star-orange', 'star-yellow']), ('junk-greenhouse', ['junk-capsule', 'junk-probe']),
        ('planet-aurora', ['planet-ring', 'planet-ocean']), ('anom-pillar', ['star-binary', 'comet-ghost'])]


def hexrgb(h): h = h.lstrip('#'); return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))

def render(text, px):
    out = os.path.join(TMP, 'r.png')
    subprocess.run(['rsvg-convert', '-w', str(px), '-h', str(px), '-o', out], input=text.encode(), check=True)
    return Image.open(out).convert('RGBA')

def body(id_, px, k=0, sil=False):
    if id_ in OLD: sp, t = OLD[id_], open(os.path.join(ROOT, 'assets', 'bodies', id_ + '.svg')).read()
    else: sp, t = next(s for s in NEW if s['id'] == id_), open(os.path.join(HERE, 'bodies', id_ + '.svg')).read()
    p = dict(sp['palettes'][min(k, len(sp['palettes']) - 1)])
    if sil: p['glow'] = 'none'
    for kk, v in p.items(): t = t.replace('{%s}' % kk, v)
    im = render(t, px)
    if sil:  # как код строит силуэт закрытой карточки: маска альфы ≥ 90 → чёрный
        a = np.array(im)[:, :, 3]; o = np.zeros(a.shape + (4,), np.uint8); o[a >= 90] = (0, 0, 0, 255)
        im = Image.fromarray(o)
    return im

def grad(w, h, top, bot, neb=False):
    t, b = np.array(hexrgb(top), float), np.array(hexrgb(bot), float)
    y = np.linspace(0, 1, h)[:, None, None]
    a = np.repeat(t + (b - t) * y, w, axis=1)
    if neb:  # 2 пятна nebula-blob (≈.43 белого в центре) × α .25, ADD
        yy, xx = np.mgrid[0:h, 0:w]
        for (cx, cy), col in zip(((w * .22, h * .78), (w * .78, h * .25)), NEB):
            r = np.hypot(xx - cx, yy - cy) / (min(w, h) * .55)
            k = np.clip(.43 * (1 - r), 0, None) * .25
            a += k[:, :, None] * np.array(hexrgb(col), float)
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).convert('RGBA')

def text(dr, xy, s, f=F, fill='#F4F6FF'): dr.text(xy, s, font=f, fill=fill)


W = 12 * 172 + 40
blocks = []

# 1. каждый вид на 160 / 80 / 60, три темы + тема с туманностью сектора
for name, top, bot in THEMES + [('Тихая ночь + туманность сектора', '#0B1026', '#1B2550')]:
    neb = 'туманность' in name
    for k in ((0, 1) if not neb else (0,)):
        h = 340
        im = grad(W, h, top, bot, neb); dr = ImageDraw.Draw(im)
        text(dr, (20, 8), '%s — палитра %d' % (name, k + 1), FB)
        for i, sp in enumerate(NEW):
            x = 20 + i * 172
            b = body(sp['id'], 160, k); im.alpha_composite(b, (x, 40))
            im.alpha_composite(body(sp['id'], 80, k), (x, 210)); im.alpha_composite(body(sp['id'], 60, k), (x + 90, 220))
            text(dr, (x, 296), sp['id'] + (' ★' if sp['tier'] == 'rare' else ''), F, '#F4F6FF')
            text(dr, (x, 315), sp['name'], F, '#A9B1E0')
        blocks.append(im)

# 2. силуэты (как закрытая карточка) на 80 и 60
im = Image.new('RGBA', (W, 200), '#C9CEE6'); dr = ImageDraw.Draw(im)
text(dr, (20, 8), 'Силуэты закрытых карточек (альфа ≥ 90), 80 и 60 px', FB, '#0B1026')
for i, sp in enumerate(NEW):
    x = 20 + i * 172
    im.alpha_composite(body(sp['id'], 80, sil=True), (x, 50)); im.alpha_composite(body(sp['id'], 60, sil=True), (x + 90, 60))
    text(dr, (x, 150), sp['id'], F, '#0B1026')
blocks.append(im)

# 3. рискованные пары на 60 px: цвет («Тихая ночь») и силуэт; новый — первым, в рамке
cols = 4; cw = (W - 40) // cols; rh = 110
im = grad(W, 50 + rh * ((len(RISK) + cols - 1) // cols), '#0B1026', '#1B2550'); dr = ImageDraw.Draw(im)
text(dr, (20, 8), 'Риски путаницы на 60 px: новый (в рамке) → существующие; цвет и силуэт', FB)
for j, (nid, olds) in enumerate(RISK):
    x0, y0 = 20 + (j % cols) * cw, 46 + (j // cols) * rh
    dr.rounded_rectangle((x0 - 4, y0 - 2, x0 + 64, y0 + 62), 8, outline='#7EE8FF', width=2)
    xx = x0
    for id_ in [nid] + olds:
        im.alpha_composite(body(id_, 60), (xx, y0))
        xx += 66
    xx += 10
    for id_ in [nid] + olds:
        s = body(id_, 60, sil=True)
        bg = Image.new('RGBA', (60, 60), '#C9CEE6'); bg.alpha_composite(s); im.alpha_composite(bg, (xx, y0)); xx += 64
    text(dr, (x0, y0 + 66), nid + ' → ' + ', '.join(olds), F, '#A9B1E0')
blocks.append(im)

# 4. эмблема 24 и 88 (рядом существующие 1–5) и сцена карты 160 на тумане
im = Image.new('RGBA', (W, 300), FOG); dr = ImageDraw.Draw(im)
text(dr, (20, 8), 'Эмблема 88 и 24 px (справа — эмблемы секторов 1–5), сцена карты 160 px на тумане ' + FOG, FB)
em = open(os.path.join(HERE, 'emblem.svg')).read()
im.alpha_composite(render(em, 88), (20, 50)); im.alpha_composite(render(em, 24), (124, 82))
text(dr, (20, 150), 'nursery', F)
x = 180
for k in range(1, 6):
    t = open(os.path.join(ROOT, 'assets', 'emblems', 'sector-%d.svg' % k)).read()
    im.alpha_composite(render(t, 88), (x, 50)); im.alpha_composite(render(t, 24), (x + 32, 150)); text(dr, (x, 185), 'sector-%d' % k, F, '#A9B1E0'); x += 100
reg = open(os.path.join(HERE, 'region.svg')).read()
x += 30
im.alpha_composite(render(reg, 160), (x, 50)); text(dr, (x, 220), 'region (nursery)', F)
x += 190
for k in (2, 3):
    t = open(os.path.join(ROOT, 'assets', 'map', 'region-%d.svg' % k)).read()
    im.alpha_composite(render(t, 160), (x, 50)); text(dr, (x, 220), 'region-%d' % k, F, '#A9B1E0'); x += 180
blocks.append(im)

H = sum(b.height for b in blocks) + 10 * len(blocks)
sheet = Image.new('RGB', (W, H), '#05060F'); y = 0
for b in blocks: sheet.paste(b.convert('RGB'), (0, y)); y += b.height + 10
out = os.path.join(HERE, 'preview.png')
sheet.save(out, optimize=True)
print(out, sheet.size, os.path.getsize(out), 'B')
