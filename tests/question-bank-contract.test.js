const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const ITEM_KEYS = ['aliases', 'answer', 'id', 'meta', 'question'];
const META_KEYS = ['category', 'era', 'source'];
const ERAS = new Set(['', '01', '02', '03', '04', '05', '06', '07']);

function loadJson(name) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, name), 'utf8'));
}

function canonicalQuestion(value) {
  return String(value || '')
    .normalize('NFKD')
    .toLocaleLowerCase('en-US')
    .replace(/[^\p{L}\p{N}]+/gu, '');
}

function validateQuestionSet(payload, label) {
  assert.deepEqual(Object.keys(payload).filter(key => key !== 'bowlThirdQuarterGroups').sort(), ['categories', 'id', 'items', 'name'], `${label} root schema`);
  assert.ok(Array.isArray(payload.categories) && payload.categories.length > 0, `${label} categories`);
  assert.ok(Array.isArray(payload.items) && payload.items.length > 0, `${label} items`);
  const categories = new Set(payload.categories);
  const ids = new Set();
  const questions = new Set();
  payload.items.forEach((item, index) => {
    assert.deepEqual(Object.keys(item).sort(), ITEM_KEYS, `${label} item ${index} schema`);
    assert.deepEqual(Object.keys(item.meta || {}).sort(), META_KEYS, `${label} item ${index} meta schema`);
    assert.equal(typeof item.id, 'string', `${label} item ${index} id`);
    assert.ok(item.id.trim(), `${label} item ${index} non-empty id`);
    assert.equal(typeof item.question, 'string', `${label} item ${index} question`);
    assert.ok(canonicalQuestion(item.question), `${label} item ${index} usable question`);
    assert.equal(typeof item.answer, 'string', `${label} item ${index} answer`);
    assert.ok(item.answer.trim(), `${label} item ${index} usable answer`);
    assert.ok(Array.isArray(item.aliases), `${label} item ${index} aliases`);
    assert.ok(categories.has(item.meta.category), `${label} item ${index} category`);
    assert.ok(ERAS.has(item.meta.era), `${label} item ${index} era`);
    assert.equal(item.meta.source, 'original', `${label} item ${index} source`);
    assert.ok(!ids.has(item.id), `${label} duplicate id ${item.id}`);
    ids.add(item.id);
    const questionKey = canonicalQuestion(item.question);
    assert.ok(!questions.has(questionKey), `${label} repeated question at item ${index}`);
    questions.add(questionKey);
  });
  return questions;
}

test('new and merged question banks keep the exact app schema without repeats', () => {
  const mergedQuestions = validateQuestionSet(loadJson('questions.json'), 'questions.json');
  const newQuestions = validateQuestionSet(loadJson('new_questions.json'), 'new_questions.json');
  newQuestions.forEach((question) => {
    assert.ok(mergedQuestions.has(question), 'every new question is present in the merged bank');
  });
});

test('the built-in bank still loads automatically and large libraries are paginated', () => {
  const app = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const index = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(app, /fetch\('\.\/questions\.json', \{ cache: 'no-cache' \}\)/);
  assert.match(app, /const LIBRARY_PAGE_SIZE = 100;/);
  assert.match(app, /matchingEntries\.slice\(pageStart, pageStart \+ LIBRARY_PAGE_SIZE\)/);
  assert.match(index, /id="lib-pagination"/);
  assert.match(index, /id="lib-page-prev"/);
  assert.match(index, /id="lib-page-next"/);
});

