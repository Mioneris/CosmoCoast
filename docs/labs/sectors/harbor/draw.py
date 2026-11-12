"""Сектор «Тихая гавань» (harbor): генератор черновиков.

Пишет рядом с собой bodies/<id>.svg, emblem.svg, region.svg, species.json.
Запуск: python3 docs/labs/sectors/harbor/draw.py
Только stdlib. Листы проверки строит preview.py.
"""
import colorsys
import json
import math
import os

HERE = os.path.dirname(os.path.abspath(__file__))
SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" stroke-linecap="round" stroke-linejoin="round">'
SHADE = '#0B1026'
WARM = '#FFD36B'      # тёплый свет ламп сектора (фиксированный)
DARKWIN = '#1B2038'   # тёмное окно / проём
HULL = '#8C97BD'      # дальние части станции (фиксированный, чтобы {dark} не уводил белый в фиолет)
STEEL = '#C9D2E0'     # мачты и штанги


def pol(cx, cy, r, a):
    a = math.radians(a)
    return cx + r * math.cos(a), cy + r * math.sin(a)


def glow(r):
    return (f'<circle cx="50" cy="50" r="{min(48, r * 1.6):g}" fill="{{glow}}" opacity=".12"/>'
            f'<circle cx="50" cy="50" r="{min(39, r * 1.3):g}" fill="{{glow}}" opacity=".2"/>')


def crescent(cx, cy, r, o='.3'):
    x1, y1 = pol(cx, cy, r, -54)
    x2, y2 = pol(cx, cy, r, 144)
    return (f'<path d="M{x1:.1f} {y1:.1f}A{r} {r} 0 1 1 {x2:.1f} {y2:.1f}'
            f'A{r} {r} 0 0 0 {x1:.1f} {y1:.1f}Z" fill="{SHADE}" opacity="{o}"/>')


def rim(cx, cy, r, w=2, o='.5', a1=195, a2=255):
    x1, y1 = pol(cx, cy, r, a1)
    x2, y2 = pol(cx, cy, r, a2)
    return (f'<path d="M{x1:.1f} {y1:.1f}A{r} {r} 0 0 1 {x2:.1f} {y2:.1f}" fill="none" '
            f'stroke="#FFFFFF" stroke-width="{w}" opacity="{o}"/>')


def spot(x, y, r=3.1):
    return f'<circle cx="{x}" cy="{y}" r="{r}" fill="#FFFFFF" opacity=".3"/>'


def dots(pts, col, w, o=None):
    d = ''.join(f'M{x:g} {y:g}l.1 0' for x, y in pts)
    op = f' opacity="{o}"' if o else ''
    return f'<path d="{d}" fill="none" stroke="{col}" stroke-width="{w}"{op}/>'


def tri(cx, cy, r, a, half, apex):
    """Треугольный выступ на окружности: основание ±half°, вершина на радиусе apex."""
    p = [pol(cx, cy, r - 1.5, a - half), pol(cx, cy, apex, a), pol(cx, cy, r - 1.5, a + half)]
    return ' '.join(f'{x:.1f},{y:.1f}' for x, y in p)


# ---------- тела ----------
def planet_twin():
    land = '#E9B872'
    s = glow(26)
    s += ''.join(f'<polygon points="{tri(50, 50, 26, a, 9, ap)}" fill="{land}"/>'
                 for a, ap in ((-72, 32), (-50, 35), (-27, 32)))
    s += '<clipPath id="c-planet-twin"><circle cx="50" cy="50" r="26"/></clipPath>'
    s += '<circle cx="50" cy="50" r="26" fill="{base}"/>'
    s += '<g clip-path="url(#c-planet-twin)">'
    s += f'<path d="M20 28Q33 28 36 37T46 47T56 57T66 67T80 80L80 20Z" fill="{land}"/>'
    s += '<circle cx="62" cy="40" r="5.5" fill="#7DBE6A"/><circle cx="68" cy="54" r="3.6" fill="#7DBE6A"/>'
    s += '<path d="M24 30Q33 28 36 37T46 47T56 57T66 67T76 76" fill="none" stroke="#FFFFFF" stroke-width="2.5" opacity=".8"/>'
    s += '</g>'
    s += '<path d="M29 52q4-3 8 0M37 64q4-3 8 0M47 71q3-2.5 6 0" fill="none" stroke="{light}" stroke-width="2.5"/>'
    s += '<path d="M46 32q5-4 10 0" fill="none" stroke="#FFFFFF" stroke-width="3" opacity=".85"/>'
    s += crescent(50, 50, 26) + rim(50, 50, 23) + spot(39.9, 39.9)
    return s


