const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const review = require('../question-set-review');

const set = { id: 'set-one', questions: [
    { id: 'q1', question: 'First question', answer: 'First answer' },
    { id: 'q2', question: 'Second question', answer: 'Second answer', aliases: ['Other answer'] }
] };
const session = (rows = set.questions) => ({
    user_id: 'alice', total: rows.length, results: rows.map(() => false),
    meta: rows.map(row => ({ question_text: row.question, expected_answer: row.answer }))
});
const storage = data => ({ getItem: key => data[key] || null });

test('one full attempt unlocks review regardless of score or question order', () => {
    assert.equal(review.completed(set, session(), 'alice'), true);
    assert.equal(review.completed(set, session([...set.questions].reverse()), 'alice'), true);
    assert.equal(review.completed(set, session(), 'bob'), false);
    assert.equal(review.completed(set, session(), ''), false);
    assert.equal(review.completed(set, { ...session(), results: [true] }, 'alice'), false);
    assert.equal(review.completed(set, session(set.questions.slice(0, 1)), 'alice'), false);
    assert.equal(review.completed(set, { ...session(), results: [true, null] }, 'alice'), false);
});

test('changed content, duplicate mismatches, and another tagged set stay locked', () => {
    const changed = { ...set, questions: [set.questions[0], { ...set.questions[1], answer: 'New answer' }] };
    assert.equal(review.completed(changed, session(), 'alice'), false);
    assert.equal(review.completed(set, session([set.questions[0], set.questions[0]]), 'alice'), false);
    const tagged = session(); tagged.meta.forEach(row => { row.set_id = 'another-set'; });
    assert.equal(review.completed(set, tagged, 'alice'), false);
    tagged.meta.forEach(row => { row.set_id = set.id; });
    assert.equal(review.completed(set, tagged, 'alice'), true);
    assert.equal(review.completed({ id: 'empty', questions: [] }, session([]), 'alice'), false);
    assert.equal(review.completed(set, { ...session(), meta: [{ category: 'Europe' }, {}] }, 'alice'), false);
});

test('local completions use only the current account storage and survive a cloud failure', async () => {
    const local = storage({ ihbb_v2_sessions_bob: JSON.stringify([session()]) });
    const failing = { from() { throw Error('Offline'); } };
    assert.deepEqual([...((await review.loadCompletedSets(failing, 'alice', [set], local)).ids)], []);
    const own = storage({ ihbb_v2_sessions_alice: JSON.stringify([{ ...session(), user_id: undefined }]) });
    const result = await review.loadCompletedSets(failing, 'alice', [set], own);
    assert.deepEqual([...result.ids], ['set-one']);
    assert.equal(result.unavailable, false);
    const locked = await review.loadCompletedSets(failing, 'alice', [set], storage({}));
    assert.equal(locked.ids.size, 0);
    assert.equal(locked.unavailable, true);
});

test('cloud lookup is scoped to the student and finds completions beyond the first page', async () => {
    const queries = [];
    const cloud = { from(table) {
        const query = { table, filters: [], orders: [] }; queries.push(query);
        const builder = {
            select(columns) { query.columns = columns; return builder; },
            eq(...filter) { query.filters.push(filter); return builder; },
            order(...order) { query.orders.push(order); return builder; },
            range(start, end) {
                query.range = [start, end];
                return Promise.resolve({ data: start === 0 ? Array.from({ length: 200 }, () => session([])) : [session()], error: null });
            }
        };
        return builder;
    } };
    const result = await review.loadCompletedSets(cloud, 'alice', [set], { getItem() { throw Error('Storage blocked'); } });
    assert.deepEqual([...result.ids], ['set-one']);
    assert.equal(result.unavailable, false);
    assert.equal(queries.length, 2);
    assert.deepEqual(queries[1].range, [200, 399]);
    for (const query of queries) {
        assert.equal(query.table, 'user_drill_sessions');
        assert.deepEqual(query.filters, [['user_id', 'alice']]);
    }
});

test('question parsing accepts legacy q/a records without treating markup as HTML', () => {
    const rows = review.questions({ questions: JSON.stringify([{ q: '<img src=x>', a: '<script>alert(1)</script>' }]) });
    assert.equal(rows[0].question, '<img src=x>');
    assert.equal(rows[0].answer, '<script>alert(1)</script>');
    assert.equal(review.questions({ questions: 'invalid' }).length, 0);
    assert.equal(review.questions({ questions: [{ prompt: 'A year?', response: 0 }] })[0].answer, '0');
});

test('completion compares the same normalized text that Practice Hub actually records', () => {
    const original = { id: 'formatted', questions: [{ question: 'A question\n with   spacing?', answer: '"Answer" [accept Alias]' }] };
    const saved = session([{ question: 'A question with spacing?', answer: 'Answer' }]);
    assert.equal(review.completed(original, saved, 'alice'), true);
});

