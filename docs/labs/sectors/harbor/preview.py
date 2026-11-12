"""Сектор «Тихая гавань»: контактный лист preview.png.

Запуск: python3 docs/labs/sectors/harbor/preview.py   (нужен rsvg-convert)
Читает bodies/, species.json, emblem.svg, region.svg рядом с собой и существующие
тела из assets/ (только для сравнения). Пишет preview.png рядом.
"""
import json
import os
import re
import subprocess
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..', '..'))
THEMES = [('Тихая ночь', '#0B1026', '#1B2550'), ('Синтвейв', '#0A0124', '#52106E'), ('Алая тревога', '#1A0000', '#7A0A1E')]
FONT = 'font-family="DejaVu Sans,sans-serif"'
# рискованный вид -> существующие виды, с которыми он может путаться
RISKS = [
    ('junk-module', ['junk-stage', 'junk-capsule']),
    ('junk-dock', ['anom-wormhole', 'planet-ring']),
    ('junk-station', ['planet-ring', 'junk-satellite']),
    ('ast-moored', ['ast-rock', 'junk-probe']),
    ('planet-rogue', ['planet-dead', 'blackhole']),
    ('planet-twin', ['planet-jungle', 'planet-ocean']),
    ('planet-dusk', ['planet-desert', 'planet-ice']),
    ('junk-panel', ['junk-satellite']),
    ('junk-buoy', ['junk-capsule']),
    ('junk-container', ['junk-stage']),
]

NEW = json.load(open(os.path.join(HERE, 'species.json')))
OLD = json.load(open(os.path.join(ROOT, 'assets', 'species.json')))
BY_ID = {s['id']: s for s in OLD + NEW}
NEW_IDS = [s['id'] for s in NEW]


def raw(sid):
    d = os.path.join(HERE, 'bodies') if sid in NEW_IDS else os.path.join(ROOT, 'assets', 'bodies')
    return open(os.path.join(d, sid + '.svg')).read()


def inner(svg):
    return re.sub(r'^<svg[^>]*>', '', svg).replace('</svg>', '')


def body(sid, x, y, size, pal=0, sil=False):
    t = raw(sid)
    p = BY_ID[sid]['palettes']
    p = p[min(pal, len(p) - 1)]
    for k, v in p.items():
        t = t.replace('{' + k + '}', v)
    t = inner(t)
    if sil:
        # силуэт: без свечения, теней и ореолов (α ≤ .35), всё остальное чёрным
        t = re.sub(r'<(circle|path|polygon|ellipse|rect)\b[^>]*opacity="(0?\.[0-3]\d?|0?\.12)"[^>]*/>',
                   lambda m: '' if float(m.group(2)) <= .35 else m.group(0), t)
        t = re.sub(r'opacity="[^"]*"', '', t)
        t = re.sub(r'(fill|stroke)="#[0-9A-Fa-f]{6}"', r'\1="#000000"', t)
    # уникальные id клипов на экземпляр
    uid = f'{abs(hash((sid, x, y, size, pal, sil))) % 10 ** 8}'
    t = re.sub(r'(id="|url\(#)(c-[a-z-]+)', lambda m: m.group(1) + m.group(2) + '-' + uid, t)
    return (f'<svg x="{x}" y="{y}" width="{size}" height="{size}" viewBox="0 0 100 100" '
            f'stroke-linecap="round" stroke-linejoin="round">{t}</svg>')


def label(x, y, text, size=13, col='#A9B1E0', anchor='middle', weight='400'):
    return f'<text x="{x}" y="{y}" {FONT} font-size="{size}" font-weight="{weight}" fill="{col}" text-anchor="{anchor}">{text}</text>'