def planet_dusk():
    ice = '#CFEBFA'
    s = glow(26)
    s += ''.join(f'<polygon points="{tri(50, 50, 26, a, 8, ap)}" fill="{ice}"/>' for a, ap in ((158, 33), (182, 35), (205, 32)))
    s += '<ellipse cx="80" cy="42" rx="6" ry="2.6" fill="{light}" opacity=".8"/><ellipse cx="82" cy="50" rx="4" ry="2" fill="{light}" opacity=".6"/>'
    s += '<clipPath id="c-planet-dusk"><circle cx="50" cy="50" r="26"/></clipPath>'
    s += '<circle cx="50" cy="50" r="26" fill="{base}"/>'
    s += '<g clip-path="url(#c-planet-dusk)">'
    s += f'<path d="M20 20H48Q44 50 48 80H20Z" fill="{ice}"/>'
    s += '<path d="M29 43l6 5l-3 7" fill="none" stroke="#8FC8E8" stroke-width="2.2"/>'
    s += '<path d="M57 38q6-4 12 0M56 60q7-4 14 0M60 49q4-3 8 0" fill="none" stroke="{dark}" stroke-width="2.5"/>'
    s += '<path d="M48 22Q44 50 48 78" fill="none" stroke="#3A3560" stroke-width="9"/>'
    s += '</g>'
    s += dots([(46.9, 33), (46.2, 41.5), (46, 50), (46.2, 58.5), (46.9, 67)], '#FFE08A', 3.8)
    s += crescent(50, 50, 26) + rim(50, 50, 23) + spot(38.5, 38.5)
    return s


def planet_rogue():
    s = glow(27.5)
    s += '<path d="M76 60l8 4M73 68l9 6M67 75l6 6" fill="none" stroke="{base}" stroke-width="3" opacity=".7"/>'
    s += '<circle cx="50" cy="50" r="27.5" fill="{base}"/>'
    s += '<circle cx="50" cy="50" r="23.5" fill="#2A2E45"/>'
    s += '<circle cx="41" cy="44" r="6" fill="#1F2236"/><circle cx="60" cy="38" r="3.6" fill="#1F2236"/>'
    s += dots([(45, 60), (58, 53), (53, 66)], '{base}', 7.5, '.3')
    s += dots([(45, 60), (58, 53), (53, 66)], '{light}', 3.8)
    s += crescent(50, 50, 27.5)
    s += rim(50, 50, 25.5, 3, '.9', 188, 262)
    s += rim(50, 50, 18.5, 2, '.45', 200, 250)
    return s


def ast_moored():
    rock = '66,60 56,75 37,78 25,65 28,47 44,41 60,46'
    s = glow(26)
    s += f'<path d="M51 46L61 19" fill="none" stroke="{STEEL}" stroke-width="3"/>'
    s += '<path d="M58 28Q73 29 78 40" fill="none" stroke="{light}" stroke-width="2"/>'
    s += '<circle cx="80.5" cy="45" r="5" fill="none" stroke="{light}" stroke-width="2.4"/>'
    s += f'<circle cx="61.5" cy="17.5" r="9.5" fill="{WARM}" opacity=".3"/><circle cx="61.5" cy="17.5" r="5.2" fill="{WARM}"/>'
    s += '<circle cx="61.5" cy="17.5" r="2" fill="#FFFFFF"/>'
    s += f'<clipPath id="c-ast-moored"><polygon points="{rock}"/></clipPath>'
    s += f'<polygon points="{rock}" fill="{{base}}"/>'
    s += '<circle cx="38" cy="62" r="4.6" fill="{dark}"/><circle cx="52" cy="54" r="3.4" fill="{dark}"/><circle cx="49" cy="69" r="3" fill="{dark}"/>'
    s += f'<polygon points="70,44 70,82 30,82" fill="{SHADE}" opacity=".3" clip-path="url(#c-ast-moored)"/>'
    s += '<path d="M37 78L25 65L28 47L44 41" fill="none" stroke="#FFFFFF" stroke-width="2" opacity=".55"/>'
    s += spot(35, 52, 2.6)
    return s


