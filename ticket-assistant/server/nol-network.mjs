import { randomUUID } from 'node:crypto';

export const isNolNetworkHost = host => typeof host === 'string' && (host === 'interpark.com' || host.endsWith('.interpark.com') || host === 'nol.yanolja.com');
const finite = value => Number.isFinite(value) && value >= 0;
const round = value => Math.round(value * 100) / 100;
const fields = ['startedAt', 'observedAt', 'observedResponseAt', 'requestStartedAt', 'firstByteAt', 'finishedAt', 'dnsMs', 'connectMs', 'ttfbMs', 'clickToRequestMs', 'clickToFirstByteMs', 'clickToRequestObservedMs', 'clickToResponseObservedMs'];
const roles = ['gate-document', 'queue-candidate', 'booking-candidate', 'document', 'other'];
export function classifyNolRequest(path, type) {
  if (/(?:^|\/)(?:waiting|queue|netfunnel|line-up|ts\.wseq)(?:[\/._-]|$)/i.test(path)) return 'queue-candidate';
  if (type === 'document' && /^\/gates\/ticket\/\d+\/?$/.test(path)) return 'gate-document';
  if (/(?:^|\/)(?:booking|book|reserve|reservation|onestop)(?:[\/._-]|$)/i.test(path)) return 'booking-candidate';
  return type === 'document' ? 'document' : 'other';
}
export function sanitizeNolNetwork(input = {}) {
  const result = { observationMs: finite(input.observationMs) ? input.observationMs : 0, requests: [] };
  if (input.schemaVersion === 2) result.schemaVersion = 2;
  if (finite(input.observationLimitMs)) result.observationLimitMs = input.observationLimitMs;
  for (const field of ['queueObservedAt', 'clickToQueueObservedMs']) if (finite(input[field])) result[field] = input[field];
  if (['initial-scan', 'mutation'].includes(input.queueDetection)) result.queueDetection = input.queueDetection;
  if (input.windowComplete === true) result.windowComplete = true;
  if (input.requestLimitReached === true) result.requestLimitReached = true;
  for (const row of (Array.isArray(input.requests) ? input.requests : []).slice(0, 40)) {
    if (!isNolNetworkHost(row.host) || !['document', 'fetch', 'xhr', 'script'].includes(row.resourceType)) continue;
    if (row.resourceType === 'script' && row.role !== 'queue-candidate') continue;
    const clean = { host: row.host, resourceType: row.resourceType, method: ['GET', 'POST', 'HEAD', 'OPTIONS'].includes(row.method) ? row.method : 'OTHER' };
    for (const field of ['id', 'redirectedFromId']) if (Number.isInteger(row[field]) && row[field] > 0 && row[field] <= 10000) clean[field] = row[field];
    if (roles.includes(row.role)) clean.role = row.role;
    if (['gate', 'popup', 'frame'].includes(row.pageScope)) clean.pageScope = row.pageScope;
    if (['before-click', 'after-click'].includes(row.phase)) clean.phase = row.phase;
    for (const field of fields) if (finite(row[field])) clean[field] = round(row[field]);
    if (Number.isInteger(row.status) && row.status >= 100 && row.status <= 599) clean.status = row.status;
    if (row.failed === true) clean.failed = true;
    if (row.completed === true) clean.completed = true;
    result.requests.push(clean);
  }
  return result;
}
export function readNolQueue({ key, dispose = false, lifetimeMs = 3000 } = {}) {
  const visibleQueue = () => document.body && document.body.getClientRects().length && getComputedStyle(document.body).visibility !== 'hidden' && /접속\s*대기|접속\s*인원이\s*많아\s*대기|대기\s*(순서|순번|인원)|예상\s*대기\s*시간/.test(document.body.innerText || '');
  if (!key) return Boolean(visibleQueue());
  if (dispose) { window[key]?.dispose(); return; }
  if (!window[key]) {
    let detectedAt, detection, timer;
    const check = via => { if (!detectedAt && visibleQueue()) { detectedAt = Date.now(); detection = via; observer.disconnect(); } };
    const observer = new MutationObserver(() => check('mutation'));
    const disposeWatcher = () => { observer.disconnect(); clearTimeout(timer); delete window[key]; };
    window[key] = { read: () => ({ detectedAt, detection }), dispose: disposeWatcher };
    observer.observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
    check('initial-scan');
    timer = setTimeout(disposeWatcher, lifetimeMs);
  }
  return window[key].read();
}

