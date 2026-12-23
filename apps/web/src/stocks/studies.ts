import type { StockData } from '../../../../contracts/stock-contracts';

type Bar = StockData['bars'][number];
type Point = { time: string; value: number };

export const smaPeriod = 50;
export const emaPeriod = 200;

function mean(values: number[]) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function smooth(values: number[], period: number, alpha: number) {
  if (values.length < period) return [];
  let average = mean(values.slice(0, period));
  return [average, ...values.slice(period).map(value => {
    average += alpha * (value - average);
    return average;
  })];
}

export function priceStudies(bars: Bar[]) {
  const closes = bars.map(bar => bar.close);
  const points = (values: number[], offset: number): Point[] =>
    values.map((value, index) => ({ time: bars[index + offset].date, value }));
  const windows = closes.slice(19).map((_, i) => closes.slice(i, i + 20));
  const averages = windows.map(mean);
  const width = windows.map((values, i) => 2 * Math.sqrt(mean(values.map(value => (value - averages[i]) ** 2))));
  const ema = (period: number) => smooth(closes, period, 2 / (period + 1));
  const delta = closes.slice(1).map((close, i) => close - closes[i]);
  const gains = smooth(delta.map(change => Math.max(0, change)), 14, 1 / 14);
  const losses = smooth(delta.map(change => Math.max(0, -change)), 14, 1 / 14);
  const fast = ema(12);
  const macd = ema(26).map((value, i) => fast[i + 14] - value);
  const signal = smooth(macd, 9, 2 / 10);
  return {
    sma: points(closes.slice(smaPeriod - 1).map((_, i) => mean(closes.slice(i, i + smaPeriod))), smaPeriod - 1),
    ema: points(ema(emaPeriod), emaPeriod - 1),
    middle: points(averages, 19),
    upper: points(averages.map((value, i) => value + width[i]), 19),
    lower: points(averages.map((value, i) => value - width[i]), 19),
    rsi: points(gains.map((gain, i) => {
      const loss = losses[i];
      return gain === 0 && loss === 0 ? 50 : 100 * gain / (gain + loss);
    }), 14),
    macd: points(macd, 25),
    signal: points(signal, 33),
    histogram: points(signal.map((value, i) => macd[i + 8] - value), 33),
  };
}

export function rangeVwap(bars: Bar[]) {
  let volume = 0;
  let weightedPrice = 0;
  return bars.map(({ date: time, high, low, close, volume: dailyVolume }) => {
    if (!dailyVolume) return { time };
    volume += dailyVolume;
    weightedPrice += dailyVolume * (high + low + close) / 3;
    return { time, value: weightedPrice / volume };
  });
}

export function supportResistance(bars: Bar[]) {
  const recent = bars.slice(-60);
  const close = recent.at(-1)?.close;
  let support: number | undefined;
  let resistance: number | undefined;
  if (close === undefined) return { support, resistance };

  for (let i = 2; i < recent.length - 2; i++) {
    const { low, high } = recent[i];
    const prior = recent.slice(i - 2, i);
    const next = recent.slice(i + 1, i + 3);
    if (low <= close && (support === undefined || low > support)
      && prior.every(bar => bar.low > low) && next.every(bar => bar.low >= low)) support = low;
    if (high >= close && (resistance === undefined || high < resistance)
      && prior.every(bar => bar.high < high) && next.every(bar => bar.high <= high)) resistance = high;
  }
  return { support, resistance };
}

export function volumeByPrice(bars: Bar[], binCount = 24) {
  const traded = bars.filter(bar => bar.volume && bar.volume > 0);
  if (traded.length === 0) return [];
  const low = Math.min(...traded.map(bar => bar.low));
  const high = Math.max(...traded.map(bar => bar.high));
  if (low === high) return [{ low, high, volume: traded.reduce((total, bar) => total + bar.volume!, 0) }];
  const step = (high - low) / binCount;
  const bins = Array.from({ length: binCount }, (_, i) => ({
    low: low + i * step, high: i === binCount - 1 ? high : low + (i + 1) * step, volume: 0,
  }));
  for (const bar of traded) {
    if (bar.low === bar.high) {
      bins[Math.min(binCount - 1, Math.floor((bar.low - low) / step))].volume += bar.volume!;
      continue;
    }
    for (const bin of bins) {
      const overlap = Math.min(bin.high, bar.high) - Math.max(bin.low, bar.low);
      if (overlap > 0) bin.volume += bar.volume! * overlap / (bar.high - bar.low);
    }
  }
  return bins;
}

export function volumeProfileLevels(bins: ReturnType<typeof volumeByPrice>) {
  if (!bins.length) return [];
  const total = bins.reduce((sum, bin) => sum + bin.volume, 0);
  if (!total) return [];
  let poc = 0;
  for (let i = 1; i < bins.length; i++) if (bins[i].volume > bins[poc].volume) poc = i;
  let low = poc;
  let high = poc;
  let covered = bins[poc].volume;
  while (covered < total * 0.7 && (low > 0 || high < bins.length - 1)) {
    const nextLow = low > 0 ? bins[low - 1].volume : -1;
    const nextHigh = high < bins.length - 1 ? bins[high + 1].volume : -1;
    if (nextHigh > nextLow) covered += bins[++high].volume;
    else covered += bins[--low].volume;
  }
  return [
    { title: 'VAH', price: bins[high].high, color: '#d7a6d8' },
    { title: 'POC', price: (bins[poc].low + bins[poc].high) / 2, color: '#b56bb6' },
    { title: 'VAL', price: bins[low].low, color: '#d7a6d8' },
  ];
}