def junk_container():
    s = glow(30)
    s += '<g transform="rotate(-18 50 50)">'
    s += f'<polygon points="66,34 72,34 72,66 66,66" fill="{DARKWIN}"/>'
    s += f'<path d="M69 44V58" fill="none" stroke="{WARM}" stroke-width="2.6"/>'
    s += '<polygon points="72,34 85,28 85,60 72,66" fill="{dark}"/>'
    s += '<path d="M79 36V56" fill="none" stroke="{light}" stroke-width="2" opacity=".6"/>'
    s += '<polygon points="14,34 67,34 67,66 14,66" fill="{base}"/>'
    s += '<polygon points="14,34 67,34 67,40 14,40" fill="{light}" opacity=".7"/>'
    s += '<path d="M24 44V62M34 44V62M44 44V62M54 44V62" fill="none" stroke="{dark}" stroke-width="2.8"/>'
    s += '<path d="M16.5 36.5h.1M64.5 36.5h.1M16.5 63.5h.1M64.5 63.5h.1" fill="none" stroke="#3A3F5C" stroke-width="5" stroke-linecap="square"/>'
    s += f'<polygon points="67,40 67,66 28,66" fill="{SHADE}" opacity=".3"/>'
    s += '<path d="M16 62V36H60" fill="none" stroke="#FFFFFF" stroke-width="2" opacity=".5"/>'
    s += '</g>'
    return s


def junk_module():
    s = glow(30)
    s += '<g transform="rotate(18 50 50)">'
    s += '<path d="M13 40V60M87 40V60" fill="none" stroke="{dark}" stroke-width="4.5"/>'
    s += '<polygon points="13,43 24,43 24,57 13,57" fill="{dark}"/><polygon points="76,43 87,43 87,57 76,57" fill="{dark}"/>'
    s += '<clipPath id="c-junk-module"><rect x="20" y="34" width="60" height="32" rx="16"/></clipPath>'
    s += '<rect x="20" y="34" width="60" height="32" rx="16" fill="{base}"/>'
    s += '<rect x="28" y="37" width="44" height="5" rx="2.5" fill="{light}" opacity=".8"/>'
    s += '<path d="M28 62H72" fill="none" stroke="{dark}" stroke-width="2" opacity=".8"/>'
    s += f'<polygon points="82,42 82,68 40,68" fill="{SHADE}" opacity=".3" clip-path="url(#c-junk-module)"/>'
    s += f'<circle cx="35" cy="51" r="10.5" fill="{WARM}" opacity=".3"/>'
    s += '<circle cx="35" cy="51" r="6.6" fill="{dark}"/><circle cx="50" cy="51" r="6.6" fill="{dark}"/><circle cx="65" cy="51" r="6.6" fill="{dark}"/>'
    s += f'<circle cx="65" cy="51" r="4.4" fill="{DARKWIN}"/><circle cx="50" cy="51" r="4.4" fill="{DARKWIN}"/>'
    s += f'<circle cx="35" cy="51" r="4.4" fill="{WARM}"/>'
    s += '<path d="M23 48Q24 38 35 36.5H54" fill="none" stroke="#FFFFFF" stroke-width="2" opacity=".5"/>'
    s += '</g>'
    return s


def junk_panel():
    panel = '30,26 70,26 73,34 79,31 86,42 86,62 30,62'
    s = glow(30)
    s += '<g transform="rotate(-14 50 50)">'
    s += f'<path d="M30 44H13" fill="none" stroke="{STEEL}" stroke-width="3.6"/>'
    s += f'<circle cx="12" cy="44" r="5.4" fill="{STEEL}"/><circle cx="12" cy="44" r="2.2" fill="#3A3F5C"/>'
    s += f'<polygon points="{panel}" fill="{{base}}"/>'
    s += '<polygon points="44,38 58,38 58,50 44,50" fill="{dark}" opacity=".55"/><polygon points="58,50 72,50 72,62 58,62" fill="{dark}" opacity=".55"/>'
    s += '<path d="M44 26V62M58 26V62M72 32V62M30 38H84M30 50H86" fill="none" stroke="{light}" stroke-width="2" opacity=".75"/>'
    s += '<polygon points="80,18 89,21 84,28" fill="{base}"/><polygon points="91,29 95,33 90,35" fill="{base}"/>'
    s += f'<polygon points="86,42 86,62 44,62" fill="{SHADE}" opacity=".3"/>'
    s += '<path d="M31.5 60V27.5H68" fill="none" stroke="#FFFFFF" stroke-width="2" opacity=".5"/>'
    s += '</g>'
    return s


