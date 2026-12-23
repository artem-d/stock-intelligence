import { z } from 'zod';

export const symbolSchema = z.string().regex(/^[A-Z][A-Z0-9.-]{0,19}$/);
const listId = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const listName = z.string().trim().min(1).max(60);
export const searchQuery = z.object({ q: z.string().trim().min(1).max(80), mode: z.enum(['market', 'yahoo', 'sample']).optional() });
export const stockQuery = z.object({
  mode: z.enum(['market', 'yahoo', 'sample']).optional(),
  interval: z.enum(['15m', '1h', '1d', '1w', '1m', '15min', '1hour', '1day', '1week', '1month']).optional(),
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

export type Instrument = z.infer<typeof instrumentSchema>;
export type Workspace = z.infer<typeof workspaceSchema>;
export type WorkspaceChange = z.infer<typeof changeSchema>;
export type StockData = z.infer<typeof stockSchema>;
export type Forecast = z.infer<typeof forecastSchema>;
export type Earnings = z.infer<typeof earningsSchema>;
