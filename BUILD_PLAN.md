# Stock Analyzer Build Plan

Build a local U.S. stock and ETF workspace around a shared symbol selector, interactive chart, and watchlists. Add price-based signals first, then options exposure and alerts as the data becomes available.

| Phase | Deliverable | Dependency |
| --- | --- | --- |
| 1 | Stock search, persistent watchlists and price history, and interactive chart | Existing price providers and local SQLite |
| 2 | Daily VIX, relative strength, and trade guardrails | Phase 1 and public Cboe history |
| 3 | Weekly equity and ETF GEX, plus VIX options GEX | Verified options data and entitlement |
| 4 | In-app GEX and price recovery alerts | Comparable local snapshots and, for headline context, timestamped news and intraday bars |

## Phase 1 — Stock search, watchlists, and chart

- Keep Express and Vite on one loopback port with one startup command. Load and validate server configuration at startup, including the port, provider limits, optional forecast executable, and SQLite path. Document defaults in `.env.example` and keep credentials out of browser responses and logs.
- Add ticker and company-name search for U.S.-listed stocks and ETFs. Debounce and cache search requests. Use a normalized instrument identity with provider-specific ticker mappings for symbols such as share classes.
- Add a local SQLite database with versioned schema migrations. Store saved instruments, watchlists, memberships, and the active list and per-list selection. Seed the current list once on database creation. Let users create, rename, switch, and delete lists, add or remove tickers, and open a ticker from the active list or search results. Prevent duplicate memberships and update the selection in the same transaction when deleting the active list.
- Replace the fixed stock allowlist in the price and forecast endpoints with validation against supported instruments. Keep the existing provider preference, fallback labeling, sample mode, and on-demand forecast. Fetch only the selected symbol for the stock view.
- Use versioned, schema-validated API contracts for the new routes and publish their OpenAPI definitions. Keep route handlers focused on HTTP, with provider access, persistence, and calculations in separate modules. Keep Python on demand with a timeout and a concurrency limit for forecasts.
- Bundle TradingView Lightweight Charts with the app. Add candlestick and line views, 1M/3M/6M/1Y presets, pan, zoom, reset, and a crosshair. Put SMA, EMA, and Bollinger Bands over price, with RSI and MACD in separate panes.
- Save fetched daily OHLCV bars in SQLite by instrument, session, and provider, with source and freshness metadata. Upsert revised bars and refresh missing or stale ranges on demand. Include enough earlier bars to warm up studies before the visible window. If a refresh fails, show stored data with its source and date. Keep sample prices separate from provider history.

