import type { BarInterval, MarketMode } from '../../../../contracts/market-mode';
import type { ChartRange } from '../../../../contracts/chart';

export function withMode(path: string, mode: MarketMode, interval?: BarInterval, range?: ChartRange, extendedHours?: boolean) {
  return '/api/v1' + path + (path.includes('?') ? '&' : '?') + 'mode=' + mode
    + (interval ? '&interval=' + interval : '')
    + (range ? '&range=' + range : '')
    + (extendedHours === undefined ? '' : '&extended=' + (extendedHours ? '1' : '0'));
}

export async function apiRequest<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, options);
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error ?? 'The local app could not complete the request.');
  return payload as T;
}
