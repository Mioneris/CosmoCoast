// Журнал [bridge-ads] (docs/playgama.md, §3): последовательность состояний рекламы, паузы платформы и
// видимости страницы. Порядок событий рекламы wiki не гарантирует, без журнала его не разобрать.
// Пишет в консоль (в сборке тоже: журнал читают в QA Tool и песочнице) и держит хвост для dev-панели ?fps=1.
const PREFIX = '[bridge-ads]';
const DEFAULT_TAIL = 6;

export class AdsJournal {
  private readonly lines: string[] = [];

  constructor(
    private readonly nowMs: () => number,
    private readonly print: (line: string) => void = (line) => console.info(line),
    private readonly tailSize = DEFAULT_TAIL,
  ) {}

  log(message: string): void {
    const line = `${(this.nowMs() / 1000).toFixed(1)} ${message}`;
    this.lines.push(line);
    if (this.lines.length > this.tailSize) this.lines.shift();
    this.print(`${PREFIX} ${message}`);
  }

  /** Последние записи (старые сверху) со временем от старта страницы, с. */
  tail(): readonly string[] {
    return this.lines;
  }
}
