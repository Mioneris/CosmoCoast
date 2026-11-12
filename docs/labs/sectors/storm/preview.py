"""Контактный лист сектора «Штормовой фронт» → preview.png.

Запуск из корня репо: python3 docs/labs/sectors/storm/preview.py
Нужны: rsvg-convert (librsvg), Pillow и numpy. Читает черновики из своего каталога и
существующие виды из assets/ (только для сравнения), пишет только preview.png.
"""
import io, json, os, re, subprocess
import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..', '..'))
ASSETS = os.path.join(ROOT, 'assets')
THEMES = [('Тихая ночь', '#0B1026', '#1B2550'), ('Синтвейв', '#0A0124', '#52106E'), ('Алая тревога', '#1A0000', '#7A0A1E')]
SIL_BG = '#8A93B8'
# новый вид → существующие, с которыми он может путаться
RISK = {
    'planet-storm': ['planet-gas', 'planet-jungle'],
    'planet-rainbow': ['planet-gas', 'planet-ring'],
    'planet-diamond': ['star-gem', 'planet-glass'],
    'star-thunder': ['star-yellow', 'star-spiky'],
    'comet-ion': ['comet-wide', 'comet-spiral'],
    'meteor-hail': ['comet-ice', 'ast-ice'],
    'ast-charged': ['ast-rock', 'ast-iron'],
    'anom-ball': ['anom-water', 'anom-eye'],
    'anom-cyclone': ['anom-wormhole', 'comet-spiral'],
    'junk-sonde': ['junk-probe', 'junk-satellite'],
}
# туманности: существующие сектора и черновики content-v2 (для сверки, что не путаются)
NEBULAE = [('2 Туманность', '#7A5CFF', '#2FD6C4'), ('3 Пояс гигантов', '#FF8A4D', '#FFC46B'), ('4 Горячий рукав', '#FF4D8D', '#FF9A3D'),
           ('5 Край галактики', '#4D6BFF', '#E8F0FF'), ('nursery', '#3DDC97', '#FFCF5C'), ('ruins', '#D9B98A', '#3B3FA8'),
           ('harbor', '#8FA3C8', '#FFB45C'), ('gardens', '#FF8F7A', '#8FD16B'),
           ('storm: штаб', '#5A8CA8', '#F2F07A'), ('storm: «Стиль»', '#4A9CC4', '#F2F07A')]


def font(size, bold=False):
    return ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans%s.ttf' % ('-Bold' if bold else ''), size)


def rgb(h):
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))


def raster(svg, px):
    out = subprocess.run(['rsvg-convert', '-w', str(px), '-h', str(px)], input=svg.encode(), capture_output=True, check=True).stdout
    return Image.open(io.BytesIO(out)).convert('RGBA')


def body(svg, pal, px):
    for k, v in pal.items():
        svg = svg.replace('{%s}' % k, v)
    return raster(svg, px)


def silhouette(svg, pal, px):
    # силуэт без двух кругов свечения (как закрытая карточка: форма тела)
    svg = re.sub(r'(<svg[^>]*>)<circle[^>]*/><circle[^>]*/>', r'\1', svg, count=1)
    im = body(svg, pal, px)
    a = im.getchannel('A').point(lambda v: 255 if v > 60 else 0)
    black = Image.new('RGBA', im.size, (0, 0, 0, 255))
    black.putalpha(a)
    return black


def gradient(w, h, top, bot):
    t, b = rgb(top), rgb(bot)
    im = Image.new('RGB', (w, h))
    d = ImageDraw.Draw(im)
    for y in range(h):
        k = y / max(h - 1, 1)
        d.line([(0, y), (w, y)], fill=tuple(round(t[i] + (b[i] - t[i]) * k) for i in range(3)))
    return im


def nebula(w, h, c1, c2, alpha=.25):
    """Тема «Тихая ночь» + 2 мягких пятна ADD: c1 внизу слева, c2 вверху справа."""
    im = np.asarray(gradient(w, h, THEMES[0][1], THEMES[0][2]), dtype=float)
    yy, xx = np.mgrid[0:h, 0:w]
    r = max(w, h) * .55
    for col, (cx, cy) in ((c1, (.22, .78)), (c2, (.8, .22))):
        d = np.hypot(xx - cx * w, yy - cy * h) / r
        k = np.clip(1 - d, 0, 1) ** 1.5 * alpha
        im = im + k[..., None] * np.array(rgb(col), dtype=float)
    return Image.fromarray(np.clip(im, 0, 255).astype('uint8'))