def junk_buoy():
    body = 'M35 49A15 15 0 0 1 65 49Q64 67 50 86Q36 67 35 49Z'
    s = glow(29)
    s += '<g transform="rotate(12 50 50)">'
    s += f'<path d="M50 35V22" fill="none" stroke="{STEEL}" stroke-width="3"/>'
    s += f'<circle cx="50" cy="17" r="10.5" fill="#FFE08A" opacity=".3"/><circle cx="50" cy="17" r="5.8" fill="#FFE08A"/><circle cx="50" cy="17" r="2.2" fill="#FFFFFF"/>'
    s += '<ellipse cx="50" cy="47" rx="24" ry="6.5" fill="{dark}"/>'
    s += f'<clipPath id="c-junk-buoy"><path d="{body}"/></clipPath>'
    s += f'<path d="{body}" fill="{{base}}"/>'
    s += '<polygon points="30,56 70,56 70,63 30,63" fill="#FFFFFF" opacity=".9" clip-path="url(#c-junk-buoy)"/>'
    s += f'<polygon points="52,30 70,30 70,90 50,90 57,62" fill="{SHADE}" opacity=".3" clip-path="url(#c-junk-buoy)"/>'
    s += '<path d="M26 47A24 6.5 0 0 0 74 47" fill="none" stroke="{light}" stroke-width="3.2"/>'
    s += '<path d="M39 45A11.5 11.5 0 0 1 47 37.5" fill="none" stroke="#FFFFFF" stroke-width="2" opacity=".55"/>'
    s += '</g>'
    return s


def junk_dock():
    cx = cy = 50
    R = 21.5
    # свечение кольцами (r 14..48 и 14..39): проём остаётся пустым, виден фон
    s = ('<circle cx="50" cy="50" r="31" fill="none" stroke="{glow}" stroke-width="34" opacity=".12"/>'
         '<circle cx="50" cy="50" r="26.5" fill="none" stroke="{glow}" stroke-width="25" opacity=".2"/>')
    claws = ''
    for a in (25, 115, 205, 295):
        # захват: ножка + широкая лапа, в локальных координатах (вдоль радиуса, поперёк)
        pts = [(26, -5), (33, -5), (33, -8.5), (38.5, -8.5), (38.5, 8.5), (33, 8.5), (33, 5), (26, 5)]
        ar = math.radians(a)
        q = [(cx + u * math.cos(ar) - v * math.sin(ar), cy + u * math.sin(ar) + v * math.cos(ar)) for u, v in pts]
        claws += 'M' + 'L'.join(f'{x:.1f} {y:.1f}' for x, y in q) + 'Z'
    s += f'<path d="{claws}" fill="{{dark}}"/>'
    s += f'<circle cx="50" cy="50" r="{R}" fill="none" stroke="{{base}}" stroke-width="13"/>'
    x1, y1 = pol(cx, cy, 24.5, 185)
    x2, y2 = pol(cx, cy, 24.5, 285)
    s += f'<path d="M{x1:.1f} {y1:.1f}A24.5 24.5 0 0 1 {x2:.1f} {y2:.1f}" fill="none" stroke="{{light}}" stroke-width="4" opacity=".8"/>'
    seams = ''
    for a in (70, 160, 250, 340):
        ax, ay = pol(cx, cy, 16.5, a)
        bx, by = pol(cx, cy, 26.5, a)
        seams += f'M{ax:.1f} {ay:.1f}L{bx:.1f} {by:.1f}'
    s += f'<path d="{seams}" fill="none" stroke="{{dark}}" stroke-width="2" stroke-linecap="butt"/>'
    s += dots([tuple(round(v, 1) for v in pol(cx, cy, 20.5, a)) for a in (2, 47, 92, 137, 182, 227, 272, 317)], '{dark}', 3.4)
    s += '<circle cx="50" cy="50" r="15" fill="none" stroke="{dark}" stroke-width="2.4"/>'
    x1, y1 = pol(cx, cy, R, -45)
    x2, y2 = pol(cx, cy, R, 135)
    s += f'<path d="M{x1:.1f} {y1:.1f}A{R} {R} 0 0 1 {x2:.1f} {y2:.1f}" fill="none" stroke="{SHADE}" stroke-width="13" stroke-linecap="butt" opacity=".3"/>'
    lx, ly = pol(cx, cy, 36, 205)
    s += f'<circle cx="{lx:.1f}" cy="{ly:.1f}" r="5.5" fill="{WARM}" opacity=".3"/><circle cx="{lx:.1f}" cy="{ly:.1f}" r="2.8" fill="{WARM}"/>'
    s += rim(50, 50, 26.5, 2, '.5', 200, 260)
    return s


