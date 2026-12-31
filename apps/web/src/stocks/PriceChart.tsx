import { useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';
import {
  CandlestickSeries, ColorType, CrosshairMode, HistogramSeries, LineSeries, LineStyle, createChart,
  type IChartApi, type ISeriesApi, type SeriesType, type Time,
} from 'lightweight-charts';
import type { BarInterval } from '../../../../contracts/market-mode';
import {
  availableIntervals, chartRanges, intervalLabels, rangeStartDate, sessionDate as chartSessionDate,
  type ChartRange,
} from '../../../../contracts/chart';
import type { Earnings, StockData } from '../../../../contracts/api-contracts';
import { bandFill, earningsMarkers, sessionBands } from './chart-overlays';
import { chartTime, formatChartTime, futureTimes, rightPad, sessionDate } from './chart-time';
import { emaPeriod, priceStudies, rangeVwap, smaPeriod, supportResistance } from './studies';
import { volumeProfile } from './volume-profile';

export function ChartIntervalControl({ interval, range, onChange, intervals }: {
  interval: BarInterval; range: ChartRange; onChange: (value: string) => void; intervals?: readonly BarInterval[];
}) {
  const options = intervals ?? availableIntervals(range);
  return (
    <label className="flex items-center gap-2 text-xs text-[#a2b4aa]">
      Interval
      <select className="rounded-md border border-[#36483f] bg-[#17231e] px-2 py-1 text-[#e9f4ee]"
        value={interval} onChange={event => onChange(event.target.value)}>
        {options.map(item => <option key={item} value={item}>{intervalLabels[item]}</option>)}
      </select>
    </label>
  );
}

type Bars = StockData['bars'];

const studies = [
  { id: 'sma', label: 'SMA 50', name: '50-session Simple Moving Average', minimum: smaPeriod, color: '#deaa65', description: 'Averages the last 50 closing prices with equal weight.' },
  { id: 'ema', label: 'EMA 200', name: '200-session Exponential Moving Average', minimum: emaPeriod, color: '#aa9ee2', description: 'Smooths closing prices with a 200-session period and gives more weight to recent closes.' },
  { id: 'bands', label: 'Bollinger 20', name: 'Bollinger Bands (20, 2)', minimum: 20, color: '#ee829e', description: 'Draws bands two standard deviations above and below the 20-session average close.' },
  { id: 'vwap', label: 'VWAP', name: 'Volume-Weighted Average Price', minimum: 1, color: '#62d4d6', needsVolume: true, description: 'Estimates the average trade price using daily prices and volume from the start of the selected period.' },
  { id: 'volume', label: 'Volume', name: 'Daily Trading Volume', minimum: 1, color: '#72c49b', needsVolume: true, description: 'Shows the number of shares traded each session, colored by candle direction.' },
  { id: 'profile', label: 'Volume Profile', name: 'Visible-Range Volume Profile', minimum: 1, color: '#b56bb6', needsVolume: true, description: 'Estimates volume by price across visible sessions by spreading daily volume across each day’s high–low range.' },
  { id: 'levels', label: 'Support / Resistance', name: 'Support and Resistance', minimum: 5, color: '#95b8af', description: 'Marks the nearest confirmed swing low and swing high around the latest close, using up to 60 sessions.' },
  { id: 'rsi', label: 'RSI 14', name: '14-session Relative Strength Index', minimum: 15, color: '#b5aafa', description: 'Compares recent gains and losses on a scale from 0 to 100.' },
  { id: 'macd', label: 'MACD 12/26/9', name: 'Moving Average Convergence Divergence', minimum: 34, color: '#83ddb6', description: 'Shows the difference between 12- and 26-session EMAs, a 9-session signal line, and their spread.' },
  { id: 'earnings', label: 'Earnings', name: 'Earnings Release Markers', minimum: 1, color: '#b98ce5', description: 'Hover or tap a marker to see the release date and reported earnings per share when available.' },
] as const;
type Study = typeof studies[number]['id'];
type StudyLabel = { title: string; color: string };
type StudyValue = StudyLabel & { value: number };
type Hover = {
  x: number; y: number; flipX: boolean; flipY: boolean;
  labels: StudyValue[]; earnings?: Earnings['events'][number];
};

function rangeStart(bars: Bars, range: ChartRange) {
  if (!bars.length) return 0;
  if (range === 'MAX') return 0;
  const last = bars.at(-1)!.date;
  const cutoff = rangeStartDate(range, new Date(last.length > 10 ? last : last + 'T00:00:00Z')).toISOString();
  const index = bars.findIndex(bar => bar.date >= cutoff || chartSessionDate(bar.date) >= cutoff.slice(0, 10));
  return Math.max(0, index < 0 ? 0 : index);
}

function withTimes<T extends { time: string }>(points: T[]) {
  return points.map(point => ({ ...point, time: chartTime(point.time) }));
}

function visibleEnd(count: number) {
  return count - 1 + rightPad;
}

const control = 'rounded border border-[#354247] px-2 py-1 text-xs text-[#c6d6ce] hover:bg-[#28363a] aria-pressed:border-[#52716d] aria-pressed:bg-[#26383b] aria-pressed:text-[#d9f2e9] disabled:opacity-40';

function intradayInterval(interval: BarInterval) {
  return interval === '1min' || interval === '5min' || interval === '15m' || interval === '30m' || interval === '1h' || interval === '4h';
}
const studyOptions = { priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false };
const axisStyle = { axisLabelTextColor: '#111714' };
const vwapColor = '#62d4d6';

function updateVwap(series: ISeriesApi<'Line'>, bars: Bars) {
  const points = rangeVwap(bars);
  series.setData(withTimes(points));
  for (const line of series.priceLines()) series.removePriceLine(line);
  const latest = points.at(-1);
  if (latest?.value !== undefined) {
    series.createPriceLine({ ...axisStyle, price: latest.value, color: vwapColor, lineVisible: false });
  }
}

export type ChartQuote = {
  name: string;
  ticker: string;
  source?: string;
  time?: string;
  price?: string;
  change?: string;
  changePositive?: boolean;
  stats?: { label: string; value: string }[];
};

export default function PriceChart({
  bars, earnings, earningsError, showEarnings, interval, range, extendedHours, onIntervalChange, onRangeChange, onExtendedHoursChange, quote,
  ranges = chartRanges, intervals, showExtendedHours = true, minBarSpacing,
}: {
  bars: Bars; earnings?: Earnings; earningsError?: string; showEarnings: boolean;
  interval: BarInterval; range: ChartRange; extendedHours: boolean;
  onIntervalChange: (value: string) => void; onRangeChange: (value: ChartRange) => void;
  onExtendedHoursChange: (value: boolean) => void; quote?: ChartQuote;
  ranges?: readonly ChartRange[]; intervals?: readonly BarInterval[]; showExtendedHours?: boolean;
  minBarSpacing?: number;
}) {
  const container = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi>(null);
  const lastBars = useRef<Bars>(null);
  const lastRange = useRef<ChartRange>(range);
  const selectedRange = useRef<ChartRange>(range);
  const vwap = useRef<ISeriesApi<'Line'>>(null);
  const studyLabels = useRef(new Map<ISeriesApi<SeriesType>, StudyLabel>());
  const levelLabels = useRef(new Map<string, StudyValue>());
  const earningsLabels = useRef(new Map<string, Earnings['events'][number]>());
  const earningsOverlay = useRef<ReturnType<typeof earningsMarkers>>(null);
  selectedRange.current = range;
  const [style, setStyle] = useState<'Candles' | 'Line'>('Candles');
  const [enabled, setEnabled] = useState<Study[]>(['sma', 'ema', 'bands', 'levels', 'volume', 'profile', 'earnings']);
  const [visible, setVisible] = useState<{ from: Time; to: Time } | null>(null);
  const [hover, setHover] = useState<Hover | null>(null);
  const chartShell = useRef<HTMLDivElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const data = useMemo(() => priceStudies(bars), [bars]);
  const hasVolume = bars.some(bar => bar.volume && bar.volume > 0);

  useEffect(() => {
    const element = container.current!;
    const intraday = interval === '1min' || interval === '5min' || interval === '15m' || interval === '30m' || interval === '1h' || interval === '4h';
    const chart = createChart(element, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: '#101719' }, textColor: '#a7b8b9', attributionLogo: true,
        panes: { separatorColor: '#324044', separatorHoverColor: '#526568' },
      },
      grid: { vertLines: { color: '#202c30' }, horzLines: { color: '#29363a' } },
      localization: intraday ? {
        timeFormatter: (time: Time) => formatChartTime(time),
      } : undefined,
      timeScale: {
        borderColor: '#324044', fixLeftEdge: true, fixRightEdge: false, rightOffset: rightPad,
        lockVisibleTimeRangeOnResize: true, timeVisible: intraday, secondsVisible: false,
        ...(minBarSpacing === undefined ? {} : { minBarSpacing }),
      },
      rightPriceScale: { borderColor: '#324044' },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: '#9bb0b3', width: 1, style: LineStyle.Dashed, labelVisible: true },
        horzLine: { color: '#9bb0b3', width: 1, style: LineStyle.Dashed, labelVisible: true },
      },
    });
    chartRef.current = chart;
    const scale = chart.timeScale();
    scale.subscribeVisibleTimeRangeChange(setVisible);
    const hideHover = () => setHover(null);
    const showHover = (clientX: number, clientY: number, labels: StudyValue[], earnings?: Earnings['events'][number]) => {
      if (!earnings && !labels.length) {
        hideHover();
        return;
      }
      const bounds = element.getBoundingClientRect();
      const x = clientX - bounds.left;
      const y = clientY - bounds.top;
      setHover({ x, y, labels, earnings, flipX: x > bounds.width - 182, flipY: y > bounds.height - (earnings ? 72 : 34 + labels.length * 20) });
    };
    let touchInput = false;
    let tapStart: { x: number; y: number } | undefined;
    chart.subscribeCrosshairMove(param => {
      if (touchInput) return;
      if (!param.point || !param.sourceEvent) {
        hideHover();
        return;
      }
      const labels = Array.from(studyLabels.current).flatMap(([series, label]) => {
        const point = param.seriesData.get(series);
        return point && 'value' in point && typeof point.value === 'number' ? [{ ...label, value: point.value }] : [];
      });
      const hoveredId = param.hoveredInfo?.objectId;
      const level = typeof hoveredId === 'string' ? levelLabels.current.get(hoveredId) : undefined;
      const earnings = typeof hoveredId === 'string' ? earningsLabels.current.get(hoveredId) : undefined;
      if (level) labels.push(level);
      showHover(param.sourceEvent.clientX, param.sourceEvent.clientY, labels, earnings);
    });
    const startTap = (event: PointerEvent) => {
      touchInput = event.pointerType === 'touch';
      tapStart = touchInput ? { x: event.clientX, y: event.clientY } : undefined;
    };
    const endTap = (event: PointerEvent) => {
      const start = tapStart;
      tapStart = undefined;
      if (event.pointerType !== 'touch' || !start || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 10) return;
      const bounds = element.getBoundingClientRect();
      const hit = earningsOverlay.current?.hitTest?.(event.clientX - bounds.left, event.clientY - bounds.top);
      showHover(event.clientX, event.clientY, [], hit ? earningsLabels.current.get(hit.externalId) : undefined);
    };
    const leave = () => { if (!touchInput) hideHover(); };
    const cancelTap = () => { tapStart = undefined; hideHover(); };
    const useMouse = (event: PointerEvent) => { if (event.pointerType === 'mouse') touchInput = false; };
    const pan = (event: WheelEvent) => {
      if (!event.shiftKey) return;
      event.preventDefault();
      event.stopPropagation();
      const logical = scale.getVisibleLogicalRange();
      if (!logical || !scale.width()) return;
      const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16
        : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? scale.width() : 1;
      const shift = (event.deltaX || event.deltaY) * unit * (logical.to - logical.from + 1) / scale.width();
      scale.scrollToPosition(scale.scrollPosition() + shift, false);
    };
    element.addEventListener('wheel', pan, { capture: true, passive: false });
    element.addEventListener('mouseleave', leave);
    element.addEventListener('pointermove', useMouse, true);
    element.addEventListener('pointerdown', startTap, true);
    element.addEventListener('pointerup', endTap, true);
    element.addEventListener('pointercancel', cancelTap, true);
    return () => {
      element.removeEventListener('wheel', pan, true);
      element.removeEventListener('mouseleave', leave);
      element.removeEventListener('pointermove', useMouse, true);
      element.removeEventListener('pointerdown', startTap, true);
      element.removeEventListener('pointerup', endTap, true);
      element.removeEventListener('pointercancel', cancelTap, true);
      scale.unsubscribeVisibleTimeRangeChange(setVisible);
      chartRef.current = null;
      lastBars.current = null;
      chart.remove();
    };
  }, [interval, minBarSpacing]);

  useEffect(() => {
    const chart = chartRef.current!;
    const scale = chart.timeScale();
    const previousBars = lastBars.current;
    const view = previousBars ? scale.getVisibleLogicalRange() : null;
    let shift = 0;
    let keepView = Boolean(view) && lastRange.current === range
      && previousBars?.[0]?.date === bars[0]?.date;
    if (keepView && view && previousBars && previousBars !== bars) {
      if (view.to >= previousBars.length - 1.5) {
        shift = bars.length - previousBars.length;
      } else {
        const index = Math.max(0, Math.ceil(view.from));
        const next = bars.findIndex(bar => bar.date === previousBars[index]?.date);
        keepView = next >= 0;
        shift = next - index;
      }
    }
    studyLabels.current.clear();
    levelLabels.current.clear();
    earningsLabels.current.clear();
    earningsOverlay.current = null;
    vwap.current = null;
    setHover(null);
    const existing = chart.panes().flatMap(pane => pane.getSeries());
    for (const series of existing) chart.removeSeries(series);

    const future = bars.length ? futureTimes(bars.at(-1)!.date, interval) : [];
    let price: Pick<ISeriesApi<'Line'>, 'priceToCoordinate' | 'attachPrimitive' | 'createPriceLine'>;
    if (style === 'Candles') {
      const series = chart.addSeries(CandlestickSeries, {
        upColor: 'transparent', downColor: '#ca6253', wickUpColor: '#8bce9c', wickDownColor: '#e07c6b',
        borderUpColor: '#8bce9c', borderDownColor: '#e07c6b',
      });
      series.setData([...bars.map(bar => ({ ...bar, time: chartTime(bar.date) })), ...future.map(time => ({ time }))]);
      price = series;
    } else {
      const series = chart.addSeries(LineSeries, { color: '#83ddb6', lineWidth: 2 });
      series.setData([
        ...bars.map(bar => ({ time: chartTime(bar.date), value: bar.close })),
        ...future.map(time => ({ time })),
      ]);
      price = series;
    }
    const addLine = (color: string, title: string, pane = 0, options: Parameters<ISeriesApi<'Line'>['applyOptions']>[0] = {}) => {
      const series = chart.addSeries(LineSeries, { ...studyOptions, color, lineWidth: 1, ...options }, pane);
      studyLabels.current.set(series, { title, color });
      return series;
    };

    const plotLine = (points: typeof data.sma, color: string, title: string, pane = 0, options?: Parameters<typeof addLine>[3]) => {
      const series = addLine(color, title, pane, options);
      series.setData(withTimes(points));
      const latest = points.at(-1);
      if (latest) series.createPriceLine({ ...axisStyle, price: latest.value, color, lineVisible: false });
      return series;
    };
    if (enabled.includes('sma') && data.sma.length) plotLine(data.sma, '#deaa65', 'SMA 50');
    if (enabled.includes('ema') && data.ema.length) plotLine(data.ema, '#aa9ee2', 'EMA 200');
    if (enabled.includes('bands') && data.upper.length) {
      price.attachPrimitive(bandFill(price, scale, withTimes(data.upper), withTimes(data.lower)));
      plotLine(data.upper, '#ee829e', 'Bollinger upper');
      plotLine(data.middle, '#71a48e', 'Bollinger middle', 0, { lineStyle: LineStyle.Dashed });
      plotLine(data.lower, '#5dd2aa', 'Bollinger lower');
    }
    const start = rangeStart(bars, selectedRange.current);
    if (enabled.includes('vwap') && hasVolume) {
      vwap.current = addLine(vwapColor, 'VWAP');
      updateVwap(vwap.current, bars.slice(start));
    }
    if (intradayInterval(interval) && extendedHours) price.attachPrimitive(sessionBands(scale, bars));
    if (enabled.includes('profile') && hasVolume) price.attachPrimitive(volumeProfile(price, scale, bars));
    if (enabled.includes('earnings') && earnings?.events.length) {
      for (const event of earnings.events) earningsLabels.current.set('earnings:' + event.date, event);
      earningsOverlay.current = earningsMarkers(price, scale, bars, earnings.events);
      price.attachPrimitive(earningsOverlay.current);
    }
    if (enabled.includes('levels')) {
      const { support, resistance } = supportResistance(bars);
      const levels = [
        { title: 'Support', value: support, color: '#75c796' },
        { title: 'Resistance', value: resistance, color: '#ef9e87' },
      ];
      for (const { title, value, color } of levels) {
        if (value === undefined) continue;
        levelLabels.current.set(title, { title, value, color });
        price.createPriceLine({ ...axisStyle, id: title, price: value, color, lineStyle: LineStyle.Dashed, hitTestTolerance: 4 });
      }
    }

    let pane = 1;
    if (enabled.includes('volume') && hasVolume) {
      const volume = chart.addSeries(HistogramSeries, { ...studyOptions, priceFormat: { type: 'volume' } }, pane++);
      volume.setData([
        ...bars.map(({ date, open, close, volume: value }) => {
          const time = chartTime(date);
          return value == null ? { time } : { time, value, color: close >= open ? '#589a77' : '#ac584d' };
        }),
        ...future.map(time => ({ time })),
      ]);
      studyLabels.current.set(volume, { title: 'Volume', color: '#72c49b' });
    }
    if (enabled.includes('rsi') && data.rsi.length) {
      const rsi = plotLine(data.rsi, '#b5aafa', 'RSI 14', pane++, {
        lineWidth: 2, autoscaleInfoProvider: () => ({ priceRange: { minValue: 0, maxValue: 100 } }),
      });
      for (const price of [30, 70]) {
        rsi.createPriceLine({ price, color: '#788787', lineStyle: LineStyle.Dashed, axisLabelVisible: false });
      }
    }
    if (enabled.includes('macd') && data.signal.length) {
      const histogram = chart.addSeries(HistogramSeries, studyOptions, pane++);
      histogram.setData(withTimes(data.histogram).map(point => ({ ...point, color: point.value >= 0 ? '#3f8d72' : '#a95754' })));
      const latest = data.histogram.at(-1)!;
      histogram.createPriceLine({
        ...axisStyle, price: latest.value, color: latest.value >= 0 ? '#83ddb6' : '#ef9e87', lineVisible: false,
      });
      studyLabels.current.set(histogram, { title: 'MACD histogram', color: '#a2b4aa' });
      plotLine(data.macd, '#83ddb6', 'MACD', pane - 1);
      plotLine(data.signal, '#edbd7d', 'MACD signal', pane - 1);
    }
    if (pane > 1) chart.panes()[0].setStretchFactor(4);
    if (bars.length) scale.setVisibleLogicalRange(view && keepView
      ? { from: view.from + shift, to: view.to + shift } : { from: start, to: visibleEnd(bars.length) });
    lastBars.current = bars;
    lastRange.current = range;
  }, [bars, data, earnings, enabled, extendedHours, hasVolume, interval, range, style]);

  function showRange(next: ChartRange) {
    selectedRange.current = next;
    onRangeChange(next);
    const start = rangeStart(bars, next);
    if (vwap.current) updateVwap(vwap.current, bars.slice(start));
    if (bars.length) chartRef.current?.timeScale().setVisibleLogicalRange({ from: start, to: visibleEnd(bars.length) });
  }

  useEffect(() => {
    const sync = () => setFullscreen(document.fullscreenElement === chartShell.current);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && fullscreen && document.fullscreenElement !== chartShell.current) setFullscreen(false);
    };
    document.addEventListener('fullscreenchange', sync);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('fullscreenchange', sync);
      document.removeEventListener('keydown', onKey);
    };
  }, [fullscreen]);

  async function toggleFullscreen() {
    const element = chartShell.current;
    if (!element) return;
    if (fullscreen || document.fullscreenElement === element) {
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => undefined);
      setFullscreen(false);
      return;
    }
    try {
      await element.requestFullscreen();
      setFullscreen(true);
    } catch {
      setFullscreen(true);
    }
  }

  return (
    <div ref={chartShell} className={fullscreen
      ? 'fixed inset-0 z-40 flex flex-col bg-[#121a1d] p-3 sm:p-4'
      : undefined}>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <ChartIntervalControl interval={interval} range={range} onChange={onIntervalChange} intervals={intervals} />
        <div className="flex flex-wrap gap-1" role="group" aria-label="Date range">
          {ranges.map(item => (
            <button key={item} type="button" className={control} aria-pressed={item === range} onClick={() => showRange(item)}>{item}</button>
          ))}
          <button type="button" className={control} onClick={() => showRange(range)}>Reset zoom</button>
        </div>
        {showExtendedHours && (
          <button type="button" className={control} aria-pressed={extendedHours} onClick={() => onExtendedHoursChange(!extendedHours)}>
            Extended hours
          </button>
        )}
        <div className="flex gap-1" role="group" aria-label="Chart type">
          {(['Candles', 'Line'] as const).map(item => (
            <button key={item} type="button" className={control} aria-pressed={item === style} onClick={() => setStyle(item)}>{item}</button>
          ))}
        </div>
        <button type="button" className={`ml-auto inline-flex items-center gap-1.5 ${control}`}
          aria-pressed={fullscreen} onClick={() => void toggleFullscreen()}>
          {fullscreen ? <Minimize2 size={12} aria-hidden="true" /> : <Maximize2 size={12} aria-hidden="true" />}
          {fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
        </button>
      </div>
      <div className="relative mb-2 flex flex-wrap gap-1" role="group" aria-label="Studies">
        {studies.filter(({ id }) => id !== 'earnings' || showEarnings).map(study => {
          const { id, label, name, minimum, color, description } = study;
          const unavailable = bars.length < minimum ? `Needs ${minimum} trading sessions`
            : 'needsVolume' in study && !hasVolume ? 'Volume data is unavailable'
            : id === 'earnings' ? earningsError ?? (earnings && !earnings.events.length ? 'No reported release dates available.' : undefined)
            : undefined;
          return (
            <div className="group sm:relative" key={id}>
              <button type="button" className={`inline-flex items-center gap-1.5 ${control}`}
                aria-pressed={!unavailable && enabled.includes(id)} aria-describedby={`study-${id}`} disabled={Boolean(unavailable)}
                onClick={() => setEnabled(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id])}>
                <span className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: color }} aria-hidden="true" />
                {label}
              </button>
              <div id={`study-${id}`} role="tooltip"
                className="pointer-events-none invisible absolute top-full left-0 z-20 mt-1 w-56 rounded-md border border-[#3b4a4d] bg-[#1e2a2e] p-2 text-xs text-[#becdce] shadow-lg group-hover:visible group-has-[:focus-visible]:visible">
                <p className="mb-0.5 font-semibold text-[#edf3f2]">{name}</p>
                <p>{description}</p>
                {unavailable && <p className="mt-1 text-amber-200">{unavailable}</p>}
              </div>
            </div>
          );
        })}
      </div>
      <div className="mb-2 flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs text-[#a2b4aa]">
        <span aria-label="Visible dates">{visible ? `${formatChartTime(visible.from)} – ${formatChartTime(visible.to)}` : ''}</span>
        <span className="hidden md:inline">Drag or Shift + scroll to pan · Scroll to zoom</span>
      </div>
      <div className={`relative min-w-0 ${fullscreen ? 'min-h-0 flex-1' : ''}`}>
        <div ref={container} className={`${fullscreen ? 'h-full' : 'h-[clamp(390px,68vh,900px)]'} w-full`}
          role="img" aria-label={`${style} chart with ${bars.length} bars`} />
        {quote && (
          <div className="pointer-events-none absolute left-1.5 top-1.5 z-[5] max-w-[min(100%-3.5rem,32rem)] rounded-md bg-[#101719]/80 px-2 py-1.5 shadow-sm backdrop-blur-[2px] sm:left-2 sm:top-2">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <p className="text-sm font-semibold text-[#e9f4ee]">{quote.name}</p>
              <p className="text-[11px] text-[#a2b4aa]">
                {quote.ticker}{quote.source && ' · ' + quote.source}{quote.time && ' · ' + quote.time}
              </p>
            </div>
            {quote.price && (
              <p className="mt-0.5 flex flex-wrap items-baseline gap-2 font-mono text-sm font-semibold text-[#dbe9e5]">
                {quote.price}
                {quote.change && (
                  <span className={quote.changePositive ? 'text-[#83ddb6]' : 'text-[#f38e85]'}>{quote.change}</span>
                )}
              </p>
            )}
            {quote.stats && quote.stats.length > 0 && (
              <dl className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] sm:text-[11px]">
                {quote.stats.map(({ label, value }) => (
                  <div key={label} className="flex items-baseline gap-1">
                    <dt className="text-[#a2b4aa]">{label}</dt>
                    <dd className="font-mono font-semibold text-[#e9f4ee]">{value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        )}
        {hover && (
          <div className="pointer-events-none absolute z-10 w-max rounded-md border border-[#3b4a4d] bg-[#1e2a2e]/95 px-2 py-1 text-xs shadow-lg"
            style={{
              left: hover.x + (hover.flipX ? -12 : 12), top: hover.y + (hover.flipY ? -12 : 12),
              translate: `${hover.flipX ? '-100%' : '0'} ${hover.flipY ? '-100%' : '0'}`,
            }} data-chart-readout>
            {hover.earnings ? (
              <div className="space-y-0.5 py-0.5">
                <p className="font-semibold text-[#e5cbfd]">Earnings release</p>
                <p>Reported EPS {hover.earnings.eps == null ? 'unavailable' : `${hover.earnings.eps.toFixed(2)} ${hover.earnings.currency ?? ''}`}</p>
                <p className="text-[#bdcace]">{hover.earnings.date} · {earnings?.source}</p>
              </div>
            ) : hover.labels.map(({ title, color, value }) => (
              <div key={title} className="flex items-center justify-between gap-3 py-0.5">
                <span style={{ color }}>{title}</span>
                <span className="font-mono text-[#e9f4ee]">{title === 'Volume' ? value.toLocaleString('en-US') : value.toFixed(2)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