test('practice set identity survives cloud normalization with question snapshots', () => {
    const app = fs.readFileSync(require.resolve('../app.js'), 'utf8');
    const fn = app.slice(app.indexOf('function normalizeSessionRecordForSync('), app.indexOf('\nfunction syncSessionRecord('));
    const context = {};
    vm.runInNewContext(fn, context);
    const raw = session(); raw.meta.forEach(row => { row.set_id = set.id; }); raw.items = ['q1', 'q2'];
    const normalized = context.normalizeSessionRecordForSync(raw);
    assert.equal(normalized.meta[0].set_id, set.id);
    assert.equal(review.completed(set, normalized, 'alice'), true);
});

function runPracticeReviewHarness({ library = [], notebook = {}, assignment = '' } = {}) {
    const source = fs.readFileSync(require.resolve('../app.js'), 'utf8');
    const elements = { 'btn-review-misses': {}, 'review-retry-status': {} };
    const launches = [];
    const map = new Map(library.map(item => [item.id, item]));
    const context = vm.createContext({
        ASSIGNMENT_ID: assignment, AssignmentSessionActive: false, ActiveAssignmentLaunch: null,
        KEY_SESS: 'test-practice', libraryItemsById: () => map, getSRS: () => notebook,
        normalizeRemediationItem: item => item.id && item.question && item.answer ? { ...item, aliases: item.aliases || [] } : null,
        $: id => elements[id], startSession: options => launches.push(options)
    });
    vm.runInContext(source.slice(source.indexOf('function resolveSavedSessionQuestions('), source.indexOf('function renderHistory(')), context);
    vm.runInContext(source.slice(source.indexOf('function getHistoryReplay('), source.indexOf('function wrongRecords(')), context);
    return { context, elements, launches, map, source };
}

test('practice review retries only explicit misses in original order, with saved text for missing or edited items', () => {
    const loaded = { id: 'c', question: 'City of Dido?', answer: 'Carthage', aliases: ['Qart Hadasht'], meta: {} };
    const { context, elements, launches, map } = runPracticeReviewHarness({
        library: [loaded, { id: 'e', question: 'New question?', answer: 'New answer', aliases: ['Not the old alias'] }],
        notebook: { other: { q: 'Historical notebook entry?', answer: 'Elsewhere' } }
    });
    const record = {
        items: ['c', 'ok', 'e', 'unloaded', 'unknown', 'missing'],
        results: [false, true, false, false, null, false],
        total: 6,
        meta: [
            { question_text: 'City of Dido?', expected_answer: 'Carthage' },
            {}, { question_text: 'Old question?', expected_answer: 'Old answer' },
            { question_text: 'Archived question?', expected_answer: 'Archived answer' }
        ]
    };
    context.renderSessionReviewRetry(record);
    assert.equal(elements['btn-review-misses'].disabled, false);
    assert.match(elements['review-retry-status'].textContent, /3 of 4 missed questions/);
    map.clear(); // Click launches exactly the review that was rendered.
    context.retrySessionReviewMisses();
    const items = JSON.parse(JSON.stringify(launches[0].reviewItems));
    assert.deepEqual(items.map(x => [x.id, x.answer, x.aliases]), [
        ['c', 'Carthage', ['Qart Hadasht']], ['e', 'Old answer', []], ['unloaded', 'Archived answer', []]
    ]);
    assert.deepEqual(items.map(x => !!x.reviewSnapshot), [false, true, true]);
    context.KEY_SESS = 'different-account';
    context.retrySessionReviewMisses();
    assert.equal(launches.length, 1);
});

test('practice review distinguishes no history, perfect, ungraded legacy and assignment sessions', () => {
    const { context, elements, launches } = runPracticeReviewHarness();
    const cases = [
        [undefined, /Complete a practice session/],
        [{ items: ['1'], results: [true], total: 1 }, /No misses/],
        [{ items: ['1', '2'], results: [true], total: 2 }, /No individually graded misses/],
        [{ items: ['1'], results: [false], meta: [{ activity_type: 'homework' }] }, /student dashboard/],
        [{ items: ['1'], results: [false] }, /0 of 1 missed questions/]
    ];
    for (const [record, label] of cases) {
        context.renderSessionReviewRetry(record);
        assert.equal(elements['btn-review-misses'].disabled, true);
        assert.match(elements['review-retry-status'].textContent, label);
        context.retrySessionReviewMisses();
    }
    assert.equal(launches.length, 0);
    const assignment = runPracticeReviewHarness({ assignment: 'active-assignment' });
    assert.match(assignment.context.getSessionReviewRetry({ items: [], results: [] }).message, /student dashboard/);
});

