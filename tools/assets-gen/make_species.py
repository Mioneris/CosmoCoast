import os
import sys, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build
from meta import META
OVR = {'star-gem': [{'base': '#FFFFFF', 'light': '#FFFFFF', 'dark': '#C9D3F0', 'glow': '#BFD0FF'}, {'base': '#FFF4FB', 'light': '#FFFFFF', 'dark': '#F0C9E0', 'glow': '#FFC9EC'}]}
SECT = {
 1: 'comet-ice comet-fire star-yellow star-orange planet-rock planet-ice ast-rock meteor',
 2: 'comet-wide star-blue planet-gas planet-ring planet-desert ast-iron ast-ice junk-satellite anom-water',
 3: 'comet-emerald star-red comet-crystal comet-lava star-pulsar planet-ocean planet-jungle ast-swarm junk-stage junk-capsule',
 4: 'comet-spiral star-binary star-spiky planet-lava planet-glass planet-spiky planet-iron ast-gold meteor-bolide junk-probe anom-eye',
 5: 'comet-ghost star-gem blackhole planet-toxic planet-crystal planet-dead planet-split ast-geode anom-wormhole ship-shuttle ship-ufo ship-organic'}
SEC = {i: k for k, v in SECT.items() for i in v.split()}
assert len(SEC) == 50 and set(SEC) == {m[0] for m in META}
ONLY = {'planet-rock': ['S', 'M'], 'planet-ice': ['S', 'M'], 'planet-gas': ['L'], 'star-red': ['L'], 'star-yellow': ['S', 'M'], 'star-orange': ['S', 'M']}
# hit_r: радиус зоны попадания в единицах бокса 100 (центр hx,hy у комет/метеоров, иначе 50,50).
# Базовое значение — p90 расстояния видимой маски (без свечения и хвоста) до центра, зажато в 20..32;
# для комет и метеоров — радиус головы вручную; крупные тела (кольца, рой, корабли) — вручную.
HIT = {
 'comet-ice': 18, 'comet-fire': 17, 'comet-wide': 13, 'comet-emerald': 19, 'comet-crystal': 24, 'comet-lava': 17,
 'comet-spiral': 15, 'comet-ghost': 22, 'meteor': 18, 'meteor-bolide': 19,
 'star-yellow': 30, 'star-orange': 27, 'star-blue': 30, 'star-red': 27, 'star-pulsar': 27, 'star-binary': 28,
 'star-spiky': 28, 'star-gem': 27, 'blackhole': 36,
 'planet-rock': 25, 'planet-ice': 25, 'planet-gas': 27, 'planet-ring': 36, 'planet-lava': 26, 'planet-ocean': 25,
 'planet-glass': 26, 'planet-spiky': 32, 'planet-desert': 26, 'planet-jungle': 28, 'planet-toxic': 25,
 'planet-iron': 26, 'planet-crystal': 32, 'planet-dead': 25, 'planet-split': 28,
 'ast-rock': 20, 'ast-iron': 24, 'ast-ice': 21, 'ast-swarm': 32, 'ast-gold': 24, 'ast-geode': 29,
 'junk-satellite': 32, 'junk-stage': 29, 'junk-capsule': 25, 'junk-probe': 32,
 'anom-water': 24, 'anom-eye': 27, 'anom-wormhole': 30,
 'ship-shuttle': 30, 'ship-ufo': 32, 'ship-organic': 32}
assert set(HIT) == {m[0] for m in META}
out = []
for m in META:
    id_, name, kind, tier, base, second, shift, ddark, hx, hy, sizes = m
    pals = OVR.get(id_) or build.palettes(m)
    out.append({'id': id_, 'name': name, 'kind': kind, 'tier': tier, 'palettes': pals, 'hx': hx, 'hy': hy, 'hit_r': HIT[id_], 'sizes': ONLY.get(id_, ['S', 'M', 'L']), 'sector': SEC[id_]})
json.dump(out, open(build.ROOT + '/species.json', 'w'), ensure_ascii=False, indent=1)
print(len(out), 'species')
