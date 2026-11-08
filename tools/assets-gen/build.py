import sys, os, re, json, colorsys, subprocess, xml.etree.ElementTree as ET, importlib
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from meta import META, BATCHES
import tempfile, shutil
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get('COSMO_ASSETS_OUT') or os.path.normpath(os.path.join(HERE, '..', '..', 'assets'))
RND = tempfile.mkdtemp(prefix='cosmo-render-')
for _d in ('bodies', 'fx', 'bg', 'icons', 'emblems'): os.makedirs(os.path.join(ROOT, _d), exist_ok=True)
MI = {m[0]: m for m in META}

def h2rgb(h): h = h.lstrip('#'); return tuple(int(h[i:i+2], 16) / 255 for i in (0, 2, 4))
def rgb2h(r, g, b): return '#%02X%02X%02X' % tuple(max(0, min(255, round(v * 255))) for v in (r, g, b))
def adj(hexc, dh=0, dl=0, ds=0):
    r, g, b = h2rgb(hexc); h, l, s = colorsys.rgb_to_hls(r, g, b)
    h = (h + dh / 360) % 1; l = max(.08, min(.97, l + dl)); s = max(0, min(1, s + ds))
    return rgb2h(*colorsys.hls_to_rgb(h, l, s))

def palettes(m):
    _, name, kind, tier, base, second, shift, ddark = m[:8]
    def mk(b, sec, sh):
        b2 = adj(b, sh); s2 = adj(sec, sh) if sec else None
        return {'base': b2, 'light': s2 or adj(b2, 0, .12), 'dark': adj(b2, 0, -ddark), 'glow': adj(b2, 0, .12)}
    p0 = {'base': base, 'light': second or adj(base, 0, .12), 'dark': adj(base, 0, -ddark), 'glow': adj(base, 0, .12)}
    if kind in ('junk', 'anomaly', 'ship'): return [p0]
    return [p0, mk(base, second, shift)]

def load_bodies():
    d = {}
    for i in range(1, 6):
        try: mod = importlib.import_module('b%d' % i)
        except ModuleNotFoundError: continue
        d.update(mod.BODIES)
    return d

def make_svg(id_, fn):
    r = fn(id_)
    elems, defs = (r if isinstance(r, tuple) else (r, ''))
    from lib import svg
    return svg(id_, elems, defs)

def validate(id_, text):
    errs = []
    if len(text.encode()) > 3072: errs.append('size %d > 3072' % len(text.encode()))
    root = ET.fromstring(text)
    els = [e for e in root.iter() if e is not root]
    if len(els) > 30: errs.append('elements %d > 30' % len(els))
    bad = {'linearGradient', 'radialGradient', 'filter', 'mask', 'text', 'image', 'pattern', 'style', 'script', 'foreignObject'}
    for e in els:
        t = e.tag.split('}')[1]
        if t in bad: errs.append('forbidden <%s>' % t)
        sw = e.get('stroke-width')
        if sw and float(sw) < 2: errs.append('stroke-width %s < 2' % sw)
        i = e.get('id')
        if i and not i.startswith(id_): errs.append('id %s without prefix' % i)
        for k, v in e.attrib.items():
            if 'url(' in v and (k != 'clip-path'): errs.append('url() in %s' % k)
    if '{base}' not in text and id_ not in ('star-gem',): errs.append('no {base}')
    return errs, len(els)

def subst(text, pal):
    for k, v in pal.items(): text = text.replace('{%s}' % k, v)
    return text

def render(text, px, out):
    p = subprocess.run(['rsvg-convert', '-w', str(px), '-h', str(px), '-o', out], input=text.encode(), capture_output=True)
    if p.returncode: raise RuntimeError(p.stderr.decode())

def extent(id_, text):
    if not shutil.which('rsvg-convert'): return []
    from PIL import Image
    pal = palettes(MI[id_])[0]; render(subst(text, pal), 200, RND + '/e.png')
    im = Image.open(RND + '/e.png').convert('RGBA'); bb = im.getchannel('A').point(lambda v: 255 if v > 6 else 0).getbbox()
    warn = []
    if bb[0] < 1 or bb[1] < 1 or bb[2] > 199 or bb[3] > 199: warn.append('touches edge %s' % (bb,))
    if MI[id_][2] not in ('comet', 'meteor'):
        r = max(abs(bb[0] / 2 - 50), abs(bb[2] / 2 - 50), abs(bb[1] / 2 - 50), abs(bb[3] / 2 - 50))
        if r > 48.5: warn.append('extent %.0f > 48' % r)
    return warn

def write_all(ids=None, verbose=True):
    bodies = load_bodies(); bad = 0
    for id_ in (ids or list(bodies)):
        text = make_svg(id_, bodies[id_])
        errs, cnt = validate(id_, text)
        errs += extent(id_, open('%s/bodies/%s.svg' % (ROOT, id_), 'w').write(text) and text or text)
        open('%s/bodies/%s.svg' % (ROOT, id_), 'w').write(text)
        if verbose: print('%-16s %4dB %2d el %s' % (id_, len(text.encode()), cnt, ('ERR: ' + '; '.join(errs)) if errs else 'ok'))
        bad += bool(errs)
    return bad

def sheet(ids, name, px=200, small=(80, 60), bg='#0B1026', pi=0, cols=5):
    from PIL import Image, ImageDraw
    bodies_dir = ROOT + '/bodies'
    rows = (len(ids) + cols - 1) // cols
    cw, ch = px + 10, px + 22 + 8 + 80
    img = Image.new('RGB', (cols * cw, rows * ch), bg); dr = ImageDraw.Draw(img)
    for k, id_ in enumerate(ids):
        text = open('%s/%s.svg' % (bodies_dir, id_)).read()
        pal = palettes(MI[id_])[min(pi, len(palettes(MI[id_])) - 1)]
        t = subst(text, pal); x0, y0 = (k % cols) * cw, (k // cols) * ch
        render(t, px, RND + '/t.png'); im = Image.open(RND + '/t.png').convert('RGBA'); img.paste(im, (x0 + 5, y0 + 18), im)
        dr.text((x0 + 6, y0 + 3), id_, fill='#FFFFFF')
        xx = x0 + 5
        for s in small:
            render(t, s, RND + '/t.png'); im = Image.open(RND + '/t.png').convert('RGBA'); img.paste(im, (xx, y0 + 18 + px + 4), im); xx += s + 6
    img.save(RND + '/' + name)

if __name__ == '__main__':
    cmd = sys.argv[1]
    if cmd == 'batch':
        b = int(sys.argv[2]); ids = BATCHES[b]
        bad = write_all(ids); sheet(ids, 'batch%d.png' % b, pi=int(sys.argv[3]) if len(sys.argv) > 3 else 0)
    elif cmd == 'one':
        ids = sys.argv[2].split(','); write_all(ids); sheet(ids, 'one.png', px=300, cols=min(len(ids), 3))