test('dashboard Library shortcuts choose browsing without overriding explicit session routes', () => {
  const destinations = ['student.html', 'teacher.html'].map(file => {
    const html = fs.readFileSync(path.join(ROOT, file), 'utf8');
    const match = html.match(/<a href="([^"]+)"[^>]*>Question Library<\/a>/);
    assert.ok(match, `${file} has a native Library link`);
    return match[1].replaceAll('&amp;', '&');
  });
  assert.deepEqual(destinations, Array(2).fill('index.html?drill=1&view=library'));
  const app = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const routeSetup = app.slice(app.indexOf('const URL_PARAMS ='), app.indexOf('const browsedSetStartButtons ='));
  const chooseLibrary = query => require('node:vm').runInNewContext(
    routeSetup + '\nOPEN_LIBRARY_ON_LOAD;', { URLSearchParams, window: { location: { search: query } } }
  );
  assert.equal(chooseLibrary(new URL(destinations[0], 'https://example.test').search), true);
  for (const query of [
    '?drill=1', '?drill=1&view=review', '?drill=1&view=library&assignment=fixture',
    '?drill=1&view=library&setId=fixture', '?drill=1&view=library&remediation=1'
  ]) assert.equal(chooseLibrary(query), false, query);
});

test('Library reader starts with clues and keeps answer details behind the reveal control', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const app = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert.match(html, /<dialog id="lib-reader"[^>]+aria-labelledby="lib-reader-title"/);
  assert.match(html, /id="lib-reader-answer" hidden/);
  assert.match(html, /id="lib-answer-reference" type="checkbox">/);
  const marker = app.indexOf('if (!reference) {', app.indexOf('function renderLibraryTable()'));
  const clueRows = app.slice(marker, app.indexOf('return;', marker));
  assert.match(clueRows, /it\.question/);
  assert.match(clueRows, /mobileRecordCard/);
  assert.doesNotMatch(clueRows, /it\.answer|it\.aliases|meta\?\.source|group\.topic/);
  assert.match(app, /: libraryMatchingEntries\(\);\s+const position = group \? groupReaderPosition[^\n]+ : entries\.findIndex/);
  assert.match(app, /answer\.replaceChildren\(\);\s+answer\.hidden = true;/);
  assert.match(app, /\['Answer', it\.answer[^\n]+\['Aliases', aliases\][^\n]+\['Packet', packets\]/);
});

test('category reader opens the exact ordered pack even when a question belongs to two packs', () => {
  const app = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const source = app.slice(app.indexOf('function groupReaderKey('), app.indexOf('function renderLibraryReader(')) + app.slice(app.indexOf('function openLibraryReader('), app.indexOf('function moveLibraryReader('));
  const IHBBBowlTopics = require('../bowl-topics.js');
  const a = { id: 'a' }, b = { id: 'b' }, c = { id: 'c' };
  const one = { id: 'one', prompt: 'First prompt', questionIds: ['a', 'b'] };
  const two = { id: 'two', prompt: 'Second prompt', questionIds: ['b', 'c', 'a'] };
  const set = { id: 'bank', items: [a, b, c], bowlThirdQuarterGroups: [one, two] };
  const dialog = { showModal() { this.open = true; } };
  const values = new Map();
  const context = {
    StorageScopeReady: true, StorageScopeUserId: 'first',
    scopedStorageKey: key => key + ':' + context.StorageScopeUserId,
    safeReadJson: key => { try { return JSON.parse(values.get(key)); } catch { return null; } },
    localStorage: { setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) },
    $: () => dialog, getActiveSet: () => set, IHBBBowlTopics,
    libraryMatchingEntries: () => [{ it: a, idx: 0 }],
    renderLibraryReader: () => {}
  };
  require('node:vm').runInNewContext(source + ';this.openReader = openLibraryReader; this.save = saveGroupReaderPosition;', context);
  context.openReader({ dataset: { readerGroup: 'two' } });
  assert.equal(context.LibraryReader.group, two);
  assert.equal(context.LibraryReader.groups.length, 1);
  assert.equal(context.LibraryReader.entries.map(({ it }) => it.id).join(','), 'b,c,a');
  assert.equal(context.LibraryReader.position, 0);
  assert.equal(dialog.open, true);
  const reopen = (group = 'two') => {
    dialog.open = false;
    context.openReader({ dataset: { readerGroup: group } });
    return context.LibraryReader.position;
  };
  context.LibraryReader.position = 2;
  context.save(context.LibraryReader);
  assert.equal(reopen('one'), 0, 'same question in another pack has no bookmark');
  assert.equal(reopen(), 2);
  context.StorageScopeUserId = 'second';
  assert.equal(reopen(), 0);
  context.StorageScopeUserId = 'first';
  assert.equal(reopen(), 2);
  b.question = 'Edited clue';
  assert.equal(reopen(), 0, 'edited pack invalidates the old position');
  context.LibraryReader.position = 1;
  context.save(context.LibraryReader);
  assert.equal(reopen(), 1);
  context.LibraryReader.position = 0;
  context.save(context.LibraryReader);
  assert.equal(reopen(), 0);
});