test('latest-session retry starts all of its misses in order without changing normal setup', () => {
    const { source } = runPracticeReviewHarness();
    const count = { normal: 0, resumed: 0 };
    const app = { size: 1, filters: { src: 'generated' }, pool: [], order: [] };
    const context = vm.createContext({
        App: app, ASSIGNMENT_ID: '', AssignmentSessionActive: false, ActiveAssignmentLaunch: null,
        getActiveSet: () => ({ name: 'Normal set', savedSetId: 'original' }), isWrongBankPracticeEnabled: () => false,
        getSelectedBowlTopic: () => ({ name: 'Normal bowl topic' }), buildPool: () => { count.normal++; app.pool = [{ id: 9 }]; },
        renderPracticeBowlTopic() {}, clearCoachCard() {}, unlockPracticeAfterGrade() {}, syncStudyLaterButton() {},
        $: () => null, sampleIndices: () => [0], saveAssignmentProgress() {},
        updateHeader() {}, navSet() {}, SHOW() {}, playFeedbackCue() {}, schedulePracticeViewportFit() {},
        nextQuestion() { count.resumed++; }, performance: { now: () => 0 }
    });
    vm.runInContext(source.slice(source.indexOf('function startSession('), source.indexOf('async function nextQuestion(')), context);
    context.startSession({ reviewItems: [{ id: 2 }, { id: 1 }] });
    assert.deepEqual(Array.from(app.order), [0, 1]);
    assert.deepEqual(Array.from(app.pool, row => row.id), [2, 1]);
    assert.equal(app.sessionBowlTopic, null);
    assert.equal(app.sessionReviewRetry, true);
    context.startSession({ historyReplay: { items: [{ id: 8 }, { id: 8 }, { id: 4 }], setId: 'old', setTitle: 'Old set' } });
    assert.deepEqual(Array.from(app.order), [0, 1, 2]);
    assert.deepEqual(Array.from(app.pool, row => row.id), [8, 8, 4]);
    assert.equal(app.sessionSetId, 'old');
    assert.equal(app.sessionSetTitle, 'Old set');
    assert.equal(app.sessionBowlTopic, null);
    assert.equal(app.size, 1);
    assert.equal(app.filters.src, 'generated');
    assert.equal(count.normal, 0);
    context.startSession();
    assert.deepEqual(Array.from(app.pool, row => row.id), [9]);
    assert.equal(count.normal, 1);
    assert.equal(app.sessionReviewRetry, false);
    assert.equal(count.resumed, 3);
});

test('History Repeat preserves the saved order, repeated positions, archived answers and original attribution', () => {
    const { context, launches } = runPracticeReviewHarness({
        library: [
            { id: 'a', question: 'Edited A?', answer: 'Different A' },
            { id: 'c', question: 'Third stored question?', answer: 'Original C', aliases: ['Known alternative'] }
        ]
    });
    const recorded = (question_text, expected_answer) => ({ question_text, expected_answer, source: 'Original packet', set_id: 'original', set_title: 'Original Set' });
    const record = {
        total: 4, items: ['a', 'b', 'c', 'a'],
        meta: [recorded('Original A?', 'Original A'), recorded('Archived B?', 'Original B'),
            recorded('Third stored question?', 'Original C'), recorded('Original A?', 'Original A')]
    };
    context.repeatSession(record, 'test-practice');
    const replay = launches[0].historyReplay;
    assert.equal(replay.expected, 4);
    assert.equal(replay.setId, 'original');
    assert.equal(replay.setTitle, 'Original Set');
    assert.deepEqual(Array.from(replay.items, row => [row.id, row.answer, !!row.reviewSnapshot]), [
        ['a', 'Original A', true], ['b', 'Original B', true], ['c', 'Original C', false], ['a', 'Original A', true]
    ]);
    assert.deepEqual(Array.from(replay.items[2].aliases), ['Known alternative']);
    assert.equal(replay.items[2].meta.source, 'Original packet');
    assert.equal(context.getHistoryReplay({ items: ['c'], meta: [] }).setId, '');
    assert.equal(context.getHistoryReplay({ items: ['a', 'b'], meta: [{set_id:'1',set_title:'Wrong'}, {set_id:'2',set_title:'Wrong'}] }).setTitle, '');
});

test('History Repeat asks before a partial replay and does not launch a different account or assignment', () => {
    const { context, elements, launches } = runPracticeReviewHarness({
        library: [{ id: 'a', question: 'First?', answer: 'First' }]
    });
    const notices = [];
    context.toast = value => notices.push(value);
    const dialog = { open: false, showModal() { this.open = true; }, close() { this.open = false; } };
    elements['history-replay-dialog'] = dialog;
    for (const id of ['history-replay-message', 'history-replay-cancel', 'history-replay-continue']) elements[id] = {};
    const record = { items: ['a', 'missing'], total: 3 };
    context.repeatSession(record, 'test-practice');
    assert.equal(dialog.open, true);
    assert.match(elements['history-replay-message'].textContent, /Only 1 of 3/);
    assert.equal(launches.length, 0);
    elements['history-replay-cancel'].onclick();
    assert.equal(dialog.open, false);
    assert.equal(launches.length, 0);
    context.repeatSession(record, 'test-practice');
    elements['history-replay-continue'].onclick();
    assert.equal(launches.length, 1);
    assert.equal(dialog.open, false);
    context.repeatSession(record, 'different-account');
    assert.equal(dialog.open, false);
    context.repeatSession({ items: ['missing'] }, 'test-practice');
    assert.match(notices.at(-1), /None of the questions/);
    context.repeatSession({ items: ['a'], meta: [{ activity_type: 'homework' }] }, 'test-practice');
    assert.match(notices.at(-1), /student dashboard/);
    assert.equal(launches.length, 1);
});
