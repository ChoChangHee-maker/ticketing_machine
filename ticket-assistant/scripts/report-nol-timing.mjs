import { mkdir, writeFile } from 'node:fs/promises';
import { readNolTimings } from '../server/nol-timing.mjs';
import { diagnoseNolTiming } from '../shared/nol-diagnostics.mjs';

// Existing local measurements only: never attach to a live queue/browser or
// make network requests. No URLs, headers, bodies or authentication data.
const entries = await readNolTimings();
const report = { generatedAt: new Date().toISOString(), entries: entries.map(entry => ({ recordedAt: entry.recordedAt, productId: entry.productId, event: entry.event, ...diagnoseNolTiming(entry) })) };
const directory = new URL('../.local/audit/', import.meta.url);
await mkdir(directory, { recursive: true });
await writeFile(new URL('nol-entry-diagnostics.json', directory), JSON.stringify(report, null, 2) + '\n', { mode: 0o600 });
console.log(JSON.stringify(report, null, 2));
