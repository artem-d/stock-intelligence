import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CandlestickSeries, ColorType, HistogramSeries, LineSeries, LineStyle, createChart,
  type IChartApi,
} from 'lightweight-charts';
import type { StockData } from '../../shared/stock-contracts';
import { priceStudies } from './studies';

const ranges = { '1M': 1, '3M': 3, '6M': 6, '1Y': 12 } as const;
type Range = keyof typeof ranges;
type Bars = StockData['bars'];

const studies = [
  { id: 'sma', label: 'SMA 20', minimum: 20 },
  { id: 'ema', label: 'EMA 20', minimum: 20 },
  { id: 'bands', label: 'Bollinger 20', minimum: 20 },
  { id: 'rsi', label: 'RSI 14', minimum: 15 },
  { id: 'macd', label: 'MACD 12/26/9', minimum: 34 },
] as const;
type Study = typeof studies[number]['id'];

function setRange(chart: IChartApi, bars: Bars, range: Range) {
  if (bars.length < 2) {
    chart.timeScale().fitContent();
    return;
  }
  const to = bars.at(-1)!.date;
  const date = new Date(to + 'T00:00:00Z');
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() - ranges[range]);
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(day, lastDay));
  const cutoff = date.toISOString().slice(0, 10);
  const from = bars.find(bar => bar.date >= cutoff)?.date ?? bars[0].date;
  chart.timeScale().setVisibleRange({ from, to });
}

const control = 'rounded-md border border-[#36483f] px-2.5 py-1 text-xs text-[#c6d6ce] hover:bg-[#24362f] aria-pressed:bg-[#24362f] aria-pressed:text-[#a4f0cd] disabled:opacity-40';

export default function PriceChart({ bars }: { bars: Bars }) {
  const container = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi>(null);
  const lastBars = useRef<Bars>(null);
  const [range, changeRange] = useState<Range>('3M');
  const [style, setStyle] = useState<'Candles' | 'Line'>('Candles');
  const [enabled, setEnabled] = useState<Study[]>([]);
  const data = useMemo(() => priceStudies(bars), [bars]);

  useEffect(() => {
    const chart = createChart(container.current!, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: '#111714' }, textColor: '#a2b4aa', attributionLogo: true,
        panes: { separatorColor: '#25302b', separatorHoverColor: '#36483f' },
      },
      grid: { vertLines: { color: '#19231e' }, horzLines: { color: '#25302b' } },
      timeScale: { borderColor: '#25302b' },
      rightPriceScale: { borderColor: '#25302b' },
    });
    chartRef.current = chart;
    return () => {
      chartRef.current = null;
      chart.remove();
    };
  }, []);

  useEffect(() => {
    const chart = chartRef.current!;
    const visible = chart.timeScale().getVisibleRange();
    for (const pane of chart.panes()) for (const item of pane.getSeries()) chart.removeSeries(item);
    if (style === 'Candles') {
      chart.addSeries(CandlestickSeries, {
        upColor: '#83ddb6', downColor: '#f38e85', wickUpColor: '#83ddb6', wickDownColor: '#f38e85',
        borderVisible: false,
      }).setData(bars.map(bar => ({ ...bar, time: bar.date })));
    } else {
      chart.addSeries(LineSeries, { color: '#83ddb6', lineWidth: 2 })
        .setData(bars.map(bar => ({ time: bar.date, value: bar.close })));
    }
    const line = (points: typeof data.sma, color: string, title: string, pane = 0) =>
      chart.addSeries(LineSeries, {
        color, title, lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false,
      }, pane).setData(points);

    if (enabled.includes('sma') && data.sma.length) line(data.sma, '#edbd7d', 'SMA 20');
    if (enabled.includes('ema') && data.ema.length) line(data.ema, '#a7adeb', 'EMA 20');
    if (enabled.includes('bands') && data.upper.length) {
      line(data.upper, '#70abd2', 'Upper band');
      line(data.middle, '#5c839c', 'Middle band');
      line(data.lower, '#70abd2', 'Lower band');
    }
    let pane = 1;
    if (enabled.includes('rsi') && data.rsi.length) {
      const rsi = chart.addSeries(LineSeries, {
        color: '#a7adeb', title: 'RSI 14', lineWidth: 2, priceLineVisible: false,
        autoscaleInfoProvider: () => ({ priceRange: { minValue: 0, maxValue: 100 } }),
      }, pane++);
      rsi.setData(data.rsi);
      for (const price of [30, 70]) {
        rsi.createPriceLine({ price, color: '#788787', lineStyle: LineStyle.Dashed, axisLabelVisible: true });
      }
    }
    if (enabled.includes('macd') && data.signal.length) {
      chart.addSeries(HistogramSeries, {
        title: 'MACD histogram', priceLineVisible: false, lastValueVisible: false,
      }, pane).setData(data.histogram.map(point => ({ ...point, color: point.value >= 0 ? '#3f8d72' : '#a95754' })));
      line(data.macd, '#83ddb6', 'MACD', pane);
      line(data.signal, '#edbd7d', 'Signal', pane);
    }

    if (lastBars.current !== bars || !visible) setRange(chart, bars, range);
    else chart.timeScale().setVisibleRange(visible);
    lastBars.current = bars;
  }, [bars, data, enabled, style, range]);

  function showRange(next: Range) {
    changeRange(next);
    if (chartRef.current) setRange(chartRef.current, bars, next);
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-2">
        <div className="flex gap-1" role="group" aria-label="Date range">
          {(Object.keys(ranges) as Range[]).map(item => (
            <button key={item} type="button" className={control} aria-pressed={item === range} onClick={() => showRange(item)}>{item}</button>
          ))}
          <button type="button" className={control} onClick={() => showRange(range)}>Reset zoom</button>
        </div>
        <div className="flex gap-1" role="group" aria-label="Chart type">
          {(['Candles', 'Line'] as const).map(item => (
            <button key={item} type="button" className={control} aria-pressed={item === style} onClick={() => setStyle(item)}>{item}</button>
          ))}
        </div>
      </div>
      <div className="mb-3 flex flex-wrap gap-1" role="group" aria-label="Studies">
        {studies.map(({ id, label, minimum }) => (
          <button key={id} type="button" className={control} aria-pressed={enabled.includes(id)}
            disabled={bars.length < minimum} title={bars.length < minimum ? `Needs ${minimum} trading sessions` : undefined}
            onClick={() => setEnabled(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id])}>
            {label}
          </button>
        ))}
      </div>
      <div ref={container} className={enabled.includes('rsi') || enabled.includes('macd') ? 'h-108 min-w-0' : 'h-80 min-w-0'}
        role="img" aria-label={`Daily ${style.toLowerCase()} chart with ${bars.length} trading sessions`} />
    </div>
  );
}
