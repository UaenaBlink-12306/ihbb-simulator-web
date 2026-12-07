'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const judge = require('../lib/answer-judge');

const source = fs.readFileSync(path.join(__dirname, '../app.js'), 'utf8');
const grading = source.slice(source.indexOf('const gradeRequests ='), source.indexOf('// Hook up UI for manual submit'));
function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return {promise, resolve};
}
function practice(answer, requestGrade) {
  const store = new Map(), elements = new Map();
  const element = () => ({
    style:{}, dataset:{}, children:[], classList:{contains: () => false},
    append(...kids) { this.children.push(...kids); }, replaceChildren() { this.children = []; },
    addEventListener() {}
  });
  function $(key) {
    if (!elements.has(key)) elements.set(key, element());
    if (key === 'view-practice') elements.get(key).classList.contains = v => v === 'active';
    return elements.get(key);
  }
  $('user-answer').value = answer;
  const calls = {finished:[], wrong:0, coaching:[], metrics:0};
  const ctx = {
    $, window:{supabaseClient:{}}, document:{createElement: element, createTextNode: value => ({value})},
    IHBBAnswerJudge:judge, IHBBSecurity:{gradeRecovery: () => 'Try grading again.', requestGrade, recordGradeMetric: () => { calls.metrics++; }},
    StorageScopeUserId:'learner', scopedStorageKey: key => key + '_' + ctx.StorageScopeUserId, localStorageKeys:() => [...store.keys()],
    localStorage:{setItem:(k,v) => store.set(k,v), removeItem:k => store.delete(k)},
    KEY_SESS:'history', safeReadJson:(k, fallback) => store.has(k) ? JSON.parse(store.get(k)) : fallback,
    setJsonSafe:(key, val) => store.set(key, JSON.stringify(val)), syncSessionRecord() {},
    App:{i:0, curItem:{id:'q', question:'Who?', answer:'Karl Dönitz (be lenient on pronunciation)', meta:{}},
      sessionId:'s', phase:'typing', resultsCorrect:[], submittedAnswers:[], sessionBuzzTimes:[], attemptDetails:[]},
    AssignmentSessionActive:false, Settings:{}, uid: () => 'x', isWrongBankPracticeEnabled: () => false,
    playFeedbackCue() {}, saveAssignmentProgress() {}, updateHeader() {}, clearCoachCard() {},
    speakOnce(){}, curVoice(){}, rate(){}, finishMark: correct => calls.finished.push(correct),
    CoachChat:{}, buildFocusTitle: () => 'Recent miss', maybeAutoOpenCoachChat() {},
    srsAddWrong: () => {calls.wrong++;}, fallbackCoachForItem:() => ({study_focus:{}}),
    upsertCoachLocal: rec => calls.coaching.push(rec), syncCoachAttempt() {}, renderCoachCard(){},
    isExplicitNoAttemptAnswer: () => false, getCoachLocal: () => calls.coaching,
    normalizeCoach: coach => coach, setTimeout, clearTimeout
  };
  vm.createContext(ctx); vm.runInContext(grading, ctx);
  return {ctx, calls, store};
}

test('accepts a conclusive answer without contacting the provider', async () => {
  const {ctx,calls} = practice('Karl Dönitz', () => assert.fail('unexpected AI call'));
  await ctx.submitAnswer(false);
  assert.deepEqual(ctx.App.resultsCorrect, [true]);
  assert.equal(ctx.App.correct, 1);
  assert.equal(ctx.getPendingGradeAttempts().length, 0);
  assert.equal(calls.metrics, 1);
});

test('queues an unresolved answer before the first network wait; a retry updates the original session', async () => {
  const network = deferred(), payloads = [];
  const {ctx,calls,store} = practice('Admiral Doenitz', (_sb,payload) => {
    payloads.push(payload);
    return payloads.length === 1 ? network.promise : Promise.resolve({correct:true, reason:'Accepted equivalent.', source:'deepseek'});
  });
  const first = ctx.submitAnswer(false);
  assert.equal(ctx.App.phase, 'graded');
  assert.deepEqual(calls.finished, [null]);
  assert.equal(ctx.getPendingGradeAttempts()[0].user_answer, 'Admiral Doenitz');
  ctx.App.phase = 'done'; ctx.App.i++;
  network.resolve({correct:null, status:'pending',source:'fallback',fallback_code:'PROVIDER_TIMEOUT'});
  await first;
  assert.deepEqual(ctx.App.resultsCorrect,[null]); assert.equal(calls.wrong,0);
  store.set('history', JSON.stringify([{sid:'s',items:['q'],results:[null],meta:[ctx.App.attemptDetails[0]],total:0,correct:0}]));
  ctx.StorageScopeUserId = 'other';
  assert.equal(ctx.getPendingGradeAttempts().length, 0);
  ctx.StorageScopeUserId = 'learner';
  await ctx.retryPendingGrade('att_x');
  assert.equal(payloads[1].client_attempt_id, payloads[0].client_attempt_id);
  const history = JSON.parse(store.get('history'))[0];
  assert.deepEqual(history.results,[true]); assert.equal(history.total,1); assert.equal(history.acc,100);
  assert.equal(ctx.getPendingGradeAttempts().length,0);
  assert.deepEqual(calls.finished,[null]);
});

