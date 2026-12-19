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
