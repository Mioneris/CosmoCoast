// Группа из нескольких элементов в ряд, центрированная по точке (иконка + подпись на кнопке). Без Phaser.

export interface GroupSlot {
  /** Центр элемента по x, логические px. */
  readonly center: number;
  readonly width: number;
}

export interface GroupLayout {
  readonly slots: readonly GroupSlot[];
  readonly left: number;
  readonly width: number;
}

/** Элементы слева направо с зазором `gap`; вся группа по центру `cx`. */
export function centeredGroup(cx: number, widths: readonly number[], gap: number): GroupLayout {
  const width = widths.reduce((sum, w) => sum + w, 0) + gap * Math.max(0, widths.length - 1);
  const left = cx - width / 2;
  let x = left;
  const slots = widths.map((w) => {
    const slot = { center: x + w / 2, width: w };
    x += w + gap;
    return slot;
  });
  return { slots, left, width };
}

/** Группа влезает в контейнер шириной `container` с полями `padding` с каждой стороны. */
export function groupFits(group: GroupLayout, container: number, padding: number): boolean {
  return group.width <= container - 2 * padding;
}