def lum(h):
    v = [c / 255 for c in rgb(h)]
    v = [c / 12.92 if c <= .03928 else ((c + .055) / 1.055) ** 2.4 for c in v]
    return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]


def contrast(a, b):
    la, lb = sorted((lum(a), lum(b)), reverse=True)
    return (la + .05) / (lb + .05)


def main():
    species = json.load(open(os.path.join(HERE, 'species.json')))
    old = {s['id']: s for s in json.load(open(os.path.join(ASSETS, 'species.json')))}
    new_svg = {s['id']: open(os.path.join(HERE, 'bodies', s['id'] + '.svg')).read() for s in species}
    old_svg = lambda i: open(os.path.join(ASSETS, 'bodies', i + '.svg')).read()

    ROW, TOP, LEFT = 176, 70, 200
    TW = 160 + 80 + 60 + 40           # ширина блока темы
    SILX = LEFT + 3 * TW + 10
    RISKX = SILX + 240
    W = RISKX + 2 * 250 + 20
    H = TOP + ROW * len(species) + 640
    sheet = Image.new('RGB', (W, H), '#10142C')
    d = ImageDraw.Draw(sheet)
    d.text((16, 14), 'Cosmo Coast · сектор «Штормовой фронт» (storm) · черновики · 160 / 80 / 60 px', font=font(22, True), fill='#F4F6FF')
    for t, (name, top, bot) in enumerate(THEMES):
        x = LEFT + t * TW
        sheet.paste(gradient(TW - 10, ROW * len(species), top, bot), (x, TOP))
        d.text((x + 6, TOP - 22), f'{name} · палитра {t % 2 + 1}', font=font(14), fill='#A9B1E0')
    d.rectangle([SILX, TOP, SILX + 230, TOP + ROW * len(species)], fill=SIL_BG)
    d.text((SILX + 6, TOP - 22), 'силуэты 160 / 60', font=font(14), fill='#A9B1E0')
    d.text((RISKX + 6, TOP - 22), 'с чем может путаться: 60 px + силуэт 60', font=font(14), fill='#A9B1E0')

    for r, s in enumerate(species):
        y = TOP + r * ROW
        svg, pals = new_svg[s['id']], s['palettes']
        star = ' ★' if s['tier'] == 'rare' else ''
        d.text((12, y + 56), s['name'] + star, font=font(14, True), fill='#F4F6FF')
        d.text((12, y + 78), s['id'], font=font(13), fill='#A9B1E0')
        d.text((12, y + 96), f"{s['kind']} · hit_r {s['hit_r']} · {'/'.join(s['sizes'])}", font=font(12), fill='#7E86B8')
        for t in range(3):
            pal = pals[t % len(pals)]
            x = LEFT + t * TW + 4
            for px in (160, 80, 60):
                im = body(svg, pal, px)
                sheet.paste(im, (x, y + (ROW - px) // 2), im)
                x += px + 8
        im = silhouette(svg, pals[0], 160)
        sheet.paste(im, (SILX + 4, y + 8), im)
        im = silhouette(svg, pals[0], 60)
        sheet.paste(im, (SILX + 166, y + 58), im)
        for k, oid in enumerate(RISK[s['id']]):
            x = RISKX + k * 250
            sheet.paste(gradient(240, ROW - 6, THEMES[0][1], THEMES[0][2]), (x, y + 3))
            d.rectangle([x + 130, y + 3, x + 239, y + ROW - 4], fill=SIL_BG)
            osvg, opal = old_svg(oid), old[oid]['palettes'][0]
            for j, (sv, pl) in enumerate(((svg, pals[0]), (osvg, opal))):
                im = body(sv, pl, 60)
                sheet.paste(im, (x + 4 + j * 62, y + 40), im)
                im = silhouette(sv, pl, 60)
                sheet.paste(im, (x + 132 + j * 54, y + 40), im)
            d.text((x + 6, y + 110), 'новый | ' + oid, font=font(12), fill='#CFE0FF')

    # ---- эмблема, сцена карты, туманности
    y0 = TOP + ROW * len(species) + 30
    d.text((16, y0), 'Эмблема 24 px (чип HUD) и 88 px (плашка карты) на #1B1F4A; сцена карты 160 px на тумане #1A1F3D и на «Тихой ночи»',
           font=font(15, True), fill='#F4F6FF')
    emb = open(os.path.join(HERE, 'emblem.svg')).read()
    reg = open(os.path.join(HERE, 'region.svg')).read()
    d.rectangle([16, y0 + 30, 16 + 330, y0 + 210], fill='#1B1F4A')
    x = 30
    for src, px in ((emb, 24), (emb, 88)):
        im = raster(src, px)
        sheet.paste(im, (x, y0 + 120 - px // 2), im)
        x += px + 20
    for k in (3, 4):  # рядом существующие эмблемы в 24 px — для сверки читаемости
        im = raster(open(os.path.join(ASSETS, 'emblems', f'sector-{k}.svg')).read(), 24)
        sheet.paste(im, (x, y0 + 108), im)
        x += 34
    d.text((30, y0 + 186), 'storm 24 · storm 88 · sector-3, sector-4 (24)', font=font(12), fill='#A9B1E0')
    d.rectangle([370, y0 + 30, 370 + 200, y0 + 210], fill='#1A1F3D')
    sheet.paste(gradient(200, 180, THEMES[0][1], THEMES[0][2]), (580, y0 + 30))
    for x, px in ((390, 160), (600, 160)):
        im = raster(reg, px)
        sheet.paste(im, (x, y0 + 40), im)
    im = raster(open(os.path.join(ASSETS, 'map', 'region-3.svg')).read(), 160)
    d.rectangle([790, y0 + 30, 790 + 200, y0 + 210], fill='#1A1F3D')
    sheet.paste(im, (810, y0 + 40), im)
    d.text((796, y0 + 192), 'region-3 (для сверки)', font=font(12), fill='#A9B1E0')
    im = raster(reg, 80)
    sheet.paste(im, (1010, y0 + 80), im)
    d.text((1010, y0 + 192), 'сцена 80 px', font=font(12), fill='#A9B1E0')

    y1 = y0 + 240
    d.text((16, y1), 'Туманности (тема «Тихая ночь», 2 пятна ADD α .25): существующие, черновики content-v2, два варианта storm', font=font(15, True), fill='#F4F6FF')
    for k, (name, c1, c2) in enumerate(NEBULAE):
        x = 16 + k * 150
        sheet.paste(nebula(140, 110, c1, c2), (x, y1 + 30))
        d.text((x + 2, y1 + 144), name, font=font(12), fill='#CFE0FF')
        d.text((x + 2, y1 + 160), f'{c1} {c2}', font=font(10), fill='#7E86B8')
    y2 = y1 + 186
    d.text((16, y2), 'Тела сектора на его туманности (вариант «Стиля»), 80 px', font=font(15, True), fill='#F4F6FF')
    for k, half in enumerate((species[:5], species[5:])):
        panel = nebula(540, 150, '#4A9CC4', '#F2F07A')
        sheet.paste(panel, (16 + k * 556, y2 + 26))
        for j, sp in enumerate(half):
            im = body(new_svg[sp['id']], sp['palettes'][0], 80)
            sheet.paste(im, (36 + k * 556 + j * 102, y2 + 61), im)
    sheet.crop((0, 0, W, y2 + 184)).save(os.path.join(HERE, 'preview.png'), optimize=True)

    # ---- контраст base против верха и низа всех 6 тем (порог 3:1, красная зона < 2,5 — docs/STYLE.md)
    six = [('Тихая ночь', '#0B1026', '#1B2550'), ('Закат', '#231446', '#8A3A62'), ('Аврора', '#04141F', '#0E5A5A'),
           ('Лиловый дым', '#14082E', '#5B2A91'), ('Синтвейв', '#0A0124', '#52106E'), ('Алая тревога', '#1A0000', '#7A0A1E')]
    print('Контраст base ниже 3:1:')
    for s in species:
        for p, pal in enumerate(s['palettes']):
            for name, top, bot in six:
                c = min(contrast(pal['base'], top), contrast(pal['base'], bot))
                if c < 3:
                    print(f"  {s['id']} палитра {p + 1} · {name}: {c:.2f}")


if __name__ == '__main__':
    main()
