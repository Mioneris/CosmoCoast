// Адаптер порта Clock для игры: performance.now (монотонное время, мс). В тестах — ManualClock из core.
import type { Clock } from '../../core/ports';

export class PerformanceClock implements Clock {
  nowMs(): number {
    return performance.now();
  }
}