def junk_station():
    cx, cy, rx, ry = 50, 51, 36, 17

    def ep(t):
        t = math.radians(t)
        return cx + rx * math.cos(t), cy + ry * math.sin(t)

    s = glow(30)
    s += f'<g transform="rotate(-20 {cx} {cy})">'
    s += f'<path d="M{cx - rx} {cy}A{rx} {ry} 0 0 1 {cx + rx} {cy}" fill="none" stroke="{HULL}" stroke-width="7"/>'
    sp = ''.join(f'M{cx} {cy}L{x:.1f} {y:.1f}' for x, y in (ep(32), ep(148), ep(212), ep(328)))
    s += f'<path d="{sp}" fill="none" stroke="{HULL}" stroke-width="3"/>'
    s += f'<path d="M{cx} 24V79" fill="none" stroke="{HULL}" stroke-width="6.5"/>'
    s += f'<circle cx="{cx}" cy="20" r="6.5" fill="{WARM}" opacity=".3"/><circle cx="{cx}" cy="20" r="3" fill="{WARM}"/>'
    s += f'<ellipse cx="{cx}" cy="{cy}" rx="10" ry="8" fill="{{base}}"/>'
    s += f'<ellipse cx="{cx}" cy="{cy - 3}" rx="7" ry="2.4" fill="{{light}}" opacity=".9"/>'
    s += dots([(cx, 31), (cx, 38), (cx, 72)], WARM, 3.6)
    s += f'<path d="M{cx - rx} {cy}A{rx} {ry} 0 0 0 {cx + rx} {cy}" fill="none" stroke="{{base}}" stroke-width="8"/>'
    x, y = ep(78)
    s += f'<path d="M{cx + rx} {cy}A{rx} {ry} 0 0 1 {x:.1f} {y:.1f}" fill="none" stroke="{SHADE}" stroke-width="8" opacity=".3"/>'
    s += dots([tuple(round(v, 1) for v in ep(t)) for t in (58, 80, 100, 122, 146)], WARM, 3.4)
    a, b = ep(196), ep(246)
    s += f'<path d="M{a[0]:.1f} {a[1]:.1f}A{rx} {ry} 0 0 1 {b[0]:.1f} {b[1]:.1f}" fill="none" stroke="#FFFFFF" stroke-width="2" opacity=".55"/>'
    s += '</g>'
    return s


# ---------- эмблема и сцена карты ----------
def emblem():
    s = '<circle cx="50" cy="50" r="46" fill="#161B3F"/><circle cx="50" cy="50" r="46" fill="none" stroke="#FFFFFF" stroke-width="3" opacity=".25"/>'
    cx, cy, R = 43, 57, 17
    claws = ''
    for a in (45, 135, 225, 315):
        ax, ay = pol(cx, cy, R + 3, a)
        bx, by = pol(cx, cy, R + 10, a)
        claws += f'M{ax:.1f} {ay:.1f}L{bx:.1f} {by:.1f}'
    s += f'<path d="{claws}" fill="none" stroke="#6F7FA6" stroke-width="8" stroke-linecap="butt"/>'
    s += f'<circle cx="{cx}" cy="{cy}" r="{R}" fill="none" stroke="#A9B4C8" stroke-width="10"/>'
    x1, y1 = pol(cx, cy, R, -45)
    x2, y2 = pol(cx, cy, R, 135)
    s += f'<path d="M{x1:.1f} {y1:.1f}A{R} {R} 0 0 1 {x2:.1f} {y2:.1f}" fill="none" stroke="{SHADE}" stroke-width="10" stroke-linecap="butt" opacity=".3"/>'
    s += rim(cx, cy, R + 2.5, 2, '.6', 195, 260)
    s += '<circle cx="74" cy="29" r="13" fill="#FFB45C" opacity=".22"/><circle cx="74" cy="29" r="7" fill="#FFB45C"/><circle cx="74" cy="29" r="2.8" fill="#FFFFFF"/>'
    s += '<path d="M74 37V43" fill="none" stroke="#C9D2E0" stroke-width="3"/><polygon points="68,43 80,43 74,54" fill="#FF7A6B"/>'
    s += dots([(20, 26), (84, 62), (66, 82)], '#FFFFFF', 3.6, '.8')
    return s


