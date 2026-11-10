// Намеренное нарушение: Playgama Bridge мимо адаптеров src/services/playgama/.
import bridgePackage from '@playgama/bridge';

export function leak(): unknown[] {
  return [
    bridgePackage,
    bridge.platform.language,
    window.bridge.storage,
  ];
}