test('a slow lesson cannot delay Next or overwrite the next question', async () => {
  const lesson = deferred();
  const {ctx,calls} = practice('an unrelated person', (_sb,payload) =>
    payload.coach_only ? lesson.promise : Promise.resolve({correct:false,reason:'Different person.',source:'deepseek'}));
  await ctx.submitAnswer(false);
  assert.deepEqual(calls.finished,[null,false]); assert.equal(calls.wrong,1);
  ctx.App.i++; ctx.App.phase='typing';
  lesson.resolve({source:'deepseek',coach:{study_focus:{}}});
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(ctx.App.phase,'typing');
  assert.deepEqual(calls.finished,[null,false]);
});

test('legacy service fallback misses and non-retryable auth errors remain pending', async () => {
  for (const provider of [async () => ({correct:false, source:'fallback'}), async () => { throw Object.assign(new Error(), {code:'AUTH_REQUIRED'}); }]) {
    const {ctx,calls} = practice('alternate wording', provider);
    await ctx.submitAnswer(false);
    assert.deepEqual(ctx.App.resultsCorrect,[null]);
    assert.equal(calls.wrong,0);
    assert.equal(ctx.getPendingGradeAttempts()[0].index,0);
  }
});

test('a recovered solo ruling remains in history if the original tab closed before session completion', async () => {
  let available = false;
  const {ctx,store} = practice('alternate wording', async () => available
    ? {correct:true, reason:'Accepted equivalent.', source:'deepseek'}
    : {correct:null, status:'pending', fallback_code:'PROVIDER_TIMEOUT'});
  await ctx.submitAnswer();
  ctx.App.sessionId = null;
  ctx.App.phase = 'idle';
  available = true;
  await ctx.retryPendingGrade('att_x');
  const recovered = JSON.parse(store.get('history'))[0];
  assert.equal(recovered.meta[0].user_answer,'alternate wording');
  assert.equal(recovered.correct,1);
  assert.equal(ctx.getPendingGradeAttempts().length,0);
});

test('solo self-ruling survives a late opposite provider verdict and a repeated click', async () => {
  for (const manual of [true,false]) {
    const network = deferred();
    const {ctx,calls} = practice('alternate wording', () => network.promise);
    const first = ctx.submitAnswer();
    ctx.resolveSoloPendingGrade('att_x',manual);
    ctx.resolveSoloPendingGrade('att_x',!manual);
    network.resolve({correct:!manual, reason:'Late response.', source:'deepseek'});
    await first;
    assert.deepEqual(ctx.App.resultsCorrect,[manual]);
    assert.equal(ctx.App.correct,Number(manual));
    assert.equal(calls.wrong,Number(!manual));
    assert.equal(ctx.getPendingGradeAttempts().length,0);
    assert.match(ctx.App.attemptDetails[0].reason,/solo practice/);
  }
});

test('homework attempts and practice retries of homework cannot self-rule', async () => {
  for (const retryMode of ['first','missed']) {
    const network = deferred();
    const {ctx,calls} = practice('alternate wording', () => network.promise);
    ctx.AssignmentSessionActive = true;
    ctx.ActiveAssignmentLaunch = {retryMode};
    ctx.ASSIGNMENT_ID = 'assignment';
    const started = ctx.submitAnswer();
    ctx.resolveSoloPendingGrade('att_x',true);
    assert.deepEqual(ctx.App.resultsCorrect,[null]);
    network.resolve({correct:null,status:'pending',fallback_code:'PROVIDER_TIMEOUT'});
    await started;
    assert.equal(calls.wrong,0);
    assert.equal(ctx.getPendingGradeAttempts().length,1);
  }
});
