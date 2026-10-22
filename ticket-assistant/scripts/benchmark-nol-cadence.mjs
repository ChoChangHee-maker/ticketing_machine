import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { clickNolRepeatedEntry } from '../server/nol-repeat.mjs';
import { summarizeNolIntervals } from '../server/nol-cadence.mjs';

// All browser requests are fulfilled locally. No accounts or real bookings.
const browser = await chromium.launch({ headless: true });
const address = 'https://tickets.interpark.com/gates/ticket/999999';
const modes = ['timer10', 'cooperative8'];
const samples = Object.fromEntries(modes.map(mode => [mode, []]));
try {
  const context = await browser.newContext();
  await context.route('**/*', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<meta charset="utf-8"><button disabled style="width:300px;height:60px">남은시간 00:01</button><script>window.sample={inputs:[],clicks:0};window.addEventListener("pointerdown",e=>window.sample.inputs.push({at:performance.now(),trusted:e.isTrusted}),true);document.querySelector("button").onclick=e=>{window.sample.clicks++;window.sample.clicked=performance.now();window.sample.trusted=e.isTrusted}</script>' }));
  const page = await context.newPage();
  for (let index = 0; index < 10; index++) for (const mode of index % 2 ? [...modes].reverse() : modes) {
    await page.goto(address);
    const cpuStart = process.cpuUsage(), began = performance.now();
    const timing = await clickNolRepeatedEntry({ page, address, scheduledAt: Date.now(), cadenceMode: mode === 'timer10' ? 'timer' : 'cooperative', intervalMs: mode === 'timer10' ? 10 : 8, onReady: () => { void page.evaluate(delay => { setTimeout(() => { const button = document.querySelector('button'); button.disabled = false; button.textContent = '예매하기'; window.sample.enabled = performance.now(); }, delay); }, 600 + (index * 37 % 250)); } });
    const wallMs = performance.now() - began, cpu = process.cpuUsage(cpuStart);
    const actual = await page.evaluate(() => window.sample);
    assert.equal(actual.clicks, 1);
    assert.equal(actual.trusted, true);
    assert.ok(actual.inputs.every(event => event.trusted));
    const gaps = actual.inputs.slice(1).map((event, i) => event.at - actual.inputs[i].at);
    assert.ok(gaps.length > 10);
    samples[mode].push({ actualMeanMs: gaps.reduce((a, b) => a + b, 0) / gaps.length, ...summarizeNolIntervals(gaps), activationToClickMs: actual.clicked - actual.enabled, nodeMeanMs: timing.effectiveIntervalMs, cpuMs: (cpu.user + cpu.system) / 1000, wallMs, inputs: timing.inputAttempts, actualGaps: gaps });
  }
  const round = value => Math.round(value * 100) / 100;
  const summary = Object.fromEntries(modes.map(mode => {
    const rows = samples[mode], gaps = rows.flatMap(row => row.actualGaps);
    return [mode, { samples: rows.length, actualMeanMs: round(gaps.reduce((a, b) => a + b, 0) / gaps.length), ...summarizeNolIntervals(gaps), meanActivationToClickMs: round(rows.reduce((a, b) => a + b.activationToClickMs, 0) / rows.length), nodeCpuPercentOfOneCore: round(rows.reduce((a, b) => a + b.cpuMs, 0) / rows.reduce((a, b) => a + b.wallMs, 0) * 100) }];
  }));
  await mkdir('.local/audit', { recursive: true });
  await writeFile('.local/audit/nol-cadence-benchmark.json', JSON.stringify({ environment: 'local mocked headless Chromium; trusted pointerdown intervals, not live queue performance', summary, samples }, null, 2));
  console.log(JSON.stringify(summary, null, 2));
} finally { await browser.close(); }
