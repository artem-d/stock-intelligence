/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import { 
  TrendingUp, 
  TrendingDown, 
  Search, 
  Info, 
  ArrowUpRight, 
  ArrowDownRight,
  BarChart3,
  Filter,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  Building2,
  Wallet
} from 'lucide-react';
import { 
  LineChart, 
  Line, 
  ResponsiveContainer, 
  YAxis
} from 'recharts';
import { MiniChart } from "react-ts-tradingview-widgets";
import { INDUSTRIES, getSectorMomentum } from './data';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { motion, AnimatePresence } from 'motion/react';

// Utility for tailwind classes
function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const Sparkline = ({ data }: { data: number[] }) => {
  const chartData = data.map((val, i) => ({ value: val, index: i }));
  const isPositive = data[data.length - 1] > data[0];

  return (
    <div className="h-10 w-24">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={chartData}>
          <Line 
            type="monotone" 
            dataKey="value" 
            stroke={isPositive ? "#10b981" : "#ef4444"} 
            strokeWidth={1.5} 
            dot={false} 
          />
          <YAxis hide domain={['dataMin - 5', 'dataMax + 5']} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
};

const MomentumBadge = ({ value }: { value: number }) => {
  const isPositive = value > 0;
  const absValue = Math.abs(value).toFixed(2);
  
  return (
    <div className={cn(
      "flex items-center gap-1 font-mono text-xs font-medium px-2 py-0.5 rounded-full",
      isPositive ? "bg-emerald-500/10 text-emerald-600" : "bg-red-500/10 text-red-600"
    )}>
      {isPositive ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}
      {absValue}
    </div>
  );
};

export default function Sectors() {
  const [expandedIndustry, setExpandedIndustry] = useState<string | null>(null);
  const [hoveredItem, setHoveredItem] = useState<{
    symbol: string;
    name: string;
    exchange?: string;
    type: 'stock' | 'etf';
    x: number;
    y: number;
  } | null>(null);
  const [sortConfig, setSortConfig] = useState<{ key: 'm1' | 'm3' | 'm6' | 'm12' | 'industry', direction: 'asc' | 'desc' }>({
    key: 'm3',
    direction: 'desc'
  });

  const [viewMode, setViewMode] = useState<'table' | 'heatmap'>('table');
  const [heatmapTimeframe, setHeatmapTimeframe] = useState<'m1' | 'm3' | 'm6' | 'm12'>('m3');

  const momentumData = useMemo(() => {
    return INDUSTRIES.map(industry => getSectorMomentum(industry));
  }, []);

  const getHeatmapColor = (value: number) => {
    // Z-scores typically range from -3 to 3
    // We'll map this to a color scale
    if (value > 0) {
      const opacity = Math.min(Math.abs(value) / 2, 1);
      return `rgba(16, 185, 129, ${0.1 + opacity * 0.9})`; // Emerald
    } else {
      const opacity = Math.min(Math.abs(value) / 2, 1);
      return `rgba(239, 68, 68, ${0.1 + opacity * 0.9})`; // Red
    }
  };

  const filteredAndSortedData = useMemo(() => {
    return [...momentumData]
      .sort((a, b) => {
        const aValue = a[sortConfig.key];
        const bValue = b[sortConfig.key];
        if (aValue < bValue) return sortConfig.direction === 'asc' ? -1 : 1;
        if (aValue > bValue) return sortConfig.direction === 'asc' ? 1 : -1;
        return 0;
      });
  }, [momentumData, sortConfig]);

  const topImproving = useMemo(() => {
    return [...momentumData].sort((a, b) => b.m3 - a.m3).slice(0, 3);
  }, [momentumData]);

  const topDeteriorating = useMemo(() => {
    return [...momentumData].sort((a, b) => a.m3 - b.m3).slice(0, 3);
  }, [momentumData]);

  const handleSort = (key: typeof sortConfig.key) => {
    setSortConfig(prev => ({
      key,
      direction: prev.key === key && prev.direction === 'desc' ? 'asc' : 'desc'
    }));
  };

  const toggleExpand = (industry: string) => {
    setExpandedIndustry(prev => prev === industry ? null : industry);
  };

  return (
    <div className="min-h-screen bg-[#0A0A0A] text-[#E1E3E1] font-sans selection:bg-emerald-500/30">
      {/* Header */}
      <header className="bg-[#0A0A0A]/80 backdrop-blur-md border-b border-[#2A2A2A] px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="bg-emerald-600 p-2 rounded-lg text-white shadow-lg shadow-emerald-900/20">
            <BarChart3 size={20} />
          </div>
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-white">Sector Dashboard</h1>
            <p className="text-xs text-[#9AA0A6] font-medium">ISM manufacturing snapshot through February 2026</p>
          </div>
        </div>

      </header>

      <main className="max-w-7xl mx-auto p-6 space-y-6">
        {/* View Switcher & Heatmap Controls */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-[#161616] p-4 rounded-2xl border border-[#2A2A2A] shadow-xl">
          <div className="flex items-center gap-1 bg-[#0A0A0A] p-1 rounded-xl border border-[#2A2A2A]">
            <button 
              onClick={() => setViewMode('table')}
              className={cn(
                "px-4 py-2 rounded-lg text-xs font-bold transition-all uppercase tracking-wider",
                viewMode === 'table' ? "bg-emerald-600 text-white shadow-lg shadow-emerald-900/20" : "text-[#9AA0A6] hover:text-white"
              )}
            >
              Matrix View
            </button>
            <button 
              onClick={() => setViewMode('heatmap')}
              className={cn(
                "px-4 py-2 rounded-lg text-xs font-bold transition-all uppercase tracking-wider",
                viewMode === 'heatmap' ? "bg-emerald-600 text-white shadow-lg shadow-emerald-900/20" : "text-[#9AA0A6] hover:text-white"
              )}
            >
              Heat Map
            </button>
          </div>

          {viewMode === 'heatmap' && (
            <div className="flex items-center gap-1 bg-[#0A0A0A] p-1 rounded-xl border border-[#2A2A2A]">
              {(['m1', 'm3', 'm6', 'm12'] as const).map((tf) => (
                <button 
                  key={tf}
                  onClick={() => setHeatmapTimeframe(tf)}
                  className={cn(
                    "px-3 py-1.5 rounded-lg text-[10px] font-bold transition-all uppercase tracking-tighter",
                    heatmapTimeframe === tf ? "bg-[#2A2A2A] text-emerald-400" : "text-[#5F6368] hover:text-[#9AA0A6]"
                  )}
                >
                  {tf.substring(1)}M
                </button>
              ))}
            </div>
          )}
        </div>        {/* Main Content Views */}
        <AnimatePresence mode="wait">
          {viewMode === 'table' ? (
            <motion.div
              key="table-view"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="space-y-6"
            >
              {/* Summary Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="bg-[#161616] rounded-2xl border border-[#2A2A2A] p-6 shadow-xl">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="flex items-center gap-2 text-sm font-semibold text-emerald-400 uppercase tracking-wider">
                      <TrendingUp size={16} />
                      Momentum Leaders (3M)
                    </h2>
                    <span className="text-[10px] font-bold bg-emerald-500/10 text-emerald-400 px-2 py-0.5 rounded uppercase border border-emerald-500/20">Improving</span>
                  </div>
                  <div className="space-y-3">
                    {topImproving.map((item, i) => (
                      <div 
                        key={i} 
                        className="flex items-center justify-between group cursor-pointer"
                        onClick={() => toggleExpand(item.industry)}
                      >
                        <div className="flex flex-col">
                          <span className="text-sm font-medium text-[#E1E3E1] group-hover:text-emerald-400 transition-colors">{item.industry}</span>
                          <span className="text-[10px] text-[#9AA0A6] font-mono">NAICS: {item.naics}</span>
                        </div>
                        <div className="flex items-center gap-3">
                          <Sparkline data={item.scores.slice(-6)} />
                          <MomentumBadge value={item.m3} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-[#161616] rounded-2xl border border-[#2A2A2A] p-6 shadow-xl">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="flex items-center gap-2 text-sm font-semibold text-red-400 uppercase tracking-wider">
                      <TrendingDown size={16} />
                      Momentum Laggards (3M)
                    </h2>
                    <span className="text-[10px] font-bold bg-red-500/10 text-red-400 px-2 py-0.5 rounded uppercase border border-red-500/20">Deteriorating</span>
                  </div>
                  <div className="space-y-3">
                    {topDeteriorating.map((item, i) => (
                      <div 
                        key={i} 
                        className="flex items-center justify-between group cursor-pointer"
                        onClick={() => toggleExpand(item.industry)}
                      >
                        <div className="flex flex-col">
                          <span className="text-sm font-medium text-[#E1E3E1] group-hover:text-red-400 transition-colors">{item.industry}</span>
                          <span className="text-[10px] text-[#9AA0A6] font-mono">NAICS: {item.naics}</span>
                        </div>
                        <div className="flex items-center gap-3">
                          <Sparkline data={item.scores.slice(-6)} />
                          <MomentumBadge value={item.m3} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Main Data Table */}
              <div className="bg-[#161616] rounded-2xl border border-[#2A2A2A] overflow-hidden shadow-2xl">
                <div className="px-6 py-4 border-b border-[#2A2A2A] flex items-center justify-between bg-[#161616]">
                  <h3 className="text-sm font-semibold text-white">Sector Performance Matrix</h3>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-[#9AA0A6] font-medium">Sorted by {sortConfig.key.startsWith('m') ? sortConfig.key.substring(1) + 'M' : sortConfig.key.toUpperCase()}</span>
                    <Filter size={14} className="text-[#9AA0A6]" />
                  </div>
                </div>
                
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-[#1E1E1E] border-b border-[#2A2A2A]">
                        <th 
                          className="px-6 py-3 text-[11px] font-bold text-[#9AA0A6] uppercase tracking-wider cursor-pointer hover:bg-[#252525] transition-colors"
                          onClick={() => handleSort('industry')}
                        >
                          Industry Name / NAICS
                        </th>
                        <th className="px-6 py-3 text-[11px] font-bold text-[#9AA0A6] uppercase tracking-wider">Status</th>
                        <th 
                          className="px-6 py-3 text-[11px] font-bold text-[#9AA0A6] uppercase tracking-wider cursor-pointer hover:bg-[#252525] transition-colors"
                          onClick={() => handleSort('m1')}
                        >
                          1M Momentum
                        </th>
                        <th 
                          className="px-6 py-3 text-[11px] font-bold text-[#9AA0A6] uppercase tracking-wider cursor-pointer hover:bg-[#252525] transition-colors"
                          onClick={() => handleSort('m3')}
                        >
                          3M Z-Score
                        </th>
                        <th 
                          className="px-6 py-3 text-[11px] font-bold text-[#9AA0A6] uppercase tracking-wider cursor-pointer hover:bg-[#252525] transition-colors"
                          onClick={() => handleSort('m6')}
                        >
                          6M Z-Score
                        </th>
                        <th 
                          className="px-6 py-3 text-[11px] font-bold text-[#9AA0A6] uppercase tracking-wider cursor-pointer hover:bg-[#252525] transition-colors"
                          onClick={() => handleSort('m12')}
                        >
                          12M Z-Score
                        </th>
                        <th className="px-6 py-3 text-[11px] font-bold text-[#9AA0A6] uppercase tracking-wider text-right">Trend (6M)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#2A2A2A]">
                      {filteredAndSortedData.map((item, i) => (
                        <React.Fragment key={i}>
                          <tr 
                            className={cn(
                              "hover:bg-[#1E1E1E] transition-colors group cursor-pointer",
                              expandedIndustry === item.industry && "bg-[#1A1A1A]"
                            )}
                            onClick={() => toggleExpand(item.industry)}
                          >
                            <td className="px-6 py-4">
                              <div className="flex items-center gap-3">
                                {expandedIndustry === item.industry ? <ChevronUp size={16} className="text-emerald-400" /> : <ChevronDown size={16} className="text-[#9AA0A6]" />}
                                <div className="flex flex-col">
                                  <span className="text-sm font-semibold text-[#E1E3E1]">{item.industry}</span>
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-[10px] text-[#9AA0A6] font-mono bg-[#1E1E1E] px-1.5 py-0.5 rounded group-hover:bg-[#252525] transition-colors border border-[#2A2A2A]">NAICS: {item.naics}</span>
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="px-6 py-4">
                              <span className={cn(
                                "text-[10px] font-bold px-2 py-0.5 rounded uppercase border",
                                item.currentCategory === 'Growth' 
                                  ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20" 
                                  : "bg-red-500/10 text-red-400 border-red-500/20"
                              )}>
                                {item.currentCategory}
                              </span>
                            </td>
                            <td className="px-6 py-4">
                              <MomentumBadge value={item.m1} />
                            </td>
                            <td className="px-6 py-4">
                              <MomentumBadge value={item.m3} />
                            </td>
                            <td className="px-6 py-4">
                              <MomentumBadge value={item.m6} />
                            </td>
                            <td className="px-6 py-4">
                              <MomentumBadge value={item.m12} />
                            </td>
                            <td className="px-6 py-4 text-right">
                              <div className="flex justify-end">
                                <Sparkline data={item.scores.slice(-6)} />
                              </div>
                            </td>
                          </tr>
                          <AnimatePresence>
                            {expandedIndustry === item.industry && (
                              <tr>
                                <td colSpan={7} className="p-0 border-b border-[#2A2A2A]">
                                  <motion.div
                                    initial={{ height: 0, opacity: 0 }}
                                    animate={{ height: 'auto', opacity: 1 }}
                                    exit={{ height: 0, opacity: 0 }}
                                    transition={{ duration: 0.2 }}
                                    className="overflow-hidden bg-[#0F0F0F]"
                                  >
                                    <div className="px-12 py-6 grid grid-cols-1 md:grid-cols-2 gap-8">
                                      {/* Example Companies */}
                                      <div className="space-y-4">
                                        <div className="flex items-center gap-2 text-xs font-bold text-[#9AA0A6] uppercase tracking-wider">
                                          <Building2 size={14} />
                                          Example Companies
                                        </div>
                                        <div className="flex flex-wrap gap-2 relative">
                                          {item.lookupData.flatMap(l => l.companies).map((company, idx) => (
                                            <div key={idx} className="relative group/item">
                                              <a
                                                href={`https://www.google.com/finance/quote/${company.ticker}:${company.exchange}?window=6M`}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                onMouseEnter={(e) => {
                                                  const rect = e.currentTarget.getBoundingClientRect();
                                                  setHoveredItem({
                                                    symbol: company.ticker,
                                                    name: company.name,
                                                    exchange: company.exchange,
                                                    type: 'stock',
                                                    x: rect.left,
                                                    y: rect.top
                                                  });
                                                }}
                                                onMouseLeave={() => setHoveredItem(null)}
                                                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#1E1E1E] border border-[#2A2A2A] rounded-lg text-sm font-medium text-[#E1E3E1] hover:border-emerald-500 hover:text-emerald-400 transition-all shadow-sm group/link"
                                              >
                                                <span className="font-semibold">{company.name}</span>
                                                <span className="text-[10px] font-bold text-[#9AA0A6] bg-[#2A2A2A] px-1 rounded uppercase">{company.ticker}</span>
                                                <ExternalLink size={12} className="opacity-0 group-hover/link:opacity-100 transition-opacity" />
                                              </a>
                                            </div>
                                          ))}
                                        </div>
                                      </div>

                                      {/* Relevant ETFs */}
                                      <div className="space-y-4">
                                        <div className="flex items-center gap-2 text-xs font-bold text-[#9AA0A6] uppercase tracking-wider">
                                          <Wallet size={14} />
                                          Relevant ETFs
                                        </div>
                                        <div className="flex flex-wrap gap-2">
                                          {Array.from(new Set(item.lookupData.flatMap(l => l.etfs))).map((etf, idx) => (
                                            <div key={idx} className="relative group/item">
                                              <a
                                                href={`https://www.google.com/finance/quote/${etf}:NYSEARCA?window=6M`}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                onMouseEnter={(e) => {
                                                  const rect = e.currentTarget.getBoundingClientRect();
                                                  setHoveredItem({
                                                    symbol: etf,
                                                    name: etf,
                                                    type: 'etf',
                                                    x: rect.left,
                                                    y: rect.top
                                                  });
                                                }}
                                                onMouseLeave={() => setHoveredItem(null)}
                                                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 text-white rounded-lg text-sm font-bold hover:bg-emerald-700 transition-all shadow-lg shadow-emerald-900/20 group/link"
                                              >
                                                {etf}
                                                <ExternalLink size={12} className="opacity-70 group-hover/link:opacity-100 transition-opacity" />
                                              </a>
                                            </div>
                                          ))}
                                        </div>
                                      </div>
                                    </div>

                                    {/* Hover Spark Chart Portal-like Tooltip */}
                                    <AnimatePresence>
                                      {hoveredItem && (
                                        <motion.div
                                          initial={{ opacity: 0, y: 10, scale: 0.95 }}
                                          animate={{ opacity: 1, y: 0, scale: 1 }}
                                          exit={{ opacity: 0, scale: 0.95 }}
                                          style={{ 
                                            position: 'fixed',
                                            left: hoveredItem.x,
                                            top: hoveredItem.y - 380,
                                            zIndex: 50
                                          }}
                                          className="pointer-events-none"
                                        >
                                          <div className="bg-[#161616] border border-[#2A2A2A] shadow-2xl rounded-2xl p-0 w-[400px] overflow-hidden">
                                            <div className="p-4 border-b border-[#2A2A2A] bg-[#1E1E1E]/80 backdrop-blur-sm">
                                              <div className="flex justify-between items-center">
                                                <div>
                                                  <div className="text-[10px] font-bold text-[#9AA0A6] uppercase tracking-widest mb-0.5">{hoveredItem.symbol} • {hoveredItem.exchange || 'AMEX'}</div>
                                                  <div className="text-sm font-bold text-white truncate w-64">{hoveredItem.name}</div>
                                                </div>
                                              </div>
                                            </div>
                                            <div className="h-64 w-full bg-[#161616]">
                                              <MiniChart 
                                                symbol={`${hoveredItem.type === 'etf' ? 'AMEX' : hoveredItem.exchange}:${hoveredItem.symbol}`}
                                                width="100%"
                                                height="100%"
                                                dateRange="3M"
                                                colorTheme="dark"
                                                trendLineColor="#10b981"
                                                underLineColor="rgba(16, 185, 129, 0.1)"
                                                isTransparent={false}
                                                autosize={true}
                                              />
                                            </div>
                                            <div className="px-4 py-2.5 text-[9px] text-[#9AA0A6] font-semibold uppercase flex justify-between items-center bg-[#1E1E1E]/80 backdrop-blur-sm border-t border-[#2A2A2A]">
                                              <span>3-Month Performance</span>
                                              <span className="text-[8px] opacity-40 italic">Powered by TradingView</span>
                                            </div>
                                          </div>
                                          <div className="w-3 h-3 bg-[#161616] border-r border-b border-[#2A2A2A] rotate-45 mx-auto -mt-1.5 shadow-sm"></div>
                                        </motion.div>
                                      )}
                                    </AnimatePresence>
                                  </motion.div>
                                </td>
                              </tr>
                            )}
                          </AnimatePresence>
                        </React.Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="heatmap-view"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3"
            >
              {momentumData.sort((a, b) => b[heatmapTimeframe] - a[heatmapTimeframe]).map((item, i) => (
                <motion.div
                  key={item.industry}
                  layoutId={item.industry}
                  className="relative group cursor-pointer aspect-square rounded-xl border border-[#2A2A2A] overflow-hidden flex flex-col items-center justify-center p-4 text-center transition-transform hover:scale-[1.02] active:scale-[0.98]"
                  style={{ backgroundColor: getHeatmapColor(item[heatmapTimeframe]) }}
                  onClick={() => {
                    setViewMode('table');
                    setExpandedIndustry(item.industry);
                  }}
                >
                  <div className="absolute inset-0 bg-black/10 group-hover:bg-transparent transition-colors" />
                  <div className="relative z-10">
                    <div className="text-[10px] font-bold text-white/60 uppercase tracking-tighter mb-1">NAICS {item.naics.split(',')[0]}</div>
                    <div className="text-xs font-bold text-white leading-tight mb-2 line-clamp-3">{item.industry}</div>
                    <div className="text-lg font-mono font-black text-white drop-shadow-md">
                      {item[heatmapTimeframe] > 0 ? '+' : ''}{item[heatmapTimeframe].toFixed(2)}
                    </div>
                  </div>
                </motion.div>
              ))}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Methodology Note */}
        <div className="bg-[#1A1A1A] rounded-xl p-4 flex gap-3 border border-[#2A2A2A]">
          <Info className="text-emerald-400 shrink-0" size={20} />
          <div className="text-xs text-[#9AA0A6] leading-relaxed">
            <p className="font-bold mb-1 uppercase tracking-wider text-emerald-400">Methodology Note</p>
            Momentum scores are calculated based on monthly industry rankings. 
            Z-scores represent the number of standard deviations from the mean over the specified lookback period (3M, 6M, 12M). 
            A positive Z-score indicates the sector is performing above its historical average momentum, suggesting an "Improving" trend.
            NAICS codes are mapped to corresponding ISM industry categories for cross-referencing with ETFs and equities.
            Click any industry row to view representative companies and ETFs.
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="max-w-7xl mx-auto px-6 py-8 border-t border-[#2A2A2A] flex flex-col md:flex-row justify-between items-center gap-4 text-[#5F6368]">
        <div className="flex flex-col md:flex-row items-center gap-4 text-[11px] font-medium uppercase tracking-widest">
          <span>Last Updated: Mar 12, 2026</span>
          <span className="hidden md:block w-1 h-1 bg-[#2A2A2A] rounded-full"></span>
          <span className="text-emerald-500/60 italic">Not financial advice; educational purposes only.</span>
        </div>
        <div className="text-[11px] font-mono text-[#5F6368]">
          Sector Dashboard v1.3
        </div>
      </footer>
    </div>
  );
}
