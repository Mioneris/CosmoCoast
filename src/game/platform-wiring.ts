// Сигналы платформы → игра, в одном месте (wiki Bridge: пауза, звук, состояния рекламы; чек-лист 2.1.6):
//   AUDIO_STATE_CHANGED / PAUSE_STATE_CHANGED — как раньше; состояния рекламы — страховка поверх них:
//   окно рекламы открыто → тишина 'adOpen', пауза цикла 'ad', запись сейва закрыта; закрыто → всё снято,
//   InputGuard взведён (палец, закрывший рекламу, ничего не нажмёт). Работает и для рекламы, открытой не
//   игрой, и когда Bridge не прислал PAUSE/AUDIO. Состояние rewarded окно не закрывает: закрывает closed.
import type { AudioPort, PlatformPort } from '../services/ports';
import type { PauseGate } from './pause-gate';

export interface WiringDeps {
  readonly platform: PlatformPort;
  readonly audio: Pick<AudioPort, 'pauseAll' | 'resumeAll'> & { setPlatformAudio(enabled: boolean): void };
  readonly saver: { block(reason: string, on: boolean): void };
  readonly gate: PauseGate;
  readonly armGuard: () => void;
}

export function wirePlatformSignals({ platform, audio, saver, gate, armGuard }: WiringDeps): void {
  // звук платформы — до первого звука; пауза на старте — тишина и стоп
  audio.setPlatformAudio(platform.isAudioEnabled());
  platform.onAudioStateChanged((enabled) => audio.setPlatformAudio(enabled));
  platform.onPauseStateChanged((paused) => gate.hold('platform', paused));
  if (platform.isPaused()) gate.hold('platform', true);

  // Состояние платформы до рекламы: реклама забирает фокус окна, а Bridge после неё может не снять pause on / audio off
  // (так бывает, когда rewarded приходит после closed). Когда окно закрылось, игра возвращается к тому, что было до него.
  let adActive = false;
  let audioBefore = true;
  let pausedBefore = false;
  const setAdOpen = (open: boolean): void => {
    if (open) {
      if (!adActive) {
        adActive = true;
        audioBefore = platform.isAudioEnabled();
        pausedBefore = platform.isPaused();
      }
      audio.pauseAll('adOpen');
      saver.block('adOpen', true);
      gate.hold('ad', true);
      return;
    }
    audio.resumeAll('adOpen');
    saver.block('adOpen', false);
    gate.hold('ad', false);
    // повторный сигнал «закрыто» (rewarded после closed) приходит уже после того, как Bridge снова поставил pause on / audio off
    adActive = false;
    if (audioBefore) audio.setPlatformAudio(true);
    if (!pausedBefore) gate.wakeAfterAd();
    armGuard();
  };
  platform.onAdOpenChanged(setAdOpen);
  // реклама открыта уже на старте (interstitial или rewarded): до неё платформа считается живой
  if (platform.isAdOpen()) setAdOpen(true);
}
