import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Instrument, VixBar, Workspace, WorkspaceChange } from '../../contracts/api-contracts.js';
import type { LiveProvider } from '../../contracts/market-mode.js';
import { historyLimit, type Bar, type Interval } from './providers.js';

export type Listing = Instrument & { yahoo: string; twelve: string; mic: string };

const vixHistoryLimit = 90;
const vixTablesSql = `
  CREATE TABLE IF NOT EXISTS vix_bars (
    date TEXT PRIMARY KEY, open REAL NOT NULL, high REAL NOT NULL, low REAL NOT NULL, close REAL NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS vix_refreshes (
    id INTEGER PRIMARY KEY CHECK(id = 1), fetched_at INTEGER NOT NULL
  ) STRICT;
`;

const seedNames: Record<string, string> = {
  AAPL: 'Apple', MSFT: 'Microsoft', NVDA: 'NVIDIA', AMZN: 'Amazon', GOOGL: 'Alphabet',
  META: 'Meta Platforms', TSLA: 'Tesla', JPM: 'JPMorgan Chase', V: 'Visa',
  LLY: 'Eli Lilly', XOM: 'Exxon Mobil', COST: 'Costco Wholesale',
};

export class Store {
  private db: DatabaseSync;

  constructor(file: string, seed: string[]) {
    if (file !== ':memory:') mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    this.db = new DatabaseSync(file);
    try {
      this.db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
      this.transaction(() => {
        let version = this.schemaVersion();
        if (version === 6) return;
        if (version !== 0 && (version < 1 || version > 6)) {
          throw new Error('Unsupported database schema version.');
        }
        if (version === 0) {
          this.createCurrentSchema(seed);
          return;
        }
        if (version < 2) {
          this.migrateToIntervalKeys();
          version = this.schemaVersion();
        }
        if (version < 3) {
          this.migrateToHourly();
          version = this.schemaVersion();
        }
        if (version < 4) {
          this.migrateToFifteenMinute();
          version = this.schemaVersion();
        }
        if (version < 5) {
          this.migrateToVix();
          version = this.schemaVersion();
        }
        if (version < 6) this.migrateToMinuteIntervals();
      });
    } catch (error) {
      this.db.close();
      throw error;
    }
  }

  close() {
    this.db.close();
  }

  private schemaVersion() {
    return Number(this.db.prepare('PRAGMA user_version').get()?.user_version);
  }

  private createCurrentSchema(seed: string[]) {
    this.db.exec(`
      CREATE TABLE instruments (
        symbol TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('stock', 'etf')),
        yahoo TEXT NOT NULL, twelve TEXT NOT NULL, mic TEXT NOT NULL
      ) STRICT;
      CREATE TABLE watchlists (
        id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL,
        selected TEXT REFERENCES instruments(symbol)
      ) STRICT;
      CREATE TABLE watchlist_items (
        list_id INTEGER NOT NULL REFERENCES watchlists(id) ON DELETE CASCADE,
        symbol TEXT NOT NULL REFERENCES instruments(symbol),
        PRIMARY KEY(list_id, symbol)
      ) STRICT;
      CREATE TABLE workspace (
        id INTEGER PRIMARY KEY CHECK(id = 1), active_id INTEGER REFERENCES watchlists(id) ON DELETE SET NULL,
        selected TEXT REFERENCES instruments(symbol)
      ) STRICT;
      CREATE TABLE price_bars (
        symbol TEXT NOT NULL REFERENCES instruments(symbol), provider TEXT NOT NULL,
        interval TEXT NOT NULL CHECK(interval IN ('1min', '5min', '15min', '30min', '1hour', '4hour', '1day', '1week', '1month')), date TEXT NOT NULL,
        open REAL NOT NULL, high REAL NOT NULL, low REAL NOT NULL, close REAL NOT NULL, volume REAL,
        PRIMARY KEY(symbol, provider, interval, date)
      ) STRICT;
      CREATE TABLE price_refreshes (
        symbol TEXT NOT NULL REFERENCES instruments(symbol), provider TEXT NOT NULL,
        interval TEXT NOT NULL CHECK(interval IN ('1min', '5min', '15min', '30min', '1hour', '4hour', '1day', '1week', '1month')), fetched_at INTEGER NOT NULL,
        PRIMARY KEY(symbol, provider, interval)
      ) STRICT;
    `);
    this.db.exec(vixTablesSql);
    this.db.prepare('INSERT INTO watchlists (id, name, selected) VALUES (1, ?, NULL)').run('Default');
    for (const symbol of seed) {
      const mic = ['JPM', 'V', 'LLY', 'XOM'].includes(symbol) ? 'XNYS' : 'XNGS';
      this.saveListing({ symbol, name: seedNames[symbol] ?? symbol, kind: 'stock', yahoo: symbol, twelve: symbol, mic });
      this.db.prepare('INSERT INTO watchlist_items VALUES (1, ?)').run(symbol);
    }
    const selected = seed[0] ?? null;
    this.db.prepare('UPDATE watchlists SET selected = ? WHERE id = 1').run(selected);
    this.db.prepare('INSERT INTO workspace VALUES (1, 1, ?)').run(selected);
    this.db.exec('PRAGMA user_version = 6');
  }

