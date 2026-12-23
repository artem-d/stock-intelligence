import React, { useEffect, useRef, useState } from 'react';
import * as d3 from 'd3';
import { motion, AnimatePresence } from 'motion/react';
import { TrendingUp, Globe, RefreshCcw, Info, ChevronRight, LayoutDashboard } from 'lucide-react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type { MarketMode, PriceSource } from '../../market-mode';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

interface RRGPoint {
  date: string;
  rsRatio: number;
  rsMomentum: number;
}

interface RRGData extends PriceSource {
  ticker: string;
  data: RRGPoint[];
}

interface RotationResult {
  data: RRGData[];
  missing: string[];
  benchmarkSource: PriceSource;
}

const DATASETS = {
  sectors: {
    name: "US Sector Rotation",
    tickers: ["XLF", "XLE", "XLK", "XLV", "XLI", "XLB", "XLY", "XLP", "XLU", "XLRE", "XLC"],
    benchmark: "SPY",
    description: "SPDR Sector ETFs vs S&P 500"
  },
  countries: {
    name: "Country Rotation",
    tickers: ["EFA", "EWJ", "EWG", "EWU", "EWZ", "EWT", "INDA", "FXI", "EWC", "EWA"],
    benchmark: "URTH",
    description: "Major Country ETFs vs MSCI World"
  }
};

const TICKER_NAMES: Record<string, string> = {
  // Sectors
  "XLF": "Financials",
  "XLE": "Energy",
  "XLK": "Technology",
  "XLV": "Health Care",
  "XLI": "Industrials",
  "XLB": "Materials",
  "XLY": "Cons Discretionary",
  "XLP": "Cons Staples",
  "XLU": "Utilities",
  "XLRE": "Real Estate",
  "XLC": "Comm Services",
  // Countries
  "EFA": "EAFE",
  "EWJ": "Japan",
  "EWG": "Germany",
  "EWU": "UK",
  "EWZ": "Brazil",
  "EWT": "Taiwan",
  "INDA": "India",
  "FXI": "China",
  "EWC": "Canada",
  "EWA": "Australia",
  "SPY": "S&P 500",
  "URTH": "MSCI World"
};

const QUADRANTS = [
  { name: "Leading", x: [100, 110], y: [100, 110], color: "rgba(0, 255, 0, 0.05)", textColor: "text-[#00ff00]" },
  { name: "Weakening", x: [100, 110], y: [90, 100], color: "rgba(255, 255, 0, 0.05)", textColor: "text-[#ffff00]" },
  { name: "Lagging", x: [90, 100], y: [90, 100], color: "rgba(255, 0, 0, 0.05)", textColor: "text-[#ff0000]" },
  { name: "Improving", x: [90, 100], y: [100, 110], color: "rgba(0, 255, 255, 0.05)", textColor: "text-[#00ffff]" },
];

