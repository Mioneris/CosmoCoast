// Полоска «до прыжка» (docs/spec.md, «Прыжок»): +1 за лопнутое тело до jump.progressTarget.
// Полная полоска не растёт дальше (в том числе после закрытия оверлея «×»), покупка сектора её не трогает,
// прыжок по полоске обнуляет.
export interface JumpBarStep {
  readonly progress: number;
  readonly becameFull: boolean;
}

export function addJumpProgress(progress: number, target: number): JumpBarStep {
  if (progress >= target) return { progress: target, becameFull: false };
  const next = progress + 1;
  return { progress: next, becameFull: next >= target };
}

export function isJumpBarFull(progress: number, target: number): boolean {
  return progress >= target;
}
