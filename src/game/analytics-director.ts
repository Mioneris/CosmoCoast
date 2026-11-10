// События ядра → события аналитики (docs/architecture.md, «Аналитика»): имена snake_case, данные плоские,
// персональных данных нет. Чистое отображение: частоту режет адаптер (не больше 15 событий в минуту),
// ad_finished шлёт ход рекламы (services/ads/ad-flow.ts), load_stage и performance_sample — main.ts.
import type { GameEvent } from '../core/events';
import type { AnalyticsData, AnalyticsPort } from '../services/ports';

export interface AnalyticsEvent {
  readonly name: string;
  readonly data?: AnalyticsData;
}

/** rewardedAvailable — кнопки rewarded видны (иначе предложения не было). */
export function analyticsEvents(events: readonly GameEvent[], rewardedAvailable: boolean): AnalyticsEvent[] {
  const out: AnalyticsEvent[] = [];
  for (const e of events) {
    switch (e.type) {
      case 'HintDismissed':
        out.push({ name: 'tutorial_step', data: { step: e.hint.replace(/Hint$/, '') } });
        break;
      case 'JumpStarted':
        out.push({ name: 'sector_jump', data: { from: e.from, to: e.to, via: e.via } });
        break;
      case 'CardUnlocked':
        out.push({ name: 'species_found', data: { id: e.speciesId, tier: e.tier } });
        break;
      case 'ThemeUnlocked':
        out.push({ name: 'theme_unlocked', data: { id: e.id, via: e.via } });
        break;
      case 'TrackUnlocked':
        out.push({ name: 'music_unlocked', data: { id: e.id, via: e.via } });
        break;
      case 'ChargeFull':
        if (rewardedAvailable) out.push({ name: 'rewarded_offered', data: { kind: 'supernova' } });
        break;
      case 'JumpReady':
        if (rewardedAvailable && e.rareFindOffered) out.push({ name: 'rewarded_offered', data: { kind: 'rareFind' } });
        break;
      default:
        break;
    }
  }
  return out;
}

export class AnalyticsDirector {
  constructor(
    private readonly analytics: AnalyticsPort,
    private readonly rewardedAvailable: () => boolean,
  ) {}

  handle(events: readonly GameEvent[]): void {
    for (const event of analyticsEvents(events, this.rewardedAvailable())) this.analytics.send(event.name, event.data);
  }
}
