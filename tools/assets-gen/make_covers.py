"""Обложки Cosmo Coast для Playgama (запрос «Рисованию» №5).

Собирает три PNG из готовых SVG игры: assets/store/cover-square.png (800×800),
cover-portrait.png (1080×1920), cover-landscape.png (1920×1080).
Пишет только в assets/store (или в $COSMO_ASSETS_OUT/store), в generate.py не входит.

Нужны: python3, fontTools + brotli (читать woff2), rsvg-convert.
Шрифт: Nunito 800 из node_modules/@fontsource/nunito (OFL-1.1), путь можно задать $COSMO_FONT.
Название переводится в контуры, поэтому системный шрифт не участвует.

    python3 tools/assets-gen/make_covers.py
"""
import json
import math
import os
import random
import re
import subprocess
import sys

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(os.environ.get('COSMO_ASSETS_OUT') or os.path.join(ROOT, 'assets'), 'store')
FONT = os.environ.get('COSMO_FONT') or os.path.join(ROOT, 'node_modules/@fontsource/nunito/files/nunito-latin-800-normal.woff2')
TITLE = 'Cosmo Coast'
INK, DK = '#F4F6FF', '#05060F'

THEME = next(t for t in json.load(open(os.path.join(ROOT, 'themes.json')))['themes'] if t['id'] == 'quiet-night')
SECTOR2 = next(s for s in json.load(open(os.path.join(ROOT, 'config.json')))['sectors'] if s['id'] == 2)['nebula']
SPECIES = {s['id']: s for s in json.load(open(os.path.join(ROOT, 'assets/species.json')))}


def asset(rel):
    return open(os.path.join(ROOT, 'assets', rel), encoding='utf-8').read()


def inner(svg):
    return re.sub(r'^<svg[^>]*>|</svg>\s*$', '', svg.strip())


def place(svg, cx, cy, size, a=None, rot=0):
    """Вложить SVG 100×100 в точку (cx, cy) размером size px."""
    op = '' if a is None else ' opacity="%.2f"' % a
    tr = '' if not rot else ' transform="rotate(%.1f %.1f %.1f)"' % (rot, cx, cy)
    return ('<g%s%s><svg x="%.1f" y="%.1f" width="%.1f" height="%.1f" viewBox="0 0 100 100" '
            'stroke-linecap="round" stroke-linejoin="round">%s</svg></g>') % (op, tr, cx - size / 2, cy - size / 2, size, size, inner(svg))


def body(id_, cx, cy, size, pal=0):
    svg = asset('bodies/%s.svg' % id_)
    for k, v in SPECIES[id_]['palettes'][pal].items():
        svg = svg.replace('{%s}' % k, v)
    return place(svg, cx, cy, size)


class Title:
    def __init__(self, path):
        f = TTFont(path)
        self.gs, self.cmap, self.hmtx = f.getGlyphSet(), f.getBestCmap(), f['hmtx']
        self.upm, self.cap = f['head'].unitsPerEm, f['OS/2'].sCapHeight

    def width(self, text):
        return sum(self.hmtx[self.cmap[ord(c)]][0] for c in text)

    def path(self, text, cx, cy, w):
        """Строка шириной w px, центр по ширине cx, середина заглавных на cy."""
        k = w / self.width(text)
        pen = SVGPathPen(self.gs)
        x = 0
        for c in text:
            name = self.cmap[ord(c)]
            self.gs[name].draw(TransformPen(pen, (k, 0, 0, -k, cx - w / 2 + x * k, cy + self.cap * k / 2)))
            x += self.hmtx[name][0]
        return pen.getCommands(), self.cap * k


