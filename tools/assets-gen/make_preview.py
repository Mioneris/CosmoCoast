import os
import sys, io, re, base64, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build, numpy as np
from PIL import Image
from meta import META
R = build.ROOT
spec = json.load(open(R + '/species.json'))
syms = []; 
for sp in spec:
    t = open('%s/bodies/%s.svg' % (R, sp['id'])).read()
    inner = re.sub(r'^<svg[^>]*>|</svg>$', '', t)
    for k in (0, 1):
        pal = sp['palettes'][min(k, len(sp['palettes']) - 1)]
        syms.append('<symbol id="b-%s-%d" viewBox="0 0 100 100" stroke-linecap="round" stroke-linejoin="round">%s</symbol>' % (sp['id'], k, build.subst(inner, pal)))
def sil(id_):
    t = open('%s/bodies/%s.svg' % (R, id_)).read()
    pal = dict(spec[[s['id'] for s in spec].index(id_)]['palettes'][0]); pal['glow'] = 'none'
    build.render(build.subst(t, pal), 120, build.RND + '/s.png')
    a = np.array(Image.open(build.RND + '/s.png').convert('RGBA'))[:, :, 3]
    o = np.zeros(a.shape + (4,), np.uint8); o[a >= 90] = (0, 0, 0, 255)
    b = io.BytesIO(); Image.fromarray(o).save(b, 'PNG'); return 'data:image/png;base64,' + base64.b64encode(b.getvalue()).decode()
BG = [('Тихая ночь', '#0B1026', '#1B2550'), ('Синтвейв', '#0A0124', '#52106E'), ('Алая тревога', '#1A0000', '#7A0A1E')]
KIND = {'comet': 'кометы', 'star': 'звёзды', 'planet': 'планеты', 'asteroid': 'астероиды', 'meteor': 'метеоры', 'junk': 'мусор', 'anomaly': 'аномалии', 'ship': 'корабли'}
TIER = {'common': '', 'rare': ' ★', 'legend': ' ★★'}
def card(sp, top, bot):
    i = sp['id']; u = lambda s: '<svg width="%d" height="%d"><use class="u" data-id="%s" href="#b-%s-0"/></svg>' % (s, s, i, i)
    return '<div class="c" style="background:linear-gradient(%s,%s)">%s<div class="r">%s%s</div><span>%s%s<br><i>%s · S%d</i></span></div>' % (top, bot, u(160), u(80), u(60), i, TIER[sp['tier']], KIND[sp['kind']], sp['sector'])
html = ['<!doctype html><html lang="ru"><meta charset="utf-8"><title>Cosmo Coast — тела: контактный лист</title><style>',
 'body{margin:0;background:#05060F;color:#F4F6FF;font:13px/1.3 system-ui,sans-serif}h1,h2{margin:16px 20px 8px}',
 '.g{display:flex;flex-wrap:wrap;gap:8px;padding:0 20px 16px}.c{width:176px;padding:8px;border-radius:12px;text-align:center}',
 '.r{display:flex;gap:6px;justify-content:center;align-items:center}.c span{display:block;margin-top:4px;font-size:12px}.c i{opacity:.6;font-style:normal;font-size:11px}',
 '.sil{background:#E9ECFA;color:#0B1026;padding:8px 20px 16px}.sil div{display:inline-block;width:76px;text-align:center;font-size:10px;margin:2px}.sil img{width:60px;height:60px;display:block;margin:0 auto}',
 '.ic{padding:8px 20px 16px}.ic div{display:inline-block;width:120px;margin:4px;padding:8px;border-radius:24px;background:#0E1230;text-align:center;font-size:11px}.ic b{display:flex;gap:6px;justify-content:center;align-items:center}.ic i{display:block;margin-top:4px;font-style:normal;opacity:.6}',
 'button{margin-left:20px;padding:6px 12px;border-radius:999px;border:0;background:#7EE8FF;color:#0B1026;font-weight:700;cursor:pointer}</style>',
 '<svg width="0" height="0" style="position:absolute"><defs>' + ''.join(syms) + '</defs></svg>',
 '<h1>Cosmo Coast — 50 тел</h1><button onclick="sw(0)">Палитра 1</button><button onclick="sw(1)">Палитра 2</button>']
for name, t, b in BG:
    html.append('<h2>%s</h2><div class="g">%s</div>' % (name, ''.join(card(sp, t, b) for sp in spec)))
html.append('<h2>Чёрные силуэты, 60 px (без свечения)</h2><div class="sil">%s</div>' % ''.join('<div><img src="%s"><span>%s</span></div>' % (sil(sp['id']), sp['id']) for sp in spec))
ICO = sorted(f[:-4] for f in os.listdir(R + '/icons') if f.endswith('.svg'))
def ico(i, px):
    t = open('%s/icons/%s.svg' % (R, i)).read().replace('{base}', '#F4F6FF').replace('{dark}', '#0B1026')
    return t.replace('<svg ', '<svg width="%d" height="%d" ' % (px, px), 1)
html.append('<h2>Иконки UI (%d), 64 и 48 px на поверхности строки #0E1230</h2><div class="ic">%s</div>' % (len(ICO), ''.join('<div><b>%s%s</b><i>%s</i></div>' % (ico(i, 64), ico(i, 48), i) for i in ICO)))
html.append('<script>function sw(k){document.querySelectorAll(".u").forEach(function(e){e.setAttribute("href","#b-"+e.dataset.id+"-"+k)})}</script></html>')
open(R + '/preview.html', 'w').write(''.join(html)); print(len(''.join(html)) // 1024, 'KB')
