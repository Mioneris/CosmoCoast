// npm run sim [--seed N] [--minutes M] [--counts a,b,c,d,e]: сводка темпа по сидам config.sim.seeds (1..N) или по одному сиду.
// Прогон A — игрок жмёт «Новый вид» на каждом полном заряде (Ф10а); прогон B — без рекламы (основной:
// критерий 10 минут должен выполняться без неё, spec); прогон C — как B, но sectorTempo из единиц (вклад темпа).
import { gameData as realData } from '../../src/data';
import { formatDiscoveryComparison, formatJumpAds, formatRun, formatSectorClosure, formatTempoContribution } from './report';
import { simulate, withFlatTempo, type SimResult } from './simulate';
import { parseCounts, withCounts } from './synthetic';

function argValue(name: string): number | null {
  const i = process.argv.indexOf(name);
  if (i < 0) return null;
  const value = Number(process.argv[i + 1]);
  if (!Number.isInteger(value) || value <= 0) throw new Error(`${name}: нужно целое > 0`);
  return value;
}

const countsIndex = process.argv.indexOf('--counts');
const counts = countsIndex < 0 ? null : parseCounts(process.argv[countsIndex + 1] ?? '', realData.config.sectors.length);
// --counts: синтетический каталог (клоны видов секторов); с Ф22 в репо настоящие 73 вида (8/10/14/18/23), ключ — для других размеров
const gameData = counts ? withCounts(realData, counts) : realData;
const seedArg = argValue('--seed');
const minutes = argValue('--minutes') ?? gameData.config.sim.minutes;
const seeds = seedArg !== null ? [seedArg] : Array.from({ length: gameData.config.sim.seeds }, (_, i) => i + 1);
const flatData = withFlatTempo(gameData);

const run = (data: typeof gameData | ReturnType<typeof withFlatTempo>, discovery: boolean): SimResult[] =>
  seeds.map((seed) => simulate({ data, seed, minutes, discovery }));

const started = process.hrtime.bigint();
const withDiscovery = run(gameData, true);
const noAds = run(gameData, false);
const flat = run(flatData, false);
const seconds = Number(process.hrtime.bigint() - started) / 1e9;

console.log(`# Cosmo Coast sim · tapShare ${gameData.config.sim.tapShare} · release.sectors ${gameData.config.release.sectors}`);
if (counts) console.log(`Синтетический каталог: видов по секторам ${counts.join('/')} (всего ${gameData.species.length}), клоны из собственных списков.`);
console.log('');
console.log(formatRun('Прогон A: «Новый вид» на каждом полном заряде', withDiscovery, gameData.config, minutes));
console.log('');
console.log(formatRun('Прогон B: без рекламы (sectorTempo из config.json)', noAds, gameData.config, minutes));
console.log('');
console.log(formatDiscoveryComparison(withDiscovery, noAds, gameData.config, minutes));
console.log('');
console.log(formatJumpAds(withDiscovery, noAds));
console.log('');
console.log(formatRun('Прогон C: без рекламы, sectorTempo = 1 (без роста темпа)', flat, flatData.config, minutes));
console.log('');
console.log(formatTempoContribution(noAds, flat));
console.log('');
console.log(formatSectorClosure(noAds, gameData.species, gameData.config.sectors.length, minutes));
console.log('');
console.log(formatSectorClosure(withDiscovery, gameData.species, gameData.config.sectors.length, minutes).replace('## Сектора: когда закрыты', '## Сектора: когда закрыты (прогон A, с «Новым видом»)'));
console.log('');
console.log(`(${seeds.length} сид(ов) × 3 прогона за ${seconds.toFixed(1)} с)`);
