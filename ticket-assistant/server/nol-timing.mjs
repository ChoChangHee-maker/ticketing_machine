import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { homedir } from 'node:os';
import { sanitizeNolNetwork } from './nol-network.mjs';

export const nolTimingPath = join(process.env.LOCALAPPDATA || homedir(), 'TicketAssistant', 'nol-timing.jsonl');
let writes = Promise.resolve();
const numbers = ['runId', 'scheduledAt', 'observerArmedAt', 'enabledAt', 'clickAttemptAt', 'clickedAt', 'clickedServerAt', 'activationToClickMs', 'scheduledToClickMs', 'repeatStartsAt', 'repeatEndsAt', 'requestedIntervalMs', 'effectiveIntervalMs', 'inputAttempts', 'clockOffsetMs', 'clockUncertaintyMs', 'clockSyncedAt', 'fullScans', 'measuredIntervals', 'minInputIntervalMs', 'maxInputIntervalMs', 'p95InputIntervalMs', 'under10msPercent'];
export function sanitizeNolTiming(input) {
  const result = { provider: 'nol', event: ['armed', 'clicked', 'failed'].includes(input.event) ? input.event : 'failed', recordedAt: new Date().toISOString() };
  for (const field of numbers) if (Number.isFinite(input[field])) result[field] = input[field];
  if (input.strategy === 'repeat') result.strategy = 'repeat';
  if (['cooperative', 'timer'].includes(input.cadenceMode)) result.cadenceMode = input.cadenceMode;
  if (['nol-http-date', 'pc'].includes(input.timeBasis)) result.timeBasis = input.timeBasis;
  if (['initial-scan', 'mutation', 'pulse', 'input'].includes(input.enabledDetection)) result.enabledDetection = input.enabledDetection;
  if (input.network && typeof input.network === 'object') result.network = sanitizeNolNetwork(input.network);
  if (/^\d+$/.test(input.productId || '')) result.productId = input.productId;
  if (/^NOL_ENTRY_[A-Z_]+$/.test(input.failureCode || '')) result.failureCode = input.failureCode;
  result.trusted = input.trusted === true;
  result.responseUncertain = input.responseUncertain === true;
  return result;
}
export function saveNolTiming(input, path = nolTimingPath) {
  const row = sanitizeNolTiming(input);
  const write = writes.catch(() => {}).then(async () => { await mkdir(dirname(path), { recursive: true }); await appendFile(path, JSON.stringify(row) + '\n', { encoding: 'utf8', mode: 0o600 }); return row; });
  writes = write;
  return write;
}
export async function readNolTimings(path = nolTimingPath) {
  try {
    const text = await readFile(path, 'utf8');
    return text.trim().split('\n').slice(-100).flatMap(line => {
      try { const row = JSON.parse(line); return ['clicked', 'failed'].includes(row.event) ? [{ ...sanitizeNolTiming(row), recordedAt: row.recordedAt }] : []; }
      catch { return []; }
    }).slice(-10).reverse();
  } catch (error) { if (error.code === 'ENOENT') return []; throw error; }
}
