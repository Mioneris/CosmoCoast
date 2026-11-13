"""Проверка правил to-drawing.md для черновиков тел (запрос №9).

Запуск из корня репо:  python3 docs/labs/sectors/grow-2-4/check.py
Правила: viewBox 0 0 100 100; без градиентов, фильтров, масок, текста, растра; ≤ 30 элементов,
≤ 3 КБ; линии ≥ 2 ед.; плейсхолдеры {base} {light} {dark} {glow}; id внутри файла с префиксом id тела;
species.json: поля, тир, палитры, hit_r, hx/hy у метеоров.
"""
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
BAD = re.compile(r"<(linearGradient|radialGradient|filter|mask|text|image|style|script|foreignObject)\b")
HEX = re.compile(r"^#[0-9A-Fa-f]{6}$")
bad = []


def err(sid, msg):
    bad.append(f"{sid}: {msg}")


sp = json.load(open(os.path.join(HERE, "species.json")))
ids = [s["id"] for s in sp]
assert len(sp) == 12 and len(set(ids)) == 12, "ожидалось 12 уникальных id"
old = {s["id"] for s in json.load(open(os.path.join(HERE, "..", "..", "..", "..", "assets", "species.json")))}
for s in sp:
    sid = s["id"]
    if sid in old:
        err(sid, "id уже есть в assets/species.json")
    svg = open(os.path.join(HERE, "bodies", sid + ".svg")).read()
    els = svg.count("<") - svg.count("</") - 1
    if len(svg.encode()) > 3072:
        err(sid, f"{len(svg.encode())} Б > 3072")
    if els > 30:
        err(sid, f"{els} элементов > 30")
    if 'viewBox="0 0 100 100"' not in svg:
        err(sid, "нет viewBox 0 0 100 100")
    if BAD.search(svg) or "url(#" in svg and "clip-path" not in svg:
        err(sid, "запрещённый элемент")
    for m in re.finditer(r'stroke-width="([\d.]+)"', svg):
        if float(m.group(1)) < 2:
            err(sid, f"линия {m.group(1)} < 2")
    for m in re.finditer(r'<circle[^>]*\br="([\d.]+)"', svg):
        if float(m.group(1)) < 1.5 and 'fill="none"' not in m.group(0):
            err(sid, f"деталь r={m.group(1)} < 1.5")
    for ph in ("{base}", "{glow}"):
        if ph not in svg:
            err(sid, f"нет плейсхолдера {ph}")
    for m in re.finditer(r'\bid="([^"]+)"', svg):
        if not m.group(1).startswith(sid):
            err(sid, f"id {m.group(1)} без префикса")
    rest = re.sub(r"\{(base|light|dark|glow)\}", "", svg)
    if "{" in rest:
        err(sid, "неизвестный плейсхолдер")
    if s["tier"] not in ("common", "rare"):
        err(sid, "тир")
    if not 1 <= len(s["palettes"]) <= 2 or (s["kind"] in ("junk", "anomaly")) != (len(s["palettes"]) == 1):
        err(sid, "число палитр")
    for p in s["palettes"]:
        if not all(HEX.match(p[k]) for k in ("base", "light", "dark", "glow")):
            err(sid, "палитра не #RRGGBB")
    head = s["kind"] in ("comet", "meteor")
    if head != (s["hx"] is not None and 64 <= s["hx"] <= 72 and 64 <= s["hy"] <= 72):
        err(sid, "hx/hy")
    if not 13 <= s["hit_r"] <= 36 or s["sector"] not in (2, 3, 4):
        err(sid, "hit_r/sector")
print("\n".join(bad) if bad else "OK: 12 тел, все правила выполнены")
sys.exit(1 if bad else 0)
