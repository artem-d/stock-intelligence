import type { StockData } from '../../shared/stock-contracts';

type Bar = StockData['bars'][number];
type Point = { time: string; value: number };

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
    sma: points(averages, 19),
    ema: points(ema(20), 19),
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