def build():
    W = 1800
    col_w = 172
    x0 = 70
    out, defs, y = [], [], 20
    out.append(label(20, y + 22, 'Cosmo Coast · сектор «Тихая гавань» (harbor) · черновик, docs/labs/sectors/harbor', 22, '#F4F6FF', 'start', '700'))
    y += 50
    # 1. три темы × 160 / 80 / 60
    for ti, (name, top, bot) in enumerate(THEMES):
        h = 28 + 168 + 92 + 72 + 26
        defs.append(f'<linearGradient id="bg{ti}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{top}"/><stop offset="1" stop-color="{bot}"/></linearGradient>')
        out.append(f'<rect x="10" y="{y}" width="{W - 20}" height="{h}" rx="16" fill="url(#bg{ti})"/>')
        out.append(label(24, y + 22, f'{name} {top}→{bot} · 160 (палитра 1) · 80 (палитра 2, где есть) · 60 (палитра 1)', 14, '#F4F6FF', 'start'))
        for i, sid in enumerate(NEW_IDS):
            cx = x0 + i * col_w + col_w / 2
            out.append(body(sid, cx - 80, y + 30, 160, 0))
            out.append(body(sid, cx - 40, y + 30 + 168, 80, 1))
            out.append(body(sid, cx - 30, y + 30 + 168 + 92, 60, 0))
            star = ' ★' if BY_ID[sid]['tier'] == 'rare' else ''
            out.append(label(cx, y + h - 8, sid + star, 12, '#F4F6FF'))
        y += h + 12
    # 2. чёрные силуэты
    h = 28 + 90 + 70 + 12
    out.append(f'<rect x="10" y="{y}" width="{W - 20}" height="{h}" rx="16" fill="#E6E9FF"/>')
    out.append(label(24, y + 22, 'Силуэты · 80 и 60 px', 14, '#161B3F', 'start'))
    for i, sid in enumerate(NEW_IDS):
        cx = x0 + i * col_w + col_w / 2
        out.append(body(sid, cx - 40, y + 28, 80, 0, True))
        out.append(body(sid, cx - 30, y + 28 + 88, 60, 0, True))
    y += h + 12
    # 3. риски путаницы: новый вид и существующие рядом, 60 px, три темы + силуэт
    rows = (len(RISKS) + 1) // 2
    rh = 96
    h = 30 + rows * rh + 8
    out.append(f'<rect x="10" y="{y}" width="{W - 20}" height="{h}" rx="16" fill="#12163A"/>')
    out.append(label(24, y + 22, 'Риски путаницы · 60 px · слева новый вид, правее существующие · фоны: ночь / синтвейв / алая / силуэт', 14, '#F4F6FF', 'start'))
    for k, (sid, others) in enumerate(RISKS):
        gx = 24 + (k % 2) * 890
        gy = y + 34 + (k // 2) * rh
        ids = [sid] + others
        for bi, (bname, top, bot) in enumerate(THEMES + [('sil', '#E6E9FF', '#E6E9FF')]):
            bw = 8 + len(ids) * 66
            bx = gx + bi * 216
            out.append(f'<rect x="{bx}" y="{gy}" width="{bw}" height="68" rx="10" fill="{bot if bname != "sil" else top}"/>')
            if bname != 'sil':
                out.append(f'<rect x="{bx}" y="{gy}" width="{bw}" height="34" rx="10" fill="{top}" opacity=".7"/>')
            for j, oid in enumerate(ids):
                out.append(body(oid, bx + 6 + j * 66, gy + 4, 60, 0, bname == 'sil'))
        out.append(label(gx, gy + 84, sid + '  против  ' + ', '.join(others), 12, '#A9B1E0', 'start'))
    y += h + 12
    # 4. эмблема, сцена карты, туманность
    h = 250
    out.append(f'<rect x="10" y="{y}" width="{W - 20}" height="{h}" rx="16" fill="#1A1F3D"/>')
    out.append(label(24, y + 22, 'Эмблема 24 и 88 px (рядом sector-3 и sector-5) · сцена карты 160 px на тумане #1A1F3D (рядом region-3) · туманность #8FA3C8 + #FFB45C', 14, '#F4F6FF', 'start'))
    emb = inner(open(os.path.join(HERE, 'emblem.svg')).read())
    reg = inner(open(os.path.join(HERE, 'region.svg')).read())

    def box(t, x, yy, s):
        return f'<svg x="{x}" y="{yy}" width="{s}" height="{s}" viewBox="0 0 100 100" stroke-linecap="round" stroke-linejoin="round">{t}</svg>'

    ex = 30
    out.append(f'<rect x="{ex}" y="{y + 40}" width="330" height="132" rx="28" fill="#1B1F4A" stroke="#FFFFFF" stroke-opacity=".25" stroke-width="3"/>')
    out.append(box(emb, ex + 20, y + 62, 88))
    for n, dx in ((3, 122), (5, 222)):
        out.append(box(inner(open(os.path.join(ROOT, 'assets', 'emblems', f'sector-{n}.svg')).read()), ex + dx, y + 62, 88))
    out.append(f'<rect x="{ex}" y="{y + 190}" width="330" height="44" rx="22" fill="#0B1026"/>')
    out.append(box(emb, ex + 20, y + 200, 24))
    for n, dx in ((1, 60), (2, 100), (3, 140), (4, 180), (5, 220)):
        out.append(box(inner(open(os.path.join(ROOT, 'assets', 'emblems', f'sector-{n}.svg')).read()), ex + dx, y + 200, 24))
    out.append(label(ex + 290, y + 217, '24 px', 12))
    out.append(box(reg, 400, y + 50, 160))
    out.append(box(inner(open(os.path.join(ROOT, 'assets', 'map', 'region-3.svg')).read()), 580, y + 50, 160))
    out.append(box(reg, 760, y + 90, 80))
    out.append(label(480, y + 232, 'region.svg 160'))
    out.append(label(660, y + 232, 'region-3 (сравнение)'))
    out.append(label(800, y + 232, '80 px'))
    # туманность: два пятна поверх «Тихой ночи», тела 80 px сверху
    nx, nw, nh = 880, 900, 200
    defs.append(f'<clipPath id="nebclip"><rect x="{nx}" y="{y + 36}" width="{nw}" height="{nh}" rx="14"/></clipPath>')
    for nm, colr in (('nb1', '#8FA3C8'), ('nb2', '#FFB45C')):
        defs.append(f'<radialGradient id="{nm}"><stop offset="0" stop-color="{colr}" stop-opacity=".25"/><stop offset="1" stop-color="{colr}" stop-opacity="0"/></radialGradient>')
    out.append(f'<g clip-path="url(#nebclip)"><rect x="{nx}" y="{y + 36}" width="{nw}" height="{nh}" fill="url(#bg0)"/>')
    out.append(f'<ellipse cx="{nx + 240}" cy="{y + 190}" rx="330" ry="170" fill="url(#nb1)" style="mix-blend-mode:screen"/>')
    out.append(f'<ellipse cx="{nx + 700}" cy="{y + 70}" rx="300" ry="160" fill="url(#nb2)" style="mix-blend-mode:screen"/></g>')
    for i, sid in enumerate(NEW_IDS):
        out.append(body(sid, nx + 8 + i * 89, y + 46 + (i % 2) * 96, 84, 0))
    y += h + 12
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{y}" viewBox="0 0 {W} {y}">'
           f'<defs>{"".join(defs)}</defs><rect width="{W}" height="{y}" fill="#0A0D20"/>{"".join(out)}</svg>')
    return svg


def main():
    svg = build()
    with tempfile.NamedTemporaryFile('w', suffix='.svg', delete=False) as f:
        f.write(svg)
    subprocess.run(['rsvg-convert', f.name, '-o', os.path.join(HERE, 'preview.png')], check=True)
    os.unlink(f.name)
    print('preview.png готов')


if __name__ == '__main__':
    main()