def background(W, H, rng):
    s = ['<defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="%s"/><stop offset="1" stop-color="%s"/></linearGradient>'
         % (THEME['top'], THEME['bottom'])]
    blobs = [(0.22, 0.78, SECTOR2['colors'][0]), (0.78, 0.24, SECTOR2['colors'][1])]
    for i, (_, _, col) in enumerate(blobs):
        s.append('<radialGradient id="n%d"><stop offset="0" stop-color="%s" stop-opacity="%.2f"/><stop offset="1" stop-color="%s" stop-opacity="0"/></radialGradient>'
                 % (i, col, SECTOR2['alphaMax'], col))
    s.append('<radialGradient id="tg"><stop offset="0" stop-color="%s" stop-opacity=".35"/><stop offset="1" stop-color="%s" stop-opacity="0"/></radialGradient></defs>'
             % (THEME['glow'], THEME['glow']))
    s.append('<rect width="%d" height="%d" fill="url(#bg)"/>' % (W, H))
    R = 0.6 * max(W, H)
    for i, (x, y, _) in enumerate(blobs):
        s.append('<circle cx="%.0f" cy="%.0f" r="%.0f" fill="url(#n%d)"/>' % (x * W, y * H, R, i))
    u = min(W, H) / 800
    for _ in range(int(W * H / 2600)):
        s.append('<circle cx="%.1f" cy="%.1f" r="%.1f" fill="%s" opacity="%.2f"/>'
                 % (rng.uniform(0, W), rng.uniform(0, H), rng.uniform(0.8, 2.2) * u, THEME['particles'], rng.uniform(0.25, 0.8)))
    star = asset('bg/star-spark.svg')
    for _ in range(int(W * H / 90000)):
        s.append(place(star, rng.uniform(0, W), rng.uniform(0, H), rng.uniform(14, 26) * u, rng.uniform(0.5, 0.9)))
    return s


def burst(cx, cy, size, rng, n):
    """Каменный мир в момент первого тапа: свечение темы, две волны ring-shock, частицы."""
    disc = size * 0.26
    s = ['<circle cx="%.0f" cy="%.0f" r="%.0f" fill="url(#tg)"/>' % (cx, cy, disc * 3)]
    ring = asset('fx/ring-shock.svg')
    s.append(place(ring, cx, cy, disc * 3.5, 0.45))
    s.append(place(ring, cx, cy, disc * 4.6, 0.18))
    s.append(body('planet-rock', cx, cy, size))
    fx = [(asset('fx/spark.svg'), 0.09, 0.9), (asset('fx/dust.svg'), 0.1, 1), (asset('fx/sparkle4.svg'), 0.13, 0.95), (asset('fx/dot.svg'), 0.04, 0.7)]
    for i in range(n):
        svg, k, a = fx[i % len(fx)]
        ang = rng.uniform(0, 2 * math.pi)
        r = disc * rng.uniform(1.25, 2.1)
        sz = size * k * rng.uniform(0.6, 1.2)
        rot = math.degrees(ang) + 90 if svg is fx[0][0] else rng.uniform(-20, 20)
        s.append(place(svg, cx + r * math.cos(ang), cy + r * math.sin(ang), sz, a * rng.uniform(0.75, 1), rot))
    return s


def title(T, cx, cy, w):
    d, cap = T.path(TITLE, cx, cy, w)
    off = cap * 0.07
    return ['<path d="%s" fill="%s" opacity=".55" transform="translate(0 %.1f)"/>' % (d, DK, off), '<path d="%s" fill="%s"/>' % (d, INK)]


def cover(name, W, H, parts):
    svg = '<svg xmlns="http://www.w3.org/2000/svg" width="%d" height="%d" viewBox="0 0 %d %d">%s</svg>' % (W, H, W, H, ''.join(parts))
    os.makedirs(OUT, exist_ok=True)
    png = os.path.join(OUT, 'cover-%s.png' % name)
    subprocess.run(['rsvg-convert', '-w', str(W), '-h', str(H), '-o', png], input=svg.encode(), check=True)
    print('%s  %d×%d  %d Б' % (os.path.relpath(png, ROOT), W, H, os.path.getsize(png)))


def main():
    if not os.path.exists(FONT):
        sys.exit('Нет шрифта %s: сделайте npm ci или задайте COSMO_FONT' % FONT)
    T = Title(FONT)

    rng = random.Random(5)
    cover('square', 800, 800, background(800, 800, rng)
          + [body('comet-fire', 165, 185, 200), body('planet-ring', 640, 205, 170)]
          + burst(400, 355, 400, rng, 22) + title(T, 400, 640, 540))

    rng = random.Random(7)
    cover('portrait', 1080, 1920, background(1080, 1920, rng)
          + [body('comet-ice', 255, 330, 300), body('planet-ring', 830, 360, 250), body('planet-gas', 250, 1630, 280), body('comet-fire', 840, 1600, 260)]
          + burst(540, 760, 640, rng, 26) + title(T, 540, 1300, 740))

    rng = random.Random(11)
    cover('landscape', 1920, 1080, background(1920, 1080, rng)
          + [body('comet-fire', 1700, 220, 280), body('planet-ring', 520, 850, 220), body('planet-gas', 960, 175, 200)]
          + burst(1390, 560, 580, rng, 26) + title(T, 600, 540, 700))


if __name__ == '__main__':
    main()
