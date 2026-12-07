// Раскладка окна на лету (Ф26, docs/architecture.md «Экран и ориентация»): общее состояние на весь Phaser.Game.
// Его обновляет keepCanvasFitted (по размеру окна в CSS px) до того, как холст меняет размер, поэтому сцены
// на событии resize уже читают новую раскладку. Сам выбор раскладки — чистая pickLayout (model/orientation.ts).
import type Phaser from 'phaser';
import type { Config } from '../../data/types';
import type { Insets } from '../../services/ports';
import { pickLayout, type Orientation } from '../model/orientation';

const KEY = 'layoutState';

export class LayoutState {
  private current: Orientation = 'portrait';

  constructor(
    private readonly cfg: Config['orientation'],
    /** dev ?orient=: раскладка зафиксирована. */
    private readonly forced: Orientation | null,
    /** Безопасная область платформы, CSS px. */
    readonly insets: () => Insets,
  ) {
    if (forced) this.current = forced;
  }

  get orientation(): Orientation {
    return this.current;
  }

  /** Окно стало width×height CSS px; true — раскладка сменилась. */
  update(width: number, height: number): boolean {
    const next = this.forced ?? pickLayout(this.current, width, height, this.cfg);
    if (next === this.current) return false;
    this.current = next;
    return true;
  }

  /** Раскладка по размеру окна при старте, до создания холста. */
  init(width: number, height: number): void {
    if (!this.forced) this.current = pickLayout('portrait', width, height, this.cfg);
  }

  attach(game: Phaser.Game): void {
    game.registry.set(KEY, this);
  }
}

export function layoutStateOf(game: Phaser.Game): LayoutState | null {
  const state: unknown = game.registry.get(KEY);
  return state instanceof LayoutState ? state : null;
}