  private migrateToIntervalKeys() {
    this.db.exec(`
      CREATE TABLE price_bars_v2 (
        symbol TEXT NOT NULL REFERENCES instruments(symbol), provider TEXT NOT NULL,
        interval TEXT NOT NULL CHECK(interval IN ('1day', '1week', '1month')), date TEXT NOT NULL,
        open REAL NOT NULL, high REAL NOT NULL, low REAL NOT NULL, close REAL NOT NULL, volume REAL,
        PRIMARY KEY(symbol, provider, interval, date)
      ) STRICT;
      INSERT INTO price_bars_v2 (symbol, provider, interval, date, open, high, low, close, volume)
        SELECT symbol, provider, '1day', date, open, high, low, close, volume FROM price_bars;
      DROP TABLE price_bars;
      ALTER TABLE price_bars_v2 RENAME TO price_bars;
      CREATE TABLE price_refreshes_v2 (
        symbol TEXT NOT NULL REFERENCES instruments(symbol), provider TEXT NOT NULL,
        interval TEXT NOT NULL CHECK(interval IN ('1day', '1week', '1month')), fetched_at INTEGER NOT NULL,
        PRIMARY KEY(symbol, provider, interval)
      ) STRICT;
      INSERT INTO price_refreshes_v2 (symbol, provider, interval, fetched_at)
        SELECT symbol, provider, '1day', fetched_at FROM price_refreshes;
      DROP TABLE price_refreshes;
      ALTER TABLE price_refreshes_v2 RENAME TO price_refreshes;
      PRAGMA user_version = 2;
    `);
  }

  private migrateToHourly() {
    this.db.exec(`
      CREATE TABLE price_bars_v3 (
        symbol TEXT NOT NULL REFERENCES instruments(symbol), provider TEXT NOT NULL,
        interval TEXT NOT NULL CHECK(interval IN ('1hour', '1day', '1week', '1month')), date TEXT NOT NULL,
        open REAL NOT NULL, high REAL NOT NULL, low REAL NOT NULL, close REAL NOT NULL, volume REAL,
        PRIMARY KEY(symbol, provider, interval, date)
      ) STRICT;
      INSERT INTO price_bars_v3 (symbol, provider, interval, date, open, high, low, close, volume)
        SELECT symbol, provider, interval, date, open, high, low, close, volume FROM price_bars;
      DROP TABLE price_bars;
      ALTER TABLE price_bars_v3 RENAME TO price_bars;
      CREATE TABLE price_refreshes_v3 (
        symbol TEXT NOT NULL REFERENCES instruments(symbol), provider TEXT NOT NULL,
        interval TEXT NOT NULL CHECK(interval IN ('1hour', '1day', '1week', '1month')), fetched_at INTEGER NOT NULL,
        PRIMARY KEY(symbol, provider, interval)
      ) STRICT;
      INSERT INTO price_refreshes_v3 (symbol, provider, interval, fetched_at)
        SELECT symbol, provider, interval, fetched_at FROM price_refreshes;
      DROP TABLE price_refreshes;
      ALTER TABLE price_refreshes_v3 RENAME TO price_refreshes;
      PRAGMA user_version = 3;
    `);
  }

