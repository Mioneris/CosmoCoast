// Музыка (docs/spec.md, «Музыка»): цена записи — music.priceLadder[индекс], первая бесплатна;
// «Открыть за рекламу» только при цене ≤ music.adUnlockMaxPrice. Поле сейва music: { owned, current }.
import type { Config, MusicTrack } from '../../data/types';

export interface MusicState {
  readonly owned: readonly string[];
  readonly current: string;
}

export interface TrackOffer {
  readonly id: string;
  readonly index: number;
  readonly price: number;
  readonly adUnlock: boolean;
}

export type TrackCheck = 'ok' | 'unknown' | 'owned' | 'notOwned' | 'noPrice' | 'noDust' | 'adNotAllowed';

export function trackOffers(tracks: readonly MusicTrack[], music: Config['music']): TrackOffer[] {
  return tracks.map((t, index) => {
    const price = index === 0 ? 0 : (music.priceLadder[index] ?? Number.POSITIVE_INFINITY);
    return { id: t.id, index, price, adUnlock: price > 0 && price <= music.adUnlockMaxPrice };
  });
}

/** Нет поля music — первый трек каталога открыт и играет; current вне owned — первый открытый. */
export function normalizeMusic(raw: { owned?: unknown; current?: unknown } | undefined, tracks: readonly MusicTrack[]): MusicState {
  const first = tracks[0]?.id;
  if (first === undefined) throw new Error('music.json: каталог пуст');
  const known = new Set(tracks.map((t) => t.id));
  const ownedRaw = Array.isArray(raw?.owned) ? raw.owned : [];
  const owned = tracks.map((t) => t.id).filter((id) => id === first || (ownedRaw.includes(id) && known.has(id)));
  const current = typeof raw?.current === 'string' && owned.includes(raw.current) ? raw.current : (owned[0] ?? first);
  return { owned, current };
}

export function checkBuyTrack(id: string, state: MusicState, dust: number, offers: readonly TrackOffer[]): TrackCheck {
  const offer = offers.find((o) => o.id === id);
  if (!offer) return 'unknown';
  if (state.owned.includes(id)) return 'owned';
  if (!Number.isFinite(offer.price)) return 'noPrice';
  if (dust < offer.price) return 'noDust';
  return 'ok';
}

export function checkRewardTrack(id: string, state: MusicState, offers: readonly TrackOffer[]): TrackCheck {
  const offer = offers.find((o) => o.id === id);
  if (!offer) return 'unknown';
  if (state.owned.includes(id)) return 'owned';
  return offer.adUnlock ? 'ok' : 'adNotAllowed';
}

export function checkSelectTrack(id: string, state: MusicState): TrackCheck {
  return state.owned.includes(id) ? 'ok' : 'notOwned';
}
