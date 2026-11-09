// Намеренное нарушение: ядро тянет игровой слой и сервисы.
import { ZONE } from '../game/layout';
import type { PlatformPort } from '../services/ports';

export const leak: [number, PlatformPort | null] = [ZONE.width, null];
