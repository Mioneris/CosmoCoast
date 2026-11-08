import os
import sys, os, itertools, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build
from PIL import Image
def mask(id_, px=60, thr=90, rot=0):
    t = open('%s/bodies/%s.svg' % (build.ROOT, id_)).read()
    pal = dict(build.palettes(build.MI[id_])[0]); pal['glow'] = 'none'
    build.render(build.subst(t, pal), px, build.RND + '/m.png')
    a = np.array(Image.open(build.RND + '/m.png').convert('RGBA'))[:, :, 3]
    return a >= thr
if __name__ == '__main__':
    ids = [m[0] for m in build.META]
    M = {i: mask(i) for i in ids}
    res = []
    for a, b in itertools.combinations(ids, 2):
        inter = (M[a] & M[b]).sum(); uni = (M[a] | M[b]).sum()
        res.append((inter / uni, a, b))
    res.sort(reverse=True)
    for r, a, b in res[:22]: print('%.2f %s ~ %s' % (r, a, b))
    print('areas:', {i: int(M[i].sum()) for i in ids if M[i].sum() < 150})
