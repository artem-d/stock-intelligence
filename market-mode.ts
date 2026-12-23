export type MarketMode = 'market' | 'yahoo' | 'sample';
export type LiveProvider = 'Twelve Data' | 'Yahoo Finance';
export type PriceSource = {
  source: LiveProvider | 'Sample data';
  fallbackFrom?: LiveProvider;
};

export function marketMode(value: unknown): MarketMode {
  return value === 'yahoo' || value === 'sample' ? value : 'market';
}
