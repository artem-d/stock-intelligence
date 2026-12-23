import type { BarInterval, MarketMode } from '../../../../contracts/market-mode';

export function withMode(path: string, mode: MarketMode, interval?: BarInterval) {
  return '/api/v1' + path + (path.includes('?') ? '&' : '?') + 'mode=' + mode
    + (interval ? '&interval=' + interval : '');
}

export async function stockRequest<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, options);
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error ?? 'The local app could not complete the request.');
  return payload as T;
}
