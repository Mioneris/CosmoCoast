// Ф14: красная точка вкладки «Музыка», состояния строк треков, очередь прогрева экранов, правило «спящий экран не открыт»,
// подпись вкладки (26), геометрия вкладок и области «Тем».
import { describe, expect, it } from 'vitest';
import type { ShopItem } from '../../src/core/game-core';
import { SCREEN_LAYOUT, THEMES_LAYOUT, ATLAS_LAYOUT, ZONE } from '../../src/game/layout';
import { canOpenScreenNow, isScreenOpen, sceneState, type ScreenStates } from '../../src/game/model/screen-rules';
import { itemView, musicDot, trackAction, trackRowView } from '../../src/game/model/shop-model';
import { tabLabelFits, TAB_FONT_SIZE, TAB_PADDING } from '../../src/game/model/tab-fit';
import { WarmupQueue } from '../../src/game/model/warmup-queue';
import en from '../../locales/en.json';
import ru from '../../locales/ru.json';

const item = (id: string, price: number, fields: Partial<ShopItem> = {}): ShopItem => ({ id, price, owned: false, current: false, adUnlock: true, ...fields });

describe('musicDot: точка на вкладке «Музыка»', () => {
  const items = [item('a', 0, { owned: true, current: true }), item('b', 300), item('c', 900), item('d', 1500)];

  it('горит, пока пыли хватает на самый дешёвый некупленный трек', () => {
    expect(musicDot(items, 300)).toBe(true);
    expect(musicDot(items, 99999)).toBe(true);
  });

  it('не горит, если пыли меньше самого дешёвого', () => {
    expect(musicDot(items, 299)).toBe(false);
    expect(musicDot(items, 0)).toBe(false);
  });

  it('купленный дешёвый трек не считается: цена берётся у следующего', () => {
    const afterBuy = [item('a', 0, { owned: true }), item('b', 300, { owned: true, current: true }), item('c', 900), item('d', 1500)];
    expect(musicDot(afterBuy, 500)).toBe(false);
    expect(musicDot(afterBuy, 900)).toBe(true);
  });

  it('все куплены или нет цен — точки нет', () => {
    expect(musicDot([item('a', 0, { owned: true }), item('b', 300, { owned: true })], 99999)).toBe(false);
    expect(musicDot([item('a', Number.POSITIVE_INFINITY)], 99999)).toBe(false);
    expect(musicDot([], 99999)).toBe(false);
  });
});

describe('строка трека: флаги и действия', () => {
  const view = (fields: Partial<ShopItem>, dust: number, rewarded: boolean) => itemView(item('t', 300, fields), dust, rewarded);

  it('играющий: подсветка и эквалайзер, кнопок нет', () => {
    const r = trackRowView(view({ owned: true, current: true }, 0, true), false);
    expect(r).toMatchObject({ highlighted: true, showPlaying: true, showSelect: false, showPrice: false, showLabel: false, showRewarded: false });
  });

  it('купленный: кнопка «Выбрать»', () => {
    const r = trackRowView(view({ owned: true }, 0, true), false);
    expect(r).toMatchObject({ showSelect: true, showLabel: true, showPrice: false, showRewarded: false, alpha: 1 });
  });

  it('закрытый: цена, rewarded по рекламе; без пыли α .5', () => {
    expect(trackRowView(view({}, 100, true), false)).toMatchObject({ showPrice: true, showRewarded: true, alpha: 0.5, price: 300 });
    expect(trackRowView(view({}, 300, false), false)).toMatchObject({ showPrice: true, showRewarded: false, alpha: 1 });
  });

  it('на время буферизации превью вместо ноты дуга', () => {
    expect(trackRowView(view({}, 0, false), true).showNote).toBe(false);
    expect(trackRowView(view({}, 0, false), false).showNote).toBe(true);
  });

  it('действия: покупка только при хватке пыли, rewarded только у закрытого, строка закрытого — превью', () => {
    expect(trackAction(view({}, 300, true), 'button')).toBe('buy');
    expect(trackAction(view({}, 299, true), 'button')).toBe('none');
    expect(trackAction(view({}, 0, true), 'rewarded')).toBe('rewarded');
    expect(trackAction(view({}, 0, false), 'rewarded')).toBe('none');
    expect(trackAction(view({ owned: true }, 0, true), 'rewarded')).toBe('none');
    expect(trackAction(view({ owned: true }, 0, true), 'button')).toBe('select');
    expect(trackAction(view({ owned: true }, 0, true), 'row')).toBe('select');
    expect(trackAction(view({}, 0, true), 'row')).toBe('preview');
    expect(trackAction(view({ owned: true, current: true }, 0, true), 'button')).toBe('none');
    expect(trackAction(view({ owned: true, current: true }, 0, true), 'row')).toBe('none');
  });
});