test('last Setup drill uses scoped storage and validates before touching the active set', () => {
  const app = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const source = app.slice(app.indexOf('function lastSetupDrillKey()'), app.indexOf("for (const id of ['startSession', 'startSessionMobile'"));
  const vm = require('node:vm');
  const log = [];
  const saved = new Map();
  const node = { options: [], value: '' };
  let user = 'one';
  const state = {
    BASE_KEY_LAST_DRILL: 'last', StorageScopeReady: true, ASSIGNMENT_ID: '', BROWSED_SET_ID: '',
    AssignmentSessionActive: false, App: { size: 20, filters: { cats: ['Europe'], src: 'original' } },
    Library: { sets: [{ id: 'current' }, { id: 'wanted' }], activeSetId: 'current' },
    Settings: { captions: true, rate: 1.2 },
    scopedStorageKey: key => key + '_' + user,
    clamp: (n, min, max) => Math.max(min, Math.min(max, n)),
    rate: () => 1.2, localStorage: { setItem: (k, v) => saved.set(k, v) },
    safeReadJson: key => JSON.parse(saved.get(key) || 'null'),
    toast: msg => log.push(msg), $: () => node, buildFilteredPoolFromSet: (set, filters) => set && filters.cats.length ? [{}] : [],
    applyPreset: options => log.push(options), renderLibrarySelectors: () => {}, renderSourceChips: () => {},
    saveLibrarySafe: () => {}, startSession: () => log.push('started')
  };
  const run = expr => vm.runInContext(expr, ctx);
  const ctx = vm.createContext(state);
  run(source);
  run("saveLastSetupDrill('wanted')");
  user = 'two';
  run('startLastSetupDrill()');
  assert.match(log.pop(), /Start a regular drill/);
  assert.equal(state.Library.activeSetId, 'current');
  user = 'one';
  run('startLastSetupDrill()');
  assert.equal(state.Library.activeSetId, 'wanted');
  assert.equal(log.pop(), 'started');
  const options = log.pop();
  assert.equal(options.filters.cats[0], 'Europe');
  assert.equal(options.filters.src, 'original');
  assert.equal(options.size, 20);
  assert.equal(options.captions, true);
  assert.equal(options.rate, 1.2);
  state.Library.activeSetId = 'current';
  state.Library.sets = [{ id: 'current' }];
  run('startLastSetupDrill()');
  assert.match(log.pop(), /no available questions/);
  assert.equal(state.Library.activeSetId, 'current');
});

