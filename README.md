# Stock Analyzer

One local web app with three dashboards.

| Tab | What it shows | Data |
| --- | --- | --- |
| Stock Intelligence | U.S. stock watchlist, daily closing prices in USD, a 7-session moving average, 14-session ATR, 52-week statistics, and an optional next-session XGBoost forecast | Daily stock prices |
| Rotation Graphs | Weekly relative strength and momentum for U.S. sector ETFs against SPY, or U.S.-listed country ETFs against URTH | Weekly ETF prices |
| Sector Dashboard | Manufacturing industry rankings, a matrix, and a heat map | ISM data bundled through February 2026, plus optional TradingView previews |

## Run locally

Use Node.js 22.12+ and npm. Install [uv](https://docs.astral.sh/uv/getting-started/installation/) if you want the Python forecast.

```bash
npm ci
uv sync --python 3.12  # Optional, for the XGBoost forecast
npm run dev
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). Use the navigation bar to switch dashboards. Choose **Sample data** in the data source selector for synthetic price histories that work offline. The app labels sample prices in both market dashboards. Sector rankings always use the bundled snapshot, and TradingView chart previews require an internet connection.

To run the production build locally, use `npm run build` followed by `npm start`. Both modes serve the UI and API on the same localhost port. Set `PORT` in `.env` to change it.

## Market data and accounts

**Twelve Data Basic** covers the U.S. watchlist and U.S.-listed rotation ETFs. [Create a Twelve Data account](https://twelvedata.com/register) to get an API key. Basic provides 8 API credits per minute and 800 per day. Rotation loads the selected ETFs and their benchmark, starting with Technology (XLK) and SPY. Selecting every ETF can still take about a minute on a cold cache. The server caches successful results by provider for 15 minutes.

Copy `.env.example` to `.env` and set `TWELVE_DATA_API_KEY` locally. Set `TWELVE_DATA_CREDITS_PER_MINUTE=55` for Grow and restart the app. The key is read on the server. The [individual plans](https://twelvedata.com/pricing) cover personal or internal use, and public display has separate licensing.

**Yahoo Finance** uses the unofficial [yahoo-finance2](https://github.com/gadicc/yahoo-finance2) Node client and needs no Yahoo account. It is available in the preferred data source selector and is the default when no Twelve Data key is set.

If the selected provider fails to load usable prices, the server tries the other configured provider for that symbol. The stock chart, forecast, and rotation graph show when they use fallback prices. Sample data can be selected explicitly and runs offline.

The sector tab needs no market API account for its bundled [ISM Manufacturing PMI](https://www.ismworld.org/supply-management-news-and-reports/reports/rob-report-calendar) snapshot. The rankings update when the bundled data is updated. The tab's [free TradingView previews](https://www.tradingview.com/widget/) load separately. No Gemini key or brokerage account is required to run the app.

## Source projects

- [stock-intelligence-dashboard](https://github.com/artem-d/stock-intelligence-dashboard) (`0f20e8e`), by Aarush Kothari, supplied the indicators and XGBoost approach. The integrated app fetches one symbol at a time and trains on demand.
- [Test-InvestApp](https://github.com/artem-d/Test-InvestApp) (`9fc4353`) supplied the D3 rotation graph and weekly benchmark calculations.
- [Test-InvestSectorDashboard](https://github.com/artem-d/Test-InvestSectorDashboard) (`490844a`) supplied the ISM ranking data, momentum calculations, matrix, heat map, and instrument previews.