export default function Rotation({ mode }: { mode: MarketMode }) {
  const [activeDataset, setActiveDataset] = useState<keyof typeof DATASETS>("sectors");
  const [result, setResult] = useState<(RotationResult & { scope: string })>();
  const [failure, setFailure] = useState<{ request: string; message: string }>();
  const [trailLength, setTrailLength] = useState(6);
  const [selections, setSelections] = useState<Record<keyof typeof DATASETS, string[]>>({
    sectors: ['XLK'],
    countries: [],
  });
  const [showNames, setShowNames] = useState(true);
  const [refresh, setRefresh] = useState(0);

  const { tickers, benchmark } = DATASETS[activeDataset];
  const selectedAssets = selections[activeDataset];
  const scope = `${activeDataset}:${mode}:${refresh}`;
  const current = result?.scope === scope ? result : undefined;
  const data = current?.data.filter(item => selectedAssets.includes(item.ticker)) ?? [];
  const missing = current?.missing.filter(ticker => selectedAssets.includes(ticker)) ?? [];
  const benchmarkSource = selectedAssets.length ? current?.benchmarkSource : undefined;
  const needsPrices = selectedAssets.some(ticker => !data.some(item => item.ticker === ticker) && !missing.includes(ticker));
  const requestedTickers = needsPrices ? tickers.filter(ticker => selectedAssets.includes(ticker)).join(',') : '';
  const request = `${scope}:${requestedTickers}`;
  const error = requestedTickers && failure?.request === request ? failure.message : undefined;
  const loading = Boolean(requestedTickers && !error);
  const fallback = [benchmarkSource, ...data].find(item => item?.fallbackFrom);
  const fallbackSymbols = [
    ...(benchmarkSource?.fallbackFrom ? [benchmark] : []),
    ...data.filter(item => item.fallbackFrom).map(item => item.ticker),
  ];

  useEffect(() => {
    if (!requestedTickers) return;
    const controller = new AbortController();
    setFailure(undefined);
    const query = new URLSearchParams({ tickers: requestedTickers, benchmark, mode });
    fetch('/api/rrg-data?' + query, { signal: controller.signal })
      .then(async response => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error);
        if (controller.signal.aborted) return;
        const incoming: RotationResult = payload;
        setResult({ ...incoming, scope });
      })
      .catch(error => {
        if (!controller.signal.aborted) setFailure({ request, message: error.message });
      });
    return () => controller.abort();
  }, [benchmark, mode, request, requestedTickers, scope]);

  const fetchData = () => setRefresh(value => value + 1);

  const toggleAsset = (id: string) => {
    setSelections(previous => {
      const selected = previous[activeDataset];
      return {
        ...previous,
        [activeDataset]: selected.includes(id) ? selected.filter(ticker => ticker !== id) : [...selected, id],
      };
    });
  };

  const toggleAll = () => {
    setSelections(previous => ({
      ...previous,
      [activeDataset]: previous[activeDataset].length === tickers.length ? [] : tickers,
    }));
  };

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white font-sans selection:bg-amber-500/30">
      {/* Header */}
      <header className="border-b border-[#333] bg-[#1a1a1a]/80 backdrop-blur-md">
        <div className="max-w-[1600px] mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-[#ff9900] rounded flex items-center justify-center text-black shadow-lg shadow-amber-900/20">
              <TrendingUp size={20} />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-[#ff9900]">Rotation Graphs</h1>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="flex bg-black p-1 rounded border border-[#333]">
              <button
                onClick={() => setActiveDataset("sectors")}
                className={cn(
                  "px-4 py-1.5 rounded text-xs font-bold transition-all duration-200 flex items-center gap-2",
                  activeDataset === "sectors" ? "bg-[#333] text-[#ff9900]" : "text-white/40 hover:text-white/60"
                )}
              >
                <LayoutDashboard size={14} />
                US SECTORS
              </button>
              <button
                onClick={() => setActiveDataset("countries")}
                className={cn(
                  "px-4 py-1.5 rounded text-xs font-bold transition-all duration-200 flex items-center gap-2",
                  activeDataset === "countries" ? "bg-[#333] text-[#ff9900]" : "text-white/40 hover:text-white/60"
                )}
              >
                <Globe size={14} />
                COUNTRIES
              </button>
            </div>
            <button 
              onClick={fetchData}
              className="p-2 rounded hover:bg-[#333] transition-colors text-white/60"
              title="Refresh Data"
            >
              <RefreshCcw size={18} className={loading ? "animate-spin" : ""} />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-[1600px] mx-auto px-4 py-4 h-[calc(100vh-80px)] flex flex-col">
        {fallback && (
          <p role="status" className="mb-2 text-sm text-amber-300">
            Using {fallback.source} as a fallback from {fallback.fallbackFrom} for {fallbackSymbols.join(', ')}.
          </p>
        )}
        {missing.length > 0 && <p role="status" className="text-sm text-amber-300">Unavailable: {missing.join(', ')}</p>}
        {data.length > 0 && (loading || error) && (
          <p role="status" className="mb-2 text-sm text-amber-300">{error ?? 'Loading selected ETFs…'}</p>
        )}
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-6 min-h-0">
          {/* Left Sidebar Info */}
          <div className="lg:col-span-2 space-y-6 overflow-y-auto pr-2 custom-scrollbar">
            <div className="bg-[#1a1a1a] rounded-xl p-6 border border-[#333]">
              <h2 className="text-sm font-black uppercase tracking-widest text-[#ff9900] mb-4">{DATASETS[activeDataset].name}</h2>
              <p className="text-xs text-white/60 leading-relaxed mb-6">
                {DATASETS[activeDataset].description}. Benchmark: <span className="font-bold text-white">{DATASETS[activeDataset].benchmark}</span>
                {benchmarkSource && ` · ${benchmarkSource.source}`}
              </p>
              
              <div className="space-y-4">
                <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-white/40">
                  <span>Trail Length</span>
                  <span className="text-[#ff9900]">{trailLength} Wks</span>
                </div>
                <input 
                  type="range" 
                  min="1" 
                  max="24" 
                  value={trailLength} 
                  onChange={(e) => setTrailLength(parseInt(e.target.value))}
                  className="w-full h-1 bg-[#333] rounded-lg appearance-none cursor-pointer accent-[#ff9900]"
                />

                <div className="flex items-center justify-between pt-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-white/40">Display Labels</span>
                  <button 
                    onClick={() => setShowNames(!showNames)}
                    className="flex items-center gap-2 bg-black/40 border border-[#333] px-2 py-1 rounded text-[9px] font-bold uppercase hover:border-[#ff9900]/50 transition-colors"
                  >
                    <span className={cn(showNames ? "text-[#ff9900]" : "text-white/40")}>Names</span>
                    <span className="text-white/20">|</span>
                    <span className={cn(!showNames ? "text-[#ff9900]" : "text-white/40")}>Tickers</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="bg-[#1a1a1a] border border-[#333] rounded-xl p-6">
              <div className="flex items-center gap-2 mb-4">
                <Info size={16} className="text-[#ff9900]" />
                <h3 className="text-xs font-black uppercase tracking-widest">Legend</h3>
              </div>
              <ul className="space-y-4 text-[11px] text-white/60">
                <li className="flex gap-3">
                  <div className="w-1.5 h-1.5 rounded-full bg-[#00ff00] mt-1 shrink-0" />
                  <span><strong className="text-white uppercase">Leading:</strong> Outperforming with positive momentum.</span>
                </li>
                <li className="flex gap-3">
                  <div className="w-1.5 h-1.5 rounded-full bg-[#ffff00] mt-1 shrink-0" />
                  <span><strong className="text-white uppercase">Weakening:</strong> Outperforming but losing momentum.</span>
                </li>
                <li className="flex gap-3">
                  <div className="w-1.5 h-1.5 rounded-full bg-[#ff0000] mt-1 shrink-0" />
                  <span><strong className="text-white uppercase">Lagging:</strong> Underperforming with negative momentum.</span>
                </li>
                <li className="flex gap-3">
                  <div className="w-1.5 h-1.5 rounded-full bg-[#00ffff] mt-1 shrink-0" />
                  <span><strong className="text-white uppercase">Improving:</strong> Underperforming but gaining momentum.</span>
                </li>
              </ul>
            </div>
          </div>

          {/* Chart Area */}
          <div className="lg:col-span-8 flex flex-col min-h-0">
            <div className="flex-1 bg-[#1a1a1a] rounded-xl p-2 border border-[#333] flex flex-col relative overflow-hidden">
              {/* Bloomberg Grid Background Effect */}
              <div className="absolute inset-0 opacity-[0.03] pointer-events-none" 
                   style={{ backgroundImage: 'radial-gradient(#fff 1px, transparent 1px)', backgroundSize: '20px 20px' }} />
              
              {data.length > 0 ? (
                <RRGChart data={data} trailLength={trailLength} showNames={showNames} />
              ) : loading ? (
                <div className="min-h-64 flex-1 flex flex-col items-center justify-center gap-4 relative z-10">
                  <div className="w-10 h-10 border-2 border-[#ff9900]/20 border-t-[#ff9900] rounded-full animate-spin" />
                  <p className="text-[10px] font-black uppercase tracking-[0.2em] text-white/40 animate-pulse">Loading weekly prices…</p>
                </div>
              ) : error ? (
                <div className="min-h-64 flex-1 flex flex-col items-center justify-center gap-4 p-4 text-center text-red-400 relative z-10">
                  <p className="font-black uppercase tracking-widest">Data Error</p>
                  <p className="text-xs opacity-80">{error}</p>
                  <button onClick={fetchData} className="px-6 py-2 bg-red-500/10 border border-red-500/20 rounded font-bold text-xs uppercase hover:bg-red-500/20 transition-colors">Retry Connection</button>
                </div>
              ) : (
                <p className="grid min-h-64 flex-1 place-items-center p-4 text-center text-sm text-white/60">
                  {selectedAssets.length ? 'No rotation data is available for the selected ETFs.' : 'Select an ETF to show its rotation trail.'}
                </p>
              )}
            </div>
          </div>

          {/* Right Sidebar Selection */}
          <div className="lg:col-span-2 flex flex-col min-h-0">
            <div className="flex-1 bg-[#1a1a1a] border border-[#333] rounded-xl flex flex-col overflow-hidden">
              <div className="p-4 border-b border-[#333] flex items-center justify-between bg-[#222]">
                <h3 className="text-[10px] font-black uppercase tracking-widest text-[#ff9900]">Constituents</h3>
                <button 
                  onClick={toggleAll}
                  className="text-[9px] font-bold text-white/40 hover:text-white/60 uppercase"
                >
                  {selectedAssets.length === tickers.length ? "Deselect All" : "Select All"}
                </button>
              </div>
              <div className="flex-1 overflow-y-auto custom-scrollbar">
                <table className="w-full text-[10px] text-left border-collapse">
                  <thead className="sticky top-0 bg-[#1a1a1a] z-10">
                    <tr className="border-b border-[#333]">
                      <th className="px-3 py-2 font-black text-white/40 uppercase">Constituent</th>
                      <th className="px-3 py-2 font-black text-white/40 uppercase text-right">Show</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tickers.map(ticker => (
                      <tr 
                        key={ticker}
                        className={cn(
                          "border-b border-[#333]/50 hover:bg-white/5 cursor-pointer transition-colors",
                          !selectedAssets.includes(ticker) && "opacity-40"
                        )}
                        onClick={() => toggleAsset(ticker)}
                      >
                        <td className="px-3 py-2">
                          <span className="text-white/80 font-medium">{TICKER_NAMES[ticker] || ticker}</span>
                          <span className="text-[#ff9900] font-bold ml-2">({ticker})</span>
                        </td>
                        <td className="px-3 py-2 text-right">
                          <input 
                            type="checkbox" 
                            aria-label={`Show ${TICKER_NAMES[ticker]} (${ticker})`}
                            checked={selectedAssets.includes(ticker)}
                            onClick={event => event.stopPropagation()}
                            onChange={() => toggleAsset(ticker)}
                            className="accent-[#ff9900]"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

function RRGChart({ data, trailLength, showNames }: { data: RRGData[], trailLength: number, showNames: boolean }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [hoveredTicker, setHoveredTicker] = useState<string | null>(null);

  useEffect(() => {
    if (!svgRef.current || data.length === 0) return;

    const svg = d3.select(svgRef.current);
    svg.selectAll("*").remove();

    const width = svgRef.current.clientWidth;
    const height = svgRef.current.clientHeight;
    const margin = { top: 15, right: 15, bottom: 35, left: 35 };

    const chartWidth = width - margin.left - margin.right;
    const chartHeight = height - margin.top - margin.bottom;
    
    // Ensure 1:1 aspect ratio for the chart area to make rotations look circular
    const size = Math.min(chartWidth, chartHeight);
    const offsetX = (chartWidth - size) / 2;
    const offsetY = (chartHeight - size) / 2;

    const g = svg.append("g")
      .attr("transform", `translate(${margin.left + offsetX},${margin.top + offsetY})`);

    // Find min/max for scales
    const allPoints = data.flatMap(d => d.data.slice(-trailLength));
    const xExtent = d3.extent(allPoints, d => d.rsRatio) as [number, number];
    const yExtent = d3.extent(allPoints, d => d.rsMomentum) as [number, number];

    // Padding in log space
    const padding = 0.015; 
    let logXMin = Math.log10(xExtent[0]) - padding;
    let logXMax = Math.log10(xExtent[1]) + padding;
    let logYMin = Math.log10(yExtent[0]) - padding;
    let logYMax = Math.log10(yExtent[1]) + padding;

    // Ensure 100 (log10=2) is included in the domain with some breathing room
    logXMin = Math.min(logXMin, 2 - 0.01);
    logXMax = Math.max(logXMax, 2 + 0.01);
    logYMin = Math.min(logYMin, 2 - 0.01);
    logYMax = Math.max(logYMax, 2 + 0.01);

    // To keep 1:1 aspect ratio (circular rotations), the log-range per pixel must be the same.
    // Since width=height=size, we just need logXRange == logYRange.
    const logXRange = logXMax - logXMin;
    const logYRange = logYMax - logYMin;
    const maxRange = Math.max(logXRange, logYRange, 0.04); // Minimum range of ~10%

    // Expand both ranges to match the maxRange while keeping their relative data centering
    const xCenter = (logXMin + logXMax) / 2;
    const yCenter = (logYMin + logYMax) / 2;

    const xScale = d3.scaleLog()
      .domain([Math.pow(10, xCenter - maxRange / 2), Math.pow(10, xCenter + maxRange / 2)])
      .range([0, size]);

    const yScale = d3.scaleLog()
      .domain([Math.pow(10, yCenter - maxRange / 2), Math.pow(10, yCenter + maxRange / 2)])
      .range([size, 0]);

    const midX = xScale(100);
    const midY = yScale(100);

    // Draw Quadrants
    // Top-Right: Leading
    g.append("rect").attr("x", midX).attr("y", 0).attr("width", size - midX).attr("height", midY).attr("fill", "#00ff00").attr("fill-opacity", 0.02); 
    // Bottom-Right: Weakening
    g.append("rect").attr("x", midX).attr("y", midY).attr("width", size - midX).attr("height", size - midY).attr("fill", "#ffff00").attr("fill-opacity", 0.02);
    // Bottom-Left: Lagging
    g.append("rect").attr("x", 0).attr("y", midY).attr("width", midX).attr("height", size - midY).attr("fill", "#ff0000").attr("fill-opacity", 0.02);
    // Top-Left: Improving
    g.append("rect").attr("x", 0).attr("y", 0).attr("width", midX).attr("height", midY).attr("fill", "#00ffff").attr("fill-opacity", 0.02);

    // Background Rotation Arrows (Large semi-transparent arced arrows)
    const drawBgArrow = (path: string, color: string) => {
      g.append("path")
        .attr("d", path)
        .attr("fill", color)
        .attr("fill-opacity", 0.05)
        .attr("pointer-events", "none");
    };

    const r1 = size * 0.35;
    const r2 = size * 0.45;
    const center = size / 2;
    const arrowSize = size * 0.05;

    // Arced arrow path generator
    const arcArrow = (startAngle: number, endAngle: number, color: string) => {
      const arc = d3.arc<null>()
        .innerRadius(r1)
        .outerRadius(r2)
        .startAngle(startAngle)
        .endAngle(endAngle);

      g.append("path")
        .attr("d", arc(null) as string)
        .attr("transform", `translate(${center},${center})`)
        .attr("fill", color)
        .attr("fill-opacity", 0.04)
        .attr("pointer-events", "none");

      // Draw arrowhead at the end of the arc
      const angle = endAngle - Math.PI/2;
      const ax = center + r2 * Math.cos(angle);
      const ay = center + r2 * Math.sin(angle);
      const bx = center + r1 * Math.cos(angle);
      const by = center + r1 * Math.sin(angle);
      const cx = center + (r1 + r2)/2 * Math.cos(angle + 0.15);
      const cy = center + (r1 + r2)/2 * Math.sin(angle + 0.15);

      g.append("path")
        .attr("d", `M ${ax} ${ay} L ${bx} ${by} L ${cx} ${cy} Z`)
        .attr("fill", color)
        .attr("fill-opacity", 0.06)
        .attr("pointer-events", "none");
    };

    arcArrow(-Math.PI/2 + 0.2, 0 - 0.2, "#00ff00"); // Improving -> Leading
    arcArrow(0 + 0.2, Math.PI/2 - 0.2, "#ffff00");  // Leading -> Weakening
    arcArrow(Math.PI/2 + 0.2, Math.PI - 0.2, "#ff0000"); // Weakening -> Lagging
    arcArrow(Math.PI + 0.2, 3*Math.PI/2 - 0.2, "#00ffff"); // Lagging -> Improving

    // Quadrant Labels
    const labelPadding = 15;
    g.append("text").attr("x", size - labelPadding).attr("y", labelPadding).attr("text-anchor", "end").attr("dominant-baseline", "hanging").attr("class", "text-[18px] font-black fill-white/10 uppercase tracking-tighter").text("Leading");
    g.append("text").attr("x", size - labelPadding).attr("y", size - labelPadding).attr("text-anchor", "end").attr("dominant-baseline", "baseline").attr("class", "text-[18px] font-black fill-white/10 uppercase tracking-tighter").text("Weakening");
    g.append("text").attr("x", labelPadding).attr("y", size - labelPadding).attr("text-anchor", "start").attr("dominant-baseline", "baseline").attr("class", "text-[18px] font-black fill-white/10 uppercase tracking-tighter").text("Lagging");
    g.append("text").attr("x", labelPadding).attr("y", labelPadding).attr("text-anchor", "start").attr("dominant-baseline", "hanging").attr("class", "text-[18px] font-black fill-white/10 uppercase tracking-tighter").text("Improving");

    // Grid lines
    g.append("line").attr("x1", midX).attr("y1", 0).attr("x2", midX).attr("y2", size).attr("stroke", "rgba(255,255,255,0.3)").attr("stroke-width", 1).attr("stroke-dasharray", "5,5");
    g.append("line").attr("x1", 0).attr("y1", midY).attr("x2", size).attr("y2", midY).attr("stroke", "rgba(255,255,255,0.3)").attr("stroke-width", 1).attr("stroke-dasharray", "5,5");

    // Axes
    const xAxis = d3.axisBottom(xScale)
      .ticks(10)
      .tickSize(-size)
      .tickFormat(d => {
        const val = d.valueOf();
        return val % 1 === 0 ? val.toString() : val.toFixed(1);
      });

    const yAxis = d3.axisLeft(yScale)
      .ticks(10)
      .tickSize(-size)
      .tickFormat(d => {
        const val = d.valueOf();
        return val % 1 === 0 ? val.toString() : val.toFixed(1);
      });

    g.append("g")
      .attr("transform", `translate(0,${size})`)
      .call(xAxis)
      .attr("class", "text-white/40 font-mono text-[10px]")
      .selectAll("line").attr("stroke", "rgba(255,255,255,0.05)");

    g.append("g")
      .call(yAxis)
      .attr("class", "text-white/40 font-mono text-[10px]")
      .selectAll("line").attr("stroke", "rgba(255,255,255,0.05)");

    // Jagged Axis Breaks (Bloomberg Style)
    const drawJaggedBreak = (parent: any, x: number, y: number, rotate: number) => {
      const gBreak = parent.append("g")
        .attr("transform", `translate(${x},${y}) rotate(${rotate})`);
      
      // The "lightning bolt" jagged break
      gBreak.append("path")
        .attr("d", "M -8 0 L -3 -6 L 3 6 L 8 0")
        .attr("fill", "none")
        .attr("stroke", "#ffffff")
        .attr("stroke-width", 1.5)
        .attr("stroke-linejoin", "round");
    };

    // Bottom Axis Breaks (at the very ends of the axis line)
    drawJaggedBreak(g, 0, size, 0);
    drawJaggedBreak(g, size, size, 0);
    // Left Axis Breaks
    drawJaggedBreak(g, 0, 0, 90);
    drawJaggedBreak(g, 0, size, 90);

    // Axis Labels
    g.append("text")
      .attr("x", size / 2)
      .attr("y", size + 30)
      .attr("text-anchor", "middle")
      .attr("class", "text-[11px] font-bold fill-white/60")
      .text("Ratio");

    g.append("text")
      .attr("transform", "rotate(-90)")
      .attr("x", -size / 2)
      .attr("y", -28)
      .attr("text-anchor", "middle")
      .attr("class", "text-[11px] font-bold fill-white/60")
      .text("Momentum");

    // Crosshair Tracking
    const crosshairG = g.append("g").attr("class", "crosshair").style("display", "none");
    const vLine = crosshairG.append("line").attr("stroke", "rgba(255,255,255,0.2)").attr("stroke-width", 1).attr("stroke-dasharray", "3,3");
    const hLine = crosshairG.append("line").attr("stroke", "rgba(255,255,255,0.2)").attr("stroke-width", 1).attr("stroke-dasharray", "3,3");
    
    const crosshairLabel = crosshairG.append("g");
    const labelBg = crosshairLabel.append("rect").attr("fill", "#222").attr("rx", 4).attr("stroke", "#444");
    const labelText = crosshairLabel.append("text").attr("fill", "#ff9900").attr("font-size", "10px").attr("font-weight", "bold").attr("text-anchor", "middle").attr("dominant-baseline", "middle");

    svg.on("mousemove", (event) => {
      const [mx, my] = d3.pointer(event);
      const chartX = mx - margin.left;
      const chartY = my - margin.top;

      if (chartX >= 0 && chartX <= size && chartY >= 0 && chartY <= size) {
        // Snapping logic: find nearest latest point
        let nearestPoint: { x: number, y: number, ratio: number, momentum: number, ticker: string } | null = null;
        let minDistance = Infinity;

        for (const tickerData of data) {
          const latest = tickerData.data.at(-1);
          if (!latest) continue;

          const px = xScale(latest.rsRatio);
          const py = yScale(latest.rsMomentum);
          const dist = Math.sqrt(Math.pow(chartX - px, 2) + Math.pow(chartY - py, 2));

          if (dist < minDistance) {
            minDistance = dist;
            nearestPoint = { x: px, y: py, ratio: latest.rsRatio, momentum: latest.rsMomentum, ticker: tickerData.ticker };
          }
        }

        // Snap if within a reasonable radius (e.g., 150px for a "magnetic" feel)
        if (nearestPoint && minDistance < 150) {
          const { x, y, ratio, momentum, ticker } = nearestPoint;
          crosshairG.style("display", null);
          vLine.attr("x1", x).attr("y1", 0).attr("x2", x).attr("y2", size);
          hLine.attr("x1", 0).attr("y1", y).attr("x2", size).attr("y2", y);

          const text = `${ticker} | R: ${ratio.toFixed(2)} | M: ${momentum.toFixed(2)}`;
          labelText.text(text);
          
          const textNode = labelText.node() as SVGTextElement;
          const bbox = textNode.getBBox();
          labelBg.attr("x", -bbox.width/2 - 5).attr("y", -bbox.height/2 - 3).attr("width", bbox.width + 10).attr("height", bbox.height + 6);
          
          // Position label away from edges
          let lx = x + 10;
          let ly = y - 15;
          if (lx + bbox.width > size) lx = x - bbox.width - 10;
          if (ly < 0) ly = y + 20;
          
          crosshairLabel.attr("transform", `translate(${lx + bbox.width/2},${ly})`);
        } else {
          crosshairG.style("display", "none");
        }
      } else {
        crosshairG.style("display", "none");
      }
    });

    svg.on("mouseleave", () => {
      crosshairG.style("display", "none");
    });

    // Draw Trails and Points
    const line = d3.line<RRGPoint>()
      .x(d => xScale(d.rsRatio))
      .y(d => yScale(d.rsMomentum))
      .curve(d3.curveLinear);

    // Bloomberg style colors for trails
    const bbColors = ["#00ffff", "#ff00ff", "#ffff00", "#00ff00", "#ff9900", "#ffffff", "#0080ff", "#ff0000", "#80ff00", "#ff0080", "#00ff80"];
    const colorScale = d3.scaleOrdinal(bbColors);

    data.forEach((tickerData, i) => {
      const trail = tickerData.data.slice(-trailLength);
      if (trail.length === 0) return;

      const color = colorScale(tickerData.ticker);
      const isHovered = hoveredTicker === tickerData.ticker;
      const isDimmed = hoveredTicker && hoveredTicker !== tickerData.ticker;

      // Draw Trail
      g.append("path")
        .datum(trail)
        .attr("fill", "none")
        .attr("stroke", color)
        .attr("stroke-width", isHovered ? 2.5 : 1.2)
        .attr("stroke-opacity", isDimmed ? 0.05 : 0.4)
        .attr("d", line);

      // Draw Arrow heads along the trail
      for (let j = 1; j < trail.length; j++) {
        const curr = trail[j];
        const prev = trail[j - 1];
        const angle = Math.atan2(yScale(curr.rsMomentum) - yScale(prev.rsMomentum), xScale(curr.rsRatio) - xScale(prev.rsRatio));
        
        if (j % 2 === 0 || j === trail.length - 1) {
          g.append("path")
            .attr("d", d3.symbol().type(d3.symbolTriangle).size(isHovered ? 40 : 20)())
            .attr("transform", `translate(${xScale(curr.rsRatio)},${yScale(curr.rsMomentum)}) rotate(${(angle * 180 / Math.PI) + 90})`)
            .attr("fill", color)
            .attr("fill-opacity", isDimmed ? 0.05 : 0.5);
        }
      }

      // Draw Latest Point (Square Marker)
      const latest = trail[trail.length - 1];
      g.append("rect")
        .attr("x", xScale(latest.rsRatio) - 4)
        .attr("y", yScale(latest.rsMomentum) - 4)
        .attr("width", 8)
        .attr("height", 8)
        .attr("fill", color)
        .attr("fill-opacity", isDimmed ? 0.05 : 1)
        .style("cursor", "pointer")
        .on("mouseenter", () => setHoveredTicker(tickerData.ticker))
        .on("mouseleave", () => setHoveredTicker(null));

      // Ticker Label
      g.append("text")
        .attr("x", xScale(latest.rsRatio) + 10)
        .attr("y", yScale(latest.rsMomentum) + 4)
        .attr("class", cn(
          "text-[10px] font-bold transition-all duration-200",
          isHovered ? "fill-white opacity-100" : "fill-white/70 opacity-80"
        ))
        .attr("fill-opacity", isDimmed ? 0.05 : 1)
        .text(showNames ? (TICKER_NAMES[tickerData.ticker] || tickerData.ticker) : tickerData.ticker);
    });

  }, [data, trailLength, hoveredTicker, showNames]);

  return (
    <div className="relative flex-1 w-full">
      <svg ref={svgRef} className="w-full h-full min-h-[500px]" />
      
      {/* Legend / Hover Info */}
      <AnimatePresence>
        {hoveredTicker && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            className="absolute bottom-4 right-4 bg-[#1a1a1a]/90 backdrop-blur-md border border-[#333] p-4 rounded-xl shadow-2xl pointer-events-none z-20"
          >
            <div className="flex items-center gap-3 mb-2">
              <div className="w-3 h-3 rounded-sm" style={{ backgroundColor: d3.scaleOrdinal(["#00ff00", "#ffff00", "#ff00ff", "#00ffff", "#ff9900", "#ffffff", "#0080ff", "#ff0000", "#80ff00", "#ff0080", "#00ff80"])(hoveredTicker) }} />
              <span className="font-black text-lg tracking-tight text-white">{TICKER_NAMES[hoveredTicker] || hoveredTicker}</span>
              <span className="text-white/40 font-bold text-xs">({hoveredTicker})</span>
            </div>
            
            {/* TradingView Spark Chart */}
            <div className="w-full h-32 mb-4 bg-black/20 rounded-lg overflow-hidden border border-white/5">
              <iframe
                title={`TradingView Spark Chart for ${hoveredTicker}`}
                src={`https://s.tradingview.com/embed-widget/mini-symbol-overview/?locale=en#%7B%22symbol%22%3A%22${hoveredTicker === 'SPY' ? 'AMEX' : 'BATS'}%3A${hoveredTicker}%22%2C%22width%22%3A%22100%25%22%2C%22height%22%3A%22100%25%22%2C%22dateRange%22%3A%223M%22%2C%22colorTheme%22%3A%22dark%22%2C%22trendLineColor%22%3A%22%23ff9900%22%2C%22underLineColor%22%3A%22rgba(255%2C%20153%2C%200%2C%200.15)%22%2C%22isTransparent%22%3Atrue%2C%22autosize%22%3Atrue%2C%22largeChartUrl%22%3A%22%22%7D`}
                className="w-full h-full border-0"
              />
            </div>

            {(() => {
              const tickerData = data.find(d => d.ticker === hoveredTicker);
              const latest = tickerData?.data[tickerData.data.length - 1];
              if (!latest) return null;
              return (
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <p className="text-[9px] font-black uppercase tracking-widest text-white/40">RS Ratio</p>
                    <p className="text-sm font-mono font-bold text-[#ff9900]">{latest.rsRatio.toFixed(2)}</p>
                  </div>
                  <div>
                    <p className="text-[9px] font-black uppercase tracking-widest text-white/40">RS Momentum</p>
                    <p className="text-sm font-mono font-bold text-[#ff9900]">{latest.rsMomentum.toFixed(2)}</p>
                  </div>
                </div>
              );
            })()}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