test('bulk review clearing requires explicit confirmation and preserves progress on cancel', () => {
  const source = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const handlers = {};
  const calls = [];
  let approved = false;
  let records = [{ sid: 'one' }, { sid: 'two' }];
  const notebook = { one: { box: 3 }, two: { box: 1 } };
  const state = {
    $: id => ({ addEventListener: (_, callback) => { handlers[id] = callback; } }),
    getSRS: () => notebook, safeReadJson: () => records, KEY_SESS: 'scoped-history',
    confirm: message => { calls.push(message); return approved; },
    setSRS: value => { assert.equal(Object.keys(value).length, 0); calls.push('clear notebook'); },
    syncWrongIdsClearAll: () => calls.push('sync clear'),
    localStorage: { removeItem: key => calls.push('remove ' + key) },
    renderWrongBank: () => calls.push('render notebook'),
    updateSetupOverview: () => calls.push('setup'),
    renderHistory: () => calls.push('render history'),
    drawCharts: () => calls.push('charts'),
    playFeedbackCue: () => {}, toast: message => calls.push(message)
  };
  for (const [id, next] of [
    ['btn-clear-wrong', 'btn-review-misses'],
    ['btn-clear-history', 'coach-refresh']
  ]) {
    require('node:vm').runInNewContext(source.slice(source.indexOf("$('" + id + "')?.addEventListener"), source.indexOf("$('" + next + "')?.addEventListener")), state);
  }
  handlers['btn-clear-wrong']();
  assert.equal(calls.length, 1);
  assert.match(calls.pop(), /2 tracked.*synced questions.*cannot be undone/);
  handlers['btn-clear-history']();
  assert.equal(calls.length, 1);
  assert.match(calls.pop(), /2 saved sessions.*Synced history is not deleted/);
  approved = true;
  handlers['btn-clear-wrong']();
  assert.deepEqual(calls.slice(1), ['clear notebook', 'sync clear', 'render notebook', 'setup', 'Mistake Notebook cleared']);
  calls.length = 0;
  handlers['btn-clear-history']();
  assert.deepEqual(calls.slice(1), ['remove scoped-history', 'render history', 'charts', 'Local history cleared']);
  calls.length = 0;
  records = [];
  handlers['btn-clear-history']();
  assert.deepEqual(calls, ['No local history to clear']);
});

test('past practice review shows original snapshots, pages results, and keeps assignment answers out', () => {
  const source = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const els = Object.fromEntries(['dialog','list','status','prev','next','close'].map(name => {
    assert.match(html, new RegExp('id="history-details-' + name + '"'));
    return ['history-details-' + name, {}];
  }));
  const dialog = els['history-details-dialog'];
  dialog.showModal = function () { this.open = true; };
  dialog.close = function () { this.open = false; this.onclose?.(); };
  const list = els['history-details-list'];
  const status = els['history-details-status'];
  const next = els['history-details-next'];
  const prev = els['history-details-prev'];
  const notes = [];
  const state = {
    $: id => els[id], KEY_SESS: 'account-one', fmtDate: () => 'December 27',
    ASSIGNMENT_ID: '', ActiveAssignmentLaunch: null, AssignmentSessionActive: false,
    toast: msg => notes.push(msg)
  };
  const vm = require('node:vm');
  const esc = source.slice(source.indexOf('function escHtml('), source.indexOf('function isAcceptedDespiteTypo('));
  const guard = source.slice(source.indexOf('function isAssignmentReview('), source.indexOf('function getSessionReviewRetry('));
  const body = source.slice(source.indexOf('function getHistoryDetails('), source.indexOf('function renderHistory('));
  vm.runInNewContext(esc + guard + body, state);
  const record = {total: 22, items: Array.from({length: 22}, (_, i) => 'q'+i),
    results: Array.from({length: 22}, (_, i) => i !== 0),
    meta: Array.from({length: 22}, (_, i) => ({
      activity_type: 'practice', question_text: 'Original clue ' + (i+1),
      expected_answer: '<saved> ' + (i+1), user_answer: i === 0 ? '<script>bad</script>' : ''
    }))};
  state.openHistoryDetails(record, 'account-one');
  assert.equal(dialog.open, true);
  assert.match(status.textContent, /22 of 22.*Showing 1–20/);
  assert.match(list.innerHTML, /Question 1 · Missed/);
  assert.match(list.innerHTML, /Original clue 1<\/p>/);
  assert.match(list.innerHTML, /&lt;saved&gt; 1/);
  assert.match(list.innerHTML, /&lt;script&gt;bad&lt;\/script&gt;/);
  assert.doesNotMatch(list.innerHTML, /<script>|Original clue 21<\/p>/);
  assert.equal(prev.disabled, true);
  next.onclick();
  assert.match(status.textContent, /Showing 21–22/);
  assert.match(list.innerHTML, /Question 21 · Correct/);
  assert.equal(next.disabled, true);
  prev.onclick();
  assert.match(status.textContent, /Showing 1–20/);
  els['history-details-close'].onclick();
  assert.equal(dialog.open, false);
  assert.equal(list.innerHTML, '');
  // Partial legacy responses cannot safely be attributed to specific questions.
  delete record.meta[20].user_answer;
  delete record.meta[20].expected_answer;
  state.openHistoryDetails(record, 'account-one');
  assert.match(status.textContent, /21 of 22.*not fully recorded/);
  assert.doesNotMatch(list.innerHTML, /Your answer:/);
  next.onclick();
  assert.match(list.innerHTML, /Answer was not saved/);
  dialog.close();
  state.openHistoryDetails(record, 'account-two');
  assert.equal(dialog.open, false);
  record.meta[1].activity_type = 'homework';
  state.openHistoryDetails(record, 'account-one');
  assert.equal(dialog.open, false);
  assert.match(notes.pop(), /student dashboard/);
  record.meta[1].activity_type = 'practice';
  state.AssignmentSessionActive = true;
  state.openHistoryDetails(record, 'account-one');
  assert.equal(dialog.open, false);
  state.AssignmentSessionActive = false;
  state.openHistoryDetails({total: 2}, 'account-one');
  assert.match(status.textContent, /0 of 2/);
  assert.match(list.innerHTML, /No individual question details/);
  assert.equal(next.disabled, true);
});

