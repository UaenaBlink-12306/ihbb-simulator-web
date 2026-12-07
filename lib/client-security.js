(function initIhbbSecurity(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.IHBBSecurity = api;
})(typeof window !== 'undefined' ? window : globalThis, function createIhbbSecurity() {
  'use strict';

  function safeWikipediaUrl(value) {
    const raw = String(value || '').trim();
    if (!raw) return '';
    try {
      const parsed = new URL(raw);
      if (parsed.protocol !== 'https:' || parsed.hostname.toLowerCase() !== 'en.wikipedia.org') return '';
      return parsed.href;
    } catch {
      return '';
    }
  }

  function csvCell(value) {
    let text = String(value ?? '');
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  }

  function finiteNumber(value, fallback = 0) {
    const parsed = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  async function authenticatedFetch(client, input, init = {}) {
    if (!client?.auth?.getSession) {
      const error = new Error('Authentication is unavailable.');
      error.code = 'AUTH_UNAVAILABLE';
      throw error;
    }
    const { data, error: sessionError } = await client.auth.getSession();
    if (sessionError) throw sessionError;
    const token = String(data?.session?.access_token || '').trim();
    if (!token) {
      const error = new Error('Please sign in to use AI features.');
      error.code = 'AUTH_REQUIRED';
      throw error;
    }
    const headers = new Headers(init.headers || {});
    headers.set('Authorization', `Bearer ${token}`);
    return fetch(input, { ...init, headers });
  }

  function transientError(error) {
    return error?.retryable === true || error instanceof TypeError || error instanceof SyntaxError
      || ['AbortError', 'TimeoutError', 'AuthRetryableFetchError'].includes(error?.name);
  }

  function gradingError(message, code, retryable = false) {
    return Object.assign(new Error(message), { code, retryable });
  }

  async function gradingAttempt(client, body, timeoutMs, refreshSession) {
    const controller = new AbortController();
    let timer;
    try {
      // Include session lookup and reading the response body in the deadline.
      return await Promise.race([
        (async () => {
          if (refreshSession) {
            const result = await client.auth.refreshSession();
            if (result.error) throw result.error;
          }
          const response = await authenticatedFetch(client, '/api/grade', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body, signal: controller.signal, cache: 'no-store'
          });
          if (!response.ok) {
            const data = await response.json().catch(() => null);
            const status = response.status;
            const code = { 401: 'AUTH_REQUIRED', 403: 'ACCESS_DENIED', 429: 'QUOTA_EXCEEDED', 503: 'SERVICE_UNAVAILABLE' }[status] || 'AI_UNAVAILABLE';
            const error = gradingError(data?.error || `Grading service error (${status}).`, code,
              [408, 425, 500, 502, 503, 504].includes(status));
            error.status = status;
            const retryAfter = response.headers.get('Retry-After');
            error.retryAfterMs = retryAfter
              ? (/^\d+(\.\d+)?$/.test(retryAfter) ? Number(retryAfter) * 1000 : Math.max(0, Date.parse(retryAfter) - Date.now()))
              : 0;
            throw error;
          }
          const data = await response.json();
          const pending = data?.correct === null && data?.status === 'pending';
          if (!pending && typeof data?.correct !== 'boolean') {
            throw gradingError('The grading response was incomplete.', 'INVALID_GRADE', true);
          }
          return data;
        })(),
        new Promise((resolve, reject) => {
          timer = setTimeout(() => {
            reject(gradingError('The grading request timed out.', 'GRADE_TIMEOUT', true));
            controller.abort();
          }, timeoutMs);
        })
      ]);
    } finally {
      clearTimeout(timer);
    }
  }

  function waitForGradingRetry(delayMs) {
    return new Promise(resolve => {
      const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
      const events = typeof window !== 'undefined' ? window : null;
      const finish = () => {
        clearTimeout(timer);
        events?.removeEventListener('online', finish);
        resolve();
      };
      const timer = setTimeout(finish, offline ? Math.max(delayMs, 4000) : delayMs);
      if (offline) events?.addEventListener('online', finish, { once: true });
    });
  }

  function gradeRecovery(code) {
    if (['AUTH_REQUIRED', 'AUTH_UNAVAILABLE'].includes(code)) return 'Sign in again to check your saved answer.';
    if (code === 'QUOTA_EXCEEDED') return 'The grading limit was reached. Retry later.';
    if (code === 'HOMEWORK_REVIEW') return 'The official homework grade could not be verified. Your teacher can review the saved answer.';
    if (code === 'ACCESS_DENIED') return 'Your account could not access the grader. Ask your teacher to review this answer.';
    if (['PROVIDER_NOT_CONFIGURED', 'PROVIDER_HTTP_401', 'PROVIDER_HTTP_402'].includes(code)) return 'AI grading needs attention from the site administrator. Your answer can be reviewed.';
    if (['PROVIDER_INVALID_JSON', 'INVALID_GRADE'].includes(code)) return 'The grader returned an incomplete ruling. Retry this answer.';
    if (['GRADE_TIMEOUT', 'PROVIDER_TIMEOUT'].includes(code)) return 'The grader took too long. Retry when you are ready.';
    return 'The grader could not finish. Continue now and retry this answer later.';
  }

  const metricQueueKey = 'ihbb_grading_health_v1';
  let flushingMetrics = false;

  function readMetrics() {
    const events = JSON.parse(sessionStorage.getItem(metricQueueKey) || '[]');
    return Array.isArray(events) ? events : [];
  }

  async function flushGradeMetrics(client) {
    if (flushingMetrics || !client?.rpc || typeof sessionStorage === 'undefined') return;
    flushingMetrics = true;
    try {
      let queued = readMetrics();
      while (queued.length) {
        const batch = queued.slice(0, 25);
        const { error } = await client.rpc('record_grading_health', { p_events: batch });
        if (error) break;
        const sent = new Set(batch.map(event => event.id));
        queued = readMetrics().filter(event => !sent.has(event.id));
        sessionStorage.setItem(metricQueueKey, JSON.stringify(queued));
      }
    } catch { /* A sign-in or reconnect can flush the saved batch. */ }
    finally { flushingMetrics = false; }
  }

  function recordGradeMetric(client, payload, ruling, elapsedMs) {
    // No user identifiers, question text, submitted answers, or free-form errors.
    if (typeof sessionStorage === 'undefined' || !client?.rpc) return;
    const rawCode = ruling?.fallback_code || ruling?.code || '';
    const code = /^(?:AUTH_REQUIRED|AUTH_UNAVAILABLE|ACCESS_DENIED|QUOTA_EXCEEDED|SERVICE_UNAVAILABLE|AI_UNAVAILABLE|GRADE_TIMEOUT|INVALID_GRADE|HOMEWORK_REVIEW|PROVIDER_(?:TIMEOUT|NOT_CONFIGURED|INVALID_JSON|NETWORK|HTTP_[1-5][0-9]{2}))$/.test(rawCode)
      ? rawCode : (rawCode ? 'OTHER' : '');
    if (!globalThis.crypto?.randomUUID) return;
    const event = {
      id: globalThis.crypto.randomUUID(),
      time: new Date().toISOString(),
      mode: ['practice', 'homework', 'livebee'].includes(payload.mode) ? payload.mode : 'practice',
      operation: payload.coach_only || payload.coach_enabled ? 'coaching' : 'grading',
      source: ['local', 'deepseek', 'fallback'].includes(ruling?.source) ? ruling.source : 'failure',
      code,
      elapsed_ms: Math.min(120000, Math.max(0, Math.round(elapsedMs || 0)))
    };
    try {
      sessionStorage.setItem(metricQueueKey, JSON.stringify([...readMetrics().slice(-99), event]));
      void flushGradeMetrics(client);
    } catch { /* Metrics must never interrupt a ruling. */ }
  }

  async function requestGrade(client, payload, options = {}) {
    const start = Date.now();
    try {
      const result = await requestGradeWithRetries(client, payload, options);
      recordGradeMetric(client, payload, result, Date.now() - start);
      return result;
    } catch (error) {
      recordGradeMetric(client, payload, { code: error.code || 'PROVIDER_NETWORK' }, Date.now() - start);
      throw error;
    }
  }

  async function requestGradeWithRetries(client, payload, options) {
    const body = JSON.stringify(payload);
    const coaching = !!payload.coach_enabled;
    const deadline = Date.now() + (options.totalTimeoutMs ?? (coaching ? 75000 : 60000));
    let refreshSession = false;
    let refreshed = false;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const remaining = deadline - Date.now();
        if (remaining <= 0) throw gradingError('The grading request timed out.', 'GRADE_TIMEOUT');
        return await gradingAttempt(client, body,
          Math.min(remaining, options.attemptTimeoutMs ?? (coaching ? 55000 : 40000)), refreshSession);
      } catch (error) {
        refreshSession = false;
        if (error?.status === 401 && !refreshed && client?.auth?.refreshSession) {
          refreshSession = true;
          refreshed = true;
        } else if (!transientError(error)) {
          throw error;
        }
        if (attempt === 2) throw error;
        const delay = Math.max(error.retryAfterMs || 0, (options.retryDelayMs ?? 500) * (2 ** attempt) + Math.random() * 250);
        if (Date.now() + Math.max(delay, 4000) >= deadline) throw error;
        options.onRetry?.({ attempt: attempt + 2 });
        await waitForGradingRetry(delay);
      }
    }
  }

  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('online', () => flushGradeMetrics(window.supabaseClient));
    window.addEventListener('DOMContentLoaded', () => flushGradeMetrics(window.supabaseClient));
  }
  return Object.freeze({ authenticatedFetch, requestGrade, recordGradeMetric, flushGradeMetrics, gradeRecovery, csvCell, finiteNumber, safeWikipediaUrl });
});
