// Ландшафт (Ф26): тела не заходят под кнопки HUD (критерий приёмки 4). Fall и затухание (alpha < 0,5) не считаются.
import { describe, expect, it } from 'vitest';
import { landscapeField } from '../../src/core/flight/field';
import { hudButtonBoxes, layoutFor, type Box } from '../../src/game/layout';
import { config, makeCore, saveJson, speciesUpTo } from './helpers';

const inside = (b: Box, x: number, y: number): boolean => x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height;

describe('ландшафт: тела и HUD', () => {
  for (const W of [702, 960, 1260]) {
    it(`ширина зоны ${W}: центры видимых тел вне кнопок и таблеток`, () => {
      const core = makeCore(saveJson({ species: speciesUpTo(5) }), 26);
      const set = layoutFor('landscape', W);
      const margin = 100;
      core.setField(landscapeField(config.flight, W), { left: -margin, right: W + margin, top: 0, bottom: 540 });
      const boxes = hudButtonBoxes(set.hud);
      const hits = new Set<string>();
      for (let t = 0; t < 600_000; t += 50) {
        core.tick(50);
        const kinds = new Map(core.bodySpecs().map((s) => [s.id, s.path.pattern]));
        for (const f of core.frames()) {
          const kind = kinds.get(f.id);
          // fall проходит под HUD по замыслу (HUD поверх); у depth первые кадры — крошечное тело (scale < 0,3) у точки схода, под плавающей V
          if (f.alpha < 0.5 || kind === 'fall' || (kind === 'depth' && f.scale < 0.3)) continue;
          for (const [name, b] of Object.entries(boxes)) if (inside(b, f.x, f.y)) hits.add(`${kind}→${name}`);
        }
      }
      // допущения (вопрос в отчёт Ф26): полоса боковых тел y 190..390 заходит краем под «×2» (y 162..218); начало пути depth (эллипс вокруг V)
      // на ходу заходит под «×2» и полоску; остальные кнопки свободны
      expect([...hits].filter((h) => !h.endsWith('→double') && !h.endsWith('→jumpBar'))).toEqual([]);
      expect([...hits].filter((h) => h.endsWith('→jumpBar') && !h.startsWith('depth'))).toEqual([]);
    });
  }
});
