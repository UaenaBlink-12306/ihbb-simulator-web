/********************* Utilities & UI *********************/
const $ = (id) => document.getElementById(id);
const SHOW = (id) => {
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  const el = $(id); if (el) el.classList.add('active');
  if (typeof updateSetupMobileDock === 'function') updateSetupMobileDock();
};
const navSet = (which) => {
  document.querySelectorAll('.nav a').forEach(link => {
    const active = link.id === which;
    link.classList.toggle('active', active);
    if (active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
};
let practiceViewportFitRaf = 0;
function alignPracticeNavIntoView() {
  const nav = document.querySelector('.nav.tab-strip');
  const shell = document.querySelector('.shell.page-shell');
  if (!nav) return;
  const shellTopPad = shell ? parseFloat(getComputedStyle(shell).paddingTop || '0') || 0 : 0;
  const topInset = Math.max(12, Math.round(shellTopPad / 2));
  window.scrollTo({ top: Math.max(0, nav.offsetTop - topInset) });
}
function fitPracticeStageToViewport() {
  const practiceView = $('view-practice');
  const nav = document.querySelector('.nav.tab-strip');
  const card = practiceView?.querySelector('.practice-stage-card');
  const buzzWrap = practiceView?.querySelector('.practice-stage .buzz-wrap');
  const shell = document.querySelector('.shell.page-shell');
  if (!practiceView?.classList.contains('active') || !nav || !card || !buzzWrap) return;

  const shellTopPad = shell ? parseFloat(getComputedStyle(shell).paddingTop || '0') || 0 : 0;
  const topInset = Math.max(12, Math.round(shellTopPad / 2));
  const targetCardHeight = Math.max(
    520,
    Math.floor(window.innerHeight - Math.max(topInset, Math.ceil(card.getBoundingClientRect().top || 0)) - 8)
  );
  const currentCardHeight = Math.ceil(card.getBoundingClientRect().height || card.offsetHeight || 0);
  const currentBuzzHeight = Math.ceil(buzzWrap.getBoundingClientRect().height || buzzWrap.offsetHeight || 0);
  const fixedHeight = Math.max(0, currentCardHeight - currentBuzzHeight);
  const compactPracticePhase = ['typing', 'grading', 'answering'].includes(App.phase);
  const minBuzz = compactPracticePhase
    ? (window.innerWidth <= 640 ? 150 : window.innerWidth <= 1100 ? 170 : 180)
    : (window.innerWidth <= 640 ? 220 : window.innerWidth <= 1100 ? 240 : 260);
  const maxBuzz = compactPracticePhase
    ? (window.innerHeight >= 900 ? 300 : window.innerHeight >= 820 ? 260 : 240)
    : (window.innerHeight >= 900 ? 380 : window.innerHeight >= 820 ? 340 : 300);
  const targetBuzzHeight = clamp(targetCardHeight - fixedHeight, minBuzz, maxBuzz);
  card.style.setProperty('--practice-buzz-wrap-height', `${targetBuzzHeight}px`);
}
function schedulePracticeViewportFit({ align = false } = {}) {
  if (practiceViewportFitRaf) cancelAnimationFrame(practiceViewportFitRaf);
  practiceViewportFitRaf = requestAnimationFrame(() => {
    practiceViewportFitRaf = 0;
    if (align) alignPracticeNavIntoView();
    fitPracticeStageToViewport();
    requestAnimationFrame(() => {
      if (align) alignPracticeNavIntoView();
      fitPracticeStageToViewport();
    });
  });
  setTimeout(() => {
    if (align) alignPracticeNavIntoView();
    fitPracticeStageToViewport();
  }, 220);
}
const toast = (msg) => {
  const t = $('toast'); if (!t) return;
  t.textContent = msg; t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 1800);
};
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const prettyDur = (s) => { s = Math.round(s); if (s < 60) return s + 's'; const m = Math.floor(s / 60), r = s % 60; return `${m}m ${r}s`; };
const fmtDate = (ts) => new Date(ts).toLocaleString();
const uid = () => Math.random().toString(36).slice(2) + Date.now().toString(36);
const vibrate = (pat) => { try { if (Settings.haptics && navigator.vibrate) navigator.vibrate(pat); } catch { /* noop */ } };

/********************* Storage keys *********************/
const STORAGE_SCOPE_GUEST = 'guest';
let StorageScopeUserId = '';
let StorageScopeReady = false;
const BASE_KEY_SETTINGS = 'ihbb_v2_settings';
const BASE_KEY_SESS = 'ihbb_v2_sessions';
const BASE_KEY_WRONG = 'ihbb_v2_wrong_srs';   // { [id]: {box,dueAt,lastSeen,lapses,answer,aliases,q} }
const BASE_KEY_LIBRARY = 'ihbb_v2_library';     // {sets:[{id,name,items:[]}], activeSetId}
const BASE_KEY_PRESETS = 'ihbb_v2_presets';
const KEY_WRONG_SYNC_SEEN = 'ihbb_v2_wrong_sync_seen'; // per-user marker: <prefix>_<userId>
const KEY_SESS_SYNC_SEEN = 'ihbb_v2_session_sync_seen'; // per-user marker: <prefix>_<userId>
const BASE_KEY_COACH_LOCAL = 'ihbb_v2_coach_attempts';
const BASE_KEY_COACH_PENDING = 'ihbb_v2_coach_pending';
const BASE_KEY_COACH_DRILL = 'ihbb_student_coach_drill';
const BASE_KEY_COACH_CHAT_ACTION = 'ihbb_v2_coach_chat_action';
const BASE_COACH_CHAT_UI_KEY = 'ihbb_v2_coach_chat_ui';
const BASE_COACH_CHAT_SUPPRESS_KEY = 'ihbb_v2_coach_chat_suppressed';
const BASE_TEACHER_CLASS_GUIDANCE_DRAFT = 'ihbb_teacher_class_guidance_draft';
const BASE_KEY_STUDY_BOOKMARKS = 'ihbb_v2_study_bookmarks';
const STUDY_LATER_SET_ID = 'study_later';
const STUDY_LATER_SET_NAME = 'Study Later';
// The Mistake Notebook is exposed as a virtual, always up-to-date question set in the
// Practice Hub picker instead of a separate "practice mistake notebook" toggle.
const MISTAKE_NOTEBOOK_SET_ID = 'mistake_notebook';
const MISTAKE_NOTEBOOK_SET_NAME = 'Mistake Notebook';
const BASE_KEY_ASSIGNMENT_RESULTS = 'ihbb_assignment_result';
const BASE_KEY_REMEDIATION_PACK = 'ihbb_v2_remediation_pack';
const STUDY_DATA_RESET_CUTOFF_ISO = '2026-04-10T02:07:20Z';
const STUDY_DATA_RESET_MARKER = 'ihbb_v2_study_data_reset_20260410_v1';
const STUDY_DATA_RESET_PREFIXES = [
  BASE_KEY_SESS,
  BASE_KEY_WRONG,
  BASE_KEY_COACH_LOCAL,
  BASE_KEY_COACH_PENDING,
  BASE_KEY_STUDY_BOOKMARKS,
  BASE_KEY_ASSIGNMENT_RESULTS,
  KEY_WRONG_SYNC_SEEN,
  KEY_SESS_SYNC_SEEN,
  'ihbb_student_analytics_insights'
];
let KEY_SETTINGS = BASE_KEY_SETTINGS;
let KEY_SESS = BASE_KEY_SESS;
let KEY_WRONG = BASE_KEY_WRONG;
let KEY_LIBRARY = BASE_KEY_LIBRARY;
let KEY_PRESETS = BASE_KEY_PRESETS;
let KEY_COACH_LOCAL = BASE_KEY_COACH_LOCAL;
let KEY_COACH_PENDING = BASE_KEY_COACH_PENDING;
let KEY_COACH_DRILL = BASE_KEY_COACH_DRILL;
let KEY_COACH_CHAT_ACTION = BASE_KEY_COACH_CHAT_ACTION;
let COACH_CHAT_UI_KEY = BASE_COACH_CHAT_UI_KEY;
let KEY_STUDY_BOOKMARKS = BASE_KEY_STUDY_BOOKMARKS;
let KEY_REMEDIATION_PACK = BASE_KEY_REMEDIATION_PACK;
const PRACTICE_HUB_AUTO_OPEN_DISABLED_KEY = 'ihbb_v2_practice_hub_auto_open_disabled';
const WRONG_SYNC_TABLE = 'user_wrong_questions';
const SESSION_SYNC_TABLE = 'user_drill_sessions';
const COACH_SYNC_TABLE = 'user_coach_attempts';
const GENERATED_SYNC_TABLE = 'generated_questions';

function normalizeStorageScopeUserId(userId) {
  return String(userId || '').trim();
}
function scopedStorageKey(baseKey, userId = StorageScopeUserId) {
  const scope = normalizeStorageScopeUserId(userId) || STORAGE_SCOPE_GUEST;
  return `${baseKey}_${scope}`;
}
function teacherClassGuidanceDraftKey(userId) {
  const resolvedUserId = normalizeStorageScopeUserId(userId || StorageScopeUserId || CoachSync.userId || SessionSync.userId || WrongSync.userId);
  return scopedStorageKey(BASE_TEACHER_CLASS_GUIDANCE_DRAFT, resolvedUserId);
}
function applyStorageScope(userId) {
  StorageScopeUserId = normalizeStorageScopeUserId(userId);
  KEY_SETTINGS = scopedStorageKey(BASE_KEY_SETTINGS, StorageScopeUserId);
  KEY_SESS = scopedStorageKey(BASE_KEY_SESS, StorageScopeUserId);
  KEY_WRONG = scopedStorageKey(BASE_KEY_WRONG, StorageScopeUserId);
  KEY_LIBRARY = scopedStorageKey(BASE_KEY_LIBRARY, StorageScopeUserId);
  KEY_PRESETS = scopedStorageKey(BASE_KEY_PRESETS, StorageScopeUserId);
  KEY_COACH_LOCAL = scopedStorageKey(BASE_KEY_COACH_LOCAL, StorageScopeUserId);
  KEY_COACH_PENDING = scopedStorageKey(BASE_KEY_COACH_PENDING, StorageScopeUserId);
  KEY_COACH_DRILL = scopedStorageKey(BASE_KEY_COACH_DRILL, StorageScopeUserId);
  KEY_COACH_CHAT_ACTION = scopedStorageKey(BASE_KEY_COACH_CHAT_ACTION, StorageScopeUserId);
  COACH_CHAT_UI_KEY = scopedStorageKey(BASE_COACH_CHAT_UI_KEY, StorageScopeUserId);
  KEY_STUDY_BOOKMARKS = scopedStorageKey(BASE_KEY_STUDY_BOOKMARKS, StorageScopeUserId);
  KEY_REMEDIATION_PACK = scopedStorageKey(BASE_KEY_REMEDIATION_PACK, StorageScopeUserId);
}
async function initStorageScope() {
  if (StorageScopeReady) return StorageScopeUserId;
  let userId = '';
  if (window.supabaseClient) {
    try {
      const { data, error } = await window.supabaseClient.auth.getSession();
      if (error) throw error;
      userId = data?.session?.user?.id || '';
    } catch (err) {
      console.warn('[StorageScope] session lookup failed; using guest scope.', err);
    }
  }
  applyStorageScope(userId);
  StorageScopeReady = true;
  return StorageScopeUserId;
}

const WrongSync = {
  userId: null,
  enabled: true,
  ready: false,
  warned: false,
  queue: Promise.resolve()
};
const SessionSync = {
  userId: null,
  enabled: true,
  warned: false,
  queue: Promise.resolve()
};
const CoachSync = {
  userId: null,
  enabled: true,
  warned: false,
  queue: Promise.resolve()
};
const GeneratedQuestionsSync = {
  enabled: true,
  warned: false,
  hydrated: false,
  queue: Promise.resolve()
};

/********************* Global State *********************/
const Settings = {
  voice: null, rate: 1.0, strict: false, answerMode: 'study',
  autoAdvance: false, autoAdvanceDelay: 1,
  cueTicks: true, cueBeep: true, haptics: true, captions: false
};
const Library = { sets: [], activeSetId: null };
const SAVED_QUESTION_SET_PREFIX = 'saved-set:';
const SavedQuestionSets = { loading: false, loaded: false, error: '' };
let Presets = {};
let CurrentProfileRole = '';
let CurrentAccountSettings = null;
let PendingCoachGeneration = false;
const ACCOUNT_SETTING_DEFAULTS = Object.freeze({
  practice_hub_auto_open: false,
  assistant_thinking_enabled: false,
  assistant_show_starters: true,
  assistant_stream_responses: true,
  assistant_response_detail: 'detailed'
});
const ASSISTANT_RESPONSE_DETAILS = new Set(['compact', 'detailed']);

const App = {
  pool: [], order: [], i: 0, correct: 0, startTs: 0,
  sessionBuzzTimes: [], resultsCorrect: [], submittedAnswers: [], attemptDetails: [],
  curItem: null, phase: 'idle', // idle|reading|countdown|answering|done
  size: 10, mode: 'random', filters: { cat: '', cats: [], era: '', eras: [], src: '' },
  lastLines: [], readingAbort: false, buzzStart: 0, buzzAt: null,
  rollingSentences: [], _cdIv: null,
  autoGrade: true,
  sessionId: null,
  submitBusy: false,
  sessionOverrideItems: null
};

function normalizePracticeMode(mode) {
  return mode === 'srs' ? 'srs' : 'random';
}
function isMistakeNotebookSetId(id) {
  return String(id || '') === MISTAKE_NOTEBOOK_SET_ID;
}
function isWrongBankPracticeEnabled() {
  return isMistakeNotebookSetId(Library.activeSetId) || normalizePracticeMode(App.mode) === 'srs';
}
function practiceWrongBankLabel(enabled = isWrongBankPracticeEnabled()) {
  return enabled ? 'Yes' : 'No';
}
function selectMistakeNotebookSet() {
  Library.activeSetId = MISTAKE_NOTEBOOK_SET_ID;
  App.mode = 'srs';
  syncPracticeWrongBankToggle();
}
function setPracticeWrongBank(enabled) {
  if (enabled) {
    selectMistakeNotebookSet();
    return;
  }
  App.mode = 'random';
  if (isMistakeNotebookSetId(Library.activeSetId)) {
    Library.activeSetId = findPrimaryQuestionSet()?.id || Library.sets[0]?.id || null;
  }
  syncPracticeWrongBankToggle();
}
function syncPracticeWrongBankToggle() {
  App.mode = isMistakeNotebookSetId(Library.activeSetId) ? 'srs' : 'random';
  const picker = $('qs-picker');
  if (!picker || !Library.activeSetId) return;
  if (picker.value === Library.activeSetId) return;
  const hasOption = Array.from(picker.options || []).some(option => option.value === Library.activeSetId);
  if (hasOption) picker.value = Library.activeSetId;
}

const EXPLICIT_NO_ATTEMPT_ANSWERS = new Set([
  "I don't know",
  'IDK',
  'idk',
  'I have no idea'
]);

function isExplicitNoAttemptAnswer(text, { allowBlank = false } = {}) {
  const trimmed = String(text || '').trim();
  if (!trimmed) return allowBlank;
  if (trimmed === 'just not attempting to answer') return true;
  return EXPLICIT_NO_ATTEMPT_ANSWERS.has(trimmed);
}

function normalizeQuestionId(id) {
  const out = String(id || '').trim();
  return out || null;
}
function normalizeQuestionIds(ids) {
  const seen = new Set();
  const out = [];
  for (const raw of (ids || [])) {
    const id = normalizeQuestionId(raw);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}
function wrongSyncSeenKey(userId) { return `${KEY_WRONG_SYNC_SEEN}_${userId}`; }
function getWrongSyncSeen(userId) {
  try { return localStorage.getItem(wrongSyncSeenKey(userId)) === '1'; } catch { return false; }
}
function setWrongSyncSeen(userId) {
  try { localStorage.setItem(wrongSyncSeenKey(userId), '1'); } catch { /* noop */ }
}
function sessSyncSeenKey(userId) { return `${KEY_SESS_SYNC_SEEN}_${userId}`; }
function getSessSyncSeen(userId) {
  try { return localStorage.getItem(sessSyncSeenKey(userId)) === '1'; } catch { return false; }
}
function setSessSyncSeen(userId) {
  try { localStorage.setItem(sessSyncSeenKey(userId), '1'); } catch { /* noop */ }
}
function isWrongSyncSchemaIssue(err) {
  const code = String(err?.code || '');
  const msg = String(err?.message || '').toLowerCase();
  return (
    code === '42P01' || code === 'PGRST205' || code === 'PGRST204' ||
    msg.includes('does not exist') ||
    msg.includes('permission denied') ||
    msg.includes('policy')
  );
}
function handleWrongSyncError(err) {
  console.warn('[WrongSync] disabled:', err);
  WrongSync.enabled = false;
  if (WrongSync.warned) return;
  WrongSync.warned = true;
  if (isWrongSyncSchemaIssue(err)) toast('Cloud mistake notebook sync unavailable (setup missing). Using local only.');
}
function queueWrongSync(task) {
  if (!WrongSync.enabled || !WrongSync.userId || !window.supabaseClient) return;
  WrongSync.queue = WrongSync.queue
    .then(async () => {
      if (!WrongSync.enabled || !WrongSync.userId || !window.supabaseClient) return;
      await task(window.supabaseClient, WrongSync.userId);
    })
    .catch(handleWrongSyncError);
}
function handleSessionSyncError(err) {
  console.warn('[SessionSync] disabled:', err);
  SessionSync.enabled = false;
  if (SessionSync.warned) return;
  SessionSync.warned = true;
  if (isWrongSyncSchemaIssue(err)) toast('Cloud session sync unavailable (setup missing). Analytics may be incomplete.');
}
async function ensureSessionSyncUserId() {
  if (SessionSync.userId) return SessionSync.userId;
  if (!window.supabaseClient) return null;
  const { data, error } = await window.supabaseClient.auth.getSession();
  if (error) throw error;
  const userId = data?.session?.user?.id || null;
  if (userId) SessionSync.userId = userId;
  return userId;
}
function queueSessionSync(task) {
  if (!SessionSync.enabled || !window.supabaseClient) return;
  SessionSync.queue = SessionSync.queue
    .then(async () => {
      if (!SessionSync.enabled || !window.supabaseClient) return;
      const userId = await ensureSessionSyncUserId();
      if (!userId) return;
      await task(window.supabaseClient, userId);
    })
    .catch(handleSessionSyncError);
}

function handleCoachSyncError(err) {
  console.warn('[CoachSync] sync error:', err);
  if (!isWrongSyncSchemaIssue(err)) return;
  CoachSync.enabled = false;
  if (CoachSync.warned) return;
  CoachSync.warned = true;
  toast('Cloud AI notebook sync unavailable. Using local notebook on this device.');
}
async function ensureCoachSyncUserId() {
  if (CoachSync.userId) return CoachSync.userId;
  if (!window.supabaseClient) return null;
  const { data, error } = await window.supabaseClient.auth.getSession();
  if (error) throw error;
  const userId = data?.session?.user?.id || null;
  if (userId) CoachSync.userId = userId;
  return userId;
}
function queueCoachSync(task) {
  if (!CoachSync.enabled || !window.supabaseClient) return;
  CoachSync.queue = CoachSync.queue
    .then(async () => {
      if (!CoachSync.enabled || !window.supabaseClient) return;
      const userId = await ensureCoachSyncUserId();
      if (!userId) return;
      await task(window.supabaseClient, userId);
    })
    .catch(handleCoachSyncError);
}

function handleGeneratedQuestionsSyncError(err) {
  console.warn('[GeneratedQuestionsSync] disabled:', err);
  GeneratedQuestionsSync.enabled = false;
  if (GeneratedQuestionsSync.warned) return;
  GeneratedQuestionsSync.warned = true;
  if (isWrongSyncSchemaIssue(err)) {
    toast('Private generated-question sync unavailable (setup missing). Generated drills stay on this device.');
  }
}

function queueGeneratedQuestionsSync(task) {
  if (!GeneratedQuestionsSync.enabled || !window.supabaseClient) return Promise.resolve(null);
  GeneratedQuestionsSync.queue = GeneratedQuestionsSync.queue
    .then(async () => {
      if (!GeneratedQuestionsSync.enabled || !window.supabaseClient) return null;
      const userId = await ensureSessionSyncUserId();
      if (!userId) return null;
      return await task(window.supabaseClient, userId);
    })
    .catch((err) => {
      handleGeneratedQuestionsSyncError(err);
      return null;
    });
  return GeneratedQuestionsSync.queue;
}

function safeReadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}
function setJsonSafe(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* noop */ }
}
function localStorageKeys() {
  const keys = [];
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key) keys.push(String(key));
    }
  } catch {
    return [];
  }
  return keys;
}
function matchesStudyDataResetPrefix(key) {
  const target = String(key || '');
  return STUDY_DATA_RESET_PREFIXES.some(prefix => target === prefix || target.startsWith(`${prefix}_`));
}
function purgeSharedStudyDataLocal() {
  try {
    if (localStorage.getItem(STUDY_DATA_RESET_MARKER) === '1') return;
    const keys = localStorageKeys();
    for (const key of keys) {
      if (!matchesStudyDataResetPrefix(key)) continue;
      localStorage.removeItem(key);
    }
    localStorage.setItem(STUDY_DATA_RESET_MARKER, '1');
  } catch {
    // Ignore storage failures.
  }
}
function inferSourceFallbackForSet(set) {
  const name = String(set?.name || '').trim();
  if (Array.isArray(set?.items) && set.items.length && set.items.every(item => String(item?.meta?.source || '').trim() === 'generated')) {
    return 'generated';
  }
  if (set?.volatile || /IHBB Questions/i.test(name)) return 'original';
  return '';
}
function ensureSetItemSources(set, fallback = '') {
  if (!set || !Array.isArray(set.items)) return false;
  let changed = false;
  for (const item of set.items) {
    if (!item.meta || typeof item.meta !== 'object') {
      item.meta = { category: '', era: '', source: '' };
      changed = true;
    }
    const next = String(item.meta?.source || '').trim() || fallback;
    if (next && item.meta.source !== next) {
      item.meta.source = next;
      changed = true;
    }
  }
  return changed;
}
function migrateLibrarySources() {
  if (!Array.isArray(Library.sets) || !Library.sets.length) return;
  let changed = false;
  for (const set of Library.sets) {
    changed = ensureSetItemSources(set, inferSourceFallbackForSet(set)) || changed;
  }
  if (changed) saveLibrarySafe('migrateLibrarySources');
}
function readLegacyPracticeHubAutoOpenDisabled(userId = StorageScopeUserId) {
  try {
    if (!userId) return null;
    const raw = localStorage.getItem(practiceHubAutoOpenDisabledKey(userId));
    if (raw === '1') return true;
    if (raw === '0') return false;
    return null;
  } catch {
    return null;
  }
}
function readLegacyCoachChatUiPrefs() {
  try {
    const raw = JSON.parse(localStorage.getItem(COACH_CHAT_UI_KEY) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}
function normalizeAssistantResponseDetail(value) {
  const normalized = String(value || '').trim().toLowerCase();
  return ASSISTANT_RESPONSE_DETAILS.has(normalized) ? normalized : ACCOUNT_SETTING_DEFAULTS.assistant_response_detail;
}
function assistantResponseDetailLabel(value) {
  return normalizeAssistantResponseDetail(value) === 'compact' ? 'Compact' : 'Detailed';
}
function isCoachChatTeacherRole() {
  return String(CurrentProfileRole || '').trim().toLowerCase() === 'teacher';
}
function coachChatRoleCopy() {
  return isCoachChatTeacherRole()
    ? {
        eyebrow: 'Planning helper',
        title: 'Planning Coach',
        summary: 'Plan assignments, lessons, and question-bank moves from this Practice Hub context.',
        shortcutLabel: 'Teacher shortcuts',
        starterLabel: 'Teacher prompts',
        askLabel: 'Ask a teaching question',
        placeholder: 'Ask for assignment ideas, lesson framing, class-gap checks, or teacher-ready topic explanations.',
        thinkingHint: 'Thinking model is on. Answers may take longer but should synthesize question-bank context, class use cases, and lesson planning.',
        autoHint: 'Teacher auto mode balances lesson prep, assignment planning, and class-gap diagnosis.',
        emptyTitle: 'Plan a lesson or assignment.',
        emptyText: 'Pick a prompt or ask how to turn the current practice context into teachable class work.',
        loadingFast: 'Coach is reviewing the question set, filters, and teacher planning context.',
        loadingThinking: 'Coach is synthesizing the question set, filters, and teacher planning context.'
      }
    : {
        eyebrow: 'Training coach',
        title: 'Coach',
        summary: 'Ask for an explanation, mistake diagnosis, or next-practice advice.',
        shortcutLabel: 'Next practice',
        starterLabel: 'Coach prompts',
        askLabel: 'Ask the coach',
        placeholder: 'Ask why you missed, why the answer fits, or what to practice next.',
        thinkingHint: 'Detailed reasoning is on for deeper explanation and diagnosis.',
        autoHint: 'Coach answers are limited to explanation, mistake diagnosis, and next practice.',
        emptyTitle: 'Ask about a miss or next practice.',
        emptyText: 'Pick a prompt or ask why an answer fits, why you missed, or what to practice next.',
        loadingFast: 'Coach is reviewing your Mistake Notebook, setup, and recent practice.',
        loadingThinking: 'Coach is synthesizing your practice history, mistake notebook, and next steps.'
      };
}
function syncCoachChatRoleChrome() {
  const copy = coachChatRoleCopy();
  const surface = $('coach-chat-sidebar');
  const title = surface?.querySelector('.coach-tab-header h2');
  const summary = $('coach-chat-context-summary');
  const input = $('coach-chat-input');
  if (title) title.textContent = 'Coach';
  if (summary) {
    summary.textContent = isCoachChatTeacherRole()
      ? 'Using your classes, assignments, and analytics'
      : 'Using your latest practice and Mistake Notebook';
  }
  if (input) input.placeholder = copy.placeholder;
}
function normalizeAccountSettings(value, { includeLegacy = true, userId = StorageScopeUserId } = {}) {
  const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const legacyPracticeHubDisabled = includeLegacy ? readLegacyPracticeHubAutoOpenDisabled(userId) : null;
  const legacyChatUi = includeLegacy ? readLegacyCoachChatUiPrefs() : {};
  return {
    practice_hub_auto_open: typeof source.practice_hub_auto_open === 'boolean'
      ? source.practice_hub_auto_open
      : legacyPracticeHubDisabled === null
        ? ACCOUNT_SETTING_DEFAULTS.practice_hub_auto_open
        : !legacyPracticeHubDisabled,
    assistant_thinking_enabled: typeof source.assistant_thinking_enabled === 'boolean'
      ? source.assistant_thinking_enabled
      : !!legacyChatUi.thinkingEnabled,
    assistant_show_starters: typeof source.assistant_show_starters === 'boolean'
      ? source.assistant_show_starters
      : ACCOUNT_SETTING_DEFAULTS.assistant_show_starters,
    assistant_stream_responses: typeof source.assistant_stream_responses === 'boolean'
      ? source.assistant_stream_responses
      : ACCOUNT_SETTING_DEFAULTS.assistant_stream_responses,
    assistant_response_detail: normalizeAssistantResponseDetail(source.assistant_response_detail || source.assistant_response_style)
  };
}
function getCurrentAccountSettings() {
  return CurrentAccountSettings || normalizeAccountSettings(null, { includeLegacy: true });
}
function syncAccountSettingsToLegacyStorage() {
  try {
    if (!StorageScopeUserId) return;
    localStorage.setItem(practiceHubAutoOpenDisabledKey(StorageScopeUserId), getCurrentAccountSettings().practice_hub_auto_open ? '0' : '1');
  } catch {
    /* noop */
  }
}
async function ensureCurrentProfileRole() {
  if (CurrentProfileRole && CurrentAccountSettings) return CurrentProfileRole;
  if (!window.supabaseClient) return '';
  try {
    const userId = await ensureSessionSyncUserId();
    if (!userId) return '';
    const { data, error } = await window.supabaseClient
      .from('profiles')
      .select('role, account_settings')
      .eq('id', userId)
      .single();
    if (error) throw error;
    CurrentProfileRole = String(data?.role || '').trim();
    CurrentAccountSettings = normalizeAccountSettings(data?.account_settings, { includeLegacy: true, userId });
    syncAccountSettingsToLegacyStorage();
  } catch {
    CurrentProfileRole = '';
    CurrentAccountSettings = normalizeAccountSettings(null, { includeLegacy: true });
  }
  return CurrentProfileRole;
}
async function ensureCurrentAccountSettings() {
  if (CurrentAccountSettings) return CurrentAccountSettings;
  await ensureCurrentProfileRole();
  return getCurrentAccountSettings();
}
function isNotebookAttemptRecord(record) {
  return !!record && !record.correct;
}
function getCoachLocal() {
  const arr = safeReadJson(KEY_COACH_LOCAL, []);
  const safe = Array.isArray(arr) ? arr.filter(isNotebookAttemptRecord) : [];
  if (Array.isArray(arr) && safe.length !== arr.length) setJsonSafe(KEY_COACH_LOCAL, safe.slice(0, 300));
  return safe;
}
function setCoachLocal(arr) {
  const safe = Array.isArray(arr) ? arr.filter(isNotebookAttemptRecord).slice(0, 300) : [];
  setJsonSafe(KEY_COACH_LOCAL, safe);
}
function upsertCoachLocal(record) {
  if (!isNotebookAttemptRecord(record)) return;
  const arr = getCoachLocal();
  const id = String(record?.client_attempt_id || '').trim();
  if (!id) return;
  const idx = arr.findIndex(x => String(x?.client_attempt_id || '') === id);
  if (idx >= 0) arr[idx] = record;
  else arr.unshift(record);
  setCoachLocal(arr);
}
function getCoachPending() {
  const arr = safeReadJson(KEY_COACH_PENDING, []);
  const safe = Array.isArray(arr) ? arr.filter(isNotebookAttemptRecord) : [];
  if (Array.isArray(arr) && safe.length !== arr.length) setJsonSafe(KEY_COACH_PENDING, safe.slice(0, 300));
  return safe;
}
function setCoachPending(arr) {
  const safe = Array.isArray(arr) ? arr.filter(isNotebookAttemptRecord).slice(0, 300) : [];
  setJsonSafe(KEY_COACH_PENDING, safe);
}
function enqueueCoachPending(record) {
  if (!isNotebookAttemptRecord(record)) return;
  const arr = getCoachPending();
  const id = String(record?.client_attempt_id || '').trim();
  if (!id) return;
  const idx = arr.findIndex(x => String(x?.client_attempt_id || '') === id);
  if (idx >= 0) arr[idx] = record;
  else arr.unshift(record);
  setCoachPending(arr);
}
function removeCoachPending(attemptId) {
  const id = String(attemptId || '').trim();
  if (!id) return;
  const arr = getCoachPending().filter(x => String(x?.client_attempt_id || '') !== id);
  setCoachPending(arr);
}

function escHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
function isAcceptedDespiteTypo(reason = '') {
  const text = String(reason || '').toLowerCase();
  return text.includes('lenient spelling matching') || text.includes('accepted despite typo');
}
function assignmentResultStorageKey(assignId, userId = StorageScopeUserId) {
  const id = String(assignId || '').trim();
  if (!id) return '';
  const scope = normalizeStorageScopeUserId(userId) || STORAGE_SCOPE_GUEST;
  return `${BASE_KEY_ASSIGNMENT_RESULTS}_${id}_${scope}`;
}
function normalizeStudyLaterItem(raw) {
  const id = normalizeQuestionId(raw?.id || raw?.question_id);
  const question = String(raw?.question || raw?.question_text || '').trim();
  const answer = String(raw?.answer || raw?.answer_text || '').trim();
  if (!id || !question || !answer) return null;
  const meta = raw?.meta && typeof raw.meta === 'object' ? raw.meta : {};
  return {
    id,
    question,
    answer,
    aliases: Array.isArray(raw?.aliases) ? raw.aliases : [],
    meta: {
      category: String(meta.category || raw?.category || '').trim(),
      era: String(meta.era || raw?.era || '').trim(),
      source: String(meta.source || raw?.source || '').trim()
    },
    savedAt: raw?.savedAt || raw?.saved_at || new Date().toISOString()
  };
}
function readLegacyStudyBookmarks() {
  const raw = safeReadJson(KEY_STUDY_BOOKMARKS, []);
  const seen = new Set();
  return (Array.isArray(raw) ? raw : []).map(normalizeStudyLaterItem).filter(Boolean).filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}
function getStudyLaterSet() {
  return (Library.sets || []).find((set) => String(set?.id || '') === STUDY_LATER_SET_ID) || null;
}
function ensureStudyLaterSet() {
  let set = getStudyLaterSet();
  if (set) {
    set.name = STUDY_LATER_SET_NAME;
    set.studyLater = true;
    set.items = Array.isArray(set.items) ? set.items : [];
    return set;
  }
  set = { id: STUDY_LATER_SET_ID, name: STUDY_LATER_SET_NAME, items: [], studyLater: true };
  Library.sets = [set, ...(Array.isArray(Library.sets) ? Library.sets : [])];
  return set;
}
function migrateLegacyStudyBookmarks() {
  const legacy = readLegacyStudyBookmarks();
  if (!legacy.length) return false;
  const set = ensureStudyLaterSet();
  const seen = new Set();
  set.items = [...legacy, ...set.items]
    .map(normalizeStudyLaterItem)
    .filter(Boolean)
    .filter((item) => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    })
    .slice(0, 200);
  if (!saveLibrarySafe('migrate Study Later bookmarks')) return false;
  setJsonSafe(KEY_STUDY_BOOKMARKS, []);
  return true;
}
function isQuestionInStudyLaterSet(item) {
  const id = normalizeQuestionId(item?.id);
  if (!id) return false;
  return (getStudyLaterSet()?.items || []).some((row) => normalizeQuestionId(row?.id) === id);
}
function syncStudyLaterButton() {
  const btn = $('btn-bookmark');
  if (!btn) return;
  const hasItem = !!normalizeStudyLaterItem(App.curItem || {});
  const saved = hasItem && isQuestionInStudyLaterSet(App.curItem);
  btn.disabled = !hasItem;
  btn.textContent = saved ? 'Saved to Study Later set' : 'Save to Study Later set';
  btn.classList.toggle('is-saved', !!saved);
}
function saveQuestionToStudyLaterSet(item) {
  const safe = normalizeStudyLaterItem(item);
  if (!safe) {
    toast('No question is available to save.');
    return false;
  }
  const set = ensureStudyLaterSet();
  const existingIndex = set.items.findIndex((row) => normalizeQuestionId(row?.id) === safe.id);
  if (existingIndex >= 0) set.items.splice(existingIndex, 1);
  set.items.unshift({ ...safe, savedAt: new Date().toISOString() });
  set.items = set.items.slice(0, 200);
  if (!saveLibrarySafe('save to Study Later set')) {
    toast('Study Later could not be saved because local storage is full.');
    return false;
  }
  syncStudyLaterButton();
  renderLibrarySelectors();
  if ($('view-library')?.classList.contains('active')) renderLibraryTable();
  playFeedbackCue('mastered', { sound: false });
  toast(existingIndex >= 0 ? 'Moved to the top of the Study Later set.' : 'Saved to the Study Later set.');
  return true;
}
function removeQuestionFromStudyLaterSet(id) {
  const qid = normalizeQuestionId(id);
  if (!qid) return;
  const set = getStudyLaterSet();
  if (!set) return;
  set.items = set.items.filter((row) => normalizeQuestionId(row?.id) !== qid);
  if (!saveLibrarySafe('remove from Study Later set')) {
    toast('The Study Later set could not be updated because local storage is full.');
    return;
  }
  syncStudyLaterButton();
  renderLibrarySelectors();
  renderLibraryTable();
  toast('Removed from the Study Later set.');
}

function remediationItemKey(item) {
  const id = normalizeQuestionId(item?.id);
  if (id) return `id:${id}`;
  const answer = String(item?.answer || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  const question = String(item?.question || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  return `qa:${answer}:${question.slice(0, 80)}`;
}

function normalizeRemediationItem(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const meta = raw.meta && typeof raw.meta === 'object' ? raw.meta : {};
  const item = normalizeJsonItem({
    id: raw.id || raw.question_id,
    question: raw.question || raw.question_text || raw.q,
    answer: raw.answer || raw.answer_text || raw.a,
    aliases: raw.aliases,
    category: raw.category || meta.category,
    era: raw.era || meta.era,
    source: raw.source || meta.source
  });
  if (!item) return null;
  item.meta = {
    category: String(item.meta?.category || meta.category || raw.category || '').trim(),
    era: String(item.meta?.era || meta.era || raw.era || '').trim(),
    source: String(item.meta?.source || meta.source || raw.source || '').trim()
  };
  return item;
}

function uniqueRemediationItems(items) {
  const seen = new Set();
  const out = [];
  for (const raw of (Array.isArray(items) ? items : [])) {
    const item = normalizeRemediationItem(raw);
    if (!item) continue;
    const key = remediationItemKey(item);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

function remediationTokens(text) {
  const stop = new Set(['the', 'and', 'for', 'from', 'with', 'that', 'this', 'into', 'after', 'before', 'over', 'under']);
  return new Set(String(text || '').toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .split(/\s+/)
    .map(token => token.trim())
    .filter(token => token.length >= 4 && !stop.has(token))
    .slice(0, 24));
}

function remediationOverlapScore(candidate, missedItems) {
  const candidateAnswer = remediationTokens(candidate?.answer || '');
  const candidateQuestion = remediationTokens(candidate?.question || '');
  let score = 0;
  for (const missed of missedItems) {
    const missedAnswer = remediationTokens(missed.answer || '');
    const missedQuestion = remediationTokens(missed.question || '');
    candidateAnswer.forEach(token => { if (missedAnswer.has(token)) score += 3; });
    candidateQuestion.forEach(token => { if (missedQuestion.has(token)) score += 1; });
  }
  return Math.min(score, 8);
}

function collectLibraryRemediationItems(extraItems = []) {
  const all = [];
  for (const set of (Library.sets || [])) {
    for (const item of (set?.items || [])) all.push(item);
  }
  return uniqueRemediationItems([...(Array.isArray(extraItems) ? extraItems : []), ...all]);
}

function sessionQuestions(record, onlyMissed) {
  const byId = libraryItemsById();
  const notebook = getSRS();
  return IHBBSessionReview.selectQuestions(record, onlyMissed, id => {
    if (byId.has(id)) return byId.get(id);
    const rec = notebook[id];
    if (!rec?.q || !rec.answer) return null;
    return { id, question: rec.q, answer: rec.answer, aliases: rec.aliases || [],
      meta: { category: rec.category || '', era: rec.era || '', source: rec.source || '' } };
  });
}

function sessionMissedItems(record) {
  return sessionQuestions(record, true);
}

function resolveRemediationMisses(payload = {}) {
  const sourceItems = uniqueRemediationItems(payload.sourceItems || payload.questions || payload.items || []);
  let missed = uniqueRemediationItems(payload.missedItems || []);
  const missedIds = new Set((Array.isArray(payload.missedItemIds) ? payload.missedItemIds : payload.missedIds || [])
    .map(id => String(id || '').trim())
    .filter(Boolean));
  if (!missed.length && missedIds.size && sourceItems.length) {
    missed = sourceItems.filter(item => missedIds.has(String(item.id || '').trim()));
  }
  if (!missed.length && payload.sessionRecord) missed = sessionMissedItems(payload.sessionRecord);
  return { missed, sourceItems };
}

function buildRemediationPack(payload = {}) {
  const { missed, sourceItems } = resolveRemediationMisses(payload);
  if (!missed.length) return null;
  const missedKeys = new Set(missed.map(remediationItemKey));
  const regions = new Set(missed.map(item => String(item.meta?.category || '').trim()).filter(Boolean));
  const eras = new Set(missed.map(item => String(item.meta?.era || '').trim()).filter(Boolean));
  const topics = new Set(missed.map(item => topicFromQuestion(item.question || '')).filter(Boolean));
  const candidates = [];
  const seen = new Set();
  const addCandidate = (item, score, reason) => {
    const normalized = normalizeRemediationItem(item);
    if (!normalized) return;
    const key = remediationItemKey(normalized);
    if (seen.has(key)) return;
    seen.add(key);
    candidates.push({ item: normalized, score, reason });
  };

  missed.forEach(item => addCandidate(item, 100, 'Missed item'));

  for (const { id, rec, item } of wrongRecords()) {
    const wrongItem = normalizeRemediationItem(item || {
      id,
      question: rec?.q || '',
      answer: rec?.answer || '',
      aliases: rec?.aliases || [],
      meta: { category: rec?.category || '', era: rec?.era || '', source: rec?.source || 'wrong-bank' }
    });
    if (!wrongItem) continue;
    const sameRegion = regions.has(String(wrongItem.meta?.category || '').trim());
    const sameEra = eras.has(String(wrongItem.meta?.era || '').trim());
    addCandidate(wrongItem, 48 + (sameRegion ? 10 : 0) + (sameEra ? 8 : 0), 'Wrong-bank item');
  }

  for (const item of collectLibraryRemediationItems(sourceItems)) {
    if (!item || missedKeys.has(remediationItemKey(item))) continue;
    const region = String(item.meta?.category || '').trim();
    const era = String(item.meta?.era || '').trim();
    const topic = topicFromQuestion(item.question || '');
    let score = remediationOverlapScore(item, missed);
    if (region && regions.has(region)) score += 24;
    if (era && eras.has(era)) score += 20;
    if (topic && topics.has(topic)) score += 10;
    if (sourceItems.some(sourceItem => remediationItemKey(sourceItem) === remediationItemKey(item))) score += 5;
    if (score > 0) addCandidate(item, score, 'Related item');
  }

  const limit = Math.max(4, Math.min(12, Number(payload.limit || 10) || 10, missed.length + 8));
  const sorted = candidates
    .sort((a, b) => (b.score - a.score) || String(a.item.answer || '').localeCompare(String(b.item.answer || '')))
    .slice(0, limit);
  if (!sorted.length) return null;
  const titleBase = String(payload.title || payload.originTitle || 'Remediation pack').trim() || 'Remediation pack';
  const regionText = Array.from(regions).slice(0, 2).join(', ');
  const eraText = Array.from(eras).slice(0, 2).map(getEraName).join(', ');
  return {
    title: titleBase,
    source: String(payload.source || 'practice').trim() || 'practice',
    items: sorted.map(row => row.item),
    missedCount: missed.length,
    wrongBankCount: sorted.filter(row => row.reason === 'Wrong-bank item').length,
    relatedCount: sorted.filter(row => row.reason === 'Related item').length,
    focusSummary: [regionText, eraText].filter(Boolean).join(' • '),
    createdAt: payload.createdAt || Date.now()
  };
}

function startRemediationPack(payload, options = {}) {
  const pack = buildRemediationPack(payload);
  if (!pack || !pack.items.length) {
    toast('No missed items available for a remediation pack');
    return false;
  }
  const set = {
    id: `remediation_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: pack.title,
    items: pack.items,
    volatile: true
  };
  Library.sets = [set, ...(Library.sets || []).filter(existing => !String(existing?.id || '').startsWith('remediation_'))];
  Library.activeSetId = set.id;
  App.sessionOverrideItems = pack.items.slice();
  App.size = 'all';
  App.filters = { cat: '', cats: [], era: '', eras: [], src: '' };
  setPracticeWrongBank(false);
  renderLibrarySelectors();
  updateSetMeta();
  if (options.clearPending) clearPendingRemediationPack();
  if (options.autoStart === false) {
    navSet('nav-setup');
    SHOW('view-setup');
    toast(`Remediation pack ready: ${pack.items.length} questions`);
    return true;
  }
  toast(`Starting remediation pack: ${pack.items.length} questions`);
  startSession();
  return true;
}

function readPendingRemediationPack() {
  const raw = safeReadJson(KEY_REMEDIATION_PACK, null);
  if (!raw || typeof raw !== 'object') return null;
  const ts = Number(raw.createdAt || raw.ts || 0);
  if (ts && Date.now() - ts > 2 * 60 * 60 * 1000) {
    clearPendingRemediationPack();
    return null;
  }
  return raw;
}

function clearPendingRemediationPack() {
  try { localStorage.removeItem(KEY_REMEDIATION_PACK); } catch { /* noop */ }
}

function applyPendingRemediationPack() {
  if (URL_PARAMS.get('remediation') !== '1') return false;
  const pending = readPendingRemediationPack();
  if (!pending) {
    toast('Remediation pack expired. Open it again from your dashboard.');
    return false;
  }
  return startRemediationPack(pending, { clearPending: true });
}

function topicFromQuestion(q) {
  const t = String(q || '').toLowerCase();
  if (/(battle|war|campaign|siege|army|navy|admiral|military)/.test(t)) return 'Military';
  if (/(treaty|law|constitution|election|parliament|policy|president|minister)/.test(t)) return 'Politics';
  if (/(religion|church|pope|caliph|buddh|islam|hindu|christian)/.test(t)) return 'Religion';
  if (/(econom|trade|bank|tax|industry|market|finance)/.test(t)) return 'Economy';
  if (/(art|painting|novel|poem|literature|music|composer)/.test(t)) return 'Culture';
  if (/(science|physics|chemistry|biology|medicine|theory|astronomy)/.test(t)) return 'Science';
  return 'General';
}
function iconForStudyFocus(region, topic) {
  const regionIcons = {
    'africa': '🌍',
    'europe': '🏰',
    'north america': '🦅',
    'latin america': '🗿',
    'middle east': '🕌',
    'east asia': '🏯',
    'south asia': '🪷',
    'southeast asia': '🌴',
    'central asia': '🐎',
    'oceania': '🌊',
    'world': '🌐'
  };
  const topicIcons = {
    'military': '⚔️',
    'politics': '🏛️',
    'religion': '🕯️',
    'economy': '💰',
    'culture': '🎭',
    'science': '🧪',
    'general': '📘'
  };
  const r = String(region || '').toLowerCase();
  const t = String(topic || '').toLowerCase();
  return regionIcons[r] || topicIcons[t] || '📘';
}
function canonicalAnswerText(raw) {
  const value = String(raw || '').trim();
  if (!value) return '';
  const cleaned = value
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/\s*\[[^\]]*\]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/[ ,;:.]+$/g, '')
    .trim();
  return cleaned || value;
}
function coachWikiLinkForAnswer(raw) {
  const canonical = canonicalAnswerText(raw);
  if (!canonical) return '';
  return `https://en.wikipedia.org/wiki/${encodeURIComponent(canonical.replace(/\s+/g, '_'))}`;
}
function fallbackCoachFacts(region, era, topic) {
  const r = String(region || 'this region');
  const e = String(era || 'this period');
  const t = String(topic || 'General').toLowerCase();
  return [
    `Place this answer in ${e}; similar clues in different eras often point somewhere else.`,
    `Keep it tied to ${r}; cross-region lookalikes are a common trap.`,
    `This is most testable through ${t} consequences, titles, and signature events rather than isolated name recall.`
  ];
}
function normalizeCoachList(items, fallback = [], max = 4) {
  const list = Array.isArray(items) ? items : [];
  const normalized = list.map(x => String(x || '').trim()).filter(Boolean).slice(0, max);
  if (normalized.length) return normalized;
  return (Array.isArray(fallback) ? fallback : []).map(x => String(x || '').trim()).filter(Boolean).slice(0, max);
}
function coachListHtml(items) {
  const list = Array.isArray(items) ? items : [];
  if (!list.length) return '';
  return `<ul>${list.map(item => `<li>${escHtml(item)}</li>`).join('')}</ul>`;
}
function coachWikiHtml(coach) {
  const canonical = String(coach?.canonical_answer || '').trim();
  const wikiLink = IHBBSecurity.safeWikipediaUrl(coach?.wiki_link);
  if (!wikiLink) return '';
  const linkText = canonical || 'Wikipedia';
  return `<div class="coach-section"><b>Read More:</b> <a class="coach-link" href="${escHtml(wikiLink)}" target="_blank" rel="noopener noreferrer">${escHtml(linkText)}</a></div>`;
}
function fallbackCoachForItem(item, correct, reason, userAnswer = '') {
  const region = String(item?.meta?.category || 'World') || 'World';
  const era = getEraName(item?.meta?.era || '');
  const topic = topicFromQuestion(item?.question || '');
  const explanationBullets = [
    correct
      ? 'Your answer already matched the expected target, so the main job is remembering the exact clue pattern that made it uniquely right.'
      : (userAnswer
        ? `Your answer "${userAnswer}" was in the same topic neighborhood, but the clue set narrowed to a different answer.`
        : 'Your response was close to the topic area, but the clue set narrowed to a different answer.'),
    `Use ${era || 'the era'} and ${region || 'the region'} as elimination anchors before you commit.`,
    `Prioritize ${topic.toLowerCase()} clues such as names, titles, offices, or signature events that point to only one target.`,
    reason || 'Focus on the clue that uniquely separates the expected answer from nearby lookalikes.'
  ].filter(Boolean);
  const canonicalAnswer = canonicalAnswerText(item?.answer || '');
  return {
    summary: correct
      ? 'You got it right. Keep tying clues to specific context.'
      : 'Start by locking in the correct topic and the clues that define it.',
    teaching_approach: 'introduce_topic',
    error_diagnosis: correct
      ? 'Your response matched the required entity.'
      : `The first goal here is to recognize ${canonicalAnswer}: focus on what it is, where it belongs, and the giveaway clues that point to it.`,
    overlap_explainer: reason || 'Use the clue list to recognize the correct answer before worrying about detailed mistake analysis.',
    explanation: explanationBullets.join(' '),
    explanation_bullets: explanationBullets,
    related_facts: fallbackCoachFacts(region, era, topic),
    key_clues: [
      'Look for clues that uniquely identify one entity.',
      'Use era and region to narrow options.',
      'Prioritize named events and proper nouns.',
      'Prefer titles and offices over broad topic similarity.'
    ],
    study_tip: `Run a short drill on ${region}${era ? ` in ${era}` : ''} and stop on the first clue that rules out the closest lookalike.`,
    canonical_answer: canonicalAnswer,
    wiki_link: coachWikiLinkForAnswer(canonicalAnswer),
    study_focus: { region, era, topic, icon: iconForStudyFocus(region, topic) },
    confidence: 'low'
  };
}
function normalizeCoach(coach, item, correct, reason) {
  const c = (coach && typeof coach === 'object') ? coach : {};
  const sf = (c.study_focus && typeof c.study_focus === 'object') ? c.study_focus : {};
  const region = String(sf.region || item?.meta?.category || 'World').trim() || 'World';
  const era = getEraName(sf.era || item?.meta?.era || '');
  const topic = String(sf.topic || topicFromQuestion(item?.question || '')).trim() || 'General';
  const icon = String(sf.icon || iconForStudyFocus(region, topic)).trim() || iconForStudyFocus(region, topic);
  const clues = Array.isArray(c.key_clues) ? c.key_clues.map(x => String(x || '').trim()).filter(Boolean).slice(0, 4) : [];
  const explanationBullets = normalizeCoachList(c.explanation_bullets || (c.explanation ? [c.explanation] : []), [
    correct
      ? 'You identified the right entity and context.'
      : 'Your answer overlapped with a related but different concept.',
    `Use ${era || 'the era'} and ${region || 'the region'} to eliminate close alternatives.`,
    `Prioritize ${topic.toLowerCase()} clues that point to one specific target.`
  ], 5);
  const relatedFacts = normalizeCoachList(c.related_facts, fallbackCoachFacts(region, era, topic), 5);
  const canonicalAnswer = canonicalAnswerText(c.canonical_answer || item?.answer || '');
  const wikiLink = IHBBSecurity.safeWikipediaUrl(c.wiki_link || coachWikiLinkForAnswer(canonicalAnswer));
  const confidence = ['high', 'medium', 'low'].includes(String(c.confidence || '').toLowerCase()) ? String(c.confidence).toLowerCase() : 'low';
  return {
    summary: String(c.summary || (correct ? 'Correct answer with good clue alignment.' : 'Answer not accepted; review clue disambiguation.')).trim(),
    explanation: String(c.explanation || explanationBullets.join(' ')).trim(),
    explanation_bullets: explanationBullets,
    related_facts: relatedFacts,
    teaching_approach: ['introduce_topic', 'diagnose_confusion'].includes(String(c.teaching_approach || '').trim())
      ? String(c.teaching_approach).trim()
      : 'introduce_topic',
    error_diagnosis: String(c.error_diagnosis || (correct ? 'You identified the right entity.' : 'This answer likely mixed with a related concept.')).trim(),
    overlap_explainer: String(c.overlap_explainer || reason || 'Focus on clues that uniquely identify the expected answer.').trim(),
    key_clues: clues.length ? clues : [
      'Track the clue that uniquely identifies the answer.',
      'Use era and region to eliminate close alternatives.',
      'Prioritize named events and figures.',
      'Prefer titles and offices over broad topic similarity.'
    ],
    study_tip: String(c.study_tip || c.memory_hook || c.next_check_question || `Run a short drill on ${region}${era ? ` in ${era}` : ''} and stop on the first clue that rules out the closest lookalike.`).trim(),
    canonical_answer: canonicalAnswer,
    wiki_link: wikiLink,
    study_focus: { region, era, topic, icon },
    confidence
  };
}
function clearCoachCard() {
  const el = $('coach-card');
  if (!el) return;
  el.innerHTML = '';
  try { delete el.dataset.attempt; } catch { /* noop */ }
  el.style.display = 'none';
  schedulePracticeViewportFit();
}
function renderCoachCard(coach) {
  const el = $('coach-card');
  if (!el) return;
  if (!coach) { clearCoachCard(); return; }
  const focus = coach.study_focus || {};
  const explanationBullets = Array.isArray(coach.explanation_bullets) ? coach.explanation_bullets : [];
  const relatedFacts = Array.isArray(coach.related_facts) ? coach.related_facts : [];
  const clues = Array.isArray(coach.key_clues) ? coach.key_clues : [];
  const teachingApproach = String(coach.teaching_approach || '').trim() === 'diagnose_confusion'
    ? 'diagnose_confusion'
    : 'introduce_topic';
  const diagnosisLabel = teachingApproach === 'diagnose_confusion' ? 'Confusion Check' : 'Topic Introduction';
  const overlapLabel = teachingApproach === 'diagnose_confusion' ? 'Key Distinction' : 'Why This Wasn\'t It';
  const focusTitle = buildFocusTitle(focus);
  el.innerHTML = `
    <div class="coach-head">
      <div class="coach-icon">${escHtml(focus.icon || '📘')}</div>
      <div>
        <div class="coach-title">Coach</div>
        <div class="coach-focus">${escHtml(focusTitle)}</div>
        ${focus.topic ? `<div class="coach-focus-study-area coach-focus-study-area-compact"><b>Recommended study area:</b> ${escHtml(focus.topic)}</div>` : ''}
      </div>
      <div class="grow"></div>
      <div class="coach-confidence">${escHtml(String(coach.confidence || 'low').toUpperCase())}</div>
    </div>
    <div class="coach-section"><b>Summary:</b> ${escHtml(coach.summary || '')}</div>
    <div class="coach-section"><b>${diagnosisLabel}:</b> ${escHtml(coach.error_diagnosis || '')}</div>
    <div class="coach-section"><b>${overlapLabel}:</b> ${escHtml(coach.overlap_explainer || '')}</div>
    <div class="coach-section"><b>Why This Answer Fits:</b>${coachListHtml(explanationBullets)}</div>
    <div class="coach-section"><b>Key Clues:</b>${coachListHtml(clues)}</div>
    <div class="coach-section"><b>Related Facts:</b>${coachListHtml(relatedFacts)}</div>
    <div class="coach-section"><b>Study Tip:</b> ${escHtml(coach.study_tip || '')}</div>
    ${coachWikiHtml(coach)}
  `;
  el.style.display = 'block';
  schedulePracticeViewportFit();
}

const CoachNotebook = { records: [], loaded: false };
let CoachFocusSuggestions = [];
const COACH_CHAT_STARTERS = [
  { label: 'Explain a miss', prompt: 'Explain the most important missed topic from my recent practice.' },
  { label: 'Diagnose mistake', prompt: 'Diagnose the pattern behind my latest mistake and what clue I should have noticed.' },
  { label: 'Next practice', prompt: 'Recommend one next practice block and why it is the right next step.' }
];
const COACH_CHAT_TEACHER_STARTERS = [
  { label: 'Assign this set', prompt: 'How should I turn this question set into a focused assignment for my class?' },
  { label: 'Lesson brief', prompt: 'Build a teacher-ready mini lesson from the current Practice Hub topic.' },
  { label: 'Find gaps', prompt: 'What class skill gap would this practice set diagnose, and what should I assign after it?' }
];
const COACH_CHAT_ALLOWED_ACTIONS = new Set([
  'practice_due_now',
  'review_last_misses',
  'open_ai_notebook',
  'apply_top_focus',
  'generate_focus_drill',
  'start_current_session',
  'open_setup',
  'open_review',
  'open_library'
]);
const COACH_CHAT_NOTEBOOK_ACTIONS = new Set([
  'open_ai_notebook',
  'apply_top_focus',
  'generate_focus_drill'
]);
const COACH_CHAT_SIZE_PRESETS = {
  standard: 820,
  wide: 980,
  focus: 1140
};
const CoachChat = {
  open: false,
  busy: false,
  source: 'ready',
  messages: [],
  autoReasons: new Set(),
  recentIncorrect: null,
  currentStarters: [],
  suggestedReason: 'manual',
  workspaceCards: [],
  ui: {
    mode: 'auto',
    thinkingEnabled: false,
    size: 'standard',
    width: COACH_CHAT_SIZE_PRESETS.standard,
    fullscreen: false
  },
  resizing: null
};
const COACH_CHAT_STREAM_MIN_MS = 240;
const COACH_CHAT_STREAM_MAX_MS = 7000;
const COACH_CHAT_STREAM_MS_PER_WORD = 44;

function clampCoachChatWidth(value) {
  const min = 720;
  const max = Math.max(min, window.innerWidth - 32);
  const parsed = Number(value);
  return Math.max(min, Math.min(max, Number.isFinite(parsed) ? parsed : COACH_CHAT_SIZE_PRESETS.standard));
}

function loadCoachChatUiPrefs() {
  const accountSettings = getCurrentAccountSettings();
  try {
    const raw = JSON.parse(localStorage.getItem(COACH_CHAT_UI_KEY) || '{}');
    const sizeRaw = String(raw.size || '').trim();
    const size = sizeRaw === 'custom' || Object.prototype.hasOwnProperty.call(COACH_CHAT_SIZE_PRESETS, sizeRaw) ? sizeRaw : 'standard';
    const width = clampCoachChatWidth(raw.width || COACH_CHAT_SIZE_PRESETS[size] || COACH_CHAT_SIZE_PRESETS.standard);
    CoachChat.ui = {
      mode: 'auto',
      thinkingEnabled: !!accountSettings.assistant_thinking_enabled,
      size,
      width,
      fullscreen: !!raw.fullscreen
    };
  } catch {
    CoachChat.ui = {
      mode: 'auto',
      thinkingEnabled: !!accountSettings.assistant_thinking_enabled,
      size: 'standard',
      width: COACH_CHAT_SIZE_PRESETS.standard,
      fullscreen: false
    };
  }
}

function saveCoachChatUiPrefs() {
  try {
    localStorage.setItem(COACH_CHAT_UI_KEY, JSON.stringify({
      mode: 'auto',
      thinkingEnabled: !!CoachChat.ui.thinkingEnabled,
      size: CoachChat.ui.size,
      width: CoachChat.ui.width,
      fullscreen: CoachChat.ui.fullscreen
    }));
  } catch { /* noop */ }
}

function trimCoachChatMessages() {
  if (CoachChat.messages.length > 18) {
    CoachChat.messages.slice(0, CoachChat.messages.length - 18).forEach(stopCoachChatMessageStream);
    CoachChat.messages = CoachChat.messages.slice(-18);
  }
}

function coachChatStreamDuration(text = '') {
  const wordCount = coachChatStreamTokens(text).length;
  return Math.max(
    COACH_CHAT_STREAM_MIN_MS,
    Math.min(COACH_CHAT_STREAM_MAX_MS, 180 + wordCount * COACH_CHAT_STREAM_MS_PER_WORD)
  );
}

function coachChatStreamTokens(text = '') {
  return String(text || '').match(/\S+\s*/g) || [];
}

function isCoachChatMessageStreaming(message) {
  return !!message && message.role === 'assistant' && !!message.streaming;
}

function coachChatVisibleText(message) {
  if (!message || message.role !== 'assistant') return String(message?.text || '');
  return isCoachChatMessageStreaming(message) ? String(message.displayText || '') : String(message.text || '');
}

function coachChatStreamingCursorHtml() {
  return '<span aria-hidden="true" style="display:inline-block;min-width:0.55ch;margin-left:2px;color:#1f6fff;font-weight:700;opacity:0.9;">▍</span>';
}

function stopCoachChatMessageStream(message) {
  if (!message || typeof message !== 'object') return;
  if (message.streamFrame) cancelAnimationFrame(message.streamFrame);
  message.streamFrame = 0;
  message.streaming = false;
  if (typeof message.displayText !== 'string') message.displayText = String(message.text || '');
}

function stopAllCoachChatStreams() {
  CoachChat.messages.forEach(stopCoachChatMessageStream);
}

function startCoachChatMessageStream(message) {
  if (!message || message.role !== 'assistant') return;
  stopCoachChatMessageStream(message);
  const fullText = coachChatMessageMarkdownText(message);
  const streamTokens = coachChatStreamTokens(fullText);
  if (!fullText) {
    message.displayText = '';
    renderCoachChatMessages();
    return;
  }
  if (!getCurrentAccountSettings().assistant_stream_responses) {
    message.displayText = fullText;
    message.streaming = false;
    renderCoachChatMessages();
    return;
  }
  message.streaming = true;
  message.displayText = '';
  const startedAt = performance.now();
  const duration = coachChatStreamDuration(fullText);
  const step = (now) => {
    if (!CoachChat.messages.includes(message)) {
      stopCoachChatMessageStream(message);
      return;
    }
    const progress = Math.min(1, (now - startedAt) / duration);
    const nextTokenCount = Math.max(1, Math.min(streamTokens.length, Math.ceil(streamTokens.length * progress)));
    const nextText = streamTokens.slice(0, nextTokenCount).join('');
    if (nextText !== String(message.displayText || '')) {
      message.displayText = nextText;
      renderCoachChatMessages();
    }
    if (progress >= 1 || nextTokenCount >= streamTokens.length) {
      message.displayText = fullText;
      message.streaming = false;
      message.streamFrame = 0;
      renderCoachChatMessages();
      return;
    }
    message.streamFrame = requestAnimationFrame(step);
  };
  message.streamFrame = requestAnimationFrame(step);
}

function pushCoachChatMessage(message) {
  if (!message || typeof message !== 'object') return;
  CoachChat.messages.push(message);
  trimCoachChatMessages();
}

function coachChatFocusTitle(focus) {
  return buildFocusTitle(focus);
}

function getCoachChatRecentIncorrect() {
  const recent = CoachChat.recentIncorrect;
  if (!recent || (Date.now() - Number(recent.ts || 0)) > (30 * 60 * 1000)) return null;
  return {
    key: String(recent.key || '').trim(),
    title: String(recent.title || '').trim() || coachChatFocusTitle(recent),
    region: String(recent.region || '').trim(),
    era: String(recent.era || '').trim(),
    topic: String(recent.topic || '').trim(),
    reason: String(recent.reason || '').trim(),
    attemptId: String(recent.attemptId || '').trim()
  };
}

function readCoachChatSessions() {
  const raw = safeReadJson(KEY_SESS, []);
  return Array.isArray(raw) ? raw : [];
}

function normalizedFilterSelection(values, format = (value) => value) {
  const seen = new Set();
  const out = [];
  for (const raw of (values || [])) {
    const value = String(raw || '').trim();
    if (!value || seen.has(value)) continue;
    seen.add(value);
    out.push(format(value));
  }
  return out;
}

function getSetupFilterDetails() {
  const cats = Array.isArray(App.filters.cats) ? App.filters.cats : [];
  const eras = Array.isArray(App.filters.eras) ? App.filters.eras : [];
  const selectedRegions = normalizedFilterSelection(cats.length ? cats : (App.filters.cat ? [App.filters.cat] : []));
  const selectedEras = normalizedFilterSelection(eras.length ? eras : (App.filters.era ? [App.filters.era] : []), getEraName);
  const selectedSources = normalizedFilterSelection(App.filters.src ? [App.filters.src] : []);
  return {
    selectedRegions,
    selectedEras,
    selectedSources,
    regionSummary: selectedRegions.length ? selectedRegions.join(', ') : 'All regions',
    eraSummary: selectedEras.length ? selectedEras.join(', ') : 'All eras',
    sourceSummary: selectedSources.length ? selectedSources.join(', ') : 'All sources'
  };
}

function formatDetailedFilterSelection(label, values, allLabel) {
  if (!Array.isArray(values) || !values.length) return `${label}: ${allLabel}`;
  return `${label}: ${values.join(', ')}`;
}

function buildCoachChatSetupFilterText() {
  if (isWrongBankPracticeEnabled()) {
    const dueNow = srsDueList().length;
    const tracked = wrongRecords().length;
    return `Mistake Notebook review • Due now ${dueNow} • Total tracked ${tracked}`;
  }
  const cats = Array.isArray(App.filters.cats) ? App.filters.cats.filter(Boolean) : [];
  const eras = Array.isArray(App.filters.eras) ? App.filters.eras.filter(Boolean) : [];
  const filterCats = cats.length
    ? `${cats.length} region${cats.length === 1 ? '' : 's'}`
    : (App.filters.cat ? App.filters.cat : 'All regions');
  const filterEras = eras.length
    ? `${eras.length} era${eras.length === 1 ? '' : 's'}`
    : (App.filters.era ? getEraName(App.filters.era) : 'All eras');
  const filterSrc = App.filters.src ? App.filters.src : 'All sources';
  return `${filterCats} • ${filterEras} • ${filterSrc}`;
}

function buildCoachChatPracticeRecommendations(options = {}) {
  const topFocuses = Array.isArray(options.topFocuses) ? options.topFocuses : [];
  const topFocus = topFocuses[0] || null;
  const recent = options.recentIncorrect || null;
  const wrongDue = srsDueList().length;
  const wrongTotal = wrongRecords().length;
  const recentAccuracy = Number(options.recentAccuracy || 0);
  const totalSessions = Number(options.totalSessions || 0);
  const daysSinceLastSession = Number(options.daysSinceLastSession || 0);
  const currentLength = String(options.lengthLabel || '').trim() || 'current length';
  const currentFilters = buildCoachChatSetupFilterText();
  const out = [];
  const pushRecommendation = (rec) => {
    if (!rec?.id || out.some(item => item.id === rec.id)) return;
    out.push({
      id: String(rec.id).trim(),
      title: String(rec.title || '').trim(),
      priority: ['high', 'medium', 'low'].includes(String(rec.priority || '').trim()) ? String(rec.priority).trim() : 'medium',
      reason: String(rec.reason || '').trim(),
      evidence: String(rec.evidence || '').trim(),
      action_label: String(rec.action_label || '').trim(),
      action: rec.action || null
    });
  };

  if (recent?.title) {
    pushRecommendation({
      id: 'recover-last-miss',
      title: `Recover from ${recent.title}`,
      priority: 'high',
      reason: 'Your freshest miss is the most useful signal to fix before it becomes a repeating pattern.',
      evidence: recent.reason || `${recent.region || 'Current'} ${recent.era || ''}`.trim(),
      action_label: 'Build corrective drill',
      action: { kind: 'action', id: 'generate_focus_drill', focus_key: recent.key, label: `Generate ${recent.title}` }
    });
  }

  if (wrongDue > 0) {
    pushRecommendation({
      id: 'clear-due-wrong-bank',
      title: `Clear ${wrongDue} due mistake card${wrongDue === 1 ? '' : 's'}`,
      priority: wrongDue >= 3 ? 'high' : 'medium',
      reason: 'Due SRS cards are already scheduled for reinforcement, so they should come before adding more misses.',
      evidence: `${wrongDue} due now out of ${wrongTotal} tracked.`,
      action_label: 'Start due review',
      action: { kind: 'action', id: 'practice_due_now', label: 'Start due review' }
    });
  }

  if (topFocus?.key || topFocus?.title) {
    const title = topFocus.title || coachChatFocusTitle(topFocus);
    pushRecommendation({
      id: `train-focus-${topFocus.key || title}`,
      title: `Train ${title}`,
      priority: topFocus.priority || (recentAccuracy && recentAccuracy < 70 ? 'high' : 'medium'),
      reason: topFocus.reason || 'This is the clearest recurring focus from the mistake notebook and recent review context.',
      evidence: topFocus.action || `${currentLength} • ${currentFilters}`,
      action_label: topFocus.key ? 'Apply focus' : 'Ask for plan',
      action: topFocus.key
        ? { kind: 'action', id: 'apply_top_focus', focus_key: topFocus.key, label: `Apply ${title}` }
        : { kind: 'prompt', label: 'Build plan', prompt: `Build a targeted practice plan for ${title}.` }
    });
  }

  if (totalSessions <= 0) {
    pushRecommendation({
      id: 'baseline-session',
      title: 'Run one baseline mixed drill',
      priority: 'medium',
      reason: 'The coach needs one clean session before it can make stronger personal recommendations.',
      evidence: `${currentLength} • ${currentFilters}`,
      action_label: 'Start session',
      action: { kind: 'action', id: 'start_current_session', label: 'Start session' }
    });
  } else {
    pushRecommendation({
      id: 'mixed-transfer-check',
      title: daysSinceLastSession >= 2 ? 'Restart with a short mixed drill' : 'Finish with a mixed transfer check',
      priority: 'low',
      reason: 'A mixed block checks whether focused study is transferring under broader clue pressure.',
      evidence: recentAccuracy ? `Recent accuracy ${recentAccuracy}%.` : `${currentLength} • ${currentFilters}`,
      action_label: 'Start current session',
      action: { kind: 'action', id: 'start_current_session', label: 'Start session' }
    });
  }

  return out.filter(rec => rec.title && rec.reason).slice(0, 4);
}

function buildCoachChatStudyContext() {
  const sessions = readCoachChatSessions();
  const lastSession = sessions[0] || null;
  const recentSlice = sessions.slice(0, 5).filter(session => session?.total !== 0);
  const recentAccuracy = recentSlice.length
    ? Math.round(recentSlice.reduce((sum, session) => sum + Number(session?.acc || 0), 0) / recentSlice.length)
    : 0;
  const lastTs = Number(lastSession?.ts || 0);
  const daysSinceLastSession = lastTs ? Math.floor((Date.now() - lastTs) / 86400000) : 0;
  const topFocuses = buildCoachFocusSuggestions(CoachNotebook.records).slice(0, 4).map(focus => ({
    key: String(focus.key || '').trim(),
    title: String(focus.title || '').trim(),
    region: String(focus.region || '').trim(),
    era: String(focus.era || '').trim(),
    topic: String(focus.topic || '').trim(),
    priority: String(focus.priority || 'medium').trim(),
    reason: String(focus.reason || '').trim(),
    action: String(focus.action || '').trim()
  }));
  const recentIncorrect = getCoachChatRecentIncorrect();
  const set = getActiveSet();
  const availableCount = isWrongBankPracticeEnabled()
    ? (srsDueList().length || wrongRecords().length)
    : buildFilteredPoolFromSet(set).length;
  const lengthLabel = sessionLengthLabel(App.size, { availableCount });
  const practiceRecommendations = buildCoachChatPracticeRecommendations({
    topFocuses,
    recentIncorrect,
    recentAccuracy,
    daysSinceLastSession,
    totalSessions: sessions.length,
    lengthLabel
  });
  const activeView = document.querySelector('.view.active');
  return {
    current_view: String(activeView?.id || 'view-setup').trim(),
    practice_recommendations: practiceRecommendations,
    wrong_bank: {
      due_now: srsDueList().length,
      total: wrongRecords().length
    },
    coach_notebook: {
      total: Array.isArray(CoachNotebook.records) ? CoachNotebook.records.length : 0,
      open_lessons: Array.isArray(CoachNotebook.records) ? CoachNotebook.records.filter(record => !record.mastered).length : 0,
      top_focuses: topFocuses
    },
    session_history: {
      total_sessions: sessions.length,
      recent_accuracy: recentAccuracy,
      days_since_last_session: daysSinceLastSession,
      last_session: lastSession ? {
        accuracy: Number(lastSession.acc || 0),
        total: Number(lastSession.total || 0),
        correct: Number(lastSession.correct || 0),
        duration_seconds: Number(lastSession.dur || 0),
        timestamp: lastTs
      } : null
    },
    setup: {
      question_order: 'Random',
      wrong_bank: practiceWrongBankLabel(),
      length: lengthLabel,
      filters: buildCoachChatSetupFilterText()
    },
    active_set: {
      name: String(set?.name || '').trim(),
      item_count: Array.isArray(set?.items) ? set.items.length : 0
    },
    recent_incorrect: recentIncorrect ? {
      key: recentIncorrect.key,
      title: recentIncorrect.title,
      region: recentIncorrect.region,
      era: recentIncorrect.era,
      topic: recentIncorrect.topic,
      reason: recentIncorrect.reason,
      attempt_id: recentIncorrect.attemptId
    } : null
  };
}

function buildCoachChatSummary(snapshot) {
  const recentIncorrect = snapshot?.recent_incorrect;
  const topFocus = snapshot?.coach_notebook?.top_focuses?.[0];
  const primaryRecommendation = snapshot?.practice_recommendations?.[0] || null;
  if (isCoachChatTeacherRole()) {
    if (topFocus?.title) return `Teacher mode: turn ${topFocus.title} into class practice or a mini lesson.`;
    if (snapshot?.active_set?.name) return `Teacher mode: build assignments or lesson checks from ${snapshot.active_set.name}.`;
    return coachChatRoleCopy().summary;
  }
  if (CoachChat.ui.mode === 'knowledge') {
    return 'Ask for explanations, timelines, comparisons, or background on any IHBB topic.';
  }
  if (recentIncorrect?.title) {
    return `Last miss: ${recentIncorrect.title}.`;
  }
  if ((snapshot?.wrong_bank?.due_now || 0) > 0) {
    return `${snapshot.wrong_bank.due_now} mistake card${snapshot.wrong_bank.due_now === 1 ? '' : 's'} due now.`;
  }
  if (topFocus?.title) {
    return `Top notebook focus: ${topFocus.title}.`;
  }
  if (topRecommendation?.title) {
    return `Recommended: ${topRecommendation.title}.`;
  }
  if ((snapshot?.session_history?.total_sessions || 0) <= 0) {
    return 'No recent practice history yet.';
  }
  return CoachChat.ui.mode === 'auto'
    ? 'Ask for background on a topic or what to practice next. Auto will detect the better answer style.'
    : `Current setup: ${snapshot?.setup?.question_order || 'Random'} • Mistake notebook ${snapshot?.setup?.wrong_bank || 'No'} • ${snapshot?.setup?.filters || 'All filters'}`;
}

function updateCoachChatSourceLabel() {
  const sourceEl = $('coach-chat-source');
  if (!sourceEl) return;
  let label = 'Ready';
  if (CoachChat.busy) label = 'Thinking';
  else if (CoachChat.source === 'deepseek') label = 'Powered by DeepSeek';
  else if (CoachChat.source === 'fallback') label = 'Local fallback';
  sourceEl.textContent = `${label} • ${CoachChat.ui.thinkingEnabled ? 'Think On' : 'Think Off'}`;
}

function renderCoachChatStatus(snapshot) {
  const summaryEl = $('coach-chat-context-summary');
  if (summaryEl) {
    summaryEl.textContent = isCoachChatTeacherRole()
      ? 'Using your classes, assignments, and analytics'
      : 'Using your latest practice and Mistake Notebook';
  }

  const pillsEl = $('coach-chat-status-pills');
  if (pillsEl) {
    const pills = [];
    if (CoachChat.ui.thinkingEnabled) pills.push('Thinking model on');
    pills.push(`${assistantResponseDetailLabel(getCurrentAccountSettings().assistant_response_detail)} responses`);
    if ((snapshot?.wrong_bank?.due_now || 0) > 0) pills.push(`Mistakes due ${snapshot.wrong_bank.due_now}`);
    if ((snapshot?.coach_notebook?.open_lessons || 0) > 0) pills.push(`Notebook open ${snapshot.coach_notebook.open_lessons}`);
    if ((snapshot?.session_history?.recent_accuracy || 0) > 0) pills.push(`Recent accuracy ${snapshot.session_history.recent_accuracy}%`);
    if (snapshot?.practice_recommendations?.[0]?.priority) pills.push(`Recommendation ${snapshot.practice_recommendations[0].priority}`);
    if (!pills.length && snapshot?.active_set?.name) pills.push(snapshot.active_set.name);
    pillsEl.innerHTML = pills.length
      ? pills.slice(0, 3).map(text => `<span class="coach-chat-status-pill">${escHtml(text)}</span>`).join('')
      : '<span class="coach-chat-status-pill">Study help ready.</span>';
  }

  const noteEl = $('coach-chat-launcher-note');
  const countEl = $('coach-chat-launcher-count');
  if (noteEl) {
    if (snapshot?.recent_incorrect?.title) noteEl.textContent = 'Fix the last miss';
    else if ((snapshot?.wrong_bank?.due_now || 0) > 0) noteEl.textContent = `${snapshot.wrong_bank.due_now} due in Mistake Notebook`;
    else if ((snapshot?.coach_notebook?.open_lessons || 0) > 0) noteEl.textContent = `${snapshot.coach_notebook.open_lessons} notebook lesson${snapshot.coach_notebook.open_lessons === 1 ? '' : 's'}`;
    else noteEl.textContent = 'Ask for context or next steps';
  }
  if (countEl) {
    const count = Math.max(snapshot?.wrong_bank?.due_now || 0, snapshot?.coach_notebook?.open_lessons || 0);
    countEl.textContent = String(count || 0);
    countEl.classList.toggle('hidden', !count);
  }
}

function isCoachChatPristine() {
  return !CoachChat.busy && !CoachChat.messages.length;
}

function hasCoachChatUserQuestion() {
  return CoachChat.messages.some(message => String(message?.role || '').trim() === 'user');
}

function coachChatInputHasDraft() {
  return !!String($('coach-chat-input')?.value || '').trim();
}

function shouldShowCoachChatStarters() {
  return !!getCurrentAccountSettings().assistant_show_starters && !hasCoachChatUserQuestion() && !coachChatInputHasDraft();
}

function coachChatStarterBox() {
  return $('coach-chat-starter-box') || $('coach-chat-starters')?.closest('.coach-chat-starter-block');
}

function syncCoachChatStarterVisibility() {
  const block = coachChatStarterBox();
  if (!block) return;
  block.hidden = false;
  block.style.display = shouldShowCoachChatStarters() ? '' : 'none';
}

function hideCoachChatStarters() {
  const block = coachChatStarterBox();
  if (!block) return;
  block.hidden = false;
  block.style.display = 'none';
}

function limitCoachChatStarters(list = []) {
  return list.slice(0, isCoachChatPristine() ? 2 : 3);
}

function buildCoachChatStarters(snapshot = buildCoachChatStudyContext()) {
  const simpleTopic = String(
    snapshot?.recent_incorrect?.title
    || snapshot?.coach_notebook?.top_focuses?.[0]?.title
    || snapshot?.active_set?.name
    || 'the topic that needs the most attention'
  ).trim();
  if (isCoachChatTeacherRole()) {
    return [
      { label: 'Build an assignment', prompt: `Build a concise IHBB assignment for ${simpleTopic}, with clear instructions and a short teacher review checklist.` },
      { label: 'Prepare a mini lesson', prompt: `Prepare a teacher-ready mini lesson for ${simpleTopic}, including key facts, likely misconceptions, and one check for understanding.` }
    ];
  }
  return [
    { label: 'Plan my next drill', prompt: `Plan one focused IHBB drill for ${simpleTopic} and explain why it is my best next step.` },
    { label: 'Explain a history topic', prompt: `Explain ${simpleTopic} clearly, show the clue pattern I should remember, and give me one quick check for understanding.` }
  ];
  /* Legacy contextual starter variants remain below as a fallback reference. */
  const recent = snapshot?.recent_incorrect || null;
  const wrongDue = snapshot?.wrong_bank?.due_now || 0;
  const notebookOpen = snapshot?.coach_notebook?.open_lessons || 0;
  const topFocus = snapshot?.coach_notebook?.top_focuses?.[0] || null;
  const topFocusTitle = topFocus?.title || coachChatFocusTitle(topFocus);
  const primaryRecommendation = snapshot?.practice_recommendations?.[0] || null;
  const recentTitle = String(recent?.title || '').trim();
  const knowledgeTopic = recentTitle || topFocusTitle || snapshot?.active_set?.name || 'this topic';
  if (isCoachChatTeacherRole()) {
    if (CoachChat.ui.mode === 'knowledge') {
      return limitCoachChatStarters([
        { label: 'Teach it', prompt: `Explain ${knowledgeTopic} as a teacher-ready mini lesson with key clues and common misconceptions.` },
        { label: 'Exit ticket', prompt: `Write three quick exit-ticket questions for ${knowledgeTopic}.` },
        { label: 'Clue patterns', prompt: `What IHBB clue patterns should students know for ${knowledgeTopic}?` }
      ]);
    }
    if (topFocusTitle) {
      return limitCoachChatStarters([
        { label: 'Assign focus', prompt: `Turn ${topFocusTitle} into a focused class assignment plan.` },
        { label: 'Teach focus', prompt: `Build a 10-minute mini lesson for ${topFocusTitle}.` },
        { label: 'Check mastery', prompt: `Write a quick mastery check for ${topFocusTitle}.` }
      ]);
    }
    return limitCoachChatStarters(COACH_CHAT_TEACHER_STARTERS);
  }
  if (CoachChat.ui.mode === 'knowledge') {
    return limitCoachChatStarters([
      { label: 'Explain it', prompt: `Explain why ${knowledgeTopic} matters for IHBB clues.` },
      { label: 'Diagnose mix-ups', prompt: `What mistakes or mix-ups should I watch for around ${knowledgeTopic}?` },
      { label: 'Next practice', prompt: `What is one good practice step for ${knowledgeTopic}?` }
    ]);
  }
  if (CoachChat.suggestedReason === 'miss' && recentTitle) {
    return limitCoachChatStarters([
      { label: 'Last miss', prompt: `Why did I miss ${recentTitle}, and what should I practice next?` },
      { label: 'Clue diagnosis', prompt: `Which clue should have pointed me toward ${recentTitle}?` },
      { label: 'Corrective drill', prompt: `Recommend one corrective drill for ${recentTitle}.` }
    ]);
  }
  if (wrongDue >= 3) {
    return limitCoachChatStarters([
      { label: 'Mistake review first', prompt: `I have ${wrongDue} due mistake cards. Should I clear those before anything else?` },
      { label: 'After SRS', prompt: 'After I finish my due mistake cards, what should I train next?' },
      { label: 'Fresh drill', prompt: topFocusTitle ? `Turn ${topFocusTitle} into a fresh drill after my due review.` : 'Recommend the best fresh drill after my due mistake review.' }
    ]);
  }
  if ((CoachChat.suggestedReason === 'notebook' || notebookOpen > 0) && topFocusTitle) {
    return limitCoachChatStarters([
      { label: 'Notebook focus', prompt: `Which mistake notebook focus should I train next if ${topFocusTitle} keeps showing up?` },
      { label: 'From lesson to drill', prompt: `How should I turn ${topFocusTitle} into actual practice?` },
      { label: 'Best next move', prompt: `What is the single best next practice step for ${topFocusTitle}?` }
    ]);
  }
  if (topRecommendation?.title) {
    return limitCoachChatStarters([
      { label: 'Use recommendation', prompt: `Why is "${topRecommendation.title}" the best next practice step for me right now?` },
      { label: 'Make it concrete', prompt: `Turn "${topRecommendation.title}" into a short practice plan I can follow now.` },
      { label: 'Next step', prompt: 'Give me the single best next practice step from this recommendation.' }
    ]);
  }
  return limitCoachChatStarters(COACH_CHAT_STARTERS);
}

function renderCoachChatStarters(snapshot) {
  const startersEl = $('coach-chat-starters');
  if (!startersEl) return;
  CoachChat.currentStarters = buildCoachChatStarters(snapshot);
  if (window.IHBBCoachTabUI) {
    window.IHBBCoachTabUI.renderStarterActions(startersEl, CoachChat.currentStarters, escHtml);
    syncCoachChatStarterVisibility();
    return;
  }
  startersEl.innerHTML = CoachChat.currentStarters.map((starter, index) => `
    <button class="coach-chat-starter" type="button" data-starter-index="${index}">
      <span class="coach-chat-starter-label">${escHtml(starter.label || 'Suggested question')}</span>
      <span class="coach-chat-starter-text">${escHtml(starter.prompt || '')}</span>
    </button>
  `).join('');
  syncCoachChatStarterVisibility();
}

function renderCoachChatWorkspace(snapshot) {
  const el = $('coach-chat-workspace');
  if (!el) return;
  const topFocus = snapshot?.coach_notebook?.top_focuses?.[0] || null;
  const recent = snapshot?.recent_incorrect || null;
  const primaryRecommendation = snapshot?.practice_recommendations?.[0] || null;
  let simplePrimaryCard;
  if (isCoachChatTeacherRole()) {
    const topic = topFocus?.title || snapshot?.active_set?.name || 'your current question set';
    simplePrimaryCard = {
      title: `Plan from ${topic}`,
      copy: 'Turn the current material into one clear lesson or assignment move.',
      action: { kind: 'prompt', prompt: `Use ${topic} to recommend one practical class move, then outline the lesson or assignment so I can review it.` }
    };
  } else if (recent?.title) {
    simplePrimaryCard = {
      title: 'Review my last miss',
      copy: 'See why the clue pointed to the answer and how to catch it next time.',
      action: { kind: 'prompt', prompt: `Why did I miss ${recent.title}? Explain the clue I should have noticed and what I should do next.` }
    };
  } else if ((snapshot?.wrong_bank?.due_now || 0) > 0) {
    simplePrimaryCard = {
      title: `Plan my ${snapshot.wrong_bank.due_now}-card review`,
      copy: 'Turn the due queue into one clear, manageable practice block.',
      action: { kind: 'prompt', prompt: `Plan how I should review my ${snapshot.wrong_bank.due_now} due Mistake Notebook cards and what to practice afterward.` }
    };
  } else if (topFocus?.title) {
    simplePrimaryCard = {
      title: `Work on ${topFocus.title}`,
      copy: 'Use the strongest pattern from your saved mistake lessons.',
      action: { kind: 'prompt', prompt: `Explain why ${topFocus.title} is my top focus and give me one focused practice plan.` }
    };
  } else if (primaryRecommendation?.title) {
    simplePrimaryCard = {
      title: primaryRecommendation.title,
      copy: primaryRecommendation.reason || 'Start with the clearest recommendation from your recent practice.',
      action: { kind: 'prompt', prompt: `Explain why "${primaryRecommendation.title}" is my best next step and turn it into a short practice plan.` }
    };
  } else {
    simplePrimaryCard = {
      title: 'Choose my first drill',
      copy: 'Build a quick baseline so future advice can be more personal.',
      action: { kind: 'prompt', prompt: 'Choose a short baseline IHBB drill for me and explain what it will measure.' }
    };
  }
  CoachChat.workspaceCards = [simplePrimaryCard];
  if (window.IHBBCoachTabUI) {
    window.IHBBCoachTabUI.renderPrimaryAction(el, simplePrimaryCard, escHtml);
    return;
  }
  if (isCoachChatTeacherRole()) {
    const focusTitle = topFocus?.title || snapshot?.active_set?.name || 'current practice focus';
    const assignmentCard = {
      kicker: 'Assignment',
      title: 'Build class work',
      copy: 'Turn this set into homework.',
      action: { kind: 'prompt', label: 'Build assignment', prompt: `Turn ${focusTitle} into a concise IHBB assignment plan for my class.` }
    };
    const lessonCard = {
      kicker: 'Lesson prep',
      title: 'Teacher brief',
      copy: 'Explain and check mastery.',
      action: { kind: 'prompt', label: 'Prep lesson', prompt: `Build a teacher-ready mini lesson for ${focusTitle}, with key facts, misconceptions, and an exit ticket.` }
    };
    const libraryCard = {
      kicker: 'Question bank',
      title: 'Find material',
      copy: `${snapshot?.active_set?.item_count || 0} questions in set.`,
      action: { kind: 'action', id: 'open_library', label: 'Open Library', query: focusTitle }
    };
    const setupCard = {
      kicker: 'Builder',
      title: 'Adjust filters',
      copy: snapshot?.setup?.filters || 'Choose region and era.',
      action: { kind: 'action', id: 'open_setup', label: 'Open Setup' }
    };
    const cards = isCoachChatPristine()
      ? [assignmentCard, lessonCard]
      : [assignmentCard, lessonCard, libraryCard, setupCard];
    el.innerHTML = cards.map((card, index) => `
      <button class="coach-chat-workspace-card" type="button" data-workspace-index="${index}">
        <span class="coach-chat-workspace-kicker">${escHtml(card.kicker)}</span>
        <span class="coach-chat-workspace-title">${escHtml(card.title)}</span>
        <span class="coach-chat-workspace-copy">${escHtml(card.copy)}</span>
      </button>
    `).join('');
    CoachChat.workspaceCards = cards;
    return;
  }
  const knowledgeCard = {
    kicker: 'Ask',
    title: 'Explain a topic',
    copy: 'Explanation, mistake diagnosis, and next step.',
    action: {
      kind: 'prompt',
      label: 'Ask for context',
      prompt: topFocus?.title
        ? `Explain ${topFocus.title}, diagnose why I might miss it, and give me one next practice step.`
        : 'Explain the most important missed topic, diagnose the likely mistake, and give me one next practice step.'
    }
  };
  const topRecommendation = snapshot?.practice_recommendations?.[0] || null;
  const recommendationCard = topRecommendation
    ? {
      kicker: topRecommendation.priority === 'high' ? 'Top recommendation' : 'Recommended',
      title: topRecommendation.title,
      copy: topRecommendation.reason,
      action: topRecommendation.action || {
        kind: 'prompt',
        label: 'Ask why',
        prompt: `Explain why ${topRecommendation.title} is the best next practice step for me.`
      }
    }
    : null;
  const primaryCard = recommendationCard || ((snapshot?.wrong_bank?.due_now || 0) > 0
    ? {
      kicker: 'Next step',
      title: `Review ${snapshot.wrong_bank.due_now} due`,
      copy: 'Clear the due queue first.',
      action: { kind: 'action', id: 'practice_due_now', label: 'Start due review' }
    }
    : topFocus?.key
      ? {
        kicker: 'Next step',
        title: topFocus.title,
        copy: 'Top saved focus.',
        action: { kind: 'action', id: 'apply_top_focus', focus_key: topFocus.key, label: `Apply ${topFocus.title}` }
      }
      : {
        kicker: 'Next step',
        title: 'Start practice',
        copy: `${snapshot?.setup?.mode || 'Practice'} • ${snapshot?.setup?.length || 'Flexible'}`,
        action: { kind: 'action', id: 'start_current_session', label: 'Start session' }
      });
  const cards = isCoachChatPristine()
    ? [primaryCard, knowledgeCard]
    : [
      ...(recommendationCard ? [recommendationCard] : []),
      {
        kicker: 'Mistake Notebook',
        title: (snapshot?.wrong_bank?.due_now || 0) > 0 ? `Review ${snapshot.wrong_bank.due_now} due` : 'Mistake Notebook',
        copy: (snapshot?.wrong_bank?.due_now || 0) > 0 ? 'Best next review block' : 'Use after new misses',
        action: (snapshot?.wrong_bank?.due_now || 0) > 0
          ? { kind: 'action', id: 'practice_due_now', label: 'Start due review' }
          : { kind: 'prompt', label: 'Ask when to use it', prompt: 'When is due mistake review better than a fresh drill?' }
      },
      {
        kicker: 'Saved lessons',
        title: topFocus?.title || 'Open Notebook',
        copy: topFocus?.title ? 'Top saved focus' : `${snapshot?.coach_notebook?.open_lessons || 0} open lesson${(snapshot?.coach_notebook?.open_lessons || 0) === 1 ? '' : 's'}`,
        action: topFocus?.key
          ? { kind: 'action', id: 'apply_top_focus', focus_key: topFocus.key, label: `Apply ${topFocus.title}` }
          : { kind: 'action', id: 'open_ai_notebook', label: 'Open Notebook' }
      },
      {
        kicker: 'Current drill',
        title: 'Start practice',
        copy: `${snapshot?.setup?.mode || 'Practice'} • ${snapshot?.setup?.length || 'Flexible'}`,
        action: { kind: 'action', id: 'start_current_session', label: 'Start session' }
      },
      knowledgeCard
    ];
  el.innerHTML = cards.map((card, index) => `
    <button class="coach-chat-workspace-card" type="button" data-workspace-index="${index}">
      <span class="coach-chat-workspace-kicker">${escHtml(card.kicker)}</span>
      <span class="coach-chat-workspace-title">${escHtml(card.title)}</span>
      <span class="coach-chat-workspace-copy">${escHtml(card.copy)}</span>
    </button>
  `).join('');
  CoachChat.workspaceCards = cards;
}

function coachChatInlineMarkdownHtml(text = '') {
  return escHtml(text)
    .replace(/`([^`\n]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
}

function coachChatDividerHtml(label = '', options = {}) {
  const rawLabel = String(label || '').trim();
  const text = escHtml(rawLabel);
  const subtle = !!options.subtle;
  const lineColor = subtle ? 'rgba(31, 111, 255, 0.16)' : 'rgba(31, 111, 255, 0.28)';
  const textColor = subtle ? '#60748c' : '#36597f';
  const background = subtle ? 'rgba(246, 250, 255, 0.86)' : 'rgba(240, 247, 255, 0.96)';
  if (!rawLabel) {
    return `<div aria-hidden="true" style="height:1px;margin:2px 0 4px;background:linear-gradient(90deg, transparent, ${lineColor}, transparent);"></div>`;
  }
  return `
    <div style="display:flex;align-items:center;gap:10px;margin:2px 0 4px;">
      <span aria-hidden="true" style="flex:1;height:1px;background:linear-gradient(90deg, transparent, ${lineColor});"></span>
      <span style="padding:0 2px;font-size:${subtle ? '11px' : '12px'};font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:${textColor};background:${background};">${text}</span>
      <span aria-hidden="true" style="flex:1;height:1px;background:linear-gradient(90deg, ${lineColor}, transparent);"></span>
    </div>
  `;
}

function coachChatMarkdownHtml(text = '') {
  const raw = String(text || '').replace(/\r\n?/g, '\n').trim();
  if (!raw) return '';
  const html = [];
  const paragraphLines = [];
  const listItems = [];
  let listType = '';

  const flushParagraph = () => {
    if (!paragraphLines.length) return;
    html.push(`<p style="margin:0;color:#1a2c42;font-size:14px;line-height:1.72;">${paragraphLines.map(line => coachChatInlineMarkdownHtml(line)).join('<br>')}</p>`);
    paragraphLines.length = 0;
  };

  const flushList = () => {
    if (!listItems.length || !listType) return;
    html.push(`<${listType} style="margin:0;padding-left:20px;color:#24364d;display:grid;gap:6px;">${listItems.map(item => `<li style="line-height:1.7;">${coachChatInlineMarkdownHtml(item)}</li>`).join('')}</${listType}>`);
    listItems.length = 0;
    listType = '';
  };

  raw.split('\n').forEach(line => {
    const trimmed = line.trim();
    if (!trimmed) {
      flushParagraph();
      flushList();
      return;
    }
    const headingMatch = trimmed.match(/^(#{1,3})\s+(.*)$/);
    if (headingMatch) {
      flushParagraph();
      flushList();
      const level = Math.min(4, headingMatch[1].length + 1);
      const headingStyle = level === 2
        ? 'margin:0;color:#10243d;font-size:22px;font-weight:850;line-height:1.22;letter-spacing:-0.02em;'
        : level === 3
          ? 'margin:0;color:#10243d;font-size:18px;font-weight:820;line-height:1.28;'
          : 'margin:0;color:#17304a;font-size:16px;font-weight:800;line-height:1.34;';
      html.push(`<h${level} style="${headingStyle}">${coachChatInlineMarkdownHtml(headingMatch[2])}</h${level}>`);
      return;
    }
    const unorderedMatch = trimmed.match(/^[-*]\s+(.*)$/);
    const orderedMatch = trimmed.match(/^\d+\.\s+(.*)$/);
    if (unorderedMatch || orderedMatch) {
      flushParagraph();
      const nextType = unorderedMatch ? 'ul' : 'ol';
      if (listType && listType !== nextType) flushList();
      listType = nextType;
      listItems.push((unorderedMatch || orderedMatch)[1]);
      return;
    }
    flushList();
    paragraphLines.push(trimmed);
  });

  flushParagraph();
  flushList();
  return html.join('');
}

function coachChatMessageMarkdownText(message) {
  const actions = Array.isArray(message?.actions) ? message.actions : [];
  const highlights = Array.isArray(message?.highlights) ? message.highlights : [];
  const sections = Array.isArray(message?.sections) ? message.sections : [];
  const links = Array.isArray(message?.links) ? message.links : [];
  const followUps = Array.isArray(message?.followUps) ? message.followUps : [];
  const lines = ['---'];

  if (message?.title) lines.push('', `### ${String(message.title).trim()}`);
  if (message?.text) lines.push('', String(message.text).trim());
  if (highlights.length) {
    lines.push('', '### Highlights');
    highlights.forEach(item => lines.push(`- ${String(item || '').trim()}`));
  }
  sections.forEach(section => {
    const heading = String(section?.heading || '').trim();
    const body = String(section?.body || '').trim();
    if (!heading || !body) return;
    lines.push('', `### ${heading}`, body);
  });
  if (links.length) {
    lines.push('', '### References');
    links.forEach(link => {
      const label = String(link?.label || '').trim();
      const url = String(link?.url || '').trim();
      if (label && url) lines.push(`- [${label}](${url})`);
    });
  }
  if (followUps.length) {
    lines.push('', '### Follow-Up Prompts');
    followUps.forEach(followUp => {
      const label = String(followUp?.label || '').trim();
      const prompt = String(followUp?.prompt || '').trim();
      if (label && prompt) lines.push(`- ${label}: ${prompt}`);
    });
  }
  lines.push('', '---');
  if (actions.length) {
    lines.push('', '## Suggested Actions Start');
    actions.forEach((action, actionIndex) => {
      const label = String(action?.label || 'Run action').trim();
      const reason = String(action?.reason || 'Recommended from your current study state.').trim();
      lines.push(`${actionIndex + 1}. ${label}: ${reason}`);
    });
    lines.push('', '## End of Suggested Actions');
  }
  return lines.join('\n').trim();
}

function trimCoachAssistantText(value, max = 600) {
  const text = String(value || '').trim();
  if (!text || text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 3)).trim()}...`;
}

function coachChatNotebookTitle(message) {
  const raw = String(message?.title || message?.topic || 'Assistant guidance').replace(/\s+/g, ' ').trim();
  return trimCoachAssistantText(raw || 'Assistant guidance', 90);
}

function buildCoachChatNotebookRecord(message) {
  if (!message || message.role !== 'assistant') return null;
  const markdown = coachChatMessageMarkdownText(message);
  if (!markdown) return null;
  const title = coachChatNotebookTitle(message);
  const text = String(message.text || '').trim();
  const highlights = Array.isArray(message.highlights) ? message.highlights : [];
  const sections = Array.isArray(message.sections) ? message.sections : [];
  const bullets = [
    ...highlights,
    ...sections.map(section => `${String(section?.heading || '').trim()}: ${String(section?.body || '').trim()}`),
    text
  ].map(item => trimCoachAssistantText(item, 500)).filter(Boolean).slice(0, 5);
  const summary = trimCoachAssistantText(text || title, 240);
  const existingAttemptId = String(message.savedNotebookAttemptId || '').trim();
  return normalizeCoachAttemptRecord({
    client_attempt_id: existingAttemptId || `assistant_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    client_session_id: 'assistant-reply',
    question_id: '',
    question_text: `Saved assistant reply: ${title}`,
    expected_answer: title,
    user_answer: 'Saved from DeepSeek assistant reply',
    correct: false,
    reason: trimCoachAssistantText(markdown, 8000),
    category: 'AI Notebook',
    era: '',
    source: 'assistant-reply',
    focus_topic: title,
    mastered: false,
    mastered_at: null,
    created_at: new Date().toISOString(),
    coach: {
      summary: summary ? `Saved assistant guidance: ${summary}` : 'Saved assistant guidance.',
      error_diagnosis: 'Saved from the DeepSeek assistant for later review.',
      overlap_explainer: 'Use this note as a study reference or as a starting point for a focused drill.',
      explanation_bullets: bullets.length ? bullets : [trimCoachAssistantText(markdown, 500)],
      key_clues: [
        'Review the saved guidance before your next practice run.',
        'Turn the guidance into one concrete study action.'
      ],
      related_facts: [],
      study_tip: 'Mark this note mastered after you can explain the idea without rereading it.',
      canonical_answer: title,
      wiki_link: '',
      study_focus: {
        region: 'AI Notebook',
        era: '',
        topic: title,
        icon: 'AI'
      },
      confidence: 'medium'
    }
  });
}

function saveCoachChatMessageToNotebook(messageIndex) {
  const message = CoachChat.messages?.[messageIndex];
  const record = buildCoachChatNotebookRecord(message);
  if (!record) {
    toast('There is no assistant answer to save yet');
    return;
  }
  message.savedNotebookAttemptId = record.client_attempt_id;
  upsertCoachLocal(record);
  CoachNotebook.records = [
    record,
    ...CoachNotebook.records.filter(item => String(item?.client_attempt_id || '') !== record.client_attempt_id)
  ].slice(0, 300);
  CoachNotebook.loaded = true;
  renderCoachNotebook();
  syncCoachAttempt(record);
  toast('Assistant reply saved to Mistake Notebook');
}

function coachChatTeacherGuidanceTitle(message) {
  const raw = String(message?.title || message?.topic || 'Assistant guidance').replace(/\s+/g, ' ').trim();
  return `Guidance: ${trimCoachAssistantText(raw || 'Assistant guidance', 78)}`;
}

function writeTeacherClassGuidanceDraftFromCoachMessage(message) {
  const body = coachChatMessageMarkdownText(message);
  if (!body) return false;
  try {
    localStorage.setItem(teacherClassGuidanceDraftKey(), JSON.stringify({
      title: coachChatTeacherGuidanceTitle(message),
      body,
      classId: '',
      source: 'practice-hub-assistant',
      created_at: new Date().toISOString()
    }));
    return true;
  } catch {
    return false;
  }
}

function sendCoachChatGuidanceToClass(messageIndex) {
  const message = CoachChat.messages?.[messageIndex];
  if (!isCoachChatTeacherRole()) {
    toast('Class sending is available for teacher accounts');
    return;
  }
  if (!message || message.role !== 'assistant' || !writeTeacherClassGuidanceDraftFromCoachMessage(message)) {
    toast('Could not prepare this guidance for class');
    return;
  }
  closeCoachChat({ manual: false });
  toast('Opening teacher dashboard with guidance draft');
  setTimeout(() => {
    window.location.href = 'teacher.html#assistant-class-draft';
  }, 220);
}

function coachChatMessageHtml(message, index) {
  const metaLabel = message.role === 'user'
    ? 'You'
    : (message.source === 'deepseek' ? 'Powered by DeepSeek' : 'Local fallback');
  const streaming = isCoachChatMessageStreaming(message);
  const visibleText = coachChatVisibleText(message);
  const actions = Array.isArray(message.actions) ? message.actions : [];
  const highlights = Array.isArray(message.highlights) ? message.highlights : [];
  const sections = Array.isArray(message.sections) ? message.sections : [];
  const links = Array.isArray(message.links) ? message.links : [];
  const followUps = Array.isArray(message.followUps) ? message.followUps : [];
  const blockStyle = 'display:grid;gap:12px;padding:14px 15px;border-radius:20px;border:1px solid rgba(15, 23, 42, 0.08);background:linear-gradient(180deg, rgba(255,255,255,0.97), rgba(246,250,255,0.9));box-shadow:inset 0 1px 0 rgba(255,255,255,0.85), 0 18px 28px -24px rgba(15,23,42,0.14);';
  const markdownWrapStyle = 'display:grid;gap:10px;';
  const teacherToolHtml = isCoachChatTeacherRole()
    ? `<button class="coach-chat-tool" type="button" data-message-index="${index}" data-tool="send-class">Send this to class</button>`
    : '';
  const toolsHtml = message.role === 'assistant' && !streaming ? `
    <div class="coach-chat-message-tools">
      <button class="coach-chat-tool" type="button" data-message-index="${index}" data-tool="copy">Copy markdown</button>
      <button class="coach-chat-tool" type="button" data-message-index="${index}" data-tool="save-notebook">Save to Mistake Notebook</button>
      ${teacherToolHtml}
      <button class="coach-chat-tool" type="button" data-message-index="${index}" data-tool="shorter" ${CoachChat.busy ? 'disabled' : ''}>Make this shorter</button>
      <button class="coach-chat-tool" type="button" data-message-index="${index}" data-tool="expand" ${CoachChat.busy ? 'disabled' : ''}>Expand this</button>
    </div>
  ` : '';
  return `
    <div class="coach-chat-message ${message.role === 'user' ? 'user' : 'assistant'}">
      <div class="coach-chat-message-meta">
        <span>${escHtml(metaLabel)}</span>
        <span>${escHtml(message.role === 'user' ? 'Prompt' : (message.mode === 'knowledge' ? 'Knowledge brief' : 'Practice advice'))}</span>
      </div>
      ${message.role === 'assistant' ? `
        <div class="coach-chat-block coach-chat-result-block" style="${blockStyle}">
          ${coachChatDividerHtml()}
          ${!streaming && message.title ? `<h3 class="coach-chat-message-title" style="margin:0;color:#0f223a;font-size:20px;font-weight:850;line-height:1.25;letter-spacing:-0.02em;">${escHtml(message.title)}</h3>` : ''}
          ${(visibleText || streaming) ? `<div class="coach-chat-markdown coach-chat-message-text" style="${markdownWrapStyle}">${coachChatMarkdownHtml(visibleText || '')}${streaming ? coachChatStreamingCursorHtml() : ''}</div>` : ''}
          ${!streaming && highlights.length ? `
            ${coachChatDividerHtml('Quick Context', { subtle: true })}
            <div class="coach-chat-highlights">${highlights.map(item => `<span class="coach-chat-highlight">${escHtml(item)}</span>`).join('')}</div>
          ` : ''}
          ${!streaming && sections.length ? `<div class="coach-chat-sections">${sections.map(section => `
            <div class="coach-chat-section-card">
              <h4 style="margin:0;color:#10243d;font-size:17px;font-weight:820;line-height:1.28;">${escHtml(section.heading)}</h4>
              <div class="coach-chat-markdown" style="${markdownWrapStyle}">${coachChatMarkdownHtml(section.body || '')}</div>
            </div>
          `).join('')}</div>` : ''}
          ${!streaming && links.length ? `
            ${coachChatDividerHtml('References', { subtle: true })}
            <div class="coach-chat-links">${links.map(link => `
              <a class="coach-chat-link-card" href="${escHtml(link.url)}" target="_blank" rel="noopener noreferrer">${escHtml(link.label)}</a>
            `).join('')}</div>
          ` : ''}
          ${!streaming && followUps.length ? `
            ${coachChatDividerHtml('Follow-Up Prompts', { subtle: true })}
            <div class="coach-chat-followups">${followUps.map((followUp, followUpIndex) => `
              <button class="coach-chat-followup" type="button" data-message-index="${index}" data-followup-index="${followUpIndex}">${escHtml(followUp.label)}</button>
            `).join('')}</div>
          ` : ''}
          ${coachChatDividerHtml()}
        </div>
        ${!streaming && actions.length ? `
          <div class="coach-chat-block coach-chat-action-block" style="${blockStyle}">
            ${coachChatDividerHtml('Suggested Actions Start')}
            <div class="coach-chat-actions">
              ${actions.map((action, actionIndex) => `
                <button class="coach-chat-action" type="button" data-message-index="${index}" data-action-index="${actionIndex}">
                  <span class="coach-chat-action-label">${escHtml(action.label || 'Run action')}</span>
                  <span class="coach-chat-action-reason">${escHtml(action.reason || 'Recommended from your current study state.')}</span>
                </button>
              `).join('')}
            </div>
            ${coachChatDividerHtml('End of Suggested Actions')}
          </div>
        ` : ''}
      ` : `<p class="coach-chat-message-text">${escHtml(message.text || '')}</p>`}
      ${toolsHtml}
    </div>
  `;
}

function scrollCoachChatToBottom() {
  const bodyEl = $('coach-chat-body');
  const messagesEl = $('coach-chat-messages');
  if (bodyEl) bodyEl.scrollTop = bodyEl.scrollHeight;
  if (messagesEl) messagesEl.scrollTop = messagesEl.scrollHeight;
}

function queueCoachChatScrollToBottom() {
  scrollCoachChatToBottom();
  requestAnimationFrame(() => {
    scrollCoachChatToBottom();
    requestAnimationFrame(scrollCoachChatToBottom);
  });
  setTimeout(scrollCoachChatToBottom, 80);
}

function renderCoachChatMessages() {
  const messagesEl = $('coach-chat-messages');
  if (!messagesEl) return;
  if (window.IHBBCoachTabUI) {
    window.IHBBCoachTabUI.renderMessages({
      element: messagesEl,
      messages: CoachChat.messages,
      busy: CoachChat.busy,
      role: isCoachChatTeacherRole() ? 'teacher' : 'student',
      escapeHtml: escHtml,
      isStreaming: isCoachChatMessageStreaming,
      visibleText: coachChatVisibleText,
      renderText: (text, streaming) => `<div class="coach-chat-markdown coach-chat-message-text">${coachChatMarkdownHtml(text || '')}${streaming ? coachChatStreamingCursorHtml() : ''}</div>`,
      renderSectionBody: body => `<div class="coach-chat-markdown">${coachChatMarkdownHtml(body || '')}</div>`,
      busyText: isCoachChatTeacherRole()
        ? 'Reviewing your class and assignment context…'
        : 'Reviewing your recent practice and Mistake Notebook…'
    });
    window.IHBBCoachTabUI.syncState($('coach-chat-sidebar'), CoachChat.messages, CoachChat.busy);
    scrollCoachChatToBottom();
    return;
  }
  const html = CoachChat.messages.map((message, index) => coachChatMessageHtml(message, index)).join('');
  const busyHtml = CoachChat.busy ? `
    <div class="coach-chat-message assistant coach-chat-thinking">
      <div class="coach-chat-message-meta">
        <span>Coach</span>
        <span>Thinking</span>
      </div>
      <div class="coach-chat-thinking-bubble">
        <div class="coach-chat-thinking-dots" aria-hidden="true"><span></span><span></span><span></span></div>
        <div class="coach-chat-loading">${CoachChat.ui.thinkingEnabled ? coachChatRoleCopy().loadingThinking : coachChatRoleCopy().loadingFast}</div>
      </div>
    </div>
  ` : '';
  messagesEl.innerHTML = html || busyHtml
    ? `${html}${busyHtml}`
    : `<div class="coach-chat-empty">
        <div class="coach-chat-empty-title">${escHtml(coachChatRoleCopy().emptyTitle)}</div>
        <p class="coach-chat-empty-text">${escHtml(coachChatRoleCopy().emptyText)}</p>
      </div>`;
  scrollCoachChatToBottom();
}

function setCoachChatOpenState(open) {
  CoachChat.open = !!open;
  const launcher = $('coach-chat-launcher');
  const sidebar = $('coach-chat-sidebar');
  const backdrop = $('coach-chat-backdrop');
  if (sidebar?.dataset.coachSurface === 'tab') {
    sidebar.classList.remove('open', 'fullscreen');
    sidebar.removeAttribute('aria-hidden');
    window.IHBBCoachTabUI?.syncState(sidebar, CoachChat.messages, CoachChat.busy);
    document.body.classList.remove('coach-chat-open', 'coach-chat-resizing');
    return;
  }
  if (launcher) launcher.setAttribute('aria-expanded', CoachChat.open ? 'true' : 'false');
  if (sidebar) {
    sidebar.classList.toggle('open', CoachChat.open);
    sidebar.classList.toggle('fullscreen', !!CoachChat.ui.fullscreen);
    sidebar.setAttribute('aria-hidden', CoachChat.open ? 'false' : 'true');
    sidebar.dataset.chatPristine = isCoachChatPristine() ? 'true' : 'false';
    sidebar.dataset.chatAsked = hasCoachChatUserQuestion() ? 'true' : 'false';
    sidebar.style.setProperty('--coach-chat-width', `${clampCoachChatWidth(CoachChat.ui.width)}px`);
  }
  if (backdrop) backdrop.hidden = !CoachChat.open;
  document.body.classList.toggle('coach-chat-open', CoachChat.open);
}

function renderCoachChatChrome() {
  const snapshot = buildCoachChatStudyContext();
  syncCoachChatRoleChrome();
  renderCoachChatStatus(snapshot);
  renderCoachChatWorkspace(snapshot);
  renderCoachChatStarters(snapshot);
  renderCoachChatMessages();
  updateCoachChatSourceLabel();
  setCoachChatOpenState(CoachChat.open);
  const sendBtn = $('coach-chat-send');
  const hintEl = $('coach-chat-hint');
  const sizeButtons = Array.from(document.querySelectorAll('#coach-chat-size-presets .coach-chat-size-btn'));
  const fullBtn = $('coach-chat-fullscreen');
  const thinkingBtn = $('coach-chat-thinking-toggle');
  if (sendBtn) sendBtn.disabled = !!CoachChat.busy;
  if (hintEl) {
    hintEl.textContent = isCoachChatTeacherRole()
      ? 'Coach uses your class context to personalize plans.'
      : 'Coach uses your recent practice to personalize answers.';
  }
  sizeButtons.forEach(button => {
    const active = String(button.dataset.size || '') === CoachChat.ui.size && !CoachChat.ui.fullscreen;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
  if (thinkingBtn) {
    thinkingBtn.classList.toggle('active', !!CoachChat.ui.thinkingEnabled);
    thinkingBtn.setAttribute('aria-pressed', CoachChat.ui.thinkingEnabled ? 'true' : 'false');
    thinkingBtn.textContent = `Detailed Reasoning: ${CoachChat.ui.thinkingEnabled ? 'On' : 'Off'}`;
  }
  if (fullBtn) {
    fullBtn.textContent = CoachChat.ui.fullscreen ? 'Windowed' : 'Full Screen';
    fullBtn.setAttribute('aria-pressed', CoachChat.ui.fullscreen ? 'true' : 'false');
  }
}

function coachChatModeLabel(mode = 'auto') {
  if (mode === 'knowledge') return 'Knowledge';
  if (mode === 'coach') return 'Coach';
  return 'Auto';
}

function normalizeCoachChatIntentText(value = '') {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

const COACH_CHAT_COACH_TERMS = [
  'wrong bank', 'srs', 'notebook', 'ai notebook', 'lesson', 'coach',
  'practice', 'drill', 'session', 'review', 'setup', 'focus',
  'due card', 'due now', 'assignment', 'next step', 'next steps',
  'next move', 'future step', 'future steps', 'study plan', 'practice plan'
];
const COACH_CHAT_KNOWLEDGE_TERMS = [
  'explain', 'define', 'describe', 'summarize', 'summary', 'timeline',
  'compare', 'contrast', 'significance', 'importance', 'overview',
  'background', 'concept', 'cause', 'causes', 'effect', 'effects',
  'turning point', 'detail', 'details', 'in detail', 'teach me',
  'help me understand', 'break down', 'elaborate', 'deeper', 'more context'
];
const COACH_CHAT_COACH_PATTERNS = [
  /\bwhat should i\b/,
  /\bwhat do i do next\b/,
  /\bwhat should i do next\b/,
  /\bwhat should i practice next\b/,
  /\bhow should i\b/,
  /\bshould i use\b/,
  /\bnext step\b/,
  /\bnext steps\b/,
  /\bnext move\b/,
  /\bfuture step\b/,
  /\bfuture steps\b/,
  /\bbuild me\b.*\b(plan|drill|session)\b/,
  /\bmake me\b.*\b(plan|drill|session)\b/,
  /\bturn this into\b.*\b(plan|drill|session)\b/
];
const COACH_CHAT_KNOWLEDGE_PATTERNS = [
  /\bwho (is|was|were|are|did|do|does)\b/,
  /\bwhat (is|was|were|are|did|do|does|happened|caused)\b/,
  /\bwhen (did|was|were|is|are)\b/,
  /\bwhere (is|was|were|did)\b/,
  /\bwhy\b/,
  /\bhow (did|do|does|was|were|is|are)\b/,
  /\btell me about\b/,
  /\bgive me (?:a )?timeline of\b/,
  /\bwhat is the significance of\b/,
  /\bwhat was the significance of\b/,
  /\bwhat caused\b/,
  /\bwhat were the causes of\b/,
  /\bwhat happened in\b/
];

function countCoachChatIntentHits(message = '', patterns = []) {
  return patterns.reduce((total, pattern) => total + (pattern.test(message) ? 1 : 0), 0);
}

function countCoachChatTermHits(message = '', terms = []) {
  return terms.reduce((total, term) => total + (message.includes(term) ? 1 : 0), 0);
}

function analyzeCoachChatIntent(message = '') {
  const normalized = normalizeCoachChatIntentText(message);
  const coachPatternHits = countCoachChatIntentHits(normalized, COACH_CHAT_COACH_PATTERNS);
  const knowledgePatternHits = countCoachChatIntentHits(normalized, COACH_CHAT_KNOWLEDGE_PATTERNS);
  const coachTermHits = countCoachChatTermHits(normalized, COACH_CHAT_COACH_TERMS);
  const knowledgeTermHits = countCoachChatTermHits(normalized, COACH_CHAT_KNOWLEDGE_TERMS);

  return {
    normalized,
    coachScore: coachPatternHits * 3 + coachTermHits,
    knowledgeScore: knowledgePatternHits * 4 + knowledgeTermHits,
    strongCoach: coachPatternHits > 0,
    strongKnowledge: knowledgePatternHits > 0
  };
}

function resolveCoachChatMode(message = '', snapshot = buildCoachChatStudyContext()) {
  if (CoachChat.ui.mode === 'coach' || CoachChat.ui.mode === 'knowledge') return CoachChat.ui.mode;
  const intent = analyzeCoachChatIntent(message);
  if (!intent.normalized) return 'coach';
  if (intent.knowledgeScore > intent.coachScore) return 'knowledge';
  if (intent.coachScore > intent.knowledgeScore) {
    if (intent.strongKnowledge && intent.coachScore - intent.knowledgeScore <= 2) return 'knowledge';
    return 'coach';
  }
  if (intent.strongKnowledge && !intent.strongCoach) return 'knowledge';
  if (intent.strongCoach && !intent.strongKnowledge) return 'coach';
  if (intent.knowledgeScore > 0) return 'knowledge';
  if (!(snapshot?.session_history?.total_sessions || 0) && !(snapshot?.coach_notebook?.total || 0)) return 'knowledge';
  return 'coach';
}

function coachChatTopicFromMessage(message = '', snapshot = buildCoachChatStudyContext(), resolvedMode = resolveCoachChatMode(message, snapshot)) {
  const raw = String(message || '').trim();
  const intent = analyzeCoachChatIntent(raw);
  const recentTitle = String(snapshot?.recent_incorrect?.title || '').trim();
  const topFocusTitle = String(snapshot?.coach_notebook?.top_focuses?.[0]?.title || '').trim();
  if (!raw) return resolvedMode === 'knowledge' ? (recentTitle || topFocusTitle) : recentTitle;
  if (resolvedMode !== 'knowledge' && intent.coachScore > 0 && intent.knowledgeScore === 0) return recentTitle || topFocusTitle;
  const prompt = raw
    .replace(/^[^a-zA-Z0-9]*(who|what|when|where|why|how)\s+(is|was|were|are|did|do|does)\s+/i, '')
    .replace(/^(explain|define|describe|outline|summarize|compare|contrast|tell me about|give me (a )?timeline of|what is the significance of|what was the significance of|what caused|what were the causes of|what happened in)\s+/i, '')
    .replace(/^(what should i (study|practice|review|learn|work on|do)( next)?( about| for)?\s*)/i, '')
    .replace(/^(how should i (study|practice|train|review|use|approach|learn)\s+)/i, '')
    .replace(/^(should i use\s+)/i, '')
    .replace(/^(build me|make me|turn this into)\s+(a\s+)?(short\s+)?(study plan|practice plan|plan|drill|session)\s+(for|on)\s+/i, '')
    .replace(/[?.!]+$/g, '')
    .trim();
  if (!prompt) return recentTitle || topFocusTitle;
  const normalizedIntent = analyzeCoachChatIntent(prompt);
  if (resolvedMode !== 'knowledge' && normalizedIntent.coachScore > 0 && normalizedIntent.knowledgeScore === 0) {
    return recentTitle || topFocusTitle;
  }
  return prompt || recentTitle || topFocusTitle;
}

function coachChatWikipediaLink(topic = '') {
  const clean = String(topic || '').trim().replace(/[?.!]+$/g, '');
  if (!clean) return '';
  return `https://en.wikipedia.org/wiki/${encodeURIComponent(clean.replace(/\s+/g, '_'))}`;
}

function coachChatAction(id, label, reason, options = {}) {
  const action = { id, label, reason };
  const key = String(options?.focus_key || options?.focusKey || '').trim();
  const query = String(options?.query || '').trim();
  if (key) action.focus_key = key;
  if (query) action.query = query;
  return action;
}

function dedupeCoachChatActions(actions) {
  const out = [];
  const seen = new Set();
  for (const action of (actions || [])) {
    const id = String(action?.id || '').trim();
    if (!COACH_CHAT_ALLOWED_ACTIONS.has(id)) continue;
    const focusKey = String(action?.focus_key || '').trim();
    const query = String(action?.query || '').trim();
    const key = `${id}|${focusKey}|${query}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id,
      label: String(action?.label || '').trim() || id.replace(/_/g, ' '),
      reason: String(action?.reason || '').trim() || 'Recommended from your current study context.',
      focus_key: focusKey,
      query
    });
  }
  return out.slice(0, 3);
}

function coachChatTopicTokens(value = '') {
  return Array.from(new Set(
    normalizeCoachChatIntentText(value)
      .split(' ')
      .map(token => token.trim())
      .filter(token => token.length >= 3)
  ));
}

function coachChatTopicsOverlap(left = '', right = '') {
  const leftTokens = coachChatTopicTokens(left);
  const rightTokens = new Set(coachChatTopicTokens(right));
  const normalizedLeft = normalizeCoachChatIntentText(left);
  const normalizedRight = normalizeCoachChatIntentText(right);
  if (!leftTokens.length || !rightTokens.size) {
    return !!normalizedLeft && !!normalizedRight && (
      normalizedLeft.includes(normalizedRight) || normalizedRight.includes(normalizedLeft)
    );
  }
  if (normalizedLeft.includes(normalizedRight) || normalizedRight.includes(normalizedLeft)) return true;
  let hits = 0;
  leftTokens.forEach(token => {
    if (rightTokens.has(token)) hits += 1;
  });
  return hits >= Math.min(2, Math.max(1, Math.min(leftTokens.length, rightTokens.size)));
}

function coachChatMessageAskedForNotebook(message = '') {
  return /\b(ai notebook|notebook|lesson|lessons|coach)\b/.test(normalizeCoachChatIntentText(message));
}

function coachChatMessageAskedForStudyActions(message = '') {
  const intent = analyzeCoachChatIntent(message);
  return intent.coachScore > 0 || /\b(next step|next steps|next move|study plan|practice plan)\b/.test(intent.normalized);
}

function coachChatFindFocusByKey(snapshot = buildCoachChatStudyContext(), focusKey = '') {
  const key = String(focusKey || '').trim();
  if (!key) return null;
  const recent = snapshot?.recent_incorrect || null;
  if (String(recent?.key || '').trim() === key) return recent;
  return Array.isArray(snapshot?.coach_notebook?.top_focuses)
    ? snapshot.coach_notebook.top_focuses.find(focus => String(focus?.key || '').trim() === key) || null
    : null;
}

function filterCoachChatActionsByContext(actions, mode, topic, message, snapshot = buildCoachChatStudyContext()) {
  const deduped = dedupeCoachChatActions(actions);
  const askedForNotebook = coachChatMessageAskedForNotebook(message);
  const askedForStudyActions = coachChatMessageAskedForStudyActions(message);
  return deduped.filter(action => {
    if (!COACH_CHAT_NOTEBOOK_ACTIONS.has(String(action?.id || '').trim())) return true;
    if (askedForNotebook) return true;
    if (mode === 'knowledge') return false;
    if (askedForStudyActions) return true;
    if (
      coachChatTopicsOverlap(action?.query || '', topic) ||
      coachChatTopicsOverlap(action?.label || '', topic) ||
      coachChatTopicsOverlap(action?.reason || '', topic)
    ) {
      return true;
    }
    const focus = coachChatFindFocusByKey(snapshot, action?.focus_key || '');
    return !!focus && [
      focus?.title,
      focus?.topic,
      focus?.region,
      focus?.era,
      focus?.reason
    ].some(value => coachChatTopicsOverlap(value || '', topic));
  }).slice(0, 3);
}

function normalizeCoachChatSections(raw) {
  return Array.isArray(raw)
    ? raw.map(section => {
      const heading = String(section?.heading || section?.title || '').trim();
      const body = String(section?.body || section?.text || section?.content || '').trim();
      return heading && body ? { heading, body } : null;
    }).filter(Boolean).slice(0, 4)
    : [];
}

function normalizeCoachChatLinks(raw) {
  return Array.isArray(raw)
    ? raw.map(link => {
      const label = String(link?.label || link?.title || '').trim();
      const url = String(link?.url || '').trim();
      if (!label || !/^https:\/\//i.test(url)) return null;
      return { label, url, kind: String(link?.kind || link?.type || 'reference').trim() || 'reference' };
    }).filter(Boolean).slice(0, 4)
    : [];
}

function normalizeCoachChatFollowUps(raw) {
  return Array.isArray(raw)
    ? raw.map(item => {
      const label = String(item?.label || item?.title || '').trim();
      const prompt = String(item?.prompt || item?.message || '').trim();
      return label && prompt ? { label, prompt } : null;
    }).filter(Boolean).slice(0, 4)
    : [];
}

function normalizeCoachChatHighlights(raw) {
  return Array.isArray(raw)
    ? raw.map(item => String(item || '').trim()).filter(Boolean).slice(0, 4)
    : [];
}

function coachChatReplyHasDeepSeekContent(raw) {
  if (!raw || typeof raw !== 'object') return false;
  return !!(
    String(raw.title || '').trim() ||
    String(raw.topic || '').trim() ||
    String(raw.message || '').trim() ||
    normalizeCoachChatHighlights(raw.highlights).length ||
    normalizeCoachChatSections(raw.sections).length ||
    normalizeCoachChatLinks(raw.links).length ||
    normalizeCoachChatFollowUps(raw.follow_ups).length ||
    (Array.isArray(raw.quick_actions) && raw.quick_actions.length)
  );
}

function buildLocalCoachChatReply(message, snapshot = buildCoachChatStudyContext()) {
  const prompt = String(message || '').trim().toLowerCase();
  const mode = resolveCoachChatMode(message, snapshot);
  const wrongDue = snapshot?.wrong_bank?.due_now || 0;
  const wrongTotal = snapshot?.wrong_bank?.total || 0;
  const notebookOpen = snapshot?.coach_notebook?.open_lessons || 0;
  const topFocus = snapshot?.coach_notebook?.top_focuses?.[0] || null;
  const topFocusTitle = topFocus?.title || coachChatFocusTitle(topFocus);
  const topFocusKey = String(topFocus?.key || '').trim();
  const recentIncorrect = snapshot?.recent_incorrect || null;
  const recentAccuracy = snapshot?.session_history?.recent_accuracy || 0;
  const totalSessions = snapshot?.session_history?.total_sessions || 0;
  const daysSinceLastSession = snapshot?.session_history?.days_since_last_session || 0;
  const topic = coachChatTopicFromMessage(message, snapshot, mode);
  const topRecommendation = Array.isArray(snapshot?.practice_recommendations) ? snapshot.practice_recommendations[0] : null;
  const actions = [];
  const highlights = [];
  let reply = '';
  let title = 'Practice plan';
  let sections = [];
  let followUps = [];

  if (isCoachChatTeacherRole()) {
    const teacherTopic = topic || topFocusTitle || snapshot?.active_set?.name || 'the current practice set';
    const wiki = coachChatWikipediaLink(teacherTopic);
    if (mode === 'knowledge') {
      return {
        source: 'fallback',
        mode: 'knowledge',
        title: `Teaching brief: ${teacherTopic}`,
        topic: teacherTopic,
        message: `Coach guidance did not return a usable teaching brief, so here is a teacher-ready fallback for ${teacherTopic}.`,
        highlights: ['Teacher mode', 'Lesson framing', 'Question-bank ready'],
        sections: [
          { heading: 'Teach first', body: `Frame ${teacherTopic} by anchoring timeframe, place, main actors, and why students should care before drilling clues.` },
          { heading: 'Check understanding', body: 'Use one retrieval question, one misconception check, and one IHBB-style clue transfer question.' }
        ],
        links: wiki ? [{ label: `Wikipedia: ${teacherTopic}`, url: wiki, kind: 'wikipedia' }] : [],
        follow_ups: [
          { label: 'Lesson outline', prompt: `Turn ${teacherTopic} into a 10-minute lesson outline.` },
          { label: 'Exit ticket', prompt: `Write three exit-ticket questions for ${teacherTopic}.` }
        ],
        quick_actions: dedupeCoachChatActions([coachChatAction('open_library', `Find ${teacherTopic}`, 'Open the library to gather assignable examples.', { query: teacherTopic })])
      };
    }
    return {
      source: 'fallback',
      mode: 'coach',
      title: `Class plan for ${teacherTopic}`,
      topic: teacherTopic,
      message: `Use ${teacherTopic} as a focused teaching block: preview the key idea, assign a short set, then review misses for the next intervention.`,
      highlights: [
        snapshot?.active_set?.name ? `Set: ${snapshot.active_set.name}` : '',
        snapshot?.active_set?.item_count ? `${snapshot.active_set.item_count} questions` : '',
        topFocusTitle ? `Focus: ${topFocusTitle}` : ''
      ].filter(Boolean),
      sections: [
        { heading: 'Best teacher move', body: 'Turn the current practice context into a small assignment or exit-ticket check instead of a long mixed review.' },
        { heading: 'After students submit', body: 'Use missed clue patterns to decide whether the next class needs reteaching, more retrieval, or a harder extension.' }
      ],
      links: wiki ? [{ label: `Wikipedia: ${teacherTopic}`, url: wiki, kind: 'wikipedia' }] : [],
      follow_ups: [
        { label: 'Draft homework', prompt: `Draft homework instructions for ${teacherTopic}.` },
        { label: 'Make a lesson', prompt: `Make a mini lesson for ${teacherTopic}.` }
      ],
      quick_actions: dedupeCoachChatActions([
        coachChatAction('open_setup', 'Open Setup', 'Adjust filters or session settings for this teaching focus.'),
        coachChatAction('open_library', `Find ${teacherTopic}`, 'Search the question library for assignable material.', { query: teacherTopic })
      ])
    };
  }

  if (mode === 'knowledge') {
    const wiki = coachChatWikipediaLink(topic);
    return {
      source: 'fallback',
      mode: 'knowledge',
      title: topic ? `Study brief: ${topic}` : 'Study brief',
      topic,
      message: topic
        ? `This looks like a knowledge question about ${topic}. Coach guidance did not return a usable response for this request, so I am showing the built-in study fallback instead.`
        : 'This looks like a knowledge question. Coach guidance did not return a usable response for this request, so I am showing the built-in study fallback instead.',
      highlights: ['Knowledge mode', topic ? 'Topic-focused answer' : 'Reference lookup ready', 'Follow-up prompts stay on topic'].filter(Boolean),
      sections: [
        { heading: 'What to lock in first', body: topic ? `Start with the definition, timeframe, main actors, and why ${topic} matters in the broader historical story.` : 'Start with the definition, timeframe, main actors, and why the topic matters in the broader historical story.' },
        { heading: 'What IHBB usually rewards', body: 'Be ready to explain causes, turning points, significance, comparisons, and the larger regional or chronological pattern around the concept.' },
        { heading: 'Best follow-up prompts', body: 'Ask for a timeline, significance, comparison, common confusions, or likely clue patterns if you want a stronger study brief.' }
      ],
      links: wiki ? [{ label: `Wikipedia: ${topic}`, url: wiki, kind: 'wikipedia' }] : [],
      follow_ups: [
        { label: 'Give me a timeline', prompt: topic ? `Give me a clear timeline of ${topic}.` : 'Give me a clear timeline of this topic.' },
        { label: 'Why it matters', prompt: topic ? `Why is ${topic} historically significant?` : 'Why is this topic historically significant?' },
        { label: 'Common confusions', prompt: topic ? `What are the most common confusions around ${topic}?` : 'What are the most common confusions around this topic?' }
      ],
      quick_actions: dedupeCoachChatActions(topic ? [coachChatAction('open_library', `Search ${topic}`, 'Open the question library and search this topic.', { query: topic })] : [])
    };
  }

  if (prompt.includes('wrong-bank') || prompt.includes('wrong bank') || prompt.includes('srs') || prompt.includes('due mistake') || prompt.includes('mistake notebook card')) {
    title = wrongDue > 0 ? 'Clear the due review loop first' : 'The Mistake Notebook is not the blocker right now';
    if (wrongDue > 0) {
      reply = `Mistake Notebook review is the right tool when you want spaced repetition on misses instead of fresh coverage. You have ${wrongDue} due card${wrongDue === 1 ? '' : 's'} out of ${wrongTotal} tracked right now.`;
      actions.push(coachChatAction('practice_due_now', `Practice ${wrongDue} due card${wrongDue === 1 ? '' : 's'}`, 'Start the due SRS queue immediately.'));
      sections = [
        { heading: 'Why this tool fits', body: 'Mistake Notebook review is for repetition on misses you have already created, not for brand-new coverage.' },
        { heading: 'Best next move', body: `Clear the ${wrongDue} due card${wrongDue === 1 ? '' : 's'} first, then decide whether you still need a fresh focused drill.` }
      ];
    } else {
      reply = 'Mistake Notebook review works best after regular drills create misses to revisit. Nothing is due right now, so a fresh targeted block is the better move.';
      if (topFocusKey) actions.push(coachChatAction('generate_focus_drill', `Generate ${topFocusTitle}`, 'Create fresh questions around the recurring blind spot.', { focus_key: topFocusKey }));
      actions.push(coachChatAction('open_review', 'Open Review', 'Check your review state before deciding.'));
      sections = [
        { heading: 'Why not the Mistake Notebook', body: 'There is nothing due right now, so SRS will not give you enough reps to move the needle.' },
        { heading: 'Better option', body: topFocusKey ? `Use ${topFocusTitle} for a short targeted block.` : 'Use a short targeted or mixed block to create new evidence.' }
      ];
    }
  } else if (prompt.includes('notebook') || prompt.includes('lesson') || prompt.includes('coach')) {
    title = topFocusKey ? `Notebook plan for ${topFocusTitle}` : 'Use the Mistake Notebook for explanation';
    reply = `The Mistake Notebook is best when you need explanation, mistake diagnosis, and pattern review. You have ${notebookOpen} open lesson${notebookOpen === 1 ? '' : 's'}${topFocusKey ? `, and ${topFocusTitle} is the clearest recurring lane.` : '.'}`;
    actions.push(coachChatAction('open_ai_notebook', 'Open Mistake Notebook', 'Review saved explanations and mastery state.'));
    if (topFocusKey) {
      actions.push(coachChatAction('apply_top_focus', `Apply ${topFocusTitle}`, 'Load that focus into the practice builder.', { focus_key: topFocusKey }));
      actions.push(coachChatAction('generate_focus_drill', `Create ${topFocusTitle} drill`, 'Turn that notebook pattern into a targeted drill.', { focus_key: topFocusKey }));
    }
    sections = [
      { heading: 'What Notebook is for', body: 'Use it to understand why you missed something, spot recurring patterns, and collect the right mental model.' },
      { heading: 'Best next move', body: topFocusKey ? `Review the lesson for ${topFocusTitle}, then either apply that focus to setup or generate a short drill from it.` : 'Open the lesson, review the explanation once, and then test yourself in practice.' }
    ];
  } else if (recentIncorrect?.title) {
    title = `Recover from ${recentIncorrect.title}`;
    reply = `You just missed ${recentIncorrect.title}. Review the notebook explanation once, then run a short focused set before going back to mixed drilling.`;
    actions.push(coachChatAction('open_ai_notebook', 'Open the lesson', 'Reopen the saved explanation for this miss.'));
    actions.push(coachChatAction('generate_focus_drill', `Create ${recentIncorrect.title} drill`, 'Build a short corrective drill from the same lane.', { focus_key: recentIncorrect.key }));
    actions.push(coachChatAction('review_last_misses', 'Review recent misses', 'Revisit the review queue before resuming mixed practice.'));
    sections = [
      { heading: 'Why this matters', body: 'A fresh miss is the highest-signal evidence you have. Fixing it immediately usually pays off faster than adding more random volume.' },
      { heading: 'Best sequence', body: 'Review the explanation, run a short corrective drill, then return to mixed practice once the mistake is no longer repeating.' }
    ];
  } else if (wrongDue >= 3) {
    title = 'Close the due queue before adding new volume';
    reply = `You have ${wrongDue} due mistake cards. That is the cleanest next move because it closes the loop on known misses before you add more volume.`;
    actions.push(coachChatAction('practice_due_now', `Practice ${wrongDue} due card${wrongDue === 1 ? '' : 's'}`, 'Start the due SRS queue now.'));
    if (topFocusKey) actions.push(coachChatAction('generate_focus_drill', `Generate ${topFocusTitle}`, 'Follow SRS with a short fresh drill in the same lane.', { focus_key: topFocusKey }));
  } else if (topFocusKey && (notebookOpen > 0 || recentAccuracy < 70)) {
    title = `Make ${topFocusTitle} the next targeted block`;
    reply = `Your notebook keeps pointing back to ${topFocusTitle}. Use that as the next targeted block, then return to mixed practice after accuracy stabilizes.`;
    actions.push(coachChatAction('apply_top_focus', `Apply ${topFocusTitle}`, 'Load the recurring notebook focus into setup.', { focus_key: topFocusKey }));
    actions.push(coachChatAction('generate_focus_drill', `Generate ${topFocusTitle}`, 'Create fresh questions in the same lane.', { focus_key: topFocusKey }));
    actions.push(coachChatAction('open_ai_notebook', 'Open Mistake Notebook', 'Review the supporting explanations first.'));
  } else if (totalSessions <= 0) {
    title = 'Get one clean baseline session first';
    reply = 'Start with one normal mixed drill to create enough evidence for stronger recommendations. Once you miss a few questions, the Mistake Notebook becomes much more useful.';
    actions.push(coachChatAction('start_current_session', 'Start current session', 'Begin the drill you have configured now.'));
    actions.push(coachChatAction('open_setup', 'Open setup', 'Tune region, era, and mode before starting.'));
  } else if (topRecommendation?.title && prompt.includes('recommend')) {
    title = topRecommendation.title;
    reply = `${topRecommendation.reason} ${topRecommendation.evidence || ''}`.trim();
    if (topRecommendation.action?.id) {
      actions.push(coachChatAction(
        topRecommendation.action.id,
        topRecommendation.action.label || topRecommendation.action_label || 'Use recommendation',
        topRecommendation.reason || 'Recommended from your current practice context.',
        {
          focus_key: topRecommendation.action.focus_key || '',
          query: topRecommendation.action.query || ''
        }
      ));
    }
    if (topFocusKey) actions.push(coachChatAction('generate_focus_drill', `Generate ${topFocusTitle}`, 'Create fresh questions in the same lane.', { focus_key: topFocusKey }));
    actions.push(coachChatAction('start_current_session', 'Start current session', 'Run practice once the recommended setup is ready.'));
    sections = [
      { heading: 'Why this recommendation', body: topRecommendation.reason || 'It is the strongest signal from your current study state.' },
      { heading: 'Evidence', body: topRecommendation.evidence || 'The recommendation is based on your mistake notebook, session, and setup context.' },
      { heading: 'Best next move', body: topRecommendation.action_label || 'Use the suggested action, then check review data after the session.' }
    ];
  } else {
    const freshness = daysSinceLastSession > 0
      ? `Your last session was about ${daysSinceLastSession} day${daysSinceLastSession === 1 ? '' : 's'} ago. `
      : 'You already have recent practice data. ';
    reply = `${freshness}The best structure is one targeted block for a weak lane and one mixed block to test transfer.${topFocusKey ? ` Right now ${topFocusTitle} is the clearest place to focus first.` : ' Right now a short mixed drill is enough to keep momentum.'}`;
    title = topFocusKey ? `Use ${topFocusTitle} as the next smart block` : 'Keep momentum with one targeted block and one mixed block';
    if (topFocusKey) actions.push(coachChatAction('apply_top_focus', `Apply ${topFocusTitle}`, 'Set up a targeted block first.', { focus_key: topFocusKey }));
    actions.push(coachChatAction('start_current_session', 'Start current session', 'Run the current practice setup.'));
    actions.push(coachChatAction('open_review', 'Open Session Review', 'Check your mistake notebook and the latest session focus before deciding.'));
  }

  if (wrongDue > 0) highlights.push(`${wrongDue} due in Mistake Notebook`);
  if (notebookOpen > 0) highlights.push(`${notebookOpen} notebook lesson${notebookOpen === 1 ? '' : 's'} open`);
  if (recentAccuracy > 0) highlights.push(`Recent accuracy ${recentAccuracy}%`);
  followUps = followUps.length ? followUps : [
    { label: 'Make this more detailed', prompt: `${String(reply || '').trim()} Give me the more detailed version.`.trim() },
    { label: 'Turn this into a plan', prompt: 'Turn this into a short practice plan I can follow right now.' }
  ];
  const links = [];
  const linkTopic = recentIncorrect?.title || topFocusTitle || topic;
  const wiki = coachChatWikipediaLink(linkTopic);
  if (wiki && linkTopic) links.push({ label: `Wikipedia: ${linkTopic}`, url: wiki, kind: 'wikipedia' });
  if (linkTopic && actions.length < 3) actions.push(coachChatAction('open_library', `Search ${linkTopic}`, 'Open the question library and search this topic.', { query: linkTopic }));

  return {
    source: 'fallback',
    mode: 'coach',
    title,
    topic: linkTopic,
    message: reply,
    highlights,
    sections,
    links,
    follow_ups: followUps,
    quick_actions: dedupeCoachChatActions(actions)
  };
}

function normalizeCoachChatReply(raw, payload, snapshot) {
  const fallback = buildLocalCoachChatReply(payload?.message || '', snapshot, payload?.assistant_mode || CoachChat.ui.mode);
  const validFocusKeys = new Set([
    ...(snapshot?.coach_notebook?.top_focuses || []).map(focus => String(focus?.key || '').trim()),
    String(snapshot?.recent_incorrect?.key || '').trim()
  ].filter(Boolean));
  const obj = (raw && typeof raw === 'object') ? raw : {};
  const mode = String(obj?.mode || '').trim() === 'knowledge' ? 'knowledge' : fallback.mode;
  const topic = String(obj?.topic || '').trim() || fallback.topic;
  const rawActions = Array.isArray(obj.quick_actions)
    ? obj.quick_actions.map(action => ({
      id: String(action?.id || '').trim(),
      label: String(action?.label || action?.title || '').trim(),
      reason: String(action?.reason || '').trim(),
      focus_key: validFocusKeys.has(String(action?.focus_key || '').trim()) ? String(action?.focus_key || '').trim() : '',
      query: String(action?.query || '').trim()
    }))
    : [];
  const filteredRawActions = filterCoachChatActionsByContext(rawActions, mode, topic, payload?.message || '', snapshot);
  const links = normalizeCoachChatLinks(obj?.links);
  const sourceIsDeepSeek = String(obj?.source || '').trim().toLowerCase() === 'deepseek' && coachChatReplyHasDeepSeekContent(obj);
  const filteredFallbackActions = filterCoachChatActionsByContext(fallback.quick_actions, mode, topic, payload?.message || '', snapshot);
  const actions = sourceIsDeepSeek ? filteredRawActions : (filteredRawActions.length ? filteredRawActions : filteredFallbackActions);
  return {
    source: sourceIsDeepSeek ? 'deepseek' : 'fallback',
    mode,
    title: String(obj?.title || '').trim() || fallback.title,
    topic,
    message: String(obj?.message || '').trim() || fallback.message,
    highlights: normalizeCoachChatHighlights(obj?.highlights).length ? normalizeCoachChatHighlights(obj?.highlights) : fallback.highlights,
    sections: normalizeCoachChatSections(obj?.sections).length ? normalizeCoachChatSections(obj?.sections) : fallback.sections,
    links: links.length ? links : fallback.links,
    follow_ups: normalizeCoachChatFollowUps(obj?.follow_ups).length ? normalizeCoachChatFollowUps(obj?.follow_ups) : fallback.follow_ups,
    quick_actions: actions
  };
}

async function requestCoachChatReply(message, options = {}) {
  const snapshot = buildCoachChatStudyContext();
  const payload = {
    message: String(message || '').trim(),
    conversation: CoachChat.messages
      .filter(entry => entry && ['user', 'assistant'].includes(entry.role))
      .slice(-12)
      .map(entry => ({ role: entry.role, content: String(entry.text || '').trim() }))
      .filter(entry => entry.content),
    study_context: snapshot,
    assistant_mode: 'auto',
    thinking_enabled: !!CoachChat.ui.thinkingEnabled,
    response_detail: normalizeAssistantResponseDetail(options.responseDetail || getCurrentAccountSettings().assistant_response_detail),
    user_role: await ensureCurrentProfileRole() || 'student'
  };
  const response = await IHBBSecurity.authenticatedFetch(window.supabaseClient, '/api/coach-chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const raw = await response.json().catch(() => ({}));
  if (!response.ok && !raw?.message) {
    throw new Error(`Coach chat failed (${response.status})`);
  }
  return normalizeCoachChatReply(raw, payload, snapshot);
}

function coachChatRewriteIntentLabel(intent) {
  return intent === 'expand' ? 'expanded' : 'shorter';
}

function buildCoachChatRewritePrompt(message, intent) {
  const original = coachChatMessageMarkdownText(message);
  const roleName = isCoachChatTeacherRole() ? 'teacher' : 'student';
  if (intent === 'expand') {
    return `Expand this assistant reply for a ${roleName}. Keep the same topic and meaning, but add clearer explanation, one concrete example, and practical next steps. Return a complete replacement answer.\n\nOriginal reply:\n${original}`;
  }
  return `Make this assistant reply shorter for a ${roleName}. Keep only the essential answer and the best next action. Return a complete replacement answer.\n\nOriginal reply:\n${original}`;
}

function coachChatSentences(text) {
  return String(text || '').replace(/\s+/g, ' ').trim().match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [];
}

function buildLocalCoachChatRewrite(message, intent) {
  const originalText = String(message?.text || '').trim() || coachChatMessageMarkdownText(message);
  const title = intent === 'expand' ? 'Expanded version' : 'Shorter version';
  if (intent === 'expand') {
    return {
      source: 'fallback',
      mode: String(message?.mode || '').trim() === 'knowledge' ? 'knowledge' : 'coach',
      title,
      topic: String(message?.topic || '').trim(),
      message: `${originalText}\n\nA fuller way to use this: restate the core idea, test it against one example, and choose one follow-up move while the answer is fresh.`,
      highlights: Array.isArray(message?.highlights) ? message.highlights.slice(0, 4) : [],
      sections: [
        ...(Array.isArray(message?.sections) ? message.sections.slice(0, 3) : []),
        { heading: 'How to use it', body: 'Turn the answer into one small action: explain the key idea aloud, answer a related question, or save the weakest clue as a follow-up.' }
      ],
      links: Array.isArray(message?.links) ? message.links.slice(0, 2) : [],
      follow_ups: Array.isArray(message?.followUps) ? message.followUps.slice(0, 3) : [],
      quick_actions: Array.isArray(message?.actions) ? message.actions.slice(0, 3) : []
    };
  }
  const firstSentences = coachChatSentences(originalText).slice(0, 2).join(' ').trim() || originalText.slice(0, 260);
  const firstAction = Array.isArray(message?.actions) ? message.actions[0] : null;
  return {
    source: 'fallback',
    mode: String(message?.mode || '').trim() === 'knowledge' ? 'knowledge' : 'coach',
    title,
    topic: String(message?.topic || '').trim(),
    message: firstAction ? `${firstSentences}\n\nNext: ${firstAction.label || 'Use the suggested action'}${firstAction.reason ? ` - ${firstAction.reason}` : ''}` : firstSentences,
    highlights: Array.isArray(message?.highlights) ? message.highlights.slice(0, 2) : [],
    sections: [],
    links: Array.isArray(message?.links) ? message.links.slice(0, 1) : [],
    follow_ups: [],
    quick_actions: Array.isArray(message?.actions) ? message.actions.slice(0, 2) : []
  };
}

function clearCoachChatConversation() {
  stopAllCoachChatStreams();
  CoachChat.messages = [];
  CoachChat.source = 'ready';
  renderCoachChatChrome();
}

function setCoachChatMode(mode = 'auto') {
  CoachChat.ui.mode = 'auto';
  saveCoachChatUiPrefs();
  renderCoachChatChrome();
}

function toggleCoachChatThinking() {
  CoachChat.ui.thinkingEnabled = !CoachChat.ui.thinkingEnabled;
  saveCoachChatUiPrefs();
  renderCoachChatChrome();
}

function setCoachChatSizePreset(size = 'standard') {
  const next = Object.prototype.hasOwnProperty.call(COACH_CHAT_SIZE_PRESETS, String(size || '').trim()) ? String(size).trim() : 'standard';
  CoachChat.ui.size = next;
  CoachChat.ui.width = clampCoachChatWidth(COACH_CHAT_SIZE_PRESETS[next]);
  CoachChat.ui.fullscreen = false;
  saveCoachChatUiPrefs();
  renderCoachChatChrome();
}

function practiceHubAutoOpenDisabledKey(userId) {
  return `${PRACTICE_HUB_AUTO_OPEN_DISABLED_KEY}_${userId}`;
}

function isPracticeHubAutoOpenDisabled(userId = CoachSync.userId || SessionSync.userId || WrongSync.userId) {
  if (CurrentAccountSettings) return !CurrentAccountSettings.practice_hub_auto_open;
  const legacy = readLegacyPracticeHubAutoOpenDisabled(userId);
  return legacy === true;
}

function toggleCoachChatFullscreen() {
  CoachChat.ui.fullscreen = !CoachChat.ui.fullscreen;
  saveCoachChatUiPrefs();
  renderCoachChatChrome();
}

function beginCoachChatResize(event) {
  if (window.innerWidth <= 900 || CoachChat.ui.fullscreen) return;
  CoachChat.resizing = { startX: event.clientX };
  document.body.classList.add('coach-chat-resizing');
  event.preventDefault();
}

function coachChatPromptForReason(reason = 'manual') {
  if (reason === 'miss') {
    return 'I just missed a question. Diagnose the mistake and give me one next practice step.';
  }
  if (reason === 'wrong-bank') {
    return 'What should I do with my due mistake cards right now?';
  }
  if (reason === 'notebook') {
    return 'Which Mistake Notebook focus should I train next?';
  }
  return 'What should I practice next in this practice hub?';
}

function coachChatSuppressSessionKey(userId = StorageScopeUserId) {
  return scopedStorageKey(BASE_COACH_CHAT_SUPPRESS_KEY, userId);
}

function isCoachChatAutoSuppressed() {
  try { return sessionStorage.getItem(coachChatSuppressSessionKey()) === '1'; } catch { return false; }
}

function openCoachChat(options = {}) {
  return false;
}

function closeCoachChat({ manual = true } = {}) {
  if (manual) {
    try { sessionStorage.setItem(coachChatSuppressSessionKey(), '1'); } catch { /* noop */ }
  }
  CoachChat.open = false;
  renderCoachChatChrome();
}

function maybeAutoOpenCoachChat(reason = 'init') {
  if (CoachChat.busy || CoachChat.autoReasons.has(reason)) return false;
  const snapshot = buildCoachChatStudyContext();
  if (reason === 'miss' && snapshot?.recent_incorrect?.title) {
    CoachChat.suggestedReason = 'miss';
  } else if ((snapshot?.wrong_bank?.due_now || 0) >= 3) {
    CoachChat.suggestedReason = 'wrong-bank';
  } else if ((snapshot?.coach_notebook?.open_lessons || 0) >= 2 && snapshot?.coach_notebook?.top_focuses?.[0]?.title) {
    CoachChat.suggestedReason = 'notebook';
  }
  CoachChat.autoReasons.add(reason);
  renderCoachChatChrome();
  return false;
}

function resolveCoachChatActionFocus(action) {
  const key = String(action?.focus_key || '').trim();
  if (key) {
    const focus = buildCoachFocusSuggestions(CoachNotebook.records).find(item => String(item?.key || '').trim() === key);
    if (focus) return focus;
    const recent = getCoachChatRecentIncorrect();
    if (recent && String(recent.key || '').trim() === key) return recent;
  }
  const recentIncorrect = getCoachChatRecentIncorrect();
  return buildCoachFocusSuggestions(CoachNotebook.records)[0] || recentIncorrect || null;
}

async function performCoachChatAction(action = {}) {
  const actionId = String(action?.id || '').trim();
  if (!COACH_CHAT_ALLOWED_ACTIONS.has(actionId)) return;
  const focus = resolveCoachChatActionFocus(action);
  switch (actionId) {
    case 'practice_due_now':
      closeCoachChat({ manual: false });
      reviewMissedNow();
      return;
    case 'review_last_misses':
      closeCoachChat({ manual: false });
      await retryLatestMisses();
      return;
    case 'open_ai_notebook':
      toast('Open Mistake Notebook from the student dashboard.');
      return;
    case 'apply_top_focus':
      if (!focus) { toast('No notebook focus is ready yet'); return; }
      closeCoachChat({ manual: false });
      await openCoachFocusDrill(focus, { createdFrom: 'coach-chat-apply' });
      return;
    case 'generate_focus_drill':
      if (!focus) { toast('No focus is ready to generate'); return; }
      closeCoachChat({ manual: false });
      await startGeneratedFocusDrill(focus, { count: 6, createdFrom: 'coach-chat-generate' });
      return;
    case 'start_current_session':
      closeCoachChat({ manual: false });
      startSession();
      return;
    case 'open_setup':
      navSet('nav-setup');
      SHOW('view-setup');
      renderCoachChatChrome();
      return;
    case 'open_review':
      navSet('nav-review');
      SHOW('view-review');
      renderHistory();
      renderWrongBank();
      drawCharts();
      flushCoachPending();
      await refreshCoachNotebook(true);
      renderCoachChatChrome();
      return;
    case 'open_library':
      closeCoachChat({ manual: false });
      navSet('nav-library');
      SHOW('view-library');
      if ($('lib-search')) $('lib-search').value = String(action?.query || '').trim();
      renderLibraryTable();
      return;
    default:
      return;
  }
}

async function sendCoachChatMessage(rawMessage, options = {}) {
  const message = String(rawMessage || '').trim();
  if (!message || CoachChat.busy) return false;
  if (!options.hiddenUserMessage) {
    pushCoachChatMessage({ role: 'user', text: message, source: 'user', actions: [], highlights: [], sections: [], links: [], followUps: [] });
  }
  CoachChat.busy = true;
  CoachChat.source = 'ready';
  renderCoachChatChrome();
  queueCoachChatScrollToBottom();
  let assistantMessage = null;
  try {
    let reply = await requestCoachChatReply(message, options);
    if (options.rewriteIntent && options.originalMessage && reply.source !== 'deepseek') {
      reply = buildLocalCoachChatRewrite(options.originalMessage, options.rewriteIntent);
    }
    CoachChat.source = reply.source === 'deepseek' ? 'deepseek' : 'fallback';
    assistantMessage = {
      role: 'assistant',
      text: String(reply.message || '').trim(),
      source: CoachChat.source,
      mode: String(reply.mode || '').trim() === 'knowledge' ? 'knowledge' : 'coach',
      title: String(reply.title || '').trim(),
      topic: String(reply.topic || '').trim(),
      highlights: Array.isArray(reply.highlights) ? reply.highlights : [],
      sections: Array.isArray(reply.sections) ? reply.sections : [],
      links: Array.isArray(reply.links) ? reply.links : [],
      followUps: Array.isArray(reply.follow_ups) ? reply.follow_ups : [],
      actions: Array.isArray(reply.quick_actions) ? reply.quick_actions : [],
      displayText: '',
      streaming: true,
      streamFrame: 0
    };
    pushCoachChatMessage(assistantMessage);
  } catch (err) {
    const fallback = options.rewriteIntent && options.originalMessage
      ? buildLocalCoachChatRewrite(options.originalMessage, options.rewriteIntent)
      : buildLocalCoachChatReply(message);
    CoachChat.source = 'fallback';
    assistantMessage = {
      role: 'assistant',
      text: String(fallback.message || '').trim(),
      source: 'fallback',
      mode: String(fallback.mode || '').trim() === 'knowledge' ? 'knowledge' : 'coach',
      title: String(fallback.title || '').trim(),
      topic: String(fallback.topic || '').trim(),
      highlights: Array.isArray(fallback.highlights) ? fallback.highlights : [],
      sections: Array.isArray(fallback.sections) ? fallback.sections : [],
      links: Array.isArray(fallback.links) ? fallback.links : [],
      followUps: Array.isArray(fallback.follow_ups) ? fallback.follow_ups : [],
      actions: Array.isArray(fallback.quick_actions) ? fallback.quick_actions : [],
      displayText: '',
      streaming: true,
      streamFrame: 0
    };
    pushCoachChatMessage(assistantMessage);
  } finally {
    CoachChat.busy = false;
    renderCoachChatChrome();
    if (assistantMessage?.role === 'assistant') startCoachChatMessageStream(assistantMessage);
  }
  return true;
}

function rewriteCoachChatMessage(messageIndex, intent) {
  const originalMessage = CoachChat.messages?.[messageIndex];
  if (!originalMessage || originalMessage.role !== 'assistant' || CoachChat.busy) return;
  const rewriteIntent = intent === 'expand' ? 'expand' : 'shorter';
  const prompt = buildCoachChatRewritePrompt(originalMessage, rewriteIntent);
  toast(`Making that answer ${coachChatRewriteIntentLabel(rewriteIntent)}...`);
  void sendCoachChatMessage(prompt, {
    hiddenUserMessage: true,
    responseDetail: rewriteIntent === 'expand' ? 'detailed' : 'compact',
    rewriteIntent,
    originalMessage
  });
}

function coachFocusFromRecord(record) {
  const coach = normalizeCoach(record?.coach, {
    question: record?.question_text || '',
    meta: { category: record?.category || '', era: record?.era || '', source: record?.source || '' }
  }, !!record?.correct, String(record?.reason || ''));
  const focus = coach.study_focus || {};
  return {
    region: String(focus.region || record?.category || '').trim(),
    era: String(focus.era || record?.era || '').trim(),
    topic: String(focus.topic || record?.focus_topic || '').trim(),
    icon: String(focus.icon || '📘').trim() || '📘',
    coach
  };
}

function buildCoachFocusSuggestions(records = CoachNotebook.records) {
  const map = new Map();
  for (const record of (records || [])) {
    const focus = coachFocusFromRecord(record);
    if (!focus.region && !focus.era && !focus.topic) continue;
    const key = `${focus.region}|${focus.era}|${focus.topic}`;
    if (!map.has(key)) {
      map.set(key, {
        key,
        region: focus.region,
        era: focus.era,
        topic: focus.topic,
        icon: focus.icon,
        attempts: 0,
        incorrect: 0,
        unresolved: 0,
        latestTs: 0,
        sample: record,
        coach: focus.coach
      });
    }
    const entry = map.get(key);
    entry.attempts += 1;
    if (!record.correct) entry.incorrect += 1;
    if (!record.mastered) entry.unresolved += 1;
    const ts = record.created_at ? new Date(record.created_at).getTime() : 0;
    if (ts >= entry.latestTs) {
      entry.latestTs = ts;
      entry.sample = record;
      entry.coach = focus.coach;
    }
  }

  return Array.from(map.values())
    .sort((a, b) => (b.unresolved - a.unresolved) || (b.incorrect - a.incorrect) || (b.attempts - a.attempts) || (b.latestTs - a.latestTs))
    .map(entry => {
      const title = buildFocusTitle(entry);
      const priority = entry.unresolved >= 3 || entry.incorrect >= 2 ? 'high' : (entry.unresolved >= 1 ? 'medium' : 'low');
      return {
        key: entry.key,
        title,
        region: entry.region,
        era: getEraName(entry.era),
        topic: entry.topic,
        icon: entry.icon,
        meta: `${entry.unresolved} open lesson${entry.unresolved === 1 ? '' : 's'} • ${entry.incorrect} incorrect`,
        reason: entry.coach?.summary || entry.coach?.error_diagnosis || entry.sample?.reason || 'The Coach highlighted this area repeatedly in recent practice.',
        action: entry.coach?.study_tip || entry.coach?.key_clues?.[0] || entry.coach?.related_facts?.[0] || 'Run a targeted drill on this focus.',
        priority,
        attemptId: String(entry.sample?.client_attempt_id || '').trim()
      };
    })
    .slice(0, 4);
}

function coachFocusCardHtml(focus, index, actionClass) {
  if (!focus) return '';
  return `
    <div class="coach-focus-card">
      <div class="coach-focus-head">
        <div>
          <div class="coach-focus-title">${escHtml(focus.icon || '📘')} ${escHtml(focus.title || 'Coach focus')}</div>
          <div class="coach-focus-meta">${escHtml(focus.meta || 'Coach focus')}</div>
        </div>
        <span class="analytics-ai-priority ${escHtml(focus.priority || 'medium')}">${escHtml(focus.priority || 'medium')}</span>
      </div>
      <p class="coach-focus-reason">${escHtml(focus.reason || 'Best next target from recent work.')}</p>
      <div class="coach-focus-tags">
        ${focus.region ? `<span class="coach-focus-pill">Region: ${escHtml(focus.region)}</span>` : ''}
        ${focus.era ? `<span class="coach-focus-pill">Era: ${escHtml(focus.era)}</span>` : ''}
      </div>
      ${focus.topic ? `<div class="coach-focus-study-area"><b>Recommended study area:</b> ${escHtml(focus.topic)}</div>` : ''}
      <div class="coach-focus-actions">
        <button class="btn pri ${actionClass}" type="button" data-focus-index="${index}">Apply Focus</button>
        <button class="btn ghost coach-generate-focus" type="button" data-focus-index="${index}">Create Targeted Drill</button>
      </div>
    </div>
  `;
}

function coachEraToCode(rawEra, set) {
  const era = String(rawEra || '').trim();
  if (!era) return '';
  const sharedCode = window.IHBBCoachEra?.toCode?.(era) || '';
  if (sharedCode) return sharedCode;
  if (ERA_NAMES[era]) return era;
  const direct = Object.entries(ERA_NAMES).find(([, label]) => String(label).trim().toLowerCase() === era.toLowerCase());
  if (direct) return direct[0];
  const available = sortEraCodes([...new Set((set?.items || []).map(it => String(it.meta?.era || '').trim()).filter(Boolean))]);
  const fuzzy = available.find(code => String(getEraName(code)).trim().toLowerCase() === era.toLowerCase());
  return fuzzy || '';
}

function coachFocusMatchInSet(focus, set) {
  const categories = new Set((set?.items || []).map(it => String(it.meta?.category || '').trim()).filter(Boolean));
  const region = categories.has(String(focus?.region || '').trim()) ? String(focus.region).trim() : '';
  const eraCode = coachEraToCode(focus?.era_code || focus?.era, set);
  const score = (region ? 1 : 0) + (eraCode ? 1 : 0);
  return { region, eraCode, score };
}

function resolveCoachFocusSet(focus) {
  const activeSet = getActiveSet();
  const activeMatch = activeSet ? coachFocusMatchInSet(focus, activeSet) : { region: '', eraCode: '', score: 0 };
  const needsStructuredMatch = !!String(focus?.region || '').trim() || !!String(focus?.era || '').trim();
  if (!needsStructuredMatch && activeSet) {
    return { set: activeSet, match: activeMatch };
  }
  if (activeSet && activeMatch.score > 0) {
    return { set: activeSet, match: activeMatch };
  }
  let best = null;
  for (const set of (Library.sets || [])) {
    const match = coachFocusMatchInSet(focus, set);
    if (!best || match.score > best.match.score) {
      best = { set, match };
    }
  }
  if (best && (best.match.score > 0 || !needsStructuredMatch)) return best;
  return { set: activeSet, match: activeMatch };
}

function applyCoachFocusToSetup(focus, showToast = true) {
  const resolved = resolveCoachFocusSet(focus);
  const set = resolved?.set || getActiveSet();
  if (!set || !focus) {
    if (showToast) toast('Load a set before applying a coach focus');
    return false;
  }
  const hasFilterTarget = !!String(focus.region || '').trim() || !!String(focus.era || '').trim();
  const region = String(resolved?.match?.region || '').trim();
  const eraCode = String(resolved?.match?.eraCode || '').trim();
  if (hasFilterTarget && !region && !eraCode) {
    if (showToast) toast('No loaded question set matches this focus yet');
    return false;
  }
  if (set.id !== Library.activeSetId) {
    Library.activeSetId = set.id;
    saveLibrary();
    renderLibrarySelectors();
    updateSetMeta();
  }
  const categories = new Set((set.items || []).map(it => String(it.meta?.category || '').trim()).filter(Boolean));
  App.filters.cat = region;
  App.filters.cats = region ? [region] : [];
  App.filters.era = eraCode;
  App.filters.eras = eraCode ? [eraCode] : [];
  const fc = $('filter-cat'); if (fc) fc.value = region;
  renderCategoryChips([...categories]);
  renderEraChips(sortEraCodes([...new Set((set.items || []).map(it => String(it.meta?.era || '').trim()).filter(Boolean))]));
  updateSetupOverview();
  renderSetupCoachGuide();
  if (showToast) {
    if (region || eraCode) toast(`Coach focus applied: ${focus.title}`);
    else toast(`Opened setup for ${focus.title}. No region or era filter was needed.`);
  }
  return true;
}

function readPendingCoachDrill() {
  const raw = safeReadJson(KEY_COACH_DRILL, null);
  if (!raw || typeof raw !== 'object') return null;
  const ts = Number(raw.ts || 0);
  if (ts && (Date.now() - ts) > 2 * 60 * 60 * 1000) {
    try { localStorage.removeItem(KEY_COACH_DRILL); } catch { /* noop */ }
    return null;
  }
  return raw;
}

function clearPendingCoachDrill() {
  try { localStorage.removeItem(KEY_COACH_DRILL); } catch { /* noop */ }
}

function writePendingCoachChatAction(mode, extra = {}) {
  const payload = {
    mode: String(mode || '').trim(),
    ts: Date.now(),
    ...extra
  };
  try { localStorage.setItem(KEY_COACH_CHAT_ACTION, JSON.stringify(payload)); } catch { /* noop */ }
}

function readPendingCoachChatAction() {
  const raw = safeReadJson(KEY_COACH_CHAT_ACTION, null);
  if (!raw || typeof raw !== 'object') return null;
  const mode = String(raw.mode || '').trim();
  if (!mode) return null;
  const ts = Number(raw.ts || 0);
  if (ts && (Date.now() - ts) > 30 * 60 * 1000) {
    try { localStorage.removeItem(KEY_COACH_CHAT_ACTION); } catch { /* noop */ }
    return null;
  }
  return raw;
}

function clearPendingCoachChatAction() {
  try { localStorage.removeItem(KEY_COACH_CHAT_ACTION); } catch { /* noop */ }
}

async function applyPendingCoachChatAction() {
  const pending = readPendingCoachChatAction();
  if (!pending) return false;
  clearPendingCoachChatAction();
  const mode = String(pending.mode || '').trim();
  if (mode === 'coach_preview_drill') {
    const launch = window.IHBBCoachContext?.validateHandoff(pending, StorageScopeUserId);
    if (!launch) {
      toast('This Coach practice launch expired or has no matching questions. Return to the dashboard for a fresh plan.');
      return true;
    }
    const set = { id: `coach_preview_${Date.now()}`, name: launch.title, items: launch.items, volatile: true };
    Library.sets = [set, ...Library.sets.filter(existing => !String(existing.id).startsWith('coach_preview_'))];
    Library.activeSetId = set.id;
    App.sessionOverrideItems = launch.items.slice();
    App.size = 'all';
    App.mode = 'random';
    setPracticeWrongBank(false);
    App.filters = { cat: '', cats: [], era: '', eras: [], src: '' };
    renderLibrarySelectors(); updateSetMeta();
    startSession();
    toast(`${launch.items.length} matching questions ready from your Coach`);
    return true;
  }
  if (mode === 'practice_due_now' || mode === 'review_last_misses') {
    navSet('nav-review');
    SHOW('view-review');
    renderHistory();
    renderWrongBank();
    drawCharts();
    await refreshCoachNotebook(false);
    if (mode === 'review_last_misses') {
      await retryLatestMisses();
    } else if (wrongRecords().length) {
      reviewMissedNow();
    } else {
      toast('Mistake Notebook empty');
    }
    return true;
  }
  if (mode === 'open_review') {
    navSet('nav-review');
    SHOW('view-review');
    renderHistory();
    renderWrongBank();
    drawCharts();
    await refreshCoachNotebook(false);
    return true;
  }
  if (mode === 'open_library') {
    navSet('nav-library');
    SHOW('view-library');
    if ($('lib-search')) $('lib-search').value = String(pending.query || '').trim();
    renderLibraryTable();
    return true;
  }
  if (mode === 'start_current_session') {
    navSet('nav-setup');
    SHOW('view-setup');
    if (getActiveSet()) startSession();
    else toast('Load a set before starting practice');
    return true;
  }
  navSet('nav-setup');
  SHOW('view-setup');
  return true;
}

function applyPendingCoachGuidedDrill() {
  const pending = readPendingCoachDrill();
  if (!pending) return false;
  const eraCode = coachEraToCode(pending.era_code || pending.era, getActiveSet());
  const era = getEraName(eraCode || pending.era || '');
  const focus = {
    title: buildFocusTitle({ region: pending.region, era, title: pending.title, topic: pending.topic }),
    region: String(pending.region || '').trim(),
    era,
    era_code: eraCode,
    topic: String(pending.topic || '').trim(),
    reference_question: String(pending.reference_question || '').trim(),
    reference_answer: String(pending.reference_answer || '').trim(),
    wrong_answer: String(pending.wrong_answer || '').trim()
  };
  const pendingMode = String(pending.mode || 'guided').trim() || 'guided';
  if (pendingMode === 'generate') {
    if (!PendingCoachGeneration) {
      PendingCoachGeneration = true;
      void startGeneratedFocusDrill(focus, {
        count: 6,
        createdFrom: String(pending.source || 'student-dashboard').trim() || 'student-dashboard',
        clearPending: true
      }).finally(() => {
        PendingCoachGeneration = false;
      });
    }
    return false;
  }
  const applied = applyCoachFocusToSetup(focus, false);
  if (applied) {
    clearPendingCoachDrill();
    toast(`Coach drill ready: ${focus.title}`);
  } else if (!PendingCoachGeneration) {
    PendingCoachGeneration = true;
    void startGeneratedFocusDrill(focus, {
      count: 6,
      createdFrom: String(pending.source || 'student-dashboard').trim() || 'student-dashboard',
      clearPending: true
    }).finally(() => {
      PendingCoachGeneration = false;
    });
  }
  return applied;
}

async function openCoachFocusDrill(focus, options = {}) {
  if (!focus) {
    toast('No coach focus available yet');
    return false;
  }
  const applied = applyCoachFocusToSetup(focus, false);
  if (applied) {
    toast(`Coach focus applied: ${buildFocusTitle(focus)}`);
    if (options.navigate !== false) {
      navSet('nav-setup');
      SHOW('view-setup');
    }
    return true;
  }
  return startGeneratedFocusDrill(focus, {
    count: options.count || 6,
    createdFrom: String(options.createdFrom || 'coach-focus').trim() || 'coach-focus',
    clearPending: !!options.clearPending
  });
}

function renderSetupCoachGuide() {
  CoachFocusSuggestions = buildCoachFocusSuggestions(CoachNotebook.records);
  const notebookApplyBtn = $('btn-coach-apply-top');
  if (notebookApplyBtn) notebookApplyBtn.disabled = !CoachFocusSuggestions.length;
}

async function clearCoachNotebook() {
  const total = Array.isArray(CoachNotebook.records) ? CoachNotebook.records.length : 0;
  if (!total) {
    toast('Mistake notebook is already empty');
    return;
  }
  const firstWarning = confirm(`Clear ${total} saved mistake notebook lesson${total === 1 ? '' : 's'}? This cannot be undone.`);
  if (!firstWarning) return;
  const secondWarning = confirm('This will remove your saved mistake notebook lessons from this device and, if available, from cloud sync as well. Continue?');
  if (!secondWarning) return;

  CoachNotebook.records = [];
  CoachNotebook.loaded = true;
  setCoachLocal([]);
  setCoachPending([]);
  clearPendingCoachDrill();
  renderCoachNotebook();

  let cloudCleared = false;
  if (CoachSync.enabled && window.supabaseClient) {
    try {
      await CoachSync.queue.catch(() => {});
      const userId = await ensureCoachSyncUserId();
      if (userId) {
        const { error } = await window.supabaseClient
          .from(COACH_SYNC_TABLE)
          .delete()
          .eq('user_id', userId);
        if (error) throw error;
        cloudCleared = true;
      }
    } catch (err) {
      handleCoachSyncError(err);
    }
  }

  playFeedbackCue('unmastered');
  toast(cloudCleared ? 'Mistake notebook cleared locally and in the cloud' : 'Mistake notebook cleared on this device');
}

function coachFocusFromAttemptId(attemptId) {
  const id = String(attemptId || '').trim();
  if (!id) return null;
  const record = (CoachNotebook.records || []).find(r => String(r?.client_attempt_id || '').trim() === id);
  if (!record) return null;
  const focus = coachFocusFromRecord(record);
  return {
    title: buildFocusTitle(focus),
    region: focus.region,
    era: focus.era,
    topic: focus.topic,
    icon: focus.icon,
    attemptId: id,
    reference_question: String(record?.question_text || '').trim(),
    reference_answer: String(record?.expected_answer || '').trim(),
    wrong_answer: String(record?.user_answer || '').trim()
  };
}

// Detect assignment launch early so init can avoid overriding the assignment set.
const URL_PARAMS = new URLSearchParams(window.location.search);
const ASSIGNMENT_ID = URL_PARAMS.get('assignment');
const BROWSED_SET_ID = ASSIGNMENT_ID ? '' : String(URL_PARAMS.get('setId') || '').trim();
const browsedSetStartButtons = ['startSession', 'startSessionMobile', 'startSessionDock', 'startLast', 'startLastMobile', 'startLastDock']
  .map(id => $(id)).filter(Boolean);
if (BROWSED_SET_ID) browsedSetStartButtons.forEach(button => { button.disabled = true; });
let ASSIGNMENT_STORAGE_KEY = null;
let HAS_ASSIGNMENT_PAYLOAD = false;
function assignmentStorageKey(assignId, userId = StorageScopeUserId) {
  const id = String(assignId || '').trim();
  if (!id) return null;
  return `ihbb_assignment_${id}_${normalizeStorageScopeUserId(userId) || STORAGE_SCOPE_GUEST}`;
}
function refreshAssignmentStorageState(userId = StorageScopeUserId) {
  ASSIGNMENT_STORAGE_KEY = assignmentStorageKey(ASSIGNMENT_ID, userId);
  if (!ASSIGNMENT_STORAGE_KEY) {
    HAS_ASSIGNMENT_PAYLOAD = false;
    return;
  }
  try { HAS_ASSIGNMENT_PAYLOAD = !!localStorage.getItem(ASSIGNMENT_STORAGE_KEY); } catch { HAS_ASSIGNMENT_PAYLOAD = false; }
}

// Assignment launch plumbing. The student dashboard writes an assignment payload to
// localStorage, then redirects here with ?assignment=<id>. Init applies the payload
// AFTER it has restored the persisted library, so the injected volatile set can never
// be wiped by loadAll() (which was leaving students stranded on the Setup view).

let ActiveAssignmentLaunch = null;
let AssignmentSessionActive = false;
function saveAssignmentProgress() {
  if (!AssignmentSessionActive || !ActiveAssignmentLaunch || !App.order.length) return false;
  const completed = App.resultsCorrect.length;
  const ok = AssignmentProgress.save(StorageScopeUserId, ASSIGNMENT_ID, ActiveAssignmentLaunch.retryMode, {
    title: ActiveAssignmentLaunch.title,
    items: App.order.map(i => App.pool[i]),
    results: App.resultsCorrect.slice(), answers: App.submittedAnswers.slice(0, completed),
    buzzTimes: App.sessionBuzzTimes.slice(), details: App.attemptDetails.slice(), sessionId: App.sessionId,
    elapsed: Math.max(0, performance.now() - App.startTs),
    draft: completed <= App.i && ['typing', 'grading'].includes(App.phase) ? ($('user-answer')?.value || '') : '',
    typing: completed <= App.i && ['typing', 'grading'].includes(App.phase)
  });
  const status = $('assignment-save-status');
  if (status) status.textContent = ok ? 'Progress saved on this browser' : 'Could not save progress. Keep this page open.';
  return ok;
}
function resumeAssignment(saved) {
  stopSpeech(true);
  if (App._cdIv) { clearInterval(App._cdIv); App._cdIv = null; }
  App.pool = saved.items; App.order = saved.items.map((_, i) => i);
  App.resultsCorrect = saved.results.slice(); App.submittedAnswers = saved.answers.slice();
  App.attemptDetails = saved.details || [];
  App.sessionBuzzTimes = saved.buzzTimes || []; App.correct = saved.results.filter(Boolean).length;
  App.i = saved.results.length; App.sessionId = saved.sessionId;
  App.startTs = performance.now() - (saved.elapsed || 0); App.submitBusy = false;
  App.sessionOverrideItems = null; AssignmentSessionActive = true;
  App.answerMode = 'competition';
  $('view-practice').dataset.answerMode = App.answerMode;
  $('study-clue').hidden = true;
  navSet('nav-practice'); SHOW('view-practice'); updateHeader();
  if (App.i >= App.order.length) { finishSession(); return; }
  if (saved.typing) {
    App.curItem = App.pool[App.i]; App.buzzAt = null;
    startTypingPhase(10); $('user-answer').value = saved.draft || '';
  } else { nextQuestion(true); }
  toast('Assignment progress restored.');
}
function showAssignmentResumePrompt(saved, onContinue) {
  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-label', 'Continue where you left off?');
  dialog.className = 'card'; dialog.style.cssText = 'max-width:440px;width:calc(100% - 40px);padding:24px;';
  const heading = document.createElement('h2'); heading.textContent = 'Continue where you left off?';
  const copy = document.createElement('p'); copy.textContent = `${saved.title}: ${saved.results.length} of ${saved.items.length} answered. Progress is saved on this browser.`;
  const go = document.createElement('button'); go.className = 'btn pri'; go.textContent = 'Continue assignment';
  const later = document.createElement('button'); later.className = 'btn ghost'; later.textContent = 'Later';
  later.style.marginLeft = '8px';
  go.onclick = () => { dialog.close(); onContinue(); };
  later.onclick = () => dialog.close();
  dialog.addEventListener('close', () => dialog.remove());
  dialog.append(heading, copy, go, later); document.body.append(dialog); dialog.showModal();
}
function offerSavedAssignmentFromSetup() {
  if (ASSIGNMENT_ID || BROWSED_SET_ID || URL_PARAMS.has('quick') || URL_PARAMS.has('view') || URL_PARAMS.has('pending')) return;
  const saved = AssignmentProgress.list(StorageScopeUserId)[0];
  if (!saved) return;
  const open = () => { window.location.href = 'index.html?drill=1&assignment=' + encodeURIComponent(saved.id); };
  const button = document.createElement('button'); button.className = 'btn pri';
  button.textContent = 'Continue assignment: ' + saved.title; button.onclick = open;
  $('view-setup')?.prepend(button);
  showAssignmentResumePrompt(saved, open);
}
window.addEventListener('pagehide', saveAssignmentProgress);
document.addEventListener('visibilitychange', () => { if (document.hidden) saveAssignmentProgress(); });
$('user-answer')?.addEventListener('input', saveAssignmentProgress);
$('user-answer')?.addEventListener('keydown', event => {
  if (event.key === 'Enter' && !event.isComposing) {
    event.preventDefault();
    submitAnswer(false);
  }
});
$('btn-save-assignment')?.addEventListener('click', () => {
  if (App.phase === 'grading') { toast('Please wait for your answer to finish grading.'); return; }
  if (saveAssignmentProgress()) window.location.href = 'student.html?tab=assignments';
});

let AssignmentLaunchResolve = null;
const ASSIGNMENT_LAUNCH_READY = new Promise((resolve) => { AssignmentLaunchResolve = resolve; });

async function applyPendingAssignmentLaunch() {
  if (!ASSIGNMENT_ID) {
    AssignmentLaunchResolve({ ok: false, reason: 'no-assignment-param' });
    return;
  }
  await initStorageScope();
  refreshAssignmentStorageState();
  const storageKey = ASSIGNMENT_STORAGE_KEY || assignmentStorageKey(ASSIGNMENT_ID);
  const raw = storageKey ? safeReadJson(storageKey, null) : null;
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.questions)) {
    AssignmentLaunchResolve({ ok: false, reason: 'no-payload', storageKey });
    return;
  }
  try {
    const retryMode = String(raw.retryMode || 'first').trim().toLowerCase();
    let items = raw.questions.map(q => ({
      id: q.question_id || q.id || uid(),
      question: q.question_text || q.question || q.q || '',
      answer: q.answer_text || q.answer || q.a || '',
      aliases: Array.isArray(q.aliases) ? q.aliases : [],
      meta: { category: q.category || '', era: q.era || '', source: q.source || 'assignment' }
    })).filter((item) => item.id && item.question && item.answer);
    if (retryMode === 'missed') {
      const missedSet = new Set((Array.isArray(raw.missedIds) ? raw.missedIds : []).map(x => String(x || '').trim()).filter(Boolean));
      if (missedSet.size) items = items.filter((item) => missedSet.has(String(item.id || '').trim()));
    }
    if (!items.length) {
      AssignmentLaunchResolve({ ok: false, reason: 'no-items', storageKey });
      return;
    }

    const title = String(raw.title || '').trim() || 'Assignment';
    const titleSuffix = retryMode === 'missed' ? ' - missed-question retry' : (retryMode === 'all' ? ' - practice retry' : '');
    const set = {
      id: 'assignment_' + ASSIGNMENT_ID,
      name: title + titleSuffix,
      items,
      volatile: true,
      assignment: true
    };
    // Replace any stale set for this assignment, then put the fresh one first.
    Library.sets = [set, ...(Array.isArray(Library.sets) ? Library.sets : []).filter(existing => String(existing?.id || '') !== set.id)];
    Library.activeSetId = set.id;
    renderLibrarySelectors();
    updateSetMeta();

    // Run exactly these items, in random order, ignoring filters and wrong-bank state.
    App.sessionOverrideItems = items.slice();
    App.size = 'all';
    setPracticeWrongBank(false);
    App.filters = { cat: '', cats: [], era: '', eras: [], src: '' };

    AssignmentLaunchResolve({
      ok: true,
      storageKey,
      assignId: ASSIGNMENT_ID,
      title,
      retryMode,
      originalQuestionCount: Number(raw.originalQuestionCount) || items.length,
      items
    });
  } catch (err) {
    console.error('Assignment launch error:', err);
    AssignmentLaunchResolve({ ok: false, reason: 'error', storageKey, error: err });
  }
}

/********************* Voices *********************/
const PREF = [/Microsoft .* Online .*Natural/i, /Google US English/i, /en[-_]?US/i, /en[-_]?GB/i];
const englishOnly = (arr) => arr.filter(v => /^en(-|_)?/i.test(v.lang) || /English/i.test(v.name));
const scoreVoice = (v) => {
  let s = 0;
  for (let i = 0; i < PREF.length; i++) {
    if (PREF[i].test(v.name) || PREF[i].test(v.lang || "")) { s += (PREF.length - i) * 10; break; }
  }
  if (/en(-|_)US/i.test(v.lang || "") || /US/i.test(v.name)) s += 3;
  if (/Natural|Neural/i.test(v.name)) s += 2;
  return s;
};

function populateVoices() {
  const all = window.speechSynthesis?.getVoices() || [];
  const eng = englishOnly(all).sort((a, b) => (scoreVoice(b) - scoreVoice(a)) || a.name.localeCompare(b.name));
  const sel = $('voiceSel'); if (!sel) return;
  sel.innerHTML = '';
  for (const v of eng) { const o = document.createElement('option'); o.value = v.name; o.textContent = `${v.name} • ${v.lang}`; sel.appendChild(o); }
  if (eng.length) {
    const defaultVoice = eng.find(v => /\bZira\b|\bFemale\b/i.test(v.name)) || eng[0];
    sel.value = Settings.voice && eng.some(v => v.name === Settings.voice) ? Settings.voice : defaultVoice.name;
    Settings.voice = sel.value;
  }
}
if (window.speechSynthesis) window.speechSynthesis.onvoiceschanged = populateVoices;

const rate = () => parseFloat(($('rate') && $('rate').value) || '1.0');
const curVoice = () => window.speechSynthesis?.getVoices().find(v => v.name === ($('voiceSel') && $('voiceSel').value));

let speechRun = 0;
function renderSpeechCaption(text, complete = false) {
  if (!Settings.captions) return;
  const caption = $('speech-caption');
  if (!caption) return;
  caption.textContent = text;
  caption.hidden = !text;
  caption.classList.toggle('complete', complete);
  if (!complete) caption.scrollTop = caption.scrollHeight;
}
function clearSpeechCaption() {
  const caption = $('speech-caption');
  if (caption) { caption.textContent = ''; caption.hidden = true; caption.classList.remove('complete'); }
}
function stopSpeech(clearCaption = false) {
  speechRun++;
  if (clearCaption) clearSpeechCaption();
  try { window.speechSynthesis.cancel(); } catch { /* noop */ }
}
function speakOnce(text, voice, r = 1.0, pitch = 1.0, maxMs = 45000, captionEvents = null) {
  if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return Promise.resolve(false);
  try { window.speechSynthesis.cancel(); } catch { }
  try { window.speechSynthesis.resume(); } catch { }
  return new Promise((resolve) => {
    const run = speechRun;
    const u = new SpeechSynthesisUtterance(text);
    if (voice) u.voice = voice;
    u.rate = r; u.pitch = pitch;
    let done = false;
    const finish = (completed) => {
      if (done) return;
      done = true;
      clearTimeout(t);
      const finishedCurrentRun = completed && run === speechRun;
      captionEvents?.onFinish?.(finishedCurrentRun);
      resolve(finishedCurrentRun);
    };
    const t = setTimeout(() => { finish(false); try { window.speechSynthesis.cancel(); } catch { } }, maxMs);
    u.onstart = () => { if (run === speechRun) captionEvents?.onStart?.(); };
    u.onboundary = (event) => { if (run === speechRun) captionEvents?.onBoundary?.(event); };
    u.onend = () => finish(true);
    u.onerror = () => finish(false);
    window.speechSynthesis.speak(u);
  });
}
function splitSentences(text) {
  const parts = text.replace(/\s+/g, ' ').match(/[^.!?;—]+[.!?;—]?/g) || [text];
  return parts.map(s => s.trim()).filter(Boolean);
}
async function readProgressive(text) {
  const run = speechRun;
  App.rollingSentences = splitSentences(text);
  App.lastLines = [];
  let spoken = '';
  let allRead = true;
  for (const s of App.rollingSentences) {
    if (App.readingAbort || run !== speechRun) break;
    App.lastLines.push(s); if (App.lastLines.length > 2) App.lastLines.shift();
    const prefix = spoken ? `${spoken} ` : '';
    const words = Array.from(s.matchAll(/\S+/g), match => ({ start: match.index, end: match.index + match[0].length }));
    let revealedEnd = 0;
    let fallbackDelay = null;
    let fallbackInterval = null;
    const revealThrough = (end) => {
      revealedEnd = Math.max(revealedEnd, end);
      renderSpeechCaption(prefix + s.slice(0, revealedEnd));
    };
    const stopFallback = () => { clearTimeout(fallbackDelay); clearInterval(fallbackInterval); };
    const scheduleFallback = () => {
      stopFallback();
      fallbackDelay = setTimeout(() => {
        fallbackInterval = setInterval(() => {
          const next = words.find(word => word.end > revealedEnd);
          if (next) revealThrough(next.end);
          else stopFallback();
        }, Math.max(180, 330 / rate()));
      }, Math.max(300, 500 / rate()));
    };
    const completed = await speakOnce(s, curVoice(), rate(), 1.0, 15000, {
      onStart() {
        if (!Settings.captions || !words.length) return;
        revealThrough(words[0].end);
        scheduleFallback();
      },
      onBoundary(event) {
        if (event.name && event.name !== 'word') return;
        const index = Math.max(0, Number(event.charIndex) || 0);
        const word = words.find(item => index <= item.end);
        if (word) revealThrough(word.end);
        scheduleFallback();
      },
      onFinish(wasCompleted) {
        stopFallback();
        if (wasCompleted && Settings.captions) revealThrough(s.length);
      }
    });
    if (run !== speechRun || App.readingAbort) break;
    if (!completed) allRead = false;
    spoken = prefix + s;
  }
  if (allRead && run === speechRun && !App.readingAbort) renderSpeechCaption(text.trim(), true);
}
function replayLast() {
  if (!App.lastLines.length) return;
  speakOnce(App.lastLines.join(' '), curVoice(), rate(), 1.0, 12000);
}
document.addEventListener('visibilitychange', () => {
  try { if (document.visibilityState === 'visible') window.speechSynthesis.resume(); } catch { }
});

/********************* Beeps (WebAudio) *********************/
let ac = null;
function AC() { if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { } } return ac; }
function beep(freq = 880, dur = 0.11, type = 'sine', peak = 0.25) {
  const ctx = AC(); if (!ctx) return;
  const o = ctx.createOscillator(); const g = ctx.createGain();
  o.connect(g); g.connect(ctx.destination);
  o.frequency.value = freq; o.type = type;
  g.gain.setValueAtTime(0.0001, ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(peak, ctx.currentTime + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
  o.start(); o.stop(ctx.currentTime + dur);
}
const FEEDBACK_HAPTICS = Object.freeze({
  tap: [8],
  nav: [10],
  start: [12, 32, 12],
  next: [9],
  buzz: [20],
  reveal: [10, 18, 10],
  submit: [10],
  correct: [14, 28, 20],
  wrong: [38, 50, 16],
  finish: [26, 34, 26],
  mastered: [8, 20, 14],
  unmastered: [18]
});
function playFeedbackCue(name, opts = {}) {
  const allowSound = (opts.sound !== false) && !!Settings.cueBeep;
  const allowHaptic = (opts.haptic !== false) && !!Settings.haptics;

  if (allowSound) {
    if (name === 'tap') {
      beep(980, 0.03, 'triangle', 0.07);
    } else if (name === 'nav') {
      beep(700, 0.035, 'triangle', 0.08);
    } else if (name === 'start') {
      beep(740, 0.07, 'triangle', 0.12);
      setTimeout(() => beep(988, 0.09, 'triangle', 0.13), 95);
    } else if (name === 'next') {
      beep(840, 0.04, 'sine', 0.09);
    } else if (name === 'buzz') {
      beep(620, 0.05, 'square', 0.12);
      setTimeout(() => beep(760, 0.06, 'square', 0.12), 70);
    } else if (name === 'reveal') {
      beep(520, 0.06, 'triangle', 0.1);
      setTimeout(() => beep(650, 0.07, 'triangle', 0.1), 85);
    } else if (name === 'submit') {
      beep(560, 0.05, 'sine', 0.1);
      setTimeout(() => beep(620, 0.05, 'sine', 0.1), 70);
    } else if (name === 'correct') {
      beep(880, 0.08, 'sine', 0.16);
      setTimeout(() => beep(1320, 0.11, 'sine', 0.16), 95);
    } else if (name === 'wrong') {
      beep(230, 0.14, 'sawtooth', 0.15);
      setTimeout(() => beep(170, 0.16, 'sawtooth', 0.14), 130);
    } else if (name === 'finish') {
      beep(659, 0.08, 'triangle', 0.13);
      setTimeout(() => beep(784, 0.08, 'triangle', 0.13), 85);
      setTimeout(() => beep(988, 0.12, 'triangle', 0.14), 170);
    } else if (name === 'mastered') {
      beep(760, 0.06, 'triangle', 0.1);
      setTimeout(() => beep(1010, 0.08, 'triangle', 0.12), 90);
    } else if (name === 'unmastered') {
      beep(340, 0.08, 'triangle', 0.09);
    }
  }

  if (!allowHaptic) return;
  const pattern = FEEDBACK_HAPTICS[name];
  if (pattern) vibrate(pattern);
}

/********************* Library & Parsing *********************/
function loadAll() {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY_SETTINGS));
    if (stored) Object.assign(Settings, { answerMode: 'competition' }, stored);
  } catch { }
  renderPracticeMode();
  renderLastDrill();
  try { const L = JSON.parse(localStorage.getItem(KEY_LIBRARY) || '{}'); if (L && L.sets) Object.assign(Library, L); } catch { }
  try { Presets = JSON.parse(localStorage.getItem(KEY_PRESETS) || '{}'); } catch { }
}
function saveLibrary() {
  try {
    const toSave = Object.assign({}, Library, { sets: Library.sets.filter(s => !s.volatile) });
    localStorage.setItem(KEY_LIBRARY, JSON.stringify(toSave));
  } catch (err) {
    throw err;
  }
}
function saveSettings() { localStorage.setItem(KEY_SETTINGS, JSON.stringify(Settings)); }
function savePresets() { localStorage.setItem(KEY_PRESETS, JSON.stringify(Presets)); }

function questionSetGroupLabel(set) {
  if (set?.savedSet) return 'My saved sets';
  if (String(set?.id || '') === STUDY_LATER_SET_ID) return 'Study Later';
  if (set?.volatile || /IHBB Questions/i.test(String(set?.name || ''))) return 'IHBB Question Bank';
  return 'Other sets';
}

function questionSetDisplayName(set) {
  if (set?.savedSet) return String(set?.name || 'Untitled set').trim() || 'Untitled set';
  if (isMistakeNotebookSetId(set?.id)) return MISTAKE_NOTEBOOK_SET_NAME;
  if (String(set?.id || '') === STUDY_LATER_SET_ID) return 'Study Later';
  if (set?.volatile || /IHBB Questions/i.test(String(set?.name || ''))) return 'IHBB Question Bank';
  return String(set?.name || 'Untitled set').trim() || 'Untitled set';
}

function questionSetSelectorRank(set) {
  if (!set?.savedSet && (set?.volatile || /IHBB Questions/i.test(String(set?.name || '')))) return 0;
  if (isMistakeNotebookSetId(set?.id)) return 1;
  if (String(set?.id || '') === STUDY_LATER_SET_ID) return 2;
  if (set?.savedSet) return 3;
  return 4;
}

function questionSetTypeLabel(set) {
  if (set?.savedSet) return 'My saved set';
  if (isMistakeNotebookSetId(set?.id)) return 'Mistake Notebook';
  if (String(set?.id || '') === STUDY_LATER_SET_ID) return 'Study Later';
  if (set?.volatile || /IHBB Questions/i.test(String(set?.name || ''))) return 'IHBB Question Bank';
  return 'Saved on this device';
}

// The Mistake Notebook question set is derived from spaced-repetition records, so it
// always reflects the current notebook instead of a snapshot saved at build time.
function libraryItemsById() {
  const itemById = new Map();
  for (const libSet of (Array.isArray(Library.sets) ? Library.sets : [])) {
    for (const item of (libSet?.items || [])) {
      const id = String(item?.id || '').trim();
      if (id && !itemById.has(id)) itemById.set(id, item);
    }
  }
  return itemById;
}

function buildMistakeNotebookItems() {
  const records = getSRS();
  const now = Date.now();
  const itemById = libraryItemsById();
  return Object.entries(records)
    .map(([id, rec]) => {
      const base = itemById.get(id) || null;
      const dueAt = Number(rec?.dueAt || 0);
      return {
        id,
        question: String(base?.question || rec?.q || '').trim() || '(Question audio only)',
        answer: String(base?.answer || rec?.answer || '').trim() || '(answer)',
        aliases: (Array.isArray(base?.aliases) && base.aliases.length)
          ? base.aliases
          : (Array.isArray(rec?.aliases) ? rec.aliases : []),
        meta: {
          category: String(base?.meta?.category || rec?.category || '').trim(),
          era: String(base?.meta?.era || rec?.era || '').trim(),
          source: String(base?.meta?.source || rec?.source || '').trim()
        },
        srsBox: Number(rec?.box || 1),
        srsDueAt: dueAt,
        srsDue: dueAt <= now
      };
    })
    .sort((left, right) => (left.srsDueAt || 0) - (right.srsDueAt || 0));
}

function buildMistakeNotebookSet() {
  return {
    id: MISTAKE_NOTEBOOK_SET_ID,
    name: MISTAKE_NOTEBOOK_SET_NAME,
    items: buildMistakeNotebookItems(),
    volatile: true,
    mistakeNotebookSet: true
  };
}

function mistakeNotebookCounts(counts = {}) {
  return {
    total: Number.isFinite(counts.total) ? counts.total : wrongRecords().length,
    due: Number.isFinite(counts.due) ? counts.due : srsDueList().length
  };
}

function mistakeNotebookSummaryText(counts = {}) {
  const { total, due } = mistakeNotebookCounts(counts);
  if (!total) return 'No saved mistakes yet';
  return `${total} saved mistake${total === 1 ? '' : 's'} • ${due} due now`;
}

function mistakeNotebookOptionLabel(counts = {}) {
  const { total, due } = mistakeNotebookCounts(counts);
  if (!total) return `${MISTAKE_NOTEBOOK_SET_NAME} (empty)`;
  return due
    ? `${MISTAKE_NOTEBOOK_SET_NAME} (${total} • ${due} due)`
    : `${MISTAKE_NOTEBOOK_SET_NAME} (${total})`;
}

function ensureMistakeNotebookOption(select, counts = {}) {
  if (!select) return;
  const existing = Array.from(select.options || []).find(option => option.value === MISTAKE_NOTEBOOK_SET_ID) || null;
  const option = existing || document.createElement('option');
  option.value = MISTAKE_NOTEBOOK_SET_ID;
  option.textContent = mistakeNotebookOptionLabel(counts);
  if (existing) return;
  const first = (select.options || [])[0] || null;
  if (first) select.insertBefore(option, first.nextSibling);
  else select.appendChild(option);
}

function refreshMistakeNotebookOptions(counts = {}) {
  ensureMistakeNotebookOption($('qs-picker'), counts);
  ensureMistakeNotebookOption($('lib-set-sel'), counts);
}

function fillQuestionSetSelector(select) {
  if (!select) return;
  select.innerHTML = '';
  const orderedSets = Library.sets
    .map((set, index) => ({ set, index }))
    .sort((left, right) => questionSetSelectorRank(left.set) - questionSetSelectorRank(right.set) || left.index - right.index)
    .map(({ set }) => set);
  for (const set of orderedSets) {
    const option = document.createElement('option');
    option.value = set.id;
    option.textContent = questionSetDisplayName(set);
    select.appendChild(option);
  }
}

function renderLibrarySelectors() {
  const sel1 = $('qs-picker'); const sel2 = $('lib-set-sel'); if (!sel1 || !sel2) return;
  if (!Library.sets.length) {
    sel1.innerHTML = ''; sel2.innerHTML = '';
    const o = document.createElement('option'); o.value = ''; o.textContent = 'No question sets available';
    sel1.appendChild(o); sel2.appendChild(o.cloneNode(true));
    ensureMistakeNotebookOption(sel1);
    ensureMistakeNotebookOption(sel2);
    if (isMistakeNotebookSetId(Library.activeSetId)) sel1.value = MISTAKE_NOTEBOOK_SET_ID;
    const qm = $('qs-meta'); if (qm) qm.textContent = SavedQuestionSets.loading ? 'Loading your question sets…' : 'Question sets are unavailable right now.';
    const lc = $('lib-count'); if (lc) lc.textContent = '0';
    const lca = $('lib-cats'); if (lca) lca.textContent = '—';
    const le = $('lib-eras'); if (le) le.textContent = '—';
    updateSetupOverview();
    return;
  }
  fillQuestionSetSelector(sel1);
  fillQuestionSetSelector(sel2);
  ensureMistakeNotebookOption(sel1);
  ensureMistakeNotebookOption(sel2);
  if (!isMistakeNotebookSetId(Library.activeSetId) && !Library.sets.some(set => set.id === Library.activeSetId)) {
    Library.activeSetId = findPrimaryQuestionSet()?.id || Library.sets[0].id;
  }
  sel1.value = Library.activeSetId; sel2.value = Library.activeSetId;
  updateSetMeta();
}
function getActiveSet() {
  if (isMistakeNotebookSetId(Library.activeSetId)) return buildMistakeNotebookSet();
  return Library.sets.find(s => s.id === Library.activeSetId) || null;
}

function updateSetMeta() {
  const set = getActiveSet();
  if (!set?.partialBank && App.filters.bowlTopic && !getSelectedBowlTopic()) App.filters.bowlTopic = '';
  renderBowlTopicPicker();
  const qm = $('qs-meta');
  if (qm) {
    if (isMistakeNotebookSetId(Library.activeSetId)) {
      const total = set ? set.items.length : 0;
      const due = srsDueList().length;
      qm.textContent = total
        ? `${total} saved mistake${total === 1 ? '' : 's'} • ${due} due now • updates automatically`
        : 'No saved mistakes yet. Miss a question in practice and it appears here automatically.';
    } else {
      qm.textContent = set
        ? `${(set.bankTotal || set.items.length).toLocaleString()} questions • ${set.partialBank ? 'Quick drill ready' : questionSetTypeLabel(set)}`
        : (SavedQuestionSets.loading ? 'Loading your question sets…' : 'Choose a question set to begin.');
    }
  }
  const lc = $('lib-count'); if (lc) lc.textContent = set ? (set.bankTotal || set.items.length).toLocaleString() : '0';
  const cats = set ? [...new Set(set.items.map(it => it.meta?.category || '').filter(Boolean))] : [];
  const eras = set ? sortEraCodes([...new Set(set.items.map(it => it.meta?.era || '').filter(Boolean))]) : [];
  const lca = $('lib-cats'); if (lca) lca.textContent = cats.length ? String(cats.length) : '—';
  const le = $('lib-eras'); if (le) le.textContent = eras.length ? String(eras.length) : '—';

  const fc = $('filter-cat'); const fs = $('filter-src');
  if (fc) {
    fc.innerHTML = '<option value="">All</option>';
    for (const c of cats) { const o = document.createElement('option'); o.value = c; o.textContent = c; fc.appendChild(o); }
    if (App.filters.cat) {
      try { fc.value = App.filters.cat; } catch { }
    }
  }
  if (fs) {
    fs.innerHTML = '<option value="">All</option>';
    const srcs = set ? [...new Set(set.items.map(it => it.meta?.source || '').filter(Boolean))] : [];
    for (const s of srcs) { const o = document.createElement('option'); o.value = s; o.textContent = s; fs.appendChild(o); }
  }

  const lfc = $('lib-filter-cat'); const lfe = $('lib-filter-era');
  const libraryCategory = lfc?.value;
  const libraryEra = lfe?.value;
  if (lfc) { lfc.innerHTML = '<option value="">All regions</option>'; for (const c of cats) { const o = document.createElement('option'); o.value = c; o.textContent = c; lfc.appendChild(o); } }
  if (lfe) { lfe.innerHTML = '<option value="">All eras</option>'; for (const e of eras) { const o = document.createElement('option'); o.value = e; o.textContent = getEraName(e); lfe.appendChild(o); } }

  if (libraryCategory && cats.includes(libraryCategory)) lfc.value = libraryCategory;
  if (libraryEra && eras.includes(libraryEra)) lfe.value = libraryEra;
  updateFilterRow();
  renderCategoryChips(cats);
  renderEraChips(eras);
  updateSetupOverview();
  if (!BROWSED_SET_ID && !URL_PARAMS.has('quick') && !URL_PARAMS.has('view') && !URL_PARAMS.has('retrySession') && !(ASSIGNMENT_ID && HAS_ASSIGNMENT_PAYLOAD)) applyPendingCoachGuidedDrill();
}

function normalizeSavedQuestionSet(row) {
  let rawQuestions = row?.questions;
  if (typeof rawQuestions === 'string') {
    try { rawQuestions = JSON.parse(rawQuestions); } catch { rawQuestions = []; }
  }
  const items = normalizeJsonItems(rawQuestions);
  if (!items.length) return null;
  const set = {
    id: `${SAVED_QUESTION_SET_PREFIX}${String(row.id || '').trim()}`,
    savedSetId: String(row.id || '').trim(),
    name: String(row.title || 'Untitled set').trim() || 'Untitled set',
    items,
    visibility: String(row.visibility || 'private').trim(),
    savedSet: true,
    volatile: true
  };
  ensureSetItemSources(set, inferSourceFallbackForSet(set) || 'original');
  return set;
}

async function loadSavedQuestionSets(preferredSetId = '') {
  if (!window.supabaseClient || !StorageScopeUserId) return [];
  SavedQuestionSets.loading = true;
  SavedQuestionSets.error = '';
  try {
    const { data, error } = await window.supabaseClient
      .from('question_sets')
      .select('id, title, questions, visibility, created_at')
      .eq('creator_id', StorageScopeUserId)
      .order('created_at', { ascending: false });
    if (error) throw error;
    const sets = (Array.isArray(data) ? data : []).map(normalizeSavedQuestionSet).filter(Boolean);
    Library.sets = Library.sets.filter(set => !set?.savedSet).concat(sets);
    SavedQuestionSets.loaded = true;
    if (preferredSetId && Library.sets.some(set => set.id === preferredSetId)) {
      Library.activeSetId = preferredSetId;
    }
    renderLibrarySelectors();
    renderLibraryTable();
    saveLibrarySafe('remember question set selection');
    return sets;
  } catch (error) {
    SavedQuestionSets.error = String(error?.message || 'Unable to load saved sets');
    console.warn('[Question Sets] Saved sets could not be loaded.', error);
    toast('Your saved sets could not be loaded. The IHBB question bank is still available.');
    return [];
  } finally {
    SavedQuestionSets.loading = false;
    updateSetMeta();
  }
}

// Fetch the clicked set under the signed-in user's existing access rules.
// Shared sets can be practiced directly without adding a copy to My Sets.
async function launchBrowsedQuestionSet() {
  if (!BROWSED_SET_ID || ASSIGNMENT_ID) return false;
  try {
    if (!window.supabaseClient || !StorageScopeUserId) throw new Error('Sign in to practice this set.');
    const { data, error } = await window.supabaseClient
      .from('question_sets')
      .select('id, title, questions, visibility, created_at')
      .eq('id', BROWSED_SET_ID)
      .maybeSingle();
    if (error || !data) throw new Error('This set is no longer available or could not be loaded. Return to Browse Sets and try again.');
    const set = normalizeSavedQuestionSet(data);
    if (!set) throw new Error('This set has no playable questions. Choose another set in Browse Sets.');
    Library.sets = Library.sets.filter(existing => existing.id !== set.id).concat(set);
    Library.activeSetId = set.id;
    App.filters = { cat: '', cats: [], era: '', eras: [], src: '' };
    App.sessionOverrideItems = set.items.slice();
    setPracticeWrongBank(false);
    setLenFromPreset('all');
    renderLibrarySelectors();
    renderLibraryTable();
    saveLibrarySafe('remember browsed question set');
    toast(`Starting ${set.name}: ${set.items.length} questions`);
    startSession();
    return true;
  } catch (error) {
    navSet('nav-setup'); SHOW('view-setup');
    const notice = document.createElement('p');
    notice.id = 'set-launch-error';
    notice.className = 'card';
    notice.setAttribute('role', 'alert');
    notice.textContent = error.message;
    $('view-setup')?.prepend(notice);
    toast(error.message);
    return false;
  } finally {
    browsedSetStartButtons.forEach(button => { button.disabled = false; });
  }
}

const ERA_NAMES = window.IHBBCoachEra?.ERA_NAMES || {
  "01": "8000 BCE – 600 BCE",
  "02": "600 BCE – 600 CE",
  "03": "600 CE – 1450 CE",
  "04": "1450 CE – 1750 CE",
  "05": "1750 – 1914",
  "06": "1914 – 1991",
  "07": "1991 – Present"
};

function buildFocusTitle(focus) {
  const structured = [focus?.region, getEraName(focus?.era_code || focus?.era || '')].filter(Boolean).join(' • ');
  return structured || String(focus?.title || focus?.topic || '').trim() || 'Targeted Focus';
}

function questionMergeKey(item) {
  const question = String(item?.question || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  const answer = String(item?.answer || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  if (!question || !answer) return '';
  return `${answer}::${question}`;
}

function findPrimaryQuestionSet() {
  const sets = Array.isArray(Library.sets) ? Library.sets : [];
  return sets.find(set => !set?.assignment && /IHBB Questions/i.test(String(set?.name || '').trim()))
    || sets.find(set => set?.volatile && !set?.assignment)
    || sets.find(set => !set?.assignment)
    || null;
}

function mergeQuestionItems(existingItems, incomingItems) {
  const nextItems = Array.isArray(existingItems) ? existingItems.slice() : [];
  const byId = new Map();
  const byKey = new Map();
  for (const existing of nextItems) {
    const id = String(existing?.id || '').trim();
    const key = questionMergeKey(existing);
    if (id) byId.set(id, existing);
    if (key) byKey.set(key, existing);
  }
  const sessionItems = [];
  let insertedCount = 0;
  for (const raw of (incomingItems || [])) {
    const item = normalizeJsonItem(raw);
    if (!item) continue;
    item.meta = { ...(item.meta || {}), source: String(item?.meta?.source || 'generated').trim() || 'generated' };
    const id = String(item.id || '').trim();
    const key = questionMergeKey(item);
    const existing = (id && byId.get(id)) || (key && byKey.get(key)) || null;
    if (existing) {
      sessionItems.push(existing);
      continue;
    }
    nextItems.push(item);
    if (id) byId.set(id, item);
    if (key) byKey.set(key, item);
    sessionItems.push(item);
    insertedCount++;
  }
  return { items: nextItems, sessionItems, insertedCount };
}

function mergeGeneratedQuestionsIntoLibrary(incomingItems, { activate = true, persistLocal = true } = {}) {
  Library.sets = Array.isArray(Library.sets) ? Library.sets : [];
  let set = findPrimaryQuestionSet();
  if (!set) {
    set = { id: uid(), name: 'IHBB Questions', items: [], volatile: true };
    Library.sets.unshift(set);
  }
  const merged = mergeQuestionItems(set.items || [], incomingItems);
  set.items = merged.items;
  if (activate || !Library.activeSetId) Library.activeSetId = set.id;
  if (persistLocal) saveLibrarySafe('mergeGeneratedQuestionsIntoLibrary');
  renderLibrarySelectors();
  renderLibraryTable();
  updateSetMeta();
  updateFilterRowSafe();
  updateSetupOverview();
  return {
    set,
    sessionItems: merged.sessionItems,
    insertedCount: merged.insertedCount,
    totalCount: set.items.length
  };
}

function normalizeGeneratedQuestionRecord(raw) {
  return normalizeJsonItem({
    id: String(raw?.id || '').trim(),
    question: String(raw?.question_text || '').trim(),
    answer: String(raw?.answer_text || '').trim(),
    aliases: Array.isArray(raw?.aliases) ? raw.aliases : [],
    meta: {
      category: String(raw?.category || '').trim(),
      era: String(raw?.era || '').trim(),
      source: String(raw?.source || 'generated').trim() || 'generated'
    },
    topic: String(raw?.topic || '').trim(),
    created_from: String(raw?.created_from || '').trim(),
    created_by_role: String(raw?.created_by_role || '').trim()
  });
}

async function fetchPrivateGeneratedQuestionItems(forceCloud = false) {
  if (!window.supabaseClient || !GeneratedQuestionsSync.enabled) return [];
  try {
    const userId = await ensureSessionSyncUserId();
    if (!userId) return [];
    const { data, error } = await window.supabaseClient
      .from(GENERATED_SYNC_TABLE)
      .select('id, question_text, answer_text, aliases, category, era, source, topic, created_from, created_by_role')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(300);
    if (error) throw error;
    GeneratedQuestionsSync.hydrated = true;
    return (Array.isArray(data) ? data : []).map(normalizeGeneratedQuestionRecord).filter(Boolean);
  } catch (err) {
    if (forceCloud) handleGeneratedQuestionsSyncError(err);
    else console.warn('[GeneratedQuestionsSync] private fetch failed; using local only.', err);
    return [];
  }
}

async function syncGeneratedQuestionsToCloud(items) {
  const safeItems = normalizeJsonItems(items);
  if (!safeItems.length) return { cloudSaved: false, savedCount: 0 };
  const rows = safeItems.map((item) => ({
    id: String(item.id || '').trim(),
    question_text: String(item.question || '').trim(),
    answer_text: String(item.answer || '').trim(),
    aliases: Array.isArray(item.aliases) ? item.aliases : [],
    category: String(item.meta?.category || '').trim(),
    era: String(item.meta?.era || '').trim(),
    source: String(item.meta?.source || 'generated').trim() || 'generated',
    topic: String(item.topic || '').trim(),
    created_from: String(item.created_from || '').trim(),
    created_by_role: String(item.created_by_role || '').trim()
  }));
  const result = await queueGeneratedQuestionsSync(async (sb, userId) => {
    const payload = rows.map((row) => ({ ...row, user_id: userId }));
    const { error } = await sb.from(GENERATED_SYNC_TABLE).upsert(payload, { onConflict: 'id' });
    if (error) throw error;
    return payload.length;
  });
  return { cloudSaved: typeof result === 'number' && result > 0, savedCount: Number(result || 0) };
}

async function hydratePrivateGeneratedQuestions(forceCloud = false) {
  const items = await fetchPrivateGeneratedQuestionItems(forceCloud);
  if (!items.length) return false;
  mergeGeneratedQuestionsIntoLibrary(items, { activate: false, persistLocal: true });
  return true;
}

async function hydrateSharedGeneratedQuestions() {
  if (!window.supabaseClient) return [];
  try {
    const { data, error } = await window.supabaseClient
      .from(GENERATED_SYNC_TABLE)
      .select('id, question_text, answer_text, aliases, category, era, source, topic, created_from, created_by_role')
      .order('created_at', { ascending: false })
      .limit(1000);
    if (error) throw error;
    
    const items = (Array.isArray(data) ? data : []).map(normalizeGeneratedQuestionRecord).filter(Boolean);
    if (items.length) {
      mergeGeneratedQuestionsIntoLibrary(items, { activate: false, persistLocal: true });
    }
    return items;
  } catch (err) {
    console.warn('[GeneratedQuestionsSync] shared fetch failed.', err);
    return [];
  }
}

function renderSourceChips() {
  const wrap = $('src-chips'); if (!wrap) return;
  wrap.innerHTML = '';
  const sources = [
    { label: 'All sources', value: '' },
    { label: 'Original', value: 'original' },
    { label: 'Generated', value: 'generated' }
  ];
  const selected = String(App.filters.src || '').trim().toLowerCase();
  
  sources.forEach(src => {
    const chip = document.createElement('div');
    const isActive = selected === src.value;
    chip.className = 'chip' + (isActive ? ' active' : '');
    chip.textContent = src.label;
    chip.dataset.src = src.value;
    chip.onclick = () => {
      App.filters.src = src.value;
      renderSourceChips();
      updateSetupOverview();
    };
    wrap.appendChild(chip);
  });
}


function collectAvoidAnswers(focus = null) {
  const answers = new Set();
  for (const set of (Library.sets || [])) {
    for (const item of (set?.items || [])) {
      const sameRegion = !focus?.region || String(item?.meta?.category || '').trim() === String(focus.region || '').trim();
      const sameEra = !focus?.era || String(item?.meta?.era || '').trim() === String(coachEraToCode(focus.era, set) || focus.era || '').trim();
      if (sameRegion || sameEra || String(item?.meta?.source || '').trim() === 'generated') {
        const answer = String(item?.answer || '').trim();
        if (answer) answers.add(answer);
      }
      if (answers.size >= 60) return Array.from(answers);
    }
  }
  return Array.from(answers);
}

async function requestGeneratedQuestions(options = {}) {
  const payload = {
    count: Math.max(1, Math.min(12, Number.parseInt(String(options.count || 5), 10) || 5)),
    region: String(options.region || '').trim() || 'World',
    era: String(options.era || '').trim(),
    topic: String(options.topic || '').trim(),
    creator_role: String(options.creatorRole || '').trim() || 'student',
    created_from: String(options.createdFrom || '').trim() || 'practice',
    focus_reason: String(options.reason || '').trim(),
    reference_question: String(options.referenceQuestion || '').trim(),
    reference_answer: String(options.referenceAnswer || '').trim(),
    wrong_answer: String(options.wrongAnswer || '').trim(),
    avoid_answers: Array.isArray(options.avoidAnswers) ? options.avoidAnswers : collectAvoidAnswers(options)
  };
  const res = await IHBBSecurity.authenticatedFetch(window.supabaseClient, '/api/generate-questions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.error) {
    throw new Error(data?.error || `Question generation failed (${res.status})`);
  }
  return {
    items: (data.items || []).map(normalizeJsonItem).filter(Boolean)
  };
}

async function startGeneratedFocusDrill(focus, options = {}) {
  if (!focus) {
    toast('No focus available to generate');
    return false;
  }
  const title = buildFocusTitle(focus);
  const eraCode = String(coachEraToCode(focus.era_code || focus.era, getActiveSet()) || focus.era_code || focus.era || '').trim();
  const creatorRole = String(options.creatorRole || await ensureCurrentProfileRole() || 'student').trim() || 'student';
  const count = Math.max(1, Math.min(12, Number.parseInt(String(options.count || 6), 10) || 6));
  try {
    toast(`Generating ${count} fresh questions for ${title}...`);
    const generated = await requestGeneratedQuestions({
      count,
      region: String(focus.region || '').trim() || 'World',
      era: eraCode,
      topic: String(focus.topic || '').trim(),
      creatorRole,
      createdFrom: String(options.createdFrom || 'coach-focus').trim() || 'coach-focus',
      reason: String(focus.reason || options.reason || '').trim(),
      referenceQuestion: String(options.referenceQuestion || focus.reference_question || '').trim(),
      referenceAnswer: String(options.referenceAnswer || focus.reference_answer || '').trim(),
      wrongAnswer: String(options.wrongAnswer || focus.wrong_answer || '').trim(),
      avoidAnswers: collectAvoidAnswers({ region: focus.region, era: eraCode, topic: focus.topic })
    });
    const items = generated.items || [];
    if (!items.length) throw new Error('No valid generated questions were returned.');
    const mergeResult = mergeGeneratedQuestionsIntoLibrary(items, { activate: true, persistLocal: true });
    const syncResult = await syncGeneratedQuestionsToCloud(mergeResult.sessionItems);
    App.sessionOverrideItems = mergeResult.sessionItems.slice();
    App.size = 'all';
    setPracticeWrongBank(false);
    App.filters = { cat: '', cats: [], era: '', eras: [], src: '' };
    if (options.clearPending) clearPendingCoachDrill();
    if (options.startSession !== false) startSession();
    const persistenceNote = syncResult.cloudSaved
      ? ' Saved privately to your account.'
      : ' Saved only on this device.';
    toast(`Generated ${mergeResult.sessionItems.length} fresh question${mergeResult.sessionItems.length === 1 ? '' : 's'} for ${title}.${persistenceNote}`);
    return true;
  } catch (err) {
    toast(String(err?.message || err || 'Question generation failed'));
    return false;
  }
}

function getEraName(code) {
  return window.IHBBCoachEra?.toName?.(code) || ERA_NAMES[code] || String(code || '').trim();
}

function sortEraCodes(codes) {
  return (codes || []).slice().sort((a, b) => {
    const na = Number.parseInt(String(a), 10);
    const nb = Number.parseInt(String(b), 10);
    const aNum = Number.isFinite(na);
    const bNum = Number.isFinite(nb);
    if (aNum && bNum && na !== nb) return na - nb;
    if (aNum !== bNum) return aNum ? -1 : 1;
    return String(a).localeCompare(String(b));
  });
}

function updateFilterRow() {
  const set = getActiveSet();
  const hasMeta = set && set.items.some(it => it.meta?.category || it.meta?.era || it.meta?.source);
  const row = $('filter-row'); if (row) row.style.display = hasMeta ? 'flex' : 'none';
}

// Legacy meta-categories kept for backward-compatibility with old saved presets.
const CATEGORY_GROUPS = {
  'Asian History': ['East Asia', 'South Asia', 'Southeast Asia', 'Central Asia'],
  'Americas': ['North America', 'Latin America'],
};

function expandCategorySelection(selected) {
  const out = new Set();
  for (const s of selected) {
    if (CATEGORY_GROUPS[s]) CATEGORY_GROUPS[s].forEach(r => out.add(r));
    else out.add(s);
  }
  return Array.from(out);
}

// Setup screen: render multi-select category chips
function renderCategoryChips(cats) {
  const wrap = $('cat-chips'); if (!wrap) return;
  wrap.innerHTML = '';
  if (!cats.length) { wrap.appendChild(document.createTextNode('No regions available for this set.')); updateSetupOverview(); return; }
  // All chip
  const all = document.createElement('div');
  all.className = 'chip' + ((Array.isArray(App.filters.cats) && App.filters.cats.length) ? '' : ' active');
  all.textContent = 'All regions';
  all.dataset.cat = '';
  all.onclick = () => {
    App.filters.cats = [];
    App.filters.cat = '';
    renderCategoryChips(cats);
  };
  wrap.appendChild(all);
  // Category chips (every region directly selectable)
  const expanded = new Set(expandCategorySelection(Array.isArray(App.filters.cats) ? App.filters.cats : []));
  const chipCats = (cats || []).slice().sort((a, b) => String(a).localeCompare(String(b)));
  for (const c of chipCats) {
    const chip = document.createElement('div');
    const isActive = expanded.has(c);
    chip.className = 'chip' + (isActive ? ' active' : '');
    chip.textContent = c;
    chip.dataset.cat = c;
    chip.onclick = () => {
      const sel = new Set(expandCategorySelection(App.filters.cats || []));
      if (sel.has(c)) sel.delete(c); else sel.add(c);
      App.filters.cats = Array.from(sel);
      App.filters.cat = '';
      renderCategoryChips(cats);
    };
    wrap.appendChild(chip);
  }
  updateSetupOverview();
}

// Setup screen: render multi-select era chips
function renderEraChips(eras) {
  const wrap = $('era-chips'); if (!wrap) return;
  const eraList = sortEraCodes((eras || []).slice());
  wrap.innerHTML = '';
  if (!eraList.length) { wrap.appendChild(document.createTextNode('No eras available for this set.')); updateSetupOverview(); return; }

  // Backward compatibility with old presets that stored only filters.era
  if (!Array.isArray(App.filters.eras)) App.filters.eras = [];
  if (!App.filters.eras.length && App.filters.era) App.filters.eras = [App.filters.era];
  App.filters.eras = App.filters.eras.filter(Boolean).filter(e => eraList.includes(e));
  App.filters.era = App.filters.eras.length === 1 ? App.filters.eras[0] : '';

  // All eras chip
  const all = document.createElement('div');
  all.className = 'chip' + (App.filters.eras.length ? '' : ' active');
  all.textContent = 'All eras';
  all.onclick = () => {
    App.filters.eras = [];
    App.filters.era = '';
    renderEraChips(eraList);
  };
  wrap.appendChild(all);

  // Era chips
  const selected = new Set(App.filters.eras || []);
  for (const e of eraList) {
    const chip = document.createElement('div');
    chip.className = 'chip' + (selected.has(e) ? ' active' : '');
    chip.textContent = getEraName(e);
    chip.dataset.era = e;
    chip.onclick = () => {
      const sel = new Set(App.filters.eras || []);
      if (sel.has(e)) sel.delete(e); else sel.add(e);
      App.filters.eras = Array.from(sel);
      App.filters.era = App.filters.eras.length === 1 ? App.filters.eras[0] : '';
      renderEraChips(eraList);
    };
    wrap.appendChild(chip);
  }
  updateSetupOverview();
}

// Question normalization
function sanitizeItem(it) {
  if (!it || typeof it !== 'object') return;
  if (!Array.isArray(it.aliases)) it.aliases = [];
  it.question = String(it.question || '').replace(/\s+/g, ' ').trim();
  let ans = String(it.answer || '').replace(/\s+/g, ' ').trim();
  ans = ans.replace(/(\d{4}.*?(Round|Regional|Extra|Packet|Bee|Bowl|Championship).*)$/i, '').trim();
  const key = IHBBAnswerJudge.parseAnswer(ans.replace(/^"|"$/g, ''), it.aliases, it.instructions);
  it.answer = key.answer;
  it.aliases = key.aliases;
  if (key.instructions.length) it.instructions = key.instructions;
}
function stringVal(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string') return v.trim();
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return '';
}
function toAliasArray(v) {
  if (Array.isArray(v)) return v.map(stringVal).filter(Boolean);
  if (typeof v === 'string') {
    const s = v.trim();
    if (!s) return [];
    return s.split(/[;,|]/).map(x => x.trim()).filter(Boolean);
  }
  return [];
}
function normalizeMeta(raw) {
  const m = raw?.meta || raw?.metadata || {};
  return {
    category: stringVal(raw?.category ?? raw?.cat ?? raw?.region ?? m?.category ?? m?.cat ?? m?.region),
    era: stringVal(raw?.era ?? raw?.period ?? m?.era ?? m?.period),
    source: stringVal(raw?.source ?? raw?.src ?? m?.source ?? m?.src)
  };
}
function normalizeJsonItem(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const q = stringVal(raw.question ?? raw.q ?? raw.prompt ?? raw.text ?? raw.body);
  const a = stringVal(raw.answer ?? raw.a ?? raw.response ?? raw.correct ?? raw.solution);
  if (!q || !a) return null;
  const aliases = [
    ...toAliasArray(raw.aliases),
    ...toAliasArray(raw.accept),
    ...toAliasArray(raw.accepted),
    ...toAliasArray(raw.alts)
  ];
  const item = { id: stringVal(raw.id) || uid(), question: q, answer: a, aliases, instructions: raw.instructions, meta: normalizeMeta(raw) };
  sanitizeItem(item);
  item.aliases = Array.from(new Set((item.aliases || []).map(stringVal).filter(Boolean)));
  return item.question && item.answer ? item : null;
}
function normalizeJsonItems(rawItems) {
  if (!Array.isArray(rawItems)) return [];
  const out = [];
  for (const raw of rawItems) {
    const it = normalizeJsonItem(raw);
    if (it) out.push(it);
  }
  return out;
}
const IMPORT_LOG_PREFIX = '[IHBB Import]';
function topKeys(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return [];
  return Object.keys(obj).slice(0, 20);
}
function logImport(level, msg, extra) {
  const fn = (console && console[level]) ? console[level] : console.log;
  if (extra === undefined) fn(`${IMPORT_LOG_PREFIX} ${msg}`);
  else fn(`${IMPORT_LOG_PREFIX} ${msg}`, extra);
}
function saveLibrarySafe(context = 'saveLibrary') {
  try {
    saveLibrary();
    return true;
  } catch (err) {
    logImport('error', `${context}: saveLibrary failed: ${(err && err.name) || 'Error'}: ${(err && err.message) || String(err)}`, err);
    return false;
  }
}
function extractQuestionArray(obj) {
  if (Array.isArray(obj)) return obj;
  if (!obj || typeof obj !== 'object') return null;
  const directKeys = ['items', 'questions', 'data', 'records', 'rows'];
  for (const k of directKeys) {
    if (Array.isArray(obj[k])) return obj[k];
  }
  const nestedKeys = ['set', 'questionSet', 'payload', 'result', 'results', 'data'];
  for (const k of nestedKeys) {
    const v = obj[k];
    if (!v || typeof v !== 'object') continue;
    for (const kk of directKeys) {
      if (Array.isArray(v[kk])) return v[kk];
    }
  }
  return null;
}
function parseJsonImport(obj, fallbackName = 'Imported JSON') {
  if (!obj || typeof obj !== 'object') {
    logImport('error', 'parseJsonImport: root is not an object/array', { type: typeof obj });
    return null;
  }
  logImport('info', 'parseJsonImport: begin', {
    isArrayRoot: Array.isArray(obj),
    keys: topKeys(obj),
    fallbackName
  });
  if (Array.isArray(obj?.sets)) {
    const sets = [];
    obj.sets.forEach((s, i) => {
      const rawItems = extractQuestionArray(s);
      const items = normalizeJsonItems(rawItems);
      if (!items.length) return;
      sets.push({ id: stringVal(s?.id) || uid(), name: stringVal(s?.name) || `Set ${i + 1}`, items, bowlThirdQuarterGroups: IHBBBowlTopics.normalizeGroups(s.bowlThirdQuarterGroups, items), volatile: fallbackName === 'IHBB Questions' });
    });
    if (sets.length) {
      return { type: 'library', sets, activeSetId: stringVal(obj.activeSetId) || sets[0]?.id || null };
    }
    logImport('warn', 'parseJsonImport: found sets but none contained valid questions', {
      setCount: obj.sets.length
    });
  }
  const rawItems = extractQuestionArray(obj);
  const items = normalizeJsonItems(rawItems);
  if (!items.length) {
    logImport('error', 'parseJsonImport: no valid question items found', {
      keys: topKeys(obj),
      rawItemsDetected: Array.isArray(rawItems),
      rawItemsLength: Array.isArray(rawItems) ? rawItems.length : 0
    });
    return null;
  }
  logImport('info', 'parseJsonImport: parsed single set', { itemCount: items.length });
  return { type: 'set', set: { id: stringVal(obj.id) || uid(), name: stringVal(obj.name) || fallbackName, items, bowlThirdQuarterGroups: IHBBBowlTopics.normalizeGroups(obj.bowlThirdQuarterGroups, items), volatile: fallbackName === 'IHBB Questions' } };
}
/********************* Bowl third-quarter topics *********************/
function getSelectedBowlTopic() {
  return IHBBBowlTopics.selectedGroup(getActiveSet(), App.filters.bowlTopic);
}
function renderBowlTopicPicker() {
  const set = getActiveSet();
  const groups = set?.bowlThirdQuarterGroups || [];
  const wrap = $('bowl-topic-controls');
  const picker = $('bowl-topic-picker');
  if (!wrap || !picker) return;
  wrap.hidden = !groups.length;
  const search = String($('bowl-topic-search')?.value || '').trim().toLocaleLowerCase();
  picker.replaceChildren();
  const all = document.createElement('option');
  all.value = ''; all.textContent = 'All questions (no topic filter)'; picker.appendChild(all);
  let matches = 0;
  groups.slice().sort((a, b) => a.topic.localeCompare(b.topic) || a.packet.localeCompare(b.packet)).forEach(group => {
    const matchesSearch = !search || (group.topic + ' ' + group.packet).toLocaleLowerCase().includes(search);
    if (!matchesSearch && group.id !== App.filters.bowlTopic) return;
    if (matchesSearch) matches++;
    const option = document.createElement('option');
    option.value = group.id;
    option.textContent = group.topic + ' (' + group.questionIds.length + ') — ' + IHBBBowlTopics.packetLabel(group.packet);
    picker.appendChild(option);
  });
  picker.value = App.filters.bowlTopic || '';
  const group = getSelectedBowlTopic();
  const meta = $('bowl-topic-meta');
  if (meta) meta.textContent = group
    ? group.topic + ' • ' + group.questionIds.length + ' questions • Entire topic in packet order. ' + group.prompt
    : (matches ? matches + ' original topic groups. Choose one to practice its complete question sequence.' : 'No topics match this search.');
  ['cat-row', 'filter-row', 'session-length-row'].forEach(id => {
    const el = $(id); if (el) el.hidden = !!group;
  });
}
function renderPracticeBowlTopic() {
  const group = App.sessionBowlTopic;
  const banner = $('practice-bowl-topic');
  if (!banner) return;
  banner.hidden = !group;
  if ($('practice-bowl-topic-title')) $('practice-bowl-topic-title').textContent = group ? 'Third quarter: ' + group.topic : '';
  if ($('practice-bowl-topic-prompt')) $('practice-bowl-topic-prompt').textContent = group?.prompt || '';
}
$('bowl-topic-search')?.addEventListener('input', renderBowlTopicPicker);
$('bowl-topic-picker')?.addEventListener('change', e => {
  App.filters.bowlTopic = e.target.value;
  // Selecting a packet topic always practices the complete group, including
  // cross-region clues and questions with different historical eras.
  if (getSelectedBowlTopic()) {
    App.filters.cat = ''; App.filters.cats = []; App.filters.era = ''; App.filters.eras = []; App.filters.src = '';
  }
  renderBowlTopicPicker();
  updateSetMeta();
});

/********************* Presets *********************/
function renderPresets() {
  const sel = $('presetSel'); if (!sel) return;
  sel.innerHTML = '<option value="">Load preset…</option>';
  for (const k of Object.keys(Presets)) { const o = document.createElement('option'); o.value = k; o.textContent = k; sel.appendChild(o); }
}
function setChipActive(groupId, value, attr = 'n') {
  document.querySelectorAll(`#${groupId} .chip`).forEach(el => {
    el.classList.toggle('active', el.dataset[attr] === String(value));
  });
}
function setLenFromPreset(size) {
  const chips = Array.from(document.querySelectorAll('#len-chips .chip'));
  chips.forEach(c => c.classList.remove('active'));
  let matched = chips.find(c => c.dataset.n === String(size) || (size === 'all' && c.dataset.n === 'all'));
  if (matched) {
    matched.classList.add('active');
    if (matched.dataset.n === 'custom') {
      const lc = $('len-custom'); if (lc) { lc.style.display = 'inline-block'; lc.value = typeof size === 'number' ? size : ''; }
      App.size = typeof size === 'number' ? clamp(size, 1, 500) : 10;
    } else {
      const lc = $('len-custom'); if (lc) lc.style.display = 'none';
      App.size = (matched.dataset.n === 'all') ? 'all' : Number(matched.dataset.n || 10);
    }
  } else {
    const customChip = chips.find(c => c.dataset.n === 'custom');
    if (customChip) customChip.classList.add('active');
    const lc = $('len-custom'); if (lc) { lc.style.display = 'inline-block'; lc.value = typeof size === 'number' ? size : ''; }
    App.size = typeof size === 'number' ? clamp(size, 1, 500) : 10;
  }
}
function updateFilterRowSafe() { try { updateFilterRow(); } catch { } }
function applyPreset(p) {
  if (!p) return;
  try {
    if (p.answerMode) { Settings.answerMode = p.answerMode; renderPracticeMode(); }
    if (p.setId && (isMistakeNotebookSetId(p.setId) || Library.sets.some(set => set.id === p.setId))) {
      Library.activeSetId = p.setId;
      renderLibrarySelectors();
    }
    Settings.voice = p.voice; const vs = $('voiceSel'); if (vs) vs.value = p.voice;
    Settings.rate = p.rate ?? 1;
    const rr = $('rate'); if (rr) rr.value = Settings.rate;
    Settings.strict = !!p.strict; const sm = $('strictMode'); if (sm) sm.checked = Settings.strict;
    Settings.autoAdvance = !!p.autoAdvance; const aa = $('autoAdvance'); if (aa) aa.checked = Settings.autoAdvance;
    Settings.autoAdvanceDelay = p.autoAdvanceDelay ?? 1;
    const aad = $('autoAdvanceDelay'); if (aad) aad.value = Settings.autoAdvanceDelay;
    Settings.cueTicks = !!p.cueTicks; const ct = $('cueTicks'); if (ct) ct.checked = Settings.cueTicks;
    Settings.cueBeep = !!p.cueBeep; const cb = $('cueBeep'); if (cb) cb.checked = Settings.cueBeep;
    Settings.haptics = !!p.haptics; const hp = $('haptics'); if (hp) hp.checked = Settings.haptics;
    if (p.captions !== undefined) {
      Settings.captions = !!p.captions;
      const captions = $('captions'); if (captions) captions.checked = Settings.captions;
      if (!Settings.captions) clearSpeechCaption();
    }
    setPracticeWrongBank(!!p.practiceWrongBank || p.mode === 'srs');
    if (p.size !== undefined) setLenFromPreset(p.size);
    if (p.filters) {
      // Merge with defaults to keep new keys like 'cats' and 'eras'
      App.filters = Object.assign({ cat: '', cats: [], era: '', eras: [], src: '' }, p.filters);
    }
    renderBowlTopicPicker();
    if (!Array.isArray(App.filters.eras)) App.filters.eras = App.filters.era ? [App.filters.era] : [];
    App.filters.era = App.filters.eras.length === 1 ? App.filters.eras[0] : '';
    updateFilterRowSafe(); saveSettings();
    // Sync chips to preset selection
    try {
      const set = getActiveSet();
      const cats = set ? [...new Set(set.items.map(it => it.meta?.category || '').filter(Boolean))] : [];
      const eras = set ? sortEraCodes([...new Set(set.items.map(it => it.meta?.era || '').filter(Boolean))]) : [];
      renderCategoryChips(cats);
      renderEraChips(eras);
    } catch { }
    updateSetupOverview();
  } catch { /* noop */ }
}

/********************* Pool build & UI helpers *********************/
function buildFilteredPoolFromSet(set) {
  if (!set) return [];
  if (App.filters.bowlTopic) return IHBBBowlTopics.groupItems(set, App.filters.bowlTopic);
  let arr = set.items.slice();
  if (Array.isArray(App.filters.cats) && App.filters.cats.length) {
    arr = arr.filter(it => App.filters.cats.includes((it.meta?.category || '')));
  }
  if (App.filters.cat) arr = arr.filter(it => (it.meta?.category || '') === App.filters.cat);
  if (Array.isArray(App.filters.eras) && App.filters.eras.length) arr = arr.filter(it => App.filters.eras.includes((it.meta?.era || '')));
  else if (App.filters.era) arr = arr.filter(it => (it.meta?.era || '') === App.filters.era);
  if (App.filters.src) arr = arr.filter(it => {
    const src = String(it.meta?.source || 'original').trim().toLowerCase();
    const filterSrc = String(App.filters.src || '').trim().toLowerCase();
    return filterSrc ? src === filterSrc : true;
  });
  return arr;
}
function buildPool() {
  if (Array.isArray(App.sessionOverrideItems) && App.sessionOverrideItems.length) {
    App.pool = App.sessionOverrideItems.slice();
    return;
  }
  const set = getActiveSet();
  App.pool = buildFilteredPoolFromSet(set);
}
const shuffle = (n) => [...Array(n).keys()].sort(() => Math.random() - 0.5);
function sampleIndices(n, k) { const idx = shuffle(n); return k === 'all' ? idx : idx.slice(0, Math.min(n, Number(k) || 10)); }
function updateHeader() {
  const t = $('drill-total'); if (t) t.textContent = App.order.length || '—';
  const c = $('drill-correct'); if (c) c.textContent = String(App.correct);
  const ruled = App.resultsCorrect.filter(result => typeof result === 'boolean').length;
  const acc = ruled ? Math.round(App.correct / ruled * 100) + '%' : '—';
  const a = $('drill-acc'); if (a) a.textContent = acc;
  const answered = App.resultsCorrect.length;
  const p = $('drill-progress'); if (p) p.textContent = `${answered} / ${App.order.length} answered`;
  const bf = $('barfill'); if (bf) bf.style.width = (App.order.length ? (answered / App.order.length * 100) : 0) + '%';
}
function sessionLengthLabel(size, context = {}) {
  const availableCount = Number(context?.availableCount);
  if (size === 'all') {
    const total = Number.isFinite(availableCount) ? availableCount : Number(context?.items?.length || App.pool.length || 0);
    return total ? `All ${total} questions` : 'All available questions';
  }
  const n = Number(size || 10);
  if (Number.isFinite(availableCount) && availableCount > 0 && availableCount < n) {
    return `${availableCount} question${availableCount === 1 ? '' : 's'} available`;
  }
  return `${n} question${n === 1 ? '' : 's'}`;
}
function compactVoiceName(name) {
  const raw = String(name || '').trim();
  if (!raw) return 'Auto voice';
  return raw
    .replace(/\s*•.*$/, '')
    .replace(/^Microsoft\s+/i, '')
    .replace(/\s+Online.*$/i, '')
    .trim() || raw;
}
function updateSetupOverview() {
  const set = getActiveSet();
  const wrongBankEnabled = isWrongBankPracticeEnabled();
  const dueNow = srsDueList().length;
  // When the notebook is the active set its items are already the notebook, so reuse them.
  const wrongBankCount = (wrongBankEnabled && set) ? set.items.length : wrongRecords().length;
  const notebookCounts = { total: wrongBankCount, due: dueNow };
  const availableCount = wrongBankEnabled
    ? (() => {
      const notebookPool = set ? buildFilteredPoolFromSet(set) : [];
      const notebookDue = notebookPool.filter(item => item.srsDue);
      return (notebookDue.length ? notebookDue : notebookPool).length;
    })()
    : buildFilteredPoolFromSet(set).length;
  const cats = Array.isArray(App.filters.cats) ? App.filters.cats.filter(Boolean) : [];
  const eras = Array.isArray(App.filters.eras) ? App.filters.eras.filter(Boolean) : [];
  const bowlTopic = getSelectedBowlTopic();
  const setText = bowlTopic ? `Third quarter: ${bowlTopic.topic} (${bowlTopic.questionIds.length} questions)` : (set ? `${questionSetDisplayName(set)} (${(set.bankTotal || set.items.length).toLocaleString()} items)` : 'No set loaded');
  const filterDetails = getSetupFilterDetails();
  const filterCats = formatDetailedFilterSelection('Regions', filterDetails.selectedRegions, 'All regions');
  const filterEras = formatDetailedFilterSelection('Eras', filterDetails.selectedEras, 'All eras');
  const filterSrc = formatDetailedFilterSelection('Source', filterDetails.selectedSources, 'All sources');
  const advancedSummary = [
    Settings.answerMode === 'study' ? 'Untimed study' : 'Timed competition',
    Settings.strict ? 'Strict spelling' : 'Flexible grading',
    Settings.autoAdvance ? `Auto-advance ${Settings.autoAdvanceDelay || 1}s` : 'Manual pacing',
    Settings.haptics ? 'Haptics on' : 'Haptics off',
    Settings.captions ? 'Captions on' : 'Captions off'
  ].join(' • ');
  const lengthText = sessionLengthLabel(bowlTopic ? 'all' : App.size, { availableCount });
  const filterSummary = bowlTopic ? 'Complete topic • Original packet order' : `${filterCats} • ${filterEras} • ${filterSrc}`;

  const setEl = $('setup-summary-set'); if (setEl) setEl.textContent = setText;
  const notebookSummary = mistakeNotebookSummaryText(notebookCounts);
  const wrongBankEl = $('setup-summary-wrong-bank'); if (wrongBankEl) wrongBankEl.textContent = notebookSummary;
  const lengthEl = $('setup-summary-length'); if (lengthEl) lengthEl.textContent = lengthText;
  const filtersEl = $('setup-summary-filters'); if (filtersEl) filtersEl.textContent = filterSummary;
  const advEl = $('setup-summary-advanced'); if (advEl) advEl.textContent = advancedSummary;

  const pills = $('setup-summary-advanced-pills');
  if (pills) {
    const voiceLabel = compactVoiceName(Settings.voice || ($('voiceSel') && $('voiceSel').value));
    const rateLabel = `Rate ${rate().toFixed(2)}x`;
    const tickLabel = Settings.cueTicks ? 'Countdown ticks' : 'Silent countdown';
    const cueLabel = Settings.cueBeep ? 'Feedback cues on' : 'Feedback cues off';
    pills.innerHTML = [voiceLabel, rateLabel, tickLabel, cueLabel]
      .map(label => `<div class="summary-pill">${escHtml(label)}</div>`)
      .join('');
  }

  const nextEl = $('setup-summary-next');
  let nextText = 'Pick a set to start.';
  if (nextEl) {
    if (wrongBankEnabled && !wrongBankCount) {
      nextText = 'No mistake notebook items yet.';
    } else if (!set && !wrongBankEnabled) {
      nextText = 'Load a question set.';
    } else if (wrongBankEnabled) {
      nextText = 'Mistake Notebook review ready.';
    } else if (cats.length || App.filters.cat || eras.length || App.filters.era || App.filters.src) {
      nextText = 'Session ready.';
    }
    nextEl.textContent = nextText;
  }

  const mobileSummaryEl = $('setup-mobile-summary');
  if (mobileSummaryEl) {
    mobileSummaryEl.textContent = (set || wrongBankEnabled)
      ? (bowlTopic ? `${lengthText} • ${bowlTopic.topic} • Packet order` : `${lengthText} • Regions: ${filterDetails.regionSummary} • Eras: ${filterDetails.eraSummary} • Source: ${filterDetails.sourceSummary}`)
      : 'Load a question set.';
  }
  const notebookPillText = `Mistake notebook: ${wrongBankCount ? `${wrongBankCount}${dueNow ? ` • ${dueNow} due` : ''}` : 'empty'}`;
  const mobileWrongBankEl = $('setup-mobile-wrong-bank'); if (mobileWrongBankEl) mobileWrongBankEl.textContent = notebookPillText;
  const mobileNextEl = $('setup-mobile-next'); if (mobileNextEl) mobileNextEl.textContent = nextText;
  const mobileDockWrongBankEl = $('setup-mobile-dock-wrong-bank'); if (mobileDockWrongBankEl) mobileDockWrongBankEl.textContent = notebookPillText;
  const mobileDockSummaryEl = $('setup-mobile-dock-summary');
  if (mobileDockSummaryEl) {
    mobileDockSummaryEl.textContent = (set || wrongBankEnabled)
      ? (bowlTopic ? `${lengthText} • ${bowlTopic.topic} • Packet order` : `${lengthText} • Regions: ${filterDetails.regionSummary} • Eras: ${filterDetails.eraSummary} • Source: ${filterDetails.sourceSummary}`)
      : 'Load a question set.';
  }
  refreshMistakeNotebookOptions(notebookCounts);
  syncPracticeWrongBankToggle();
  updateSetupMobileDock();
  renderCoachChatChrome();
}

function updateSetupMobileDock() {
  const dock = $('setup-mobile-dock');
  if (!dock) return;
  const activeViewId = document.querySelector('.view.active')?.id || '';
  const showDock = shouldRenderMobileRecordLists() && activeViewId === 'view-setup' && $('drill-customization')?.open;
  dock.hidden = !showDock;
}

function setPracticeButtons({ buzz, next, right, wrong, replay, alias, flag }) {
  const bz = $('btn-buzz'); if (bz) bz.disabled = !buzz;
  const nx = $('btn-next'); if (nx) nx.disabled = !next;
  const r = $('btn-right'); if (r) r.disabled = !right;
  const w = $('btn-wrong'); if (w) w.disabled = !wrong;
  const rp = $('btn-replay'); if (rp) rp.disabled = !replay;
  const al = $('btn-alias'); if (al) al.disabled = !alias;
  const fl = $('btn-flag'); if (fl) fl.disabled = !flag;
}
function setPracticeAuxControlsDisabled(disabled) {
  const pause = $('btn-pause'); if (pause) pause.disabled = !!disabled;
  const quit = $('btn-quit'); if (quit) quit.disabled = !!disabled;
  const copy = $('btn-copy-answer'); if (copy) copy.disabled = !!disabled;
}
function lockPracticeDuringGrade() {
  const bz = $('btn-buzz'); if (bz) bz.classList.remove('pulse');
  setPracticeButtons({ buzz: false, next: false, right: false, wrong: false, replay: false, alias: false, flag: false });
  setPracticeAuxControlsDisabled(true);
}
function unlockPracticeAfterGrade() {
  setPracticeAuxControlsDisabled(false);
}

/********************* SRS *********************/
function getSRS() { try { return JSON.parse(localStorage.getItem(KEY_WRONG) || '{}'); } catch { return {}; } }
function setSRS(s) { localStorage.setItem(KEY_WRONG, JSON.stringify(s)); }
function makeDefaultSRSRecord() {
  const now = Date.now();
  return { box: 1, dueAt: now, lastSeen: now, lapses: 0, answer: '', aliases: [], q: '' };
}
function syncWrongIdsAdd(ids) {
  const qids = normalizeQuestionIds(ids);
  if (!qids.length) return;
  queueWrongSync(async (sb, userId) => {
    const rows = qids.map(question_id => ({ user_id: userId, question_id, homework_attempt_id: null }));
    const { error } = await sb.from(WRONG_SYNC_TABLE).upsert(rows, { onConflict: 'user_id,question_id' });
    if (error) throw error;
  });
}
function syncWrongIdsDelete(ids) {
  const qids = normalizeQuestionIds(ids);
  if (!qids.length) return;
  queueWrongSync(async (sb, userId) => {
    const { error } = await sb.from(WRONG_SYNC_TABLE).delete().eq('user_id', userId).in('question_id', qids);
    if (error) throw error;
  });
}
function syncWrongIdsClearAll() {
  queueWrongSync(async (sb, userId) => {
    const { error } = await sb.from(WRONG_SYNC_TABLE).delete().eq('user_id', userId);
    if (error) throw error;
  });
}
async function initWrongBankSync() {
  if (!window.supabaseClient || !WrongSync.enabled) return;
  try {
    const { data, error } = await window.supabaseClient.auth.getSession();
    if (error) throw error;
    const userId = data?.session?.user?.id || null;
    if (!userId) return;
    WrongSync.userId = userId;
    SessionSync.userId = userId;
    CoachSync.userId = userId;

    const { data: remoteRows, error: remoteErr } = await window.supabaseClient
      .from(WRONG_SYNC_TABLE)
      .select('question_id')
      .eq('user_id', userId)
      .gte('created_at', STUDY_DATA_RESET_CUTOFF_ISO);
    if (remoteErr) throw remoteErr;

    let remoteIds = normalizeQuestionIds((remoteRows || []).map(r => r.question_id));
    const local = getSRS();
    const localIds = normalizeQuestionIds(Object.keys(local).filter(id => !local[id].homework_attempt_id));
    const seen = getWrongSyncSeen(userId);

    // First successful sync on this device: migrate existing local wrong-bank if cloud is still empty.
    if (!seen && !remoteIds.length && localIds.length) {
      const rows = localIds.map(question_id => ({ user_id: userId, question_id }));
      const { error: upErr } = await window.supabaseClient
        .from(WRONG_SYNC_TABLE)
        .upsert(rows, { onConflict: 'user_id,question_id' });
      if (upErr) throw upErr;
      remoteIds = localIds.slice();
    }

    // Cloud becomes source of truth after sync is enabled.
    const remoteSet = new Set(remoteIds);
    let changed = false;
    for (const id of Object.keys(local)) {
      const entry = local[id];
      const awaitingSubmission = entry.homework_attempt_id && AssignmentProgress.read(userId, entry.assignment_id, 'first');
      if (!remoteSet.has(id) && !awaitingSubmission) { delete local[id]; changed = true; }
    }
    for (const id of remoteIds) {
      if (!local[id]) { local[id] = makeDefaultSRSRecord(); changed = true; }
    }
    if (changed) setSRS(local);

    setWrongSyncSeen(userId);
    WrongSync.ready = true;
    renderWrongBank();
  } catch (err) {
    handleWrongSyncError(err);
  }
}
function srsAddWrong(item, attempt = null) {
  const qid = normalizeQuestionId(item?.id);
  if (!qid) return;
  const s = getSRS(); const now = Date.now();
  const meta = {
    category: String(item?.meta?.category || '').trim(),
    era: String(item?.meta?.era || '').trim(),
    source: String(item?.meta?.source || '').trim()
  };
  const existing = !!s[qid];
  if (!s[qid]) s[qid] = { box: 1, dueAt: now, lastSeen: now, lapses: 0, answer: item.answer, aliases: item.aliases || [], q: item.question, ...meta };
  else {
    s[qid].box = 1; s[qid].dueAt = now; s[qid].lastSeen = now; s[qid].lapses = (s[qid].lapses || 0) + 1; s[qid].answer = item.answer; s[qid].q = item.question;
    s[qid].category = meta.category; s[qid].era = meta.era; s[qid].source = meta.source;
  }
  // An independent earlier miss must survive correction of this particular attempt.
  if (!existing && attempt) {
    s[qid].client_attempt_id = attempt.client_attempt_id;
    if (attempt.official) {
      s[qid].homework_attempt_id = attempt.client_attempt_id;
      s[qid].assignment_id = attempt.assignment_id;
    }
  } else if (s[qid].client_attempt_id !== attempt?.client_attempt_id) {
    delete s[qid].client_attempt_id;
    delete s[qid].homework_attempt_id;
    delete s[qid].assignment_id;
  }
  setSRS(s);
  if (!attempt?.official) syncWrongIdsAdd([qid]);
}
const BOX_DELAY = { 1: 0, 2: 24 * 3600 * 1000, 3: 3 * 24 * 3600 * 1000, 4: 7 * 24 * 3600 * 1000, 5: 14 * 24 * 3600 * 1000 };
function srsMark(itemId, isRight) {
  const s = getSRS(); const now = Date.now(); const rec = s[itemId]; if (!rec) return;
  if (isRight) { rec.box = Math.min(5, (rec.box || 1) + 1); rec.dueAt = now + (BOX_DELAY[rec.box] || 0); }
  else { rec.box = 1; rec.dueAt = now; rec.lapses = (rec.lapses || 0) + 1; }
  rec.lastSeen = now; setSRS(s);
}
function srsDueList() { const s = getSRS(); const now = Date.now(); return Object.entries(s).filter(([_, rec]) => (rec.dueAt || 0) <= now).map(([id]) => id); }

/********************* Session Flow *********************/
function startSession() {
  if (getActiveSet()?.partialBank && !ActiveAssignmentLaunch && !App.sessionOverrideItems?.length) {
    if (customStartWaiting) return;
    customStartWaiting = true;
    const requestedSet = Library.activeSetId;
    toast('Loading questions for your drill…');
    void ensureFullBank().then(set => {
      customStartWaiting = false;
      if (!set) { toast('Could not load the question bank. Try again.'); return; }
      if (Library.activeSetId === requestedSet && $('view-setup')?.classList.contains('active')) startSession();
    });
    return;
  }
  if (ActiveAssignmentLaunch) {
    const saved = AssignmentProgress.read(StorageScopeUserId, ASSIGNMENT_ID, ActiveAssignmentLaunch.retryMode);
    if (AssignmentProgress.matches(saved, ActiveAssignmentLaunch.items)) { resumeAssignment(saved); return; }
    App.sessionOverrideItems = ActiveAssignmentLaunch.items.slice(); App.size = 'all';
  }
  AssignmentSessionActive = !!ActiveAssignmentLaunch;
  const set = getActiveSet();
  const practicingWrongBank = isWrongBankPracticeEnabled();
  const hasSessionOverride = Array.isArray(App.sessionOverrideItems) && App.sessionOverrideItems.length > 0;
  if (!set && !practicingWrongBank && !hasSessionOverride) { toast('No active set'); return; }
  if (practicingWrongBank && !hasSessionOverride && !wrongRecords().length) {
    alert('Your mistake notebook is empty.');
    toast('Mistake Notebook empty');
    return;
  }
  App.correct = 0; App.sessionBuzzTimes = []; App.resultsCorrect = []; App.submittedAnswers = []; App.attemptDetails = []; App.i = 0; App.phase = 'idle'; App.curItem = null;
  App.sessionId = `sess_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  App.sessionSetId = !AssignmentSessionActive && !practicingWrongBank ? String(set?.savedSetId || '') : '';
  App.sessionSetTitle = String(set?.name || '');
  App.submitBusy = false;
  clearCoachCard();
  const ans = $('answer'); if (ans) ans.textContent = '';
  const cd = $('countdown'); if (cd) cd.textContent = '';
  const st = $('status'); if (st) st.textContent = 'Preparing…';
  const bt = $('buzz-time'); if (bt) bt.textContent = '—';
  unlockPracticeAfterGrade();
  const cp = $('btn-copy-answer'); if (cp) cp.disabled = true;
  syncStudyLaterButton();
  if (App._cdIv) { clearInterval(App._cdIv); App._cdIv = null; }

  if (practicingWrongBank && !hasSessionOverride) {
    // The notebook set already carries every tracked mistake (with due-first ordering),
    // so the pool is just that set narrowed by the active region/era/source filters.
    const notebookPool = set ? buildFilteredPoolFromSet(set) : [];
    const duePool = notebookPool.filter(item => item.srsDue);
    const pool = duePool.length ? duePool : notebookPool;
    if (!pool.length) {
      const emptyMessage = notebookPool.length ? 'No mistake notebook items match these filters.' : 'Your mistake notebook is empty.';
      alert(emptyMessage);
      toast(notebookPool.length ? 'No matching mistakes' : 'Mistake Notebook empty');
      return;
    }
    App.pool = pool; App.order = sampleIndices(App.pool.length, App.size);
  } else {
    buildPool(); if (!App.pool.length) { toast('No items in pool with current filters'); return; }
    App.order = sampleIndices(App.pool.length, App.size);
  }
  App.sessionBowlTopic = hasSessionOverride ? (App.sessionOverrideBowlTopic || null) : getSelectedBowlTopic();
  App.sessionOverrideBowlTopic = null;
  if (App.sessionBowlTopic) App.order = App.pool.map((_, index) => index);
  renderPracticeBowlTopic();
  App.sessionOverrideItems = null;

  App.answerMode = AssignmentSessionActive ? 'competition' : Settings.answerMode;
  $('view-practice').dataset.answerMode = App.answerMode;
  if (!AssignmentSessionActive && !hasSessionOverride && set) rememberDrill(set);
  App.startTs = performance.now();
  saveAssignmentProgress();
  updateHeader();
  navSet('nav-practice'); SHOW('view-practice');
  playFeedbackCue('start');
  schedulePracticeViewportFit({ align: true });
  nextQuestion(true);
}

async function nextQuestion(first = false) {
  clearTimeout(App.advanceTimer);
  stopSpeech(true); App.readingAbort = false;
  const run = speechRun;
  App.submitBusy = false;
  clearCoachCard();
  const ans = $('answer'); if (ans) ans.textContent = '';
  const cd = $('countdown'); if (cd) cd.textContent = '';
  const bt = $('buzz-time'); if (bt) bt.textContent = '—';
  unlockPracticeAfterGrade();
  const cp = $('btn-copy-answer'); if (cp) cp.disabled = true;
  if (App._cdIv) { clearInterval(App._cdIv); App._cdIv = null; }

  if (!first) App.i++;
  if (App.i >= App.order.length) { finishSession(); return; }
  if (!first) playFeedbackCue('next', { haptic: false });
  updateHeader();

  const item = App.pool[App.order[App.i]]; App.curItem = item; App.phase = 'reading';
  syncStudyLaterButton();
  const st = $('status'); if (st) st.textContent = Settings.strict ? 'Reading… (strict mode)' : 'Reading…';
  setPracticeButtons({ buzz: true, next: true, right: false, wrong: false, replay: false, alias: false, flag: true });
  const nx = $('btn-next'); if (nx) nx.disabled = true;
  const bz = $('btn-buzz'); if (bz) bz.classList.add('pulse');

  App.buzzStart = performance.now(); App.buzzAt = null;
  const clue = $('study-clue');
  clue.hidden = App.answerMode !== 'study';
  if (App.answerMode === 'study') {
    clue.textContent = item.question;
    App.lastLines = [item.question];
    startTypingPhase(0);
    return;
  }
  clue.textContent = '';
  await readProgressive(IHBBBowlTopics.spokenQuestion(App.sessionBowlTopic, item.question));
  if (App.phase !== 'reading' || App.readingAbort || run !== speechRun) return;
  startCountdown(5);
}

function startCountdown(sec) {
  App.phase = 'countdown';
  let t = clamp(sec, 1, 30);
  const cd = $('countdown'); if (cd) cd.textContent = `${t}`;
  setPracticeButtons({ buzz: false, next: false, right: false, wrong: false, replay: false, alias: false, flag: false });

  const iv = setInterval(() => {
    t--;
    if (Settings.cueTicks) beep(660, 0.06);
    if (Settings.haptics) vibrate(12);
    if (t <= 0) {
      clearInterval(iv); App._cdIv = null;
      const cd2 = $('countdown'); if (cd2) cd2.textContent = '';
      if (Settings.cueBeep) beep(1040, 0.12);
      showAnswer();
    } else {
      const cd3 = $('countdown'); if (cd3) cd3.textContent = `${t}`;
    }
  }, 1000);
  App._cdIv = iv;
}

function buzz() {
  if (App.phase !== 'reading') return;
  App.readingAbort = true; stopSpeech(); App.phase = 'countdown';
  const ms = performance.now() - App.buzzStart; App.buzzAt = ms / 1000;
  const bt = $('buzz-time'); if (bt) bt.textContent = `${App.buzzAt.toFixed(2)}s`;
  const bz = $('btn-buzz'); if (bz) bz.classList.remove('pulse');
  playFeedbackCue('buzz');
  startCountdown(5);
}

function showAnswer() {
  App.phase = 'answering';
  const item = App.curItem;
  const ansText = Settings.strict ? `标准答案：${item.answer}` :
    `标准答案：${item.answer}${(item.aliases?.length ? `  (aliases: ${item.aliases.slice(0, 3).join(' • ')})` : '')}`;
  const ans = $('answer'); if (ans) ans.textContent = ansText;
  playFeedbackCue('reveal');
  speakOnce(`Standard answer: ${item.answer}`, curVoice(), rate(), 1.0, 12000);
  unlockPracticeAfterGrade();
  setPracticeButtons({ buzz: false, next: false, right: true, wrong: true, replay: true, alias: true, flag: true });
  const cp = $('btn-copy-answer'); if (cp) cp.disabled = false;
  schedulePracticeViewportFit();
}

function markRight() {
  if (App.phase !== 'answering') return;
  playFeedbackCue('correct');
  if (isWrongBankPracticeEnabled()) srsMark(App.curItem.id, true);
  App.correct++; App.resultsCorrect.push(true); App.sessionBuzzTimes.push(App.buzzAt || 0); finishMark(true);
}
function markWrong() {
  if (App.phase !== 'answering') return;
  playFeedbackCue('wrong');
  srsAddWrong(App.curItem); App.resultsCorrect.push(false); App.sessionBuzzTimes.push(App.buzzAt || 0); finishMark(false);
}

function finishMark(isRight) {
  clearTimeout(App.advanceTimer);
  saveAssignmentProgress();
  unlockPracticeAfterGrade();
  if (Settings.autoAdvance && isRight !== null) {
    setPracticeButtons({ buzz: false, next: true, right: false, wrong: false, replay: true, alias: true, flag: true });
    const delay = clamp(parseInt(($('autoAdvanceDelay') && $('autoAdvanceDelay').value) || '1', 10), 0, 5);
    const session = App.sessionId, index = App.i;
    App.advanceTimer = setTimeout(() => {
      if (App.sessionId === session && App.i === index && App.phase === 'graded' && $('view-practice')?.classList.contains('active')) nextQuestion(false);
    }, delay * 1000);
  } else {
    setPracticeButtons({ buzz: false, next: true, right: false, wrong: false, replay: true, alias: true, flag: true });
    const nx = $('btn-next'); if (nx) nx.disabled = false;
  }
  updateHeader();
}

function finishSession() {
  stopSpeech(true); if (App._cdIv) { clearInterval(App._cdIv); App._cdIv = null; }
  App.phase = 'done';
  playFeedbackCue('finish');
  const durSec = (performance.now() - App.startTs) / 1000;
  const total = App.resultsCorrect.filter(result => typeof result === 'boolean').length;
  const correct = App.correct;
  const st = $('status'); if (st) st.textContent = `Complete — ${correct} correct, ${total - correct} missed, ${App.resultsCorrect.length - total} pending.`;
  setPracticeButtons({ buzz: false, next: false, right: false, wrong: false, replay: false, alias: false, flag: false });
  pushSession(total, correct, durSec, App.sessionBuzzTimes, App.pool, App.order, App.resultsCorrect, App.sessionId);
  syncStudyLaterButton();
  navSet('nav-review'); SHOW('view-review'); renderHistory(); renderWrongBank(); drawCharts();
  void refreshCoachNotebook(false).then(() => {
    renderCoachChatChrome();
    maybeAutoOpenCoachChat('review');
  });
}

function pushSession(total, correct, durSec, buzzTimes, pool, order, results, sessionId = null) {
  const arr = JSON.parse(localStorage.getItem(KEY_SESS) || '[]');
  const itemIds = order.map(i => String(pool[i]?.id || ''));
  const res = results.slice(0, itemIds.length);
  const meta = order.slice(0, itemIds.length).map((i, index) => {
    const it = pool[i] || {};
    return {
      category: it.meta?.category || '',
      era: it.meta?.era || '',
      source: it.meta?.source || '',
      question_text: String(it.question || ''),
      expected_answer: String(it.answer || ''),
      aliases: Array.isArray(it.aliases) ? it.aliases : [],
      instructions: it.instructions || it.answer_instructions || '',
      ...(App.attemptDetails?.[index] || {}),
      ...(index < App.submittedAnswers.length ? { user_answer: String(App.submittedAnswers[index] || '') } : {}),
      activity_type: AssignmentSessionActive ? 'homework' : 'practice',
      assignment_id: AssignmentSessionActive ? String(ASSIGNMENT_ID || '') : '',
      assignment_title: AssignmentSessionActive ? String(ActiveAssignmentLaunch?.title || '') : '',
      retry_mode: AssignmentSessionActive ? String(ActiveAssignmentLaunch?.retryMode || 'first') : '',
      set_id: String(App.sessionSetId || ''),
      set_title: String(App.sessionSetTitle || getActiveSet()?.name || '')
    };
  });
  const record = {
    sid: String(sessionId || `sess_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`),
    ts: Date.now(),
    total,
    correct,
    acc: total ? Math.round(correct / total * 100) : 0,
    dur: Math.round(durSec),
    buzz: buzzTimes,
    items: itemIds,
    results: res,
    meta
  };
  const existing = arr.findIndex(row => row.sid === record.sid);
  if (existing >= 0) arr.splice(existing, 1);
  arr.unshift(record);
  let localHistory = arr.slice(0, 200);
  while (localHistory.length) {
    try {
      localStorage.setItem(KEY_SESS, JSON.stringify(localHistory));
      break;
    } catch {
      // Detailed snapshots can fill browser storage. Retain the newest records
      // when possible, and always continue to cloud sync and session review.
      localHistory = localHistory.slice(0, Math.floor(localHistory.length / 2));
    }
  }
  if (!localHistory.length) toast('Browser storage is full. This session could not be saved to local history.');
  syncSessionRecord(record);
}

function normalizeSessionRecordForSync(record) {
  const buzz = Array.isArray(record?.buzz) ? record.buzz.map(x => Number.isFinite(Number(x)) ? Number(x) : 0) : [];
  const items = Array.isArray(record?.items) ? record.items.map(x => String(x || '').trim()) : [];
  const results = Array.isArray(record?.results) ? record.results.map(x => x === null ? null : !!x).slice(0, items.length) : [];
  const meta = Array.isArray(record?.meta) ? record.meta.slice(0, items.length).map(m => {
    const normalized = {
      category: String(m?.category || ''),
      era: String(m?.era || ''),
      source: String(m?.source || '')
    };
    if (Array.isArray(m?.aliases)) normalized.aliases = m.aliases;
    if (m?.instructions) normalized.instructions = m.instructions;
    if (m?.review_requested) normalized.review_requested = true;
    for (const key of ['client_attempt_id', 'status', 'reason', 'failure_code', 'question_text', 'expected_answer', 'user_answer', 'activity_type', 'assignment_id', 'assignment_title', 'retry_mode', 'set_id', 'set_title']) {
      if (typeof m?.[key] === 'string') normalized[key] = m[key];
    }
    return normalized;
  }) : [];
  const total = Number(record?.total) || 0;
  const correct = Number(record?.correct) || 0;
  return {
    sid: String(record?.sid || '').trim() || `sess_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    ts: Number(record?.ts) || Date.now(),
    total,
    correct,
    dur: Number(record?.dur) || 0,
    buzz,
    items,
    results,
    meta
  };
}

function syncSessionRecord(record) {
  const safe = normalizeSessionRecordForSync(record);
  queueSessionSync(async (sb, userId) => {
    const { error } = await sb
      .from(SESSION_SYNC_TABLE)
      .upsert({
        user_id: userId,
        client_session_id: safe.sid,
        ts: safe.ts,
        total: safe.total,
        correct: safe.correct,
        dur: safe.dur,
        buzz: safe.buzz,
        items: safe.items,
        results: safe.results,
        meta: safe.meta
      }, { onConflict: 'user_id,client_session_id' });
    if (error) throw error;
  });
}

function backfillLocalSessionsToCloud() {
  queueSessionSync(async (sb, userId) => {
    if (getSessSyncSeen(userId)) return;
    const raw = JSON.parse(localStorage.getItem(KEY_SESS) || '[]');
    const arr = Array.isArray(raw) ? raw : [];
    if (!arr.length) { setSessSyncSeen(userId); return; }
    const rows = arr.slice(0, 200).map((rec, idx) => {
      const safe = normalizeSessionRecordForSync(rec);
      const sid = safe.sid || `legacy_${safe.ts}_${idx}`;
      return {
        user_id: userId,
        client_session_id: sid,
        ts: safe.ts,
        total: safe.total,
        correct: safe.correct,
        dur: safe.dur,
        buzz: safe.buzz,
        items: safe.items,
        results: safe.results,
        meta: safe.meta
      };
    });
    const { error } = await sb.from(SESSION_SYNC_TABLE).upsert(rows, { onConflict: 'user_id,client_session_id' });
    if (error) throw error;
    setSessSyncSeen(userId);
  });
}

function normalizeCoachAttemptRecord(record) {
  if (!isNotebookAttemptRecord(record)) return null;
  const coach = normalizeCoach(record?.coach, {
    question: record?.question_text || '',
    meta: {
      category: record?.category || '',
      era: record?.era || '',
      source: record?.source || ''
    }
  }, !!record?.correct, String(record?.reason || ''));
  return {
    client_attempt_id: String(record?.client_attempt_id || '').trim() || `att_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    client_session_id: String(record?.client_session_id || '').trim(),
    question_id: String(record?.question_id || '').trim(),
    question_text: String(record?.question_text || '').trim(),
    expected_answer: String(record?.expected_answer || '').trim(),
    user_answer: String(record?.user_answer || '').trim(),
    correct: !!record?.correct,
    reason: String(record?.reason || '').trim(),
    coach,
    category: String(record?.category || coach?.study_focus?.region || ''),
    era: String(record?.era || coach?.study_focus?.era || ''),
    source: String(record?.source || ''),
    focus_topic: String(record?.focus_topic || coach?.study_focus?.topic || ''),
    mastered: !!record?.mastered,
    mastered_at: record?.mastered_at || null,
    created_at: record?.created_at || new Date().toISOString()
  };
}

function syncCoachAttempt(record) {
  const safe = normalizeCoachAttemptRecord(record);
  if (!safe) return;
  enqueueCoachPending(safe);
  queueCoachSync(async (sb, userId) => {
    const { error } = await sb.from(COACH_SYNC_TABLE).upsert({
      user_id: userId,
      client_attempt_id: safe.client_attempt_id,
      client_session_id: safe.client_session_id || null,
      question_id: safe.question_id || null,
      question_text: safe.question_text,
      expected_answer: safe.expected_answer,
      user_answer: safe.user_answer,
      correct: safe.correct,
      reason: safe.reason,
      coach: safe.coach,
      category: safe.category,
      era: safe.era,
      source: safe.source,
      focus_topic: safe.focus_topic,
      mastered: safe.mastered,
      mastered_at: safe.mastered_at
    }, { onConflict: 'user_id,client_attempt_id' });
    if (error) throw error;
    removeCoachPending(safe.client_attempt_id);
  });
}

function flushCoachPending() {
  const pending = getCoachPending();
  if (!pending.length) return;
  queueCoachSync(async (sb, userId) => {
    const rows = pending.map(x => {
      const safe = normalizeCoachAttemptRecord(x);
      if (!safe) return null;
      return {
        user_id: userId,
        client_attempt_id: safe.client_attempt_id,
        client_session_id: safe.client_session_id || null,
        question_id: safe.question_id || null,
        question_text: safe.question_text,
        expected_answer: safe.expected_answer,
        user_answer: safe.user_answer,
        correct: safe.correct,
        reason: safe.reason,
        coach: safe.coach,
        category: safe.category,
        era: safe.era,
        source: safe.source,
        focus_topic: safe.focus_topic,
        mastered: safe.mastered,
        mastered_at: safe.mastered_at
      };
    }).filter(Boolean);
    if (!rows.length) {
      setCoachPending([]);
      return;
    }
    const { error } = await sb.from(COACH_SYNC_TABLE).upsert(rows, { onConflict: 'user_id,client_attempt_id' });
    if (error) throw error;
    setCoachPending([]);
  });
}

async function fetchCoachNotebookRecords(forceCloud = false) {
  if (window.supabaseClient && CoachSync.enabled) {
    try {
      const userId = await ensureCoachSyncUserId();
      if (userId) {
        const { data, error } = await window.supabaseClient
          .from(COACH_SYNC_TABLE)
          .select('client_attempt_id,client_session_id,question_id,question_text,expected_answer,user_answer,correct,reason,coach,category,era,source,focus_topic,mastered,mastered_at,created_at')
          .eq('user_id', userId)
          .gte('created_at', STUDY_DATA_RESET_CUTOFF_ISO)
          .order('created_at', { ascending: false })
          .limit(200);
        if (error) throw error;
        const recs = (Array.isArray(data) ? data : []).map(normalizeCoachAttemptRecord).filter(Boolean);
        CoachNotebook.records = recs;
        setCoachLocal(recs);
        CoachNotebook.loaded = true;
        return recs;
      }
    } catch (err) {
      if (forceCloud) handleCoachSyncError(err);
      console.warn('Coach notebook cloud fetch failed; using local.', err);
    }
  }
  const local = getCoachLocal().map(normalizeCoachAttemptRecord).filter(Boolean);
  CoachNotebook.records = local;
  CoachNotebook.loaded = true;
  return local;
}

function renderCoachNotebook() {
  const listEl = $('coach-list');
  if (!listEl) return;
  const countEl = $('coach-count');
  const openCountEl = $('coach-open-count');
  const masteredCountEl = $('coach-mastered-count');
  const clearBtn = $('btn-coach-clear');
  const q = (($('coach-search') && $('coach-search').value) || '').trim().toLowerCase();
  const filter = (($('coach-filter') && $('coach-filter').value) || 'todo').toLowerCase();
  const allRows = Array.isArray(CoachNotebook.records) ? CoachNotebook.records : [];
  if (countEl) countEl.textContent = String(allRows.length);
  if (openCountEl) openCountEl.textContent = String(allRows.filter(r => !r.mastered).length);
  if (masteredCountEl) masteredCountEl.textContent = String(allRows.filter(r => !!r.mastered).length);
  if (clearBtn) clearBtn.disabled = !allRows.length;
  const rows = allRows.filter(r => {
    if (filter === 'todo' && r.mastered) return false;
    if (filter === 'mastered' && !r.mastered) return false;
    if (!q) return true;
    const hay = `${r.question_text} ${r.expected_answer} ${r.user_answer} ${r.reason} ${r.focus_topic} ${r.category} ${r.era}`.toLowerCase();
    return hay.includes(q);
  });
  if (!rows.length) {
    listEl.innerHTML = `<div class="coach-empty">No coach lessons found.</div>`;
    renderSetupCoachGuide();
    renderCoachChatChrome();
    return;
  }
  listEl.innerHTML = rows.map(r => {
    const coach = normalizeCoach(r.coach, { question: r.question_text, meta: { category: r.category, era: r.era, source: r.source } }, r.correct, r.reason);
    const focus = coach.study_focus || {};
    const created = r.created_at ? new Date(r.created_at).toLocaleString() : '—';
    const statusLabel = r.source === 'assistant-reply' ? 'Saved note' : (r.correct ? '✓ Correct' : '✗ Incorrect');
    return `
      <div class="coach-note ${r.mastered ? 'mastered' : ''}" data-attempt="${escHtml(r.client_attempt_id)}">
        <div class="coach-note-head">
          <div class="coach-note-icon">${escHtml(focus.icon || '📘')}</div>
          <div class="coach-note-meta">
            <div><b>${escHtml(statusLabel)}</b> • ${escHtml(created)}</div>
            <div class="muted">${escHtml(buildFocusTitle(focus))}</div>
            ${focus.topic ? `<div class="coach-focus-study-area coach-focus-study-area-compact"><b>Recommended study area:</b> ${escHtml(focus.topic)}</div>` : ''}
          </div>
        </div>
        <details>
          <summary>${escHtml(r.expected_answer || '(answer unavailable)')}</summary>
          <div class="coach-note-body">
            <div><b>Question:</b> ${escHtml(r.question_text || '(question unavailable)')}</div>
            <div><b>Your answer:</b> ${escHtml(r.user_answer || '(blank)')}</div>
            <div><b>Expected:</b> ${escHtml(r.expected_answer || '')}</div>
            <div><b>Summary:</b> ${escHtml(coach.summary || '')}</div>
            <div><b>${escHtml(String(coach.teaching_approach || '').trim() === 'diagnose_confusion' ? 'Confusion Check' : 'Topic Introduction')}:</b> ${escHtml(coach.error_diagnosis || '')}</div>
            <div><b>${escHtml(String(coach.teaching_approach || '').trim() === 'diagnose_confusion' ? 'Key Distinction' : 'Why This Wasn\'t It')}:</b> ${escHtml(coach.overlap_explainer || '')}</div>
            <div><b>Why This Answer Fits:</b>${coachListHtml(coach.explanation_bullets || [])}</div>
            <div><b>Key Clues:</b>${coachListHtml(coach.key_clues || [])}</div>
            <div><b>Related Facts:</b>${coachListHtml(coach.related_facts || [])}</div>
            <div><b>Study Tip:</b> ${escHtml(coach.study_tip || '')}</div>
            ${coachWikiHtml(coach)}
            <div class="coach-note-actions">
              <button class="btn pri coach-apply-note-focus" type="button" data-attempt="${escHtml(r.client_attempt_id)}">Practice this focus</button>
              <button class="btn ghost coach-toggle-mastered" data-mastered="${r.mastered ? '1' : '0'}" data-attempt="${escHtml(r.client_attempt_id)}">${r.mastered ? 'Unmark Mastered' : 'Mark Mastered'}</button>
            </div>
          </div>
        </details>
      </div>
    `;
  }).join('');
  renderSetupCoachGuide();
  renderCoachChatChrome();
}

async function refreshCoachNotebook(forceCloud = false) {
  await fetchCoachNotebookRecords(forceCloud);
  renderCoachNotebook();
}

function setCoachMasteredLocal(attemptId, mastered) {
  const id = String(attemptId || '');
  if (!id) return null;
  const local = getCoachLocal();
  const idx = local.findIndex(x => String(x?.client_attempt_id || '') === id);
  if (idx === -1) return null;
  local[idx].mastered = !!mastered;
  local[idx].mastered_at = mastered ? new Date().toISOString() : null;
  setCoachLocal(local);
  return local[idx];
}

function toggleCoachMastered(attemptId, mastered) {
  const id = String(attemptId || '');
  if (!id) return;
  const idx = CoachNotebook.records.findIndex(x => String(x?.client_attempt_id || '') === id);
  if (idx === -1) return;
  CoachNotebook.records[idx].mastered = !!mastered;
  CoachNotebook.records[idx].mastered_at = mastered ? new Date().toISOString() : null;
  const updated = setCoachMasteredLocal(id, mastered);
  playFeedbackCue(mastered ? 'mastered' : 'unmastered');
  renderCoachNotebook();
  if (!updated) return;
  syncCoachAttempt(updated);
}

/********************* Review & Mistake notebook *********************/
function shouldRenderMobileRecordLists() {
  return !!(window.matchMedia && window.matchMedia('(max-width: 760px)').matches);
}

function mobileRecordPills(entries = []) {
  return entries
    .filter(([_, value]) => value === 0 || String(value || '').trim())
    .map(([label, value]) => `
      <span class="mobile-record-pill">
        <span class="mobile-record-pill-label">${escHtml(label)}</span>
        <span>${escHtml(String(value))}</span>
      </span>
    `)
    .join('');
}

function mobileRecordCard({ eyebrow = '', title = '', pills = [], details = [], actionHtml = '' } = {}) {
  const pillsHtml = mobileRecordPills(pills);
  const detailsHtml = details
    .filter(detail => String(detail || '').trim())
    .map(detail => `<p class="mobile-record-detail">${detail}</p>`)
    .join('');
  return `
    <article class="mobile-record-card">
      ${eyebrow ? `<div class="mobile-record-eyebrow">${escHtml(eyebrow)}</div>` : ''}
      <h3 class="mobile-record-title">${escHtml(String(title || '').trim() || 'Untitled')}</h3>
      ${pillsHtml ? `<div class="mobile-record-pills">${pillsHtml}</div>` : ''}
      ${detailsHtml ? `<div class="mobile-record-details">${detailsHtml}</div>` : ''}
      ${actionHtml ? `<div class="mobile-record-actions">${actionHtml}</div>` : ''}
    </article>
  `;
}

function renderMobileRecordList(containerId, cards, emptyTitle, emptyCopy) {
  const container = $(containerId);
  if (!container) return;
  if (!shouldRenderMobileRecordLists()) {
    container.innerHTML = '';
    return;
  }
  if (!cards.length) {
    container.innerHTML = `
      <div class="list-empty mobile-record-empty">
        <div class="empty-kicker">${escHtml(emptyTitle)}</div>
        <p class="empty-copy">${escHtml(emptyCopy)}</p>
      </div>
    `;
    return;
  }
  container.innerHTML = cards.join('');
}

const pendingReviewRequests = new Set();

function renderPendingReview(history) {
  const list = $('review-pending-list');
  const details = $('review-pending');
  const queued = getPendingGradeAttempts();
  const pending = queued.map(attempt => ({ ...attempt, queued: true }));
  const queuedIds = new Set(queued.map(attempt => attempt.client_attempt_id));
  for (const record of history) {
    (record?.results || []).forEach((result, index) => {
      const meta = record.meta?.[index];
      if (result === null && meta && !queuedIds.has(meta.client_attempt_id)) pending.push(meta);
    });
  }

  list.replaceChildren();
  const label = $('review-pending-label');
  if (pending.length) label.textContent = `Review pending answers (${pending.length})`;
  // Keep the result announced and visible after the final retry succeeds.
  details.hidden = !pending.length && !$('review-resolution').textContent;
  if (!pending.length) label.textContent = 'Grading updates';
  if (pending.length && URL_PARAMS.get('pending') === '1' && !details.dataset.openedOnReturn) {
    details.open = true;
    details.dataset.openedOnReturn = '1';
  }
  for (const attempt of pending) {
    const li = document.createElement('li');
    const heading = document.createElement('strong');
    heading.textContent = attempt.question_text || 'Saved question';
    const answer = document.createElement('p');
    answer.textContent = `Your answer: ${attempt.user_answer || '(blank)'}`;
    const reason = document.createElement('p');
    reason.className = 'muted';
    reason.textContent = attempt.reason || 'A ruling is still needed.';
    li.append(heading, answer);
    if (attempt.expected_answer) {
      const expected = document.createElement('p');
      expected.textContent = `Accepted answer: ${attempt.expected_answer}`;
      li.append(expected);
    }
    li.append(reason);
    if (!attempt.queued && attempt.assignment_id) {
      const link = document.createElement('a');
      link.href = 'student.html?tab=assignments';
      link.textContent = 'View assignment review';
      li.append(link);
    } else if (attempt.queued) {
      if (['AUTH_REQUIRED', 'AUTH_UNAVAILABLE'].includes(attempt.failure_code)) {
        const link = document.createElement('a');
        link.href = 'login.html?resume=grading' + (attempt.assignment_id ? '&assignment=' + encodeURIComponent(attempt.assignment_id) : '');
        link.textContent = 'Sign in and resume grading';
        li.append(link);
      }
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn ghost';
      button.dataset.retryRuling = attempt.client_attempt_id;
      button.disabled = pendingReviewRequests.has(attempt.client_attempt_id);
      button.textContent = button.disabled ? 'Checking answer…' : 'Retry grading';
      li.append(button);
      appendSoloRulingControls(li, attempt);
    }
    list.append(li);
  }
  return pending.length;
}

function renderSessionSummary(history) {
  const record = history[0];
  const score = IHBBSessionReview.summarize(record);
  const pendingCount = renderPendingReview(history);
  $('review-result-band').hidden = !record;
  $('review-breakdown').hidden = score.accuracy === null;
  $('r-last-correct').textContent = score.correct;
  $('r-last-missed').textContent = score.missed;
  $('r-last-pending').textContent = score.pending;
  const caption = $('review-result-caption');
  if (record) {
    const note = score.accuracy === null ? 'Awaiting a ruling' : `${score.accuracy}% accuracy on scored answers`;
    caption.textContent = `${fmtDate(record.ts)} · ${prettyDur(record.dur)} · ${note}`;
  } else caption.textContent = 'Complete a drill to see your results here.';
  const retry = $('btn-review-misses');
  retry.hidden = !score.missed || !record?.results?.includes(false);
  retry.disabled = Boolean(ASSIGNMENT_ID && AssignmentSessionActive);
  retry.textContent = score.missed === 1 ? 'Retry the missed question' : `Retry the ${score.missed} misses`;
  $('review-browse-questions').className = `btn ${retry.hidden && !pendingCount ? 'pri' : 'ghost'}`;
}

function renderHistory() {
  const arr = readCoachChatSessions();
  const tb = document.querySelector('#tbl-history tbody'); if (!tb) return;
  tb.innerHTML = '';
  renderSessionSummary(arr);
  const mobileCards = [];
  for (const s of arr) {
    const score = IHBBSessionReview.summarize(s);
    const ruled = score.correct + score.missed;
    const accuracy = score.accuracy === null ? '—' : `${score.accuracy}%`;
    const tr = document.createElement('tr');
    const action = `<button class="btn ghost" data-replay="${escHtml(String(s.ts))}">Repeat</button>`;
    tr.innerHTML = `<td>${escHtml(fmtDate(s.ts))}</td><td>${ruled}</td><td>${score.correct}</td><td>${score.pending}</td><td>${accuracy}</td><td>${escHtml(prettyDur(s.dur))}</td><td>${action}</td>`;
    tb.appendChild(tr);
    mobileCards.push(mobileRecordCard({
      eyebrow: fmtDate(s.ts),
      title: `${score.correct} correct · ${score.missed} missed · ${score.pending} pending`,
      pills: [['Accuracy', accuracy], ['Duration', prettyDur(s.dur)]],
      actionHtml: action
    }));
  }
  const bindRepeatButtons = (root) => {
    root?.querySelectorAll('button[data-replay]').forEach(b => b.onclick = () => repeatSession(b.dataset.replay));
  };
  bindRepeatButtons(tb);
  renderMobileRecordList('history-mobile-list', mobileCards, 'No history yet', 'Complete a drill to store a replayable session here.');
  bindRepeatButtons($('history-mobile-list'));
}

async function repeatSession(ts, onlyMissed = false) {
  const record = readCoachChatSessions().find(s => String(s.ts) === String(ts));
  if (!record) { toast('Session history is unavailable on this device.'); return; }
  if (ASSIGNMENT_ID) {
    if (AssignmentSessionActive) { toast('Save your assignment before starting a practice retry.'); return; }
    const route = new URL('index.html', window.location.href);
    route.search = new URLSearchParams({ drill: '1', retrySession: String(ts), ...(onlyMissed ? { missed: '1' } : {}) });
    window.location.assign(route.href);
    return;
  }
  const count = onlyMissed ? IHBBSessionReview.summarize(record).missed : record.items?.length;
  let items = sessionQuestions(record, onlyMissed);
  if (items.length < count) {
    await ensureFullBank();
    items = sessionQuestions(record, onlyMissed);
  }
  if (!items.length) { toast('The questions for this session are unavailable.'); return; }
  if (items.length < count) toast(`Loaded ${items.length} of ${count} saved questions.`);
  App.sessionOverrideItems = items;
  App.size = items.length;
  startSession();
}

function retryLatestMisses() {
  const record = readCoachChatSessions()[0];
  if (!record?.results?.includes(false)) { toast('No missed questions in your latest session.'); return; }
  return repeatSession(record.ts, true);
}

function launchHistoryFromUrl() {
  return repeatSession(URL_PARAMS.get('retrySession'), URL_PARAMS.get('missed') === '1');
}

function wrongRecords() {
  const s = getSRS(); const set = getActiveSet(); const map = set ? new Map(set.items.map(it => [it.id, it])) : new Map();
  return Object.entries(s).map(([id, rec]) => ({ id, rec, item: map.get(id) || null }));
}

function renderWrongBank() {
  const recs = wrongRecords();
  const wc = $('wrong-count'); if (wc) wc.textContent = String(recs.length);
  const due = srsDueList().length; const dt = $('due-today'); if (dt) dt.textContent = String(due);
  // Keep the Setup picker's Mistake Notebook option (and its live count) current.
  refreshMistakeNotebookOptions({ total: recs.length, due });
  const q = (($('wrong-search') && $('wrong-search').value) || '').toLowerCase();
  const tb = document.querySelector('#tbl-wrong tbody'); if (!tb) return; tb.innerHTML = '';
  const mobileCards = [];
  for (const { id, rec, item } of recs) {
    const ans = (item?.answer) || rec.answer || '';
    if (q && !ans.toLowerCase().includes(q)) continue;
    const dueTxt = rec.dueAt ? new Date(rec.dueAt).toLocaleDateString() : '—';
    const aliases = (rec.aliases?.length ? rec.aliases : (item?.aliases || []));
    const tr = document.createElement('tr');
    const values = [ans, rec.box || 1, dueTxt, (aliases || []).slice(0, 3).join(', ')];
    values.forEach((value, index) => {
      const td = document.createElement('td');
      if (index === 1) td.className = 'stat';
      td.textContent = String(value);
      tr.appendChild(td);
    });
    const action = document.createElement('td');
    const button = document.createElement('button');
    button.className = 'btn ghost';
    button.dataset.del = String(id);
    button.textContent = 'Delete';
    action.appendChild(button);
    tr.appendChild(action);
    tb.appendChild(tr);
    mobileCards.push(mobileRecordCard({
      eyebrow: 'Mistake notebook item',
      title: ans,
      pills: [
        ['Box', rec.box || 1],
        ['Due', dueTxt]
      ],
      details: [
        (aliases || []).length ? `Aliases: ${escHtml((aliases || []).slice(0, 3).join(', '))}` : 'Aliases: —'
      ],
      actionHtml: `<button class="btn ghost" data-del="${escHtml(String(id))}">Delete</button>`
    }));
  }
  const bindDeleteButtons = (root) => {
    root?.querySelectorAll('button[data-del]').forEach(b => b.onclick = () => {
      const id = normalizeQuestionId(b.dataset.del);
      if (!id) return;
      const s = getSRS();
      delete s[id];
      setSRS(s);
      syncWrongIdsDelete([id]);
      renderWrongBank();
      updateSetupOverview();
    });
  };
  bindDeleteButtons(tb);
  renderMobileRecordList('wrong-mobile-list', mobileCards, 'Mistake Notebook is empty', 'Miss a question in practice and it will show up here for spaced repetition.');
  bindDeleteButtons($('wrong-mobile-list'));
  renderCoachChatChrome();
}

function reviewMissedNow() {
  const recs = wrongRecords().sort((a, b) => (a.rec.dueAt || 0) - (b.rec.dueAt || 0));
  if (!recs.length) { toast('Mistake Notebook empty'); return; }
  setPracticeWrongBank(true);
  updateSetupOverview();
  startSession();
}

function exportWrong() {
  const recs = wrongRecords();
  const content = recs.map(x => `Question: ${(x.item?.question) || x.rec.q || '(audio-only)'}\n标准答案: ${(x.item?.answer) || x.rec.answer}\n`).join('\n');
  const blob = new Blob([content || '（空）'], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = 'wrong_questions.txt'; a.click(); URL.revokeObjectURL(url);
  toast('Exported wrong.txt');
}

/********************* Charts (SVG mini) *********************/
function drawCharts() { drawAccByEra(); drawAccByCat(); }
function svgEmpty(msg) { return `<text x='50%' y='50%' text-anchor='middle' dominant-baseline='middle' fill='currentColor' opacity='.55'>${msg}</text>`; }
function barChart(vals, labels, percent = false) {
  const svgNS = 'http://www.w3.org/2000/svg'; const w = 640, h = 180, pad = 30;
  const max = Math.max(1, ...vals);
  const svg = document.createElementNS(svgNS, 'svg'); svg.setAttribute('viewBox', '0 0 640 180');
  const defs = document.createElementNS(svgNS, 'defs'); const lg = document.createElementNS(svgNS, 'linearGradient');
  const gid = 'g' + Math.random().toString(36).slice(2);
  lg.setAttribute('id', gid); lg.setAttribute('x1', '0'); lg.setAttribute('x2', '1'); lg.setAttribute('y1', '0'); lg.setAttribute('y2', '0');
  const s1 = document.createElementNS(svgNS, 'stop'); s1.setAttribute('offset', '0%'); s1.setAttribute('stop-color', 'var(--accent)');
  const s2 = document.createElementNS(svgNS, 'stop'); s2.setAttribute('offset', '100%'); s2.setAttribute('stop-color', 'var(--accent2)');
  lg.appendChild(s1); lg.appendChild(s2); defs.appendChild(lg); svg.appendChild(defs);

  const g = document.createElementNS(svgNS, 'g');
  const bw = (w - 2 * pad) / vals.length * 0.7, gap = (w - 2 * pad) / vals.length * 0.3;
  for (let i = 0; i < vals.length; i++) {
    const x = pad + i * (bw + gap);
    const hh = Math.max(1, (h - 2 * pad) * vals[i] / max);
    const y = h - pad - hh;
    const r = document.createElementNS(svgNS, 'rect');
    r.setAttribute('x', String(x)); r.setAttribute('y', String(y)); r.setAttribute('width', String(bw)); r.setAttribute('height', String(hh)); r.setAttribute('rx', '6');
    r.setAttribute('fill', `url(#${gid})`); r.style.filter = 'drop-shadow(0 4px 10px rgba(0,0,0,.25))';
    g.appendChild(r);

    const t = document.createElementNS(svgNS, 'text'); t.setAttribute('x', String(x + bw / 2)); t.setAttribute('y', String(y - 6));
    t.setAttribute('text-anchor', 'middle'); t.setAttribute('fill', 'currentColor'); t.setAttribute('font-size', '12');
    t.textContent = percent ? (vals[i] + '%') : String(vals[i]); g.appendChild(t);

    const l = document.createElementNS(svgNS, 'text'); l.setAttribute('x', String(x + bw / 2)); l.setAttribute('y', String(h - 8));
    l.setAttribute('text-anchor', 'middle'); l.setAttribute('fill', 'currentColor'); l.setAttribute('font-size', '12');
    l.textContent = labels[i]; g.appendChild(l);
  }
  svg.appendChild(g); return svg;
}
function latestSessionAccuracy(field) {
  const record = safeReadJson(KEY_SESS, [])[0];
  if (!record) return [];
  const activeSet = getActiveSet();
  const itemById = activeSet ? new Map(activeSet.items.map((item) => [String(item.id || ''), item])) : new Map();
  const ids = Array.isArray(record.items) ? record.items : [];
  const results = Array.isArray(record.results) ? record.results : [];
  const storedMeta = Array.isArray(record.meta) ? record.meta : [];
  const stats = new Map();
  ids.forEach((id, index) => {
    if (typeof results[index] !== 'boolean') return;
    const meta = storedMeta[index] || itemById.get(String(id || ''))?.meta || {};
    const key = String(meta?.[field] || '').trim();
    if (!key) return;
    const row = stats.get(key) || { total: 0, correct: 0 };
    row.total += 1;
    if (results[index]) row.correct += 1;
    stats.set(key, row);
  });
  return Array.from(stats, ([key, row]) => ({
    key,
    accuracy: Math.round(row.correct * 100 / Math.max(1, row.total))
  }));
}
function drawAccByEra() {
  const svg = $('chart-acc-era'); if (!svg) return; svg.innerHTML = '';
  const rowsByEra = new Map(latestSessionAccuracy('era').map((row) => [row.key, row]));
  const rows = sortEraCodes(Array.from(rowsByEra.keys())).map((era) => rowsByEra.get(era));
  if (!rows.length) { svg.innerHTML = svgEmpty('No era data'); return; }
  const chartLabel = (era) => ({
    '01': 'Pre-600 BCE',
    '02': '600 BCE–600',
    '03': '600–1450',
    '04': '1450–1750',
    '05': '1750–1914',
    '06': '1914–1991',
    '07': '1991–Now'
  })[coachEraToCode(era)] || getEraName(era);
  svg.appendChild(barChart(rows.map((row) => row.accuracy), rows.map((row) => chartLabel(row.key)), true));
}
function drawAccByCat() {
  const svg = $('chart-acc-cat'); if (!svg) return; svg.innerHTML = '';
  const rows = latestSessionAccuracy('category').sort((a, b) => a.key.localeCompare(b.key));
  if (!rows.length) { svg.innerHTML = svgEmpty('No region data'); return; }
  svg.appendChild(barChart(rows.map((row) => row.accuracy), rows.map((row) => row.key), true));
}

/********************* Event wiring *********************/
// Nav
$('nav-setup')?.addEventListener('click', (e) => { e.preventDefault(); playFeedbackCue('nav'); navSet('nav-setup'); SHOW('view-setup'); });
function openSessionOptionsView() {
  const sessionNav = $('nav-session');
  const sessionView = $('view-session');
  if (sessionNav && sessionView) {
    navSet('nav-session');
    SHOW('view-session');
    requestAnimationFrame(() => alignPracticeNavIntoView());
    return;
  }
  const target = $('setup-session-options-card');
  if (!target) return;
  requestAnimationFrame(() => {
    const shell = document.querySelector('.shell.page-shell');
    const shellTopPad = shell ? parseFloat(getComputedStyle(shell).paddingTop || '0') || 0 : 0;
    const topInset = Math.max(12, Math.round(shellTopPad / 2));
    const targetTop = target.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top: Math.max(0, targetTop - topInset), behavior: 'smooth' });
  });
}
$('nav-session')?.addEventListener('click', (e) => { e.preventDefault(); playFeedbackCue('nav'); openSessionOptionsView(); });
$('nav-practice')?.addEventListener('click', (e) => {
  e.preventDefault(); playFeedbackCue('nav');
  if (['idle', 'done'].includes(App.phase) && !ASSIGNMENT_ID && !BROWSED_SET_ID) {
    if (!$('start-mixed-drill').disabled) void quickStartMixed();
    else { navSet('nav-setup'); SHOW('view-setup'); }
    return;
  }
  navSet('nav-practice'); SHOW('view-practice');
  schedulePracticeViewportFit({ align: true });
});
$('nav-review')?.addEventListener('click', async (e) => {
  e.preventDefault();
  playFeedbackCue('nav');
  navSet('nav-review');
  SHOW('view-review');
  renderHistory();
  renderWrongBank();
  drawCharts();
  flushCoachPending();
  await refreshCoachNotebook(true);
});
$('nav-library')?.addEventListener('click', (e) => { e.preventDefault(); playFeedbackCue('nav'); navSet('nav-library'); SHOW('view-library'); renderLibraryTable(); });
window.addEventListener('resize', () => { schedulePracticeViewportFit(); });

// Setup events
// The Mistake Notebook is a selectable question set now, so picking it (or any other
// set) is the only thing that decides whether the drill reviews saved mistakes.
$('qs-picker')?.addEventListener('change', (e) => {
  Library.activeSetId = e.target.value || null;
  syncPracticeWrongBankToggle();
  saveLibrarySafe('remember question set selection');
  updateSetMeta();
  updateSetupOverview();
});
// Length chips
$('len-chips')?.addEventListener('click', (e) => {
  const chip = e.target.closest('.chip'); if (!chip) return;
  document.querySelectorAll('#len-chips .chip').forEach(c => c.classList.remove('active'));
  chip.classList.add('active'); const v = chip.dataset.n;
  const lc = $('len-custom');
  if (v === 'custom') { if (lc) { lc.style.display = 'inline-block'; lc.focus(); } }
  else { if (lc) lc.style.display = 'none'; App.size = (v === 'all') ? 'all' : Number(v || 10); }
  updateSetupOverview();
});
$('len-custom')?.addEventListener('input', () => {
  const lc = $('len-custom'); const n = parseInt((lc && lc.value) || '10', 10);
  App.size = isNaN(n) ? 10 : clamp(n, 1, 500);
  updateSetupOverview();
});

// Filters
['filter-cat', 'filter-src'].forEach(id => $(id)?.addEventListener('change', (e) => {
  const k = id.split('-')[1]; App.filters[k] = e.target.value;
  updateSetupOverview();
}));

// Presets
function currentDrillSettings() {
  return {
    answerMode: Settings.answerMode,
    voice: Settings.voice, rate: rate(),
    strict: ($('strictMode') && $('strictMode').checked) || false,
    autoAdvance: ($('autoAdvance') && $('autoAdvance').checked) || false,
    autoAdvanceDelay: Settings.autoAdvanceDelay,
    cueTicks: ($('cueTicks') && $('cueTicks').checked) || false,
    cueBeep: ($('cueBeep') && $('cueBeep').checked) || false,
    haptics: ($('haptics') && $('haptics').checked) || false,
    captions: !!$('captions')?.checked,
    mode: App.mode,
    practiceWrongBank: isWrongBankPracticeEnabled(),
    size: App.size, filters: { ...App.filters, cats: [...App.filters.cats], eras: [...App.filters.eras] }, setId: Library.activeSetId
  };
}
$('savePreset')?.addEventListener('click', () => {
  const name = prompt('Preset name'); if (!name) return;
  Presets[name] = currentDrillSettings();
  savePresets(); renderPresets(); toast('Preset saved');
});
$('presetSel')?.addEventListener('change', (e) => { const n = e.target.value; if (!n) return; applyPreset(Presets[n]); toast('Preset loaded'); });
$('delPreset')?.addEventListener('click', () => { const sel = $('presetSel'); if (!sel || !sel.value) return; delete Presets[sel.value]; savePresets(); renderPresets(); toast('Preset deleted'); });

// Voice & advanced
$('voiceSel')?.addEventListener('change', () => { Settings.voice = $('voiceSel').value; saveSettings(); updateSetupOverview(); });
$('rate')?.addEventListener('input', () => { Settings.rate = rate(); saveSettings(); updateSetupOverview(); });
$('testVoice')?.addEventListener('click', () => speakOnce("Pronunciation test: Yelü Abaoji, Sforza, Shapur, Tenochtitlan, Samarkand.", curVoice(), rate()));
['strictMode', 'autoAdvance', 'cueTicks', 'cueBeep', 'haptics', 'captions'].forEach(id => $(id)?.addEventListener('change', () => {
  const el = $(id); if (!el) return;
  const key = id === 'strictMode' ? 'strict' : id;
  Settings[key] = el.checked;
  if (id === 'captions' && !el.checked) clearSpeechCaption();
  saveSettings(); updateSetupOverview();
}));
$('autoAdvanceDelay')?.addEventListener('input', () => {
  const el = $('autoAdvanceDelay'); Settings.autoAdvanceDelay = clamp(parseInt(el?.value || '1', 10), 0, 5); saveSettings(); updateSetupOverview();
});

function renderPracticeMode() {
  document.querySelectorAll('[name="answer-mode"]').forEach(input => {
    input.checked = input.value === Settings.answerMode;
  });
}
document.querySelectorAll('[name="answer-mode"]').forEach(input => input.addEventListener('change', () => {
  if (!input.checked) return;
  Settings.answerMode = input.value;
  saveSettings();
  updateSetupOverview();
}));
$('drill-customization')?.addEventListener('toggle', updateSetupMobileDock);

function renderLastDrill() {
  const button = $('startLast');
  const last = Settings.lastDrill;
  if (!button) return;
  button.hidden = !last?.label;
  if (last?.label) button.textContent = 'Repeat ' + last.label;
}
function rememberDrill(set, quick = false) {
  const settings = currentDrillSettings();
  const scope = [App.sessionBowlTopic?.topic, ...(settings.filters.cats || []), ...(settings.filters.eras || []).map(getEraName), settings.filters.src].filter(Boolean).join(' · ');
  const name = isMistakeNotebookSetId(set.id) || !set.volatile || set.savedSet ? questionSetDisplayName(set) : '';
  const label = [App.order.length + '-question', name, scope || (name ? '' : 'mixed'), settings.answerMode === 'study' ? 'study drill' : 'competition drill'].filter(Boolean).join(' ');
  Settings.lastDrill = { ...settings, label, quick };
  try { saveSettings(); } catch { /* A drill can run with browser storage disabled. */ }
  renderLastDrill();
}
async function startLastPresetSession() {
  const last = Settings.lastDrill;
  if (!last || ActiveAssignmentLaunch || BROWSED_SET_ID) return;
  await ensureStartupBank();
  if (last.quick) {
    applyPreset(last);
    await quickStartMixed();
    return;
  }
  if (last.filters?.bowlTopic && !(await ensureFullBank())) return;
  if (!isMistakeNotebookSetId(last.setId) && !Library.sets.some(set => set.id === last.setId)) {
    toast('That question set is unavailable. Choose a set in Customize drill.');
    $('drill-customization').open = true;
    return;
  }
  applyPreset(last);
  startSession();
}
let quickStartBusy = false;
async function quickStartMixed() {
  if (quickStartBusy || ActiveAssignmentLaunch || ASSIGNMENT_ID || BROWSED_SET_ID) return;
  quickStartBusy = true;
  const button = $('start-mixed-drill');
  const status = $('quick-start-status');
  button.disabled = true;
  try {
    const starter = await ensureStartupBank();
    const bank = starter && (Library.sets.find(set => set.id === starter.id) || starter);
    if (!bank?.items?.length) {
      status.textContent = 'The question bank could not load. Select Start to retry.';
      return;
    }
    Library.activeSetId = bank.id;
    setPracticeWrongBank(false);
    App.filters = { cat: '', cats: [], era: '', eras: [], src: '', bowlTopic: '' };
    setLenFromPreset(10);
    renderLibrarySelectors();
    updateSetMeta();
    App.sessionOverrideItems = IHBBBowlTopics.mixedQuestions(bank, 10);
    App.sessionOverrideBowlTopic = null;
    startSession();
    rememberDrill(bank, true);
    status.textContent = '';
  } catch (error) {
    console.warn('Could not start mixed drill', error);
    status.textContent = 'The drill could not start. Select Start to retry.';
  } finally {
    button.disabled = false;
    quickStartBusy = false;
  }
}
function startRequestedQuickDrill(initialBank) {
  if (ASSIGNMENT_ID || BROWSED_SET_ID) return;
  $('start-mixed-drill').disabled = false;
  $('quick-start-status').textContent = initialBank ? '' : 'The question bank could not load. Select Start to retry.';
  if (!initialBank || URL_PARAMS.get('quick') !== 'mixed' || URL_PARAMS.has('view') || App.phase !== 'idle') return;
  const url = new URL(window.location.href);
  url.searchParams.delete('quick');
  window.history.replaceState(null, '', url);
  return quickStartMixed();
}
$('start-mixed-drill')?.addEventListener('click', quickStartMixed);

$('startSession')?.addEventListener('click', startSession);
$('startSessionMobile')?.addEventListener('click', startSession);
$('startSessionDock')?.addEventListener('click', startSession);
$('startLast')?.addEventListener('click', startLastPresetSession);
document.querySelectorAll('[data-open-session-options="true"]').forEach((link) => {
  link.addEventListener('click', (e) => {
    e.preventDefault();
    playFeedbackCue('nav');
    openSessionOptionsView();
  });
});

// Practice buttons
$('btn-buzz')?.addEventListener('click', buzz);
$('btn-next')?.addEventListener('click', () => { const nx = $('btn-next'); if (nx && !nx.disabled) nextQuestion(false); });
$('btn-right')?.addEventListener('click', markRight);
$('btn-wrong')?.addEventListener('click', markWrong);
$('btn-replay')?.addEventListener('click', replayLast);
$('btn-copy-answer')?.addEventListener('click', async () => {
  if (!App.curItem) return;
  try { await navigator.clipboard.writeText(App.curItem.answer); playFeedbackCue('mastered'); toast('Answer copied'); }
  catch { playFeedbackCue('wrong'); toast('Copy failed'); }
});
$('btn-quit')?.addEventListener('click', () => {
  if (confirm('Quit this session? Progress will be lost for this run.')) {
    playFeedbackCue('nav');
    stopSpeech(true); App.phase = 'idle'; navSet('nav-setup'); SHOW('view-setup');
  }
});
$('btn-pause')?.addEventListener('click', () => {
  if (App.phase === 'reading') {
    playFeedbackCue('tap', { sound: false });
    App.readingAbort = true; stopSpeech();
    const st = $('status'); if (st) st.textContent = 'Paused';
    const bz = $('btn-buzz'); if (bz) bz.classList.remove('pulse');
    setPracticeButtons({ buzz: true, next: false, right: false, wrong: false, replay: true, alias: false, flag: false });
  }
});
$('btn-alias')?.addEventListener('click', () => {
  if (!App.curItem) return; const v = prompt('Add an alias (accepted form) for this answer:', '');
  if (!v) return; App.curItem.aliases = App.curItem.aliases || []; App.curItem.aliases.push(v.trim()); playFeedbackCue('mastered'); toast('Alias added (local)');
});
$('btn-bookmark')?.addEventListener('click', () => saveQuestionToStudyLaterSet(App.curItem));
$('btn-flag')?.addEventListener('click', () => { playFeedbackCue('tap', { sound: false }); toast('Flag noted (local only)'); });

// Review actions
$('btn-export-wrong')?.addEventListener('click', exportWrong);
$('btn-clear-wrong')?.addEventListener('click', () => {
  setSRS({});
  syncWrongIdsClearAll();
  playFeedbackCue('unmastered');
  renderWrongBank();
  toast('Mistake Notebook cleared');
});
$('btn-review-misses')?.addEventListener('click', retryLatestMisses);
$('review-pending-list')?.addEventListener('click', async event => {
  const button = event.target.closest('button[data-retry-ruling]');
  const id = button?.dataset.retryRuling;
  if (!id || pendingReviewRequests.has(id)) return;
  pendingReviewRequests.add(id);
  button.disabled = true;
  button.textContent = 'Checking answer…';
  const status = $('review-resolution');
  status.textContent = 'Checking your saved answer…';
  try {
    const result = await retryPendingGrade(id);
    status.textContent = result?.status === 'correct' ? 'Answer accepted. Score updated.'
      : result?.status === 'incorrect' ? 'Answer marked incorrect. Score updated.'
      : result?.reason || 'Your answer is still pending. You can retry later.';
  } catch {
    status.textContent = 'Your answer is still pending. You can retry later.';
  } finally {
    pendingReviewRequests.delete(id);
    renderHistory();
    drawCharts();
  }
});
$('btn-practice-due')?.addEventListener('click', reviewMissedNow);
$('wrong-refresh')?.addEventListener('click', async () => {
  await initWrongBankSync();
  renderWrongBank();
});
$('wrong-search')?.addEventListener('input', renderWrongBank);
$('btn-clear-history')?.addEventListener('click', () => { localStorage.removeItem(KEY_SESS); playFeedbackCue('unmastered'); renderHistory(); toast('History cleared'); });
$('coach-refresh')?.addEventListener('click', async () => {
  playFeedbackCue('tap', { sound: false });
  flushCoachPending();
  await refreshCoachNotebook(true);
});
$('btn-coach-apply-top')?.addEventListener('click', () => {
  const focus = CoachFocusSuggestions[0] || null;
  void openCoachFocusDrill(focus, { createdFrom: 'notebook-top' });
});
$('btn-coach-clear')?.addEventListener('click', () => { void clearCoachNotebook(); });
$('btn-coach-back-review')?.addEventListener('click', async () => {
  playFeedbackCue('nav');
  navSet('nav-review');
  SHOW('view-review');
  renderHistory();
  renderWrongBank();
  drawCharts();
  flushCoachPending();
  await refreshCoachNotebook(true);
});
$('coach-search')?.addEventListener('input', renderCoachNotebook);
$('coach-filter')?.addEventListener('change', renderCoachNotebook);
$('coach-list')?.addEventListener('click', (e) => {
  const applyBtn = e.target.closest('.coach-apply-note-focus');
  if (applyBtn) {
    const focus = coachFocusFromAttemptId(applyBtn.dataset.attempt || '');
    void openCoachFocusDrill(focus, { createdFrom: 'notebook-note' });
    return;
  }
  const btn = e.target.closest('.coach-toggle-mastered');
  if (!btn) return;
  const id = btn.dataset.attempt || '';
  const next = (btn.dataset.mastered || '0') !== '1';
  toggleCoachMastered(id, next);
});
document.addEventListener('click', (e) => {
  const setupApplyBtn = e.target.closest('.coach-apply-focus');
  if (setupApplyBtn) {
    const focus = CoachFocusSuggestions[Number(setupApplyBtn.dataset.focusIndex) || 0] || null;
    void openCoachFocusDrill(focus, { createdFrom: 'coach-card' });
    return;
  }
  const generateBtn = e.target.closest('.coach-generate-focus');
  if (generateBtn) {
    const focus = CoachFocusSuggestions[Number(generateBtn.dataset.focusIndex) || 0] || null;
    void startGeneratedFocusDrill(focus, { count: 6, createdFrom: 'coach-card-generate' });
    return;
  }
});

// Library actions
const LIBRARY_PAGE_SIZE = 100;
const LIBRARY_BOWL_PAGE_SIZE = 12;
let LibraryPage = 1;
const librarySelection = new Set();
let visibleLibraryEntries = [];
let readerEntries = [];
let readerCursor = 0;
let readerGroup = null;
let renderedLibrarySet = '';
function resetLibraryPage() {
  LibraryPage = 1;
  librarySelection.clear();
}
function updateLibrarySelection() {
  const button = $('lib-practice-selected');
  button.textContent = `Practice selected (${librarySelection.size})`;
  button.hidden = !librarySelection.size;
}
$('lib-set-sel')?.addEventListener('change', (e) => { Library.activeSetId = e.target.value || null; resetLibraryPage(); saveLibrarySafe('remember question set selection'); renderLibrarySelectors(); renderLibraryTable(); });
$('lib-search')?.addEventListener('input', () => { resetLibraryPage(); renderLibraryTable(); });
function syncLibraryBowlControls() {
  const set = getActiveSet();
  const groups = set?.bowlThirdQuarterGroups || [];
  const controls = $('lib-bowl-controls');
  const toggle = $('lib-third-quarter-only');
  const picker = $('lib-bowl-topic');
  if (!controls || !toggle || !picker) return;
  controls.hidden = !groups.length;
  if (!groups.length) toggle.checked = false;
  if (picker.dataset.setId !== String(set?.id || '') || picker.dataset.groupCount !== String(groups.length)) {
    picker.dataset.setId = String(set?.id || '');
    picker.dataset.groupCount = String(groups.length);
    picker.replaceChildren();
    const all = document.createElement('option');
    all.value = ''; all.textContent = 'All third-quarter topics'; picker.appendChild(all);
    groups.slice().sort((a, b) => a.topic.localeCompare(b.topic) || a.packet.localeCompare(b.packet)).forEach(group => {
      const option = document.createElement('option');
      option.value = group.id;
      option.textContent = group.topic + ' (' + group.questionIds.length + ') — ' + IHBBBowlTopics.packetLabel(group.packet);
      picker.appendChild(option);
    });
  }
  const field = $('lib-bowl-topic-field'); if (field) field.hidden = !toggle.checked;
  const search = $('lib-search'); if (search) search.placeholder = toggle.checked ? 'Search sets by topic or packet…' : 'Search a clue or answer…';
  if ($('lib-read')) $('lib-read').hidden = toggle.checked;
  const practiceFiltered = $('lib-practice-filtered'); if (practiceFiltered) practiceFiltered.hidden = toggle.checked;
}
function libraryMatchingEntries() {
  return IHBBBowlTopics.libraryEntries(getActiveSet(), {
    query: $('lib-search')?.value || '',
    category: $('lib-filter-cat')?.value || '',
    era: $('lib-filter-era')?.value || ''
  });
}
function libraryMatchingSets() {
  return IHBBBowlTopics.librarySets(getActiveSet(), {
    topicId: $('lib-bowl-topic')?.value || '',
    query: $('lib-search')?.value || '',
    category: $('lib-filter-cat')?.value || '',
    era: $('lib-filter-era')?.value || ''
  });
}
function renderLibraryBowlSets() {
  const list = $('lib-bowl-sets'); if (!list) return;
  const openSets = new Set(Array.from(list.querySelectorAll('details[open]')).map(el => el.dataset.bowlSet));
  const matches = libraryMatchingSets();
  const pageCount = Math.max(1, Math.ceil(matches.length / LIBRARY_BOWL_PAGE_SIZE));
  LibraryPage = Math.max(1, Math.min(LibraryPage, pageCount));
  const start = (LibraryPage - 1) * LIBRARY_BOWL_PAGE_SIZE;
  list.innerHTML = matches.slice(start, start + LIBRARY_BOWL_PAGE_SIZE).map(({ group, items }) => `
    <article class="card-muted-box library-bowl-set" data-bowl-set-id="${escHtml(group.id)}">
      <div class="library-bowl-set-heading">
        <h3>${escHtml(group.topic)}</h3>
        <span class="pill">${items.length} questions</span>
      </div>
      <p class="muted library-bowl-set-source">${escHtml(IHBBBowlTopics.packetLabel(group.packet))}</p>
      ${group.prompt ? `<p class="library-bowl-set-prompt">${escHtml(group.prompt)}</p>` : ''}
      <details class="library-bowl-set-details" data-bowl-set="${escHtml(group.id)}"${openSets.has(group.id) ? ' open' : ''}>
        <summary>View all ${items.length} questions and answers</summary>
        <ol class="library-bowl-set-questions">${items.map(item => `
          <li><p class="library-bowl-set-question">${escHtml(item.question)}</p>
            <p class="library-bowl-set-answer"><strong>Answer:</strong> ${escHtml(item.answer)}</p></li>`).join('')}
        </ol>
      </details>
      <button class="btn ghost" type="button" data-library-read-bowl-set="${escHtml(group.id)}">Read this set</button>
      <button class="btn pri" type="button" data-library-practice-bowl-set="${escHtml(group.id)}" aria-label="Practice entire ${escHtml(group.topic)} set">Practice entire set</button>
    </article>`).join('');
  if (!matches.length) list.innerHTML = '<div class="list-empty"><p>No third-quarter sets match.</p><p class="muted">Try another topic or packet name, or clear the filters.</p></div>';
  const end = Math.min(start + LIBRARY_BOWL_PAGE_SIZE, matches.length);
  if ($('lib-pagination-summary')) $('lib-pagination-summary').textContent = `Showing ${matches.length ? start + 1 : 0}–${end} of ${matches.length.toLocaleString()} third-quarter sets`;
  if ($('lib-page-status')) $('lib-page-status').textContent = `Page ${LibraryPage} of ${pageCount}`;
  if ($('lib-page-prev')) $('lib-page-prev').disabled = LibraryPage <= 1;
  if ($('lib-page-next')) $('lib-page-next').disabled = LibraryPage >= pageCount;
}
function practiceLibraryBowlSet(groupId) {
  const set = getActiveSet();
  const group = IHBBBowlTopics.selectedGroup(set, groupId);
  const items = IHBBBowlTopics.groupItems(set, groupId);
  if (!group || !items.length) { toast('This topic set is unavailable'); return; }
  // A new set practice is independent of any saved assignment checkpoint.
  ActiveAssignmentLaunch = null; AssignmentSessionActive = false;
  App.sessionOverrideItems = items.slice();
  App.sessionOverrideBowlTopic = group;
  App.filters.bowlTopic = '';
  renderBowlTopicPicker();
  startSession();
}
document.addEventListener('click', e => {
  const button = e.target.closest?.('[data-library-practice-bowl-set]');
  if (button) practiceLibraryBowlSet(button.dataset.libraryPracticeBowlSet);
});
['lib-third-quarter-only', 'lib-bowl-topic'].forEach(id => $(id)?.addEventListener('change', () => {
  resetLibraryPage(); renderLibraryTable();
}));
$('lib-filter-cat')?.addEventListener('change', () => { resetLibraryPage(); renderLibraryTable(); });
$('lib-filter-era')?.addEventListener('change', () => { resetLibraryPage(); renderLibraryTable(); });
$('lib-page-prev')?.addEventListener('click', () => {
  if (LibraryPage <= 1) return;
  LibraryPage -= 1;
  renderLibraryTable();
  $('lib-pagination')?.scrollIntoView({ block: 'nearest' });
});
$('lib-page-next')?.addEventListener('click', () => {
  LibraryPage += 1;
  renderLibraryTable();
  $('lib-pagination')?.scrollIntoView({ block: 'nearest' });
});

// Preserve the exact filtered collection when reading or launching practice.
function practiceLibraryEntries(entries, maxQuestions) {
  if (!entries.length) return;
  ActiveAssignmentLaunch = null;
  AssignmentSessionActive = false;
  App.sessionOverrideItems = entries.map(entry => entry.it);
  App.sessionOverrideBowlTopic = null;
  const previousSize = App.size;
  App.size = maxQuestions;
  startSession();
  App.size = previousSize;
}
$('lib-practice-filtered')?.addEventListener('click', () => practiceLibraryEntries(visibleLibraryEntries, Math.min(10, visibleLibraryEntries.length)));
$('lib-practice-selected')?.addEventListener('click', () => {
  const selected = visibleLibraryEntries.filter(entry => librarySelection.has(entry.it.id));
  practiceLibraryEntries(selected, selected.length);
});
$('lib-clear-filters')?.addEventListener('click', () => {
  for (const id of ['lib-search', 'lib-filter-cat', 'lib-filter-era', 'lib-bowl-topic']) $(id).value = '';
  $('lib-third-quarter-only').checked = false;
  resetLibraryPage();
  renderLibraryTable();
  $('lib-search').focus();
});
$('lib-bank-retry')?.addEventListener('click', () => {
  void ensureFullBank();
  renderLibraryTable();
});
function renderReaderQuestion() {
  const item = readerEntries[readerCursor]?.it;
  if (!item) return;
  const metadata = [item.meta?.category, getEraName(item.meta?.era || '')].filter(Boolean);
  $('lib-reader-position').textContent = [`Question ${readerCursor + 1} of ${readerEntries.length.toLocaleString()}`, ...metadata].join(' · ');
  $('lib-reader-context').hidden = !readerGroup;
  $('lib-reader-context').textContent = readerGroup ? [readerGroup.topic, readerGroup.prompt].filter(Boolean).join(' — ') : '';
  $('lib-reader-question').textContent = item.question;
  $('lib-reader-answer').hidden = true;
  $('lib-reader-reveal').textContent = 'Reveal answer';
  $('lib-reader-reveal').setAttribute('aria-expanded', 'false');
  $('lib-reader-canonical').textContent = item.answer;
  $('lib-reader-aliases').textContent = item.aliases?.length ? 'Also accepted: ' + item.aliases.join(' · ') : '';
  $('lib-reader-prev').disabled = readerCursor === 0;
  $('lib-reader-next').disabled = readerCursor === readerEntries.length - 1;
  const saved = isQuestionInStudyLaterSet(item);
  $('lib-reader-save').textContent = saved ? 'Saved to Study Later' : 'Save to Study Later';
  $('lib-reader-save').disabled = saved;
}
function openLibraryReader(entries, position = 0, group = null) {
  if (!entries.length || position < 0) return;
  readerEntries = entries;
  readerCursor = position;
  readerGroup = group;
  renderReaderQuestion();
  $('library-reader').showModal();
  $('lib-reader-reveal').focus();
}
function moveReader(by) {
  const next = readerCursor + by;
  if (next < 0 || next >= readerEntries.length) return;
  readerCursor = next;
  renderReaderQuestion();
  $('library-reader').scrollTop = 0;
  if (document.activeElement?.disabled) $('lib-reader-reveal').focus();
}
$('lib-read')?.addEventListener('click', () => openLibraryReader(visibleLibraryEntries, (LibraryPage - 1) * LIBRARY_PAGE_SIZE));
$('lib-reader-prev')?.addEventListener('click', () => moveReader(-1));
$('lib-reader-next')?.addEventListener('click', () => moveReader(1));
$('lib-reader-close')?.addEventListener('click', () => $('library-reader').close());
$('library-reader')?.addEventListener('close', () => {
  if (!readerGroup) {
    LibraryPage = 1 + Math.floor(readerCursor / LIBRARY_PAGE_SIZE);
    renderLibraryTable();
    const index = readerEntries[readerCursor]?.idx;
    const controls = document.querySelectorAll(`#view-library [data-reader-index="${index}"]`);
    Array.from(controls).find(button => button.getClientRects().length)?.focus();
  }
  readerEntries = [];
  readerGroup = null;
});
$('library-reader')?.addEventListener('keydown', event => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault();
    moveReader(event.key === 'ArrowLeft' ? -1 : 1);
  }
});
$('lib-reader-reveal')?.addEventListener('click', () => {
  const reveal = $('lib-reader-answer').hidden;
  $('lib-reader-answer').hidden = !reveal;
  $('lib-reader-reveal').setAttribute('aria-expanded', String(reveal));
  $('lib-reader-reveal').textContent = reveal ? 'Hide answer' : 'Reveal answer';
});
$('lib-reader-save')?.addEventListener('click', () => {
  const item = readerEntries[readerCursor]?.it;
  if (item && saveQuestionToStudyLaterSet(item)) {
    $('lib-reader-save').textContent = 'Saved to Study Later';
    $('lib-reader-save').disabled = true;
    $('lib-reader-reveal').focus();
  }
});
$('view-library')?.addEventListener('change', event => {
  const input = event.target.closest('[data-select-question]');
  if (!input) return;
  const id = input.dataset.selectQuestion;
  if (input.checked) librarySelection.add(id);
  else librarySelection.delete(id);
  document.querySelectorAll('#view-library [data-select-question]').forEach(control => {
    if (control.dataset.selectQuestion === id) control.checked = input.checked;
  });
  updateLibrarySelection();
});
$('view-library')?.addEventListener('click', event => {
  const groupButton = event.target.closest('[data-library-read-bowl-set]');
  if (groupButton) {
    const groupId = groupButton.dataset.libraryReadBowlSet;
    const set = getActiveSet();
    openLibraryReader(IHBBBowlTopics.groupItems(set, groupId).map(it => ({ it })), 0, IHBBBowlTopics.selectedGroup(set, groupId));
    return;
  }
  const readerButton = event.target.closest('[data-reader-index]');
  if (readerButton) {
    openLibraryReader(visibleLibraryEntries, visibleLibraryEntries.findIndex(entry => entry.idx === Number(readerButton.dataset.readerIndex)));
    return;
  }
  const toggle = event.target.closest('[data-study-later-toggle]');
  if (toggle) {
    const item = getActiveSet()?.items[Number(toggle.dataset.libraryIndex)];
    if (item && isQuestionInStudyLaterSet(item)) removeQuestionFromStudyLaterSet(item.id);
    else if (item) saveQuestionToStudyLaterSet(item);
  }
});
document.addEventListener('click', event => {
  const remove = event.target.closest?.('[data-study-later-remove]');
  if (remove) removeQuestionFromStudyLaterSet(remove.dataset.studyLaterRemove);
});

function renderLibraryTable() {
  if (!$('view-library')?.classList.contains('active')) return;
  const set = getActiveSet();
  if (String(set?.id || '') !== renderedLibrarySet) {
    renderedLibrarySet = String(set?.id || '');
    resetLibraryPage();
  }
  const waitingForBank = !!set?.partialBank || (!set && (!SavedQuestionSets.loaded || fullBankError));
  const bankState = $('lib-bank-state');
  bankState.hidden = !waitingForBank && !fullBankError;
  bankState.querySelector('span').textContent = fullBankError ? 'The full bank could not load.' : 'Loading the full question bank…';
  $('lib-bank-retry').hidden = !fullBankError;
  if (set?.partialBank && !fullBankPromise && !fullBankError) void ensureFullBank();
  syncLibraryBowlControls();
  const packagedSets = !!$('lib-third-quarter-only')?.checked;
  $('lib-bowl-sets').hidden = !packagedSets;
  $('lib-question-results').hidden = packagedSets || waitingForBank;
  $('lib-pagination').hidden = waitingForBank;
  $('lib-results-title').textContent = packagedSets ? 'Third-quarter topic sets' : 'Questions';
  if (packagedSets) { updateLibrarySelection(); renderLibraryBowlSets(); return; }
  const tb = document.querySelector('#tbl-lib tbody');
  tb.replaceChildren();
  const mobileCards = [];
  const isStudyLaterSet = set?.id === STUDY_LATER_SET_ID;
  const matchingEntries = waitingForBank ? [] : libraryMatchingEntries();
  visibleLibraryEntries = matchingEntries;
  if (librarySelection.size) {
    const stillVisible = new Set(matchingEntries.map(entry => entry.it.id));
    for (const id of librarySelection) if (!stillVisible.has(id)) librarySelection.delete(id);
  }
  const hasMatches = matchingEntries.length > 0;
  $('lib-read').disabled = !hasMatches;
  $('lib-practice-filtered').disabled = !hasMatches;
  $('lib-practice-filtered').textContent = hasMatches ? `Practice ${Math.min(10, matchingEntries.length)} matching question${matchingEntries.length === 1 ? '' : 's'}` : 'Practice matches';
  updateLibrarySelection();
  const pageCount = Math.max(1, Math.ceil(matchingEntries.length / LIBRARY_PAGE_SIZE));
  LibraryPage = Math.max(1, Math.min(LibraryPage, pageCount));
  const pageStart = (LibraryPage - 1) * LIBRARY_PAGE_SIZE;
  const pageEntries = matchingEntries.slice(pageStart, pageStart + LIBRARY_PAGE_SIZE);
  pageEntries.forEach(({ it, idx }, row) => {
    const tr = document.createElement('tr');
    const saved = isQuestionInStudyLaterSet(it);
    const number = pageStart + row + 1;
    const preview = it.question.length > 158 ? it.question.slice(0, 155).trimEnd() + '…' : it.question;
    const checkbox = `<input type="checkbox" data-select-question="${escHtml(it.id)}" aria-label="Select question ${number}"${librarySelection.has(it.id) ? ' checked' : ''}>`;
    const saveButton = `<button class="btn ghost library-study-later-toggle" type="button" data-library-index="${idx}" data-study-later-toggle="${escHtml(it.id)}" aria-pressed="${saved}">${saved ? (isStudyLaterSet ? 'Remove' : 'Unsave') : 'Save'}</button>`;
    tr.innerHTML = `<td><label class="library-select">${checkbox}</label></td><td><button class="library-answer-button" type="button" data-reader-index="${idx}">${escHtml(preview)}</button></td><td>${escHtml(it.meta?.category || '')}</td><td>${escHtml(getEraName(it.meta?.era || ''))}</td><td>${saveButton}</td>`;
    tb.appendChild(tr);
    mobileCards.push(mobileRecordCard({
      eyebrow: `Question ${number}`, title: preview,
      pills: [['Region', it.meta?.category], ['Era', getEraName(it.meta?.era || '')]],
      actionHtml: `<button class="btn ghost" type="button" data-reader-index="${idx}">Read question</button><label class="pill">${checkbox} Select</label>${saveButton}`
    }));
  });
  if (!matchingEntries.length && !waitingForBank) tb.innerHTML = '<tr><td colspan="5">No questions match. Try a different search or clear the filters.</td></tr>';
  const visibleStart = matchingEntries.length ? pageStart + 1 : 0;
  const visibleEnd = Math.min(pageStart + pageEntries.length, matchingEntries.length);
  const summary = $('lib-pagination-summary');
  if (summary) summary.textContent = `Showing ${visibleStart.toLocaleString()}–${visibleEnd.toLocaleString()} of ${matchingEntries.length.toLocaleString()} matching questions`;
  const status = $('lib-page-status'); if (status) status.textContent = `Page ${LibraryPage.toLocaleString()} of ${pageCount.toLocaleString()}`;
  const prev = $('lib-page-prev'); if (prev) prev.disabled = LibraryPage <= 1;
  const next = $('lib-page-next'); if (next) next.disabled = LibraryPage >= pageCount;
  renderMobileRecordList('lib-mobile-list', mobileCards, 'No questions match', 'Try broadening the search term or clearing one of the active filters.');
}

// Help overlay
function openHelp() { const ov = $('overlay'); if (ov) ov.classList.add('show'); }
$('openHelp')?.addEventListener('click', openHelp);
$('closeHelp')?.addEventListener('click', () => { const ov = $('overlay'); if (ov) ov.classList.remove('show'); });
$('overlay')?.addEventListener('click', (e) => { if (e.target && e.target.id === 'overlay') { const ov = $('overlay'); if (ov) ov.classList.remove('show'); } });

// Coach tab chat
$('coach-chat-launcher')?.addEventListener('click', () => {
  openCoachChat({ auto: false, seed: false, reason: 'manual' });
});
$('coach-chat-new')?.addEventListener('click', clearCoachChatConversation);
$('coach-chat-fullscreen')?.addEventListener('click', toggleCoachChatFullscreen);
$('coach-chat-thinking-toggle')?.addEventListener('click', toggleCoachChatThinking);
$('coach-chat-body')?.addEventListener('scroll', (event) => {
  const el = event.target;
  const btn = $('coach-chat-jump-latest');
  if (!el || !btn) return;
  const isAtBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
  if (isAtBottom) {
    btn.classList.remove('visible');
  } else {
    btn.classList.add('visible');
  }
});
$('coach-chat-jump-latest')?.addEventListener('click', () => queueCoachChatScrollToBottom());
$('coach-chat-size-presets')?.addEventListener('click', (e) => {
  const button = e.target.closest('.coach-chat-size-btn');
  if (!button) return;
  setCoachChatSizePreset(button.dataset.size || 'standard');
});
$('coach-chat-close')?.addEventListener('click', () => closeCoachChat({ manual: true }));
$('coach-chat-backdrop')?.addEventListener('click', () => closeCoachChat({ manual: true }));
$('coach-chat-resize-handle')?.addEventListener('pointerdown', beginCoachChatResize);
$('coach-chat-form')?.addEventListener('submit', (e) => {
  e.preventDefault();
  const input = $('coach-chat-input');
  const message = String(input?.value || '').trim();
  if (!message) return;
  if (input) {
    input.value = '';
    window.IHBBCoachTabUI?.autoGrow(input);
  }
  void sendCoachChatMessage(message);
});
$('coach-chat-input')?.addEventListener('input', (e) => {
  window.IHBBCoachTabUI?.autoGrow(e.currentTarget);
  syncCoachChatStarterVisibility();
});
$('coach-chat-input')?.addEventListener('keydown', (e) => {
  if (!window.IHBBCoachTabUI?.isSendKey(e)) return;
  e.preventDefault();
  e.currentTarget.form?.requestSubmit();
});
$('coach-chat-workspace')?.addEventListener('click', (e) => {
  const button = e.target.closest('[data-workspace-index]');
  if (!button) return;
  const card = CoachChat.workspaceCards?.[Number(button.dataset.workspaceIndex) || 0];
  if (!card?.action) return;
  if (card.action.kind === 'prompt') {
    void sendCoachChatMessage(card.action.prompt || '');
    return;
  }
  void performCoachChatAction(card.action);
});
$('coach-chat-starters')?.addEventListener('click', (e) => {
  const button = e.target.closest('[data-starter-index]');
  if (!button) return;
  const starter = CoachChat.currentStarters?.[Number(button.dataset.starterIndex) || 0];
  if (!starter?.prompt) return;
  hideCoachChatStarters();
  void sendCoachChatMessage(starter.prompt);
});
$('coach-chat-messages')?.addEventListener('click', (e) => {
  const followUpButton = e.target.closest('[data-followup-index]');
  if (followUpButton) {
    const messageIndex = Number(followUpButton.dataset.messageIndex);
    const followUpIndex = Number(followUpButton.dataset.followupIndex);
    const followUp = CoachChat.messages?.[messageIndex]?.followUps?.[followUpIndex];
    if (followUp?.prompt) void sendCoachChatMessage(followUp.prompt);
    return;
  }
  const toolButton = e.target.closest('[data-tool]');
  if (toolButton) {
    const indexedParent = toolButton.closest('[data-message-index]');
    const messageIndex = Number(toolButton.dataset.messageIndex ?? indexedParent?.dataset.messageIndex);
    const message = CoachChat.messages?.[messageIndex];
    const tool = String(toolButton.dataset.tool || '').trim();
    if (tool === 'expand') {
      rewriteCoachChatMessage(messageIndex, 'expand');
      return;
    }
    if (tool === 'ask') {
      $('coach-chat-input')?.focus();
      return;
    }
    if (tool === 'save-notebook') {
      saveCoachChatMessageToNotebook(messageIndex);
      return;
    }
    if (tool === 'send-class') {
      sendCoachChatGuidanceToClass(messageIndex);
      return;
    }
    const markdown = coachChatMessageMarkdownText(message);
    if (tool === 'copy' && markdown) {
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(markdown).then(() => toast('Assistant markdown copied')).catch(() => toast('Copy failed'));
      } else {
        toast('Copy unavailable');
      }
    }
    return;
  }
  const button = e.target.closest('.coach-answer-action');
  if (!button) return;
  const messageIndex = Number(button.dataset.messageIndex);
  const actionIndex = Number(button.dataset.actionIndex);
  const action = CoachChat.messages?.[messageIndex]?.actions?.[actionIndex];
  if (!action) return;
  void performCoachChatAction(action);
});

// Lightweight haptics for most clickable controls; major actions have dedicated cues.
document.addEventListener('click', (e) => {
  const ctl = e.target && e.target.closest ? e.target.closest('button, .btn, .chip, .buzz') : null;
  if (!ctl || ctl.disabled) return;
  if (ctl.classList && ctl.classList.contains('coach-toggle-mastered')) return;
  const id = String(ctl.id || '');
  if ([
    'startSession', 'startLast',
    'btn-buzz', 'btn-right', 'btn-wrong', 'btn-submit-answer', 'btn-next',
    'btn-copy-answer', 'btn-quit', 'btn-pause', 'btn-alias', 'btn-flag',
    'btn-clear-wrong', 'btn-clear-history', 'coach-refresh'
  ].includes(id)) return;
  playFeedbackCue('tap', { sound: false, haptic: true });
}, true);

document.addEventListener('pointermove', (e) => {
  if (!CoachChat.resizing) return;
  CoachChat.ui.width = clampCoachChatWidth(window.innerWidth - e.clientX - 16);
  CoachChat.ui.size = 'custom';
  saveCoachChatUiPrefs();
  renderCoachChatChrome();
});
document.addEventListener('pointerup', () => {
  if (!CoachChat.resizing) return;
  CoachChat.resizing = null;
  document.body.classList.remove('coach-chat-resizing');
});

let responsiveRenderTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(responsiveRenderTimer);
  responsiveRenderTimer = setTimeout(() => {
    renderHistory();
    renderWrongBank();
    renderLibraryTable();
    updateSetupMobileDock();
  }, 120);
});

/********************* Main IHBB question bank *********************/
let startupBankPromise;
let fullBankPromise;
let bankVersion = '';
const NEXT_QUICK_DRILL_KEY = 'ihbb_public_next_drill_v1';
let fullBankError = false;
let customStartWaiting = false;

function installBuiltInBank(payload, partial) {
  const parsed = parseJsonImport(payload, 'IHBB Questions');
  if (parsed?.type !== 'set') throw new Error('The built-in bank has no valid questions.');
  const set = parsed.set;
  const previous = Library.sets.find(existing => existing.id === set.id);
  const generated = previous?.items.filter(item => item.meta?.source === 'generated') || [];
  if (generated.length) set.items = mergeQuestionItems(set.items, generated).items;
  set.partialBank = partial;
  set.bankTotal = partial ? payload.total : set.items.length;
  Library.sets = [set, ...Library.sets.filter(existing => existing.id !== set.id)];
  if (!previous && !ActiveAssignmentLaunch && (!Library.activeSetId || Library.activeSetId === STUDY_LATER_SET_ID)) {
    Library.activeSetId = set.id;
  }
  renderLibrarySelectors();
  renderLibraryTable();
  return set;
}

function ensureStartupBank() {
  if (startupBankPromise) return startupBankPromise;
  startupBankPromise = (async () => {
    try {
      const response = await fetch('./questions-start.json', { cache: 'no-cache' });
      if (!response.ok) throw new Error('Quick-start sample unavailable');
      const payload = await response.json();
      bankVersion = payload.version;
      const cached = safeReadJson(NEXT_QUICK_DRILL_KEY, null);
      if (cached?.version === bankVersion && cached.bank === payload.id && Array.isArray(cached.items)
        && cached.items.length >= 10 && cached.items.length <= 40
        && cached.items.every(item => item?.id && typeof item.question === 'string' && typeof item.answer === 'string')) {
        payload.items = cached.items;
      }
      return installBuiltInBank(payload, true);
    } catch (error) {
      // Old deployments and a missing sample can still serve the complete bank.
      const set = await ensureFullBank();
      if (!set) startupBankPromise = null;
      return set;
    }
  })();
  return startupBankPromise;
}

function ensureFullBank() {
  if (fullBankPromise) return fullBankPromise;
  fullBankError = false;
  fullBankPromise = (async () => {
    try {
      const response = bankVersion
        ? await fetch('./questions.json?v=' + encodeURIComponent(bankVersion), { cache: 'force-cache' })
        : await fetch('./questions.json', { cache: 'no-cache' });
      if (!response.ok) throw new Error('Question bank unavailable');
      const publicBank = await response.json();
      const set = installBuiltInBank(publicBank, false);
      // Only sample the published payload. Personal and generated sets never enter this device-wide cache.
      if (bankVersion) {
        const items = IHBBBowlTopics.mixedQuestions(publicBank, 40);
        try {
          localStorage.setItem(NEXT_QUICK_DRILL_KEY, JSON.stringify({version: bankVersion, bank: set.id, items}));
        } catch { /* The bundled starter remains available when local storage is full. */ }
      }
      renderWrongBank();
      return set;
    } catch (error) {
      fullBankPromise = null;
      fullBankError = true;
      renderLibraryTable();
      return null;
    }
  })();
  return fullBankPromise;
}

/********************* Init *********************/
(async function init() {
  const explicitDrill = !ASSIGNMENT_ID && (URL_PARAMS.has('quick') || URL_PARAMS.get('view') === 'library' || URL_PARAMS.has('retrySession'));
  await initStorageScope();
  await ensureCurrentAccountSettings();
  purgeSharedStudyDataLocal();
  refreshAssignmentStorageState();
  loadCoachChatUiPrefs();
  syncAccountSettingsToLegacyStorage();
  saveCoachChatUiPrefs();
  loadAll();
  const preferredQuestionSetId = explicitDrill ? '' : Library.activeSetId;
  migrateLegacyStudyBookmarks();
  const hadStudyLaterSet = !!getStudyLaterSet();
  ensureStudyLaterSet();
  if (!hadStudyLaterSet) saveLibrarySafe('ensure Study Later set');
  populateVoices();
  await applyPendingAssignmentLaunch();
  offerSavedAssignmentFromSetup();
  migrateLibrarySources();
  const rr = $('rate'); if (rr) rr.value = Settings.rate || 1.0;
  const sm = $('strictMode'); if (sm) sm.checked = (Settings.strict ?? false);
  const aa = $('autoAdvance'); if (aa) aa.checked = !!Settings.autoAdvance;
  const aad = $('autoAdvanceDelay'); if (aad) aad.value = Settings.autoAdvanceDelay || 1;
  const ct = $('cueTicks'); if (ct) ct.checked = (Settings.cueTicks ?? true);
  const cb = $('cueBeep'); if (cb) cb.checked = (Settings.cueBeep ?? true);
  const hp = $('haptics'); if (hp) hp.checked = (Settings.haptics ?? true);
  const captions = $('captions'); if (captions) captions.checked = !!Settings.captions;
  renderPresets(); renderLibrarySelectors(); updateFilterRow(); renderSourceChips();
  try { const p = document.querySelector('#lib-cats')?.parentElement; if (p) p.innerHTML = p.innerHTML.replace('Categories:', 'Regions:'); } catch { }
  renderHistory(); renderWrongBank();
  if (!(ASSIGNMENT_ID && HAS_ASSIGNMENT_PAYLOAD)) {
    if (URL_PARAMS.get('view') === 'library') {
      navSet('nav-library');
      SHOW('view-library');
    }
    const initialBank = await ensureStartupBank();
    if (typeof startRequestedQuickDrill === 'function') await startRequestedQuickDrill(initialBank);
    if (initialBank) {
      // Give the first drill an opportunity to paint before loading the full browsing index.
      window.setTimeout(() => { void ensureFullBank(); }, 1200);
    }
  }
  await initWrongBankSync();
  backfillLocalSessionsToCloud();
  flushCoachPending();
  await refreshCoachNotebook(false);
  await loadSavedQuestionSets(preferredQuestionSetId);
  // The Mistake Notebook set lives outside Library.sets, so restore a remembered
  // notebook selection after the bank/saved sets have finished loading.
  if (!explicitDrill && isMistakeNotebookSetId(preferredQuestionSetId)
    && !(ASSIGNMENT_ID && HAS_ASSIGNMENT_PAYLOAD)
    && URL_PARAMS.get('remediation') !== '1') {
    Library.activeSetId = MISTAKE_NOTEBOOK_SET_ID;
    renderLibrarySelectors();
  }
  await hydratePrivateGeneratedQuestions(false);
  await hydrateSharedGeneratedQuestions();
  if (!BROWSED_SET_ID && !explicitDrill) applyPendingRemediationPack();
  updateSetupOverview();
  renderCoachChatChrome();
  if (URL_PARAMS.has('retrySession')) await launchHistoryFromUrl();
  else if (BROWSED_SET_ID) await launchBrowsedQuestionSet();
  else if (!explicitDrill && !(ASSIGNMENT_ID && HAS_ASSIGNMENT_PAYLOAD)) await applyPendingCoachChatAction();
  if (URL_PARAMS.get('pending') === '1' && !resumeGradingSession()) {
    navSet('nav-review'); SHOW('view-review'); renderHistory();
  }
  setTimeout(() => { maybeAutoOpenCoachChat('init'); }, 500);
})();

/*** Auto-grade overrides and typing phase ***/
// Override countdown to start a 10s typing phase
let __orig_startCountdown = (typeof startCountdown === 'function') ? startCountdown : null;
startCountdown = function (sec) {
  startTypingPhase(10);
};

function startTypingPhase(sec) {
  const untimed = App.answerMode === 'study';
  const st = $('status'); if (st) st.textContent = untimed ? 'Study · answer at your pace' : `Type your answer (${sec}s)`;
  App.phase = 'typing';
  App.submitBusy = false;
  const row = $('typing-row'); if (row) row.style.display = 'flex';
  const inp = $('user-answer');
  if (inp) {
    inp.disabled = false;
    inp.value = '';
    // In Study, start at the clue. In Competition, open the keyboard inside the Buzz gesture.
    if (untimed) $('study-clue')?.focus();
    else inp.focus();
  }
  const sb = $('btn-submit-answer'); if (sb) sb.disabled = false;
  unlockPracticeAfterGrade();
  const cp = $('btn-copy-answer'); if (cp) cp.disabled = true;

  let t = sec;
  const cd = $('countdown'); if (cd) cd.textContent = untimed ? '' : String(t);
  setPracticeButtons({ buzz: false, next: false, right: false, wrong: false, replay: false, alias: false, flag: false });
  schedulePracticeViewportFit();

  if (App._cdIv) { clearInterval(App._cdIv); App._cdIv = null; }
  if (untimed) return;
  const iv = setInterval(() => {
    t--;
    if (Settings.cueTicks) beep(660, 0.06);
    if (Settings.haptics) vibrate(12);
    if (t <= 0) {
      clearInterval(iv); App._cdIv = null;
      const cd2 = $('countdown'); if (cd2) cd2.textContent = '';
      if (Settings.cueBeep) beep(1040, 0.12);
      submitAnswer(true);
    } else {
      const cd3 = $('countdown'); if (cd3) cd3.textContent = `${t}`;
    }
  }, 1000);
  App._cdIv = iv;
}

const gradeRequests = new Map();
const unsavedGrades = new Map();
const handedOffGrades = new Set();
const homeworkReceipts = new Map();
function trackGradeReceipt(sessionId, request) {
  if (!homeworkReceipts.has(sessionId)) homeworkReceipts.set(sessionId, new Set());
  const receipts = homeworkReceipts.get(sessionId);
  receipts.add(request);
  const release = () => {
    receipts.delete(request);
    if (!receipts.size) homeworkReceipts.delete(sessionId);
  };
  request.then(release, release);
}
async function waitForGradeReceipts(sessionId) {
  const receipts = homeworkReceipts.get(sessionId);
  if (!receipts?.size) return;
  let timer;
  try {
    await Promise.race([Promise.allSettled([...receipts]), new Promise(resolve => { timer = setTimeout(resolve, 4000); })]);
  } finally { clearTimeout(timer); }
}

function gradeStoragePrefix() {
  return scopedStorageKey('ihbb_pending_grades') + ':';
}
function getPendingGradeAttempt(id) {
  const key = gradeStoragePrefix() + id;
  return unsavedGrades.get(key) || safeReadJson(key, null);
}
function getPendingGradeAttempts() {
  const prefix = gradeStoragePrefix();
  const entries = new Map();
  for (const key of localStorageKeys().filter(key => key.startsWith(prefix))) {
    const attempt = safeReadJson(key, null);
    if (attempt?.client_attempt_id) entries.set(key, attempt);
  }
  for (const [key, attempt] of unsavedGrades) {
    if (key.startsWith(prefix)) entries.set(key, attempt);
  }
  return [...entries.values()].sort((a, b) => b.created_at.localeCompare(a.created_at));
}
function saveGradeForReview(attempt) {
  const key = gradeStoragePrefix() + attempt.client_attempt_id;
  try {
    localStorage.setItem(key, JSON.stringify(attempt));
    unsavedGrades.delete(key);
    return true;
  } catch {
    unsavedGrades.set(key, attempt);
    return false;
  }
}
function removePendingGrade(id) {
  const key = gradeStoragePrefix() + id;
  unsavedGrades.delete(key);
  try { localStorage.removeItem(key); } catch { /* unavailable storage */ }
}
function handoffAssignmentGradesToTeacher(assignmentId, sessionId) {
  if (App.sessionId === sessionId) {
    for (const details of App.attemptDetails) {
      if (details?.client_attempt_id && gradeRequests.has(details.client_attempt_id)) handedOffGrades.add(details.client_attempt_id);
    }
  }
  for (const attempt of getPendingGradeAttempts()) {
    if (attempt.assignment_id === assignmentId && attempt.client_session_id === sessionId) {
      handedOffGrades.add(attempt.client_attempt_id);
      removePendingGrade(attempt.client_attempt_id);
    }
  }
}
function gradeDetails(attempt) {
  return {
    client_attempt_id: attempt.client_attempt_id,
    status: attempt.status,
    reason: attempt.reason,
    failure_code: attempt.failure_code || '',
    review_requested: !!attempt.review_requested
  };
}
function gradeAttemptIsVisible(attempt) {
  return App.sessionId === attempt.client_session_id && App.i === attempt.index
    && App.attemptDetails[App.i]?.client_attempt_id === attempt.client_attempt_id
    && App.phase === 'graded' && !!$('view-practice')?.classList.contains('active');
}
function gradePayload(attempt) {
  return {
    mode: attempt.assignment_id ? 'homework' : 'practice',
    assignment_id: attempt.official ? attempt.assignment_id : undefined,
    client_attempt_id: attempt.client_attempt_id, question_id: attempt.question_id,
    question: attempt.question_text, expected: attempt.expected_answer,
    aliases: attempt.aliases, instructions: attempt.instructions,
    user_answer: attempt.user_answer, strict: attempt.strict, meta: attempt.meta,
    coach_enabled: false
  };
}
function saveUpdatedGrade(attempt, correct) {
  const details = gradeDetails(attempt);
  const index = attempt.index;
  if (App.sessionId === attempt.client_session_id && App.attemptDetails[index]?.client_attempt_id === attempt.client_attempt_id) {
    App.resultsCorrect[index] = correct;
    App.attemptDetails[index] = details;
    App.correct = App.resultsCorrect.filter(value => value === true).length;
    saveAssignmentProgress();
    updateHeader();
  } else if (attempt.assignment_id) {
    const saved = AssignmentProgress.read(StorageScopeUserId, attempt.assignment_id, attempt.retry_mode);
    if (saved?.sessionId === attempt.client_session_id && saved.details?.[index]?.client_attempt_id === attempt.client_attempt_id) {
      saved.results[index] = correct;
      saved.details[index] = details;
      AssignmentProgress.save(StorageScopeUserId, attempt.assignment_id, attempt.retry_mode, saved);
    }
  }
  const history = safeReadJson(KEY_SESS, []);
  const record = history.find(row => row.sid === attempt.client_session_id);
  if (record?.meta?.[index]?.client_attempt_id === attempt.client_attempt_id) {
    record.results[index] = correct;
    Object.assign(record.meta[index], details);
    record.total = record.results.filter(value => typeof value === 'boolean').length;
    record.correct = record.results.filter(value => value === true).length;
    record.acc = record.total ? Math.round(100 * record.correct / record.total) : 0;
    setJsonSafe(KEY_SESS, history);
    syncSessionRecord(record);
  } else if (typeof correct === 'boolean' && !record && !attempt.assignment_id &&
      (App.sessionId !== attempt.client_session_id || App.phase === 'idle')) {
    // The page was closed before this drill reached Session Review. Keep its recovered ruling in history.
    const sid = 'recovered_' + attempt.client_attempt_id;
    const recovered = {
      sid, ts: Date.parse(attempt.created_at), total: 1, correct: Number(correct), acc: correct ? 100 : 0,
      dur: 0, buzz: [], items: [attempt.question_id], results: [correct],
      meta: [{...attempt.meta, ...details, activity_type:'practice', set_title:'Recovered practice answer',
        question_text:attempt.question_text, expected_answer:attempt.expected_answer, user_answer:attempt.user_answer,
        aliases:attempt.aliases, instructions:attempt.instructions}]
    };
    setJsonSafe(KEY_SESS, [recovered, ...history.filter(row => row.sid !== sid)].slice(0,200));
    syncSessionRecord(recovered);
  }
}
function rememberGradingSession(attempt) {
  // Assignment checkpoints already own homework. Save only the active solo drill for this sign-in round trip.
  if (attempt.assignment_id || !gradeAttemptIsVisible(attempt)) return;
  const state = {
    id: App.sessionId, index: App.i, items: App.order.map(index => App.pool[index]),
    results: App.resultsCorrect, answers: App.submittedAnswers, details: App.attemptDetails,
    buzz: App.sessionBuzzTimes, elapsed: performance.now() - App.startTs,
    mode: App.answerMode, setId: App.sessionSetId, title: App.sessionSetTitle,
    topic: App.sessionBowlTopic, attemptId: attempt.client_attempt_id
  };
  try { sessionStorage.setItem(scopedStorageKey('ihbb_grade_return'), JSON.stringify(state)); } catch { /* The pending answer is still in the review journal. */ }
}
function resumeGradingSession() {
  const key = scopedStorageKey('ihbb_grade_return');
  let saved;
  try {
    saved = JSON.parse(sessionStorage.getItem(key));
    sessionStorage.removeItem(key);
  } catch { return false; }
  const attempt = getPendingGradeAttempts().find(row => row.client_attempt_id === saved?.attemptId);
  if (!attempt || !saved?.items?.[saved.index] || saved.id !== attempt.client_session_id) return false;
  App.sessionId = saved.id; App.pool = saved.items; App.order = saved.items.map((_, index) => index);
  App.i = saved.index; App.curItem = App.pool[App.i]; App.phase = 'graded'; App.submitBusy = false;
  App.resultsCorrect = saved.results; App.submittedAnswers = saved.answers;
  App.attemptDetails = saved.details; App.sessionBuzzTimes = saved.buzz; App.correct = saved.results.filter(v => v === true).length;
  App.answerMode = saved.mode; App.sessionSetId = saved.setId; App.sessionSetTitle = saved.title;
  App.sessionBowlTopic = saved.topic; App.startTs = performance.now() - saved.elapsed;
  $('view-practice').dataset.answerMode = App.answerMode;
  renderPracticeBowlTopic(); navSet('nav-practice'); SHOW('view-practice');
  finishMark(null); void retryPendingGrade(attempt.client_attempt_id);
  return true;
}
function resolveSoloPendingGrade(id, correct) {
  const attempt = getPendingGradeAttempt(id);
  if (!attempt || attempt.official || attempt.assignment_id || typeof correct !== 'boolean') return;
  const reason = correct ? 'You accepted this answer in solo practice.' : 'You marked this answer missed in solo practice.';
  if ($('view-review')?.classList.contains('active')) $('review-resolution').textContent = reason;
  return applyGradeRuling(attempt, {correct, source:'self_review', reason});
}
function appendSoloRulingControls(panel, attempt) {
  if (attempt.assignment_id || attempt.official || attempt.status !== 'pending') return;
  const choices = document.createElement('details');
  choices.className = 'solo-ruling';
  const summary = document.createElement('summary');
  summary.textContent = 'Review this answer myself';
  choices.append(summary);
  for (const [label, correct] of [['Count as correct', true], ['Mark missed', false]]) {
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'btn ghost'; button.textContent = label;
    button.addEventListener('click', () => resolveSoloPendingGrade(attempt.client_attempt_id, correct));
    choices.append(button);
  }
  panel.append(choices);
}
function renderGradeVerdict(attempt, checking = false) {
  const status = $('status'), panel = $('answer');
  if (!panel || !status) return;
  const pending = attempt.status === 'pending';
  panel.dataset.status = checking ? 'checking' : attempt.status;
  status.textContent = checking ? 'Checking your answer…' : pending ? 'Pending review' : attempt.status === 'correct' ? 'Correct' : 'Incorrect';
  panel.replaceChildren();
  for (const [label, value] of [['Your answer', attempt.user_answer || '(No answer)'], ['Accepted answer', attempt.expected_answer]]) {
    const line = document.createElement('div'), heading = document.createElement('strong');
    line.className = 'ruling-answer-pair';
    heading.textContent = label + ': ';
    const text = document.createElement('span'); text.textContent = value;
    line.append(heading, text);
    panel.append(line);
  }
  const reason = document.createElement('p');
  reason.textContent = checking ? 'You can continue while this answer is checked.' : attempt.reason;
  panel.append(reason);
  const addButton = (label, callback) => {
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'btn ghost'; button.textContent = label;
    button.addEventListener('click', callback); panel.append(button);
  };
  if (checking) { appendSoloRulingControls(panel, attempt); return; }
  if (pending) {
    const notice = document.createElement('p');
    const saved = !unsavedGrades.has(gradeStoragePrefix() + attempt.client_attempt_id);
    notice.textContent = saved ? 'Saved for review. This answer is excluded from your score.' : 'Browser storage is full. Keep this page open to review your answer.';
    panel.append(notice);
    if (['AUTH_REQUIRED','AUTH_UNAVAILABLE'].includes(attempt.failure_code)) {
      const signIn = document.createElement('a');
      signIn.className = 'btn ghost';
      signIn.href = 'login.html?resume=grading' + (attempt.assignment_id ? '&assignment=' + encodeURIComponent(attempt.assignment_id) : '');
      signIn.textContent = 'Sign in and resume';
      signIn.addEventListener('click', () => rememberGradingSession(attempt));
      panel.append(signIn);
    }
    addButton('Retry grading', () => void retryPendingGrade(attempt.client_attempt_id));
    appendSoloRulingControls(panel, attempt);
  }
  if (attempt.official && attempt.status !== 'correct') {
    if (attempt.review_requested) {
      const note = document.createElement('p'); note.textContent = 'Included for teacher review when you submit this assignment.'; panel.append(note);
    } else addButton('Request teacher review', () => {
      clearTimeout(App.advanceTimer);
      attempt.review_requested = true;
      if (pending) saveGradeForReview(attempt);
      saveUpdatedGrade(attempt, pending ? null : false);
      renderGradeVerdict(attempt);
    });
  } else if (!attempt.assignment_id && attempt.status === 'incorrect') {
    addButton('Review ruling', () => {
      clearTimeout(App.advanceTimer);
      const confirm = document.createElement('button');
      confirm.className = 'btn ghost'; confirm.type = 'button';
      confirm.textContent = 'Count as correct in my practice score';
      confirm.onclick = () => {
        removeCorrectedPracticeMiss(attempt);
        applyGradeRuling(attempt, {correct: true, reason: 'You reviewed this answer and accepted it in practice.', source:'self_review'});
      };
      panel.lastElementChild.replaceWith(confirm);
    });
  }
}
function removeCorrectedPracticeMiss(attempt) {
  const srs = getSRS();
  if (srs[attempt.question_id]?.client_attempt_id === attempt.client_attempt_id) {
    delete srs[attempt.question_id]; setSRS(srs); syncWrongIdsDelete([attempt.question_id]);
  }
  setCoachLocal(getCoachLocal().filter(row => row.client_attempt_id !== attempt.client_attempt_id));
  removeCoachPending(attempt.client_attempt_id);
  queueCoachSync(async (sb, userId) => {
    const {error} = await sb.from(COACH_SYNC_TABLE).update({correct:true}).eq('user_id', userId).eq('client_attempt_id', attempt.client_attempt_id);
    if (error) throw error;
  });
}
function recordConfirmedMiss(attempt, result, item) {
  srsAddWrong(item, attempt);
  const quick = fallbackCoachForItem(item, false, result.reason, attempt.user_answer);
  const record = {
    client_attempt_id: attempt.client_attempt_id, client_session_id: attempt.client_session_id,
    assignment_id: attempt.assignment_id, question_id: item.id, question_text: item.question,
    expected_answer: item.answer, user_answer: attempt.user_answer, correct: false,
    reason: result.reason, coach: quick, category: item.meta?.category || '',
    era: item.meta?.era || '', source: item.meta?.source || '', focus_topic: quick.study_focus?.topic || '',
    mastered: false, mastered_at: null, created_at: attempt.created_at
  };
  upsertCoachLocal(record); syncCoachAttempt(record);
  if (gradeAttemptIsVisible(attempt)) {
    renderCoachCard(quick);
    const focus = quick.study_focus || {};
    CoachChat.recentIncorrect = {
      key: [focus.region, focus.era, focus.topic].filter(Boolean).join('|'),
      title: buildFocusTitle(focus) || 'Recent miss', region: focus.region || '',
      era: focus.era || '', topic: focus.topic || '', reason: quick.summary || result.reason,
      attemptId: attempt.client_attempt_id, ts: Date.now()
    };
    maybeAutoOpenCoachChat('miss');
  }
  if (result.source === 'self_review' || isExplicitNoAttemptAnswer(attempt.user_answer, {allowBlank: true})) return;
  const scope = StorageScopeUserId;
  void IHBBSecurity.requestGrade(window.supabaseClient, {
    ...gradePayload(attempt), coach_enabled: true, coach_only: true,
    coach_depth: 'full', correct: false, reason: result.reason
  }).then(data => {
    const current = getCoachLocal().find(row => row.client_attempt_id === attempt.client_attempt_id);
    if (scope !== StorageScopeUserId || !current || data.source === 'fallback' || !data.coach) return;
    current.coach = normalizeCoach(data.coach, item, false, result.reason);
    current.focus_topic = current.coach.study_focus?.topic || '';
    upsertCoachLocal(current); syncCoachAttempt(current);
    if (gradeAttemptIsVisible(attempt)) renderCoachCard(current.coach);
  }).catch(() => { /* The quick lesson is already saved. */ });
}
function applyGradeRuling(attempt, result) {
  const correct = typeof result.correct === 'boolean' ? result.correct : null;
  attempt.status = correct === null ? 'pending' : correct ? 'correct' : 'incorrect';
  attempt.failure_code = result.fallback_code || '';
  attempt.reason = correct === null ? IHBBSecurity.gradeRecovery(attempt.failure_code) : result.reason || (correct ? 'Answer accepted.' : 'The submitted answer differs from the answer key.');
  if (correct === null && attempt.official) attempt.review_requested = true;
  if (correct === null) saveGradeForReview(attempt);
  saveUpdatedGrade(attempt, correct);
  if (correct !== null) removePendingGrade(attempt.client_attempt_id);
  if (gradeAttemptIsVisible(attempt)) {
    renderGradeVerdict(attempt);
    if (correct !== null) {
      clearCoachCard();
      playFeedbackCue(correct ? 'correct' : 'wrong');
      speakOnce('Standard answer: ' + attempt.expected_answer, curVoice(), rate(), 1.0, 12000);
    }
    App.submitBusy = false;
    finishMark(correct);
  }
  const item = { id: attempt.question_id, question: attempt.question_text, answer: attempt.expected_answer, aliases: attempt.aliases, meta: attempt.meta };
  if (correct === false) recordConfirmedMiss(attempt, result, item);
  if (correct === true && attempt.notebook) srsMark(item.id, true);
  if ($('view-review')?.classList.contains('active')) { renderHistory(); renderWrongBank(); drawCharts(); }
  return {status: attempt.status, reason: attempt.reason};
}
function requestAttemptRuling(attempt) {
  const id = attempt.client_attempt_id;
  if (gradeRequests.has(id)) return gradeRequests.get(id);
  const scope = StorageScopeUserId;
  const task = (async () => {
    let result;
    try {
      result = await IHBBSecurity.requestGrade(window.supabaseClient, gradePayload(attempt));
      // Accept only an affirmative, definitive legacy fallback; a failed match is inconclusive.
      if (result.source === 'fallback' && result.correct === false && !result.status) result = {...result, correct: null};
    } catch (error) {
      result = {correct: null, fallback_code: error.code || 'PROVIDER_NETWORK'};
    }
    if (scope !== StorageScopeUserId || handedOffGrades.delete(id)) return {status:'pending', reason:'Awaiting review.'};
    // A private self-ruling or an earlier retry may have settled this exact attempt while the request was in flight.
    if (!getPendingGradeAttempt(id)) return {status:'resolved', reason:'The saved ruling is already recorded.'};
    return applyGradeRuling(attempt, result);
  })();
  gradeRequests.set(id, task);
  if (attempt.official) trackGradeReceipt(attempt.client_session_id, task);
  return task.finally(() => gradeRequests.delete(id));
}
async function retryPendingGrade(id) {
  const attempt = getPendingGradeAttempt(id);
  if (!attempt) return {status:'resolved', reason:'This saved answer has already been reviewed.'};
  if (gradeAttemptIsVisible(attempt)) renderGradeVerdict(attempt, true);
  return requestAttemptRuling(attempt);
}
async function submitAnswer(auto = false) {
  if (App.submitBusy || App.phase !== 'typing') return;
  App.submitBusy = true;
  if (!auto) playFeedbackCue('submit');
  if (App._cdIv) { clearInterval(App._cdIv); App._cdIv = null; }
  const item = App.curItem;
  const input = $('user-answer');
  const answer = input?.value || '';
  const entry = $('typing-row'); if (entry) entry.style.display = 'none';
  if (input) input.disabled = true;
  const submit = $('btn-submit-answer'); if (submit) submit.disabled = true;
  const timer = $('countdown'); if (timer) timer.textContent = '';
  const attempt = {
    client_attempt_id: 'att_' + uid(), client_session_id: App.sessionId, index: App.i,
    assignment_id: AssignmentSessionActive ? ASSIGNMENT_ID : '',
    retry_mode: AssignmentSessionActive ? ActiveAssignmentLaunch.retryMode : '',
    official: AssignmentSessionActive && ActiveAssignmentLaunch.retryMode === 'first',
    notebook: isWrongBankPracticeEnabled(), question_id: item.id,
    question_text: item.question, expected_answer: item.answer, user_answer: answer,
    aliases: item.aliases || [], instructions: item.instructions || item.answer_instructions || [], meta: item.meta || {},
    strict: !!Settings.strict, status: 'pending', reason:'Awaiting a ruling.', created_at: new Date().toISOString()
  };
  App.phase = 'graded';
  App.submittedAnswers[App.i] = answer;
  App.resultsCorrect[App.i] = null;
  App.sessionBuzzTimes[App.i] = App.buzzAt || 0;
  App.attemptDetails[App.i] = gradeDetails(attempt);
  saveGradeForReview(attempt);
  const local = IHBBAnswerJudge.judgeAnswer(answer, item.answer, attempt.aliases, attempt.instructions);
  if (typeof local.correct === 'boolean') {
    if (attempt.official) {
      // The server independently verifies homework. A receipt can be written while the student continues.
      trackGradeReceipt(attempt.client_session_id, IHBBSecurity.requestGrade(window.supabaseClient, gradePayload(attempt)));
    } else IHBBSecurity.recordGradeMetric(window.supabaseClient, gradePayload(attempt), local, 0);
    applyGradeRuling(attempt, local);
    return;
  }
  App.submitBusy = false;
  renderGradeVerdict(attempt, true);
  finishMark(null);
  await requestAttemptRuling(attempt);
}

// Hook up UI for manual submit (optional early submit)
$('btn-submit-answer')?.addEventListener('click', () => submitAnswer(false));

// Disable manual R/W when autoGrade is enabled
try {
  const __origMarkRight = markRight; const __origMarkWrong = markWrong;
  window.markRight = function () { if (App.autoGrade) return; return __origMarkRight(); };
  window.markWrong = function () { if (App.autoGrade) return; return __origMarkWrong(); };
} catch { }

/********************* Assignment Integration *********************/
// When opened with ?assignment=<id>, wait for init to apply the assignment payload
// (after the persisted library has loaded) and auto-start the practice session so the
// student goes straight to the buzz button.
(function assignmentHook() {
  const assignId = ASSIGNMENT_ID;
  if (!assignId) return;
  let activeAssignmentData = null;
  let launchStorageKey = null;

  void (async () => {
    const launch = await ASSIGNMENT_LAUNCH_READY;
    if (!launch || !launch.ok) return;
    activeAssignmentData = {
      title: launch.title,
      retryMode: launch.retryMode,
      originalQuestionCount: launch.originalQuestionCount
    };
    launchStorageKey = launch.storageKey;

    // Auto-start the session after a short delay (DOM needs to be ready)
    setTimeout(() => {
      ActiveAssignmentLaunch = launch;
      if (launch.retryMode === 'first' && $('user-answer')) $('user-answer').maxLength = 500;
      $('btn-save-assignment').hidden = false;
      const saved = AssignmentProgress.read(StorageScopeUserId, assignId, launch.retryMode);
      if (AssignmentProgress.matches(saved, launch.items)) {
        const resume = () => resumeAssignment(saved);
        const button = document.createElement('button'); button.className = 'btn pri';
        button.textContent = 'Continue assignment'; button.onclick = resume;
        $('view-setup')?.prepend(button);
        showAssignmentResumePrompt(saved, resume);
      } else {
        if (saved) toast('The assignment questions changed. Starting the updated assignment.');
        startSession();
      }
    }, 500);

    // Monitor for session end (review view becomes active) and submit score.
    // Session completion phase is "done" in this app.
    const checkDone = setInterval(() => {
      const reviewActive = document.getElementById('view-review')?.classList.contains('active');
      const sessionComplete = App.phase === 'done' || (App.phase === 'idle' && App.i >= App.order.length);
      if (AssignmentSessionActive && reviewActive && sessionComplete) {
        clearInterval(checkDone);
        submitAssignmentScore(assignId, launch.items.length);
      }
    }, 500);

  })();

  function showSubmissionStatus(message, retry) {
    const view = $('view-review');
    if (!view) return;
    view.querySelector('[data-submission-status]')?.remove();
    const box = document.createElement('div'); box.className = 'card';
    box.dataset.submissionStatus = 'true';
    const notice = document.createElement('p'); notice.setAttribute('role', 'status'); notice.textContent = message;
    const back = document.createElement('a'); back.href = 'student.html?tab=assignments';
    back.className = 'btn ghost'; back.textContent = 'Back to assignments';
    box.append(notice, back);
    if (retry) {
      const button = document.createElement('button'); button.className = 'btn pri'; button.textContent = 'Retry submission';
      button.onclick = () => { button.disabled = true; retry(); }; box.append(button);
    }
    view.prepend(box);
  }

  async function submitAssignmentScore(aId, total) {
    if (window._assignmentSubmitted) return;
    window._assignmentSubmitted = true;
    try {
      if (!window.supabaseClient) throw new Error('Not connected');
      const { data: { session } } = await window.supabaseClient.auth.getSession();
      if (!session) throw new Error('Please sign in again');
      const retryMode = String(activeAssignmentData?.retryMode || 'first').trim().toLowerCase();
      const itemIds = App.order.map(i => App.pool[i]?.id).filter(Boolean);
      const missedIds = itemIds.filter((id, index) => App.resultsCorrect[index] === false);
      const missedItems = App.order
        .map((poolIndex, index) => ({ item: App.pool[poolIndex], correct: App.resultsCorrect[index] }))
        .filter(row => row.item && row.correct === false)
        .map(row => ({
          id: row.item.id || '',
          question: row.item.question || '',
          answer: row.item.answer || '',
          aliases: row.item.aliases || [],
          meta: row.item.meta || {}
        }));
      const resultKey = assignmentResultStorageKey(aId, session.user.id);
      if (resultKey) {
        const previousResult = safeReadJson(resultKey, null);
        const previousMissed = Array.isArray(previousResult?.missedIds) ? previousResult.missedIds : [];
        const previousMissedItems = Array.isArray(previousResult?.missedItems) ? previousResult.missedItems : [];
        setJsonSafe(resultKey, {
          assignmentId: aId,
          title: activeAssignmentData?.title || 'Assignment',
          total: retryMode === 'first' ? total : (previousResult?.total || activeAssignmentData?.originalQuestionCount || total),
          correct: retryMode === 'first' ? (App.correct || 0) : (previousResult?.correct || 0),
          missedIds: retryMode === 'first' ? missedIds : previousMissed,
          missedItems: retryMode === 'first' ? missedItems : previousMissedItems,
          missedCount: retryMode === 'first' ? missedIds.length : previousMissed.length,
          retryMode,
          lastRetry: retryMode === 'first' ? null : {
            total,
            correct: App.correct || 0,
            remainingMissedIds: missedIds,
            savedAt: new Date().toISOString()
          },
          savedAt: new Date().toISOString()
        });
      }
      if (retryMode !== 'first') {
        AssignmentSessionActive = false;
        AssignmentProgress.remove(StorageScopeUserId, aId, retryMode);
        if (launchStorageKey) localStorage.removeItem(launchStorageKey);
        renderHistory();
        showSubmissionStatus('Practice retry saved. Your original homework score is preserved.');
        return;
      }
      await waitForGradeReceipts(App.sessionId);
      const attempts = App.order.map((poolIndex, index) => ({
        question_id: String(App.pool[poolIndex]?.id || ''),
        answer: String(App.submittedAnswers[index] || ''),
        client_attempt_id: App.attemptDetails?.[index]?.client_attempt_id || '',
        review_requested: App.resultsCorrect[index] === null || App.attemptDetails?.[index]?.review_requested === true,
        buzz_seconds: Number(App.sessionBuzzTimes[index]) > 0 ? Number(App.sessionBuzzTimes[index]) : null
      }));
      const { data: submission, error } = await window.supabaseClient.rpc('submit_assignment_attempts', {
        p_assignment_id: aId,
        p_attempts: attempts
      });
      if (error) throw error;
      if (!submission?.assignment_id) throw new Error('The server did not confirm the submission.');
      AssignmentSessionActive = false;
      AssignmentProgress.remove(StorageScopeUserId, aId, retryMode);
      if (launchStorageKey) localStorage.removeItem(launchStorageKey);
      handoffAssignmentGradesToTeacher(aId, App.sessionId);
      const history = safeReadJson(KEY_SESS, []);
      const record = history.find(row => row.sid === App.sessionId);
      if (record && AssignmentProgress.applyOfficialResults(record, submission, AssignmentProgress.officialAttempts(submission))) {
        App.resultsCorrect = record.results.slice();
        App.correct = record.correct;
        setJsonSafe(KEY_SESS, history);
        syncSessionRecord(record);
      }
      renderHistory();
      const reviews = Number(submission?.review_count) || 0;
      showSubmissionStatus(reviews ? `Homework submitted. Your teacher has ${reviews} answer${reviews === 1 ? '' : 's'} to review.` : 'Homework submitted. Your score is saved.');
    } catch (e) {
      console.error('Score submit error:', e);
      window._assignmentSubmitted = false;
      showSubmissionStatus('Homework has not been submitted. Your saved answers are ready to retry.', () => submitAssignmentScore(aId, total));
    }
  }
})();


async function generateQuestionsFromNotebook() {
  const focuses = buildCoachFocusSuggestions(CoachNotebook.records);
  const openFocuses = focuses.filter(f => f.unresolved > 0);
  if (!openFocuses.length) {
    toast('No open weak spots to generate questions for.');
    return;
  }
  
  const targetFocus = openFocuses[0]; // Take the most pressing weak spot
  toast(`Generating questions to target your weak spot in ${buildFocusTitle(targetFocus)}...`);
  
  const btn = $('btn-coach-generate-weak');
  const origText = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = 'Generating...'; }
  
  try {
    const success = await startGeneratedFocusDrill(targetFocus, {
      count: 5,
      creatorRole: 'student',
      createdFrom: 'notebook_auto_weak_spot',
      clearPending: true,
      startSession: false
    });
    if (success) {
      toast('Generated questions added to the library! They will appear with the "Generated" source tag.');
      navSet('nav-setup');
      SHOW('view-setup');
    }
  } catch (err) {
    console.error('Failed to generate weak spot questions:', err);
    toast('Failed to generate questions. Please try again later.');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = origText; }
  }
}
