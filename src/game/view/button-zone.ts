// Зона кнопки экрана: срабатывает по отпусканию на той же кнопке (ButtonPress), нажатие во время InputGuard глушится.
import Phaser from 'phaser';
import { DEPTH, type Box } from '../layout';
import type { ButtonPress } from '../model/button-press';

export interface ZoneButtonDeps<Id extends string> {
  readonly press: ButtonPress<Id>;
  readonly nowMs: () => number;
  readonly onFire: (id: Id) => void;
}

export function addZoneButton<Id extends string>(scene: Phaser.Scene, deps: ZoneButtonDeps<Id>, id: Id, box: Box, circle = false): Phaser.GameObjects.Zone {
  const zone = scene.add.zone(box.x, box.y, box.width, box.height).setOrigin(0, 0).setName(id).setDepth(DEPTH.screenInput);
  if (circle) zone.setInteractive(new Phaser.Geom.Circle(box.width / 2, box.height / 2, box.width / 2), Phaser.Geom.Circle.Contains);
  else zone.setInteractive();
  zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, () => deps.press.down(id, deps.nowMs()));
  zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OUT, () => deps.press.out(id));
  zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_UP, () => {
    const fired = deps.press.up(id, deps.nowMs());
    if (fired) deps.onFire(fired);
  });
  return zone;
}
