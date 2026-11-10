// Аналитика без Bridge: ничего не шлёт (старт на безопасных значениях, тесты, sim).
import type { AnalyticsPort } from '../ports';

export class SilentAnalytics implements AnalyticsPort {
  send(): void {}
}
