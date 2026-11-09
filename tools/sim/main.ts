// npm run sim [--seed N] [--minutes M]: сводка темпа по сидам config.sim.seeds (1..N) или по одному сиду.
// Прогон A — sectorTempo из config.json, прогон B — sectorTempo из единиц (вклад темпа).
import { gameData } from '../../src/data';
import { formatRun, formatTempoContribution } from './report';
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

const run = (data: typeof gameData | ReturnType<typeof withFlatTempo>): SimResult[] =>
  seeds.map((seed) => simulate({ data, seed, minutes }));

const started = process.hrtime.bigint();
const withTempo = run(gameData);
const flat = run(flatData);
const seconds = Number(process.hrtime.bigint() - started) / 1e9;

console.log(`# Cosmo Coast sim · tapShare ${gameData.config.sim.tapShare} · release.sectors ${gameData.config.release.sectors}`);
console.log('');
console.log(formatRun('Прогон A: sectorTempo из config.json', withTempo, gameData.config, minutes));
console.log('');
console.log(formatRun('Прогон B: sectorTempo = 1 (без роста темпа)', flat, flatData.config, minutes));
console.log('');
console.log(formatTempoContribution(withTempo, flat));
console.log('');
console.log(`(${seeds.length} сид(ов) × 2 прогона за ${seconds.toFixed(1)} с)`);
