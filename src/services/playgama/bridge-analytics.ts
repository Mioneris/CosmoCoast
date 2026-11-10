// AnalyticsPort на bridge.analytics.send (wiki «Analytics»; spec «Аналитика»). Единственный канал аналитики.
// Ошибки глотаются: сбой отправки игру не трогает. Вне Playgama (mock-платформа Bridge), на localhost и
// file:// ничего не шлёт. Не больше MAX_EVENTS_PER_MINUTE событий в минуту в среднем.
import { RateLimiter } from '../analytics/rate-limiter';
import type { AnalyticsData, AnalyticsPort } from '../ports';
import { MOCK_PLATFORM_ID, type BridgeApi } from './bridge-api';

/** docs/architecture.md, «Аналитика»: не больше 15 событий в минуту в среднем. */
export const MAX_EVENTS_PER_MINUTE = 15;

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '0.0.0.0', '[::1]', '']);
const PRIVATE_HOST = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;

export interface PageLocation {
  readonly hostname: string;
  readonly protocol: string;
}

/** Шлём только с настоящей площадки: не mock Bridge, не файл, не localhost и не адрес локальной сети. */
export function analyticsEnabled(platformId: string, location: PageLocation): boolean {
  if (platformId === MOCK_PLATFORM_ID) return false;
  if (location.protocol === 'file:') return false;
  return !LOCAL_HOSTS.has(location.hostname) && !PRIVATE_HOST.test(location.hostname);
}

export class BridgeAnalytics implements AnalyticsPort {
  private readonly limiter: RateLimiter;

  constructor(
    private readonly analytics: BridgeApi['analytics'],
    private readonly enabled: boolean,
    nowMs: () => number,
  ) {
    this.limiter = new RateLimiter(MAX_EVENTS_PER_MINUTE, nowMs);
  }

  send(name: string, data?: AnalyticsData): void {
    if (!this.enabled || name === '' || !this.limiter.take()) return;
    try {
      if (data) this.analytics.send(name, { ...data });
      else this.analytics.send(name);
    } catch {
      // сбой аналитики не трогает игру
    }
  }
}
