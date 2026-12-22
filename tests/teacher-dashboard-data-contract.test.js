'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

test('teacher dashboard surfaces Supabase read and mutation failures', () => {
  const source = read('teacher.js');
  assert.match(source, /async function loadClasses\(\)[\s\S]*?if \(error\) throw error;/);
  assert.match(source, /async function loadAssignments\(\)[\s\S]*?if \(error\) throw error;/);
  assert.match(source, /const analyticsResponses = \[rosterRes, assignmentRes, profileRes, submissionRes, sessionRes, wrongRes, coachRes\]/);
  assert.match(source, /const analyticsError = analyticsResponses\.find\(result => result\?\.error\)\?\.error;/);
  assert.match(source, /window\.deleteClass[\s\S]*?if \(error\) throw error;/);
  assert.match(source, /window\.deleteAssignment[\s\S]*?if \(error\) throw error;/);
  const tabHelper = source.slice(source.indexOf('function activateDashboardTab'), source.indexOf('function syncDashboardTabGroups'));
  assert.match(tabHelper, /nextTab === 'create'[\s\S]*?options\.builderMode !== 'set'/);
  const menuHelper = source.slice(source.indexOf('function setDashboardMenuOpen'), source.indexOf('function openDashboardMenu'));
  assert.doesNotMatch(menuHelper, /\bnextTab\b|\boptions\.builderMode\b/);
});

