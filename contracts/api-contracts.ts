import { z } from 'zod';

export const symbolSchema = z.string().regex(/^[A-Z][A-Z0-9.-]{0,19}$/);
export const errorSchema = z.object({ error: z.string() });
export const marketModeSchema = z.enum(['market', 'yahoo', 'sample']);
export const marketQuery = z.object({ mode: marketModeSchema.optional() });
export const vixQuery = marketQuery.extend({
  range: z.enum(['1D', '5D', '1M', '3M', '6M', 'YTD', '1Y', '2Y', '5Y', 'MAX']).optional(),
  interval: z.enum(['1d', '1day']).optional(),
});
export const rotationTickerSchema = z.enum([
  'SPY', 'XLF', 'XLE', 'XLK', 'XLV', 'XLI', 'XLB', 'XLY', 'XLP', 'XLU', 'XLRE', 'XLC',
  'URTH', 'EFA', 'EWJ', 'EWG', 'EWU', 'EWZ', 'EWT', 'INDA', 'FXI', 'EWC', 'EWA',
]);
export const rotationQuery = z.object({
  tickers: z.string().min(1),
  benchmark: rotationTickerSchema,
  mode: marketModeSchema.optional(),
});
const listId = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const listName = z.string().trim().min(1).max(60);
export const searchQuery = z.object({ q: z.string().trim().min(1).max(80), mode: marketModeSchema.optional() });
export const stockQuery = z.object({
  mode: marketModeSchema.optional(),
  interval: z.enum([
    '1min', '5min', '5m', '15m', '15min', '30m', '30min', '1h', '1hour', '60m',
    '4h', '4hour', '1d', '1day', '1w', '1week', '1m', '1month', '1mo',
  ]).optional(),
  range: z.enum(['1D', '5D', '1M', '3M', '6M', 'YTD', '1Y', '2Y', '5Y', 'MAX']).optional(),
  extended: z.enum(['0', '1', 'true', 'false']).optional(),
});
export const symbolParams = z.object({ symbol: symbolSchema });
export const changeSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('create'), name: listName }).strict(),
  z.object({ action: z.literal('rename'), id: listId, name: listName }).strict(),
  z.object({ action: z.literal('delete'), id: listId }).strict(),
  z.object({ action: z.literal('switch'), id: listId }).strict(),
  z.object({ action: z.literal('open'), symbol: symbolSchema }).strict(),
  z.object({ action: z.literal('add'), id: listId, symbol: symbolSchema }).strict(),
  z.object({ action: z.literal('remove'), id: listId, symbol: symbolSchema }).strict(),
]);

export const instrumentSchema = z.object({ symbol: symbolSchema, name: z.string(), kind: z.enum(['stock', 'etf']) });
export const workspaceSchema = z.object({
  activeId: listId.nullable(),
  selected: instrumentSchema.nullable(),
  lists: z.array(z.object({ id: listId, name: z.string(), instruments: z.array(instrumentSchema) })),
});
const provider = z.enum(['Twelve Data', 'Yahoo Finance']);
export const priceSourceSchema = z.object({
  source: z.union([provider, z.literal('Sample data')]),
  fallbackFrom: provider.optional(),
  stale: z.literal(true).optional(),
});
export const barSchema = z.object({
  date: z.string(), open: z.number(), high: z.number(), low: z.number(), close: z.number(), volume: z.number().nullable(),
});
export const stockSchema = priceSourceSchema.extend({
  instrument: instrumentSchema, bars: z.array(barSchema), currency: z.literal('USD'),
  high: z.number(), low: z.number(), average: z.number(), atr14: z.number(),
});
export const forecastSchema = priceSourceSchema.extend({
  trend: z.string().optional(), asOf: z.string().optional(), error: z.string().optional(),
});
const earningsEventSchema = z.object({
  date: z.iso.date(), eps: z.number().nullable(), currency: z.string().regex(/^[A-Z]{3}$/).optional(),
});
export const earningsSchema = z.object({
  source: z.enum(['Yahoo Finance', 'Sample data']), events: z.array(earningsEventSchema),
});
export const vixBarSchema = z.object({
  date: z.iso.date(), open: z.number(), high: z.number(), low: z.number(), close: z.number(),
});
export const vixSchema = z.object({
  source: z.enum(['Cboe', 'Sample data']),
  session: z.literal('end of day'),
  asOf: z.iso.date(),
  close: z.number(),
  previousClose: z.number(),
  change: z.number(),
  changePercent: z.number(),
  stale: z.literal(true).optional(),
  historyStart: z.iso.date(),
  interval: z.literal('1day'),
  range: z.enum(['1D', '5D', '1M', '3M', '6M', 'YTD', '1Y', '2Y', '5Y', 'MAX']).optional(),
  history: z.array(vixBarSchema),
});
export const marketSchema = z.object({
  source: provider, watchlist: z.array(z.string()),
});
const rotationPointSchema = z.object({ date: z.string(), rsRatio: z.number(), rsMomentum: z.number() });
export const rotationSchema = z.object({
  data: z.array(priceSourceSchema.extend({
    ticker: z.string(), data: z.array(rotationPointSchema),
  })),
  benchmarkSource: priceSourceSchema,
  missing: z.array(z.string()),
});
export const resultsSchema = z.object({ instruments: z.array(instrumentSchema), limited: z.boolean().optional() });

export type Instrument = z.infer<typeof instrumentSchema>;
export type Workspace = z.infer<typeof workspaceSchema>;
export type WorkspaceChange = z.infer<typeof changeSchema>;
export type StockData = z.infer<typeof stockSchema>;
export type Forecast = z.infer<typeof forecastSchema>;
export type Earnings = z.infer<typeof earningsSchema>;
export type VixData = z.infer<typeof vixSchema>;
export type VixBar = z.infer<typeof vixBarSchema>;
