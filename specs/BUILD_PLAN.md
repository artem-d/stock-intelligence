# Stock Analyzer Build Plan

Build a local U.S. stock and ETF workspace around a shared symbol selector, interactive chart, and watchlists. Add price-based signals first, then options exposure and alerts as the data becomes available.

Phase 1, Phase 1.1, the later chart intervals, and the GitHub checks are complete on `main`. Phase 2 has not started.

| Phase | Status | Deliverable | Dependency |
| --- | --- | --- | --- |
| 1 | Complete | Stock search, persistent watchlists and price history, and interactive chart | Existing price providers and local SQLite |
| 1.1 | Complete | Fastify migration and Speaker Workbench-style project layout | Phase 1 |
| Chart intervals | Complete | 15-minute, hourly, daily, weekly, and monthly bars on the price chart | Phase 1 price history |
| GitHub checks | Complete | Typecheck, verification, and production build on pull requests and `main` | Phase 1.1 layout and verification scripts |
| 2 | Not started | Daily VIX, relative strength, price performance, bullish and bearish pattern detection, and interactive stock analysis reports | Phase 1 and public Cboe history |
| 3 | Not started | Weekly equity and ETF GEX, plus VIX options GEX | Verified options data and entitlement |
| 4 | Not started | In-app GEX and price recovery alerts | Comparable local snapshots and, for headline context, timestamped news and intraday bars |

## Phase 1 — Stock search, watchlists, and chart

**Status: complete.** Search, SQLite watchlists, the interactive chart, studies, persisted price history, sample mode, and the versioned stock API are on `main`.

- Keep Express and Vite on one loopback port with one startup command. Load and validate server configuration at startup, including the port, provider limits, optional forecast executable, and SQLite path. Document defaults in `.env.example` and keep credentials out of browser responses and logs.
- Add ticker and company-name search for U.S.-listed stocks and ETFs. Debounce and cache search requests. Use a normalized instrument identity with provider-specific ticker mappings for symbols such as share classes.
- Add a local SQLite database with versioned schema migrations. Store saved instruments, watchlists, memberships, and the active list and per-list selection. Seed the current list once on database creation. Let users create, rename, switch, and delete lists, add or remove tickers, and open a ticker from the active list or search results. Prevent duplicate memberships and update the selection in the same transaction when deleting the active list.
- Replace the fixed stock allowlist in the price and forecast endpoints with validation against supported instruments. Keep the existing provider preference, fallback labeling, sample mode, and on-demand forecast. Fetch only the selected symbol for the stock view.
- Use versioned, schema-validated API contracts for the new routes and publish their OpenAPI definitions. Keep route handlers focused on HTTP, with provider access, persistence, and calculations in separate modules. Keep Python on demand with a timeout and a concurrency limit for forecasts.
- Bundle TradingView Lightweight Charts with the app. Add candlestick and line views, 1M/3M/6M/1Y presets, pan, zoom, reset, and a crosshair. Put SMA, EMA, and Bollinger Bands over price, with RSI and MACD in separate panes.
- Save fetched daily OHLCV bars in SQLite by instrument, session, and provider, with source and freshness metadata. Upsert revised bars and refresh missing or stale ranges on demand. Include enough earlier bars to warm up studies before the visible window. If a refresh fails, show stored data with its source and date. Keep sample prices separate from provider history.