test('mistake notebook search matches saved clue, canonical answer and all aliases', () => {
  const source = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const script = source.slice(source.indexOf('function filterWrongBankRows('), source.indexOf('function reviewMissedNow('));
  const vm = require('node:vm');
  const library = new Map([['one', { question: 'Crossed the Alps with elephants', answer: 'Hannibal', aliases: ['Hannibal Barca', 'Barca'] }]]);
  const records = [
    {id: 'one', rec: {answer: '', q: '', aliases: ['Hannibal the Carthaginian'], box: 2}, item:null},
    {id: 'two', rec: {answer: 'Carthage', q: 'Founded by Dido', aliases: ['Qart Hadasht'], box:1}, item:null}
  ];
  class Element {
    constructor(tag) { this.tag = tag; this.children = []; this.style = {}; this.dataset = {}; this.textContent = ''; }
    appendChild(node) { this.children.push(node); }
    append(...nodes) { nodes.forEach(node => this.appendChild(node)); }
    set innerHTML(value) { this.html = value; this.children = []; }
    get innerHTML() { return this.html; }
    querySelectorAll() { return []; }
  }
  const ids = ['wrong-search','wrong-search-clear','wrong-search-status','wrong-count','due-today','wrong-mobile-list'];
  const elements = Object.fromEntries(ids.map(id => [id, new Element('div')]));
  const input = elements['wrong-search'];
  const table = new Element('tbody');
  let current = records;
  let mobile;
  const state = {
    $: id => elements[id], wrongRecords: () => current, srsDueList: () => ['two'],
    libraryItemsById: () => library, refreshMistakeNotebookOptions: () => {},
    document: { createElement: tag => new Element(tag), querySelector: () => table },
    mobileRecordCard: data => data, renderMobileRecordList: (...args) => { mobile = args; },
    renderCoachChatChrome: () => {}, escHtml: value => String(value).replace(/</g,'&lt;')
  };
  vm.runInNewContext(script, state);
  for (const [query, expected] of [
    ['  ALPS  ', 'one'], ['HANNIBAL','one'], ['the carthaginian','one'], ['qart hadasht','two'], ['Dido','two'], ['ＢＡＲＣＡ','one']
  ]) {
    input.value = query;
    state.renderWrongBank();
    assert.equal(table.children.length, 1);
    assert.match(elements['wrong-search-status'].textContent, /Showing 1 of 2/);
    assert.equal(elements['wrong-count'].textContent, '2');
    assert.equal(elements['due-today'].textContent, '1');
    assert.equal(elements['wrong-search-clear'].disabled, false);
    assert.match(mobile[1][0].actionHtml, new RegExp('data-del="' + expected + '"'));
    assert.match(mobile[1][0].actionHtml, /Question clue/);
    assert.equal(table.children[0].children[0].children[0].tag, 'details');
  }
  input.value = 'nonexistent';
  state.renderWrongBank();
  assert.match(elements['wrong-search-status'].textContent, /Showing 0 of 2/);
  assert.match(table.children[0].children[0].textContent, /No matching mistakes.*clear your search/);
  assert.equal(mobile[2], 'No matching mistakes');
  input.value = '';
  state.renderWrongBank();
  assert.equal(table.children.length, 2);
  assert.equal(elements['wrong-search-clear'].disabled, true);
  current = [];
  state.renderWrongBank();
  assert.match(table.children[0].children[0].textContent, /Mistake Notebook is empty/);
  assert.equal(mobile[2], 'Mistake Notebook is empty');
});

