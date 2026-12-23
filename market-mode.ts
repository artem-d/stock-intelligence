export type MarketMode = 'market' | 'yahoo' | 'sample';
export type LiveProvider = 'Twelve Data' | 'Yahoo Finance';
export type BarInterval = '15m' | '1h' | '1d' | '1w' | '1m';
export type PriceSource = {
  source: LiveProvider | 'Sample data';
  fallbackFrom?: LiveProvider;
};

export function marketMode(value: unknown): MarketMode {
  return value === 'yahoo' || value === 'sample' ? value : 'market';
}

export function barInterval(value: unknown): BarInterval {
  if (value === '15m' || value === '15min') return '15m';
  if (value === '1h' || value === '1hour' || value === '60m') return '1h';
  return value === '1w' || value === '1week' || value === '1m' || value === '1month'
    ? (value === '1m' || value === '1month' ? '1m' : '1w')
    : '1d';
}