**Acceptance criteria.** Search for a supported U.S. symbol outside the current watchlist and open it. Create two lists, add and remove symbols, restart the server, and open the app in a fresh browser session. Verify the saved lists, selection, and charts are restored, including the last stored bars when a provider is unavailable. Check that repeated fetches avoid duplicate bars, startup reports invalid configuration clearly, and offline sample mode works. [Lightweight Charts indicator guide](https://tradingview.github.io/lightweight-charts/tutorials/analysis-indicators)

## Phase 1.1 — Fastify and project structure refactor

**Status: complete.** The app now uses Fastify with `apps/web/`, `apps/api/`, `contracts/`, and `verification/`. Development keeps `npm run dev` and proxies `/api` to a loopback Fastify listener. Production serves the built UI and `/api/v1` from one loopback listener.

Schedule this as a small maintenance change before starting the Phase 2 report. Speaker Workbench separates its web app, API, contracts, and verification under one root package. Adopt those same boundaries and keep the stock app's local SQLite database and optional Python forecast.

- Move the React app and Vite config to `apps/web/`. Move the API entry point, configuration, provider adapters, SQLite store, and Python forecast to `apps/api/`. Put reusable request and response schemas and types in `contracts/` and keep runtime checks in `verification/`. Keep one root npm manifest and lockfile. Resolve static assets, the forecast script, and the database path explicitly after the move.
- Replace Express with Fastify. Use an app factory that accepts resolved configuration, register route groups by feature, and use lifecycle hooks for resource cleanup. Reuse the existing Zod schemas and OpenAPI generation during the migration so runtime validation and documentation stay aligned. Keep provider access, storage, and calculations independent of HTTP. [Fastify hooks](https://fastify.dev/docs/latest/Reference/Hooks/) · [Fastify testing](https://fastify.dev/docs/latest/Guides/Testing/)
- Use a Vite `/api` proxy to a loopback Fastify listener in development, like Speaker Workbench. Keep `npm run dev` as the single command and keep the browser-facing URL and port stable. In production, have Fastify serve the built UI and API from the same loopback listener. Verify that the development proxy preserves the local Host and Origin checks and that provider secrets stay server-side.
- Keep the current API paths, response shapes, status codes, configuration keys, and SQLite file format. Read existing watchlists and history in place. Preserve provider fallback labels, sample mode, forecast limits, and SPA navigation. Let an unknown API route return a JSON 404.

**Acceptance criteria.** Use Fastify injection to compare API behavior for valid, invalid, oversized, and cross-origin workspace requests. Open a copy of an existing SQLite workspace and verify watchlists, selections, and price history survive restart. Smoke-test development hot reload, the production UI and API, offline sample charts, and a real sample forecast.

## Chart intervals

**Status: complete.** The price chart interval control offers **15 min**, **1 hour**, **1 day**, **1 week**, and **1 month**. Intraday bars keep timestamps. Fifteen-minute history covers about one month. The chart can pan past the latest bar, and volume-profile levels and a dashed crosshair are on the price pane. SQLite stores each interval separately, including `15min` and `1hour`.

## GitHub checks

**Status: complete.** [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) runs on pull requests and pushes to `main`. The **Stock Intelligence checks** workflow installs the pinned Node and npm versions, then runs `npm ci`, `npm run typecheck`, `npm run verify:phase1`, `npm run verify:phase1.1`, `npm run build`, and `npm run verify:production`.

## Phase 2 — Daily VIX, relative strength, and stock analysis

**Status: not started.**

### Volatility and price trend

- Show the latest published VIX close, daily change, and recent history using Cboe’s public daily series. Persist VIX history in SQLite, label it as end of day, and show the date. Keep VIX visible as market-wide context when the selected stock changes.
- Add a 50-day EMA preset and a trendline drawn through two confirmed swing pivots. Show the anchor dates and wait for the pivots to be confirmed before displaying the line. [Cboe VIX historical data](https://www.cboe.com/tradable-products/vix/vix-historical-data)

### Bullish and bearish chart patterns

- Scan daily bars for bullish and bearish setups on the selected symbol. Start with these pattern pairs and use shared swing-pivot and level detection where applicable.

  | Bullish | Bearish |
  | --- | --- |
  | Cup and handle | Inverted cup and handle |
  | Double bottom | Double top |
  | Inverse head and shoulders | Head and shoulders |

- Define duration, depth, and price-level tolerances for each pattern. For a cup and handle, look for a rounded base, two rims near the same price, and a shorter, shallower pullback after the right rim. Invert the shape for the bearish counterpart. Use only bars available as of the detection date.
- Label each detection by direction, pattern, and status. Mark the key pivots and confirmation level on the chart. Distinguish forming and invalidated setups from patterns confirmed by a completed daily close above resistance for bullish setups or below support for bearish setups. Record the session when the rule confirms. Show volume relative to its recent average when available.
- For cup-and-handle setups, offer an optional measured-move line that adds or subtracts the cup depth from the confirmation level and label it as a projection. [AAPL cup-and-handle chart reference](references/cup-and-handle.png)

### Sector and stock relative strength

- Make all 11 U.S. sector ETFs available against SPY in daily and weekly views. Keep the six-week default with only Technology (XLK) selected. Fetch selected ETFs and SPY on demand and reuse the persistent price store with interval-aware keys.
- Normalize ETF-to-SPY and selected-stock-to-SPY price ratios over shared trading sessions. Use completed weekly bars for weekly signals and show gaps or unavailable data clearly.
- Flag a higher low after a selloff when two confirmed swing lows follow a configurable drawdown and the second low is higher. Show the pivot dates and the date the rule confirmed.

### Price performance comparison

- Add a comparison chart for selected stocks and ETFs plus a benchmark, with SPY as the default benchmark. Plot each symbol's cumulative price change from 0% on the first shared trading session in the selected date range. Display the baseline date, a zero line, and each symbol's end-of-range percentage.
- Reuse the stored price history and fetch only selected symbols and the benchmark. Use a consistent split-adjusted price basis across series, label the view as price return, and show gaps or unavailable data when comparable prices cannot be obtained. Keep the existing benchmark-ratio relative strength view available separately. [SPX, XLK, and XLP comparison reference](references/price-performance.png)

### Interactive stock analysis report

- Add a **Generate analysis** action for the selected stock or ETF that opens a report inside the web app. Generate the report on demand from the available price history, chart signals, and earnings data, with the symbol, data source, and latest session date visible. Let users regenerate the report after refreshing the underlying data.
- Summarize the setup, recent price action, detected bullish or bearish patterns and their status, and levels to watch. Let users inspect the underlying bars, zoom the chart, toggle overlays, and select a finding to highlight its supporting dates and levels. Show unavailable inputs in the report and keep the available sections usable. The full report workflow runs in the browser interface without a file download.
- Add a trade plan for the selected symbol with a horizon tag, entry, stop, target, and earnings proximity. Validate price ordering for long and short setups, calculate reward-to-risk, and flag values below the editable 2.0 default.
- Flag earnings within an editable window that defaults to 14 calendar days. Verify earnings coverage with the existing provider plan. Label estimated dates, allow manual entry, and show unknown dates explicitly. Mark company earnings as inapplicable for ETFs.
- Include the editable trade plan in the report with a place to record the thesis, potential gain and loss percentages, reward-to-risk, and days to earnings. Plot entry, stop, target, and available support, resistance, and trendline levels on the price chart. Add a rate-of-change pane that defaults to eight completed trading sessions. [NVDA stock analysis reference](references/stock-analysis.png)

**Acceptance criteria.** Confirm that a fresh sector view requests only XLK and SPY. Switch between daily and weekly views and check that the selected stock’s comparison follows the symbol selector. Verify that VIX shows its source date and that trend and higher-low signals appear only after their pivots are confirmed. Check long and short reward-to-risk calculations and the 14-day earnings boundary. [Twelve Data fundamentals](https://twelvedata.com/fundamentals)

Replay examples of each bullish and bearish pattern, including forming, confirmed, invalidated, and near-miss setups. Verify that the chart labels and direction follow the rules as completed bars arrive and that replay never backdates a confirmation. Compare three symbols with different starting prices and verify that each begins at 0% on the same session and that its end value matches a hand calculation.

Generate a report for the selected symbol and explore the chart and findings in the app. Select a finding and verify that the chart highlights the supporting dates and levels. Edit the entry, stop, and target and check that the chart and risk summary update together. Compare the eight-session rate of change with a hand calculation. Verify that missing earnings data leaves the available sections usable and that regenerating after a refresh updates the report's data date and findings.

## Phase 3 — Options GEX and weekly walls

**Status: not started.**

- Verify provider coverage before subscribing. Check AAPL, SPY, XLK, and VIX/VIXW for expiration coverage, per-contract gamma, open interest, contract multipliers, timestamps, and plan limits. Check the existing provider first and evaluate Massive if it has gaps.
- For stocks and ETFs, default to the next listed weekly expiration and show the actual date with a selector. Aggregate estimated exposure by strike using gamma, open interest, contract multiplier, and the underlying price. Document the call/put sign assumption and display exposure as an estimate.
- Show estimated exposure by strike, the strongest call and put walls against spot, net GEX, and a signed gauge based on net exposure divided by gross absolute exposure. Display the source, snapshot timestamp, open-interest date, and incomplete or stale coverage. Treat missing inputs as unknown.
- Give VIX options GEX a separate panel from the daily VIX index. Verify expiry-matched futures or forward references for the provider’s VIX/VIXW gamma methodology. Show an unavailable state if the necessary inputs or entitlement are missing.
- Load options data on demand. Begin accumulating comparable end-of-day snapshots in SQLite as soon as the feed is available. Save the instrument, session, expiration, reference price, coverage, source, calculation version, and per-strike exposure. Use those snapshots for Phase 4 and show how much comparable history is available.

**Acceptance criteria.** Reconcile a sample chain with a hand calculation, including a nonstandard multiplier and missing fields. Changing expiry updates the walls and gauge together. A provider failure leaves the price chart and daily VIX usable. Release VIX options GEX once its data and calculation are verified. [Massive options coverage](https://massive.com/options) · [Massive options plans](https://www.massive.com/pricing?product=options) · [Cboe VIX options specifications](https://www.cboe.com/tradable-products/vix/vix-options/specifications)

## Phase 4 — In-app alerts

**Status: not started.**

- **Deep negative GEX acceleration.** Flag when net GEX is unusually negative relative to comparable snapshots and deteriorates by more than a configurable threshold. Compare compatible expiration horizons and calculation versions. Require enough history and suppress alerts when an expiry roll or incomplete snapshot makes the comparison unreliable.
- **Rebound off the intraday low.** Use a completed session to measure the drop from the prior close to the session low and the portion of the session range recovered by the close. Make both thresholds configurable. Add headline context when a timestamped news item lines up with the move in intraday bars and label the timing as a coincidence.
- Evaluate alerts locally as data refreshes while the app is running. Save triggered alerts to SQLite with the symbol, session, and triggering values. Use a unique key per instrument, session, and rule scope so repeated refreshes or restarts preserve one event.

**Acceptance criteria.** Replay saved example sessions that should and should not trigger each alert. Check missing data, expiry rolls, and repeated refreshes. Restart the app and verify past alerts still appear without duplicates. Verify that a price recovery can appear while headline context is unavailable.

## Technology alternatives

| Area | Recommendation | When to revisit |
| --- | --- | --- |
| Frontend | Keep React, Vite, and Tailwind. Introduce TanStack Query for shared report requests, cancellation, and cache invalidation. Configure retries and background refresh around provider limits. | When report, chart, and comparison views start requesting the same data. [TanStack Query](https://tanstack.com/query/latest/docs/framework/react/overview) |
| Charts | Keep Lightweight Charts for candles, studies, and chart annotations. Replace hosted TradingView previews with local charts from the price store. Evaluate Apache ECharts for comparisons, GEX bars, and heatmaps before replacing any D3 or Recharts views. | When a prototype confirms the new library can cover enough of the existing views to simplify maintenance. [Lightweight Charts plugins](https://tradingview.github.io/lightweight-charts/docs/plugins/intro) · [Apache ECharts](https://echarts.apache.org/en/feature.html) |
| Backend and persistence | Keep Fastify and local SQLite. Consider Drizzle if report snapshots or options history make schema changes and queries harder to maintain. | When the persisted models grow. [Drizzle SQLite support](https://orm.drizzle.team/docs/sqlite/get-started-sqlite) |
| Forecast | Use the CPU-only XGBoost package where compatible wheels are published and the standard package elsewhere. Compare forecast quality with a simple baseline using chronological validation before changing the model. | When evaluating forecast quality. [XGBoost CPU install](https://xgboost.readthedocs.io/en/stable/install.html#minimal-installation-cpu-only) · [TimeSeriesSplit](https://scikit-learn.org/stable/modules/generated/sklearn.model_selection.TimeSeriesSplit.html) |
| Market data | Keep Twelve Data and Yahoo Finance for prices. Evaluate Massive for GEX and verify the required gamma, open interest, expirations, and VIX/VIXW coverage on the intended plan. | Before committing to an options data subscription in Phase 3. [Massive option chain snapshots](https://massive.com/docs/rest/options/snapshots/option-chain-snapshot) |

## Data and privacy

- Keep the existing Twelve Data and Yahoo Finance price paths and explicit fallback labels. No new paid account is required to start Phases 1 and 2. Confirm any options or news subscription against representative requests before purchasing.
- Run as a single-user app on loopback with no accounts or cloud database. Keep watchlists, saved instruments, and history in a gitignored local SQLite database. Document its location and how to back up and restore it. Keep provider keys in the private server environment and send providers only the instrument and query parameters needed for market data.
- Keep sample mode offline and clearly label any sample signals. Show unavailable states for features without sample inputs. The new price chart renders locally.
- The reference screenshots are supplied design examples credited to StockCharts.com and CappThesis. Keep them in the specs as visual references.
