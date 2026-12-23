import { spawn } from 'node:child_process';
import path from 'node:path';
import type { Bar } from './market';

export function stockIndicators(bars: Bar[]) {
  let atr = 0;
  return bars.map((bar, index) => {
    const previousClose = bars[index - 1]?.close ?? bar.close;
    const range = Math.max(bar.high - bar.low, Math.abs(bar.high - previousClose), Math.abs(bar.low - previousClose));
    atr = index < 14 ? (atr * index + range) / (index + 1) : (13 * atr + range) / 14;
    const closes = bars.slice(Math.max(0, index - 6), index + 1);
    return {
      date: bar.date, close: bar.close,
      dailyReturn: (bar.close - bar.open) / bar.open,
      ma7: closes.reduce((sum, item) => sum + item.close, 0) / closes.length,
      atr14: atr,
    };
  });
}

export function runForecast(rows: ReturnType<typeof stockIndicators>) {
  const executable = process.env.FORECAST_PYTHON ||
    path.resolve('.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
  return new Promise<{ trend: string; asOf: string } | { error: string }>((resolve, reject) => {
    const child = spawn(executable, ['server/forecast.py'], {
      stdio: ['pipe', 'pipe', 'ignore'], timeout: 30_000,
    });
    let output = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', chunk => { output += chunk; });
    child.stdin.on('error', reject);
    child.on('error', reject);
    child.on('close', code => {
      if (code !== 0) return reject(new Error('Forecast exited without a result.'));
      try {
        resolve(JSON.parse(output));
      } catch (error) {
        reject(error);
      }
    });
    child.stdin.end(JSON.stringify(rows.slice(13)));
  });
}
