#!/usr/bin/env python3
"""Генератор эскизов и живых превью полной полоски «до прыжка» (запрос to-style-3.md).

Запуск из корня репо:  python3 docs/labs/style-jumpbar/build.py [--fonts DIR] [--no-png]
Пишет рядом с собой: A.html … D.html (живые превью, один файл на вариант, без внешних адресов),
A.png … D.png (кадр 540×960: обычное | полное), compare.png, compare-zoom.png.
Шрифт Nunito 800 (latin + cyrillic woff2) берётся из --fonts (npm i @fontsource/nunito) и вшивается base64;
без него превью откроется системным шрифтом. PNG рисует headless Chrome (playwright).
Размеры — логические px холста игры 540×960; все числа из STYLE «UI».
"""
import re, json, base64, sys, os, random, argparse

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
ap = argparse.ArgumentParser()
ap.add_argument('--fonts', default='/tmp/fonts/node_modules/@fontsource/nunito/files')
ap.add_argument('--no-png', action='store_true')
args = ap.parse_args()

# ---------- ассеты ----------
def raw(path): return open(os.path.join(ROOT, path), encoding='utf-8').read()
def inner(path):
    t = raw(path)
    t = re.sub(r'^<svg[^>]*>', '', t.strip())
    return t.rsplit('</svg>', 1)[0]
def icon(name, x, y, size):
    return f'<svg x="{x}" y="{y}" width="{size}" height="{size}" viewBox="0 0 100 100" stroke-linecap="round" stroke-linejoin="round">{inner(f"assets/icons/{name}.svg")}</svg>'
def emblem(n, cx, cy, size):
    return f'<svg x="{cx-size/2}" y="{cy-size/2}" width="{size}" height="{size}" viewBox="0 0 100 100" stroke-linecap="round" stroke-linejoin="round">{inner(f"assets/emblems/sector-{n}.svg")}</svg>'
SPECIES = {s['id']: s for s in json.load(open(os.path.join(ROOT, 'assets/species.json'), encoding='utf-8'))}
def body(sid, cx, cy, box):
    sp = SPECIES[sid]; pal = sp['palettes'][0]
    t = inner(f'assets/bodies/{sid}.svg')
    for k, v in pal.items(): t = t.replace('{%s}' % k, v)
    ox, oy = (sp['hx'] / 100 * box, sp['hy'] / 100 * box) if 'hx' in sp and sp.get('hx') else (box / 2, box / 2)
    return f'<svg x="{cx-ox:.1f}" y="{cy-oy:.1f}" width="{box}" height="{box}" viewBox="0 0 100 100" stroke-linecap="round" stroke-linejoin="round">{t}</svg>'