  private migrateToFifteenMinute() {
    this.db.exec(`
      CREATE TABLE price_bars_v4 (
        symbol TEXT NOT NULL REFERENCES instruments(symbol), provider TEXT NOT NULL,
        interval TEXT NOT NULL CHECK(interval IN ('15min', '1hour', '1day', '1week', '1month')), date TEXT NOT NULL,
        open REAL NOT NULL, high REAL NOT NULL, low REAL NOT NULL, close REAL NOT NULL, volume REAL,
        PRIMARY KEY(symbol, provider, interval, date)
      ) STRICT;
      INSERT INTO price_bars_v4 (symbol, provider, interval, date, open, high, low, close, volume)
        SELECT symbol, provider, interval, date, open, high, low, close, volume FROM price_bars;
      DROP TABLE price_bars;
      ALTER TABLE price_bars_v4 RENAME TO price_bars;
      CREATE TABLE price_refreshes_v4 (
        symbol TEXT NOT NULL REFERENCES instruments(symbol), provider TEXT NOT NULL,
        interval TEXT NOT NULL CHECK(interval IN ('15min', '1hour', '1day', '1week', '1month')), fetched_at INTEGER NOT NULL,
        PRIMARY KEY(symbol, provider, interval)
      ) STRICT;
      INSERT INTO price_refreshes_v4 (symbol, provider, interval, fetched_at)
        SELECT symbol, provider, interval, fetched_at FROM price_refreshes;
      DROP TABLE price_refreshes;
      ALTER TABLE price_refreshes_v4 RENAME TO price_refreshes;
      PRAGMA user_version = 4;
    `);
  }

  private migrateToVix() {
    this.db.exec(vixTablesSql);
    this.db.exec('PRAGMA user_version = 5');
  }

  private migrateToMinuteIntervals() {
    this.db.exec(`
      CREATE TABLE price_bars_v6 (
        symbol TEXT NOT NULL REFERENCES instruments(symbol), provider TEXT NOT NULL,
        interval TEXT NOT NULL CHECK(interval IN ('1min', '5min', '15min', '30min', '1hour', '4hour', '1day', '1week', '1month')), date TEXT NOT NULL,
        open REAL NOT NULL, high REAL NOT NULL, low REAL NOT NULL, close REAL NOT NULL, volume REAL,
        PRIMARY KEY(symbol, provider, interval, date)
      ) STRICT;
      INSERT INTO price_bars_v6 SELECT * FROM price_bars;
      DROP TABLE price_bars;
      ALTER TABLE price_bars_v6 RENAME TO price_bars;
      CREATE TABLE price_refreshes_v6 (
        symbol TEXT NOT NULL REFERENCES instruments(symbol), provider TEXT NOT NULL,
        interval TEXT NOT NULL CHECK(interval IN ('1min', '5min', '15min', '30min', '1hour', '4hour', '1day', '1week', '1month')), fetched_at INTEGER NOT NULL,
        PRIMARY KEY(symbol, provider, interval)
      ) STRICT;
      INSERT INTO price_refreshes_v6 SELECT * FROM price_refreshes;
      DROP TABLE price_refreshes;
      ALTER TABLE price_refreshes_v6 RENAME TO price_refreshes;
      PRAGMA user_version = 6;
    `);
  }

