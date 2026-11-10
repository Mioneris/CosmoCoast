// Прогресс загрузки: доля собранных стартовых текстур (сектор 1 + FX, фон, иконки, эмблемы). Чистая функция.
export function bootProgress(keys: readonly string[], ready: (key: string) => boolean): number {
  if (keys.length === 0) return 1;
  let done = 0;
  for (const key of keys) if (ready(key)) done += 1;
  return done / keys.length;
}

/** Ширина заливки полосы: не меньше высоты, пока прогресс больше нуля (как у полоски «до прыжка»). */
export function barFillWidth(progress: number, width: number, minFill: number): number {
  if (progress <= 0) return 0;
  return Math.max(minFill, width * Math.min(1, progress));
}