def font_css():
    css = ''
    for sub, rng in (('cyrillic', 'U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116'),
                     ('latin', 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+2074,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD')):
        p = os.path.join(args.fonts, f'nunito-{sub}-800-normal.woff2')
        if os.path.exists(p):
            b = base64.b64encode(open(p, 'rb').read()).decode()
            css += f"@font-face{{font-family:Nunito;font-weight:800;src:url(data:font/woff2;base64,{b}) format('woff2');unicode-range:{rng}}}\n"
    return css

# ---------- палитра (STYLE) ----------
SURF, SURF2, ACC, ACC2, TXT, DUST = '#161B3F', '#232A5E', '#7EE8FF', '#B58CFF', '#F4F6FF', '#FFD36B'
BAR_X, BAR_Y, BAR_W, BAR_H = 100, 117, 340, 14        # центр y=124
COIN = (466, 124)                                      # кружок цели у правого конца
TARGETS = {'buy': dict(sector=4, ring=DUST), 'go': dict(sector=3, ring=ACC)}  # «Купить и лететь» → следующий; «Лететь» → рубеж

# ---------- варианты ----------
V = {
 'NOW': dict(title='Как сейчас', halo=[], sweep=None, sparks=False, coin=None, glove=False, freeze=0, period=2.0),
 'A': dict(title='A — полный (штаб)',
           desc='Ореол фиолет + циан дышит; блик пробегает по заливке; редкие искры; кружок-эмблема цели; перчатка один раз.',
           cost='Частицы: 2,5/с, жизнь 0,9 с → ≤3 живых из пула 300. Спрайтов: ореол 3, блик 1, кружок 2, перчатка 1 (один раз).',
           halo=[(13, ACC2, .08), (8, ACC, .12), (4, ACC, .18)], period=2.0, peak=.35,
           sweep=dict(width=36, alpha=.6, travel=.7), sparks=True, coin='static', glove=True, freeze=2.35),
 'B': dict(title='B — A-упрощённый: ореол + эмблема цели',
           desc='Ореол (фиолет + циан) дышит и кружок-эмблема цели на правом конце. Без блика, искр и перчатки.',
           cost='Частиц нет. Спрайтов: ореол 3, кружок 2 (всё статично, кроме дыхания α).',
           halo=[(13, ACC2, .08), (8, ACC, .12), (4, ACC, .18)], period=2.0, peak=.35,
           sweep=None, sparks=False, coin='static', glove=False, freeze=2.35),
 'C': dict(title='C — гибрид A + C: мягкое свечение + блик',
           desc='Тонкий циановый ореол медленно дышит (3 с) и раз в 3 с по заливке пробегает блик. Без эмблемы, искр и перчатки.',
           cost='Частиц нет. Спрайтов: ореол 3, блик 1.',
           halo=[(9, ACC, .05), (5, ACC, .09), (2, ACC, .14)], period=3.0, peak=.4,
           sweep=dict(width=28, alpha=.45, travel=.8), sparks=False, coin=None, glove=False, freeze=3.4),
 'D': dict(title='D — свой: свет внутри + эмблема-кнопка',
           desc='Заливка становится градиентом акцента, на кромке белая обводка 2 px и глянец; на конце кружок-эмблема с кольцом-пульсом. Без внешнего ореола: силуэт остаётся 340×14.',
           cost='Частиц нет. Спрайтов: кружок 1 + кольцо-пульс 1; заливка и обводка рисуются кодом один раз.',
           halo=[], period=2.0, peak=.35, sweep=None, sparks=False, coin='pulse', glove=False, freeze=2.35, inner=True),
}
V['E'] = dict(kind='blink', blink=DUST, title='E — звёзды при заполнении + мигание жёлтым',
    desc='Пока полоска заполняется, из переднего края при каждом лопании вылетают 3 белые звёздочки. Когда полная — заливка и ореол плавно мигают циан ↔ жёлтый, звёзд нет. Перчатки нет.',
    cost='Частицы: 3 на лопание, жизнь 0,9 с → до 9 живых при частых тапах (из пула 300), у полной — 0. Спрайтов: ореол 3 + накладка заливки 1. Жёлтый — цвет пыли (золото = деньги): может читаться как «награда».',
    freeze=2.5)
V['F'] = dict(kind='blink', blink=ACC2, title='F — звёзды при заполнении + мигание фиолетовым',
    desc='Звёздочки при заполнении те же. Когда полная — заливка и ореол плавно мигают циан ↔ фиолетовый `#B58CFF` (вторая нота акцента), звёзд нет. Перчатки нет.',
    cost='Частицы: 3 на лопание, жизнь 0,9 с → до 9 живых при частых тапах (из пула 300), у полной — 0. Спрайтов: ореол 3 + накладка заливки 1. Фиолетовый не занят в UI ничем, кроме градиента кнопок.',
    freeze=2.5)
CYC, T0, DT, STP, NST = 7.0, 0.4, 0.42, 0.18, 10      # демо заполнения: цикл 7 с, 10 «лопаний»

def bar_blink(v, state, uid):
    col = v['blink']; rnd = random.Random(11); o = []
    halo = ''.join(f'<rect x="{BAR_X-e}" y="{BAR_Y-e}" width="{BAR_W+2*e}" height="{BAR_H+2*e}" rx="{7+e}" fill="{col}" opacity="{a}"/>' for e, a in ((14, .10), (9, .16), (5, .26)))
    over = f'<rect x="{BAR_X}" y="{BAR_Y}" width="{BAR_W}" height="{BAR_H}" rx="7" fill="{col}"/>'
    def wrap(x): return f'<g class="gate"><g class="bl">{x}</g></g>' if state == 'fill' else f'<g class="bl">{x}</g>'
    o.append(wrap(halo))
    o.append(f'<rect x="{BAR_X}" y="{BAR_Y}" width="{BAR_W}" height="{BAR_H}" rx="7" fill="#fff" fill-opacity=".15"/>')
    if state == 'full':
        o.append(f'<rect x="{BAR_X}" y="{BAR_Y}" width="{BAR_W}" height="{BAR_H}" rx="7" fill="{ACC}"/>')
    else:
        o.append(f'<circle cx="{BAR_X+7}" cy="124" r="7" fill="{ACC}"/><rect class="fb" x="{BAR_X+7}" y="{BAR_Y}" width="{BAR_W-14}" height="{BAR_H}" fill="{ACC}"/><circle class="fc" cx="{BAR_X+7}" cy="124" r="7" fill="{ACC}"/>')
    o.append(wrap(over))
    if state == 'fill':
        for k in range(NST):
            fx = BAR_X + 7 + (BAR_W - 14) * (k + 1) / NST
            for j, sz in enumerate((1.5, 1.1, .8)):
                dx, dy = rnd.randint(-10, 10), -rnd.randint(14, 26)
                o.append(f'<g transform="translate({fx:.1f} {BAR_Y+1}) scale({sz})"><path class="sk" style="--dx:{dx}px;--dy:{dy}px;animation-delay:{T0+k*DT+j*.06:.2f}s" d="M0,-6L1.6,-1.6L6,0L1.6,1.6L0,6L-1.6,1.6L-6,0L-1.6,-1.6Z" fill="#fff"/></g>')
    return ''.join(o)

# ---------- кадр игры ----------
def frame(vk, state, uid):
    v = V[vk]; full = state == 'full'
    rnd = random.Random(7)
    o = []
    o.append(f'<defs><linearGradient id="bg{uid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0B1026"/><stop offset="1" stop-color="#1B2550"/></linearGradient>'
             f'<clipPath id="bc{uid}"><rect x="{BAR_X}" y="{BAR_Y}" width="{BAR_W}" height="{BAR_H}" rx="7"/></clipPath>'
             f'<linearGradient id="sw{uid}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity="1"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>'
             f'<linearGradient id="gd{uid}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="{ACC}"/><stop offset="1" stop-color="{ACC2}"/></linearGradient></defs>')
    o.append(f'<rect width="540" height="960" fill="url(#bg{uid})"/>')
    o.append('<circle cx="120" cy="740" r="280" fill="#5B7CFF" opacity=".06"/><circle cx="430" cy="260" r="260" fill="#5B7CFF" opacity=".05"/>')
    for _ in range(70):
        o.append(f'<circle cx="{rnd.randint(8,532)}" cy="{rnd.randint(8,950)}" r="{rnd.choice([1,1,1.5,2])}" fill="#CFE0FF" opacity="{rnd.choice([.25,.35,.5,.65])}"/>')
    # тела: 2–3 штуки под HUD (звезда — ближе всех к полоске, проверка «не спорит с телами»)
    o.append(body('planet-rock', 125, 380, 160))
    o.append(body('comet-ice', 392, 450, 130))
    o.append(body('star-yellow', 282, 278, 84))
    # HUD
    def panel(x, y, w, h, r): return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{SURF}" fill-opacity=".85" stroke="#fff" stroke-opacity=".25" stroke-width="3"/>'
    T = 'font-family="Nunito,system-ui,sans-serif" font-weight="800"'
    o.append(panel(30, 24, 64, 64, 32) + icon('pause', 40, 34, 44))
    o.append(panel(446, 24, 64, 64, 32) + icon('sound-on', 456, 34, 44))
    o.append(panel(175, 28, 190, 56, 28) + icon('dust-gem', 190, 38, 36) + f'<text x="238" y="66" {T} font-size="30" fill="{TXT}">128</text>')
    o.append(panel(24, 146, 152, 36, 18) + emblem(1, 44, 164, 24) + f'<text x="64" y="171" {T} font-size="20" fill="{TXT}">3/8</text>')
    o.append(panel(340, 162, 176, 56, 28) + icon('rewarded-badge', 352, 176, 28) + f'<text x="388" y="197" {T} font-size="20" fill="{TXT}">Реклама ×2</text>')
    o.append(panel(44, 794, 112, 112, 28) + icon('atlas', 72, 806, 56) + f'<text x="100" y="892" text-anchor="middle" {T} font-size="20" fill="{TXT}">3/50</text>')
    o.append(f'<circle cx="270" cy="850" r="75" fill="{SURF}" fill-opacity=".85"/><circle cx="270" cy="850" r="69" fill="none" stroke="#fff" stroke-opacity=".2" stroke-width="12"/>'
             f'<circle cx="270" cy="850" r="60" fill="{SURF2}"/>' + icon('question', 238, 818, 64))
    o.append(panel(384, 794, 112, 112, 28) + icon('themes', 412, 822, 56))

    if v.get('kind') == 'blink':
        o.append(bar_blink(v, state, uid)); return ''.join(o)
    # --- полоска ---
    if full and v['halo']:
        o.append('<g class="breathe">' + ''.join(
            f'<rect x="{BAR_X-e}" y="{BAR_Y-e}" width="{BAR_W+2*e}" height="{BAR_H+2*e}" rx="{7+e}" fill="{c}" opacity="{a}"/>' for e, c, a in v['halo']) + '</g>')
    o.append(f'<rect x="{BAR_X}" y="{BAR_Y}" width="{BAR_W}" height="{BAR_H}" rx="7" fill="#fff" fill-opacity=".15"/>')
    fw = BAR_W if full else round(BAR_W * .38)
    fill = f'url(#gd{uid})' if (full and v.get('inner')) else ACC
    o.append(f'<rect x="{BAR_X}" y="{BAR_Y}" width="{fw}" height="{BAR_H}" rx="7" fill="{fill}"/>')
    if full and v.get('inner'):
        o.append(f'<rect x="{BAR_X+5}" y="{BAR_Y+1.5}" width="{BAR_W-10}" height="3" rx="1.5" fill="#fff" opacity=".4"/>')
        o.append(f'<rect x="{BAR_X+1}" y="{BAR_Y+1}" width="{BAR_W-2}" height="{BAR_H-2}" rx="6" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="2"/>')
    if full and v['sweep']:
        s = v['sweep']; x0 = BAR_X - s['width'] - 8
        o.append(f'<g clip-path="url(#bc{uid})"><g class="sweep"><polygon points="{x0},{BAR_Y+BAR_H} {x0+s["width"]},{BAR_Y+BAR_H} {x0+s["width"]+5},{BAR_Y} {x0+5},{BAR_Y}" fill="url(#sw{uid})" opacity="{s["alpha"]}"/></g></g>')
    if full and v['sparks']:
        for i in range(8):
            x = rnd.randint(BAR_X + 12, BAR_X + BAR_W - 12) if i not in (0, 4) else (BAR_X + 4 if i == 0 else BAR_X + BAR_W - 4)
            dx, dy = rnd.randint(-8, 8), -rnd.randint(14, 24)
            o.append(f'<g transform="translate({x} {BAR_Y+1})"><polygon class="sp" style="--i:{i};--dx:{dx}px;--dy:{dy}px" points="0,-6 4,0 0,6 -4,0" fill="#E8FBFF"/></g>')
    if full and v['coin']:
        cx, cy = COIN
        for tk, tg in TARGETS.items():
            g = [f'<g class="coin coin-{tk}">']
            g.append(f'<g class="{"breathe" if v["halo"] else ""}"><circle cx="{cx}" cy="{cy}" r="25" fill="{tg["ring"]}" opacity=".18"/></g>')
            if v['coin'] == 'pulse': g.append(f'<circle class="ringp" cx="{cx}" cy="{cy}" r="20" fill="none" stroke="{tg["ring"]}" stroke-width="3"/>')
            g.append(emblem(tg['sector'], cx, cy, 36))
            g.append(f'<circle cx="{cx}" cy="{cy}" r="20.5" fill="none" stroke="{tg["ring"]}" stroke-width="3"/>')
            g.append('</g>')
            o.append(''.join(g))
    if full and v['glove']:
        o.append(f'<g class="glove"><g class="wob">{icon("hand", 221.6, 132.4, 96)}</g><circle class="rip" cx="260" cy="124" r="8" fill="none" stroke="#fff" stroke-width="3"/></g>')
    return ''.join(o)

# ---------- страница превью ----------
def page(vk):
    v = V[vk]; P = v['period']
    css = font_css() + '''
*{box-sizing:border-box}html,body{margin:0;background:#0B1026;color:#F4F6FF;font-family:Nunito,system-ui,sans-serif;font-weight:800}
body{padding:10px}h1{font-size:20px;margin:0 0 4px}p{margin:2px 0;font-size:14px;color:#A9B1E0;font-weight:700}
.bar{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}
button{font:inherit;font-size:14px;color:#F4F6FF;background:#232A5E;border:2px solid rgba(255,255,255,.25);border-radius:20px;padding:8px 14px;min-height:44px}
button.on{background:#7EE8FF;color:#0B1026;border-color:#7EE8FF}
.stage{display:flex;gap:8px;justify-content:center}.col{flex:1 1 0;min-width:0;max-width:540px}
.cap{font-size:14px;text-align:center;padding:4px 0;color:#A9B1E0}
svg.f{display:block;width:100%;height:auto;border-radius:12px}
body[data-mode=big] .stage{flex-direction:column;align-items:center}body[data-mode=big] .col{width:100%}
body.bare{padding:0}body.bare .hd{display:none}body.bare .stage{gap:0;width:1080px}body.bare .col{max-width:none}body.bare svg.f{border-radius:0}
body[data-t=buy] .coin-go{display:none}body[data-t=go] .coin-buy{display:none}
'''
    pk = v['peak']
    # дыхание: α .55 ↔ 1, пик в момент середины блика
    css += f'@keyframes breathe{{0%,100%{{opacity:.55}}50%{{opacity:1}}}}.breathe{{animation:breathe {P}s ease-in-out infinite;animation-delay:{-(P/2-pk):.2f}s}}\n'
    if v['sweep']:
        s = v['sweep']; x0 = BAR_X - s['width'] - 8; D = (BAR_X + BAR_W + 12) - x0; f = s['travel'] / P * 100
        css += (f'@keyframes sweep{{0%{{transform:translateX(0);opacity:1}}{f:.2f}%{{transform:translateX({D}px);opacity:1}}{f+.01:.2f}%{{opacity:0}}100%{{opacity:0;transform:translateX({D}px)}}}}'
                f'.sweep{{animation:sweep {P}s cubic-bezier(.4,0,.6,1) infinite}}\n')
    if v['sparks']:
        css += ('@keyframes sp{0%{opacity:0;transform:translate(0,0) scale(1)}4%{opacity:1}28%{opacity:0;transform:translate(var(--dx),var(--dy)) scale(.25)}100%{opacity:0;transform:translate(var(--dx),var(--dy)) scale(.25)}}'
                '.sp{animation:sp 3.2s linear infinite;animation-delay:calc(var(--i) * -.4s);opacity:0}\n')
    if v['coin']:
        css += '@keyframes pop{0%{transform:scale(.5);opacity:0}100%{transform:scale(1);opacity:1}}.coin{animation:pop .28s cubic-bezier(.2,1.4,.4,1) both;transform-box:fill-box;transform-origin:center}\n'
    if v['coin'] == 'pulse':
        css += '@keyframes ringp{0%{transform:scale(1);opacity:.7}100%{transform:scale(1.7);opacity:0}}.ringp{animation:ringp 2s ease-out infinite;transform-box:fill-box;transform-origin:center}\n'
    if v['glove']:
        css += ('@keyframes gl{0%{opacity:0}8%{opacity:1}88%{opacity:1}100%{opacity:0}}.glove{animation:gl 3.6s linear both}'
                '@keyframes wob{0%,100%{transform:translateY(0)}50%{transform:translateY(-11px)}}.wob{animation:wob 1.2s ease-in-out 3}'
                '@keyframes rip{0%,40%{opacity:0;transform:scale(.6)}45%{opacity:.7}100%{opacity:0;transform:scale(2.4)}}.rip{animation:rip 1.2s ease-out 3;transform-box:fill-box;transform-origin:center;opacity:0}\n')
    has_t = bool(v['coin']); has_g = v['glove']
    ctr = '<button id="bm">Крупно</button>'
    if has_t: ctr = ('<button data-t="buy" class="on">Цель: купить и лететь</button><button data-t="go">Цель: лететь (рубеж)</button>') + ctr
    if has_g: ctr += '<button id="rg">↻ Перчатка</button>'
    note = '' if has_t else '<p>Без эмблемы: «Купить и лететь» и «Лететь» выглядят одинаково, различие — только в оверлее.</p>'
    html = f'''<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Полоска «до прыжка» — {v["title"]}</title><style>{css}</style></head>
<body data-mode="side" data-t="buy"><div class="hd"><h1>{v["title"]}</h1><p>{v["desc"]}</p><p>{v["cost"]}</p>{note}
<p>Поверни телефон набок: два кадра рядом читаются крупнее. «Крупно» — кадры друг под другом.</p><div class="bar">{ctr}</div></div>
<div class="stage"><div class="col"><div class="cap">Обычное (38%)</div><svg class="f" id="f-norm" viewBox="0 0 540 540" xmlns="http://www.w3.org/2000/svg">{frame(vk,"norm","n")}</svg></div>
<div class="col"><div class="cap">Полная (60/60)</div><svg class="f" id="f-full" viewBox="0 0 540 540" xmlns="http://www.w3.org/2000/svg">{frame(vk,"full","f")}</svg></div></div>
<script>
(function(){{
var q=new URLSearchParams(location.search),b=document.body;
function tgt(t){{b.dataset.t=t;document.querySelectorAll('button[data-t]').forEach(function(x){{x.classList.toggle('on',x.dataset.t===t)}})}}
document.querySelectorAll('button[data-t]').forEach(function(x){{x.onclick=function(){{tgt(x.dataset.t)}}}});
var bm=document.getElementById('bm');if(bm)bm.onclick=function(){{var big=b.dataset.mode!=='big';b.dataset.mode=big?'big':'side';bm.textContent=big?'Рядом':'Крупно'}};
var rg=document.getElementById('rg');if(rg)rg.onclick=function(){{var g=document.querySelector('.glove');if(!g)return;var c=g.cloneNode(true);g.replaceWith(c)}};
if(q.get('bare')){{b.classList.add('bare')}}
if(q.get('full')){{document.querySelectorAll('svg.f').forEach(function(s){{s.setAttribute('viewBox','0 0 540 960')}})}}
if(q.get('t'))tgt(q.get('t'));
var fz=q.get('freeze');
if(fz!==null){{(document.fonts?document.fonts.ready:Promise.resolve()).then(function(){{document.getAnimations().forEach(function(a){{a.pause();a.currentTime=parseFloat(fz)*1000}});document.title='ready'}})}}
}})();
</script></body></html>'''
    return html

def page_blink(vk):
    v = V[vk]; Wd = BAR_W - 14
    def pct(t): return f'{t / CYC * 100:.3f}%'
    fb = '0%{transform:scaleX(0)}'; fc = '0%{transform:translateX(0)}'
    for k in range(NST):
        t = T0 + k * DT; prev, nxt = k / NST, (k + 1) / NST
        fb += f'{pct(t)}{{transform:scaleX({prev})}}{pct(t+STP)}{{transform:scaleX({nxt})}}'
        fc += f'{pct(t)}{{transform:translateX({Wd*prev:.1f}px)}}{pct(t+STP)}{{transform:translateX({Wd*nxt:.1f}px)}}'
    fb += '100%{transform:scaleX(1)}'; fc += f'100%{{transform:translateX({Wd}px)}}'
    g = (T0 + (NST - 1) * DT + STP) / CYC * 100
    css = font_css() + (
        '*{box-sizing:border-box}html,body{margin:0;background:#0B1026;color:#F4F6FF;font-family:Nunito,system-ui,sans-serif;font-weight:800}'
        'body{padding:10px}h1{font-size:20px;margin:0 0 4px}p{margin:2px 0;font-size:14px;color:#A9B1E0;font-weight:700}'
        '.bar{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}'
        'button{font:inherit;font-size:14px;color:#F4F6FF;background:#232A5E;border:2px solid rgba(255,255,255,.25);border-radius:20px;padding:8px 14px;min-height:44px}'
        'button.on{background:#7EE8FF;color:#0B1026;border-color:#7EE8FF}'
        '.stage{display:flex;gap:8px;justify-content:center}.col{flex:1 1 0;min-width:0;max-width:540px}.cap{font-size:14px;text-align:center;padding:4px 0;color:#A9B1E0}'
        'svg.f{display:block;width:100%;height:auto;border-radius:12px}'
        'body[data-mode=big] .stage{flex-direction:column;align-items:center}body[data-mode=big] .col{width:100%}'
        'body.bare{padding:0}body.bare .hd{display:none}body.bare .stage{gap:0;width:1080px}body.bare .col{max-width:none}body.bare svg.f{border-radius:0}')
    css += f'''
:root{{--bp:1s}}
@keyframes bl{{0%,100%{{opacity:0}}50%{{opacity:1}}}}.bl{{animation:bl var(--bp) ease-in-out infinite}}
@keyframes gate{{0%,{g:.2f}%{{opacity:0}}{g+.01:.2f}%,100%{{opacity:1}}}}.gate{{animation:gate {CYC}s linear infinite}}
@keyframes fb{{{fb}}}.fb{{animation:fb {CYC}s cubic-bezier(.2,.8,.3,1) infinite;transform-origin:{BAR_X+7}px 124px}}
@keyframes fc{{{fc}}}.fc{{animation:fc {CYC}s cubic-bezier(.2,.8,.3,1) infinite}}
@keyframes sk{{0%{{opacity:1;transform:translate(0,0) rotate(0)}}12.9%{{opacity:0;transform:translate(var(--dx),var(--dy)) rotate(60deg)}}100%{{opacity:0;transform:translate(var(--dx),var(--dy)) rotate(60deg)}}}}
.sk{{opacity:0;animation:sk {CYC}s linear infinite}}
'''
    ctr = ('<button data-bp="1.4s">Медленнее (1,4 с)</button><button data-bp="1s" class="on">Обычно (1 с)</button><button data-bp="0.7s">Быстрее (0,7 с)</button><button id="bm">Крупно</button>')
    return f'''<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Полоска «до прыжка» — {v["title"]}</title><style>{css}</style></head>
<body data-mode="side"><div class="hd"><h1>{v["title"]}</h1><p>{v["desc"]}</p><p>{v["cost"]}</p>
<p>Поверни телефон набок: два кадра рядом читаются крупнее. Слева демо заполнения (повтор 7 с), справа полная полоска.</p><div class="bar">{ctr}</div></div>
<div class="stage"><div class="col"><div class="cap">Заполнение (демо, 10 лопаний)</div><svg class="f" id="f-fill" viewBox="0 0 540 540" xmlns="http://www.w3.org/2000/svg">{frame(vk,"fill","n")}</svg></div>
<div class="col"><div class="cap">Полная (60/60)</div><svg class="f" id="f-full" viewBox="0 0 540 540" xmlns="http://www.w3.org/2000/svg">{frame(vk,"full","f")}</svg></div></div>
<script>
(function(){{
var q=new URLSearchParams(location.search),b=document.body;
document.querySelectorAll('button[data-bp]').forEach(function(x){{x.onclick=function(){{document.documentElement.style.setProperty('--bp',x.dataset.bp);document.querySelectorAll('button[data-bp]').forEach(function(y){{y.classList.toggle('on',y===x)}})}}}});
var bm=document.getElementById('bm');bm.onclick=function(){{var big=b.dataset.mode!=='big';b.dataset.mode=big?'big':'side';bm.textContent=big?'Рядом':'Крупно'}};
if(q.get('bare'))b.classList.add('bare');
if(q.get('full'))document.querySelectorAll('svg.f').forEach(function(s){{s.setAttribute('viewBox','0 0 540 960')}});
var fz=q.get('freeze');
if(fz!==null)(document.fonts?document.fonts.ready:Promise.resolve()).then(function(){{document.getAnimations().forEach(function(a){{a.pause();a.currentTime=parseFloat(fz)*1000}});document.title='ready'}});
}})();
</script></body></html>'''

for k in 'ABCD':
    open(os.path.join(HERE, f'{k}.html'), 'w', encoding='utf-8').write(page(k))
for k in 'EF':
    open(os.path.join(HERE, f'{k}.html'), 'w', encoding='utf-8').write(page_blink(k))
print('html ok')

# ---------- PNG ----------
if args.no_png: sys.exit(0)
from playwright.sync_api import sync_playwright
tmp = os.path.join('/tmp', 'jb_tmp'); os.makedirs(tmp, exist_ok=True)

def compare_page(items, cell_w, cell_h, cols, files):
    fcss = font_css()
    cells = ''.join(f'<div class="c"><div class="l">{lab}</div><img src="{os.path.join(tmp, f)}" width="{cell_w}" height="{cell_h}"></div>' for (lab, f) in items)
    return f'<!DOCTYPE html><html><head><meta charset="utf-8"><style>{fcss}body{{margin:0;background:#0B1026;font-family:Nunito,system-ui,sans-serif;font-weight:800;color:#F4F6FF}}.g{{display:grid;grid-template-columns:repeat({cols},{cell_w}px);gap:0}}.c{{padding:0}}.l{{font-size:22px;padding:8px 12px;background:#161B3F;border-bottom:2px solid #232A5E}}img{{display:block}}</style></head><body><div class="g">{cells}</div></body></html>'

with sync_playwright() as p:
    br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    # 1. кадры обычное|полное 1080×960 на вариант (+ покупка/рубеж для вариантов с эмблемой)
    for k in 'ABCD':
        pg = br.new_page(viewport={'width': 1080, 'height': 1000}, device_scale_factor=1)
        pg.goto(f'file://{HERE}/{k}.html?bare=1&full=1&freeze={V[k]["freeze"]}&t=buy'); pg.wait_for_function("document.title==='ready'")
        pg.screenshot(path=os.path.join(HERE, f'{k}.png'), clip={'x': 0, 'y': 0, 'width': 1080, 'height': 1000})
        pg.close()
    # 2. вырезки полного кадра: HUD (540×300) и полоска ×2 (440×64 → 880×128), + «как сейчас»
    items_hud, items_zoom = [], []
    for k in ['NOW', 'A', 'B', 'C', 'D']:
        if k == 'NOW':
            # страница A с кадром NOW: используем отдельный временный html
            open(os.path.join(tmp, 'NOW.html'), 'w', encoding='utf-8').write(page('A').replace(frame('A', 'full', 'f'), frame('NOW', 'full', 'f')))
            url = f'file://{tmp}/NOW.html?bare=1&full=1&freeze=0&t=buy'
        else:
            url = f'file://{HERE}/{k}.html?bare=1&full=1&freeze={V[k]["freeze"]}&t=buy'
        for scale, name, clip in ((1, 'hud', {'x': 540, 'y': 36, 'width': 540, 'height': 300}), (2, 'zoom', {'x': 540 + 60, 'y': 36 + 92, 'width': 440, 'height': 52})):
            pg = br.new_page(viewport={'width': 1080, 'height': 1000}, device_scale_factor=scale)
            pg.goto(url); pg.wait_for_function("document.title==='ready'")
            pg.screenshot(path=os.path.join(tmp, f'{k}-{name}.png'), clip=clip); pg.close()
        lab = 'Как сейчас (полная, без подсветки)' if k == 'NOW' else V[k]['title']
        items_hud.append((lab, f'{k}-hud.png')); items_zoom.append((lab, f'{k}-zoom.png'))
    for name, items, cw, ch, cols, out in (('hud', items_hud, 540, 300, 2, 'compare.png'), ('zoom', items_zoom, 880, 104, 1, 'compare-zoom.png')):
        hp = os.path.join(tmp, f'cmp-{name}.html'); open(hp, 'w', encoding='utf-8').write(compare_page(items, cw, ch, cols, None))
        rows = (len(items) + cols - 1) // cols
        pg = br.new_page(viewport={'width': cw * cols, 'height': rows * (ch + 46)}, device_scale_factor=1)
        pg.goto(f'file://{hp}'); pg.wait_for_timeout(300)
        pg.screenshot(path=os.path.join(HERE, out), full_page=True); pg.close()
    # E/F: кадры и сравнение «заполнение / пик мигания / спад»
    cells = {}
    for k in 'EF':
        for t, tag in ((2.5, 'a'), (3.0, 'b')):
            pg = br.new_page(viewport={'width': 1080, 'height': 1000}, device_scale_factor=1)
            pg.goto(f'file://{HERE}/{k}.html?bare=1&full=1&freeze={t}'); pg.wait_for_function("document.title==='ready'")
            if tag == 'a':
                pg.screenshot(path=os.path.join(HERE, f'{k}.png'), clip={'x': 0, 'y': 0, 'width': 1080, 'height': 1000})
                pg.screenshot(path=os.path.join(tmp, f'{k}-fill.png'), clip={'x': 0, 'y': 106, 'width': 540, 'height': 190})
                pg.screenshot(path=os.path.join(tmp, f'{k}-peak.png'), clip={'x': 540, 'y': 106, 'width': 540, 'height': 190})
            else:
                pg.screenshot(path=os.path.join(tmp, f'{k}-trough.png'), clip={'x': 540, 'y': 106, 'width': 540, 'height': 190})
            pg.close()
    names = {'E': 'E жёлтый', 'F': 'F фиолетовый'}
    its = []
    for tag, lab in (('fill', 'заполнение: звёзды'), ('peak', 'полная: пик мигания'), ('trough', 'полная: спад (цвет заливки)')):
        for k in 'EF': its.append((f'{names[k]} — {lab}', f'{k}-{tag}.png'))
    hp = os.path.join(tmp, 'cmp-blink.html'); open(hp, 'w', encoding='utf-8').write(compare_page(its, 540, 190, 2, None))
    pg = br.new_page(viewport={'width': 1080, 'height': 3 * (190 + 46)}, device_scale_factor=1)
    pg.goto(f'file://{hp}'); pg.wait_for_timeout(300)
    pg.screenshot(path=os.path.join(HERE, 'compare-blink.png'), full_page=True); pg.close()
    br.close()
print('png ok')
