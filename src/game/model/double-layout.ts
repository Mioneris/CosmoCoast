// Неактивная «Реклама ×2» (STYLE «UI», строка «×2»): значок rewarded + «Реклама» + иконка пыли + «×2» одной группой
// по центру таблетки. Текст — ключ ui.rewarded.doubleShort, иконка встаёт перед последним словом. Без Phaser.
import { centeredGroup, type GroupLayout } from './group-layout';

export interface DoubleLabelParts {
  /** Всё до последнего слова («Реклама», «Ad»); пусто, если слово одно. */
  readonly head: string;
  /** Последнее слово («×2»). */
  readonly tail: string;
}

export function splitDoubleLabel(label: string): DoubleLabelParts {
  const i = label.trimEnd().lastIndexOf(' ');
  return i < 0 ? { head: '', tail: label } : { head: label.slice(0, i), tail: label.slice(i + 1) };
}

export interface DoubleOfferSpec {
  readonly cx: number;
  readonly badgePx: number;
  readonly gemPx: number;
  readonly gap: number;
}

export interface DoubleOfferLayout {
  readonly group: GroupLayout;
  /** Центры по x. head — null, если подписи из одного слова. */
  readonly badge: number;
  readonly head: number | null;
  readonly gem: number;
  readonly tail: number;
}

export function doubleOfferLayout(spec: DoubleOfferSpec, headWidth: number, tailWidth: number): DoubleOfferLayout {
  const hasHead = headWidth > 0;
  const widths = hasHead ? [spec.badgePx, headWidth, spec.gemPx, tailWidth] : [spec.badgePx, spec.gemPx, tailWidth];
  const group = centeredGroup(spec.cx, widths, spec.gap);
  const c = group.slots.map((s) => s.center);
  return hasHead
    ? { group, badge: c[0] ?? 0, head: c[1] ?? 0, gem: c[2] ?? 0, tail: c[3] ?? 0 }
    : { group, badge: c[0] ?? 0, head: null, gem: c[1] ?? 0, tail: c[2] ?? 0 };
}
