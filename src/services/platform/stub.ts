// Заглушка платформы до Ф9 (Bridge ещё не подключён): язык — английский по умолчанию.
import type { PlatformPort } from '../ports';

export class StubPlatform implements PlatformPort {
  language(): string {
    return 'en';
  }

  gameReady(): void {
    // Bridge подключается в Ф9
  }
}