describe('WarmupQueue: прогрев порциями', () => {
  it('шаги идут по порядку, в кадр — не дольше бюджета', () => {
    const q = new WarmupQueue();
    let now = 0;
    const log: string[] = [];
    for (const name of ['a', 'b', 'c', 'd', 'e']) {
      q.add(name, () => {
        log.push(name);
        now += 3; // каждый шаг стоит 3 мс
      });
    }
    expect(q.run(8, () => now)).toBe(3); // 0 → 3 → 6 → 9: на 9 мс бюджет 8 вышел
    expect(log).toEqual(['a', 'b', 'c']);
    expect(q.remaining).toBe(2);
    expect(q.run(8, () => now)).toBe(2);
    expect(q.done).toBe(true);
    expect(log).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('длинный шаг не вешает очередь: хотя бы один шаг за вызов', () => {
    const q = new WarmupQueue();
    let now = 0;
    q.add('long', () => (now += 50));
    q.add('next', () => undefined);
    expect(q.run(8, () => now)).toBe(1);
    expect(q.remaining).toBe(1);
  });

  it('пустая очередь — 0 шагов; flush достраивает остаток', () => {
    const q = new WarmupQueue();
    expect(q.run(8, () => 0)).toBe(0);
    const log: number[] = [];
    for (let i = 0; i < 4; i++) q.add(`s${i}`, () => log.push(i));
    q.run(0, () => 0);
    expect(q.flush()).toBe(3);
    expect(log).toEqual([0, 1, 2, 3]);
    expect(q.done).toBe(true);
  });

  it('шаг может поставить следующий шаг сразу за собой', () => {
    const q = new WarmupQueue();
    const log: string[] = [];
    q.add('a', () => {
      log.push('a');
      q.addNext('a2', () => log.push('a2'));
    });
    q.add('b', () => log.push('b'));
    q.flush();
    expect(log).toEqual(['a', 'a2', 'b']);
  });
});

describe('спящий экран не открыт', () => {
  const states = (fields: Partial<ScreenStates>): ScreenStates => ({ game: 'running', pause: 'absent', atlas: 'sleeping', themes: 'sleeping', ...fields });

  it('коды Phaser: RUNNING 5, PAUSED 6, SLEEPING 7, остальное — отсутствует', () => {
    expect(sceneState(5)).toBe('running');
    expect(sceneState(6)).toBe('paused');
    expect(sceneState(7)).toBe('sleeping');
    for (const code of [0, 1, 2, 3, 4, 8, 9, undefined]) expect(sceneState(code)).toBe('absent');
  });

  it('открыт только идущий экран', () => {
    expect(isScreenOpen('running')).toBe(true);
    for (const s of ['sleeping', 'paused', 'absent'] as const) expect(isScreenOpen(s)).toBe(false);
  });

  it('спящие атлас и «Темы» не мешают открыть экран; идущий — мешает', () => {
    expect(canOpenScreenNow(states({}))).toBe(true);
    expect(canOpenScreenNow(states({ atlas: 'running' }))).toBe(false);
    expect(canOpenScreenNow(states({ themes: 'running' }))).toBe(false);
    expect(canOpenScreenNow(states({ pause: 'running' }))).toBe(false);
    expect(canOpenScreenNow(states({ game: 'paused' }))).toBe(false);
  });
});

describe('подпись вкладки: один размер 26 на всех трёх', () => {
  // ширина линейна по размеру; 0,6 em на знак — консервативнее живого Nunito 800
  const measure = (content: string, size: number): number => content.length * size * 0.6;
  const width = SCREEN_LAYOUT.tabs.width;
  const room = width - 2 * TAB_PADDING;

  it('размер 26 и в данных раскладки, и в модели', () => {
    expect(TAB_FONT_SIZE).toBe(26);
    expect(SCREEN_LAYOUT.tabs.fontSize).toBe(26);
  });

  it('RU и EN подписи вкладок влезают в 132 px при размере 26', () => {
    for (const lang of [ru, en] as const) {
      for (const key of ['ui.atlas.tab.cards', 'ui.atlas.tab.sectors', 'ui.atlas.tab.music'] as const) {
        const label = lang[key];
        expect(tabLabelFits(measure, label, width), `${key}: ${label}`).toBe(true);
        expect(measure(label, TAB_FONT_SIZE)).toBeLessThanOrEqual(room);
      }
    }
  });

  it('границы: ровно по ширине влезает, на px больше — нет', () => {
    expect(tabLabelFits(() => room, 'x', width)).toBe(true);
    expect(tabLabelFits(() => room + 1, 'x', width)).toBe(false);
  });
});

describe('раскладка Ф14', () => {
  it('три вкладки 156×56, зазор 12, x 24/192/360, y 116..172, правый край 516', () => {
    const t = SCREEN_LAYOUT.tabs;
    expect(t.lefts).toEqual([24, 192, 360]);
    expect([t.width, t.height, t.y]).toEqual([156, 56, 116]);
    for (let i = 1; i < t.lefts.length; i++) expect((t.lefts[i] ?? 0) - (t.lefts[i - 1] ?? 0) - t.width).toBe(12);
    expect((t.lefts[2] ?? 0) + t.width).toBe(516);
    expect(t.dotSize).toBe(12);
  });

  it('«Музыка» — область y 188..936 как у «Сектора»; «Темы» — y 116..936', () => {
    expect(ATLAS_LAYOUT.musicArea).toMatchObject({ y: 188, height: 748 });
    expect(ATLAS_LAYOUT.musicArea.y + ATLAS_LAYOUT.musicArea.height).toBe(936);
    expect(ATLAS_LAYOUT.musicArea.y + ATLAS_LAYOUT.musicArea.height).toBe(ATLAS_LAYOUT.sectorsArea.y + ATLAS_LAYOUT.sectorsArea.height);
    expect(THEMES_LAYOUT.area).toMatchObject({ y: 116, height: 820, width: ZONE.width });
    expect(THEMES_LAYOUT.area.y + THEMES_LAYOUT.area.height).toBe(936);
  });
});
