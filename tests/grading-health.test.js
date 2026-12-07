const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');
const { requestGrade } = require('../lib/client-security');

test('pending is a valid terminal response and is never retried as malformed JSON', async t => {
  let calls = 0;
  t.mock.method(global, 'fetch', async () => {
    calls++;
    return Response.json({ status: 'pending', correct: null, source: 'fallback', fallback_code: 'PROVIDER_TIMEOUT' });
  });
  const client = { auth: { getSession: async () => ({ data: { session: { access_token: 'test' } } }) } };
  const result = await requestGrade(client, {});
  assert.equal(calls, 1);
  assert.equal(result.correct, null);
});

test('operational metrics survive a temporary failure and exclude submitted text', async () => {
  const memory = new Map();
  const sessionStorage = { getItem: key => memory.get(key), setItem: (key, value) => memory.set(key, value) };
  const sandbox = { sessionStorage, crypto: webcrypto };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../lib/client-security.js'), 'utf8'), sandbox);
  const batches = [];
  const client = { rpc: async (_, { p_events }) => {
    batches.push(p_events);
    return { error: batches.length === 1 ? { message: 'offline' } : null };
  } };
  const api = sandbox.IHBBSecurity;
  api.recordGradeMetric(client, { mode: 'livebee', answer: 'private answer' },
    { code: 'PROVIDER_TIMEOUT', reason: 'free text' }, 1500);
  await new Promise(resolve => setImmediate(resolve));
  await api.flushGradeMetrics(client);
  assert.equal(batches.length, 2);
  assert.equal(batches[0][0].id, batches[1][0].id);
  assert.deepEqual(Object.keys(batches[0][0]).sort(), ['id','time','operation','source','code','elapsed_ms','mode'].sort());
  assert.equal(batches[1][0].code, 'PROVIDER_TIMEOUT');
  assert.equal(batches[1][0].mode, 'livebee');
  assert.equal(memory.get('ihbb_grading_health_v1'), '[]');
});
