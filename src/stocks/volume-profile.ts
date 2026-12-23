import type { IPrimitivePaneView, ISeriesApi, ISeriesPrimitive, ITimeScaleApi, Time } from 'lightweight-charts';
import type { StockData } from '../../shared/stock-contracts';
import { volumeByPrice } from './studies';

export function volumeProfile(
  series: Pick<ISeriesApi<'Line'>, 'priceToCoordinate'>,
  scale: ITimeScaleApi<Time>,
  bars: StockData['bars'],
): ISeriesPrimitive<Time> {
  let first = -1;
  let last = -1;
  let bins: ReturnType<typeof volumeByPrice> = [];
  let peak = 0;
  const views: IPrimitivePaneView[] = [{
    zOrder: () => 'bottom',
    renderer: () => ({
      draw(target) {
        if (!peak) return;
        target.useMediaCoordinateSpace(({ context, mediaSize }) => {
          for (const bin of bins) {
            if (!bin.volume) continue;
            const top = series.priceToCoordinate(bin.high);
            const bottom = series.priceToCoordinate(bin.low);
            if (top === null || bottom === null) continue;
            const width = mediaSize.width * 0.22 * bin.volume / peak;
            context.fillStyle = bin.volume === peak ? '#b56bb69c' : '#a357a65b';
            context.fillRect(mediaSize.width - width, top, width, Math.max(1, bottom - top - 1));
          }
        });
      },
    }),
  }];
  return {
    paneViews: () => views,
    updateAllViews() {
      const range = scale.getVisibleLogicalRange();
      if (!range) return;
      const from = Math.max(0, Math.ceil(range.from));
      const to = Math.min(bars.length - 1, Math.floor(range.to));
      if (first === from && last === to) return;
      first = from;
      last = to;
      bins = volumeByPrice(bars.slice(first, last + 1));
      peak = Math.max(0, ...bins.map(bin => bin.volume));
    },
  };
}
