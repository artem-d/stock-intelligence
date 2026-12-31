# Stock Analyzer

One local web app with three dashboards. The current development plan is [specs/BUILD_PLAN.md](specs/BUILD_PLAN.md). Phase 1, the Fastify layout, chart intervals, and GitHub checks are complete. Phase 2 has started with daily VIX context.

| Tab | What it shows | Data |
| --- | --- | --- |
| Stock Intelligence | U.S. stock and ETF search, multiple watchlists, interactive charts and studies from 1-minute through 1-month bars, 52-week statistics overlaid on the price chart, daily end-of-day VIX, and an optional next-session XGBoost forecast | Intraday through monthly stock prices, plus Cboe VIX history |
| Rotation Graphs | Weekly relative strength and momentum for U.S. sector ETFs against SPY, or U.S.-listed country ETFs against URTH | Weekly ETF prices |
| Sector Dashboard | Manufacturing industry rankings, a matrix, and a heat map | ISM data bundled through February 2026, plus optional TradingView previews |

## Project layout

The repository keeps one root npm manifest and lockfile.

| Path | Role |
| --- | --- |
| `apps/web/` | React UI and Vite config |
| `apps/api/` | Fastify API, configuration, provider adapters, SQLite store, and optional Python forecast |
| `contracts/` | Shared Zod request and response schemas |
| `verification/` | Pre-build checks and production smoke checks |
| `specs/BUILD_PLAN.md` | Current build plan and chart references |

The browser talks to the versioned API under `/api/v1`. That includes market mode, watchlists, instrument search, stock history and forecast, earnings, daily VIX, rotation data, and the [OpenAPI document](http://127.0.0.1:3100/api/v1/openapi.json). Unknown API routes return a JSON 404.

## Run locally

Use Node.js 26.15.1 LTS, pinned in `.node-version`. The npm lockfile is maintained with npm 12.2.3. For the optional forecast, install [uv](https://docs.astral.sh/uv/getting-started/installation/). It can install the Python 3.15.3 interpreter pinned in `.python-version`.

```bash
npm ci
uv sync --locked  # Optional, for the XGBoost forecast
npm run dev
```

The forecast uses `xgboost-cpu` on 64-bit Intel/AMD and ARM Linux and Windows, with the standard XGBoost package on other platforms.

Open [http://127.0.0.1:3100](http://127.0.0.1:3100). Use the navigation bar to switch dashboards. Choose **Sample data** in the data source selector for synthetic price histories that work offline. The app labels sample prices in both market dashboards. Sector rankings always use the bundled snapshot, and TradingView chart previews require an internet connection.

Development keeps that browser URL. Vite proxies `/api` to a loopback Fastify listener. To run the production build locally, use `npm run build` followed by `npm start`. Production serves the UI and `/api/v1` from one Fastify loopback listener. Set `PORT` in `.env` to change the browser-facing port.

GitHub runs **Stock Intelligence checks** on pull requests and pushes to `main`: typecheck, `npm run verify`, the production build, and `npm run verify:production`.

## Watchlists and local data

On the Stock Intelligence tab, search by ticker or company name. Open a result to view its chart or use its plus button to add it to a list. Use **New list** to create additional watchlists. Choose **1 min**, **5 min**, **15 min**, **30 min**, **1 hour**, **4 hours**, **1 day**, **1 week**, or **1 month** for the price interval, and **1D**, **5D**, **1M**, **3M**, **6M**, **YTD**, **1Y**, **2Y**, **5Y**, or **MAX** for the visible duration. Picking a duration sets a matching interval, and a later manual interval change still works. The chart loads the bars needed for the current symbol, interval, and duration, then reuses cached bars when a later duration is already covered. Intraday bars keep timestamps. Yahoo Finance supplies about 30 days of 1-minute history and 60 days of 5- to 30-minute history; Twelve Data can go further back, with 1-minute history starting in 2020. Combinations a provider cannot serve are omitted. **Extended hours** is on by default, shades pre-market and after-hours, and can hide those bars. Twelve Data pre-market and post-market history needs a Pro plan, so the Basic key uses regular-session Twelve Data bars and Yahoo Finance for extended hours when Yahoo is the fallback. The chart supports candles and line views, pan past the latest bar, zoom, a dashed crosshair, volume-profile levels, SMA, EMA, Bollinger Bands, RSI, and MACD. The selected name, ticker, source, time, price, change, 52-week high and low, average close, and ATR overlay the price chart. **Fullscreen** expands the price chart to fill the screen and returns to the normal layout. Daily VIX sits just above the price chart as market-wide context and stays the same when the selected symbol changes. The compact strip shows the Cboe end-of-day close, daily change, recent history, and the source date. Expand it to see the same last value and change with a price chart. Cboe publishes daily bars only, so the chart offers the 1-day interval and the ranges that stored history covers. The chart loads the selected range, then reuses cached bars when a later range is already covered. **Auto-check** in the main toolbar reloads the selected stock every 5 seconds, 30 seconds, or 1 minute. **Reload** beside the Auto-check dropdown refreshes the workspace, VIX, and prices.

The app stores watchlists, saved symbols, selections, fetched prices, and Cboe VIX history in `.stock-analyzer/workspace.sqlite`. The directory is ignored by Git. Set `STOCK_DATABASE_PATH` in `.env` to use a different file in a private directory. To back up or restore the database, stop the app and copy the containing directory, including any SQLite sidecar files.

## Market data and accounts

**Twelve Data Basic** covers the U.S. watchlist and U.S.-listed rotation ETFs. [Create a Twelve Data account](https://twelvedata.com/register) to get an API key. Basic provides 8 API credits per minute and 800 per day. Rotation loads the selected ETFs and their benchmark, starting with Technology (XLK) and SPY. Selecting every ETF can still take about a minute on a cold cache. The server caches successful results by provider for 15 minutes.

Copy `.env.example` to `.env` and set `TWELVE_DATA_API_KEY` locally. Set `TWELVE_DATA_CREDITS_PER_MINUTE=55` for Grow and restart the app. The key is read on the server. The [individual plans](https://twelvedata.com/pricing) cover personal or internal use, and public display has separate licensing.

**Yahoo Finance** uses the unofficial [yahoo-finance2](https://github.com/gadicc/yahoo-finance2) Node client and needs no Yahoo account. It supplies live symbol search and is the default price source when no Twelve Data key is set. Saved and seeded symbols are searchable offline.

If the selected provider fails to load usable prices, the server tries the other configured provider for that symbol. The stock chart, forecast, and rotation graph show when they use fallback prices. If price providers are unavailable, the stock chart can show previously saved prices with their source and latest session date. Daily VIX uses Cboe’s public history file and does not need a Twelve Data or Yahoo account. If a Cboe refresh fails, the app shows the last saved VIX close with its source date. Sample mode runs offline with synthetic prices and a labeled sample VIX series.

The sector tab needs no market API account for its bundled [ISM Manufacturing PMI](https://www.ismworld.org/supply-management-news-and-reports/reports/rob-report-calendar) snapshot. The rankings update when the bundled data is updated. The tab's [free TradingView previews](https://www.tradingview.com/widget/) load separately. No Gemini key or brokerage account is required to run the app.

The stock price chart uses [TradingView Lightweight Charts](https://www.tradingview.com/). Copyright (с) 2025 TradingView, Inc. https://www.tradingview.com/
