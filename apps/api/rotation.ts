import type { Bar } from './providers.js';

function weekOf(date: string) {
  const monday = new Date(date + 'T00:00:00Z');
  monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
  return monday.toISOString().slice(0, 10);
}

function average(values: number[]) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function rotationTrail(asset: Bar[], benchmark: Bar[]) {
  const benchmarkByWeek = new Map(benchmark.map(bar => [weekOf(bar.date), bar.close]));
  const relative = asset.flatMap(bar => {
    const benchmarkClose = benchmarkByWeek.get(weekOf(bar.date));
    return benchmarkClose ? [{ date: bar.date, ratio: bar.close / benchmarkClose }] : [];
  });

  const window = 10;
  const strength = relative.slice(window - 1).map((point, index) => {
    const baseline = average(relative.slice(index, index + window).map(row => row.ratio));
    return { date: point.date, rsRatio: 100 * point.ratio / baseline };
  });
  return strength.slice(window - 1).map((point, index) => {
    const baseline = average(strength.slice(index, index + window).map(row => row.rsRatio));
    return { ...point, rsMomentum: 100 * point.rsRatio / baseline };
  });
}