**Acceptance criteria.** Search for a supported U.S. symbol outside the current watchlist and open it. Create two lists, add and remove symbols, restart the server, and open the app in a fresh browser session. Verify the saved lists, selection, and charts are restored, including the last stored bars when a provider is unavailable. Check that repeated fetches avoid duplicate bars, startup reports invalid configuration clearly, and offline sample mode works. [Lightweight Charts indicator guide](https://tradingview.github.io/lightweight-charts/tutorials/analysis-indicators)

## Phase 2 — Daily VIX, relative strength, and trade guardrails

### Volatility and price trend

- Show the latest published VIX close, daily change, and recent history using Cboe’s public daily series. Persist VIX history in SQLite, label it as end of day, and show the date. Keep VIX visible as market-wide context when the selected stock changes.
- Add a 50-day EMA preset and a trendline drawn through two confirmed swing pivots. Show the anchor dates and wait for the pivots to be confirmed before displaying the line. [Cboe VIX historical data](https://www.cboe.com/tradable-products/vix/vix-historical-data)

### Sector and stock relative strength

- Make all 11 U.S. sector ETFs available against SPY in daily and weekly views. Keep the six-week default with only Technology (XLK) selected. Fetch selected ETFs and SPY on demand and reuse the persistent price store with interval-aware keys.
- Normalize ETF-to-SPY and selected-stock-to-SPY price ratios over shared trading sessions. Use completed weekly bars for weekly signals and show gaps or unavailable data clearly.
- Flag a higher low after a selloff when two confirmed swing lows follow a configurable drawdown and the second low is higher. Show the pivot dates and the date the rule confirmed.

### Trade guardrails

- Add a trade plan for the selected symbol with a horizon tag, entry, stop, target, and earnings proximity. Validate price ordering for long and short setups, calculate reward-to-risk, and flag values below the editable 2.0 default.
- Flag earnings within an editable window that defaults to 14 calendar days. Verify earnings coverage with the existing provider plan. Label estimated dates, allow manual entry, and show unknown dates explicitly. Mark company earnings as inapplicable for ETFs.

**Acceptance criteria.** Confirm that a fresh sector view requests only XLK and SPY. Switch between daily and weekly views and check that the selected stock’s comparison follows the symbol selector. Verify that VIX shows its source date and that trend and higher-low signals appear only after their pivots are confirmed. Check long and short reward-to-risk calculations and the 14-day earnings boundary. [Twelve Data fundamentals](https://twelvedata.com/fundamentals)

## Phase 3 — Options GEX and weekly walls

- Verify provider coverage before subscribing. Check AAPL, SPY, XLK, and VIX/VIXW for expiration coverage, per-contract gamma, open interest, contract multipliers, timestamps, and plan limits. Check the existing provider first and evaluate Massive if it has gaps.
- For stocks and ETFs, default to the next listed weekly expiration and show the actual date with a selector. Aggregate estimated exposure by strike using gamma, open interest, contract multiplier, and the underlying price. Document the call/put sign assumption and display exposure as an estimate.
- Show estimated exposure by strike, the strongest call and put walls against spot, net GEX, and a signed gauge based on net exposure divided by gross absolute exposure. Display the source, snapshot timestamp, open-interest date, and incomplete or stale coverage. Treat missing inputs as unknown.
- Give VIX options GEX a separate panel from the daily VIX index. Verify expiry-matched futures or forward references for the provider’s VIX/VIXW gamma methodology. Show an unavailable state if the necessary inputs or entitlement are missing.
- Load options data on demand. Begin accumulating comparable end-of-day snapshots in SQLite as soon as the feed is available. Save the instrument, session, expiration, reference price, coverage, source, calculation version, and per-strike exposure. Use those snapshots for Phase 4 and show how much comparable history is available.

**Acceptance criteria.** Reconcile a sample chain with a hand calculation, including a nonstandard multiplier and missing fields. Changing expiry updates the walls and gauge together. A provider failure leaves the price chart and daily VIX usable. Release VIX options GEX once its data and calculation are verified. [Massive options coverage](https://massive.com/options) · [Massive options plans](https://www.massive.com/pricing?product=options) · [Cboe VIX options specifications](https://www.cboe.com/tradable-products/vix/vix-options/specifications)

## Phase 4 — In-app alerts

- **Deep negative GEX acceleration.** Flag when net GEX is unusually negative relative to comparable snapshots and deteriorates by more than a configurable threshold. Compare compatible expiration horizons and calculation versions. Require enough history and suppress alerts when an expiry roll or incomplete snapshot makes the comparison unreliable.
- **Rebound off the intraday low.** Use a completed session to measure the drop from the prior close to the session low and the portion of the session range recovered by the close. Make both thresholds configurable. Add headline context when a timestamped news item lines up with the move in intraday bars and label the timing as a coincidence.
- Evaluate alerts locally as data refreshes while the app is running. Save triggered alerts to SQLite with the symbol, session, and triggering values. Use a unique key per instrument, session, and rule scope so repeated refreshes or restarts preserve one event.

**Acceptance criteria.** Replay saved example sessions that should and should not trigger each alert. Check missing data, expiry rolls, and repeated refreshes. Restart the app and verify past alerts still appear without duplicates. Verify that a price recovery can appear while headline context is unavailable.

## Data and privacy

- Keep the existing Twelve Data and Yahoo Finance price paths and explicit fallback labels. No new paid account is required to start Phases 1 and 2. Confirm any options or news subscription against representative requests before purchasing.
- Run as a single-user app on loopback with no accounts or cloud database. Keep watchlists, saved instruments, and history in a gitignored local SQLite database. Document its location and how to back up and restore it. Keep provider keys in the private server environment and send providers only the instrument and query parameters needed for market data.
- Keep sample mode offline and clearly label any sample signals. Show unavailable states for features without sample inputs. The new price chart renders locally.
