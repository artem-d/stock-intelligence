import type { IPrimitivePaneView, ISeriesApi, ISeriesPrimitive, ITimeScaleApi, Time } from 'lightweight-charts';
import type { Earnings, StockData } from '../../../../contracts/api-contracts';
import { sessionKind } from '../../../../contracts/chart';
import { chartTime, sessionDate } from './chart-time';

type PriceCoordinates = Pick<ISeriesApi<'Line'>, 'priceToCoordinate'>;
type Point = { time: Time; value: number };

export function bandFill(
  series: PriceCoordinates,
  scale: ITimeScaleApi<Time>,
  upper: Point[],
  lower: Point[],
): ISeriesPrimitive<Time> {
  const views: IPrimitivePaneView[] = [{
    zOrder: () => 'bottom',
    renderer: () => ({
      draw(target) {
        const visible = scale.getVisibleLogicalRange();
        if (!visible) return;
        const offset = scale.timeToIndex(upper[0].time) ?? 0;
        const start = Math.max(0, Math.floor(visible.from) - offset - 1);
        const end = Math.min(upper.length, Math.ceil(visible.to) - offset + 2);
        const points = upper.slice(start, end).flatMap((point, i) => {
          const x = scale.timeToCoordinate(point.time);
          const top = series.priceToCoordinate(point.value);
          const bottom = series.priceToCoordinate(lower[start + i].value);
          return x === null || top === null || bottom === null ? [] : [{ x, top, bottom }];
        });
        if (!points.length) return;
        target.useMediaCoordinateSpace(({ context }) => {
          context.beginPath();
          context.moveTo(points[0].x, points[0].top);
          for (const { x, top } of points) context.lineTo(x, top);
          for (const { x, bottom } of points.reverse()) context.lineTo(x, bottom);
          context.closePath();
          context.fillStyle = '#55c7a019';
          context.fill();
        });
      },
    }),
  }];
  return { paneViews: () => views };
}

export function sessionBands(
  scale: ITimeScaleApi<Time>,
  bars: StockData['bars'],
): ISeriesPrimitive<Time> {
  const views: IPrimitivePaneView[] = [{
    zOrder: () => 'bottom',
    renderer: () => ({
      draw(target) {
        target.useMediaCoordinateSpace(({ context, mediaSize }) => {
          const xAt = (index: number) => {
            if (index < 0 || index >= bars.length) return null;
            return scale.timeToCoordinate(chartTime(bars[index].date));
          };
          const halfBar = (index: number) => {
            const x = xAt(index);
            if (x === null) return 3;
            const next = xAt(index + 1);
            const prev = xAt(index - 1);
            if (next !== null) return Math.max(1, (next - x) / 2);
            if (prev !== null) return Math.max(1, (x - prev) / 2);
            return 3;
          };
          let i = 0;
          while (i < bars.length) {
            const kind = sessionKind(bars[i].date);
            if (kind !== 'pre' && kind !== 'after') {
              i++;
              continue;
            }
            let end = i + 1;
            while (end < bars.length && sessionKind(bars[end].date) === kind) end++;
            const first = xAt(i);
            const last = xAt(end - 1);
            if (first !== null && last !== null) {
              const left = Math.round(first - halfBar(i));
              const right = Math.round(last + halfBar(end - 1));
              context.fillStyle = kind === 'pre' ? '#35527aaa' : '#6a4a32aa';
              context.fillRect(left, 0, Math.max(1, right - left), mediaSize.height);
            }
            i = end;
          }
        });
      },
    }),
  }];
  return { paneViews: () => views };
}

export function earningsMarkers(
  series: PriceCoordinates,
  scale: ITimeScaleApi<Time>,
  bars: StockData['bars'],
  events: Earnings['events'],
): ISeriesPrimitive<Time> {
  const bySession = new Map<string, { id: string; time: Time; high: number }>();
  for (const event of events) {
    if (!bars.length || event.date < sessionDate(bars[0].date)) continue;
    const bar = bars.find(bar => sessionDate(bar.date) >= event.date);
    if (bar) bySession.set(bar.date, { id: 'earnings:' + event.date, time: chartTime(bar.date), high: bar.high });
  }

  const radius = 10;
  let positions: { id: string; x: number; y: number; top: number }[] = [];
  const views: IPrimitivePaneView[] = [{
    zOrder: () => 'top',
    renderer: () => ({
      draw(target) {
        target.useMediaCoordinateSpace(({ context, mediaSize }) => {
          for (const { x, y, top } of positions) {
            if (x < -radius || x > mediaSize.width + radius) continue;
            context.strokeStyle = '#9576bf';
            context.lineWidth = 1;
            context.setLineDash([2, 3]);
            context.beginPath();
            context.moveTo(x, y + radius);
            context.lineTo(x, top - 2);
            context.stroke();
            context.setLineDash([]);
            context.beginPath();
            context.arc(x, y, radius, 0, Math.PI * 2);
            context.fillStyle = '#3e3057';
            context.fill();
            context.fillStyle = '#e5cbfd';
            context.font = '600 11px system-ui, sans-serif';
            context.textAlign = 'center';
            context.textBaseline = 'middle';
            context.fillText('E', x, y);
          }
        });
      },
    }),
  }];
  return {
    paneViews: () => views,
    updateAllViews() {
      positions = Array.from(bySession.values()).flatMap(({ id, time, high }) => {
        const x = scale.timeToCoordinate(time);
        const top = series.priceToCoordinate(high);
        return x === null || top === null || top < 0 ? [] : [{ id, x, top, y: Math.max(radius + 1, top - 24) }];
      });
    },
    hitTest(x, y) {
      const marker = positions.find(point => Math.hypot(point.x - x, point.y - y) <= radius + 3);
      return marker ? { externalId: marker.id, zOrder: 'top', cursorStyle: 'pointer', hitTestPriority: 2 } : null;
    },
  };
}
