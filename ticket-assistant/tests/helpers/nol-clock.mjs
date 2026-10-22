// Explicit fixture clock, never used by the production application.
export function fakeNolClock(offsetMs = 0) {
  const anchor = Date.now() + offsetMs, perf = performance.now();
  const now = () => anchor + performance.now() - perf;
  const snapshot = () => ({ status: 'synced', timeBasis: 'nol-http-date', sourceHost: 'tickets.interpark.com', serverNow: now(), offsetMs: now() - Date.now(), uncertaintyMs: 500, syncedAt: Date.now(), rttMs: 1, samples: 3, resolutionMs: 1000 });
  return { now, snapshot, ageMs: () => 0, sync: async () => snapshot(), freeze: () => ({ now, snapshot }) };
}