test('teacher coursework loads before the large question bank and cannot spin forever', () => {
  const source = read('teacher.js');
  const earlyCourseworkLoad = source.indexOf('await Promise.allSettled([loadClasses(), loadAssignments()])');
  const questionBankLoad = source.indexOf("await fetch('questions.json')");
  assert.ok(earlyCourseworkLoad > 0, 'coursework loading should be started explicitly');
  assert.ok(questionBankLoad > earlyCourseworkLoad, 'coursework must load before the question bank');
  assert.equal((source.match(/await Promise\.allSettled\(\[loadClasses\(\), loadAssignments\(\)\]\)/g) || []).length, 1);
  assert.match(source, /const teacherDataAbortSignal = \(timeoutMs = 12000\)/);
  assert.match(source, /from\('classes'\)[\s\S]*?abortSignal\(teacherDataAbortSignal\(\)\)/);
  assert.match(source, /from\('assignments'\)[\s\S]*?abortSignal\(teacherDataAbortSignal\(\)\)/);
  assert.ok(source.indexOf('const modeButtons =') < earlyCourseworkLoad, 'builder controls used by class settings must initialize before coursework');
  assert.match(source, /window\.assignQuestionSet = \(setId\) => \{[\s\S]*?showAlert\(`Loaded "\$\{set\.title\}"[\s\S]*?\n    \};/);
  assert.doesNotMatch(source, /window\.deleteQuestionSet = async \(id\) => \{\s*window\.editQuestionSet/);
  assert.ok(source.indexOf('function syncInlineAssignmentSetOptions()') < source.indexOf("document.getElementById('assign-visibility')?.addEventListener"), 'assignment option helpers must initialize outside the visibility listener');
});

test('teacher analytics migration grants only enrolled-student reads', () => {
  const migration = read('migrations/20260830130350_repair_teacher_dashboard_access.sql');
  for (const table of ['user_drill_sessions', 'user_wrong_questions', 'user_coach_attempts']) {
    assert.match(migration, new RegExp(`ON public\\.${table}[\\s\\S]*?FOR SELECT[\\s\\S]*?TO authenticated[\\s\\S]*?is_current_user_student_teacher\\(user_id\\)`, 'i'));
  }
  assert.match(migration, /REVOKE ALL ON FUNCTION public\.is_current_user_student_teacher\(uuid\) FROM PUBLIC, anon;/i);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION public\.is_current_user_student_teacher\(uuid\) TO authenticated;/i);
  assert.doesNotMatch(migration, /USING\s*\(\s*true\s*\)/i);
});

test('class follow-up keeps overdue work visible without treating a zero or late score as missing', () => {
  const source = read('teacher.js');
  const helper = source.slice(source.indexOf('function rankClassFollowUps'), source.indexOf('function normalizeTeacherAnalyticsClassRows'));
  const rank = require('node:vm').runInNewContext(helper + '\nrankClassFollowUps', {
    toTs: value => Date.parse(value) || 0,
    formatCount: (n, name) => `${n} ${name}${n === 1 ? '' : 's'}`
  });
  const now = Date.parse('2026-12-19');
  const rows = [95, 94, 93, 0, 45, 60, null, null, null].map((avgAssignmentScore, i) => ({
    avgAssignmentScore, id: String(i), name: `Student ${i}`
  }));
  const roster = rows.filter(row => row.id !== '8').map(row => ({
    student_id: row.id, joined_at: row.id === '7' ? '2026-12-18' : '2026-12-01'
  }));
  const work = [{ id: 'past', due_date: '2026-12-17' }, { id: 'future', due_date: '2026-12-20' }, { id: 'undated', due_date: null }];
  const submissions = new Map(rows.slice(0, 6).map(row => [row.id, [{ assignment_id: 'past', correct: row.avgAssignmentScore, submitted_at: '2026-12-18' }]]));
  const results = rank(rows, work, roster, submissions, now);
  assert.deepEqual(Array.from(results, row => row.id), ['6', '3', '4']);
  assert.equal(results[0].followUpReason, 'No verified submission for 1 past-due assignment');
  assert.equal(results[1].followUpReason, 'Below 70% on submitted work');
  assert.deepEqual(Array.from(rank([rows[6], rows[7]], work, roster, submissions, now), row => row.id), ['6']);
  assert.equal(rank([rows[6]], work.slice(1), roster, submissions, now).length, 0);
  assert.match(source, /followUpDataComplete\s*\? rankClassFollowUps/);
  assert.match(source, /Number\.isInteger\(result\.count\) && result\.count === result\.data\?\.length/);
});

test('assignment filters separate upcoming deadlines from past deadlines on both dashboards', () => {
  const vm = require('node:vm');
  const now = new Date('2026-12-22T12:00:00Z');
  const day = 86400000;
  const fixture = [-1, 0, 3 * day, 3 * day + 1, 7 * day, 7 * day + 1, null, 'invalid'].map((offset, index) => ({
    id: String(index), due_date: typeof offset === 'number' ? new Date(+now + offset).toISOString() : offset
  }));
  for (const role of ['student', 'teacher']) {
    const source = read(role + '.js');
    const html = read(role + '.html');
    const countName = role + 'AssignmentFilterCounts';
    const matchName = 'matches' + role[0].toUpperCase() + role.slice(1) + 'AssignmentFilter';
    const filter = role + 'AssignmentFilter';
    const past = role === 'student' ? 'overdue' : 'past';
    const soon = role === 'student' ? 'urgent' : 'soon';
    const chips = ['all', past, soon, 'no-date'].map(key => ({
      dataset: { [filter]: key }, classList: { toggle() {} },
      setAttribute(name, value) { this[name] = value; }
    }));
    const context = { Date, Intl, DAY_MS: day, ASSIGNMENT_REMINDER_WINDOW_MS: 3 * day,
      [filter]: 'all', toTs: v => Date.parse(v) || 0, document: { getElementById: () => ({ querySelectorAll: () => chips }) } };
    const part = (a,b) => source.slice(source.indexOf(a),source.indexOf(b));
    const code = role === 'student'
      ? part('function getAssignmentDueDate','function renderAssignmentReminders') + part('function studentAssignmentFilterCounts','function assignmentResultStorageKey')
      : part('function teacherAssignmentDueInfo','function renderTeacherAssignmentOverview');
    vm.createContext(context);
    const f = vm.runInContext(code + '\n({count:' + countName + ', match:' + matchName + ', sync:sync' + role[0].toUpperCase() + role.slice(1) + 'AssignmentFilterChips})', context);
    const counts = f.count(fixture, now);
    assert.equal(counts.all, 8);
    assert.equal(counts[past], 1);
    assert.equal(counts[soon], role === 'student' ? 2 : 4);
    assert.equal(counts['no-date'], 2);
    for (const key of [past, soon, 'no-date']) {
      context[filter] = key;
      const rows = fixture.filter(row => f.match(row, now));
      assert.equal(rows.length, counts[key]);
      assert.equal(rows.some(row => row.id === '0'), key === past);
      f.sync(fixture, now);
      assert.equal(chips.find(chip => chip.dataset[filter] === key)['aria-pressed'], 'true');
      assert.equal(chips.filter(chip => chip['aria-pressed'] === 'true').length, 1);
      assert.match(html, new RegExp('data-' + role + '-assignment-filter="' + key + '"'));
    }
    if (role === 'student') {
      context[filter] = 'later';
      assert.equal(fixture.filter(row => f.match(row, now)).length, counts.later);
      assert.match(source, /const todoList = safeList\.filter\(a => !safeSubMap\[a.id\]\)/);
      assert.match(source, /syncStudentAssignmentFilterChips\(todoList, nowDate\)/);
    }
  }
});

test('assignment filter clicks render matching cards and leave completed student work intact', () => {
  const vm = require('node:vm');
  for (const role of ['student', 'teacher']) {
    const source = read(role + '.js');
    const student = role === 'student';
    const prefix = role + '-assignment-filters';
    const elements = new Map();
    const mounted = id => {
      if (!elements.has(id)) elements.set(id, { innerHTML: '', textContent: '', dataset: {},
        classList: { add() {}, remove() {}, toggle() {} },
        setAttribute(name, value) { this[name] = value; }, removeAttribute() {},
        querySelectorAll: () => [],
        addEventListener(name, cb) { this[name] = cb; }
      });
      return elements.get(id);
    };
    const today = Date.now();
    const rows = [
      { id: 'old', title: 'Past task', due_date: new Date(today - 86400000).toISOString() },
      { id: 'soon', title: 'Upcoming task', due_date: new Date(today + 86400000).toISOString() },
      { id: 'done', title: 'Completed task', due_date: new Date(today - 86400000).toISOString() },
    ];
    let todoSwitches = 0;
    const context = {
      document: {
        getElementById: mounted,
        querySelector: selector => selector.includes('data-sub="todo"') ? {click: () => todoSwitches++} : null,
        querySelectorAll: () => [],
      },
      Date, Intl, DAY_MS: 86400000, ASSIGNMENT_REMINDER_WINDOW_DAYS: 3, ASSIGNMENT_REMINDER_WINDOW_MS: 3 * 86400000,
      toTs: v => Date.parse(v) || 0, esc: String, setMetric() {}, emptyStateHtml: (k,h,c) => h + c,
      latestStudentAssignments: rows, latestStudentSubmissions: {done: {correct: 0,total: 5}},
      currentMemberships: [{}], uid: 'test-user', AssignmentProgress: {read: () => null}, readAssignmentRetrySummary: () => null,
      latestAssignments: rows, [role + 'AssignmentFilter']: 'all',
    };
    const part = (a,b) => source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
    const code = student
      ? part('function getAssignmentDueDate','function assignmentResultStorageKey') +
        part('function renderAssignments(list = latestStudentAssignments','// ========== START ASSIGNMENT') +
        part("document.getElementById('student-assignment-filters')?.addEventListener",'function handleStudentAssignmentListClick')
      : part('function teacherAssignmentDueInfo','function renderTeacherClassLaunchpad') +
        part('function renderAssignments(list = latestAssignments','window.viewScores') +
        part("document.getElementById('teacher-assignment-filters')?.addEventListener", "document.getElementById('teacher-class-launchpad')?.addEventListener");
    vm.runInNewContext(code, context);
    function clickFilter(key) {
      mounted(prefix).click({ target: {closest: () => ({dataset: {[role + 'AssignmentFilter']:key}})} });
    }
    const list = mounted(student ? 'student-assignments-todo' : 'assignments-list');
    clickFilter(student ? 'overdue' : 'past');
    assert.match(list.innerHTML, /Past task/);
    assert.doesNotMatch(list.innerHTML, /Upcoming task/);
    if (student) {
      assert.doesNotMatch(list.innerHTML, /Completed task/);
      assert.match(mounted('student-assignments-completed').innerHTML, /Completed task/);
      assert.match(mounted('student-assignments-completed').innerHTML, /0\/5/);
    } else assert.match(list.innerHTML, /Completed task/); // teacher filter describes deadlines, not missing submissions
    clickFilter(student ? 'urgent' : 'soon');
    assert.match(list.innerHTML, /Upcoming task/);
    assert.doesNotMatch(list.innerHTML, /Past task|Completed task/);
    if (student) assert.equal(todoSwitches, 2);
  }
});