def region():
    C1, C2 = '#8FA3C8', '#FFB45C'
    s = f'<circle cx="50" cy="50" r="46" fill="{C1}" opacity=".07"/><circle cx="50" cy="50" r="38" fill="{C1}" opacity=".09"/><circle cx="50" cy="50" r="29" fill="{C1}" opacity=".11"/>'
    s += dots([(14, 40), (86, 22), (90, 60), (30, 12), (10, 66)], '#FFFFFF', 3, '.75')
    # мир двух материков внизу
    px, py, pr = 40, 78, 19
    s += f'<circle cx="{px}" cy="{py}" r="{pr + 3}" fill="#5AAFD6" opacity=".18"/>'
    s += f'<circle cx="{px}" cy="{py}" r="{pr}" fill="#5AAFD6"/>'
    # суша — сегмент того же круга с волнистой хордой (без clipPath: в сценах карты ссылок нет)
    s += '<path d="M23.5 68.5A19 19 0 0 1 54.6 90.2Q51 84 45 82.5T37 74.5T23.5 68.5Z" fill="#E9B872"/><circle cx="48" cy="70" r="4" fill="#7DBE6A"/>'
    s += '<path d="M54.6 90.2Q51 84 45 82.5T37 74.5T23.5 68.5" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" opacity=".8"/>'
    s += crescent(px, py, pr) + rim(px, py, pr * .82)
    # станция-колесо
    cx, cy, rx, ry = 52, 34, 26, 12
    s += f'<circle cx="{cx}" cy="{cy}" r="25" fill="{C2}" opacity=".08"/>'
    s += f'<g transform="rotate(-18 {cx} {cy})" fill="none" stroke-linecap="round">'
    s += f'<path d="M{cx - rx} {cy}A{rx} {ry} 0 0 1 {cx + rx} {cy}" stroke="#7183A4" stroke-width="5"/>'
    s += f'<path d="M{cx} {cy}L{cx - 22} {cy - 6.5}M{cx} {cy}L{cx + 22} {cy - 6.5}M{cx} {cy}L{cx - 22} {cy + 6.5}M{cx} {cy}L{cx + 22} {cy + 6.5}" stroke="#7183A4" stroke-width="2.4"/>'
    s += f'<path d="M{cx} {cy - 19}V{cy + 19}" stroke="#7183A4" stroke-width="5"/>'
    s += f'<ellipse cx="{cx}" cy="{cy}" rx="7.5" ry="6" fill="#E6E9FF"/>'
    s += f'<path d="M{cx - rx} {cy}A{rx} {ry} 0 0 0 {cx + rx} {cy}" stroke="#E6E9FF" stroke-width="5.6"/>'
    s += f'<path d="M{cx + rx} {cy}A{rx} {ry} 0 0 1 {cx + 5} {cy + 11.8}" stroke="{SHADE}" stroke-width="5.6" opacity=".3"/>'
    pts = [(cx + rx * math.cos(math.radians(t)), cy + ry * math.sin(math.radians(t))) for t in (60, 85, 110, 135)]
    s += ''.join(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="1.6" fill="{C2}" stroke="none"/>' for x, y in pts)
    s += f'<circle cx="{cx}" cy="{cy - 22}" r="5" fill="{C2}" opacity=".3" stroke="none"/><circle cx="{cx}" cy="{cy - 22}" r="2.4" fill="{C2}" stroke="none"/>'
    s += '</g>'
    # два контейнера на тросе
    s += f'<path d="M70 46Q80 54 80 64L74 78" fill="none" stroke="{C1}" stroke-width="2" stroke-linecap="round" opacity=".9"/>'
    for (x, y, rot, col, dk) in ((80, 64, -24, '#E07A4F', '#B4532B'), (74, 79, 14, '#FFB45C', '#D98A2E')):
        s += f'<g transform="rotate({rot} {x} {y})"><rect x="{x - 8}" y="{y - 5}" width="16" height="10" rx="1" fill="{col}"/>'
        s += f'<path d="M{x - 3.5} {y - 2.5}V{y + 3}M{x + 1} {y - 2.5}V{y + 3}M{x + 5} {y - 2.5}V{y + 3}" stroke="{dk}" stroke-width="2" stroke-linecap="round"/>'
        s += f'<polygon points="{x + 8},{y - 2} {x + 8},{y + 5} {x - 3},{y + 5}" fill="{SHADE}" opacity=".3"/></g>'
    return s


# ---------- данные ----------
def hx(rgb):
    return '#' + ''.join(f'{round(max(0, min(1, v)) * 255):02X}' for v in rgb)


def shift(col, dl=0.0, dh=0.0):
    r, g, b = (int(col[i:i + 2], 16) / 255 for i in (1, 3, 5))
    h, l, s = colorsys.rgb_to_hls(r, g, b)
    return hx(colorsys.hls_to_rgb((h + dh / 360) % 1, max(0, min(1, l + dl)), s))


def palette(base):
    return {'base': base, 'light': shift(base, .12), 'dark': shift(base, -.18), 'glow': shift(base, .12)}


#        id, название, kind, tier, base, сдвиг оттенка 2-й палитры (None — одна), hit_r, рисунок
SPECIES = [
    ('planet-twin', 'Мир двух материков', 'planet', 'common', '#5AAFD6', 25, 28, planet_twin),
    ('planet-dusk', 'Сумеречный мир', 'planet', 'rare', '#F0C987', -25, 28, planet_dusk),
    ('planet-rogue', 'Бродячая планета', 'planet', 'common', '#FFB45C', 22, 28, planet_rogue),
    ('ast-moored', 'Причальный астероид', 'asteroid', 'common', '#A89A8A', 25, 27, ast_moored),
    ('junk-container', 'Грузовой контейнер', 'junk', 'common', '#E07A4F', None, 30, junk_container),
    ('junk-module', 'Жилой модуль', 'junk', 'common', '#C9D2E0', None, 30, junk_module),
    ('junk-panel', 'Солнечная панель', 'junk', 'common', '#6C9BEE', None, 32, junk_panel),
    ('junk-buoy', 'Навигационный буй', 'junk', 'common', '#FF7A6B', None, 28, junk_buoy),
    ('junk-dock', 'Стыковочное кольцо', 'junk', 'common', '#A9B4C8', None, 32, junk_dock),
    ('junk-station', 'Орбитальная станция', 'junk', 'rare', '#E6E9FF', None, 34, junk_station),
]


def main():
    os.makedirs(os.path.join(HERE, 'bodies'), exist_ok=True)
    out = []
    for sid, name, kind, tier, base, dh, hit, fn in SPECIES:
        svg = SVG + fn() + '</svg>'
        n = svg.count('<circle') + svg.count('<path') + svg.count('<polygon') + svg.count('<ellipse') + svg.count('<rect')
        size = len(svg.encode())
        assert n <= 30 and size <= 3072, (sid, n, size)
        with open(os.path.join(HERE, 'bodies', sid + '.svg'), 'w') as f:
            f.write(svg)
        pals = [palette(base)] + ([palette(shift(base, dh=dh))] if dh is not None else [])
        out.append({'id': sid, 'name': name, 'kind': kind, 'tier': tier, 'palettes': pals,
                    'hx': None, 'hy': None, 'hit_r': hit, 'sizes': ['S', 'M', 'L'], 'sector': None})
        print(f'{sid:16} элементов {n:2}  {size} Б')
    for fname, body in (('emblem.svg', emblem()), ('region.svg', region())):
        tag = SVG if fname == 'emblem.svg' else '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">'
        svg = tag + body + '</svg>'
        with open(os.path.join(HERE, fname), 'w') as f:
            f.write(svg)
        print(f'{fname:16} {len(svg.encode())} Б')
    with open(os.path.join(HERE, 'species.json'), 'w') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
        f.write('\n')


if __name__ == '__main__':
    main()
