"""Полная пересборка ассетов: тела -> FX/фоны/иконки/эмблемы -> species.json -> preview.html.

Запуск:  python3 tools/assets-gen/generate.py
Выход в другую папку (для сверки):  COSMO_ASSETS_OUT=/tmp/assets-check python3 tools/assets-gen/generate.py
"""
import os, sys, runpy
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import build

bad = build.write_all()
if bad:
    sys.exit('Ошибки валидации тел: %d' % bad)
for step in ('assets_misc.py', 'make_species.py', 'make_preview.py'):
    print('==', step)
    runpy.run_path(os.path.join(HERE, step), run_name='__main__')
print('Готово ->', build.ROOT)