test('due review launches only available due cards in due order and preserves Setup choices', () => {
  const vm = require('node:vm');
  const source = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const part = (a,b) => source.slice(source.indexOf(a), source.indexOf(b,source.indexOf(a)));
  const now = Date.now();
  let records = {
    future: { q:'Future question', answer:'Future', dueAt:now+86400000, box:2 },
    recent: { q:'Due second', answer:'Second', dueAt:now-5000, box:2 },
    missing: { dueAt:now-8000, box:1 },
    oldest: { dueAt:now-9000, box:1 },
    placeholder: { q:'(Question audio only)', answer:'(answer)', dueAt:now-10000, box:1 }
  };
  const messages = [];
  let launches = 0;
  let marks = 0;
  const noop = () => {};
  const status = {textContent:''};
  const bank = { id:'set1', name:'Original set', savedSetId:'saved', items:[{id:'oldest',question:'From another set',answer:'Oldest',aliases:['Old'],meta:{category:'Asia'}}] };
  const context = {
    App:{size:1,mode:'random',filters:{cat:'Europe',bowlTopic:'unrelated'},sessionOverrideItems:[{id:'stale'}],sessionOverrideBowlTopic:{title:'Stale'}},
    Library:{activeSetId:'set1',sets:[bank]}, ASSIGNMENT_ID:'', ActiveAssignmentLaunch:null, AssignmentSessionActive:false, BROWSED_SET_ID:'',
    Settings:{autoAdvance:false}, performance:{now:()=>0},
    getSRS:()=>records, setSRS:value=>{records=value;marks++;}, getActiveSet:()=>bank, isWrongBankPracticeEnabled:()=>false,
    wrongRecords:()=>Object.entries(records), toast:msg=>messages.push(msg), $:id=>id==='due-practice-status'?status:null,
    clearCoachCard:noop, unlockPracticeAfterGrade:noop, syncStudyLaterButton:noop, clearInterval:noop,
    buildFilteredPoolFromSet:()=>{throw Error('Due queue must not use Setup filters');},
    buildPool:()=>{context.App.pool=[{id:'normal'}];}, sampleIndices:()=>[0], getSelectedBowlTopic:()=>null,
    renderPracticeBowlTopic:noop, saveAssignmentProgress:noop, updateHeader:noop, navSet:noop, SHOW:noop, playFeedbackCue:noop,
    schedulePracticeViewportFit:noop, nextQuestion:()=>launches++, setPracticeButtons:noop,
    saveLastSetupDrill:()=>{throw Error('Due launch must not change saved setup');}
  };
  vm.runInNewContext(part('function libraryItemsById','function buildMistakeNotebookSet') +
    part('const BOX_DELAY =','async function nextQuestion') +
    part('function finishMark','function finishSession') +
    part('function practiceDueNow','function reviewMissedNow'), context);
  context.practiceDueNow();
  assert.equal(launches,1);
  assert.deepEqual(Array.from(context.App.pool,q=>q.id),['oldest','recent']);
  assert.deepEqual(Array.from(context.App.order),[0,1]);
  assert.equal(context.App.pool[0].question,'From another set');
  assert.equal(context.App.sessionSetId,'');
  assert.equal(context.App.sessionSetTitle,'Mistake Notebook — due review');
  assert.equal(context.App.sessionBowlTopic,null);
  assert.equal(context.App.sessionDueNotebook,true);
  assert.equal(context.App.sessionReviewRetry,false);
  assert.equal(context.App.sessionOverrideItems,null);
  assert.equal(context.App.size,1);
  assert.equal(context.App.filters.cat,'Europe');
  assert.equal(context.Library.activeSetId,'set1');
  assert.match(status.textContent,/skipped 2/);

  // Correct due review schedules the next repetition even without changing Setup mode.
  context.App.curItem=context.App.pool[0];
  context.finishMark(true);
  assert.equal(records.oldest.box,2);
  assert.ok(records.oldest.dueAt>now);
  assert.equal(marks,1);
  // An incorrect due answer is recorded by srsAddWrong before finishMark.
  context.App.curItem=context.App.pool[1]; context.finishMark(false);
  assert.equal(marks,1,'do not double-count the lapse');
  assert.equal(records.future.box,2);

  context.ASSIGNMENT_ID='protected';
  context.practiceDueNow();
  assert.equal(launches,1);
  assert.match(status.textContent,/outside the assignment/);
  context.ASSIGNMENT_ID='';
  records={future:records.future};
  const priorSessionId=context.App.sessionId;
  context.practiceDueNow();
  assert.equal(launches,1);
  assert.equal(context.App.sessionId,priorSessionId);
  assert.match(status.textContent,/No questions due now/);
  records={missing:{dueAt:now-1}};
  context.practiceDueNow();
  assert.equal(launches,1);
  assert.match(status.textContent,/Due questions are unavailable/);
  records={}; context.practiceDueNow();
  assert.match(status.textContent,/Mistake Notebook empty/);

  // Subsequent ordinary and history practice must not inherit due-session marking.
  context.startSession();
  assert.equal(context.App.sessionDueNotebook,false);
  context.startSession({reviewItems:[{id:'oldest'}]});
  assert.equal(context.App.sessionDueNotebook,false);
  assert.equal(context.App.sessionReviewRetry,true);
  assert.equal(launches,3);
  assert.match(source,/\$\('btn-practice-due'\)\?\.addEventListener\('click', practiceDueNow\)/);
  assert.match(source,/case 'practice_due_now':[\s\S]*?practiceDueNow\(\);[\s\S]*?case 'review_last_misses':[\s\S]*?reviewMissedNow\(\);/);
});

