import type {
  IPrimitivePaneView, ISeriesApi, ISeriesPrimitive, ISeriesPrimitiveAxisView, ITimeScaleApi, Time,
} from 'lightweight-charts';
import type { StockData } from '../../../../contracts/stock-contracts';
import { volumeByPrice, volumeProfileLevels } from './studies';

type ProfileLevel = ReturnType<typeof volumeProfileLevels>[number];

class ProfileLabel implements ISeriesPrimitiveAxisView {
  constructor(
    private series: Pick<ISeriesApi<'Line'>, 'priceToCoordinate'>,
    private level: ProfileLevel,
  ) {}
  coordinate() {
    return this.series.priceToCoordinate(this.level.price) ?? -1000;
  }
  text() {
    return this.level.price.toFixed(2);
  }
  textColor() {
    return '#111714';
  }
  backColor() {
    return this.level.color;
  }
}

export function volumeProfile(
  series: Pick<ISeriesApi<'Line'>, 'priceToCoordinate'>,
  scale: ITimeScaleApi<Time>,
  bars: StockData['bars'],
): ISeriesPrimitive<Time> {
  let first = -1;
  let last = -1;
  let bins: ReturnType<typeof volumeByPrice> = [];
  let peak = 0;
  let levels: ProfileLevel[] = [];
  let labels: ISeriesPrimitiveAxisView[] = [];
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
          context.setLineDash([5, 4]);
          context.lineWidth = 1;
          for (const level of levels) {
            const y = series.priceToCoordinate(level.price);
            if (y === null) continue;
            context.strokeStyle = level.color;
            context.beginPath();
            context.moveTo(0, y);
            context.lineTo(mediaSize.width, y);
            context.stroke();
          }
          context.setLineDash([]);
        });
      },
    }),
  }];
  return {
    paneViews: () => views,
    priceAxisViews: () => labels,
    updateAllViews() {
      const range = scale.getVisibleLogicalRange();
      if (!range) return;
      const from = Math.max(0, Math.ceil(range.from));
      const to = Math.min(bars.length - 1, Math.floor(range.to));
      if (first === from && last === to) return;
      first = from;
      last = to;
      bins = from <= to ? volumeByPrice(bars.slice(first, last + 1)) : [];
      peak = Math.max(0, ...bins.map(bin => bin.volume));
      levels = volumeProfileLevels(bins);
      labels = levels.map(level => new ProfileLabel(series, level));
    },
  };
}
