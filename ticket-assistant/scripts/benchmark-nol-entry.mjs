import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { Runner } from '../server/automation.mjs';
import { clickNolEntry } from '../server/nol-entry.mjs';
import { clickNolRepeatedEntry } from '../server/nol-repeat.mjs';

// All requests are fulfilled locally. No account, real gate, or booking request.
const browser = await chromium.launch({ headless: true });
const samples = { polling: [], observer: [], repeatingBaseline: [], repeatingOptimized: [] };
const intervals = { repeatingBaseline: [], repeatingOptimized: [] };
const scans = { repeatingBaseline: [], repeatingOptimized: [] };
const address = 'https://tickets.interpark.com/gates/ticket/999999';
try {
  const context = await browser.newContext();
  await context.route('**/*', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<meta charset="utf-8"><button disabled>남은시간 00:01</button><script>window.sample={clicks:0};document.querySelector("button").onclick=e=>{window.sample.clicks++;window.sample.clicked=performance.now();window.sample.trusted=e.isTrusted}</script>' }));
  const page = await context.newPage();
  for (let index = 0; index < 12; index++) for (const mode of Object.keys(samples)) {
    await page.goto(address);
    await page.evaluate(delay => setTimeout(() => { const button = document.querySelector('button'); button.textContent = '예매하기'; button.disabled = false; window.sample.enabled = performance.now(); }, delay), 150 + (index * 37 % 140));
    if (mode.startsWith('repeating')) {
      const timing = await clickNolRepeatedEntry({ page, address, scheduledAt: Date.now(), forceFullScans: mode === 'repeatingBaseline', cadenceMode: 'timer', intervalMs: 10 });
      if (timing.effectiveIntervalMs !== undefined) intervals[mode].push(timing.effectiveIntervalMs);
      scans[mode].push(timing.fullScans);
    } else if (mode === 'observer') await clickNolEntry({ page, address, notBefore: Date.now(), deadline: Date.now() + 3000 });
    else {
      const runner = new Runner({ sessions: new Map() }, () => {}, { afterClickMs: 0 });
      runner.jobPages.set('nol', new Set([page]));
      await runner.clickOne('nol', ['role=button[name=/예매하기/]', 'role=link[name=/예매하기/]'], 0, false, null, { pollMs: 50 });
    }
    const sample = await page.evaluate(() => window.sample);
    assert.equal(sample.clicks, 1);
    assert.equal(sample.trusted, true);
    samples[mode].push(sample.clicked - sample.enabled);
  }
  const summary = Object.fromEntries(Object.entries(samples).map(([mode, values]) => {
    const sorted = [...values].sort((a, b) => a - b);
    const cadence = intervals[mode] || [], scanCounts = scans[mode] || [];
    return [mode, { samples: sorted.length, medianMs: Math.round(sorted[Math.floor(sorted.length / 2)] * 100) / 100, maxMs: Math.round(sorted.at(-1) * 100) / 100, meanInputIntervalMs: cadence.length ? Math.round(cadence.reduce((a, b) => a + b, 0) / cadence.length * 100) / 100 : undefined, meanFullScans: scanCounts.length ? Math.round(scanCounts.reduce((a, b) => a + b, 0) / scanCounts.length * 100) / 100 : undefined }];
  }));
  await mkdir('.local/audit', { recursive: true });
  await writeFile('.local/audit/nol-entry-benchmark.json', JSON.stringify({ environment: 'local mocked Chromium, not NOL live', summary, samples }, null, 2));
  console.log(JSON.stringify(summary, null, 2));
} finally { await browser.close(); }