  private transaction<T>(run: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = run();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  listing(symbol: string) {
    return this.db.prepare('SELECT * FROM instruments WHERE symbol = ?').get(symbol) as Listing | undefined;
  }

  findListings(query: string) {
    const key = query.toUpperCase();
    return this.db.prepare(`
      SELECT symbol, name, kind FROM instruments
      WHERE instr(upper(symbol), ?) > 0 OR instr(upper(name), ?) > 0
      ORDER BY symbol = ? DESC, symbol LIMIT 15
    `).all(key, key, key) as Instrument[];
  }

  private saveListing(listing: Listing) {
    this.db.prepare(`
      INSERT INTO instruments VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(symbol) DO UPDATE SET name = excluded.name, kind = excluded.kind,
        yahoo = excluded.yahoo, twelve = excluded.twelve, mic = excluded.mic
    `).run(listing.symbol, listing.name, listing.kind, listing.yahoo, listing.twelve, listing.mic);
  }

  private selection(id: number | null, symbol: string | null) {
    this.db.prepare('UPDATE workspace SET active_id = ?, selected = ? WHERE id = 1').run(id, symbol);
  }

  workspace(): Workspace {
    const current = this.db.prepare('SELECT active_id, selected FROM workspace WHERE id = 1').get()!;
    const activeId = current.active_id as number | null;
    const selected = current.selected as string | null;
    return {
      activeId,
      selected: selected ? this.db.prepare('SELECT symbol, name, kind FROM instruments WHERE symbol = ?').get(selected) as Instrument : null,
      lists: this.db.prepare('SELECT id, name FROM watchlists ORDER BY id').all().map(row => ({
        id: row.id as number,
        name: row.name as string,
        instruments: this.db.prepare(`
          SELECT i.symbol, i.name, i.kind FROM watchlist_items w
          JOIN instruments i ON i.symbol = w.symbol WHERE w.list_id = ? ORDER BY w.rowid
        `).all(row.id as number) as Instrument[],
      })),
    };
  }

  apply(change: WorkspaceChange, listing?: Listing): Workspace | undefined {
    return this.transaction(() => {
      const current = this.workspace();
      const list = 'id' in change ? current.lists.find(item => item.id === change.id) : undefined;
      if ('id' in change && !list) return undefined;
      if (listing) this.saveListing(listing);
      switch (change.action) {
        case 'create': {
          const result = this.db.prepare('INSERT INTO watchlists (name) VALUES (?)').run(change.name);
          this.selection(Number(result.lastInsertRowid), null);
          break;
        }
        case 'rename':
          this.db.prepare('UPDATE watchlists SET name = ? WHERE id = ?').run(change.name, change.id);
          break;
        case 'delete': {
          this.db.prepare('DELETE FROM watchlists WHERE id = ?').run(change.id);
          if (current.activeId === change.id) {
            const next = current.lists.find(item => item.id !== change.id);
            if (next) this.selectList(next.id);
            else this.selection(null, null);
          }
          break;
        }
        case 'switch':
          this.selectList(change.id);
          break;
        case 'open':
          if (current.lists.find(item => item.id === current.activeId)?.instruments.some(item => item.symbol === change.symbol)) {
            this.db.prepare('UPDATE watchlists SET selected = ? WHERE id = ?').run(change.symbol, current.activeId);
          }
          this.selection(current.activeId, change.symbol);
          break;
        case 'add': {
          this.db.prepare('INSERT OR IGNORE INTO watchlist_items VALUES (?, ?)').run(change.id, change.symbol);
          this.db.prepare('UPDATE watchlists SET selected = coalesce(selected, ?) WHERE id = ?').run(change.symbol, change.id);
          if (current.activeId === change.id && !current.selected) this.selection(change.id, change.symbol);
          break;
        }
        case 'remove': {
          this.db.prepare('DELETE FROM watchlist_items WHERE list_id = ? AND symbol = ?').run(change.id, change.symbol);
          const next = list?.instruments.find(item => item.symbol !== change.symbol)?.symbol ?? null;
          this.db.prepare('UPDATE watchlists SET selected = ? WHERE id = ? AND selected = ?').run(next, change.id, change.symbol);
          if (current.activeId === change.id && current.selected?.symbol === change.symbol) this.selectList(change.id);
          break;
        }
      }
      return this.workspace();
    });
  }

  private selectList(id: number) {
    const row = this.db.prepare('SELECT selected FROM watchlists WHERE id = ?').get(id);
    this.selection(id, row?.selected as string | null);
  }

  cachedBars(symbol: string, provider: LiveProvider, interval: Interval = '1day') {
    const row = this.db.prepare('SELECT fetched_at FROM price_refreshes WHERE symbol = ? AND provider = ? AND interval = ?')
      .get(symbol, provider, interval);
    if (!row) return undefined;
    const bars = (this.db.prepare(`
      SELECT date, open, high, low, close, volume FROM price_bars
      WHERE symbol = ? AND provider = ? AND interval = ? ORDER BY date DESC LIMIT ?
    `).all(symbol, provider, interval, historyLimit(interval)) as Bar[]).reverse();
    return { fetchedAt: Number(row.fetched_at), bars };
  }

  mergeBars(listing: Listing, provider: LiveProvider, bars: Bar[], interval: Interval = '1day', touch = false) {
    return this.transaction(() => this.writeBars(listing, provider, bars, interval, touch, false));
  }

  saveBars(listing: Listing, provider: LiveProvider, bars: Bar[], interval: Interval = '1day') {
    return this.transaction(() => this.writeBars(listing, provider, bars, interval, true, true));
  }

  private writeBars(
    listing: Listing, provider: LiveProvider, bars: Bar[], interval: Interval, touch: boolean, rejectOlder: boolean,
  ) {
    const latest = this.db.prepare(`
      SELECT date FROM price_bars WHERE symbol = ? AND provider = ? AND interval = ? ORDER BY date DESC LIMIT 1
    `).get(listing.symbol, provider, interval)?.date as string | undefined;
    const incoming = bars.reduce((date, bar) => bar.date > date ? bar.date : date, '');
    if (!incoming || (rejectOlder && latest && incoming < latest)) return undefined;
    this.saveListing(listing);
    const upsert = this.db.prepare(`
      INSERT INTO price_bars VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(symbol, provider, interval, date) DO UPDATE SET open = excluded.open, high = excluded.high,
      low = excluded.low, close = excluded.close, volume = excluded.volume
    `);
    for (const bar of bars) {
      upsert.run(listing.symbol, provider, interval, bar.date, bar.open, bar.high, bar.low, bar.close, bar.volume);
    }
    if (touch || !latest || incoming >= latest) {
      this.db.prepare('INSERT OR REPLACE INTO price_refreshes VALUES (?, ?, ?, ?)').run(listing.symbol, provider, interval, Date.now());
    }
    return this.cachedBars(listing.symbol, provider, interval)!.bars;
  }

  cachedVix() {
    const row = this.db.prepare('SELECT fetched_at FROM vix_refreshes WHERE id = 1').get();
    if (!row) return undefined;
    const bars = (this.db.prepare(`
      SELECT date, open, high, low, close FROM vix_bars ORDER BY date DESC LIMIT ?
    `).all(vixHistoryLimit) as VixBar[]).reverse();
    return { fetchedAt: Number(row.fetched_at), bars };
  }

  saveVix(bars: VixBar[]) {
    return this.transaction(() => {
      const latest = this.db.prepare('SELECT date FROM vix_bars ORDER BY date DESC LIMIT 1').get()?.date as string | undefined;
      const incoming = bars.reduce((date, bar) => bar.date > date ? bar.date : date, '');
      if (!incoming || (latest && incoming < latest)) return undefined;
      const stored = new Map((this.db.prepare(`
        SELECT date, open, high, low, close FROM vix_bars
      `).all() as VixBar[]).map(bar => [bar.date, bar]));
      const upsert = this.db.prepare(`
        INSERT INTO vix_bars VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(date) DO UPDATE SET open = excluded.open, high = excluded.high,
        low = excluded.low, close = excluded.close
      `);
      for (const bar of bars) {
        const current = stored.get(bar.date);
        if (current && current.open === bar.open && current.high === bar.high
          && current.low === bar.low && current.close === bar.close) continue;
        upsert.run(bar.date, bar.open, bar.high, bar.low, bar.close);
      }
      this.db.prepare('INSERT OR REPLACE INTO vix_refreshes VALUES (1, ?)').run(Date.now());
      return this.cachedVix()!.bars;
    });
  }
}
