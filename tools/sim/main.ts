// npm run sim [--seed N] [--minutes M]: сводка темпа по сидам config.sim.seeds (1..N) или по одному сиду.
// Прогон A — игрок жмёт «Новый вид» на каждом полном заряде (Ф10а); прогон B — без рекламы (основной:
// критерий 10 минут должен выполняться без неё, spec); прогон C — как B, но sectorTempo из единиц (вклад темпа).
import { gameData } from '../../src/data';
import { formatDiscoveryComparison, formatJumpAds, formatRun, formatTempoContribution } from './report';
import { simulate, withFlatTempo, type SimResult } from './simulate';

function argValue(name: string): number | null {
  const i = process.argv.indexOf(name);
  if (i < 0) return null;
  const value = Number(process.argv[i + 1]);
  if (!Number.isInteger(value) || value <= 0) throw new Error(`${name}: нужно целое > 0`);
  return value;
}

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
console.log(`(${seeds.length} сид(ов) × 3 прогона за ${seconds.toFixed(1)} с)`);
