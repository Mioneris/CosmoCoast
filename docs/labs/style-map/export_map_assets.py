"""Экспорт ассетов карты галактики из эскизов «Стиля» (sketch.py) в assets/map/.
Штаб, 10.11.2026: «Рисование» по запросу №7 не нужно — сцены «Стиля» уже в лимитах.
Запуск из корня репо: python3 docs/labs/style-map/export_map_assets.py
Детерминированно (сиды из sketch.py: река 11 и 3, край тумана 5)."""
import random, re, sys, os
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', '..', '..', 'assets', 'map')
src = open(os.path.join(HERE, 'sketch.py')).read()
src = src.split('# ---- scene ----')[0] + src[src.index('def catmull'):src.index('def bgstars')]
sys.argv = ['x', OUT, os.path.join(HERE, '..', '..', '..', 'assets', 'emblems')]
g = {}
exec(src, g)
c = g['c']
os.makedirs(OUT, exist_ok=True)
def write(name, view, body):
    open(os.path.join(OUT, name + '.svg'), 'w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{view}">{body}</svg>')
for k in range(1, 6):
    write(f'region-{k}', '0 0 100 100', g['ART'][k]())
# Река: координаты холста, viewBox 0 188 540 748; плюс 60 фоновых точек.
r = random.Random(3)
bg = ''.join(c(r.uniform(8, 532), r.uniform(192, 932), r.choice([1, 1, 1.4]), '#CFE0FF', r.choice([.2, .3, .45])) for _ in range(60))
s = g['river']() + bg
s = re.sub(r'(c[xy])="(-?\d+\.\d)"', lambda m: f'{m.group(1)}="{round(float(m.group(2)))}"', s)
s = re.sub(r'd="([^"]*)"', lambda m: 'd="' + re.sub(r'-?\d+\.\d+', lambda n: str(round(float(n.group(0)))), m.group(1)) + '"', s)
s = s.replace(' opacity="1"', '').replace('r="1.0"', 'r="1"').replace('0.', '.')
write('river', '0 188 540 748', s)
# Край туманного фронта 540×160, линия края y 130 (как fog_wall в sketch.py при e = 130).
e = 130; rr = random.Random(5); FB = '#1A1F3D'
s = f'<rect x="-10" y="0" width="560" height="{e - 50}" fill="{FB}"/>'
x = -40
while x < 580:
    q = rr.uniform(46, 74); s += c(x, e - 50 + rr.uniform(-14, 10), q, FB); x += q * rr.uniform(.9, 1.3)
x = -30
while x < 580:
    q = rr.uniform(28, 44); s += c(x, e - 22 + rr.uniform(-10, 8), q, '#232A52'); x += q * rr.uniform(1.2, 1.8)
for _ in range(9):
    s += f'<ellipse cx="{rr.uniform(0, 540):.0f}" cy="{e + rr.uniform(-6, 26):.0f}" rx="{rr.uniform(55, 110):.0f}" ry="{rr.uniform(7, 13):.0f}" fill="#323A6A" opacity="{rr.choice([.25, .32, .4])}"/>'
for _ in range(5):
    s += f'<ellipse cx="{rr.uniform(0, 540):.0f}" cy="{e - rr.uniform(8, 30):.0f}" rx="{rr.uniform(60, 120):.0f}" ry="{rr.uniform(8, 14):.0f}" fill="#2C3463" opacity=".55"/>'
write('fog-edge', '0 0 540 160', s)
print('ok', sorted(os.listdir(OUT)))