test('Library page jump navigates filtered questions and third-quarter sets without changing filters', () => {
  const vm = require('node:vm');
  const source = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const part=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
  class Element {
    constructor(){this.value='';this.checked=false;this.dataset={};this.children=[];this.attrs={};this.textContent='';}
    set innerHTML(value){this.html=value;this.children=[];}
    get innerHTML(){return this.html||'';}
    appendChild(el){this.children.push(el);}
    replaceChildren(){this.children=[];}
    querySelectorAll(){return [];}
    setAttribute(key,value){this.attrs[key]=value;}
    removeAttribute(key){delete this.attrs[key];}
    addEventListener(key,fn){this[key]=fn;}
    scrollIntoView(){this.scrolled=true;}
    focus(){this.focused=true;}
  }
  const ids = new Map();
  const $=id=>{if(!ids.has(id))ids.set(id,new Element());return ids.get(id);};
  const tbody=new Element();
  const items=Array.from({length:265},(_,i)=>({id:'q'+i,question:'Clue '+i,answer:'Answer '+i,aliases:[],
    meta:{category:i<250?'Asia':'Europe',era:'01',source:'fixture'}}));
  const groups=Array.from({length:25},(_,i)=>({id:'g'+i,topic:'Topic '+String(i).padStart(2,'0'),prompt:'',packet:'Fixture',questionIds:['q'+i]}));
  const set={id:'fixture',items,bowlThirdQuarterGroups:groups};
  let mobile=[];
  const context={$,IHBBBowlTopics:require('../bowl-topics.js'),getActiveSet:()=>set,STUDY_LATER_SET_ID:'later',
    document:{createElement:()=>new Element(),querySelector:()=>tbody,addEventListener(){}},
    escHtml:String,getEraName:v=>v,isQuestionInStudyLaterSet:()=>false,groupReaderLabel:()=> 'Read this set',
    mobileRecordCard:v=>v,renderMobileRecordList:(id,cards)=>{mobile=cards;}};
  vm.runInNewContext(part('const LIBRARY_PAGE_SIZE =','// Launch from exactly the same') +
    part('function renderLibraryTable()','// Help overlay'),context);
  const submit=()=> $('lib-page-jump-form').submit({preventDefault(){}});
  $('lib-filter-cat').value='Asia';
  context.renderLibraryTable();
  assert.equal($('lib-top-pagination').hidden,false);
  assert.equal($('lib-page-jump').max,'3');
  assert.equal($('lib-top-prev').disabled,true);
  $('lib-page-jump').value='3';submit();
  assert.equal($('lib-page-status').textContent,'Page 3 of 3');
  assert.equal($('lib-top-page-status').textContent,'Page 3 of 3');
  assert.equal(tbody.children.length,50);
  assert.match(tbody.children[0].innerHTML,/Clue 200/);
  assert.equal(mobile[0].title,'Clue 200');
  assert.equal($('lib-filter-cat').value,'Asia');
  assert.equal($('lib-top-next').disabled,true);
  for(const invalid of ['','0','4','2.5','Infinity']){
    $('lib-page-jump').value=invalid;submit();
    assert.equal($('lib-page-status').textContent,'Page 3 of 3');
    assert.equal($('lib-page-jump').attrs['aria-invalid'],'true');
    assert.match($('lib-page-jump-error').textContent,/whole page number from 1 to 3/);
  }
  $('lib-top-prev').click();
  assert.equal($('lib-page-jump-error').textContent,'');
  assert.equal($('lib-page-jump').value,'2');
  $('lib-page-prev').click();
  assert.equal($('lib-top-page-status').textContent,'Page 1 of 3');
  assert.equal($('lib-pagination').scrolled,true);
  $('lib-search').value='Clue 1';$('lib-search').input();
  assert.equal($('lib-page-jump').value,'1');
  assert.equal($('lib-page-jump').max,'2');
  $('lib-search').value='no matching clue';$('lib-search').input();
  assert.equal($('lib-top-pagination').hidden,true);
  assert.equal($('lib-pagination').hidden,true);
  $('lib-search').value='';
  $('lib-third-quarter-only').checked=true;$('lib-third-quarter-only').change();
  assert.equal($('lib-top-pagination').hidden,false);
  assert.equal($('lib-page-jump').max,'3');
  $('lib-page-jump').value='3';submit();
  assert.match($('lib-bowl-sets').innerHTML,/Topic 24/);
  assert.doesNotMatch($('lib-bowl-sets').innerHTML,/Topic 00/);
  assert.equal($('lib-top-page-status').textContent,'Page 3 of 3');
  assert.equal($('lib-filter-cat').value,'Asia');
  assert.equal($('lib-third-quarter-only').checked,true);
  $('lib-bowl-topic').value='g0';$('lib-bowl-topic').change();
  assert.equal($('lib-top-pagination').hidden,true);
  assert.equal($('lib-page-jump').value,'1');
  assert.match(html, /<form id="lib-page-jump-form"[^>]*novalidate/);
  assert.match(html, /<label for="lib-page-jump"/);
});