// Passive events only. Never read headers, URLs into logs, bodies, cookies or
// tokens; no interception/replay and no additional booking requests.
export function observeNolNetwork(page, { observationMs = 2500 } = {}) {
  const context = page.context();
  const rows = new Map(), pages = new Set([page]), pending = new Set();
  const queueKey = '__ticketNolQueue_' + randomUUID().replaceAll('-', '');
  let active = false, closed = false, queueObservedAt, queueDetection, sequence = 0, requestLimitReached = false;
  const owns = async candidate => {
    for (let depth = 0; candidate && depth < 4; depth++) {
      if (pages.has(candidate)) return true;
      candidate = await candidate.opener().catch(() => null);
    }
    return false;
  };
  const request = req => {
    if (!active || closed) return;
    let url, source, frame;
    try { url = new URL(req.url()); } catch { return; }
    try { frame = req.frame(); source = frame.page(); } catch { if (!req.isNavigationRequest()) return; }
    if (!isNolNetworkHost(url.hostname) || !['document', 'fetch', 'xhr', 'script'].includes(req.resourceType())) return;
    const role = classifyNolRequest(url.pathname, req.resourceType());
    if (req.resourceType() === 'script' && role !== 'queue-candidate') return;
    if (rows.size >= 40) { requestLimitReached = true; return; }
    // Reserve synchronously, so redirect/popup responses aren't lost while
    // determining ownership. Unrelated tabs are removed before persistence.
    const row = { id: ++sequence, role, host: url.hostname, resourceType: req.resourceType(), method: req.method(), observedAt: Date.now() };
    const redirected = rows.get(req.redirectedFrom());
    if (redirected) row.redirectedFromId = redirected.id;
    rows.set(req, row);
    const findOwner = async () => {
      if (source) return await owns(source) ? source : null;
      // A popup's first navigation can precede creation of its Frame object.
      const until = performance.now() + 300;
      do {
        const urls = new Set();
        for (let redirected = req; redirected; redirected = redirected.redirectedTo()) urls.add(redirected.url());
        for (const candidate of context.pages()) if (candidate !== page && urls.has(candidate.url()) && await owns(candidate)) return candidate;
        await new Promise(resolve => setTimeout(resolve, 10));
      } while (!closed && performance.now() < until);
      return null;
    };
    const task = findOwner().then(owner => {
      if (owner) { pages.add(owner); row.pageScope = owner !== page ? 'popup' : frame && frame !== page.mainFrame() ? 'frame' : 'gate'; }
      else rows.delete(req);
    }).catch(() => rows.delete(req)).finally(() => pending.delete(task));
    pending.add(task);
  };
  const response = res => { const row = rows.get(res.request()); if (row) { row.status = res.status(); row.observedResponseAt = Date.now(); } };
  const failed = req => { const row = rows.get(req); if (row) row.failed = true; };
  const finished = req => { const row = rows.get(req); if (row) row.completed = true; };
  context.on('request', request);
  context.on('response', response);
  context.on('requestfailed', failed);
  context.on('requestfinished', finished);
  const close = () => { closed = true; context.off('request', request); context.off('response', response); context.off('requestfailed', failed); context.off('requestfinished', finished); };
  return {
    begin: () => { active = true; },
    close,
    async finish(timing, guard = () => {}) {
      const started = performance.now(), until = started + observationMs;
      try {
        while (performance.now() < until) {
          guard();
          for (const candidate of pages) {
            if (candidate.isClosed()) continue;
            let timer;
            try {
              const queued = await Promise.race([candidate.evaluate(readNolQueue, { key: queueKey, lifetimeMs: observationMs + 1000 }), new Promise(resolve => { timer = setTimeout(() => resolve(null), 200); })]);
              if (finite(queued?.detectedAt) && (!queueObservedAt || queued.detectedAt < queueObservedAt)) { queueObservedAt = queued.detectedAt; queueDetection = queued.detection; }
            } catch { /* Navigations and closed tabs do not imply queue success. */ }
            finally { clearTimeout(timer); }
          }
          // The queue document can issue its registration/polling requests
          // after its first text appears. Keep the entire bounded window.
          await new Promise(resolve => setTimeout(resolve, Math.max(0, Math.min(100, until - performance.now()))));
        }
        close();
        await Promise.allSettled([...pending]);
        const requests = [];
        for (const [req, row] of rows) {
          const network = req.timing();
          const start = network.startTime;
          if (finite(start)) {
            row.startedAt = start;
            if (finite(network.requestStart)) row.requestStartedAt = start + network.requestStart;
            if (finite(network.responseStart)) row.firstByteAt = start + network.responseStart;
            if (finite(network.responseEnd)) row.finishedAt = start + network.responseEnd;
            for (const [field, from, to] of [['dnsMs', 'domainLookupStart', 'domainLookupEnd'], ['connectMs', 'connectStart', 'connectEnd'], ['ttfbMs', 'requestStart', 'responseStart']]) if (finite(network[from]) && finite(network[to]) && network[to] >= network[from]) row[field] = network[to] - network[from];
          }
          if (row.requestStartedAt >= timing.clickedAt) row.clickToRequestMs = row.requestStartedAt - timing.clickedAt;
          if (row.firstByteAt >= timing.clickedAt) row.clickToFirstByteMs = row.firstByteAt - timing.clickedAt;
          if (row.observedAt >= timing.clickedAt) row.clickToRequestObservedMs = row.observedAt - timing.clickedAt;
          if (row.observedResponseAt >= timing.clickedAt) row.clickToResponseObservedMs = row.observedResponseAt - timing.clickedAt;
          row.phase = (row.requestStartedAt ?? row.startedAt ?? row.observedAt) < timing.clickedAt ? 'before-click' : 'after-click';
          requests.push(row);
        }
        return sanitizeNolNetwork({ schemaVersion: 2, windowComplete: true, requestLimitReached, observationMs: round(performance.now() - started), observationLimitMs: observationMs, queueObservedAt, queueDetection, clickToQueueObservedMs: queueObservedAt ? queueObservedAt - timing.clickedAt : undefined, requests });
      } finally {
        close();
        await Promise.allSettled([...pages].filter(candidate => !candidate.isClosed()).map(candidate => {
          let timer;
          return Promise.race([candidate.evaluate(readNolQueue, { key: queueKey, dispose: true }), new Promise(resolve => { timer = setTimeout(resolve, 200); })]).finally(() => clearTimeout(timer));
        }));
      }
    },
  };
}
