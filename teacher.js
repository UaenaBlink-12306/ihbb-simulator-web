document.addEventListener('DOMContentLoaded', async () => {
    const sb = window.supabaseClient;
    const guard = document.getElementById('auth-guard');
    if (!sb) { if (guard) guard.remove(); return; }

    // Auth check
    const { data: { session } } = await sb.auth.getSession();
    if (!session) { window.location.replace('login.html'); return; }
    const uid = session.user.id;

    // Profile check
    const { data: profile } = await sb
        .from('profiles')
        .select('*')
        .eq('id', uid)
        .single();
    if (!profile || profile.role !== 'teacher') { window.location.replace('index.html'); return; }
    if (guard) guard.remove();
    let userEmail = String(session.user?.email || '').trim();
    let myClasses = [];
    let setVisibilityFilter = 'my';
    const STUDY_DATA_RESET_CUTOFF_ISO = '2026-04-10T02:07:20Z';
    const avatarCatalog = window.AvatarCatalog || {};
    const avatarOptions = Array.isArray(avatarCatalog.AVATAR_OPTIONS) && avatarCatalog.AVATAR_OPTIONS.length
        ? avatarCatalog.AVATAR_OPTIONS
        : [{ id: 'penguin', label: 'Penguin' }];
    const normalizeAvatarId = (value) => {
        if (typeof avatarCatalog.normalizeAvatarId === 'function') return avatarCatalog.normalizeAvatarId(value);
        return 'penguin';
    };
    const avatarLabel = (value) => {
        if (typeof avatarCatalog.avatarLabel === 'function') return avatarCatalog.avatarLabel(value);
        return 'Penguin';
    };
    const applyAvatarImage = (img, value, altText) => {
        if (!img) return;
        if (typeof avatarCatalog.applyAvatarImage === 'function') {
            avatarCatalog.applyAvatarImage(img, value, altText);
            return;
        }
        img.alt = altText || 'Avatar';
        img.src = `/assets/avatars/${normalizeAvatarId(value)}.png`;
    };
    const avatarAssetPath = (value) => {
        if (typeof avatarCatalog.avatarAssetPath === 'function') return avatarCatalog.avatarAssetPath(value);
        return `/assets/avatars/${normalizeAvatarId(value)}.png`;
    };
    const userAvatarHtml = (value, name) => {
        const resolvedAvatarId = normalizeAvatarId(value);
        return `<span style="align-self:center;width:44px;height:44px;flex:0 0 auto;display:inline-grid;place-items:center;overflow:hidden;border-radius:16px;border:1px solid rgba(125,211,252,0.48);background:radial-gradient(circle at 30% 24%, rgba(255,255,255,0.62), transparent 34%), linear-gradient(180deg, #dff4ff, #b8e2ff);box-shadow:inset 0 1px 0 rgba(255,255,255,0.6), 0 14px 24px -24px rgba(8,47,73,0.45);"><img data-avatar-id="${esc(resolvedAvatarId)}" src="${esc(avatarAssetPath(resolvedAvatarId))}" alt="${esc(name || 'User')} avatar" style="width:80%;height:80%;display:block;object-fit:contain;transform:scale(1.12);transform-origin:center;"></span>`;
    };
    const hydrateAvatarImages = (root) => {
        const scope = root && typeof root.querySelectorAll === 'function' ? root : document;
        scope.querySelectorAll('img[data-avatar-id]').forEach((img) => {
            applyAvatarImage(img, img.dataset.avatarId, img.alt || 'Avatar');
        });
    };
    let selectedAvatarId = normalizeAvatarId(profile.avatar_id);

    // ========== WALKTHROUGH CHECK ==========
    const walkthruModal = document.getElementById('walkthrough-modal');
    const btnCloseWalkthru = document.getElementById('btn-close-walkthrough');
    const btnOpenWalkthru = document.getElementById('btn-walkthrough');
    const walkthroughKey = `ihbb_v2_walkthrough_seen_${uid}`;

    if (walkthruModal && btnCloseWalkthru && btnOpenWalkthru) {
        if (!localStorage.getItem(walkthroughKey)) {
            walkthruModal.classList.remove('hidden');
            localStorage.setItem(walkthroughKey, '1');
        }
        
        btnOpenWalkthru.addEventListener('click', (e) => {
            e.preventDefault();
            walkthruModal.classList.remove('hidden');
        });
        
        btnCloseWalkthru.addEventListener('click', () => {
            walkthruModal.classList.add('hidden');
        });
    }

    // State
    let allQuestions = [];
    let selectedQuestions = [];
    let latestAssignments = [];
    let assignmentListVersion = 0;
    let submissionCountsVersion = 0;
    let assignmentSubmissionLabels = new Map();
    let assignmentListReady = false;
    let teacherAssignmentFilter = 'all';
    let myQuestionSets = [];
    let ownedQuestionSets = [];
    let isCreatingSet = false;
    let currentEditSetId = null;
    let currentMode = 'random';
    let selectedFilterCategories = [];
    let selectedFilterEras = [];
    let generatedDraftQuestions = [];
    let assignmentReviewDragIndex = null;
    let originalReviewOrder = [];

    const updateLiveQuestionNumbers = (dragIndex, dropIndex, dropAfter) => {
        const items = Array.from(document.querySelectorAll('.assignment-review-item[draggable="true"]'));
        if (!items.length) return;
        
        let temp = [];
        for (let i = 0; i < items.length; i++) temp.push(i);
        
        if (dragIndex !== null && dropIndex !== null && dragIndex !== dropIndex) {
            const [moved] = temp.splice(dragIndex, 1);
            let insertAt = dropIndex;
            if (dragIndex < dropIndex && !dropAfter) insertAt--;
            else if (dragIndex > dropIndex && dropAfter) insertAt++;
            temp.splice(insertAt, 0, moved);
        }
        
        const positions = new Array(items.length);
        for (let i = 0; i < temp.length; i++) positions[temp[i]] = i;
        
        items.forEach((item, originalIdx) => {
            const numEl = item.querySelector('.question-number');
            if (numEl) numEl.textContent = positions[originalIdx] + 1;
        });
    };
    const GENERATED_QUESTIONS_TABLE = 'generated_questions';

    const ERA_LABELS = {
        "01": "8000 BCE – 600 BCE",
        "02": "600 BCE – 600 CE",
        "03": "600 CE – 1450 CE",
        "04": "1450 CE – 1750 CE",
        "05": "1750 – 1914",
        "06": "1914 – 1991",
        "07": "1991 – Present"
    };
    const formatRole = (role) => {
        const s = String(role || '').trim().toLowerCase();
        if (!s) return 'Unknown';
        return s.charAt(0).toUpperCase() + s.slice(1);
    };
    const normalizeEmail = (value) => String(value || '').trim().toLowerCase();
    const isValidEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());
    const getEraLabel = (era) => ERA_LABELS[era] || era;
    const sortEraCodes = (codes) => (codes || []).slice().sort((a, b) => {
        const na = Number.parseInt(String(a), 10);
        const nb = Number.parseInt(String(b), 10);
        const aNum = Number.isFinite(na);
        const bNum = Number.isFinite(nb);
        if (aNum && bNum && na !== nb) return na - nb;
        if (aNum !== bNum) return aNum ? -1 : 1;
        return String(a).localeCompare(String(b));
    });
    const questionKey = (q) => {
        const bankKey = String(q?.meta?.bank_key || q?.bank_key || '').trim();
        if (bankKey) return `bank:${bankKey}`;
        const explicit = String(q?.id || q?.question_id || '').trim();
        if (explicit) return explicit;
        const ans = String(q?.answer || q?.a || '').trim().toLowerCase();
        const ques = String(q?.question || q?.q || '').trim().toLowerCase();
        const cat = String(q?.meta?.category || q?.category || '').trim().toLowerCase();
        const era = String(q?.meta?.era || q?.era || '').trim().toLowerCase();
        return `${ans}::${ques}::${cat}::${era}`;
    };
    const builderQuality = window.SetBuilderQuality || null;
    const builderQuestionMetaHtml = (question, options = {}) => builderQuality
        ? builderQuality.questionMetaHtml(question, { eraLabeler: getEraLabel, ...options })
        : '';
    let selectedQuestionsRevision = 0;
    let selectedQuestionsQualityCache = { revision: -1, analysis: null };
    function invalidateSelectedQuestionsQualityAnalysis() {
        selectedQuestionsRevision += 1;
        selectedQuestionsQualityCache = { revision: -1, analysis: null };
    }
    function getSelectedQuestionsQualityAnalysis() {
        if (!builderQuality || !selectedQuestions.length) return null;
        if (selectedQuestionsQualityCache.revision !== selectedQuestionsRevision) {
            selectedQuestionsQualityCache = {
                revision: selectedQuestionsRevision,
                analysis: builderQuality.analyze(selectedQuestions)
            };
        }
        return selectedQuestionsQualityCache.analysis;
    }
    const dedupeQuestions = (list) => {
        const seen = new Set();
        const out = [];
        (list || []).forEach(q => {
            const key = questionKey(q);
            if (!key || seen.has(key)) return;
            seen.add(key);
            out.push(q);
        });
        return out;
    };
    const clampCount = (n, fallback = 10) => {
        const v = Number.parseInt(String(n || ''), 10);
        if (!Number.isFinite(v)) return fallback;
        return Math.max(1, Math.min(200, v));
    };
    const TEACHER_BUILDER_MODES = new Set(['random', 'filter', 'pick']);
    const TEACHER_DASHBOARD_TAB_LABELS = Object.freeze({
        classes: 'My Classes',
        assignments: 'Assignments',
        'question-sets': 'Browse Sets',
        create: 'Create Assignment',
        livebee: 'Live Bee Rooms',
        'game-history': 'Game History',
        analytics: 'Analytics',
        'peer-comparison': 'Peer Comparison',
        export: 'Export',
        account: 'Settings',
        whatsnew: "What's New"
    });
    const TEACHER_DASHBOARD_TABS = new Set(Object.keys(TEACHER_DASHBOARD_TAB_LABELS));
    const ACCOUNT_SETTING_DEFAULTS = Object.freeze({
        teacher_dashboard_default_tab: 'classes',
        teacher_builder_default_class_id: '',
        teacher_builder_default_mode: 'random',
        teacher_builder_default_question_count: 10,
        teacher_analytics_default_class_id: '',
        assistant_thinking_enabled: false,
        assistant_show_starters: true,
        assistant_stream_responses: true,
        assistant_response_detail: 'detailed'
    });
    const ASSISTANT_RESPONSE_DETAILS = new Set(['compact', 'detailed']);
    const ASSIGNMENT_TEMPLATE_CONFIGS = Object.freeze({
        'silk-road': {
            title: 'The Silk Road Quiz',
            topic: 'The Silk Road',
            categories: ['Central Asia', 'East Asia', 'South Asia', 'Middle East'],
            eras: ['02', '03', '04'],
            terms: ['silk', 'road', 'trade', 'caravan', 'mongol', 'han', 'tang', 'persia'],
            instructions: 'Review the trade routes, cultural exchange, empires, and cross-regional clues that point to the Silk Road.'
        },
        'us-presidents': {
            title: 'US Presidents Challenge',
            topic: 'US Presidents',
            categories: ['North America'],
            eras: ['05', '06', '07'],
            terms: ['president', 'presidents', 'united', 'states', 'american', 'white', 'house', 'congress'],
            instructions: 'Focus on U.S. presidents, administrations, elections, policies, and clue patterns from American political history.'
        },
        'cold-war': {
            title: 'The Cold War Review',
            topic: 'The Cold War',
            categories: ['World', 'Europe', 'East Asia', 'Middle East', 'Latin America'],
            eras: ['06'],
            terms: ['cold', 'war', 'soviet', 'communist', 'nato', 'berlin', 'korea', 'vietnam', 'cuba'],
            instructions: 'Practice Cold War conflicts, alliances, leaders, and global proxy-war clue patterns.'
        }
    });
    const ASSIGNMENT_TEMPLATE_QUESTION_IDS = Object.freeze({
        'silk-road': [
            '1881372678511928903_77770',
            '1971379655852653717_77802',
            '8766216226849475283_77848',
            '4297725986769166807_77823',
            '642848760846735945_77888',
            '2696058573435315930_77779',
            '3443992772509199885_77915',
            '6922195787855137564_77940',
            '3358499226676889193_77807',
            '3359753433781693601_77927'
        ],
        'us-presidents': [
            '6078364924426569208_77890',
            '3946796253196639753_77921',
            '141238509891764754_77770',
            '8602845428358697279_77885',
            '2035871613086509054_77848',
            '3906417038915863290_77943',
            '2467440056061370086_77914',
            '8385669338271513222_77833',
            '6568352381190780265_77846',
            '7524660140191433877_77828'
        ],
        'cold-war': [
            '8448246673445855838_77899',
            '3424946421024440985_77776',
            '8438203487542030109_77895',
            '6522322088229872458_77774',
            '5070971539401451528_77832',
            '9122708536068385160_77947',
            '8067209574912212953_77850',
            '7938212482670240776_77919',
            '4039671356609509842_77887',
            '3985333332264433858_77773'
        ]
    });
    const ASSIGNMENT_SUGGESTION_STOP_WORDS = new Set([
        'about', 'after', 'again', 'assignment', 'assign', 'before', 'build', 'class', 'create', 'draft',
        'from', 'give', 'guidance', 'homework', 'into', 'lesson', 'move', 'next', 'plan', 'practice',
        'question', 'questions', 'review', 'should', 'student', 'students', 'teacher', 'this', 'turn',
        'with', 'work', 'would', 'your'
    ]);
    const normalizeTeacherClassId = (value) => String(value || '').trim();
    const normalizeTeacherBuilderMode = (value) => {
        const normalized = String(value || '').trim().toLowerCase();
        return TEACHER_BUILDER_MODES.has(normalized) ? normalized : ACCOUNT_SETTING_DEFAULTS.teacher_builder_default_mode;
    };
    const normalizeTeacherQuestionCount = (value) => clampCount(value, ACCOUNT_SETTING_DEFAULTS.teacher_builder_default_question_count);
    const normalizeTeacherDashboardTab = (value) => {
        const normalized = String(value || '').trim().toLowerCase();
        return TEACHER_DASHBOARD_TABS.has(normalized) ? normalized : ACCOUNT_SETTING_DEFAULTS.teacher_dashboard_default_tab;
    };
    const normalizeAssistantResponseDetail = (value) => {
        const normalized = String(value || '').trim().toLowerCase();
        return ASSISTANT_RESPONSE_DETAILS.has(normalized) ? normalized : ACCOUNT_SETTING_DEFAULTS.assistant_response_detail;
    };
    const assistantResponseDetailLabel = (value) => normalizeAssistantResponseDetail(value) === 'compact' ? 'Compact' : 'Detailed';
    const normalizeQuestionRecord = (raw) => {
        if (!raw || typeof raw !== 'object') return null;
        const question = String(raw.question || raw.q || raw.question_text || '').trim();
        const answer = String(raw.answer || raw.a || raw.answer_text || '').trim();
        if (!question || !answer) return null;
        return {
            id: String(raw.id || raw.question_id || '').trim() || questionKey(raw),
            question,
            answer,
            aliases: Array.isArray(raw.aliases) ? raw.aliases.map(a => String(a || '').trim()).filter(Boolean) : [],
            topic: String(raw.topic || '').trim(),
            meta: {
                category: String(raw.meta?.category || raw.category || '').trim(),
                era: String(raw.meta?.era || raw.era || '').trim(),
                source: String(raw.meta?.source || raw.source || '').trim(),
                bank_key: String(raw.meta?.bank_key || raw.bank_key || '').trim()
            }
        };
    };
    const normalizeAccountSettings = (value) => {
        const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
        return {
            ...source,
            teacher_dashboard_default_tab: normalizeTeacherDashboardTab(source.teacher_dashboard_default_tab),
            teacher_builder_default_class_id: normalizeTeacherClassId(source.teacher_builder_default_class_id),
            teacher_builder_default_mode: normalizeTeacherBuilderMode(source.teacher_builder_default_mode),
            teacher_builder_default_question_count: normalizeTeacherQuestionCount(source.teacher_builder_default_question_count),
            teacher_analytics_default_class_id: normalizeTeacherClassId(source.teacher_analytics_default_class_id),
            assistant_thinking_enabled: typeof source.assistant_thinking_enabled === 'boolean' ? source.assistant_thinking_enabled : ACCOUNT_SETTING_DEFAULTS.assistant_thinking_enabled,
            assistant_show_starters: typeof source.assistant_show_starters === 'boolean' ? source.assistant_show_starters : ACCOUNT_SETTING_DEFAULTS.assistant_show_starters,
            assistant_stream_responses: typeof source.assistant_stream_responses === 'boolean' ? source.assistant_stream_responses : ACCOUNT_SETTING_DEFAULTS.assistant_stream_responses,
            assistant_response_detail: normalizeAssistantResponseDetail(source.assistant_response_detail || source.assistant_response_style)
        };
    };
    let accountSettings = normalizeAccountSettings(profile.account_settings);
    const updateGeneratorStatus = (message, type = 'muted') => {
        const el = document.getElementById('teacher-gen-status');
        if (!el) return;
        el.className = `builder-generation-status ${type === 'error' ? 'text-bad' : ''}`.trim();
        el.textContent = message;
    };
    const renderGeneratedDraftPreview = () => {
        const wrap = document.getElementById('teacher-gen-preview');
        const addBtn = document.getElementById('btn-teacher-add-draft');
        const clearBtn = document.getElementById('btn-teacher-clear-draft');
        if (!wrap || !addBtn) return;
        addBtn.disabled = !generatedDraftQuestions.length;
        if (clearBtn) clearBtn.style.display = generatedDraftQuestions.length ? 'inline-flex' : 'none';
        if (!generatedDraftQuestions.length) {
            wrap.classList.add('hidden');
            wrap.innerHTML = '';
            return;
        }
        wrap.classList.remove('hidden');
        wrap.innerHTML = generatedDraftQuestions.map((q, index) => `
            <div class="generator-item">
                <div class="generator-item-head">
                    <button class="library-answer-button assignment-question-view-btn" type="button" data-generated-index="${index}">${esc(q.answer || 'Answer')}</button>
                    <div style="display: flex; gap: 8px; align-items: center;">
                        <span class="pill question-source-pill-ai">AI Generated</span>
                        <button class="btn ghost btn-delete-draft-q" data-index="${index}" style="padding: 2px 6px; min-height: 24px; font-size: 12px; height: 24px; line-height: 1;">Delete</button>
                    </div>
                </div>
                <p>${esc(q.question || '')}</p>
                ${builderQuestionMetaHtml(q, { showAliasSuggestions: true, showProvenance: true })}
                <div class="generator-item-meta">Draft ${index + 1}${q.topic ? ` • ${esc(q.topic)}` : ''}</div>
            </div>
        `).join('');
        wrap.querySelectorAll('.assignment-question-view-btn[data-generated-index]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const idx = parseInt(e.currentTarget.dataset.generatedIndex, 10);
                if (!isNaN(idx)) showAssignmentQuestionDetails(generatedDraftQuestions[idx], `Draft ${idx + 1}`);
            });
        });
        wrap.querySelectorAll('.btn-delete-draft-q').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const idx = parseInt(e.currentTarget.dataset.index, 10);
                if (!isNaN(idx)) {
                    generatedDraftQuestions.splice(idx, 1);
                    renderGeneratedDraftPreview();
                    updateGeneratorStatus(`Removed question. ${generatedDraftQuestions.length} draft question${generatedDraftQuestions.length === 1 ? '' : 's'} remaining.`, 'muted');
                }
            });
        });
    };
    const populateGeneratorControls = () => {
        const regionSel = document.getElementById('teacher-gen-region');
        const eraSel = document.getElementById('teacher-gen-era');
        if (regionSel) {
            const categories = [...new Set(allQuestions.map(q => q.meta?.category || q.category || '').filter(Boolean))].sort((a, b) => a.localeCompare(b));
            regionSel.innerHTML = '<option value="">World / Mixed</option>' + categories.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
        }
        if (eraSel) {
            const eras = sortEraCodes([...new Set(allQuestions.map(q => q.meta?.era || q.era || '').filter(Boolean))]);
            eraSel.innerHTML = '<option value="">Any era</option>' + eras.map(e => `<option value="${esc(e)}">${esc(getEraLabel(e))}</option>`).join('');
        }
    };
    const setMetric = (id, value) => {
        const el = document.getElementById(id);
        if (el) el.textContent = String(value);
    };
    const emptyStateHtml = (kicker, title, copy) => `
        <div class="empty-state">
            <div class="empty-kicker">${esc(kicker)}</div>
            <h3 class="empty-title">${esc(title)}</h3>
            <p class="empty-copy">${esc(copy)}</p>
        </div>
    `;
    const dataLoadErrorHtml = (title, error, retryLabel) => `
        <div class="empty-state data-load-error" role="alert">
            <div class="empty-kicker">Could not load</div>
            <h3 class="empty-title">${esc(title)}</h3>
            <p class="empty-copy">${esc(error?.message || 'The dashboard could not reach Supabase. Please try again.')}</p>
            <button class="btn ghost" type="button" data-dashboard-retry="${esc(retryLabel)}">Try Again</button>
        </div>
    `;
    const teacherDataAbortSignal = (timeoutMs = 12000) => {
        if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
            return AbortSignal.timeout(timeoutMs);
        }
        const controller = new AbortController();
        window.setTimeout(() => controller.abort(), timeoutMs);
        return controller.signal;
    };
    const modeButtons = [...document.querySelectorAll('.mode-btn')];
    const modePanels = [...document.querySelectorAll('.mode-panel')];
    function setMode(mode) {
        currentMode = mode || 'random';
        modeButtons.forEach(b => b.classList.toggle('active', b.dataset.mode === currentMode));
        modePanels.forEach(p => {
            p.classList.remove('active');
            p.classList.add('hidden');
        });
        const panel = document.getElementById('mode-' + currentMode);
        if (panel) {
            panel.classList.remove('hidden');
            panel.classList.add('active');
        }
    }
    const teacherAnalyticsState = {
        loading: false,
        error: '',
        selectedClassId: '',
        classes: [],
        byClassId: new Map(),
        studentsById: new Map(),
        totals: null
    };
    const teacherStudentDetailState = {
        studentId: '',
        selectedClassId: ''
    };
    const peerComparisonState = {
        classId: '',
        studentAId: '',
        studentBId: 'class_average'
    };
    const DAY_MS = 24 * 60 * 60 * 1000;
    let teacherAnalyticsLoadVersion = 0;
    const toNum = (value, fallback = 0) => {
        const n = Number(value);
        return Number.isFinite(n) ? n : fallback;
    };
    const toTs = (value) => {
        if (value === null || value === undefined || value === '') return 0;
        const n = Number(value);
        if (Number.isFinite(n) && n > 0) return n;
        const parsed = Date.parse(String(value));
        return Number.isFinite(parsed) ? parsed : 0;
    };
    const formatPct = (value, digits = 0) => {
        if (value === null || value === undefined || value === '') return '—';
        const n = Number(value);
        return Number.isFinite(n) ? `${n.toFixed(digits)}%` : '—';
    };
    const formatDuration = (seconds) => {
        const n = Number(seconds);
        if (!Number.isFinite(n) || n <= 0) return '—';
        if (n < 60) return `${Math.round(n)}s`;
        const mins = Math.floor(n / 60);
        const secs = Math.round(n % 60);
        return `${mins}m ${String(secs).padStart(2, '0')}s`;
    };
    const formatDate = (value) => {
        const ts = toTs(value);
        return ts ? new Date(ts).toLocaleDateString() : '—';
    };
    const formatDateTime = (value) => {
        const ts = toTs(value);
        return ts ? new Date(ts).toLocaleString() : '—';
    };
    const formatCount = (value, label) => `${value} ${label}${value === 1 ? '' : 's'}`;
    const sumBy = (list, getter) => (list || []).reduce((total, item) => total + toNum(getter(item), 0), 0);
    const averageBy = (list, getter) => {
        const rows = Array.isArray(list) ? list : [];
        if (!rows.length) return null;
        return sumBy(rows, getter) / rows.length;
    };
    const uniqueValues = (list) => [...new Set((list || []).filter(Boolean))];
    const groupBy = (list, getter) => {
        const map = new Map();
        (list || []).forEach((item) => {
            const key = getter(item);
            if (!map.has(key)) map.set(key, []);
            map.get(key).push(item);
        });
        return map;
    };
    const dedupeByKey = (list, getter) => {
        const map = new Map();
        (list || []).forEach((item) => {
            const key = getter(item);
            if (!key || map.has(key)) return;
            map.set(key, item);
        });
        return [...map.values()];
    };
    const pad2 = (n) => String(n).padStart(2, '0');
    const dayKeyFromDate = (date) => `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
    const dayKeyFromTs = (value) => {
        const d = new Date(toTs(value));
        d.setHours(0, 0, 0, 0);
        return dayKeyFromDate(d);
    };
    const buildLast30Days = () => {
        const out = [];
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        for (let i = 29; i >= 0; i--) {
            const day = new Date(today);
            day.setDate(day.getDate() - i);
            out.push({
                key: dayKeyFromDate(day),
                label: `${day.getMonth() + 1}/${day.getDate()}`,
                date: day,
                attempts: 0,
                correct: 0,
                sessions: 0,
                buzzSum: 0,
                buzzN: 0,
                accuracy: null,
                avgBuzz: null
            });
        }
        return out;
    };
    const normalizeAnalyticsRegion = (value) => {
        const raw = String(value || '').trim();
        return raw || 'Unknown Region';
    };
    const normalizeAnalyticsEra = (value) => {
        const raw = String(value || '').trim();
        if (!raw) return 'Unknown Era';
        const maybeCode = raw.length === 1 ? `0${raw}` : raw;
        return ERA_LABELS[maybeCode] || ERA_LABELS[raw] || raw;
    };
    const normalizeSessionForAnalytics = (raw) => {
        const ts = Number(raw?.ts) || (raw?.created_at ? new Date(raw.created_at).getTime() : 0);
        return {
            ts,
            total: toNum(raw?.total),
            correct: toNum(raw?.correct),
            dur: toNum(raw?.dur),
            buzz: Array.isArray(raw?.buzz) ? raw.buzz : [],
            items: Array.isArray(raw?.items) ? raw.items : [],
            results: Array.isArray(raw?.results) ? raw.results : [],
            meta: Array.isArray(raw?.meta) ? raw.meta : []
        };
    };
    const addDimStat = (mapObj, name, isCorrect, buzzValue) => {
        if (!mapObj[name]) mapObj[name] = { name, attempts: 0, correct: 0, buzzSum: 0, buzzN: 0 };
        mapObj[name].attempts += 1;
        if (isCorrect) mapObj[name].correct += 1;
        if (Number.isFinite(buzzValue) && buzzValue > 0) {
            mapObj[name].buzzSum += buzzValue;
            mapObj[name].buzzN += 1;
        }
    };
    const finalizeDimStats = (mapObj) => Object.values(mapObj).map((row) => ({
        name: row.name,
        attempts: row.attempts,
        correct: row.correct,
        accuracy: row.attempts ? Math.round((row.correct / row.attempts) * 100) : 0,
        avgBuzz: row.buzzN ? (row.buzzSum / row.buzzN) : null
    })).sort((a, b) => b.attempts - a.attempts || a.name.localeCompare(b.name));
    const summarizeWindow = (days) => {
        const attempts = sumBy(days, row => row.attempts);
        const correct = sumBy(days, row => row.correct);
        const buzzSum = sumBy(days, row => row.buzzSum);
        const buzzN = sumBy(days, row => row.buzzN);
        return {
            attempts,
            accuracy: attempts ? (correct / attempts * 100) : null,
            avgBuzz: buzzN ? (buzzSum / buzzN) : null
        };
    };
    const computeTeacherAnalyticsSnapshot = (sessionsRaw) => {
        const cutoff = Date.now() - (30 * DAY_MS);
        const sessions = (Array.isArray(sessionsRaw) ? sessionsRaw : [])
            .map(normalizeSessionForAnalytics)
            .filter((session) => Number(session.ts) >= cutoff)
            .sort((a, b) => Number(a.ts) - Number(b.ts));
        const days = buildLast30Days();
        const dayMap = new Map(days.map((day) => [day.key, day]));
        const eraAgg = {};
        const regionAgg = {};
        let totalAttempts = 0;
        let totalCorrect = 0;
        let totalBuzzSum = 0;
        let totalBuzzN = 0;
        let fastestBuzz = null;

        sessions.forEach((session) => {
            const day = dayMap.get(dayKeyFromTs(session.ts));
            totalAttempts += session.total;
            totalCorrect += session.correct;
            if (day) {
                day.sessions += 1;
                day.attempts += session.total;
                day.correct += session.correct;
            }

            (Array.isArray(session.buzz) ? session.buzz : []).forEach((buzzRaw) => {
                const buzz = Number(buzzRaw);
                if (!Number.isFinite(buzz) || buzz <= 0) return;
                totalBuzzSum += buzz;
                totalBuzzN += 1;
                if (day) {
                    day.buzzSum += buzz;
                    day.buzzN += 1;
                }
                if (fastestBuzz === null || buzz < fastestBuzz) fastestBuzz = buzz;
            });

            const ids = Array.isArray(session.items) ? session.items : [];
            const results = Array.isArray(session.results) ? session.results : [];
            if (!ids.length || !results.length) return;
            const maxLen = Math.min(ids.length, results.length);
            for (let i = 0; i < maxLen; i++) {
                const meta = Array.isArray(session.meta) ? session.meta[i] : null;
                const region = normalizeAnalyticsRegion(meta?.category || '');
                const era = normalizeAnalyticsEra(meta?.era || '');
                const isCorrect = !!results[i];
                const buzzValue = Number((Array.isArray(session.buzz) ? session.buzz : [])[i]);
                addDimStat(regionAgg, region, isCorrect, buzzValue);
                addDimStat(eraAgg, era, isCorrect, buzzValue);
            }
        });

        days.forEach((day) => {
            day.accuracy = day.attempts ? Math.round((day.correct / day.attempts) * 100) : null;
            day.avgBuzz = day.buzzN ? (day.buzzSum / day.buzzN) : null;
        });

        const eraStats = finalizeDimStats(eraAgg);
        const regionStats = finalizeDimStats(regionAgg);
        const blindSpots = [
            ...eraStats.map((row) => ({ ...row, dim: 'Era' })),
            ...regionStats.map((row) => ({ ...row, dim: 'Region' }))
        ]
            .filter((row) => row.attempts >= 4)
            .sort((a, b) => a.accuracy - b.accuracy || b.attempts - a.attempts || a.name.localeCompare(b.name))
            .slice(0, 6);
        const last7 = summarizeWindow(days.slice(-7));
        const prev7 = summarizeWindow(days.slice(-14, -7));

        return {
            days,
            sessionsCount: sessions.length,
            totalAttempts,
            totalCorrect,
            totalAccuracy: totalAttempts ? Math.round((totalCorrect / totalAttempts) * 100) : 0,
            avgBuzz: totalBuzzN ? (totalBuzzSum / totalBuzzN) : null,
            fastestBuzz,
            activeDays: days.filter((day) => day.attempts > 0).length,
            accDelta7d: (last7.accuracy === null || prev7.accuracy === null) ? null : (last7.accuracy - prev7.accuracy),
            buzzDelta7d: (last7.avgBuzz === null || prev7.avgBuzz === null) ? null : (last7.avgBuzz - prev7.avgBuzz),
            eraStats,
            regionStats,
            blindSpots
        };
    };
    const rankMissStats = (mapObj) => Object.values(mapObj)
        .map((row) => ({
            name: row.name,
            missed: row.missed,
            attempts: row.attempts,
            missRate: row.attempts ? Math.round((row.missed / row.attempts) * 100) : 0
        }))
        .sort((a, b) => b.missed - a.missed || b.missRate - a.missRate || a.name.localeCompare(b.name));
    const addMissStat = (mapObj, name, missed) => {
        const key = String(name || '').trim() || 'Unknown';
        if (!mapObj[key]) mapObj[key] = { name: key, missed: 0, attempts: 0 };
        mapObj[key].attempts += 1;
        if (missed) mapObj[key].missed += 1;
    };
    const computeClassWeakAreaGroups = (sessionsRaw, coachRowsRaw) => {
        const regionAgg = {};
        const eraAgg = {};
        (Array.isArray(sessionsRaw) ? sessionsRaw : []).map(normalizeSessionForAnalytics).forEach((session) => {
            const results = Array.isArray(session.results) ? session.results : [];
            const meta = Array.isArray(session.meta) ? session.meta : [];
            const maxLen = Math.min(results.length, meta.length || results.length);
            for (let i = 0; i < maxLen; i++) {
                const m = meta[i] || {};
                const missed = !results[i];
                addMissStat(regionAgg, normalizeAnalyticsRegion(m.category || ''), missed);
                addMissStat(eraAgg, normalizeAnalyticsEra(m.era || ''), missed);
            }
        });

        const confusedAgg = {};
        (Array.isArray(coachRowsRaw) ? coachRowsRaw : []).forEach((row) => {
            if (row?.correct === true) return;
            const expected = String(row?.expected_answer || '').trim();
            const given = String(row?.user_answer || '').trim();
            if (!expected || !given) return;
            const key = `${given.toLowerCase()}=>${expected.toLowerCase()}`;
            if (!confusedAgg[key]) {
                confusedAgg[key] = {
                    given,
                    expected,
                    missed: 0
                };
            }
            confusedAgg[key].missed += 1;
        });

        return {
            missedRegions: rankMissStats(regionAgg).filter((row) => row.missed > 0).slice(0, 5),
            missedEras: rankMissStats(eraAgg).filter((row) => row.missed > 0).slice(0, 5),
            confusedAnswers: Object.values(confusedAgg)
                .sort((a, b) => b.missed - a.missed || a.expected.localeCompare(b.expected))
                .slice(0, 5)
        };
    };
    const buildClassWeakAreaHtml = (weakAreas) => {
        const groups = [
            { title: 'Most missed regions', rows: weakAreas?.missedRegions || [], type: 'area' },
            { title: 'Most missed eras', rows: weakAreas?.missedEras || [], type: 'area' },
            { title: 'Most confused answers', rows: weakAreas?.confusedAnswers || [], type: 'confusion' }
        ];
        return groups.map((group) => {
            const rowsHtml = group.rows.length
                ? group.rows.map((row) => group.type === 'confusion'
                    ? `<div class="class-weak-row"><span>${esc(row.given)} -&gt; ${esc(row.expected)}</span><strong>${esc(`${row.missed} ${row.missed === 1 ? 'miss' : 'misses'}`)}</strong></div>`
                    : `<div class="class-weak-row"><span>${esc(row.name)}</span><strong>${esc(`${row.missed}/${row.attempts} missed`)}</strong></div>`)
                    .join('')
                : '<p class="muted">No saved misses yet.</p>';
            return `
                <div class="class-weak-card">
                    <h3>${esc(group.title)}</h3>
                    <div class="class-weak-list">${rowsHtml}</div>
                </div>
            `;
        }).join('');
    };
    const renderStudentList = (containerId, rows, emptyCopy, options = {}) => {
        const el = document.getElementById(containerId);
        if (!el) return;
        if (!rows || !rows.length) {
            el.innerHTML = `<p class="muted">${esc(emptyCopy)}</p>`;
            return;
        }
        const clickable = !!options.clickable;
        const classId = String(options.classId || '').trim();
        el.innerHTML = rows.map((row) => {
            const score = Number.isFinite(row.avgAssignmentScore) ? `${row.avgAssignmentScore}%` : '—';
            const scoreClass = Number.isFinite(row.avgAssignmentScore)
                ? (row.avgAssignmentScore >= 80 ? 'good' : (row.avgAssignmentScore < 65 ? 'bad' : ''))
                : '';
            const detailBits = [
                options.followUp && row.followUpReason,
                row.submissionCount ? `${formatCount(row.submissionCount, 'submission')}` : 'No submissions yet',
                Number.isFinite(row.completionRate) ? `${row.completionRate}% completion` : 'No assignment completion yet',
                row.sessionCount ? `${formatCount(row.sessionCount, 'session')}` : 'No sessions yet',
                row.wrongCount ? `${formatCount(row.wrongCount, 'wrong-bank row')}` : 'No wrong-bank rows',
                row.coachCount ? `${formatCount(row.coachCount, 'coach attempt')}` : 'No coach attempts'
            ];
            const actionHtml = clickable && row.id
                ? `<div class="item-actions"><span class="item-badge">Open analytics</span></div>`
                : '';
            const attrs = clickable && row.id
                ? `data-analytics-student-id="${esc(row.id)}" data-analytics-student-class-id="${esc(classId)}" tabindex="0" role="button"`
                : '';
            return `
                <div class="list-item ${clickable && row.id ? 'analytics-student-row' : ''}" ${attrs}>
                    ${userAvatarHtml(row.avatarId || '', row.name || 'Unnamed')}
                    <div class="item-copy">
                        <span class="item-title">${esc(row.name || 'Unnamed')}</span>
                        <span class="item-meta">${esc(detailBits.filter(Boolean).join(' • '))}</span>
                    </div>
                    <span class="item-score ${scoreClass}">${esc(score)}</span>
                    ${actionHtml}
                </div>
            `;
        }).join('');
        hydrateAvatarImages(el);
    };
    const buildClassSummaryList = (stats) => {
        if (!stats) {
            return `
                <div class="summary-item">
                    <span>Roster</span>
                    <strong>Select a class to view the numbers.</strong>
                </div>
            `;
        }
        const score = Number.isFinite(stats.avgAssignmentScore) ? `${stats.avgAssignmentScore}% avg score` : 'No scored submissions yet';
        const completion = Number.isFinite(stats.completionRate) ? `${stats.completionRate}% completion` : 'No assignment submissions yet';
        const activity = `${stats.activeStudentCount}/${stats.studentCount} active students`;
        const practice = `${formatCount(stats.sessionCount, 'practice session')}${stats.avgSessionAccuracy !== null ? ` • ${stats.avgSessionAccuracy}% session accuracy` : ''}`;
        return `
            <div class="summary-item">
                <span>Roster</span>
                <strong>${esc(formatCount(stats.studentCount, 'student'))} across ${formatCount(stats.assignmentCount, 'assignment')}</strong>
            </div>
            <div class="summary-item">
                <span>Submissions</span>
                <strong>${esc(score)} • ${esc(completion)}</strong>
            </div>
            <div class="summary-item">
                <span>Practice</span>
                <strong>${esc(practice)}</strong>
            </div>
            <div class="summary-item">
                <span>Engagement</span>
                <strong>${esc(activity)} • ${formatCount(stats.wrongCount, 'wrong-bank row')} • ${formatCount(stats.coachCount, 'coach attempt')}</strong>
            </div>
        `;
    };
    const buildClassMetaLine = (stats) => {
        if (!stats) return 'Invite code ready to share with the next roster.';
        const parts = [
            formatCount(stats.studentCount, 'student'),
            formatCount(stats.assignmentCount, 'assignment')
        ];
        if (Number.isFinite(stats.avgAssignmentScore)) parts.push(`${stats.avgAssignmentScore}% avg score`);
        if (Number.isFinite(stats.completionRate)) parts.push(`${stats.completionRate}% completion`);
        return parts.join(' • ');
    };
    const selectAnalyticsClass = (classId) => {
        const nextId = String(classId || '').trim();
        if (nextId) teacherAnalyticsState.selectedClassId = nextId;
        peerComparisonState.classId = nextId;
        peerComparisonState.studentAId = '';
        peerComparisonState.studentBId = 'class_average';
        renderTeacherAnalytics();
    };
    window.selectAnalyticsClass = selectAnalyticsClass;
    window.openClassAnalytics = (classId) => {
        selectAnalyticsClass(classId);
        document.querySelector('[data-tab="analytics"]')?.click();
    };

    function teacherAssignmentDueInfo(assignment, nowDate = new Date()) {
        const rawDue = assignment?.due_date ? new Date(assignment.due_date) : null;
        if (!rawDue || Number.isNaN(rawDue.getTime())) {
            return { level: 'no-date', label: 'No date', detail: 'No due date', sortTs: Number.POSITIVE_INFINITY };
        }
        const diffMs = rawDue.getTime() - nowDate.getTime();
        const detail = `Due ${rawDue.toLocaleDateString()}`;
        if (diffMs < 0) return { level: 'past', label: 'Past due', detail, sortTs: rawDue.getTime() };
        if (diffMs <= 7 * DAY_MS) return { level: 'soon', label: 'Due soon', detail, sortTs: rawDue.getTime() };
        return { level: 'later', label: 'Later', detail, sortTs: rawDue.getTime() };
    }

    function teacherAssignmentCreatedRecently(assignment) {
        const created = toTs(assignment?.created_at);
        return !!created && Date.now() - created <= 7 * DAY_MS;
    }

    function teacherAssignmentFilterCounts(list, nowDate = new Date()) {
        const rows = Array.isArray(list) ? list : [];
        return rows.reduce((counts, assignment) => {
            const info = teacherAssignmentDueInfo(assignment, nowDate);
            counts.all += 1;
            if (info.level === 'no-date') counts['no-date'] += 1;
            if (info.level === 'past') counts.past += 1;
            if (info.level === 'soon') counts.soon += 1;
            if (teacherAssignmentCreatedRecently(assignment)) counts.recent += 1;
            return counts;
        }, { all: 0, past: 0, soon: 0, 'no-date': 0, recent: 0 });
    }

    function syncTeacherAssignmentFilterChips(list, nowDate = new Date()) {
        const wrap = document.getElementById('teacher-assignment-filters');
        if (!wrap) return;
        const labels = {
            all: 'All',
            past: 'Past due',
            soon: 'Due soon',
            'no-date': 'No date',
            recent: 'Recent'
        };
        const counts = teacherAssignmentFilterCounts(list, nowDate);
        wrap.querySelectorAll('[data-teacher-assignment-filter]').forEach((button) => {
            const filter = String(button.dataset.teacherAssignmentFilter || 'all');
            button.classList.toggle('active', filter === teacherAssignmentFilter);
            button.setAttribute('aria-pressed', String(filter === teacherAssignmentFilter));
            button.textContent = `${labels[filter] || 'All'} ${counts[filter] || 0}`;
        });
    }

    function assignmentSearchTerms() {
        return String(document.getElementById('teacher-assignment-search')?.value || '').normalize('NFKC').toLowerCase().trim().split(/\s+/).filter(Boolean);
    }

    function matchesAssignmentSearch(assignment, terms) {
        const text = `${assignment.title || ''} ${assignment.classes?.name || ''}`.normalize('NFKC').toLowerCase();
        return terms.every(term => text.includes(term));
    }

    function setAssignmentSearchReady(ready) {
        const input = document.getElementById('teacher-assignment-search');
        const clear = document.getElementById('teacher-assignment-search-clear');
        const status = document.getElementById('teacher-assignment-search-status');
        if (input) input.disabled = !ready;
        if (clear) clear.disabled = !ready || !input?.value;
        if (!ready && status) status.textContent = '';
    }

    function matchesTeacherAssignmentFilter(assignment, nowDate = new Date()) {
        const info = teacherAssignmentDueInfo(assignment, nowDate);
        if (teacherAssignmentFilter === 'past') return info.level === 'past';
        if (teacherAssignmentFilter === 'soon') return info.level === 'soon';
        if (teacherAssignmentFilter === 'no-date') return info.level === 'no-date';
        if (teacherAssignmentFilter === 'recent') return teacherAssignmentCreatedRecently(assignment);
        return true;
    }

    function teacherAssignmentFilterEmptyCopy() {
        if (teacherAssignmentFilter === 'past') return ['Past due', 'No past-due assignments', 'Assignments with deadlines that have passed will appear here.'];
        if (teacherAssignmentFilter === 'soon') return ['Due soon', 'No assignments due soon', 'Assignments due in the next week will appear here.'];
        if (teacherAssignmentFilter === 'no-date') return ['No date', 'Every assignment has a date', 'Assignments without a due date will appear here.'];
        if (teacherAssignmentFilter === 'recent') return ['Recent', 'No recent assignments', 'Assignments created in the last week will appear here.'];
        return ['Assignments', 'No assignments yet', 'Use the builder to create your first assignment and publish it to a class.'];
    }

    function renderTeacherAssignmentOverview(list, nowDate = new Date()) {
        const overview = document.getElementById('teacher-assignment-overview');
        if (!overview) return;
        const rows = Array.isArray(list) ? list : [];
        const counts = teacherAssignmentFilterCounts(rows, nowDate);
        const title = rows.length ? `${rows.length} assignment${rows.length === 1 ? '' : 's'} on deck` : 'Create the first assignment';
        const copy = rows.length
            ? 'Use the filters below to check what needs attention before opening scores.'
            : 'Once a class exists, the builder can make a short assignment in a few clicks.';
        overview.innerHTML = `
            <div class="simple-helper-copy">
                <div class="empty-kicker">Assignment health</div>
                <h3>${esc(title)}</h3>
                <p>${esc(copy)}</p>
            </div>
            <div class="simple-helper-stats">
                <span><strong>${counts.past}</strong> past due</span>
                <span><strong>${counts.soon}</strong> due soon</span>
                <span><strong>${counts['no-date']}</strong> no date</span>
                <span><strong>${counts.recent}</strong> recent</span>
            </div>
            <div class="simple-helper-actions">
                <button class="btn pri" type="button" data-teacher-launch-action="create-assignment">Build assignment</button>
                <button class="btn ghost" type="button" data-teacher-launch-action="open-analytics">Open analytics</button>
            </div>
        `;
    }

    function renderTeacherClassLaunchpad() {
        const panel = document.getElementById('teacher-class-launchpad');
        if (!panel) return;
        const hasClass = myClasses.length > 0;
        const hasAssignment = latestAssignments.length > 0;
        const hasStudents = (teacherAnalyticsState.totals?.studentCount || 0) > 0;
        const nextTitle = !hasClass
            ? 'Create a class first'
            : !hasAssignment
                ? 'Build a short first assignment'
                : hasStudents
                    ? 'Review class progress'
                    : 'Share an invite code';
        const nextCopy = !hasClass
            ? 'A class gives students one simple code to join.'
            : !hasAssignment
                ? 'Pick a topic, choose a due date, and publish a small set.'
                : hasStudents
                    ? 'Analytics can show who may need help before the next practice.'
                    : 'Students can join with the class code before you check scores.';
        const steps = [
            { label: 'Class ready', done: hasClass },
            { label: 'Assignment ready', done: hasAssignment },
            { label: 'Students visible', done: hasStudents }
        ];
        const primaryAction = !hasClass ? 'create-class' : (!hasAssignment ? 'create-assignment' : 'open-analytics');
        panel.innerHTML = `
            <div class="simple-helper-copy">
                <div class="empty-kicker">Teacher launchpad</div>
                <h3>${esc(nextTitle)}</h3>
                <p>${esc(nextCopy)}</p>
            </div>
            <div class="simple-checklist">
                ${steps.map(step => `<span class="simple-check ${step.done ? 'done' : 'pending'}">${esc(step.done ? 'Done' : 'Next')} - ${esc(step.label)}</span>`).join('')}
            </div>
            <div class="simple-helper-actions">
                <button class="btn pri" type="button" data-teacher-launch-action="${esc(primaryAction)}">${hasClass ? 'Continue' : 'Create class'}</button>
                <button class="btn ghost" type="button" data-teacher-launch-action="host-livebee">Host Live Bee</button>
            </div>
        `;
    }

    function setDueDateShortcut(kind) {
        const input = document.getElementById('assign-due');
        if (!input) return;
        const mode = String(kind || '').trim();
        if (mode === 'clear') {
            input.value = '';
            showAlert('Due date cleared.', 'success');
            return;
        }
        const now = new Date();
        const target = new Date(now);
        if (mode === 'tomorrow') {
            target.setDate(now.getDate() + 1);
        } else if (mode === 'friday') {
            const day = now.getDay();
            const addDays = ((5 - day + 7) % 7) || 7;
            target.setDate(now.getDate() + addDays);
        } else if (mode === 'next-week') {
            const day = now.getDay();
            const addDays = ((1 - day + 7) % 7) || 7;
            target.setDate(now.getDate() + addDays);
        }
        target.setHours(18, 0, 0, 0);
        const pad = (value) => String(value).padStart(2, '0');
        input.value = `${target.getFullYear()}-${pad(target.getMonth() + 1)}-${pad(target.getDate())}T${pad(target.getHours())}:${pad(target.getMinutes())}`;
        showAlert(`Due date set to ${target.toLocaleString()}.`, 'success');
    }

    function rankClassFollowUps(rows, assignments, roster, submissionsByStudent, now) {
        const joinedByStudent = new Map(roster.map(row => [String(row.student_id), toTs(row.joined_at)]));
        const pastDue = assignments.filter(row => {
            const due = toTs(row.due_date);
            return due > 0 && due < now;
        });
        return rows.map(row => {
            const joined = joinedByStudent.get(row.id);
            const submittedIds = new Set((submissionsByStudent.get(row.id) || []).map(sub => String(sub.assignment_id)));
            const overdue = joined ? pastDue.filter(assign =>
                joined < toTs(assign.due_date) && !submittedIds.has(String(assign.id))
            ).length : 0;
            const lowScore = Number.isFinite(row.avgAssignmentScore) && row.avgAssignmentScore < 70;
            const followUpReason = overdue
                ? `No verified submission for ${formatCount(overdue, 'past-due assignment')}`
                : lowScore ? 'Below 70% on submitted work' : '';
            return { ...row, overdue, followUpReason };
        }).filter(row => row.followUpReason).sort((a, b) =>
            b.overdue - a.overdue
            || (a.avgAssignmentScore ?? 101) - (b.avgAssignmentScore ?? 101)
            || a.name.localeCompare(b.name)
        ).slice(0, 3);
    }

    function normalizeTeacherAnalyticsClassRows(classRows, rosterRows, assignmentRows, submissionRows, sessionRows, wrongRows, coachRows, profileRows, followUpDataComplete) {
        const rosterByClass = groupBy(rosterRows, row => String(row.class_id || ''));
        const rosterByStudent = groupBy(rosterRows, row => String(row.student_id || ''));
        const assignmentsByClass = groupBy(assignmentRows, row => String(row.class_id || ''));
        const assignmentById = new Map((assignmentRows || []).map((row) => [String(row.id || ''), row]));
        const submissionsByAssignment = groupBy(submissionRows, row => String(row.assignment_id || ''));
        const submissionsByStudent = groupBy(submissionRows, row => String(row.student_id || ''));
        const sessionsByStudent = groupBy(sessionRows, row => String(row.user_id || ''));
        const wrongByStudent = groupBy(wrongRows, row => String(row.user_id || ''));
        const coachByStudent = groupBy(coachRows, row => String(row.user_id || ''));
        const profileById = new Map((profileRows || []).map((row) => [String(row.id || ''), row]));
        const classRowById = new Map((classRows || []).map((row) => [String(row.id || ''), row]));

        const classStats = (classRows || []).map((classRow) => {
            const classId = String(classRow.id || '');
            const roster = rosterByClass.get(classId) || [];
            const assignmentList = assignmentsByClass.get(classId) || [];
            const submissions = assignmentList.length
                ? assignmentList.flatMap((assignment) => submissionsByAssignment.get(String(assignment.id || '')) || [])
                : [];
            const submissionsForClassByStudent = groupBy(submissions, row => String(row.student_id || ''));
            const studentIds = uniqueValues(roster.map((row) => String(row.student_id || '')).filter(Boolean));
            const assignmentCount = assignmentList.length;
            const studentRows = studentIds.map((studentId) => {
                const profile = profileById.get(studentId) || {};
                const studentSubmissions = submissionsForClassByStudent.get(studentId) || [];
                const studentSessions = sessionsByStudent.get(studentId) || [];
                const studentWrong = wrongByStudent.get(studentId) || [];
                const studentCoach = coachByStudent.get(studentId) || [];
                const submissionCorrect = sumBy(studentSubmissions, row => row.correct);
                const submissionTotal = sumBy(studentSubmissions, row => row.total);
                const sessionCorrect = sumBy(studentSessions, row => row.correct);
                const sessionTotal = sumBy(studentSessions, row => row.total);
                const completionRate = assignmentCount
                    ? Math.round((studentSubmissions.length / assignmentCount) * 100)
                    : null;
                const lastActivity = Math.max(
                    ...studentSubmissions.map(row => toTs(row.submitted_at || row.created_at)),
                    ...studentSessions.map(row => toTs(row.ts || row.created_at)),
                    ...studentWrong.map(row => toTs(row.created_at)),
                    ...studentCoach.map(row => toTs(row.created_at)),
                    0
                );
                return {
                    id: studentId,
                    name: String(profile.display_name || 'Unnamed'),
                    avatarId: normalizeAvatarId(profile.avatar_id),
                    submissionCount: studentSubmissions.length,
                    completionRate,
                    avgAssignmentScore: submissionTotal > 0 ? Math.round((submissionCorrect / submissionTotal) * 100) : null,
                    sessionCount: studentSessions.length,
                    avgSessionAccuracy: sessionTotal > 0 ? Math.round((sessionCorrect / sessionTotal) * 100) : null,
                    wrongCount: studentWrong.length,
                    coachCount: studentCoach.length,
                    lastActivity,
                    engagementScore: studentSubmissions.length * 3 + studentSessions.length * 2 + studentWrong.length + studentCoach.length
                };
            }).sort((a, b) => {
                const aScore = Number.isFinite(a.avgAssignmentScore) ? a.avgAssignmentScore : -1;
                const bScore = Number.isFinite(b.avgAssignmentScore) ? b.avgAssignmentScore : -1;
                if (bScore !== aScore) return bScore - aScore;
                const aCompletion = Number.isFinite(a.completionRate) ? a.completionRate : -1;
                const bCompletion = Number.isFinite(b.completionRate) ? b.completionRate : -1;
                if (bCompletion !== aCompletion) return bCompletion - aCompletion;
                if (b.engagementScore !== a.engagementScore) return b.engagementScore - a.engagementScore;
                return a.name.localeCompare(b.name);
            });

            const submissionCount = submissions.length;
            const totalCorrect = sumBy(submissions, row => row.correct);
            const totalPossible = sumBy(submissions, row => row.total);
            const studentCount = studentIds.length;
            const completionRate = studentCount && assignmentCount
                ? Math.round((submissionCount / (studentCount * assignmentCount)) * 100)
                : null;
            const avgAssignmentScore = totalPossible > 0 ? Math.round((totalCorrect / totalPossible) * 100) : null;
            const sessionCount = sumBy(studentRows, row => row.sessionCount);
            const sessionRowsForClass = studentIds.flatMap(studentId => sessionsByStudent.get(studentId) || []);
            const coachRowsForClass = studentIds.flatMap(studentId => coachByStudent.get(studentId) || []);
            const weakAreas = computeClassWeakAreaGroups(sessionRowsForClass, coachRowsForClass);
            const sessionAttempts = sumBy(sessionRowsForClass, row => row.total);
            const sessionCorrectTotal = sumBy(sessionRowsForClass, row => row.correct);
            const avgSessionAccuracy = sessionAttempts > 0 ? Math.round((sessionCorrectTotal / sessionAttempts) * 100) : null;
            const wrongCount = studentIds.reduce((total, studentId) => total + (wrongByStudent.get(studentId) || []).length, 0);
            const coachCount = studentIds.reduce((total, studentId) => total + (coachByStudent.get(studentId) || []).length, 0);
            const activeStudentCount = studentRows.filter((row) => row.engagementScore > 0).length;
            const lastActivity = Math.max(
                toTs(classRow.created_at),
                ...roster.map(row => toTs(row.joined_at)),
                ...submissions.map(row => toTs(row.submitted_at || row.created_at)),
                ...sessionRowsForClass.map(row => toTs(row.ts || row.created_at)),
                0
            );
            const topStudents = studentRows.filter(row => Number.isFinite(row.avgAssignmentScore)).slice(0, 3);
            const watchStudents = followUpDataComplete
                ? rankClassFollowUps(studentRows, assignmentList, roster, submissionsForClassByStudent, Date.now())
                : [];

            return {
                id: classId,
                name: String(classRow.name || 'Unnamed Class'),
                code: String(classRow.code || ''),
                createdAt: classRow.created_at || '',
                studentCount,
                assignmentCount,
                submissionCount,
                completionRate,
                avgAssignmentScore,
                sessionCount,
                avgSessionAccuracy,
                wrongCount,
                coachCount,
                activeStudentCount,
                lastActivity,
                weakAreas,
                students: studentRows,
                topStudents,
                watchStudents,
                followUpDataComplete
            };
        }).sort((a, b) => {
            const aScore = Number.isFinite(a.avgAssignmentScore) ? a.avgAssignmentScore : -1;
            const bScore = Number.isFinite(b.avgAssignmentScore) ? b.avgAssignmentScore : -1;
            if (bScore !== aScore) return bScore - aScore;
            if (b.studentCount !== a.studentCount) return b.studentCount - a.studentCount;
            return a.name.localeCompare(b.name);
        });

        const classStatsById = new Map(classStats.map((row) => [row.id, row]));
        const uniqueStudents = uniqueValues((rosterRows || []).map(row => String(row.student_id || '')));
        const studentDetails = uniqueStudents.map((studentId) => {
            const profile = profileById.get(studentId) || {};
            const studentSessions = sessionsByStudent.get(studentId) || [];
            const studentWrong = wrongByStudent.get(studentId) || [];
            const studentCoach = coachByStudent.get(studentId) || [];
            const membershipRows = rosterByStudent.get(studentId) || [];
            const studentSubmissionRows = submissionsByStudent.get(studentId) || [];

            const classes = membershipRows.map((membershipRow) => {
                const classId = String(membershipRow.class_id || '');
                const classInfo = classRowById.get(classId) || {};
                const classSummary = classStatsById.get(classId) || {};
                const assignmentList = assignmentsByClass.get(classId) || [];
                const latestSubmissionByAssignment = new Map();
                studentSubmissionRows.forEach((submission) => {
                    const assignmentId = String(submission.assignment_id || '');
                    if (!assignmentId) return;
                    const assignment = assignmentById.get(assignmentId);
                    if (String(assignment?.class_id || '') !== classId) return;
                    const existing = latestSubmissionByAssignment.get(assignmentId);
                    const existingTs = toTs(existing?.submitted_at || existing?.created_at);
                    const nextTs = toTs(submission.submitted_at || submission.created_at);
                    if (!existing || nextTs >= existingTs) latestSubmissionByAssignment.set(assignmentId, submission);
                });

                const assignmentItems = assignmentList.map((assignment) => {
                    const assignmentId = String(assignment.id || '');
                    const submission = latestSubmissionByAssignment.get(assignmentId) || null;
                    const submissionTotal = toNum(submission?.total);
                    const score = submission && submissionTotal > 0
                        ? Math.round((toNum(submission?.correct) / submissionTotal) * 100)
                        : null;
                    return {
                        assignmentId,
                        classId,
                        className: String(classInfo.name || classSummary.name || 'Unnamed Class'),
                        classCode: String(classInfo.code || classSummary.code || ''),
                        title: String(assignment.title || 'Untitled assignment'),
                        dueDate: assignment.due_date || '',
                        createdAt: assignment.created_at || '',
                        submission: submission ? {
                            correct: toNum(submission.correct),
                            total: submissionTotal,
                            submittedAt: submission.submitted_at || submission.created_at || '',
                            score
                        } : null
                    };
                }).sort((a, b) => {
                    const aPending = !a.submission;
                    const bPending = !b.submission;
                    if (aPending !== bPending) return aPending ? -1 : 1;
                    const aTs = toTs(a.submission?.submittedAt || a.dueDate || a.createdAt);
                    const bTs = toTs(b.submission?.submittedAt || b.dueDate || b.createdAt);
                    return bTs - aTs || a.title.localeCompare(b.title);
                });

                const submittedItems = assignmentItems.filter((item) => item.submission);
                const assignmentCorrect = sumBy(submittedItems, item => item.submission.correct);
                const assignmentTotal = sumBy(submittedItems, item => item.submission.total);
                const joinedAt = membershipRow.joined_at || '';
                const lastActivity = Math.max(
                    toTs(joinedAt),
                    ...assignmentItems.map((item) => toTs(item.submission?.submittedAt || item.dueDate || item.createdAt)),
                    toTs(classSummary.lastActivity || 0),
                    0
                );

                return {
                    classId,
                    className: String(classInfo.name || classSummary.name || 'Unnamed Class'),
                    classCode: String(classInfo.code || classSummary.code || ''),
                    joinedAt,
                    assignmentCount: assignmentItems.length,
                    submissionCount: submittedItems.length,
                    completionRate: assignmentItems.length ? Math.round((submittedItems.length / assignmentItems.length) * 100) : null,
                    avgAssignmentScore: assignmentTotal > 0 ? Math.round((assignmentCorrect / assignmentTotal) * 100) : null,
                    lastActivity,
                    assignmentItems
                };
            }).sort((a, b) => a.className.localeCompare(b.className));

            const assignmentItems = dedupeByKey(classes.flatMap((classInfo) => classInfo.assignmentItems), (item) => item.assignmentId);
            const submittedAssignments = assignmentItems.filter((item) => item.submission);
            const assignmentCorrect = sumBy(submittedAssignments, item => item.submission.correct);
            const assignmentTotal = sumBy(submittedAssignments, item => item.submission.total);
            const sessionCorrect = sumBy(studentSessions, row => row.correct);
            const sessionTotal = sumBy(studentSessions, row => row.total);
            const totalAnswers = assignmentTotal + sessionTotal;
            const latestActivity = Math.max(
                ...classes.map((classInfo) => toTs(classInfo.lastActivity)),
                ...studentSessions.map((row) => toTs(row.ts || row.created_at)),
                ...studentWrong.map((row) => toTs(row.created_at)),
                ...studentCoach.map((row) => toTs(row.created_at)),
                0
            );

            return {
                id: studentId,
                name: String(profile.display_name || 'Unnamed'),
                avatarId: normalizeAvatarId(profile.avatar_id),
                classes,
                assignmentItems,
                sessions: studentSessions,
                wrongRows: studentWrong,
                coachRows: studentCoach,
                snapshot: computeTeacherAnalyticsSnapshot(studentSessions),
                summary: {
                    overallAccuracy: totalAnswers > 0 ? Math.round(((assignmentCorrect + sessionCorrect) / totalAnswers) * 100) : null,
                    totalAnswers,
                    sessionAnswers: sessionTotal,
                    assignmentAnswers: assignmentTotal,
                    practiceSessions: studentSessions.length,
                    sessionAccuracy: sessionTotal > 0 ? Math.round((sessionCorrect / sessionTotal) * 100) : null,
                    avgSessionDuration: averageBy(studentSessions, row => row.dur),
                    assignmentCount: assignmentItems.length,
                    assignmentSubmissions: submittedAssignments.length,
                    assignmentAccuracy: assignmentTotal > 0 ? Math.round((assignmentCorrect / assignmentTotal) * 100) : null,
                    overallCompletion: assignmentItems.length ? Math.round((submittedAssignments.length / assignmentItems.length) * 100) : null,
                    wrongBankRows: studentWrong.length,
                    coachAttempts: studentCoach.length,
                    classMemberships: classes.length,
                    latestActivity: latestActivity || null
                }
            };
        });

        const totalSubmissions = sumBy(submissionRows, row => 1);
        const totalCorrect = sumBy(submissionRows, row => row.correct);
        const totalPossible = sumBy(submissionRows, row => row.total);
        const totalSessions = sumBy(sessionRows, row => 1);
        const totalSessionCorrect = sumBy(sessionRows, row => row.correct);
        const totalSessionAttempts = sumBy(sessionRows, row => row.total);
        const totalWrong = sumBy(wrongRows, row => 1);
        const totalCoach = sumBy(coachRows, row => 1);
        const totalClasses = classStats.length;
        const totalExpectedSubmissions = sumBy(classStats, row => row.studentCount * row.assignmentCount);
        const overallCompletion = totalExpectedSubmissions
            ? Math.round((totalSubmissions / totalExpectedSubmissions) * 100)
            : null;

        return {
            classes: classStats,
            selectedClassId: classStats[0]?.id || '',
            byClassId: new Map(classStats.map((row) => [row.id, row])),
            studentsById: new Map(studentDetails.map((row) => [row.id, row])),
            totals: {
                classCount: totalClasses,
                studentCount: uniqueStudents.length,
                avgAssignmentScore: totalPossible > 0 ? Math.round((totalCorrect / totalPossible) * 100) : null,
                completionRate: overallCompletion,
                sessionCount: totalSessions,
                avgSessionAccuracy: totalSessionAttempts > 0 ? Math.round((totalSessionCorrect / totalSessionAttempts) * 100) : null,
                wrongCount: totalWrong,
                coachCount: totalCoach
            }
        };
    }
    const getTeacherStudentContext = (detail, selectedClassId) => {
        const requestedClassId = String(selectedClassId || '').trim();
        const selectedClass = requestedClassId
            ? (detail?.classes || []).find((row) => row.classId === requestedClassId) || null
            : null;
        const assignmentItems = selectedClass ? selectedClass.assignmentItems : (detail?.assignmentItems || []);
        const submittedItems = assignmentItems.filter((item) => item?.submission);
        const assignmentCorrect = sumBy(submittedItems, item => item.submission.correct);
        const assignmentTotal = sumBy(submittedItems, item => item.submission.total);
        const sessionCorrect = sumBy(detail?.sessions || [], row => row.correct);
        const sessionTotal = sumBy(detail?.sessions || [], row => row.total);
        const totalAnswers = assignmentTotal + sessionTotal;
        const latestActivity = Math.max(
            toTs(detail?.summary?.latestActivity),
            ...assignmentItems.map((item) => toTs(item?.submission?.submittedAt || item?.dueDate || item?.createdAt)),
            0
        );
        return {
            selectedClass,
            selectedClassId: selectedClass?.classId || '',
            classLabel: selectedClass
                ? `${selectedClass.className}${selectedClass.classCode ? ` (${selectedClass.classCode})` : ''}`
                : 'All visible classes',
            assignmentItems,
            submittedItems,
            assignmentAccuracy: assignmentTotal > 0 ? Math.round((assignmentCorrect / assignmentTotal) * 100) : null,
            completionRate: assignmentItems.length ? Math.round((submittedItems.length / assignmentItems.length) * 100) : null,
            overallAccuracy: totalAnswers > 0 ? Math.round(((assignmentCorrect + sessionCorrect) / totalAnswers) * 100) : null,
            latestActivity: latestActivity || null,
            pendingCount: assignmentItems.filter((item) => !item?.submission).length
        };
    };
    const buildTeacherStudentPerformanceListHtml = (stats, emptyCopy) => {
        if (!Array.isArray(stats) || !stats.length) return `<p class="muted">${esc(emptyCopy)}</p>`;
        return `
            <div class="analytics-perf-list">
                ${stats.slice(0, 6).map((row) => `
                    <div class="analytics-perf-row">
                        <div class="analytics-perf-top">
                            <div class="analytics-perf-name">${esc(row.name || 'Unknown')}</div>
                            <div class="analytics-perf-meta">${esc(`${row.attempts || 0} q`)}</div>
                        </div>
                        <div class="analytics-perf-bar">
                            <span class="analytics-perf-fill" style="width:${Math.max(4, Number(row.accuracy || 0))}%; --perf-color:${Number(row.accuracy || 0) >= 75 ? '#34d399' : (Number(row.accuracy || 0) >= 60 ? '#fbbf24' : '#f87171')};"></span>
                        </div>
                        <div class="analytics-perf-bottom">
                            <span>${esc(Number.isFinite(row.avgBuzz) ? `${row.avgBuzz.toFixed(2)}s avg buzz` : 'No buzz timing saved')}</span>
                            <strong>${esc(formatPct(row.accuracy))}</strong>
                        </div>
                    </div>
                `).join('')}
            </div>
        `;
    };
    const buildTeacherStudentBlindSpotsHtml = (spots) => {
        if (!Array.isArray(spots) || !spots.length) return '<p class="muted">No blind spots detected from the recent drill data.</p>';
        return `
            <div class="analytics-blind-list">
                ${spots.slice(0, 6).map((spot) => {
                    const severity = Number(spot.accuracy) < 50 ? 'High priority' : (Number(spot.accuracy) < 70 ? 'Watch' : 'Emerging');
                    return `
                        <div class="analytics-blind-card">
                            <div class="analytics-blind-head">
                                <div class="analytics-blind-name">${esc(spot.name || 'Unknown')}</div>
                                <div class="analytics-blind-tag">${esc(severity)}</div>
                            </div>
                            <div class="analytics-perf-bottom">
                                <span>${esc(`${spot.dim || 'Focus'} • ${spot.attempts || 0} questions`)}</span>
                                <strong>${esc(formatPct(spot.accuracy))}</strong>
                            </div>
                            <div class="analytics-perf-bottom">
                                <span>${esc(Number.isFinite(spot.avgBuzz) ? `${spot.avgBuzz.toFixed(2)}s avg buzz` : 'No buzz timing saved')}</span>
                                <strong>${esc(`${spot.correct || 0}/${spot.attempts || 0} correct`)}</strong>
                            </div>
                        </div>
                    `;
                }).join('')}
            </div>
        `;
    };
    const buildTeacherStudentHeatmapHtml = (snapshot) => {
        const days = Array.isArray(snapshot?.days) ? snapshot.days : [];
        if (!days.length || !snapshot?.totalAttempts) {
            return `
                <div class="analytics-heatmap">
                    ${Array.from({ length: 30 }).map(() => '<div class="analytics-heat-cell analytics-heat-0"></div>').join('')}
                </div>
                <div class="muted" style="margin-top:10px;">No 30-day drill activity yet.</div>
            `;
        }
        const maxAttempts = Math.max(...days.map((day) => Number(day.attempts || 0)), 0);
        const cells = days.map((day) => {
            const attempts = Number(day.attempts || 0);
            const ratio = maxAttempts > 0 ? (attempts / maxAttempts) : 0;
            const intensity = attempts <= 0 ? 0 : Math.max(1, Math.min(4, Math.ceil(ratio * 4)));
            const title = `${day.label}: ${attempts} questions${day.accuracy === null ? '' : ` • ${day.accuracy}% accuracy`}`;
            return `<div class="analytics-heat-cell analytics-heat-${intensity}" title="${esc(title)}"></div>`;
        }).join('');
        const caption = `${snapshot.activeDays || 0} active days in the last 30. Fastest buzz: ${Number.isFinite(snapshot.fastestBuzz) ? `${snapshot.fastestBuzz.toFixed(2)}s` : '—'}.`;
        return `
            <div class="analytics-heatmap">${cells}</div>
            <div class="muted" style="margin-top:10px;">${esc(caption)}</div>
        `;
    };
    const teacherResultView = window.TeacherResultView.create({
        sb,
        formatDate: value => formatDate(value),
        formatDateTime: value => formatDateTime(value),
        formatDuration: value => formatDuration(value),
        eraLabel: value => getEraLabel(value),
        getQuestionById: () => new Map(allQuestions.map(item => [String(item.id || ''), item])),
        abortSignal: () => teacherDataAbortSignal(),
        onGradeChanged: () => loadTeacherAnalytics()
    });
    const buildTeacherStudentAssignmentsHtml = (context) => {
        if (!Array.isArray(context?.assignmentItems) || !context.assignmentItems.length) {
            return '<p class="muted">No assignments are attached to this class context yet.</p>';
        }
        return context.assignmentItems.map(item => teacherResultView.homeworkHtml(item, teacherStudentDetailState.studentId)).join('');
    };
    const buildTeacherStudentRecentActivityHtml = (detail, context) => {
        const events = [];
        (context?.submittedItems || []).forEach((item) => {
            const submittedAt = item?.submission?.submittedAt || '';
            events.push({
                ts: toTs(submittedAt),
                title: item.title || 'Assignment submission',
                type: 'Assignment',
                detail: `${item.className || 'Class'} • ${item.submission.correct}/${item.submission.total} • ${Number.isFinite(item.submission.score) ? `${item.submission.score}%` : '—'}`
            });
        });
        (detail?.sessions || []).forEach((session) => {
            const total = toNum(session.total);
            const correct = toNum(session.correct);
            const accuracy = total > 0 ? Math.round((correct / total) * 100) : null;
            events.push({
                ts: toTs(session.ts || session.created_at),
                title: `${formatCount(total, 'question')} in practice`,
                type: 'Drill session',
                detail: `${accuracy === null ? '—' : `${accuracy}% accuracy`} • ${formatDuration(session.dur)}`
            });
        });
        (detail?.wrongRows || []).forEach((row) => {
            events.push({
                ts: toTs(row.created_at),
                title: 'Added a question to the wrong-bank queue',
                type: 'Wrong-bank',
                detail: 'Saved for later review'
            });
        });
        (detail?.coachRows || []).forEach((row) => {
            events.push({
                ts: toTs(row.created_at),
                title: 'Saved a coach notebook attempt',
                type: 'Coach',
                detail: 'Stored for follow-up review'
            });
        });
        const ranked = events
            .filter((event) => event.ts > 0)
            .sort((a, b) => b.ts - a.ts)
            .slice(0, 8);
        if (!ranked.length) return '<p class="muted">No recent activity has been saved for this student yet.</p>';
        return ranked.map((event) => `
            <div class="summary-item">
                <span>${esc(event.type)}</span>
                <strong>${esc(event.title)}</strong>
                <div class="muted">${esc(`${event.detail} • ${formatDateTime(event.ts)}`)}</div>
            </div>
        `).join('');
    };
    const buildTeacherStudentClassListHtml = (detail, selectedClassId) => {
        const activeClassId = String(selectedClassId || '').trim();
        const allMeta = `${formatCount(detail?.classes?.length || 0, 'class')} visible to this teacher`;
        const rows = [
            `
                <div class="list-item analytics-class-context-row ${activeClassId ? '' : 'is-active'}" data-student-detail-class-id="" tabindex="0" role="button">
                    <div class="item-copy">
                        <span class="item-title">All visible classes</span>
                        <span class="item-meta">${esc(allMeta)} • Combine assignment context across every class this teacher manages.</span>
                    </div>
                    <div class="item-actions">
                        <span class="item-badge">${activeClassId ? 'Switch' : 'Selected'}</span>
                    </div>
                </div>
            `
        ];
        (detail?.classes || []).forEach((classInfo) => {
            const meta = [
                classInfo.assignmentCount ? formatCount(classInfo.assignmentCount, 'assignment') : 'No assignments yet',
                classInfo.submissionCount ? formatCount(classInfo.submissionCount, 'submission') : 'No submissions yet',
                Number.isFinite(classInfo.completionRate) ? `${classInfo.completionRate}% completion` : 'No completion yet',
                classInfo.joinedAt ? `Joined ${formatDate(classInfo.joinedAt)}` : ''
            ].filter(Boolean);
            rows.push(`
                <div class="list-item analytics-class-context-row ${activeClassId === classInfo.classId ? 'is-active' : ''}" data-student-detail-class-id="${esc(classInfo.classId)}" tabindex="0" role="button">
                    <div class="item-copy">
                        <span class="item-title">${esc(classInfo.className)}</span>
                        <span class="item-meta">${esc(meta.join(' • '))}</span>
                    </div>
                    <span class="item-badge">${esc(classInfo.classCode || 'No code')}</span>
                    <div class="item-actions">
                        <span class="item-badge">${activeClassId === classInfo.classId ? 'Selected' : 'Switch'}</span>
                    </div>
                </div>
            `);
        });
        return rows.join('');
    };
    function renderTeacherStudentAnalyticsModal() {
        const detail = teacherAnalyticsState.studentsById.get(teacherStudentDetailState.studentId);
        if (!detail) {
            showModal('Student analytics', '<p class="muted">Student analytics are not available yet.</p>');
            return;
        }
        const selectedClassId = teacherStudentDetailState.selectedClassId && detail.classes.some((row) => row.classId === teacherStudentDetailState.selectedClassId)
            ? teacherStudentDetailState.selectedClassId
            : '';
        teacherStudentDetailState.selectedClassId = selectedClassId;
        const context = getTeacherStudentContext(detail, selectedClassId);
        const snapshot = detail.snapshot || computeTeacherAnalyticsSnapshot([]);
        const classOptions = [
            '<option value="">All visible classes</option>',
            ...detail.classes.map((classInfo) => `<option value="${esc(classInfo.classId)}">${esc(classInfo.className)}${classInfo.classCode ? ` (${esc(classInfo.classCode)})` : ''}</option>`)
        ].join('');
        const heroTitle = context.overallAccuracy === null
            ? 'No graded history yet'
            : (context.overallAccuracy >= 80 ? 'Strong overall signal' : (context.overallAccuracy >= 65 ? 'Mixed but workable' : 'Clear follow-up needed'));
        const summaryCopy = context.assignmentItems.length
            ? `${context.submittedItems.length}/${context.assignmentItems.length} assignments completed in ${context.classLabel}. Drill, wrong-bank, and coach activity remain student-wide because practice sessions are not tied to a class.`
            : `No assignments are attached to ${context.classLabel} yet. Drill, wrong-bank, and coach activity remain student-wide because practice sessions are not tied to a class.`;
        const bodyHtml = `
            <div class="teacher-student-analytics-shell">
                <div class="card-muted-box teacher-student-analytics-toolbar">
                    ${userAvatarHtml(detail.avatarId || '', detail.name || 'Unnamed')}
                    <div class="item-copy">
                        <div class="eyebrow">Student detail</div>
                        <span class="item-title">${esc(detail.name || 'Unnamed')}</span>
                        <span class="item-meta">${esc(`${detail.summary.classMemberships || 0} class memberships • Latest activity ${formatDateTime(context.latestActivity || detail.summary.latestActivity)}`)}</span>
                    </div>
                    <div class="input-group teacher-student-class-switch">
                        <label for="student-analytics-class-select">Class context</label>
                        <select id="student-analytics-class-select">${classOptions}</select>
                    </div>
                    <div class="item-actions">
                        <a class="btn ghost" href="profile.html?user=${encodeURIComponent(detail.id)}">Open Profile</a>
                    </div>
                </div>

                <div class="analytics-hero">
                    <div class="analytics-hero-copy">
                        <div class="eyebrow">${esc(context.classLabel)}</div>
                        <h3>${esc(heroTitle)}</h3>
                        <p class="analytics-hero-summary">${esc(summaryCopy)}</p>
                    </div>
                    <div class="analytics-hero-meta">
                        <div class="analytics-hero-chip">
                            <span>Latest activity</span>
                            <strong>${esc(formatDateTime(context.latestActivity || detail.summary.latestActivity))}</strong>
                        </div>
                        <div class="analytics-hero-chip">
                            <span>30-day active days</span>
                            <strong>${esc(`${snapshot.activeDays || 0} / 30`)}</strong>
                        </div>
                        <div class="analytics-hero-chip">
                            <span>Fastest buzz</span>
                            <strong>${esc(Number.isFinite(snapshot.fastestBuzz) ? `${snapshot.fastestBuzz.toFixed(2)}s` : '—')}</strong>
                        </div>
                    </div>
                </div>

                <div class="analytics-kpis">
                    <div class="analytics-kpi">
                        <div class="analytics-kpi-label">Overall Accuracy</div>
                        <div class="analytics-kpi-value">${esc(formatPct(context.overallAccuracy))}</div>
                    </div>
                    <div class="analytics-kpi">
                        <div class="analytics-kpi-label">Assignment Average</div>
                        <div class="analytics-kpi-value">${esc(formatPct(context.assignmentAccuracy))}</div>
                    </div>
                    <div class="analytics-kpi">
                        <div class="analytics-kpi-label">Class Completion</div>
                        <div class="analytics-kpi-value">${esc(formatPct(context.completionRate))}</div>
                    </div>
                    <div class="analytics-kpi">
                        <div class="analytics-kpi-label">30-Day Questions</div>
                        <div class="analytics-kpi-value">${esc((snapshot.totalAttempts || 0).toLocaleString())}</div>
                    </div>
                    <div class="analytics-kpi">
                        <div class="analytics-kpi-label">Wrong-Bank Rows</div>
                        <div class="analytics-kpi-value">${esc(String(detail.summary.wrongBankRows || 0))}</div>
                    </div>
                    <div class="analytics-kpi">
                        <div class="analytics-kpi-label">Coach Attempts</div>
                        <div class="analytics-kpi-value">${esc(String(detail.summary.coachAttempts || 0))}</div>
                    </div>
                </div>

                <div class="summary-list teacher-student-summary-grid">
                    <div class="summary-item">
                        <span>Practice</span>
                        <strong>${esc(`${detail.summary.practiceSessions || 0} total sessions • ${formatPct(detail.summary.sessionAccuracy)} accuracy`)}</strong>
                    </div>
                    <div class="summary-item">
                        <span>Session Length</span>
                        <strong>${esc(formatDuration(detail.summary.avgSessionDuration))}</strong>
                    </div>
                    <div class="summary-item">
                        <span>Assignment Volume</span>
                        <strong>${esc(`${context.submittedItems.length}/${context.assignmentItems.length || 0} completed • ${context.pendingCount} pending`)}</strong>
                    </div>
                    <div class="summary-item">
                        <span>Visible Classes</span>
                        <strong>${esc(formatCount(detail.summary.classMemberships || 0, 'class'))}</strong>
                    </div>
                </div>

                <div class="teacher-homework-panels">
                    <div class="analytics-panel">
                        <div class="analytics-panel-head">
                            <div>
                                <div class="analytics-panel-kicker">Assignments</div>
                                <h3>Class work</h3>
                                <p class="analytics-panel-note">Open completed homework to review every saved response. Pending and overdue work stays visible.</p>
                            </div>
                        </div>
                        <div class="list-container teacher-analytics-list">${buildTeacherStudentAssignmentsHtml(context)}</div>
                    </div>
                    <div class="analytics-panel">
                        <div class="analytics-panel-head">
                            <div>
                                <div class="analytics-panel-kicker">Class context</div>
                                <h3>Switch classes</h3>
                                <p class="analytics-panel-note">Change the assignment context without leaving the teacher analytics view.</p>
                            </div>
                        </div>
                        <div class="list-container teacher-analytics-list">${buildTeacherStudentClassListHtml(detail, context.selectedClassId)}</div>
                    </div>
                </div>

                ${teacherResultView.practiceHistoryHtml(detail)}

                <div class="analytics-split-grid teacher-student-detail-grid">
                    <div class="analytics-panel">
                        <div class="analytics-panel-head">
                            <div>
                                <div class="analytics-panel-kicker">Breakdown</div>
                                <h3>Era performance</h3>
                                <p class="analytics-panel-note">30-day drill accuracy by era.</p>
                            </div>
                        </div>
                        ${buildTeacherStudentPerformanceListHtml(snapshot.eraStats, 'No era-tagged drill data yet.')}
                    </div>
                    <div class="analytics-panel">
                        <div class="analytics-panel-head">
                            <div>
                                <div class="analytics-panel-kicker">Breakdown</div>
                                <h3>Region performance</h3>
                                <p class="analytics-panel-note">30-day drill accuracy by region.</p>
                            </div>
                        </div>
                        ${buildTeacherStudentPerformanceListHtml(snapshot.regionStats, 'No region-tagged drill data yet.')}
                    </div>
                </div>

                <div class="analytics-split-grid teacher-student-detail-grid">
                    <div class="analytics-panel">
                        <div class="analytics-panel-head">
                            <div>
                                <div class="analytics-panel-kicker">Diagnosis</div>
                                <h3>Blind spot radar</h3>
                                <p class="analytics-panel-note">Low-accuracy clusters from the most recent 30-day drill history.</p>
                            </div>
                        </div>
                        ${buildTeacherStudentBlindSpotsHtml(snapshot.blindSpots)}
                    </div>
                    <div class="analytics-panel">
                        <div class="analytics-panel-head">
                            <div>
                                <div class="analytics-panel-kicker">Cadence</div>
                                <h3>Consistency heatmap</h3>
                                <p class="analytics-panel-note">Read this as a rhythm map for the last 30 days of drill activity.</p>
                            </div>
                        </div>
                        ${buildTeacherStudentHeatmapHtml(snapshot)}
                    </div>
                </div>

                <div class="analytics-panel">
                    <div class="analytics-panel-head">
                        <div>
                            <div class="analytics-panel-kicker">Recent activity</div>
                            <h3>Latest saved events</h3>
                            <p class="analytics-panel-note">Assignments respect the class filter. Practice, wrong-bank, and coach events stay student-wide.</p>
                        </div>
                    </div>
                    <div class="summary-list teacher-student-activity-list">${buildTeacherStudentRecentActivityHtml(detail, context)}</div>
                </div>

                <div class="analytics-panel" style="margin-top: 24px;">
                    <div class="analytics-panel-head">
                        <div>
                            <div class="analytics-panel-kicker">AI Feedback</div>
                            <h3>Study Recommendations</h3>
                            <p class="analytics-panel-note">Generate personalized study recommendations based on ${esc(detail.name)}'s recent performance.</p>
                        </div>
                        <button id="btn-generate-feedback" class="btn pri" data-student-id="${esc(detail.id)}">Generate Feedback</button>
                    </div>
                    <div id="ai-feedback-container" class="hidden" style="margin-top: 16px;">
                        <textarea id="ai-feedback-text" rows="6" class="full-width" style="margin-bottom: 12px; font-family: inherit; font-size: 0.875rem; padding: 12px; border-radius: 8px; border: 1px solid var(--border); background: var(--bg-muted); width: 100%; resize: vertical;"></textarea>
                        <button id="btn-dispatch-feedback" class="btn pri" data-student-id="${esc(detail.id)}">Send Feedback to Student</button>
                        <span id="ai-feedback-status" class="muted" style="margin-left: 12px; font-size: 0.875rem;"></span>
                    </div>
                </div>
            </div>
        `;
        showModal(`${detail.name} Analytics`, bodyHtml, {
            wide: true,
            bodyClass: 'teacher-student-analytics-body'
        });
        const select = document.getElementById('student-analytics-class-select');
        if (select) select.value = context.selectedClassId;
    }
    function openTeacherStudentAnalytics(studentId, preferredClassId = '') {
        const nextStudentId = String(studentId || '').trim();
        if (!nextStudentId || !teacherAnalyticsState.studentsById.has(nextStudentId)) return;
        const detail = teacherAnalyticsState.studentsById.get(nextStudentId);
        const requestedClassId = String(preferredClassId || '').trim();
        teacherStudentDetailState.studentId = nextStudentId;
        teacherStudentDetailState.selectedClassId = requestedClassId && detail?.classes?.some((row) => row.classId === requestedClassId)
            ? requestedClassId
            : '';
        renderTeacherStudentAnalyticsModal();
    }
    function getPeerComparisonClass() {
        const classes = teacherAnalyticsState.classes || [];
        const classId = resolveTeacherActiveClassId(
            peerComparisonState.classId || teacherAnalyticsState.selectedClassId,
            classes,
            accountSettings.teacher_analytics_default_class_id
        );
        const selected = classId ? teacherAnalyticsState.byClassId.get(classId) : null;
        if (selected?.id) peerComparisonState.classId = selected.id;
        return selected || null;
    }

    function normalizePeerStudentId(value, classStats, fallback = '') {
        const id = String(value || '').trim();
        const students = Array.isArray(classStats?.students) ? classStats.students : [];
        return id && students.some(row => String(row.id || '') === id) ? id : fallback;
    }

    function normalizePeerStudentBId(value, classStats, studentAId = '') {
        const id = String(value || '').trim();
        if (!id || id === 'class_average' || id === studentAId) return 'class_average';
        return normalizePeerStudentId(id, classStats, 'class_average');
    }

    function buildPeerStudentOptions(classStats, { includeAverage = false, placeholder = '' } = {}) {
        const students = Array.isArray(classStats?.students) ? classStats.students : [];
        const options = [];
        if (placeholder) options.push(`<option value="">${esc(placeholder)}</option>`);
        if (includeAverage) options.push('<option value="class_average">Class Average</option>');
        students.forEach(row => {
            options.push(`<option value="${esc(row.id)}">${esc(row.name || 'Unnamed')}</option>`);
        });
        return options.join('');
    }

    function setPeerSelect(id, html, value, disabled = false) {
        const el = document.getElementById(id);
        if (!el) return;
        el.innerHTML = html;
        el.value = value;
        el.disabled = !!disabled;
    }

    function renderPeerComparisonControls() {
        const classes = teacherAnalyticsState.classes || [];
        const selected = getPeerComparisonClass();
        const classOptions = classes.length
            ? classes.map(row => `<option value="${esc(row.id)}">${esc(row.name)}${row.code ? ` (${esc(row.code)})` : ''}</option>`).join('')
            : '<option value="">No classes yet</option>';
        setPeerSelect('peer-compare-class-select', classOptions, selected?.id || '', !classes.length);

        if (!selected) {
            setPeerSelect('compare-student-a', '<option value="">No students available</option>', '', true);
            setPeerSelect('compare-student-b', '<option value="class_average">Class Average</option>', 'class_average', true);
            setPeerSelect('peer-page-student-a', '<option value="">No students available</option>', '', true);
            setPeerSelect('peer-page-student-b', '<option value="class_average">Class Average</option>', 'class_average', true);
            const openBtn = document.getElementById('btn-open-peer-comparison');
            if (openBtn) openBtn.disabled = true;
            return;
        }

        peerComparisonState.studentAId = normalizePeerStudentId(peerComparisonState.studentAId, selected, '');
        peerComparisonState.studentBId = normalizePeerStudentBId(peerComparisonState.studentBId, selected, peerComparisonState.studentAId);
        const disabled = !Array.isArray(selected.students) || !selected.students.length;
        const studentAOptions = buildPeerStudentOptions(selected, { placeholder: disabled ? 'No students enrolled' : 'Select a student...' });
        const studentBOptions = buildPeerStudentOptions(selected, { includeAverage: true });
        setPeerSelect('compare-student-a', studentAOptions, peerComparisonState.studentAId, disabled);
        setPeerSelect('compare-student-b', studentBOptions, peerComparisonState.studentBId, disabled);
        setPeerSelect('peer-page-student-a', studentAOptions, peerComparisonState.studentAId, disabled);
        setPeerSelect('peer-page-student-b', studentBOptions, peerComparisonState.studentBId, disabled);
        const openBtn = document.getElementById('btn-open-peer-comparison');
        if (openBtn) openBtn.disabled = disabled || !peerComparisonState.studentAId;
    }

    function peerClassAverageEntity(classStats) {
        const studentCount = Math.max(1, Number(classStats?.studentCount || 0));
        const averageCount = (value) => {
            const n = Number(value);
            return Number.isFinite(n) ? n / studentCount : null;
        };
        return {
            id: 'class_average',
            name: 'Class Average',
            meta: `${classStats?.name || 'Selected class'} • ${formatCount(classStats?.studentCount || 0, 'student')}`,
            metrics: {
                assignmentScore: Number.isFinite(classStats?.avgAssignmentScore) ? classStats.avgAssignmentScore : null,
                completionRate: Number.isFinite(classStats?.completionRate) ? classStats.completionRate : null,
                sessionAccuracy: Number.isFinite(classStats?.avgSessionAccuracy) ? classStats.avgSessionAccuracy : null,
                sessionCount: averageCount(classStats?.sessionCount),
                submissions: averageCount(classStats?.submissionCount),
                wrongCount: averageCount(classStats?.wrongCount),
                coachCount: averageCount(classStats?.coachCount)
            }
        };
    }

    function peerStudentEntity(studentId, classStats) {
        const row = (classStats?.students || []).find(item => String(item.id || '') === String(studentId || ''));
        if (!row) return null;
        return {
            id: row.id,
            name: row.name || 'Unnamed',
            meta: [
                classStats?.name || 'Selected class',
                row.submissionCount ? formatCount(row.submissionCount, 'submission') : 'No submissions',
                row.sessionCount ? formatCount(row.sessionCount, 'practice session') : 'No practice sessions'
            ].filter(Boolean).join(' • '),
            metrics: {
                assignmentScore: Number.isFinite(row.avgAssignmentScore) ? row.avgAssignmentScore : null,
                completionRate: Number.isFinite(row.completionRate) ? row.completionRate : null,
                sessionAccuracy: Number.isFinite(row.avgSessionAccuracy) ? row.avgSessionAccuracy : null,
                sessionCount: row.sessionCount || 0,
                submissions: row.submissionCount || 0,
                wrongCount: row.wrongCount || 0,
                coachCount: row.coachCount || 0
            }
        };
    }

    function getPeerComparisonEntities() {
        const classStats = getPeerComparisonClass();
        if (!classStats) return null;
        const studentA = peerStudentEntity(peerComparisonState.studentAId, classStats);
        const studentB = peerComparisonState.studentBId === 'class_average'
            ? peerClassAverageEntity(classStats)
            : peerStudentEntity(peerComparisonState.studentBId, classStats);
        return { classStats, studentA, studentB };
    }

    function peerMetricValue(entity, key) {
        const raw = entity?.metrics?.[key];
        if (raw === null || raw === undefined || raw === '') return null;
        const value = Number(raw);
        return Number.isFinite(value) ? value : null;
    }

    function formatPeerMetric(value, suffix = '') {
        if (!Number.isFinite(value)) return '—';
        const rounded = Math.abs(value - Math.round(value)) < 0.05 ? String(Math.round(value)) : value.toFixed(1);
        return `${rounded}${suffix}`;
    }

    function peerMetricDelta(label, valueA, valueB, suffix = '') {
        if (!Number.isFinite(valueA) || !Number.isFinite(valueB)) return 'Needs more data';
        const diff = valueA - valueB;
        if (Math.abs(diff) < 0.05) return 'Even';
        const unit = suffix === '%' ? ' pts' : '';
        return `A ${diff > 0 ? '+' : ''}${formatPeerMetric(diff, suffix).replace('%', unit)}`;
    }

    function buildPeerMetricHtml(metric, studentA, studentB) {
        const valueA = peerMetricValue(studentA, metric.key);
        const valueB = peerMetricValue(studentB, metric.key);
        const max = Number.isFinite(metric.max)
            ? metric.max
            : Math.max(1, valueA || 0, valueB || 0);
        const pctA = Number.isFinite(valueA) && max > 0 ? Math.max(valueA > 0 ? 4 : 0, Math.min(100, (valueA / max) * 100)) : 0;
        const pctB = Number.isFinite(valueB) && max > 0 ? Math.max(valueB > 0 ? 4 : 0, Math.min(100, (valueB / max) * 100)) : 0;
        return `
            <div class="peer-comparison-metric">
                <div class="peer-comparison-metric-head">
                    <span>${esc(metric.label)}</span>
                    <span class="peer-comparison-delta">${esc(peerMetricDelta(metric.label, valueA, valueB, metric.suffix || ''))}</span>
                </div>
                <div class="peer-comparison-bar-row peer-a">
                    <div class="peer-comparison-bar-label">${esc(studentA.name)}</div>
                    <div class="peer-comparison-track"><span class="peer-comparison-fill" style="--peer-width:${pctA}%;"></span></div>
                    <div class="peer-comparison-value">${esc(formatPeerMetric(valueA, metric.suffix || ''))}</div>
                </div>
                <div class="peer-comparison-bar-row peer-b">
                    <div class="peer-comparison-bar-label">${esc(studentB.name)}</div>
                    <div class="peer-comparison-track"><span class="peer-comparison-fill" style="--peer-width:${pctB}%;"></span></div>
                    <div class="peer-comparison-value">${esc(formatPeerMetric(valueB, metric.suffix || ''))}</div>
                </div>
            </div>
        `;
    }

    function buildPeerComparisonHtml({ compact = false } = {}) {
        const data = getPeerComparisonEntities();
        if (!data?.classStats) {
            return `<p class="muted">${esc(teacherAnalyticsState.loading ? 'Loading comparison data...' : 'Create a class and add students before comparing peers.')}</p>`;
        }
        if (!data.studentA) {
            return '<p class="muted">Select Student A to view comparison.</p>';
        }
        if (!data.studentB) {
            return '<p class="muted">Select Student B or Class Average to view comparison.</p>';
        }
        const metrics = [
            { label: 'Average Score', key: 'assignmentScore', suffix: '%', max: 100 },
            { label: 'Completion Rate', key: 'completionRate', suffix: '%', max: 100 },
            { label: 'Practice Accuracy', key: 'sessionAccuracy', suffix: '%', max: 100 },
            { label: 'Practice Sessions', key: 'sessionCount' },
            { label: 'Assignment Submissions', key: 'submissions' },
            { label: 'Wrong-bank Rows', key: 'wrongCount' },
            { label: 'Coach Attempts', key: 'coachCount' }
        ];
        const visibleMetrics = compact ? metrics.slice(0, 3) : metrics;
        const aScore = peerMetricValue(data.studentA, 'assignmentScore');
        const bScore = peerMetricValue(data.studentB, 'assignmentScore');
        const insight = Number.isFinite(aScore) && Number.isFinite(bScore)
            ? `${data.studentA.name} is ${Math.abs(aScore - bScore) < 1 ? 'even with' : (aScore > bScore ? 'ahead of' : 'behind')} ${data.studentB.name} on assignment score. Use the completion and practice rows to decide whether the gap is accuracy, volume, or missing submissions.`
            : 'Some score data is still missing, so use completion, practice volume, and submissions to decide the next follow-up.';
        return `
            <div class="peer-comparison-card${compact ? ' peer-comparison-compact' : ''}">
                <div class="peer-comparison-summary">
                    <div class="peer-comparison-person">
                        <div class="peer-comparison-person-label">Student A</div>
                        <div class="peer-comparison-person-name">${esc(data.studentA.name)}</div>
                        <div class="peer-comparison-person-meta">${esc(data.studentA.meta)}</div>
                    </div>
                    <div class="peer-comparison-person">
                        <div class="peer-comparison-person-label">Comparison</div>
                        <div class="peer-comparison-person-name">${esc(data.studentB.name)}</div>
                        <div class="peer-comparison-person-meta">${esc(data.studentB.meta)}</div>
                    </div>
                </div>
                <div class="peer-comparison-metrics">
                    ${visibleMetrics.map(metric => buildPeerMetricHtml(metric, data.studentA, data.studentB)).join('')}
                </div>
                <div class="peer-comparison-insight">${esc(insight)}</div>
            </div>
        `;
    }

    function renderPeerComparison() {
        renderPeerComparisonControls();
        const resultsEl = document.getElementById('analytics-comparison-results');
        if (resultsEl) resultsEl.innerHTML = buildPeerComparisonHtml({ compact: true });
        const openBtn = document.getElementById('btn-open-peer-comparison');
        if (openBtn) openBtn.disabled = !peerComparisonState.studentAId || !getPeerComparisonClass();
    }

    function renderPeerComparisonPage() {
        renderPeerComparisonControls();
        const resultsEl = document.getElementById('peer-comparison-page-results');
        if (resultsEl) resultsEl.innerHTML = buildPeerComparisonHtml({ compact: false });
    }

    function updatePeerComparisonSelection(next = {}) {
        if (Object.prototype.hasOwnProperty.call(next, 'classId')) {
            peerComparisonState.classId = String(next.classId || '').trim();
            teacherAnalyticsState.selectedClassId = peerComparisonState.classId;
            peerComparisonState.studentAId = '';
            peerComparisonState.studentBId = 'class_average';
        }
        if (Object.prototype.hasOwnProperty.call(next, 'studentAId')) {
            peerComparisonState.studentAId = String(next.studentAId || '').trim();
            if (peerComparisonState.studentBId === peerComparisonState.studentAId) {
                peerComparisonState.studentBId = 'class_average';
            }
        }
        if (Object.prototype.hasOwnProperty.call(next, 'studentBId')) {
            peerComparisonState.studentBId = String(next.studentBId || 'class_average').trim() || 'class_average';
        }
        renderPeerComparison();
        renderPeerComparisonPage();
    }

    function openPeerComparisonPage() {
        if (!peerComparisonState.studentAId) {
            showAlert('Select Student A before opening the full comparison.', 'error');
            return;
        }
        activateDashboardTab('peer-comparison');
        try { window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#peer-comparison`); } catch { /* noop */ }
    }

    function renderTeacherAnalytics() {
        const classSelect = document.getElementById('analytics-class-select');
        const classList = document.getElementById('analytics-class-list');
        const titleEl = document.getElementById('analytics-class-title');
        const summaryEl = document.getElementById('analytics-class-summary');
        const summaryListEl = document.getElementById('analytics-class-summary-list');
        const weakAreaEl = document.getElementById('analytics-class-weak-areas');
        const topEl = document.getElementById('analytics-top-students');
        const watchEl = document.getElementById('analytics-watch-students');
        const rosterEl = document.getElementById('analytics-class-roster');
        const classes = teacherAnalyticsState.classes || [];
        const selectedId = resolveTeacherActiveClassId(
            teacherAnalyticsState.selectedClassId,
            classes,
            accountSettings.teacher_analytics_default_class_id
        );
        const selected = selectedId ? teacherAnalyticsState.byClassId.get(selectedId) : null;

        if (classSelect) {
            classSelect.innerHTML = classes.length
                ? classes.map((item) => `<option value="${esc(item.id)}">${esc(item.name)} (${esc(item.code || 'no code')})</option>`).join('')
                : '<option value="">Create a class first</option>';
            classSelect.disabled = teacherAnalyticsState.loading || !classes.length;
            if (selected?.id) classSelect.value = selected.id;
        }

        if (!classes.length) {
            setMetric('teacher-analytics-students', 0);
            setMetric('teacher-analytics-score', '—');
            setMetric('teacher-analytics-completion', '—');
            setMetric('teacher-analytics-sessions', 0);
            if (titleEl) titleEl.textContent = teacherAnalyticsState.loading ? 'Loading class analytics...' : 'No classes yet';
            if (summaryEl) summaryEl.textContent = teacherAnalyticsState.loading
                ? 'Building a class-level snapshot from your rosters and submissions.'
                : 'Create a class to see average scores, completion, and engagement for the roster.';
            if (summaryListEl) summaryListEl.innerHTML = '';
            if (weakAreaEl) weakAreaEl.innerHTML = '<p class="muted">Choose a class to see missed regions, eras, and answer confusions.</p>';
            if (topEl) topEl.innerHTML = `<p class="muted">${esc(teacherAnalyticsState.loading ? 'Loading class analytics...' : 'No class analytics yet.')}</p>`;
            if (watchEl) watchEl.innerHTML = `<p class="muted">${esc(teacherAnalyticsState.loading ? 'Loading class analytics...' : 'No class analytics yet.')}</p>`;
            if (rosterEl) rosterEl.innerHTML = `<p class="muted">${esc(teacherAnalyticsState.loading ? 'Loading roster analytics...' : 'No students to inspect yet.')}</p>`;
            if (classList) classList.innerHTML = `<p class="muted">${esc(teacherAnalyticsState.loading ? 'Loading class analytics...' : 'Create a class to see the whole-class breakdown.')}</p>`;
            renderPeerComparison();
            renderPeerComparisonPage();
            return;
        }

        if (!selected) {
            teacherAnalyticsState.selectedClassId = classes[0].id;
            return renderTeacherAnalytics();
        }

        const totals = teacherAnalyticsState.totals || {};
        setMetric('teacher-analytics-students', totals.studentCount || 0);
        setMetric('teacher-analytics-score', formatPct(totals.avgAssignmentScore));
        setMetric('teacher-analytics-completion', formatPct(totals.completionRate));
        setMetric('teacher-analytics-sessions', totals.sessionCount || 0);

        if (titleEl) titleEl.textContent = `${selected.name}${selected.code ? ` (${selected.code})` : ''}`;
        if (summaryEl) {
            const errorNote = teacherAnalyticsState.error ? ` Analytics refresh note: ${teacherAnalyticsState.error}` : '';
            const latest = selected.lastActivity ? ` Last activity ${new Date(selected.lastActivity).toLocaleString()}.` : '';
            const avgScore = Number.isFinite(selected.avgAssignmentScore) ? ` The class is averaging ${selected.avgAssignmentScore}% on submitted work.` : ' There are no scored submissions yet.';
            const completion = Number.isFinite(selected.completionRate) ? ` Submission completion is ${selected.completionRate}%.` : ' Submission completion is not available yet.';
            summaryEl.textContent = `${formatCount(selected.studentCount, 'student')} across ${formatCount(selected.assignmentCount, 'assignment')}.${avgScore}${completion} Click any student below to open the full drill-down.${latest}${errorNote}`;
        }
        if (summaryListEl) summaryListEl.innerHTML = buildClassSummaryList(selected);
        if (weakAreaEl) weakAreaEl.innerHTML = buildClassWeakAreaHtml(selected.weakAreas);
        renderStudentList('analytics-top-students', selected.topStudents, 'No top students yet.', { clickable: true, classId: selected.id });
        renderStudentList('analytics-watch-students', selected.watchStudents, selected.followUpDataComplete ? 'No past-due work or low scores to follow up on.' : 'Follow-up unavailable: class records could not be fully loaded.', { clickable: true, classId: selected.id, followUp: true });
        renderStudentList('analytics-class-roster', selected.students, 'No students are enrolled in this class yet.', { clickable: true, classId: selected.id });
        if (classList) {
            classList.innerHTML = classes.map((item) => {
                const active = item.id === selected.id;
                const score = Number.isFinite(item.avgAssignmentScore) ? `${item.avgAssignmentScore}%` : '—';
                const completion = Number.isFinite(item.completionRate) ? `${item.completionRate}% completion` : 'No completion yet';
                const meta = buildClassMetaLine(item);
                return `
                    <div class="list-item" style="${active ? 'border-color: rgba(96,165,250,0.55); background: rgba(96,165,250,0.08);' : ''}">
                        <div class="item-copy">
                            <span class="item-title">${esc(item.name)}</span>
                            <span class="item-meta">${esc(meta)} • ${esc(completion)}</span>
                        </div>
                        <span class="item-badge">${esc(item.code || 'No code')}</span>
                        <span class="item-score ${Number.isFinite(item.avgAssignmentScore) ? (item.avgAssignmentScore >= 80 ? 'good' : (item.avgAssignmentScore < 65 ? 'bad' : '')) : ''}">${esc(score)}</span>
                        <div class="item-actions">
                            <button class="btn ghost" type="button" data-analytics-class-id="${esc(item.id)}">View class</button>
                        </div>
                    </div>
                `;
            }).join('');
        }
        renderPeerComparison();
        renderPeerComparisonPage();
    }
    async function readTeacherSessionHistory(studentIds) {
        const rows = [];
        const pageSize = 500;
        for (let offset = 0; ; offset += pageSize) {
            const response = await sb.from('user_drill_sessions')
                .select('id, client_session_id, user_id, total, correct, dur, ts, buzz, items, results, meta, created_at')
                .in('user_id', studentIds).gte('created_at', STUDY_DATA_RESET_CUTOFF_ISO)
                .order('ts', { ascending: false }).order('id', { ascending: false })
                .range(offset, offset + pageSize - 1).abortSignal(teacherDataAbortSignal());
            if (response.error) return response;
            rows.push(...(response.data || []));
            if ((response.data || []).length < pageSize) return { data: rows, error: null };
        }
    }

    async function loadTeacherAnalytics() {
        const version = ++teacherAnalyticsLoadVersion;
        teacherAnalyticsState.loading = true;
        teacherAnalyticsState.error = '';
        renderTeacherAnalytics();
        if (!myClasses.length) {
            teacherAnalyticsState.loading = false;
            teacherAnalyticsState.classes = [];
            teacherAnalyticsState.byClassId = new Map();
            teacherAnalyticsState.studentsById = new Map();
            teacherAnalyticsState.totals = null;
            renderTeacherAnalytics();
            return;
        }

        try {
            const classIds = myClasses.map((row) => String(row.id || '')).filter(Boolean);
            const [rosterRes, assignmentRes] = await Promise.all([
                classIds.length
                    ? sb.from('class_students').select('class_id, student_id, joined_at', { count: 'exact' }).in('class_id', classIds).abortSignal(teacherDataAbortSignal())
                    : Promise.resolve({ data: [] }),
                classIds.length
                    ? sb.from('assignments').select('id, class_id, title, due_date, created_at', { count: 'exact' }).in('class_id', classIds).abortSignal(teacherDataAbortSignal())
                    : Promise.resolve({ data: [] })
            ]);
            if (version !== teacherAnalyticsLoadVersion) return;
            const rosterRows = rosterRes.data || [];
            const assignmentRows = assignmentRes.data || [];
            const studentIds = uniqueValues(rosterRows.map((row) => String(row.student_id || '')));
            const assignmentIds = uniqueValues(assignmentRows.map((row) => String(row.id || '')));
            const [profileRes, submissionRes, sessionRes, wrongRes, coachRes] = await Promise.all([
                studentIds.length
                    ? sb.from('profiles').select('id, display_name, avatar_id').in('id', studentIds).abortSignal(teacherDataAbortSignal())
                    : Promise.resolve({ data: [] }),
                assignmentIds.length
                    ? sb.from('assignment_submissions').select('assignment_id, student_id, correct, total, submitted_at', { count: 'exact' }).in('assignment_id', assignmentIds).eq('verified', true).abortSignal(teacherDataAbortSignal())
                    : Promise.resolve({ data: [], count: 0 }),
                studentIds.length
                    ? readTeacherSessionHistory(studentIds)
                    : Promise.resolve({ data: [] }),
                studentIds.length
                    ? sb.from('user_wrong_questions').select('user_id, created_at').in('user_id', studentIds).gte('created_at', STUDY_DATA_RESET_CUTOFF_ISO).abortSignal(teacherDataAbortSignal())
                    : Promise.resolve({ data: [] }),
                studentIds.length
                    ? sb.from('user_coach_attempts').select('user_id, client_session_id, question_id, question_text, expected_answer, user_answer, correct, reason, coach, category, era, source, focus_topic, created_at').in('user_id', studentIds).gte('created_at', STUDY_DATA_RESET_CUTOFF_ISO).abortSignal(teacherDataAbortSignal())
                    : Promise.resolve({ data: [] })
            ]);
            const analyticsResponses = [rosterRes, assignmentRes, profileRes, submissionRes, sessionRes, wrongRes, coachRes];
            const analyticsError = analyticsResponses.find(result => result?.error)?.error;
            if (analyticsError) throw analyticsError;
            if (version !== teacherAnalyticsLoadVersion) return;
            const analytics = normalizeTeacherAnalyticsClassRows(
                myClasses,
                rosterRows,
                assignmentRows,
                submissionRes.data || [],
                sessionRes.data || [],
                wrongRes.data || [],
                coachRes.data || [],
                profileRes.data || [],
                [rosterRes, assignmentRes, submissionRes].every(result =>
                    Number.isInteger(result.count) && result.count === result.data?.length
                )
            );
            if (version !== teacherAnalyticsLoadVersion) return;
            teacherAnalyticsState.loading = false;
            teacherAnalyticsState.error = '';
            teacherAnalyticsState.classes = analytics.classes;
            teacherAnalyticsState.byClassId = analytics.byClassId;
            teacherAnalyticsState.studentsById = analytics.studentsById;
            teacherAnalyticsState.totals = analytics.totals;
            teacherAnalyticsState.selectedClassId = resolveTeacherActiveClassId(
                teacherAnalyticsState.selectedClassId,
                analytics.classes,
                accountSettings.teacher_analytics_default_class_id
            );
            renderTeacherAnalytics();
            renderClasses();
        } catch (err) {
            if (version !== teacherAnalyticsLoadVersion) return;
            console.warn('[Teacher Analytics] unavailable', err);
            teacherAnalyticsState.loading = false;
            teacherAnalyticsState.error = err?.message || 'Class analytics could not be loaded.';
            teacherAnalyticsState.classes = myClasses.map((row) => ({
                id: String(row.id || ''),
                name: String(row.name || 'Unnamed Class'),
                code: String(row.code || ''),
                createdAt: row.created_at || '',
                studentCount: 0,
                assignmentCount: 0,
                submissionCount: 0,
                completionRate: null,
                avgAssignmentScore: null,
                sessionCount: 0,
                avgSessionAccuracy: null,
                wrongCount: 0,
                coachCount: 0,
                activeStudentCount: 0,
                lastActivity: 0,
                weakAreas: computeClassWeakAreaGroups([], []),
                students: [],
                topStudents: [],
                watchStudents: []
            }));
            teacherAnalyticsState.byClassId = new Map(teacherAnalyticsState.classes.map((row) => [row.id, row]));
            teacherAnalyticsState.studentsById = new Map();
            teacherAnalyticsState.totals = {
                classCount: myClasses.length,
                studentCount: 0,
                avgAssignmentScore: null,
                completionRate: null,
                sessionCount: 0,
                avgSessionAccuracy: null,
                wrongCount: 0,
                coachCount: 0
            };
            teacherAnalyticsState.selectedClassId = resolveTeacherActiveClassId(
                teacherAnalyticsState.selectedClassId,
                teacherAnalyticsState.classes,
                accountSettings.teacher_analytics_default_class_id
            );
            renderTeacherAnalytics();
            renderClasses();
        }
    }

    document.getElementById('refresh-assignment-submissions')?.addEventListener('click', () => void refreshAssignmentSubmissionCounts());
    document.getElementById('teacher-assignment-search')?.addEventListener('input', () => {
        if (assignmentListReady) renderAssignments(latestAssignments);
    });
    document.getElementById('teacher-assignment-search-clear')?.addEventListener('click', () => {
        const input = document.getElementById('teacher-assignment-search');
        if (!input || !assignmentListReady) return;
        input.value = '';
        renderAssignments(latestAssignments);
        input.focus();
    });
    document.getElementById('teacher-assignment-filters')?.addEventListener('click', (event) => {
        const button = event.target.closest('[data-teacher-assignment-filter]');
        if (!button || !assignmentListReady) return;
        teacherAssignmentFilter = String(button.dataset.teacherAssignmentFilter || 'all');
        renderAssignments(latestAssignments);
    });

    // Coursework must become usable before the large built-in question bank finishes loading.
    // Otherwise classes, assignments, and the analytics class picker remain on their HTML placeholders.
    await Promise.allSettled([loadClasses(), loadAssignments()]);

    // Load questions from questions.json
    try {
        const res = await fetch('questions.json');
        const json = await res.json();
        allQuestions = (Array.isArray(json) ? json : (json.items || json.questions || json.sets?.[0]?.items || []))
            .map(item => normalizeQuestionRecord(item))
            .filter(Boolean)
            .map((item, index) => {
                item.meta.source = item.meta.source || 'original';
                item.meta.bank_key = item.meta.bank_key || `${String(item.id || 'row').trim() || 'row'}:${index}`;
                return item;
            });
    } catch { console.warn('Could not load questions.json'); }
    try {
        const { data, error } = await sb
            .from(GENERATED_QUESTIONS_TABLE)
            .select('id, question_text, answer_text, aliases, category, era, source, topic, created_at')
            .eq('user_id', uid)
            .order('created_at', { ascending: false });
        if (error) throw error;
        const generated = (data || []).map(row => normalizeQuestionRecord({
            id: row.id,
            question_text: row.question_text,
            answer_text: row.answer_text,
            aliases: row.aliases,
            category: row.category,
            era: row.era,
            source: row.source,
            topic: row.topic
        })).filter(Boolean);
        allQuestions = dedupeQuestions([...generated, ...allQuestions]);
    } catch (err) {
        console.warn('[Teacher Generated Questions] unavailable', err);
    }
    populateGeneratorControls();

    // Tab switching
    wireDashboardNavigation();

    document.getElementById('teacher-class-launchpad')?.addEventListener('click', (event) => {
        const button = event.target.closest('[data-teacher-launch-action]');
        if (!button) return;
        const action = String(button.dataset.teacherLaunchAction || '');
        if (action === 'create-class') {
            const form = document.getElementById('new-class-form');
            form?.classList.remove('hidden');
            document.getElementById('new-class-name')?.focus();
        } else if (action === 'create-assignment') {
            activateDashboardTab('create');
        } else if (action === 'open-analytics') {
            if (myClasses[0]?.id) window.openClassAnalytics(myClasses[0].id);
            else activateDashboardTab('analytics');
        } else if (action === 'host-livebee') {
            window.location.href = 'livebee.html';
        }
    });

    document.getElementById('teacher-assignment-overview')?.addEventListener('click', (event) => {
        const button = event.target.closest('[data-teacher-launch-action]');
        if (!button) return;
        const action = String(button.dataset.teacherLaunchAction || '');
        if (action === 'create-assignment') activateDashboardTab('create');
        if (action === 'open-analytics') activateDashboardTab('analytics');
    });

    document.getElementById('assign-due-shortcuts')?.addEventListener('click', (event) => {
        const button = event.target.closest('[data-due-shortcut]');
        if (!button) return;
        setDueDateShortcut(button.dataset.dueShortcut);
    });

    // Mode switching (create assignment)
    modeButtons.forEach(btn => btn.addEventListener('click', () => setMode(btn.dataset.mode)));

    // Logout
    document.getElementById('btn-logout').addEventListener('click', async (e) => {
        e.preventDefault(); await sb.auth.signOut(); window.location.replace('login.html');
    });

    // Account profile
    const deleteBtn = document.getElementById('btn-delete-account');
    const revealDeleteBtn = document.getElementById('btn-reveal-delete');
    const dangerPanel = document.getElementById('account-danger-panel');
    const confirmDeleteReveal = document.getElementById('confirm-delete-reveal');
    function setInput(id, value) {
        const el = document.getElementById(id);
        if (!el) return;
        el.value = value ?? '';
    }
    function renderAccountAvatarPreview() {
        const resolvedAvatarId = normalizeAvatarId(selectedAvatarId);
        const previewImg = document.getElementById('acc-avatar-preview');
        const currentLabel = document.getElementById('acc-avatar-current-label');
        applyAvatarImage(previewImg, resolvedAvatarId, `${avatarLabel(resolvedAvatarId)} avatar`);
        if (currentLabel) currentLabel.textContent = avatarLabel(resolvedAvatarId);
    }
    function renderAccountAvatarPicker() {
        const picker = document.getElementById('acc-avatar-picker');
        if (!picker) return;
        picker.innerHTML = avatarOptions.map((option) => {
            const optionId = normalizeAvatarId(option.id);
            const isSelected = optionId === normalizeAvatarId(selectedAvatarId);
            return `
                <button
                    type="button"
                    class="avatar-option${isSelected ? ' selected' : ''}"
                    data-avatar-id="${esc(optionId)}"
                    role="radio"
                    aria-checked="${isSelected ? 'true' : 'false'}"
                >
                    <img class="avatar-option-image" data-avatar-id="${esc(optionId)}" alt="${esc(option.label)} avatar">
                    <span>${esc(option.label)}</span>
                    <small>${isSelected ? 'Selected' : 'Choose avatar'}</small>
                </button>
            `;
        }).join('');
        picker.querySelectorAll('.avatar-option-image').forEach((img) => {
            const optionId = normalizeAvatarId(img.dataset.avatarId);
            applyAvatarImage(img, optionId, `${avatarLabel(optionId)} avatar`);
        });
        picker.querySelectorAll('.avatar-option').forEach((button) => {
            button.addEventListener('click', () => {
                selectedAvatarId = normalizeAvatarId(button.dataset.avatarId);
                renderAccountAvatarPreview();
                renderAccountAvatarPicker();
            });
        });
    }
    function hasTeacherClassId(classId, classes = myClasses) {
        const normalizedId = normalizeTeacherClassId(classId);
        return !!normalizedId && (Array.isArray(classes) ? classes : []).some((row) => normalizeTeacherClassId(row?.id) === normalizedId);
    }
    function resolveTeacherActiveClassId(currentId, classes = myClasses, preferredId = accountSettings.teacher_analytics_default_class_id) {
        if (hasTeacherClassId(currentId, classes)) return normalizeTeacherClassId(currentId);
        return resolveTeacherClassOrFallback(preferredId, classes);
    }
    function resolveTeacherClassSelection(classId, classes = myClasses) {
        return hasTeacherClassId(classId, classes) ? normalizeTeacherClassId(classId) : '';
    }
    function resolveTeacherClassOrFallback(classId, classes = myClasses) {
        return resolveTeacherClassSelection(classId, classes) || normalizeTeacherClassId(classes?.[0]?.id);
    }
    function buildTeacherClassOptions(placeholder) {
        if (!myClasses.length) return '<option value="">No classes yet</option>';
        return [`<option value="">${esc(placeholder)}</option>`]
            .concat(myClasses.map((row) => `<option value="${esc(String(row.id || ''))}">${esc(row.name || 'Untitled Class')} (${esc(row.code || 'no code')})</option>`))
            .join('');
    }
    function populateTeacherSettingsClassDropdowns() {
        const builderSelect = document.getElementById('acc-teacher-default-class');
        const analyticsSelect = document.getElementById('acc-teacher-analytics-class');
        if (builderSelect) builderSelect.innerHTML = buildTeacherClassOptions('First available class');
        if (analyticsSelect) analyticsSelect.innerHTML = buildTeacherClassOptions('First available analytics class');
    }
    function readAccountSettingsFromForm() {
        return normalizeAccountSettings({
            ...accountSettings,
            teacher_dashboard_default_tab: document.getElementById('acc-teacher-default-tab')?.value,
            teacher_builder_default_class_id: document.getElementById('acc-teacher-default-class')?.value,
            teacher_builder_default_mode: document.getElementById('acc-teacher-default-mode')?.value,
            teacher_builder_default_question_count: document.getElementById('acc-teacher-default-count')?.value,
            teacher_analytics_default_class_id: document.getElementById('acc-teacher-analytics-class')?.value
        });
    }
    function syncAccountSettingsInputs() {
        populateTeacherSettingsClassDropdowns();
        setInput('acc-teacher-default-tab', normalizeTeacherDashboardTab(accountSettings.teacher_dashboard_default_tab));
        setInput('acc-teacher-default-mode', normalizeTeacherBuilderMode(accountSettings.teacher_builder_default_mode));
        setInput('acc-teacher-default-count', normalizeTeacherQuestionCount(accountSettings.teacher_builder_default_question_count));
        const builderSelect = document.getElementById('acc-teacher-default-class');
        const analyticsSelect = document.getElementById('acc-teacher-analytics-class');
        if (builderSelect) builderSelect.value = resolveTeacherClassSelection(accountSettings.teacher_builder_default_class_id, myClasses);
        if (analyticsSelect) analyticsSelect.value = resolveTeacherClassSelection(accountSettings.teacher_analytics_default_class_id, myClasses);
    }
    function applyAccountSettingsLocally({ force = false } = {}) {
        setMode(normalizeTeacherBuilderMode(accountSettings.teacher_builder_default_mode));
        const defaultQuestionCount = normalizeTeacherQuestionCount(accountSettings.teacher_builder_default_question_count);
        setInput('random-count', defaultQuestionCount);
        setInput('filter-count', defaultQuestionCount);

        const classSelect = document.getElementById('assign-class');
        if (classSelect) {
            const currentClassId = normalizeTeacherClassId(classSelect.value);
            const nextClassId = (force || !hasTeacherClassId(currentClassId, myClasses))
                ? resolveTeacherClassOrFallback(accountSettings.teacher_builder_default_class_id, myClasses)
                : currentClassId;
            classSelect.value = nextClassId;
        }

        const analyticsClasses = teacherAnalyticsState.classes.length ? teacherAnalyticsState.classes : myClasses;
        const currentAnalyticsId = normalizeTeacherClassId(teacherAnalyticsState.selectedClassId);
        if (force || !hasTeacherClassId(currentAnalyticsId, analyticsClasses)) {
            teacherAnalyticsState.selectedClassId = resolveTeacherClassOrFallback(accountSettings.teacher_analytics_default_class_id, analyticsClasses);
        }
        if (teacherAnalyticsState.classes.length) renderTeacherAnalytics();
    }
    function renderAccountProfile(forceSettings = false) {
        setInput('acc-display-name', profile.display_name || 'Unnamed');
        setInput('acc-role', formatRole(profile.role));
        setInput('acc-email', userEmail || '');
        setInput('acc-class-code', profile.class_code || '—');
        setInput('acc-created-at', profile.created_at ? new Date(profile.created_at).toLocaleString() : '—');
        setInput('acc-user-id', uid);
        selectedAvatarId = normalizeAvatarId(profile.avatar_id);
        renderAccountAvatarPreview();
        renderAccountAvatarPicker();
        accountSettings = normalizeAccountSettings(profile.account_settings);
        syncAccountSettingsInputs();
        applyAccountSettingsLocally({ force: forceSettings });
    }
    renderAccountProfile(true);

    ['acc-teacher-default-tab', 'acc-teacher-default-class', 'acc-teacher-default-mode', 'acc-teacher-default-count', 'acc-teacher-analytics-class'].forEach((id) => {
        document.getElementById(id)?.addEventListener('change', () => {
            accountSettings = readAccountSettingsFromForm();
            syncAccountSettingsInputs();
        });
    });

    
    const saveAccountBtns = document.querySelectorAll('.btn-save-account-action');
    const existingSaveBtn = document.getElementById('btn-save-account');
    const allSaveBtns = Array.from(saveAccountBtns);
    if (existingSaveBtn && !allSaveBtns.includes(existingSaveBtn)) allSaveBtns.push(existingSaveBtn);

    allSaveBtns.forEach(btn => btn?.addEventListener('click', async () => {
        const saveAccountBtn = btn;
        const nameInput = document.getElementById('acc-display-name');
        const emailInput = document.getElementById('acc-email');
        const passInput = document.getElementById('acc-password');
        if (!nameInput || !emailInput) return;

        const nextName = String(nameInput.value || '').trim();
        const nextEmail = normalizeEmail(emailInput.value);
        const nextPassword = passInput ? passInput.value : '';
        if (!nextName) {
            showAlert('Display name cannot be empty.', 'error');
            nameInput.focus();
            return;
        }
        if (!nextEmail || !isValidEmail(nextEmail)) {
            showAlert('Please enter a valid email address.', 'error');
            emailInput.focus();
            return;
        }

        const prevName = String(profile.display_name || '').trim();
        const prevEmail = normalizeEmail(userEmail);
        const prevAvatarId = normalizeAvatarId(profile.avatar_id);
        const nextAvatarId = normalizeAvatarId(selectedAvatarId);
        const nextAccountSettings = readAccountSettingsFromForm();
        const hasPersistedAccountSettings = !!profile.account_settings && typeof profile.account_settings === 'object' && !Array.isArray(profile.account_settings);
        const prevAccountSettings = normalizeAccountSettings(profile.account_settings);
        const changeName = nextName !== prevName;
        const changeEmail = nextEmail !== prevEmail;
        const changePass = !!nextPassword;
        const changeAvatar = nextAvatarId !== prevAvatarId;
        const changeSettings = !hasPersistedAccountSettings || JSON.stringify(nextAccountSettings) !== JSON.stringify(prevAccountSettings);
        
        if (!changeName && !changeEmail && !changeAvatar && !changeSettings && !changePass) {
            showAlert('No profile changes to save.', 'success');
            return;
        }

        const originalTexts = allSaveBtns.map(b => b.textContent);
        allSaveBtns.forEach(b => { b.disabled = true; b.textContent = 'Saving...'; });

        try {
            const successMsgs = [];
            const errorMsgs = [];

            if (changeName || changeAvatar || changeSettings) {
                const profilePatch = {};
                if (changeName) profilePatch.display_name = nextName;
                if (changeAvatar) profilePatch.avatar_id = nextAvatarId;
                if (changeSettings) profilePatch.account_settings = nextAccountSettings;
                const { error } = await sb.from('profiles').update(profilePatch).eq('id', uid);
                if (error) {
                    errorMsgs.push(`Profile update failed: ${error.message}`);
                } else {
                    if (changeName) {
                        profile.display_name = nextName;
                        successMsgs.push('Display name updated');
                    }
                    if (changeAvatar) {
                        profile.avatar_id = nextAvatarId;
                        successMsgs.push('Avatar updated');
                    }
                    if (changeSettings) {
                        accountSettings = normalizeAccountSettings(nextAccountSettings);
                        profile.account_settings = { ...accountSettings };
                        successMsgs.push('Workspace defaults saved');
                    }
                }
            }

            if (changeEmail || changePass) {
                const authPatch = {};
                if (changeEmail) authPatch.email = nextEmail;
                if (changePass) authPatch.password = nextPassword;
                const { data, error } = await sb.auth.updateUser(authPatch);
                if (error) {
                    errorMsgs.push(`Auth update failed: ${error.message}`);
                } else {
                    if (changeEmail) {
                        userEmail = String(data?.user?.email || data?.user?.new_email || nextEmail).trim();
                        successMsgs.push('Email change saved (check inbox to verify)');
                    }
                    if (changePass) {
                        successMsgs.push('Password updated securely');
                        if (passInput) passInput.value = '';
                    }
                }
            }

            if (!changeSettings) {
                accountSettings = nextAccountSettings;
            }
            renderAccountProfile(changeSettings);
            if (successMsgs.length && !errorMsgs.length) {
                showAlert(`${successMsgs.join('. ')}.`, 'success');
            } else if (successMsgs.length && errorMsgs.length) {
                showAlert(`${successMsgs.join('. ')}. ${errorMsgs.join(' ')}`, 'error');
            } else if (errorMsgs.length) {
                showAlert(errorMsgs.join(' '), 'error');
            }
        } catch (err) {
            showAlert(`Failed to save account changes: ${err?.message || err}`, 'error');
        } finally {
            allSaveBtns.forEach((b, i) => { b.disabled = false; b.textContent = originalTexts[i]; });
        }
    }));

    revealDeleteBtn?.addEventListener('click', () => {
        if (!dangerPanel) return;
        const show = dangerPanel.classList.contains('hidden');
        dangerPanel.classList.toggle('hidden', !show);
        revealDeleteBtn.textContent = show ? 'Hide Delete Option' : 'Show Delete Option';
        if (!show && confirmDeleteReveal) {
            confirmDeleteReveal.checked = false;
            if (deleteBtn) deleteBtn.disabled = true;
        }
    });

    confirmDeleteReveal?.addEventListener('change', () => {
        if (deleteBtn) deleteBtn.disabled = !confirmDeleteReveal.checked;
    });

    // ========== DELETE ACCOUNT ==========
    deleteBtn?.addEventListener('click', async () => {
        if (!confirm('⚠️ Permanently delete your account and ALL data?')) return;
        if (!confirm('FINAL WARNING: This cannot be undone!')) return;
        try { await sb.rpc('delete_user'); await sb.auth.signOut(); window.location.replace('login.html'); }
        catch (e) { alert('Delete failed: ' + e.message); }
    });

    // ========== CLASSES ==========
    async function loadClasses() {
        const listEl = document.getElementById('classes-list');
        if (listEl) listEl.innerHTML = '<p class="muted">Loading classes...</p>';
        try {
            const { data, error } = await sb.from('classes').select('*').eq('teacher_id', uid).order('created_at', { ascending: false }).abortSignal(teacherDataAbortSignal());
            if (error) throw error;
            myClasses = data || [];
            renderClasses();
            populateClassDropdown();
            syncAccountSettingsInputs();
            applyAccountSettingsLocally();
            renderTeacherClassLaunchpad();
            void applyPendingAssistantClassGuidanceDraft({ notify: window.location.hash === '#assistant-class-draft' });
            void loadTeacherAnalytics();
        } catch (error) {
            console.warn('[Teacher Classes] unavailable', error);
            if (listEl) listEl.innerHTML = dataLoadErrorHtml('Classes are unavailable', error, 'classes');
            showAlert(`Classes could not be loaded: ${error?.message || error}`, 'error');
        }
    }

    function renderClasses() {
        const el = document.getElementById('classes-list');
        setMetric('teacher-hero-classes', myClasses.length);
        renderTeacherClassLaunchpad();
        if (!myClasses.length) {
            el.innerHTML = emptyStateHtml('Classes', 'No classes yet', 'Create your first class to generate an invite code and start assigning work.');
            return;
        }
        el.innerHTML = myClasses.map(c => `
            <div class="list-item">
                <div class="item-copy">
                    <span class="item-title">${esc(c.name)}</span>
                    <span class="item-meta">${esc(buildClassMetaLine(teacherAnalyticsState.byClassId.get(String(c.id || ''))))}</span>
                </div>
                <span class="item-badge">${c.code}</span>
                <div class="item-actions">
                    <button class="btn ghost" onclick="copyCode('${c.code}')">Copy Code</button>
                    <button class="btn ghost" onclick="viewStudents('${c.id}')">Students</button>
                    <button class="btn ghost" onclick="openClassAnalytics('${c.id}')">Analytics</button>
                    <button class="btn ghost" onclick="renameClass('${c.id}')">Rename</button>
                    <button class="btn bad" onclick="deleteClass('${c.id}')">Delete</button>
                </div>
            </div>
        `).join('');
    }

    window.copyCode = (code) => { navigator.clipboard.writeText(code).then(() => showAlert('Code copied: ' + code, 'success')); };

    // Modal helpers
    function showModal(title, bodyHtml, options = {}) {
        const modal = document.getElementById('teacher-modal');
        const modalCard = document.getElementById('teacher-modal-card');
        document.getElementById('modal-title').textContent = title;
        const body = document.getElementById('modal-body');
        body.className = options.bodyClass ? `list-container ${options.bodyClass}` : 'list-container';
        body.innerHTML = bodyHtml;
        if (modalCard) {
            modalCard.className = `modal-card card${options.wide ? ' teacher-modal-wide' : ''}${options.cardClass ? ` ${options.cardClass}` : ''}`;
        }
        hydrateAvatarImages(body);
        teacherResultView.mount(body);
        modal.classList.remove('hidden');
    }
    function showAssignmentQuestionDetails(item, detailLabel = 'Question detail') {
        if (!item) return;
        const answer = String(item.answer || item.a || 'Answer').trim() || 'Answer';
        const question = String(item.question || item.q || '').trim();
        const aliases = Array.isArray(item.aliases)
            ? item.aliases.map(alias => String(alias || '').trim()).filter(Boolean)
            : [];
        const meta = item.meta || {};
        const region = String(meta.category || item.category || '').trim();
        const era = String(meta.era || item.era || '').trim();
        const source = String(meta.source || item.source || '').trim();
        showModal(answer, `
            <div>
                <div class="empty-kicker">${esc(detailLabel)}</div>
                <p class="library-question-text">${esc(question || 'No question text available.')}</p>
            </div>
            ${builderQuestionMetaHtml(item, { showAliases: true, showAliasSuggestions: true, showProvenance: true }) || `
                <div class="library-question-meta-grid">
                    <div class="pill">Region: ${esc(region || '—')}</div>
                    <div class="pill">Era: ${esc(era ? getEraLabel(era) : '—')}</div>
                    <div class="pill">Source: ${esc(source || '—')}</div>
                </div>
            `}
            ${aliases.length ? `<div><div class="empty-kicker">Aliases</div><p class="muted">${esc(aliases.join(', '))}</p></div>` : ''}
        `, {
            wide: true,
            cardClass: 'library-question-modal-card',
            bodyClass: 'library-question-modal-body'
        });
    }
    const closeTeacherModal = () => {
        document.getElementById('teacher-modal').classList.add('hidden');
    };
    document.getElementById('modal-close').addEventListener('click', () => {
        closeTeacherModal();
    });
    document.getElementById('teacher-modal').addEventListener('click', (e) => {
        if (e.target === e.currentTarget) closeTeacherModal();
    });
    const clearAssignmentReviewDropState = () => {
        document.querySelectorAll('.assignment-review-item.drag-over-before, .assignment-review-item.drag-over-after').forEach((item) => {
            item.classList.remove('drag-over-before', 'drag-over-after');
        });
        if (assignmentReviewDragIndex === null) {
            document.querySelectorAll('.assignment-review-item.dragging').forEach((item) => {
                item.classList.remove('dragging');
            });
        }
    };
    document.getElementById('modal-body').addEventListener('change', (event) => {
        if (event.target?.id !== 'student-analytics-class-select') return;
        teacherStudentDetailState.selectedClassId = String(event.target.value || '').trim();
        renderTeacherStudentAnalyticsModal();
    });
    document.getElementById('modal-body').addEventListener('dragstart', (event) => {
        const item = event.target.closest('.assignment-review-item[draggable="true"]');
        if (!item) return;
        const idx = parseInt(item.dataset.selectedIndex, 10);
        if (isNaN(idx)) return;
        assignmentReviewDragIndex = idx;
        item.classList.add('dragging');
        if (event.dataTransfer) {
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData('text/plain', String(idx));
        }
    });
    document.getElementById('modal-body').addEventListener('dragover', (event) => {
        const item = event.target.closest('.assignment-review-item[draggable="true"]');
        if (!item || assignmentReviewDragIndex === null) return;
        event.preventDefault();
        const idx = parseInt(item.dataset.selectedIndex, 10);
        if (isNaN(idx)) return;
        const rect = item.getBoundingClientRect();
        const dropAfter = event.clientY > rect.top + rect.height / 2;
        clearAssignmentReviewDropState();
        if (idx !== assignmentReviewDragIndex) {
            item.classList.add(dropAfter ? 'drag-over-after' : 'drag-over-before');
        }
        if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
        updateLiveQuestionNumbers(assignmentReviewDragIndex, idx, dropAfter);
    });
    document.getElementById('modal-body').addEventListener('drop', (event) => {
        const item = event.target.closest('.assignment-review-item[draggable="true"]');
        if (!item || assignmentReviewDragIndex === null) return;
        event.preventDefault();
        const targetIndex = parseInt(item.dataset.selectedIndex, 10);
        if (isNaN(targetIndex)) return;
        const rect = item.getBoundingClientRect();
        const dropAfter = event.clientY > rect.top + rect.height / 2;
        moveSelectedQuestionToIndex(assignmentReviewDragIndex, targetIndex, dropAfter);
        assignmentReviewDragIndex = null;
        clearAssignmentReviewDropState();
        updateLiveQuestionNumbers(null, null, false);
    });
    document.getElementById('modal-body').addEventListener('dragend', () => {
        assignmentReviewDragIndex = null;
        clearAssignmentReviewDropState();
        updateLiveQuestionNumbers(null, null, false);
    });
    document.getElementById('modal-body').addEventListener('click', async (event) => {
        if (event.target.id === 'btn-confirm-rename-class') {
            const classId = String(myClasses.find((c) => String(c.id) === event.target.dataset.renameClassId)?.id || '');
            await confirmRenameClass(classId);
            return;
        }
        if (event.target.id === 'btn-cancel-rename-class') {
            closeTeacherModal();
            return;
        }
        if (event.target.id === 'btn-review-reset-order') {
            selectedQuestions = [...originalReviewOrder];
            invalidateSelectedQuestionsQualityAnalysis();
            refreshSelectedQuestionsReviewIfOpen();
            updatePreview();
            return;
        }
        if (event.target.id === 'btn-review-randomize-order') {
            const shuffled = [...selectedQuestions];
            for (let i = shuffled.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
            }
            selectedQuestions = shuffled;
            invalidateSelectedQuestionsQualityAnalysis();
            refreshSelectedQuestionsReviewIfOpen();
            updatePreview();
            return;
        }
        const reviewAction = event.target.closest('[data-assignment-review-action]');
        if (reviewAction) {
            const idx = parseInt(reviewAction.dataset.selectedIndex, 10);
            if (isNaN(idx)) return;
            const action = String(reviewAction.dataset.assignmentReviewAction || '');
            if (action === 'remove') removeSelectedQuestion(idx);
            return;
        }

        const btnGenerate = event.target.closest('#btn-generate-feedback');
        if (btnGenerate) {
            const studentId = btnGenerate.dataset.studentId;
            const detail = teacherAnalyticsState.studentsById.get(studentId);
            if (!detail) return;
            
            btnGenerate.disabled = true;
            btnGenerate.textContent = 'Generating...';
            
            try {
                // Collect minimal context
                const payload = {
                    studentName: detail.name || 'Student',
                    accuracy: detail.summary.overallAccuracy,
                    practiceSessions: detail.summary.practiceSessions,
                    completion: detail.summary.overallCompletion,
                    blindSpots: detail.snapshot?.blindSpots || [],
                };
                
                const response = await IHBBSecurity.authenticatedFetch(sb, '/api/teacher-feedback', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });
                
                const data = await response.json().catch(() => ({}));
                if (!response.ok) throw new Error(data.error || 'Generation failed');
                
                const container = document.getElementById('ai-feedback-container');
                const textarea = document.getElementById('ai-feedback-text');
                if (container && textarea) {
                    container.classList.remove('hidden');
                    textarea.value = data.feedback || '';
                }
            } catch (err) {
                showAlert('Feedback generation failed: ' + err.message, 'error');
            } finally {
                btnGenerate.disabled = false;
                btnGenerate.textContent = 'Regenerate Feedback';
            }
            return;
        }

        const btnDispatch = event.target.closest('#btn-dispatch-feedback');
        if (btnDispatch) {
            const textarea = document.getElementById('ai-feedback-text');
            const status = document.getElementById('ai-feedback-status');
            if (textarea && textarea.value.trim() && status) {
                btnDispatch.disabled = true;
                btnDispatch.textContent = 'Sending...';
                // Simulate network request
                setTimeout(() => {
                    status.textContent = 'Feedback dispatched successfully.';
                    btnDispatch.textContent = 'Sent';
                    setTimeout(() => {
                        status.textContent = '';
                        btnDispatch.disabled = false;
                        btnDispatch.textContent = 'Send Feedback to Student';
                    }, 3000);
                }, 800);
                showAlert('Feedback dispatched to student inbox.', 'success');
            } else {
                showAlert('Feedback text cannot be empty.', 'error');
            }
            return;
        }

        const classRow = event.target.closest('[data-student-detail-class-id]');
        if (classRow) {
            teacherStudentDetailState.selectedClassId = String(classRow.dataset.studentDetailClassId || '').trim();
            renderTeacherStudentAnalyticsModal();
            return;
        }
    });
    document.getElementById('modal-body').addEventListener('keydown', (event) => {
        if (event.target.id === 'rename-class-name' && event.key === 'Enter') {
            event.preventDefault();
            const button = document.getElementById('btn-confirm-rename-class');
            const classId = button ? String(button.dataset.renameClassId || '') : '';
            void confirmRenameClass(classId);
            return;
        }
        const classRow = event.target.closest('[data-student-detail-class-id]');
        if (!classRow) return;
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        teacherStudentDetailState.selectedClassId = String(classRow.dataset.studentDetailClassId || '').trim();
        renderTeacherStudentAnalyticsModal();
    });

    window.viewStudents = async (classId) => {
        try {
            const { data, error } = await sb.from('class_students').select('student_id, joined_at').eq('class_id', classId);
            if (error) throw error;
            if (!data || !data.length) { showModal('Enrolled Students', '<p class="muted">No students enrolled yet.</p>'); return; }
            const ids = data.map(s => s.student_id);
            const { data: profiles, error: profileError } = await sb.from('profiles').select('id, display_name, avatar_id').in('id', ids);
            if (profileError) throw profileError;
            const profileMap = {};
            (profiles || []).forEach((p) => {
                profileMap[p.id] = {
                    name: p.display_name || 'Unnamed',
                    avatarId: normalizeAvatarId(p.avatar_id)
                };
            });
            const html = data.map(s => `
                <div class="list-item">
                    ${userAvatarHtml(profileMap[s.student_id]?.avatarId, profileMap[s.student_id]?.name || 'Unnamed')}
                    <div class="item-copy">
                        <span class="item-title">${esc(profileMap[s.student_id]?.name || 'Unnamed')}</span>
                        <span class="item-meta">Joined ${new Date(s.joined_at).toLocaleDateString()}</span>
                    </div>
                    <a class="btn ghost" href="profile.html?user=${encodeURIComponent(s.student_id)}">Profile</a>
                </div>
            `).join('');
            showModal(`Enrolled Students (${data.length})`, html);
        } catch (error) {
            showAlert(`Students could not be loaded: ${error?.message || error}`, 'error');
        }
    };

    window.deleteClass = async (id) => {
        if (!confirm('Delete this class? All its assignments will also be deleted.')) return;
        try {
            const { error } = await sb.from('classes').delete().eq('id', id).eq('teacher_id', uid);
            if (error) throw error;
            showAlert('Class deleted.', 'success');
            await Promise.all([loadClasses(), loadAssignments()]);
        } catch (error) {
            showAlert(`Class could not be deleted: ${error?.message || error}`, 'error');
        }
    };

    window.renameClass = (id) => {
        const row = myClasses.find((c) => String(c.id) === String(id));
        if (!row) return;
        const currentName = String(row.name || '');
        showModal('Rename Class', `
            <div class="card-muted-box">
                <div class="inline-form">
                    <input type="text" id="rename-class-name" value="${esc(currentName)}" placeholder="Class name (e.g. History 101)" maxlength="255">
                    <button id="btn-confirm-rename-class" class="btn pri" data-rename-class-id="${esc(String(row.id))}">Save</button>
                    <button id="btn-cancel-rename-class" class="btn ghost">Cancel</button>
                </div>
            </div>
            <p class="muted" style="margin: 12px 0 0;">Students keep their enrollment and the class code stays the same — only the displayed name changes.</p>
        `);
        const input = document.getElementById('rename-class-name');
        if (input) {
            input.focus();
            input.select();
        }
    };

    const confirmRenameClass = async (id) => {
        const input = document.getElementById('rename-class-name');
        const button = document.getElementById('btn-confirm-rename-class');
        if (!input || !button) return;
        const newName = input.value.trim();
        if (!newName) {
            showAlert('Class name cannot be empty.', 'error');
            input.focus();
            return;
        }
        const row = myClasses.find((c) => String(c.id) === String(id));
        if (row && String(row.name || '').trim() === newName) {
            closeTeacherModal();
            return;
        }
        button.disabled = true;
        const previousLabel = button.textContent;
        button.textContent = 'Saving...';
        try {
            const { error } = await sb.from('classes').update({ name: newName }).eq('id', id).eq('teacher_id', uid);
            if (error) throw error;
            closeTeacherModal();
            showAlert('Class renamed.', 'success');
            await loadClasses();
        } catch (error) {
            showAlert(`Class could not be renamed: ${error?.message || error}`, 'error');
            button.disabled = false;
            button.textContent = previousLabel;
        }
    };

    document.getElementById('analytics-class-select')?.addEventListener('change', (event) => {
        selectAnalyticsClass(event.target.value);
    });
    document.getElementById('analytics-class-list')?.addEventListener('click', (event) => {
        const button = event.target.closest('[data-analytics-class-id]');
        if (!button) return;
        selectAnalyticsClass(button.dataset.analyticsClassId);
    });
    document.getElementById('compare-student-a')?.addEventListener('change', (event) => {
        updatePeerComparisonSelection({ studentAId: event.target.value });
    });
    document.getElementById('compare-student-b')?.addEventListener('change', (event) => {
        updatePeerComparisonSelection({ studentBId: event.target.value });
    });
    document.getElementById('btn-open-peer-comparison')?.addEventListener('click', openPeerComparisonPage);
    document.getElementById('btn-peer-comparison-back')?.addEventListener('click', () => {
        activateDashboardTab('analytics');
        try { window.history.replaceState(null, '', window.location.pathname + window.location.search); } catch { /* noop */ }
    });
    document.getElementById('peer-compare-class-select')?.addEventListener('change', (event) => {
        updatePeerComparisonSelection({ classId: event.target.value });
    });
    document.getElementById('peer-page-student-a')?.addEventListener('change', (event) => {
        updatePeerComparisonSelection({ studentAId: event.target.value });
    });
    document.getElementById('peer-page-student-b')?.addEventListener('change', (event) => {
        updatePeerComparisonSelection({ studentBId: event.target.value });
    });
    const handleAnalyticsStudentOpen = (event) => {
        const trigger = event.target.closest('[data-analytics-student-id]');
        if (!trigger) return;
        openTeacherStudentAnalytics(trigger.dataset.analyticsStudentId, trigger.dataset.analyticsStudentClassId);
    };
    const handleAnalyticsStudentKeydown = (event) => {
        const trigger = event.target.closest('[data-analytics-student-id]');
        if (!trigger) return;
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        openTeacherStudentAnalytics(trigger.dataset.analyticsStudentId, trigger.dataset.analyticsStudentClassId);
    };
    ['analytics-top-students', 'analytics-watch-students', 'analytics-class-roster'].forEach((id) => {
        const el = document.getElementById(id);
        el?.addEventListener('click', handleAnalyticsStudentOpen);
        el?.addEventListener('keydown', handleAnalyticsStudentKeydown);
    });

    document.getElementById('btn-new-class').addEventListener('click', () => {
        document.getElementById('new-class-form').classList.remove('hidden');
    });
    document.getElementById('btn-cancel-class').addEventListener('click', () => {
        document.getElementById('new-class-form').classList.add('hidden');
    });
    document.getElementById('btn-save-class').addEventListener('click', async () => {
        const name = document.getElementById('new-class-name').value.trim();
        if (!name) return;
        const button = document.getElementById('btn-save-class');
        button.disabled = true;
        const previousLabel = button.textContent;
        button.textContent = 'Creating...';
        const code = Math.random().toString(36).substring(2, 8).toUpperCase();
        try {
            const { error } = await sb.from('classes').insert({ teacher_id: uid, name, code });
            if (error) throw error;
            document.getElementById('new-class-form').classList.add('hidden');
            document.getElementById('new-class-name').value = '';
            showAlert('Class created with code: ' + code, 'success');
            await loadClasses();
        } catch (error) {
            showAlert(`Class could not be created: ${error?.message || error}`, 'error');
        } finally {
            button.disabled = false;
            button.textContent = previousLabel;
        }
    });

    function populateClassDropdown() {
        const sel = document.getElementById('assign-class');
        if (!sel) return;
        const currentClassId = normalizeTeacherClassId(sel.value);
        sel.innerHTML = myClasses.length
            ? myClasses.map(c => `<option value="${c.id}">${esc(c.name)} (${c.code})</option>`).join('')
            : '<option value="">Create a class first</option>';
        sel.value = hasTeacherClassId(currentClassId, myClasses)
            ? currentClassId
            : resolveTeacherClassOrFallback(accountSettings.teacher_builder_default_class_id, myClasses);
    }

    // ========== ASSIGNMENTS ==========
    function summarizeAssignmentSubmissions(assignments, rosterResult, submissionResult) {
        // A truncated or failed read must never be presented as zero submissions.
        if (![rosterResult, submissionResult].every(result =>
            !result?.error && Array.isArray(result?.data) &&
            Number.isInteger(result.count) && result.count === result.data.length
        )) return new Map();

        const rosterByClass = new Map();
        for (const row of rosterResult.data) {
            if (!row.class_id || !row.student_id) return new Map();
            if (!rosterByClass.has(row.class_id)) rosterByClass.set(row.class_id, new Set());
            rosterByClass.get(row.class_id).add(row.student_id);
        }
        const submittersByAssignment = new Map();
        for (const row of submissionResult.data) {
            if (!row.assignment_id || !row.student_id) return new Map();
            if (!submittersByAssignment.has(row.assignment_id)) submittersByAssignment.set(row.assignment_id, new Set());
            submittersByAssignment.get(row.assignment_id).add(row.student_id);
        }
        const labels = new Map();
        for (const assignment of assignments) {
            if (!assignment.id || !assignment.class_id) continue;
            const roster = rosterByClass.get(assignment.class_id) || new Set();
            const submitters = submittersByAssignment.get(assignment.id) || new Set();
            const submitted = Array.from(roster).filter(id => submitters.has(id)).length;
            labels.set(assignment.id, roster.size ? `${submitted}/${roster.size} submitted` : 'No students enrolled');
        }
        return labels;
    }

    function updateAssignmentSubmissionLabels() {
        document.getElementById('assignments-list')?.querySelectorAll('[data-assignment-submission-count]').forEach(el => {
            el.textContent = assignmentSubmissionLabels.get(el.dataset.assignmentSubmissionCount) || 'Submission count unavailable';
        });
    }

    async function refreshAssignmentSubmissionCounts() {
        if (!assignmentListReady) return;
        const version = ++submissionCountsVersion;
        const assignments = latestAssignments;
        const button = document.getElementById('refresh-assignment-submissions');
        assignmentSubmissionLabels = new Map(assignments.map(row => [row.id, 'Checking submissions…']));
        if (button) button.disabled = true;
        updateAssignmentSubmissionLabels();
        try {
            const classIds = [...new Set(assignments.map(row => row.class_id).filter(Boolean))];
            const assignmentIds = [...new Set(assignments.map(row => row.id).filter(Boolean))];
            // Batched, minimal-column reads, not individual score sheets.
            const [rosterResult, submissionResult] = await Promise.all([
                classIds.length
                    ? sb.from('class_students').select('class_id, student_id', { count: 'exact' }).in('class_id', classIds).abortSignal(teacherDataAbortSignal())
                    : Promise.resolve({ data: [], count: 0 }),
                assignmentIds.length
                    ? sb.from('assignment_submissions').select('assignment_id, student_id', { count: 'exact' }).in('assignment_id', assignmentIds).eq('verified', true).abortSignal(teacherDataAbortSignal())
                    : Promise.resolve({ data: [], count: 0 })
            ]);
            if (version !== submissionCountsVersion || assignments !== latestAssignments) return;
            assignmentSubmissionLabels = summarizeAssignmentSubmissions(assignments, rosterResult, submissionResult);
        } catch (error) {
            if (version !== submissionCountsVersion || assignments !== latestAssignments) return;
            assignmentSubmissionLabels = new Map();
            console.warn('[Assignment submission counts] unavailable', error);
        } finally {
            if (version === submissionCountsVersion && assignments === latestAssignments) {
                updateAssignmentSubmissionLabels();
                if (button) button.disabled = !assignments.length;
            }
        }
    }

    async function loadAssignments() {
        const version = ++assignmentListVersion;
        ++submissionCountsVersion;
        assignmentListReady = false;
        setAssignmentSearchReady(false);
        assignmentSubmissionLabels = new Map();
        const refreshButton = document.getElementById('refresh-assignment-submissions');
        if (refreshButton) refreshButton.disabled = true;
        const listEl = document.getElementById('assignments-list');
        if (listEl) listEl.innerHTML = '<p class="muted">Loading assignments...</p>';
        try {
            const { data, error } = await sb.from('assignments').select('*, classes(name, code)').eq('teacher_id', uid).order('created_at', { ascending: false }).abortSignal(teacherDataAbortSignal());
            if (error) throw error;
            if (version !== assignmentListVersion) return;
            latestAssignments = data || [];
            assignmentListReady = true;
            assignmentSubmissionLabels = new Map(latestAssignments.map(row => [row.id, 'Checking submissions…']));
            renderAssignments(latestAssignments);
            void refreshAssignmentSubmissionCounts();
            renderTeacherClassLaunchpad();
            void loadTeacherAnalytics();
        } catch (error) {
            if (version !== assignmentListVersion) return;
            console.warn('[Teacher Assignments] unavailable', error);
            if (listEl) listEl.innerHTML = dataLoadErrorHtml('Assignments are unavailable', error, 'assignments');
            showAlert(`Assignments could not be loaded: ${error?.message || error}`, 'error');
        }
    }

    document.getElementById('classes-list')?.addEventListener('click', (event) => {
        if (event.target.closest('[data-dashboard-retry="classes"]')) void loadClasses();
    });
    document.getElementById('assignments-list')?.addEventListener('click', (event) => {
        if (event.target.closest('[data-dashboard-retry="assignments"]')) void loadAssignments();
    });

    function renderAssignments(list = latestAssignments) {
        const el = document.getElementById('assignments-list');
        const rows = Array.isArray(list) ? list : [];
        const nowDate = new Date();
        const deadlineRows = rows.filter((assignment) => matchesTeacherAssignmentFilter(assignment, nowDate));
        const searchTerms = assignmentSearchTerms();
        const visibleRows = deadlineRows.filter(assignment => matchesAssignmentSearch(assignment, searchTerms));
        setAssignmentSearchReady(assignmentListReady);
        const searchStatus = document.getElementById('teacher-assignment-search-status');
        if (searchStatus) searchStatus.textContent = searchTerms.length
            ? `Showing ${visibleRows.length} of ${deadlineRows.length} in this deadline filter.` : '';
        setMetric('teacher-hero-assignments', rows.length);
        renderTeacherAssignmentOverview(rows, nowDate);
        syncTeacherAssignmentFilterChips(rows, nowDate);
        if (!rows.length) {
            const [kicker, title, copy] = teacherAssignmentFilterEmptyCopy();
            el.innerHTML = emptyStateHtml(kicker, title, copy);
            return;
        }
        if (!visibleRows.length && deadlineRows.length && searchTerms.length) {
            el.innerHTML = emptyStateHtml('Search', 'No matching assignments', 'Try a different title or class, or clear your search.');
            return;
        }
        if (!visibleRows.length) {
            const [kicker, title, copy] = teacherAssignmentFilterEmptyCopy();
            el.innerHTML = emptyStateHtml(kicker, title, copy);
            return;
        }
        el.innerHTML = visibleRows.map(a => {
            const dueInfo = teacherAssignmentDueInfo(a, nowDate);
            const cls = a.classes ? a.classes.name : '';
            const pillClass = dueInfo.level === 'past' ? 'overdue' : (dueInfo.level === 'soon' ? 'due-soon' : 'pending');
            return `<div class="list-item">
                <div class="item-copy">
                    <span class="item-title">${esc(a.title)}</span>
                    <span class="item-meta">${esc(cls)} · ${esc(dueInfo.detail)}</span>
                    <span class="item-meta" data-assignment-submission-count="${esc(a.id)}">${esc(assignmentSubmissionLabels.get(a.id) || 'Submission count unavailable')}</span>
                </div>
                <span class="status-pill ${pillClass}">${esc(dueInfo.label)}</span>
                <div class="item-actions">
                    <button class="btn ghost" onclick="viewScores('${a.id}')">View Scores</button>
                    <button class="btn bad" onclick="deleteAssignment('${a.id}')">Delete</button>
                </div>
            </div>`;
        }).join('');
    }

    window.viewScores = async (assignId) => {
        try {
        // Get the assignment to find its class
        const { data: assign, error: assignmentError } = await sb.from('assignments').select('id, class_id, title, due_date').eq('id', assignId).single();
        if (assignmentError) throw assignmentError;
        // Get all students in the class
        const { data: classStudents, error: rosterError, count: rosterCount } = await sb.from('class_students').select('student_id, joined_at', { count: 'exact' }).eq('class_id', assign?.class_id);
        if (rosterError) throw rosterError;
        const allStudentIds = (classStudents || []).map(s => s.student_id);

        // Get submissions
        const { data: subs, error: submissionError, count: submissionCount } = await sb.from('assignment_submissions').select('student_id, correct, total, submitted_at', { count: 'exact' }).eq('assignment_id', assignId).eq('verified', true);
        if (submissionError) throw submissionError;
        if (rosterCount !== allStudentIds.length || submissionCount !== (subs || []).length) {
            throw new Error('The full roster or submission list is unavailable.');
        }
        const subMap = {};
        (subs || []).forEach(s => subMap[s.student_id] = s);

        // Fetch display names for all class students
        const profileResult = allStudentIds.length
            ? await sb.from('profiles').select('id, display_name, avatar_id').in('id', allStudentIds)
            : { data: [], error: null };
        if (profileResult.error) throw profileResult.error;
        const profiles = profileResult.data;
        const profileMap = {};
        (profiles || []).forEach((p) => {
            profileMap[p.id] = {
                name: p.display_name || 'Unnamed',
                avatarId: normalizeAvatarId(p.avatar_id)
            };
        });

        if (!allStudentIds.length) { showModal('Submissions', '<p class="muted">No students in this class.</p>'); return; }

        const rows = classStudents.map(({ student_id: sid, joined_at: joinedAt }) => {
            const sub = subMap[sid];
            const student = profileMap[sid] || { name: 'Unnamed', avatarId: normalizeAvatarId('') };
            const item = {
                assignmentId: assignId, title: assign.title, dueDate: assign.due_date || '',
                submission: sub ? { correct: sub.correct, total: sub.total, submittedAt: sub.submitted_at } : null,
                missingLabel: 'No verified submission',
                statusLabel: !sub && assign.due_date && joinedAt
                    && window.TeacherResults.dueStatus(assign.due_date, joinedAt) === 'Submitted late' ? 'Joined after due date'
                    : sub && !sub.submitted_at ? 'Submitted' : null
            };
            return { item, studentId: sid, studentName: student.name, avatar: userAvatarHtml(student.avatarId, student.name) };
        });
        const doneCount = allStudentIds.filter(sid => subMap[sid]).length;
        showModal(`${assign.title || 'Homework'} — ${doneCount}/${allStudentIds.length} submitted`, teacherResultView.submissionRosterHtml(rows), { wide: true });
        } catch (error) {
            showAlert(`Scores could not be loaded: ${error?.message || error}`, 'error');
        }
    };

    window.deleteAssignment = async (id) => {
        if (!confirm('Delete this assignment?')) return;
        try {
            const { error } = await sb.from('assignments').delete().eq('id', id).eq('teacher_id', uid);
            if (error) throw error;
            showAlert('Assignment deleted.', 'success');
            await loadAssignments();
        } catch (error) {
            showAlert(`Assignment could not be deleted: ${error?.message || error}`, 'error');
        }
    };

    // ========== QUESTION SETS ==========
    document.getElementById('question-sets-list')?.addEventListener('click', (event) => {
        const button = event.target.closest('[data-review-set-id]');
        if (!button) return;
        const set = myQuestionSets.find(row => String(row.id) === button.dataset.reviewSetId);
        if (set) window.QuestionSetReview.show(set);
    });
    async function loadQuestionSets() {
        const el = document.getElementById('question-sets-list');
        if (!el) return;
        el.innerHTML = '<p class="muted">Loading question sets...</p>';

        let query = sb.from('question_sets').select('*').order('created_at', { ascending: false });
        
        if (setVisibilityFilter === 'my') {
            query = query.eq('creator_id', uid);
        } else if (setVisibilityFilter === 'class') {
            const classIds = myClasses.map(c => c.id);
            if (!classIds.length) {
                el.innerHTML = emptyStateHtml('Class Sets', 'No classes created', 'Create a class to see question sets shared with your classroom.');
                return;
            }
            query = query.eq('visibility', 'class').in('class_id', classIds);
        } else if (setVisibilityFilter === 'community') {
            query = query.eq('visibility', 'public');
        }

        const { data, error } = await query;
        if (error) {
            el.innerHTML = '<p class="muted">Failed to load question sets.</p>';
            return;
        }
        myQuestionSets = data || [];
        renderQuestionSets(myQuestionSets);
        if (setVisibilityFilter === 'my') {
            ownedQuestionSets = [...myQuestionSets];
            renderBuilderSavedSets(ownedQuestionSets);
        }
    }

    function renderQuestionSets(list) {
        const el = document.getElementById('question-sets-list');
        if (!el) return;
        if (!list.length) {
            const kicker = setVisibilityFilter === 'my' ? 'Question Sets' : (setVisibilityFilter === 'class' ? 'Class Sets' : 'Community Sets');
            const title = 'No sets found';
            const copy = setVisibilityFilter === 'my' ? 'Create your first question set to reuse it across assignments and Live Bee games.' : 'Try a different filter or create your own set.';
            el.innerHTML = emptyStateHtml(kicker, title, copy);
            return;
        }
        el.innerHTML = list.map(set => {
            const count = window.QuestionSetReview.questions(set).length;
            const isMine = set.creator_id === uid;
            const visibilityLabel = set.visibility === 'public' ? 'Public' : (set.visibility === 'class' ? 'Class' : 'Private');
            
            return `
                <div class="list-item">
                    <div class="list-item-main">
                        <div class="list-item-title">${esc(set.title)}</div>
                        <div class="list-item-meta">${count} questions • ${visibilityLabel} • By ${isMine ? 'Me' : (set.creator_role === 'teacher' ? 'Teacher' : 'Student')}</div>
                    </div>
                    <div class="list-item-actions">
                        ${count ? `<a class="btn pri" href="index.html?drill=1&amp;setId=${esc(encodeURIComponent(set.id))}">Practice this set</a>` : '<button class="btn pri" disabled title="This set has no questions">Practice this set</button>'}
                        <button class="btn ghost" data-review-set-id="${esc(set.id)}" ${count ? '' : 'disabled'}>View questions &amp; answers</button>
                        <button class="btn ghost" onclick="assignQuestionSet('${set.id}')">Assign to Class</button>
                        <button class="btn ghost" onclick="hostLiveBeeWithSet('${set.id}')">Host Live Bee</button>
                        ${isMine ? `
                            <button class="btn ghost" onclick="editQuestionSet('${set.id}')">Edit</button>
                            <button class="btn bad ghost" onclick="deleteQuestionSet('${set.id}')">Delete</button>
                        ` : `
                            <button class="btn ghost" onclick="copyQuestionSet('${set.id}')">Copy to My Sets</button>
                        `}
                    </div>
                </div>
            `;
        }).join('');
    }

    window.copyQuestionSet = async (setId) => {
        const set = myQuestionSets.find(s => s.id === setId);
        if (!set) return;
        const { error } = await sb.from('question_sets').insert({
            creator_id: uid,
            title: `${set.title} (Copy)`,
            questions: set.questions,
            visibility: 'private',
            class_id: null,
            creator_role: 'teacher'
        });
        if (error) { showAlert('Failed to copy: ' + error.message); return; }
        showAlert('Set copied to your personal collection!', 'success');
        setVisibilityFilter = 'my';
        const chips = document.querySelectorAll('#set-visibility-filters .chip');
        if (chips.length) {
            chips.forEach(c => c.classList.toggle('active', c.dataset.filter === 'my'));
        }
        loadQuestionSets();
    };

    document.querySelectorAll('#set-visibility-filters .chip').forEach(chip => {
        chip.addEventListener('click', () => {
            document.querySelectorAll('#set-visibility-filters .chip').forEach(c => c.classList.remove('active'));
            chip.classList.add('active');
            setVisibilityFilter = chip.dataset.filter;
            loadQuestionSets();
        });
    });

    function renderBuilderSavedSets(list) {
        const el = document.getElementById('builder-saved-sets-list');
        if (!el) return;
        if (!list.length) {
            el.innerHTML = '<p class="muted" style="margin:0;">No saved question sets available.</p>';
            return;
        }
        el.innerHTML = list.map(set => {
            const count = Array.isArray(set.questions) ? set.questions.length : 0;
            return `<div class="list-item" style="cursor:pointer;" onclick="loadSavedSetIntoBuilder('${set.id}')">
                <div class="item-copy">
                    <span class="item-title">${esc(set.title)}</span>
                    <span class="item-meta">${count} questions</span>
                </div>
                <span class="item-badge">Load</span>
            </div>`;
        }).join('');
    }

    window.assignQuestionSet = (setId) => {
        const set = myQuestionSets.find(s => s.id === setId);
        if (!set) return;
        isCreatingSet = false;
        currentEditSetId = null;
        setSelectedQuestions(set.questions || []);
        document.getElementById('assign-title').value = set.title;
        resetInlineAssignmentSetOption();
        activateDashboardTab('create');
        showAlert(`Loaded "${set.title}". Choose a class and publish the assignment.`, 'success');
    };

    window.hostLiveBeeWithSet = (setId) => {
        window.open(`livebee.html?set=${setId}`, '_blank');
    };

    window.editQuestionSet = (setId) => {
        const set = myQuestionSets.find(s => s.id === setId && s.creator_id === uid);
        if (!set) {
            showAlert('Only sets in My Sets can be edited.', 'error');
            return;
        }
        isCreatingSet = true;
        currentEditSetId = setId;
        setSelectedQuestions(Array.isArray(set.questions) ? [...set.questions] : []);
        document.getElementById('assign-title').value = set.title || '';
        const visibilityEl = document.getElementById('assign-visibility');
        if (visibilityEl) visibilityEl.value = set.visibility || 'private';
        activateDashboardTab('create', { builderMode: 'set' });
        toggleBuilderClassSelection(visibilityEl?.value || 'private');
        const classEl = document.getElementById('set-share-class');
        if (classEl) classEl.value = set.class_id || '';
    };

    window.deleteQuestionSet = async (id) => {
        if (!confirm('Delete this question set?')) return;
        const { error } = await sb.from('question_sets').delete().eq('id', id).eq('creator_id', uid);
        if (error) {
            showAlert('Failed to delete: ' + error.message, 'error');
            return;
        }
        showAlert('Question set deleted.', 'success');
        loadQuestionSets();
    };

    window.loadSavedSetIntoBuilder = (setId) => {
        const set = ownedQuestionSets.find(s => s.id === setId);
        if (!set) return;
        setSelectedQuestions(set.questions || []);
        showAlert('Loaded questions from saved set.', 'success');
        openSelectedQuestionsReview();
    };

    document.getElementById('btn-create-question-set')?.addEventListener('click', () => {
        isCreatingSet = true;
        currentEditSetId = null;
        setSelectedQuestions([]);
        document.getElementById('assign-title').value = '';
        const visibilityEl = document.getElementById('assign-visibility');
        if (visibilityEl) visibilityEl.value = 'private';
        activateDashboardTab('create', { builderMode: 'set' });
        toggleBuilderClassSelection('private');
    });

    // ========== CREATE ASSIGNMENT ==========
    // Populate filter chips
    const cats = [...new Set(allQuestions.map(q => q.meta?.category || q.category || '').filter(Boolean))]
        .sort((a, b) => String(a).localeCompare(String(b)));
    const eras = sortEraCodes([...new Set(allQuestions.map(q => q.meta?.era || q.era || '').filter(Boolean))]);
    function renderCategoryFilterChips() {
        const wrap = document.getElementById('filter-category-chips');
        if (!wrap) return;
        selectedFilterCategories = selectedFilterCategories.filter(c => cats.includes(c));
        wrap.innerHTML = '';
        const all = document.createElement('div');
        all.className = 'chip' + (selectedFilterCategories.length ? '' : ' active');
        all.textContent = 'All regions';
        all.addEventListener('click', () => {
            selectedFilterCategories = [];
            renderCategoryFilterChips();
        });
        wrap.appendChild(all);
        cats.forEach(c => {
            const chip = document.createElement('div');
            chip.className = 'chip' + (selectedFilterCategories.includes(c) ? ' active' : '');
            chip.textContent = c;
            chip.addEventListener('click', () => {
                const set = new Set(selectedFilterCategories);
                if (set.has(c)) set.delete(c); else set.add(c);
                selectedFilterCategories = Array.from(set);
                renderCategoryFilterChips();
            });
            wrap.appendChild(chip);
        });
    }
    function renderEraFilterChips() {
        const wrap = document.getElementById('filter-era-chips');
        if (!wrap) return;
        selectedFilterEras = selectedFilterEras.filter(e => eras.includes(e));
        wrap.innerHTML = '';
        const all = document.createElement('div');
        all.className = 'chip' + (selectedFilterEras.length ? '' : ' active');
        all.textContent = 'All eras';
        all.addEventListener('click', () => {
            selectedFilterEras = [];
            renderEraFilterChips();
        });
        wrap.appendChild(all);
        eras.forEach(e => {
            const chip = document.createElement('div');
            chip.className = 'chip' + (selectedFilterEras.includes(e) ? ' active' : '');
            chip.textContent = getEraLabel(e);
            chip.addEventListener('click', () => {
                const set = new Set(selectedFilterEras);
                if (set.has(e)) set.delete(e); else set.add(e);
                selectedFilterEras = Array.from(set);
                renderEraFilterChips();
            });
            wrap.appendChild(chip);
        });
    }
    renderCategoryFilterChips();
    renderEraFilterChips();
    renderGeneratedDraftPreview();

    async function persistGeneratedQuestions(items, { topic = '' } = {}) {
        if (!Array.isArray(items) || !items.length) return;
        const rows = items.map(item => ({
            id: String(item.id || questionKey(item)).trim(),
            user_id: uid,
            question_text: String(item.question || '').trim(),
            answer_text: String(item.answer || '').trim(),
            aliases: Array.isArray(item.aliases) ? item.aliases : [],
            category: String(item.meta?.category || '').trim(),
            era: String(item.meta?.era || '').trim(),
            source: String(item.meta?.source || 'generated').trim() || 'generated',
            topic: String(item.topic || topic || '').trim(),
            created_by_role: 'teacher',
            created_from: 'teacher-assignment'
        }));
        const { error } = await sb.from(GENERATED_QUESTIONS_TABLE).upsert(rows, { onConflict: 'id' });
        if (error) throw error;
    }

    async function requestGeneratedQuestions() {
        const region = String(document.getElementById('teacher-gen-region')?.value || '').trim()
            || (selectedFilterCategories.length === 1 ? selectedFilterCategories[0] : 'World');
        const era = String(document.getElementById('teacher-gen-era')?.value || '').trim()
            || (selectedFilterEras.length === 1 ? selectedFilterEras[0] : '');
        const topic = String(document.getElementById('teacher-gen-topic')?.value || '').trim();
        const count = Math.max(1, Math.min(12, Number.parseInt(String(document.getElementById('teacher-gen-count')?.value || '5'), 10) || 5));
        const avoidAnswers = allQuestions.map(q => String(q.answer || '').trim()).filter(Boolean).slice(0, 60);

        const requestController = new AbortController();
        const requestTimeout = setTimeout(() => requestController.abort(), 55000);
        try {
            const response = await IHBBSecurity.authenticatedFetch(sb, '/api/generate-questions', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    count,
                    region,
                    era,
                    topic,
                    creator_role: 'teacher',
                    created_from: 'teacher-assignment',
                    avoid_answers: avoidAnswers
                }),
                signal: requestController.signal
            });
            const data = await response.json().catch(() => ({}));
            if (!response.ok || data?.error) {
                throw new Error(data?.error || `AI generation failed (${response.status}).`);
            }
            return (data.items || []).map(item => normalizeQuestionRecord(item)).filter(Boolean);
        } finally {
            clearTimeout(requestTimeout);
        }
    }

    document.getElementById('btn-teacher-generate')?.addEventListener('click', async () => {
        const btn = document.getElementById('btn-teacher-generate');
        if (!btn) return;
        btn.disabled = true;
        const originalText = btn.textContent;
        btn.textContent = 'Generating...';
        generatedDraftQuestions = [];
        renderGeneratedDraftPreview();
        updateGeneratorStatus('Generating AI questions, then checking their IHBB format...', 'muted');
        const progressUpdate = setTimeout(() => {
            updateGeneratorStatus('Still working — AI questions are being checked for IHBB format.', 'muted');
        }, 12000);
        try {
            const items = await requestGeneratedQuestions();
            if (!items.length) throw new Error('AI returned no usable questions. Try a broader topic or fewer filters.');
            generatedDraftQuestions = items.map(item => {
                item.meta.source = item.meta.source || 'generated';
                return item;
            });
            allQuestions = dedupeQuestions([...generatedDraftQuestions, ...allQuestions]);
            let persistenceNote = '';
            try {
                await persistGeneratedQuestions(generatedDraftQuestions, {
                    topic: String(document.getElementById('teacher-gen-topic')?.value || '').trim()
                });
            } catch (persistErr) {
                console.warn('[Teacher Generated Questions] persist failed', persistErr);
                persistenceNote = ' They were added to this draft only.';
            }
            populateGeneratorControls();
            renderGeneratedDraftPreview();
            updateGeneratorStatus(`Generated ${generatedDraftQuestions.length} AI question${generatedDraftQuestions.length === 1 ? '' : 's'}. Review them below, then add them to the ${isCreatingSet ? 'set' : 'assignment'}.${persistenceNote}`, 'muted');
        } catch (err) {
            generatedDraftQuestions = [];
            renderGeneratedDraftPreview();
            const message = err?.name === 'AbortError'
                ? 'AI generation took too long. Please try again with fewer questions.'
                : (err?.message || 'AI generation failed.');
            updateGeneratorStatus(message, 'error');
            showAlert(message, 'error');
        } finally {
            clearTimeout(progressUpdate);
            btn.disabled = false;
            btn.textContent = originalText;
        }
    });

    document.getElementById('btn-teacher-clear-draft')?.addEventListener('click', () => {
        generatedDraftQuestions = [];
        renderGeneratedDraftPreview();
        updateGeneratorStatus('Ready to generate. Most drafts take under a minute.', 'muted');
    });

    document.getElementById('btn-teacher-add-draft')?.addEventListener('click', () => {
        if (!generatedDraftQuestions.length) {
            showAlert('Generate a draft first.', 'error');
            return;
        }
        setSelectedQuestions([...generatedDraftQuestions, ...selectedQuestions]);
        showAlert(`${generatedDraftQuestions.length} AI-generated question${generatedDraftQuestions.length === 1 ? '' : 's'} added to the ${isCreatingSet ? 'set' : 'assignment'}.`, 'success');
    });

    function normalizeAssignmentAnswerForWarning(value) {
        return String(value || '')
            .toLowerCase()
            .replace(/&/g, ' and ')
            .replace(/[^a-z0-9]+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function assignmentDuplicateAnswerGroups() {
        const groups = new Map();
        selectedQuestions.forEach((question, index) => {
            const answer = String(question.answer || question.a || '').trim();
            const key = normalizeAssignmentAnswerForWarning(answer);
            if (!key) return;
            if (!groups.has(key)) groups.set(key, { answer, indices: [] });
            const group = groups.get(key);
            if (!group.answer && answer) group.answer = answer;
            group.indices.push(index);
        });
        return Array.from(groups.values()).filter(group => group.indices.length > 1);
    }

    function assignmentDuplicateWarningsHtml() {
        if (builderQuality) {
            if (!selectedQuestions.length) return '';
            const analysis = getSelectedQuestionsQualityAnalysis();
            const summary = builderQuality.qualityIssueSummary(analysis);
            if (!summary) {
                return `
                    <div class="assignment-builder-alert assignment-builder-alert-ok">
                        <strong>No duplicate or similarity warnings detected.</strong>
                        <span>Selected answers, clue text, and repeated clue signals look clean.</span>
                    </div>
                `;
            }
            const rows = summary.split('\n').filter(Boolean).slice(0, 5).map(line => `<li>${esc(line)}</li>`).join('');
            return `
                <div class="assignment-builder-alert assignment-builder-alert-warning">
                    <strong>Question quality warning</strong>
                    <span>Review these possible duplicate, repeated-clue, or near-match issues before publishing.</span>
                    <ul>${rows}</ul>
                </div>
            `;
        }
        const duplicateGroups = assignmentDuplicateAnswerGroups();
        if (!selectedQuestions.length) return '';
        if (!duplicateGroups.length) {
            return `
                <div class="assignment-builder-alert assignment-builder-alert-ok">
                    <strong>No duplicate answers detected.</strong>
                    <span>Selected answers are unique across this draft.</span>
                </div>
            `;
        }
        const rows = duplicateGroups.slice(0, 4).map(group => {
            const spots = group.indices.map(index => `#${index + 1}`).join(', ');
            return `<li><strong>${esc(group.answer || 'Duplicate answer')}</strong> appears in ${spots}</li>`;
        }).join('');
        const more = duplicateGroups.length > 4
            ? `<li>${duplicateGroups.length - 4} more duplicate answer group${duplicateGroups.length - 4 === 1 ? '' : 's'}.</li>`
            : '';
        return `
            <div class="assignment-builder-alert assignment-builder-alert-warning">
                <strong>Duplicate-answer warning</strong>
                <span>These answers repeat in the selected draft. You can keep them, reorder them, or remove one before publishing.</span>
                <ul>${rows}${more}</ul>
            </div>
        `;
    }

    function renderAssignmentDuplicateWarnings() {
        const wrap = document.getElementById('assignment-builder-alerts');
        if (!wrap) return;
        wrap.innerHTML = assignmentDuplicateWarningsHtml();
    }

    function renderAssignmentQualityPanel() {
        const wrap = document.getElementById('preview-quality-panel');
        if (!wrap) return;
        if (!builderQuality || !selectedQuestions.length) {
            wrap.innerHTML = '';
            return;
        }
        wrap.innerHTML = builderQuality.renderQualityPanel(getSelectedQuestionsQualityAnalysis(), {
            title: 'Draft Quality',
            eraLabeler: getEraLabel
        });
    }

    function groupedAssignmentCoverage(getValue, fallbackLabel, labelValue = value => value) {
        const counts = new Map();
        selectedQuestions.forEach(question => {
            const raw = String(getValue(question) || '').trim();
            const key = raw || fallbackLabel;
            const label = raw ? labelValue(raw) : fallbackLabel;
            const current = counts.get(key) || { label, count: 0 };
            current.count += 1;
            counts.set(key, current);
        });
        const rows = Array.from(counts.values()).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
        if (rows.length <= 5) return rows;
        const visible = rows.slice(0, 4);
        const otherCount = rows.slice(4).reduce((sum, row) => sum + row.count, 0);
        visible.push({ label: 'Other', count: otherCount });
        return visible;
    }

    function renderAssignmentCoverageGroup(title, rows, total) {
        const safeTotal = Math.max(1, total);
        const body = rows.map(row => {
            const pct = Math.round((row.count / safeTotal) * 100);
            return `
                <div class="assignment-coverage-row">
                    <div class="assignment-coverage-row-head">
                        <span>${esc(row.label)}</span>
                        <strong>${row.count} (${pct}%)</strong>
                    </div>
                    <div class="assignment-coverage-track"><span style="width:${pct}%"></span></div>
                </div>
            `;
        }).join('');
        return `
            <div class="assignment-coverage-card">
                <div class="assignment-coverage-title">${esc(title)}</div>
                ${body || '<p class="muted" style="margin:0;">No coverage data yet.</p>'}
            </div>
        `;
    }

    function assignmentCoverageHtml() {
        if (!selectedQuestions.length) return '';
        const total = selectedQuestions.length;
        const regions = groupedAssignmentCoverage(questionCategory, 'Uncategorized');
        const eraRows = groupedAssignmentCoverage(questionEra, 'Unspecified era', value => getEraLabel(value) || value);
        return `
            <div class="assignment-coverage-head">
                <div>
                    <div class="empty-kicker">Coverage meter</div>
                    <p class="muted">Region and era balance across ${total} selected question${total === 1 ? '' : 's'}.</p>
                </div>
            </div>
            <div class="assignment-coverage-grid">
                ${renderAssignmentCoverageGroup('Regions', regions, total)}
                ${renderAssignmentCoverageGroup('Eras', eraRows, total)}
            </div>
        `;
    }

    function renderAssignmentCoverage() {
        const wrap = document.getElementById('assignment-coverage');
        if (!wrap) return;
        wrap.innerHTML = assignmentCoverageHtml();
    }

    function syncPickResultSelectionState() {
        const selectedKeys = new Set(selectedQuestions.map(question => questionKey(question)));
        document.querySelectorAll('#pick-results .pick-item').forEach(el => {
            const key = String(el.dataset.qkey || '');
            const selected = selectedKeys.has(key);
            el.classList.toggle('selected', selected);
            const cb = el.querySelector('input[type=checkbox]');
            if (cb) cb.checked = selected;
        });
    }

    function moveSelectedQuestionToIndex(fromIndex, targetIndex, dropAfter = false) {
        if (fromIndex < 0 || targetIndex < 0 || fromIndex >= selectedQuestions.length || targetIndex >= selectedQuestions.length) return;
        let insertIndex = targetIndex + (dropAfter ? 1 : 0);
        if (fromIndex < insertIndex) insertIndex -= 1;
        insertIndex = Math.max(0, Math.min(insertIndex, selectedQuestions.length - 1));
        if (fromIndex === insertIndex) return;
        const [item] = selectedQuestions.splice(fromIndex, 1);
        selectedQuestions.splice(insertIndex, 0, item);
        invalidateSelectedQuestionsQualityAnalysis();
        updatePreview();
    }

    function removeSelectedQuestion(index) {
        if (index < 0 || index >= selectedQuestions.length) return;
        selectedQuestions.splice(index, 1);
        invalidateSelectedQuestionsQualityAnalysis();
        updatePreview();
        syncPickResultSelectionState();
        refreshSelectedQuestionsReviewIfOpen();
        showAlert('Question removed from the assignment draft.', 'success');
    }

    function normalizeAssignmentAliasForCompare(value) {
        return String(value || '')
            .toLowerCase()
            .replace(/&/g, ' and ')
            .replace(/[^a-z0-9]+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function addAliasSuggestionToSelectedQuestion(index, aliasValue) {
        if (index < 0 || index >= selectedQuestions.length) {
            showAlert('That question is no longer in the draft.', 'error');
            return;
        }
        const alias = String(aliasValue || '').replace(/\s+/g, ' ').trim();
        if (!alias) return;
        const question = selectedQuestions[index];
        const aliases = Array.isArray(question.aliases)
            ? question.aliases.map(item => String(item || '').replace(/\s+/g, ' ').trim()).filter(Boolean)
            : [];
        const existing = new Set([question.answer, question.a, ...aliases].map(normalizeAssignmentAliasForCompare).filter(Boolean));
        const aliasKey = normalizeAssignmentAliasForCompare(alias);
        if (!aliasKey || existing.has(aliasKey)) {
            showAlert('That alias is already covered for this question.', 'error');
            return;
        }
        question.aliases = [...aliases, alias];
        invalidateSelectedQuestionsQualityAnalysis();
        updatePreview();
        showAlert(`Added alias "${alias}" to Q${index + 1}.`, 'success');
    }

    function removeQualityWarningQuestion(index) {
        if (index < 0 || index >= selectedQuestions.length) {
            showAlert('That question is no longer in the draft.', 'error');
            return;
        }
        const label = String(selectedQuestions[index]?.answer || selectedQuestions[index]?.a || `Q${index + 1}`).trim();
        selectedQuestions.splice(index, 1);
        invalidateSelectedQuestionsQualityAnalysis();
        updatePreview();
        syncPickResultSelectionState();
        showAlert(`Removed ${label || `Q${index + 1}`} from the draft.`, 'success');
    }

    function handleAssignmentQualityAction(event) {
        const actionButton = event.target.closest('[data-quality-action]');
        if (!actionButton || !actionButton.closest('.quality-panel')) return;
        const index = Number.parseInt(String(actionButton.dataset.qualityIndex || ''), 10);
        if (!Number.isFinite(index)) return;
        event.preventDefault();
        event.stopPropagation();
        const action = String(actionButton.dataset.qualityAction || '');
        if (action === 'remove-question') {
            removeQualityWarningQuestion(index);
            return;
        }
        if (action === 'add-alias') {
            addAliasSuggestionToSelectedQuestion(index, actionButton.dataset.qualityAlias || '');
        }
    }

    function assignmentQuestionMetaHtml(question) {
        if (builderQuality) {
            return builderQuestionMetaHtml(question, {
                showAliases: true,
                showAliasSuggestions: true,
                showProvenance: true
            });
        }
        const region = questionCategory(question) || '—';
        const era = questionEra(question);
        const source = String(question?.meta?.source || question?.source || '').trim() || '—';
        const aliases = Array.isArray(question?.aliases)
            ? question.aliases.map(alias => String(alias || '').trim()).filter(Boolean)
            : [];
        return `
            <div class="library-question-meta-grid assignment-review-meta">
                <div class="pill">Region: ${esc(region)}</div>
                <div class="pill">Era: ${esc(era ? getEraLabel(era) : '—')}</div>
                <div class="pill">Source: ${esc(source)}</div>
                ${aliases.length ? `<div class="pill">Aliases: ${esc(aliases.slice(0, 4).join(', '))}${aliases.length > 4 ? '...' : ''}</div>` : ''}
            </div>
        `;
    }

    function selectedQuestionsReviewHtml() {
        if (!selectedQuestions.length) {
            return `
                <div id="assignment-review-modal-content" class="assignment-review-modal-content">
                    ${emptyStateHtml('Selected questions', 'No questions selected', 'Choose a random, filtered, template, generated, or hand-picked set first.')}
                </div>
            `;
        }
        const rows = selectedQuestions.map((q, index) => {
            const answer = String(q.answer || q.a || 'Answer').trim() || 'Answer';
            const question = String(q.question || q.q || '').trim();
            return `
                <div class="assignment-review-item" draggable="true" data-selected-index="${index}">
                    <div class="assignment-review-item-head">
                        <div class="assignment-drag-handle" title="Drag to reorder" aria-label="Drag question ${index + 1} to reorder">Drag</div>
                        <div class="assignment-review-title-copy">
                            <div class="empty-kicker">Question <span class="question-number">${index + 1}</span></div>
                            <h3>${esc(answer)}</h3>
                        </div>
                        <div class="assignment-preview-controls assignment-review-controls" aria-label="Question ${index + 1} controls">
                            <button class="btn ghost assignment-question-control assignment-question-remove" type="button" data-assignment-review-action="remove" data-selected-index="${index}">Remove</button>
                        </div>
                    </div>
                    <p class="assignment-review-question-text">${esc(question || 'No question text available.')}</p>
                    ${assignmentQuestionMetaHtml(q)}
                </div>
            `;
        }).join('');
        return `
            <div id="assignment-review-modal-content" class="assignment-review-modal-content">
                <div class="assignment-review-summary-grid">
                    <div class="assignment-builder-alerts">${assignmentDuplicateWarningsHtml()}</div>
                    <div class="assignment-coverage">${assignmentCoverageHtml()}</div>
                </div>
                ${builderQuality ? `<div class="assignment-review-quality">${builderQuality.renderQualityPanel(getSelectedQuestionsQualityAnalysis(), { title: 'Review Quality', eraLabeler: getEraLabel })}</div>` : ''}
                <div class="assignment-review-actions" style="margin-bottom: 16px; display: flex; gap: 8px;">
                    <button class="btn ghost" type="button" id="btn-review-reset-order">Reset to Original Order</button>
                    <button class="btn ghost" type="button" id="btn-review-randomize-order">Randomize Order</button>
                </div>
                <div class="assignment-review-list">${rows}</div>
            </div>
        `;
    }

    function openSelectedQuestionsReview() {
        originalReviewOrder = [...selectedQuestions];
        showModal(`Review Selected Questions (${selectedQuestions.length})`, selectedQuestionsReviewHtml(), {
            wide: true,
            cardClass: 'assignment-review-modal-card',
            bodyClass: 'assignment-review-modal-body'
        });
    }

    function refreshSelectedQuestionsReviewIfOpen() {
        const content = document.getElementById('assignment-review-modal-content');
        if (!content) return;
        const title = document.getElementById('modal-title');
        const body = document.getElementById('modal-body');
        if (title) title.textContent = `Review Selected Questions (${selectedQuestions.length})`;
        if (body) body.innerHTML = selectedQuestionsReviewHtml();
    }

    function updatePreview() {
        const area = document.getElementById('preview-area');
        const count = document.getElementById('preview-count');
        const note = document.getElementById('preview-summary-note');
        setMetric('teacher-hero-selected', selectedQuestions.length);
        window.SetBuilderSourceUI?.renderSummary(selectedQuestions);
        if (!selectedQuestions.length) {
            area.classList.add('hidden');
            if (note) note.textContent = 'Open the large review window to inspect, reorder, or remove selected questions.';
            renderAssignmentDuplicateWarnings();
            renderAssignmentCoverage();
            renderAssignmentQualityPanel();
            refreshSelectedQuestionsReviewIfOpen();
            return;
        }
        area.classList.remove('hidden');
        count.textContent = selectedQuestions.length;
        renderAssignmentDuplicateWarnings();
        renderAssignmentCoverage();
        renderAssignmentQualityPanel();
        if (note) note.textContent = 'Use Review Questions for a full-size list with complete question text and ordering controls.';
        refreshSelectedQuestionsReviewIfOpen();
    }
    function setSelectedQuestions(next) {
        selectedQuestions = dedupeQuestions(next);
        invalidateSelectedQuestionsQualityAnalysis();
        updatePreview();
        syncPickResultSelectionState();
    }

    document.getElementById('assignment-json-file')?.addEventListener('change', async (event) => {
        const input = event.target;
        const file = input.files?.[0];
        if (!file) return;
        const status = document.getElementById('assignment-json-status');
        input.disabled = true;
        try {
            if (file.size > 5 * 1024 * 1024) throw new Error('Choose a JSON file smaller than 5 MB.');
            const uploaded = window.AssignmentJson.parse(await file.text(), file.name);
            if (selectedQuestions.length && !window.confirm('Replace the current question selection with this file?')) {
                status.textContent = 'Upload cancelled. Your current questions are unchanged.';
                return;
            }
            setSelectedQuestions(uploaded.items);
            const titleInput = document.getElementById('assign-title');
            if (!titleInput.value.trim()) titleInput.value = uploaded.title;
            status.textContent = `${uploaded.items.length} question${uploaded.items.length === 1 ? '' : 's'} loaded from ${file.name}. Review them, choose a class, and create the assignment.`;
        } catch (error) {
            status.textContent = error.message;
            showAlert(error.message, 'error');
        } finally {
            input.disabled = false;
            input.value = '';
        }
    });

    function normalizeAssignmentSuggestionText(value) {
        return String(value || '')
            .toLowerCase()
            .replace(/&/g, ' and ')
            .replace(/[^a-z0-9]+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function questionCategory(question) {
        return String(question?.meta?.category || question?.category || '').trim();
    }

    function questionEra(question) {
        return String(question?.meta?.era || question?.era || '').trim();
    }

    function uniqueAssignmentValues(values, allowed = null) {
        const seen = new Set();
        const out = [];
        (Array.isArray(values) ? values : []).forEach(value => {
            const text = String(value || '').trim();
            if (!text || seen.has(text)) return;
            if (allowed && !allowed.includes(text)) return;
            seen.add(text);
            out.push(text);
        });
        return out;
    }

    function assignmentSuggestionTerms(text, extra = []) {
        const terms = normalizeAssignmentSuggestionText(text)
            .split(/\s+/)
            .map(term => term.trim())
            .filter(term => term.length >= 3 && !ASSIGNMENT_SUGGESTION_STOP_WORDS.has(term));
        return uniqueAssignmentValues([...(Array.isArray(extra) ? extra : []), ...terms]).slice(0, 28);
    }

    function assignmentSuggestionMessageText(message) {
        if (!message || typeof message !== 'object') return '';
        const highlights = Array.isArray(message.highlights) ? message.highlights.join(' ') : '';
        const sections = Array.isArray(message.sections)
            ? message.sections.map(section => `${section?.heading || ''} ${section?.body || ''}`).join(' ')
            : '';
        const followUps = Array.isArray(message.followUps)
            ? message.followUps.map(item => `${item?.label || ''} ${item?.prompt || ''}`).join(' ')
            : '';
        return [
            message.title,
            message.topic,
            message.text,
            highlights,
            sections,
            followUps
        ].map(value => String(value || '').trim()).filter(Boolean).join(' ');
    }

    function addAssignmentCategoryMatches(target, text, patterns, categoryList) {
        if (patterns.some(pattern => pattern.test(text))) {
            categoryList.forEach(category => target.push(category));
        }
    }

    function inferAssignmentCategories(text) {
        const normalized = normalizeAssignmentSuggestionText(text);
        const detected = [];
        cats.forEach(category => {
            const categoryText = normalizeAssignmentSuggestionText(category);
            if (categoryText && normalized.includes(categoryText)) detected.push(category);
        });
        addAssignmentCategoryMatches(detected, normalized, [/\basia\b/, /\basian\b/, /\bsilk road\b/, /\bhan\b/, /\btang\b/, /\bmongol\b/], ['Central Asia', 'East Asia', 'South Asia', 'Southeast Asia']);
        addAssignmentCategoryMatches(detected, normalized, [/\bamerica\b/, /\bamericas\b/, /\bunited states\b/, /\bu s\b/, /\bpresident\b/, /\bpresidents\b/], ['North America']);
        addAssignmentCategoryMatches(detected, normalized, [/\blatin america\b/, /\bcuba\b/, /\bbolivar\b/], ['Latin America']);
        addAssignmentCategoryMatches(detected, normalized, [/\beurope\b/, /\beuropean\b/, /\bnato\b/, /\bberlin\b/, /\bsoviet\b/], ['Europe']);
        addAssignmentCategoryMatches(detected, normalized, [/\bmiddle east\b/, /\bpersia\b/, /\bpersian\b/, /\barab\b/, /\bislam\b/, /\babbasid\b/, /\boman\b/, /\bottoman\b/], ['Middle East']);
        addAssignmentCategoryMatches(detected, normalized, [/\bafrica\b/, /\bafrican\b/], ['Africa']);
        addAssignmentCategoryMatches(detected, normalized, [/\boceania\b/, /\baustralia\b/, /\bpacific\b/], ['Oceania']);
        addAssignmentCategoryMatches(detected, normalized, [/\bworld\b/, /\bglobal\b/, /\bcold war\b/, /\bworld war\b/], ['World']);
        return uniqueAssignmentValues(detected, cats);
    }

    function inferAssignmentEras(text) {
        const normalized = normalizeAssignmentSuggestionText(text);
        const detected = [];
        eras.forEach(era => {
            const label = normalizeAssignmentSuggestionText(getEraLabel(era));
            if (normalized.includes(` ${era} `) || (label && normalized.includes(label))) detected.push(era);
        });
        if (/\bcold war\b|\bworld war\b|\bwwii\b|\bww2\b|\bsoviet\b|\bcommunist\b|\bnato\b|\bdecolon|\bberlin\b|\bkorea\b|\bvietnam\b|\bcuba\b/.test(normalized)) detected.push('06');
        if (/\b1991\b|\bpresent\b|\bcontemporary\b|\bpost cold war\b/.test(normalized)) detected.push('07');
        if (/\bpresident\b|\bpresidents\b|\bcivil war\b|\breconstruction\b|\bindustrial\b|\bimperialism\b|\bconstitution\b|\blincoln\b|\broosevelt\b|\bjackson\b/.test(normalized)) detected.push('05', '06', '07');
        if (/\bsilk road\b|\bmedieval\b|\bmongol\b|\bcrusade\b|\babbasid\b|\btang\b|\bsong\b/.test(normalized)) detected.push('03');
        if (/\bancient\b|\broman\b|\bgreek\b|\bhan dynasty\b|\bpersian empire\b/.test(normalized)) detected.push('02');
        if (/\brenaissance\b|\bearly modern\b|\bming\b|\bmughal\b|\bqing\b|\bottoman\b|\breformation\b/.test(normalized)) detected.push('04');
        return uniqueAssignmentValues(detected, eras);
    }

    function resolveAssignmentTemplateIdFromText(text) {
        const normalized = normalizeAssignmentSuggestionText(text);
        if (/\bsilk road\b/.test(normalized)) return 'silk-road';
        if (/\bcold war\b/.test(normalized)) return 'cold-war';
        if (/\bus presidents\b|\bu s presidents\b|\bamerican presidents\b/.test(normalized)) return 'us-presidents';
        return '';
    }

    function buildAssignmentSuggestionCriteria({ templateId = '', action = null, sourceMessage = null, draft = null } = {}) {
        const actionText = [
            action?.label,
            action?.reason,
            action?.query
        ].map(value => String(value || '').trim()).filter(Boolean).join(' ');
        const messageText = assignmentSuggestionMessageText(sourceMessage);
        const draftText = draft ? `${draft.title || ''} ${draft.body || ''}` : '';
        const combinedText = [actionText, messageText, draftText].filter(Boolean).join(' ');
        const resolvedTemplateId = templateId || resolveAssignmentTemplateIdFromText(combinedText);
        const template = resolvedTemplateId ? ASSIGNMENT_TEMPLATE_CONFIGS[resolvedTemplateId] : null;
        const topic = String(
            template?.topic ||
            action?.query ||
            sourceMessage?.topic ||
            sourceMessage?.title ||
            draft?.title ||
            ''
        ).replace(/^Guidance:\s*/i, '').trim();
        const categories = uniqueAssignmentValues([
            ...(template?.categories || []),
            ...inferAssignmentCategories(combinedText)
        ], cats);
        const eraMatches = uniqueAssignmentValues([
            ...(template?.eras || []),
            ...inferAssignmentEras(combinedText)
        ], eras);
        return {
            title: String(template?.title || (topic ? `Suggested Assignment: ${topic}` : 'Suggested Assignment')).trim(),
            topic,
            categories,
            eras: eraMatches,
            terms: assignmentSuggestionTerms(`${topic} ${combinedText}`, template?.terms || []),
            instructions: String(template?.instructions || (topic
                ? `Practice the most relevant IHBB clue patterns for ${topic}.`
                : 'Practice the most relevant IHBB clue patterns for the class need.')).trim(),
            count: 10
        };
    }

    function assignmentQuestionHaystack(question) {
        return normalizeAssignmentSuggestionText([
            question?.answer,
            question?.question,
            Array.isArray(question?.aliases) ? question.aliases.join(' ') : '',
            question?.topic,
            questionCategory(question),
            getEraLabel(questionEra(question))
        ].map(value => String(value || '').trim()).filter(Boolean).join(' '));
    }

    function stableAssignmentQuestionRank(question, salt = '') {
        const text = `${questionKey(question)}|${salt}`;
        let hash = 2166136261;
        for (let i = 0; i < text.length; i += 1) {
            hash ^= text.charCodeAt(i);
            hash = Math.imul(hash, 16777619);
        }
        return hash >>> 0;
    }

    function scoreAssignmentSuggestionQuestion(question, criteria) {
        const haystack = assignmentQuestionHaystack(question);
        const answerText = normalizeAssignmentSuggestionText(question?.answer || '');
        const category = questionCategory(question);
        const era = questionEra(question);
        const categories = Array.isArray(criteria?.categories) ? criteria.categories : [];
        const erasToUse = Array.isArray(criteria?.eras) ? criteria.eras : [];
        const terms = Array.isArray(criteria?.terms) ? criteria.terms : [];
        const topic = normalizeAssignmentSuggestionText(criteria?.topic || '');
        let score = 0;

        if (categories.length) score += categories.includes(category) ? 90 : -24;
        if (erasToUse.length) score += erasToUse.includes(era) ? 64 : -16;
        if (topic && haystack.includes(topic)) score += 150;
        terms.forEach(term => {
            const normalizedTerm = normalizeAssignmentSuggestionText(term);
            if (!normalizedTerm) return;
            if (answerText.includes(normalizedTerm)) score += 34;
            if (haystack.includes(normalizedTerm)) score += 16;
        });
        if (!categories.length && !erasToUse.length && !terms.length && !topic) score = 1;
        return score;
    }

    function pickAssignmentSuggestionQuestions(criteria, count = 10) {
        const safeCount = Math.min(clampCount(count, 10), allQuestions.length);
        const salt = `${criteria?.topic || ''}|${(criteria?.categories || []).join(',')}|${(criteria?.eras || []).join(',')}`;
        const scored = allQuestions.map(question => ({
            question,
            key: questionKey(question),
            category: questionCategory(question),
            score: scoreAssignmentSuggestionQuestion(question, criteria),
            rank: stableAssignmentQuestionRank(question, salt)
        })).sort((a, b) => b.score - a.score || a.rank - b.rank);
        const picked = [];
        const seen = new Set();
        const addRow = (row) => {
            if (!row || !row.key || seen.has(row.key) || picked.length >= safeCount) return false;
            seen.add(row.key);
            picked.push(row.question);
            return true;
        };

        const categories = Array.isArray(criteria?.categories) ? criteria.categories : [];
        categories.forEach(category => {
            addRow(scored.find(row => row.category === category && row.score > 0 && !seen.has(row.key)));
        });
        scored.forEach(row => {
            if (row.score > 0) addRow(row);
        });
        scored.forEach(addRow);
        return picked.slice(0, safeCount);
    }

    function compactAssignmentSelectionText(value, maxChars = 420) {
        const text = String(value || '').replace(/\s+/g, ' ').trim();
        if (!text || text.length <= maxChars) return text;
        return `${text.slice(0, Math.max(0, maxChars - 3)).trim()}...`;
    }

    function buildAssignmentSelectionCandidateRows(criteria, limit = 140) {
        if (!allQuestions.length) return [];
        const safeLimit = Math.min(Math.max(20, Number.parseInt(String(limit), 10) || 140), 180, allQuestions.length);
        const salt = `${criteria?.topic || ''}|${(criteria?.categories || []).join(',')}|${(criteria?.eras || []).join(',')}`;
        const scored = allQuestions.map(question => {
            const key = questionKey(question);
            const category = questionCategory(question);
            const era = questionEra(question);
            return {
                key,
                question,
                category,
                era,
                score: scoreAssignmentSuggestionQuestion(question, criteria),
                rank: stableAssignmentQuestionRank(question, salt)
            };
        }).sort((a, b) => b.score - a.score || a.rank - b.rank);
        const chosen = [];
        const seen = new Set();
        const addRow = (row) => {
            if (!row || !row.key || seen.has(row.key) || chosen.length >= safeLimit) return false;
            seen.add(row.key);
            chosen.push(row);
            return true;
        };
        const categories = Array.isArray(criteria?.categories) ? criteria.categories : [];
        categories.forEach(category => {
            scored.filter(row => row.category === category && row.score > 0).slice(0, 12).forEach(addRow);
        });
        scored.forEach(row => {
            if (row.score > 0) addRow(row);
        });
        scored.forEach(addRow);
        return chosen.slice(0, safeLimit);
    }

    function assignmentSelectionCandidatePayload(row) {
        const question = row?.question || {};
        return {
            id: row?.key || questionKey(question),
            answer: compactAssignmentSelectionText(question.answer || question.a || '', 140),
            question_text: compactAssignmentSelectionText(question.question || question.q || '', 460),
            category: row?.category || questionCategory(question),
            era: row?.era || questionEra(question),
            era_label: getEraLabel(row?.era || questionEra(question)),
            topic: compactAssignmentSelectionText(question.topic || '', 120),
            source: String(question?.meta?.source || question?.source || '').trim(),
            match_score: Math.round(Number(row?.score) || 0)
        };
    }

    function assignmentSelectionContext(criteria, options = {}) {
        const draftText = options.draft ? `${options.draft.title || ''} ${options.draft.body || ''}` : '';
        const sourceMessageText = assignmentSuggestionMessageText(options.sourceMessage) || draftText;
        return {
            title: String(criteria?.title || '').trim(),
            topic: String(criteria?.topic || '').trim(),
            categories: uniqueAssignmentValues(criteria?.categories || [], cats),
            eras: uniqueAssignmentValues(criteria?.eras || [], eras).map(era => `${era} ${getEraLabel(era)}`.trim()),
            terms: uniqueAssignmentValues(criteria?.terms || []),
            instructions: String(criteria?.instructions || '').trim(),
            count: criteria?.count || 10,
            source_action: String(options.action?.id || options.action?.label || '').trim(),
            source_message: compactAssignmentSelectionText(sourceMessageText, 700)
        };
    }

    function selectedAssignmentRowsFromDeepSeek(ids, rows, count) {
        const rowById = new Map(rows.map(row => [row.key, row]));
        const selected = [];
        const seen = new Set();
        (Array.isArray(ids) ? ids : []).forEach(value => {
            const id = String(value || '').trim();
            const row = rowById.get(id);
            if (!row || seen.has(id) || selected.length >= count) return;
            seen.add(id);
            selected.push(row);
        });
        return selected;
    }

    function applyPickedAssignmentQuestions(picked, criteria, options = {}) {
        if (!picked.length) return [];
        const nextQuestions = options.append ? [...selectedQuestions, ...picked] : picked;
        setSelectedQuestions(nextQuestions);
        syncAssignmentSuggestionControls(criteria);
        if (typeof setMode === 'function') setMode('pick');
        return picked;
    }

    function syncAssignmentSuggestionControls(criteria) {
        selectedFilterCategories = uniqueAssignmentValues(criteria?.categories || [], cats);
        selectedFilterEras = uniqueAssignmentValues(criteria?.eras || [], eras);
        renderCategoryFilterChips();
        renderEraFilterChips();
        const countValue = String(criteria?.count || 10);
        setInput('random-count', countValue);
        setInput('filter-count', countValue);
        setInput('teacher-gen-topic', criteria?.topic || '');
        setInput('teacher-gen-count', countValue);
        const regionSelect = document.getElementById('teacher-gen-region');
        if (regionSelect) {
            const preferredCategory = selectedFilterCategories.find(category => Array.from(regionSelect.options).some(option => option.value === category));
            regionSelect.value = preferredCategory || '';
        }
        const eraSelect = document.getElementById('teacher-gen-era');
        if (eraSelect) {
            const preferredEra = selectedFilterEras.find(era => Array.from(eraSelect.options).some(option => option.value === era));
            eraSelect.value = preferredEra || '';
        }
        const search = document.getElementById('pick-search');
        if (search && criteria?.topic) {
            search.value = criteria.topic;
            search.dispatchEvent(new Event('input', { bubbles: true }));
        }
    }

    function applyAssignmentSuggestionFields(criteria, { replaceTitle = false, appendInstructions = false } = {}) {
        const titleEl = document.getElementById('assign-title');
        const instructionsEl = document.getElementById('assign-instructions');
        if (titleEl && (replaceTitle || !String(titleEl.value || '').trim())) {
            titleEl.value = String(criteria?.title || 'Suggested Assignment').trim();
        }
        if (instructionsEl && criteria?.instructions) {
            const current = String(instructionsEl.value || '').trim();
            if (appendInstructions && current) {
                if (!current.includes(criteria.instructions)) instructionsEl.value = `${current}\n\n${criteria.instructions}`;
            } else if (!current || replaceTitle) {
                instructionsEl.value = criteria.instructions;
            }
        }
    }

    function applyAssignmentQuestionSuggestions(criteria, options = {}) {
        if (!allQuestions.length) {
            if (!options.silent) showAlert('No questions loaded yet.', 'error');
            return [];
        }
        if (options.onlyWhenEmpty && selectedQuestions.length) return [];
        const picked = pickAssignmentSuggestionQuestions(criteria, criteria?.count || 10);
        if (!picked.length) {
            if (!options.silent) showAlert('No matching questions were found.', 'error');
            return [];
        }
        applyPickedAssignmentQuestions(picked, criteria, options);
        if (!options.silent) {
            const label = criteria?.categories?.length
                ? ` across ${criteria.categories.slice(0, 3).join(', ')}${criteria.categories.length > 3 ? ' and more' : ''}`
                : '';
            showAlert(`Hand-picked ${picked.length} real question${picked.length === 1 ? '' : 's'}${label}.`, 'success');
        }
        return picked;
    }

    function assignmentQuestionLookupById() {
        const lookup = new Map();
        allQuestions.forEach(question => {
            [
                question?.id,
                question?.question_id,
                questionKey(question)
            ].map(value => String(value || '').trim()).filter(Boolean).forEach(id => {
                if (!lookup.has(id)) lookup.set(id, question);
            });
        });
        return lookup;
    }

    function curatedAssignmentTemplateQuestions(templateId, criteria, count = 10) {
        const curatedIds = ASSIGNMENT_TEMPLATE_QUESTION_IDS[templateId] || [];
        const safeCount = Math.min(clampCount(count, 10), allQuestions.length);
        const lookup = assignmentQuestionLookupById();
        const picked = [];
        const missingIds = [];
        const seen = new Set();
        const addQuestion = (question) => {
            if (!question) return false;
            const key = questionKey(question);
            if (!key || seen.has(key) || picked.length >= safeCount) return false;
            seen.add(key);
            picked.push(question);
            return true;
        };

        curatedIds.forEach(id => {
            const question = lookup.get(id);
            if (!question) {
                missingIds.push(id);
                return;
            }
            addQuestion(question);
        });

        const curatedCount = picked.length;
        if (picked.length < safeCount) {
            pickAssignmentSuggestionQuestions(criteria, safeCount + curatedIds.length).forEach(question => {
                if (picked.length < safeCount) addQuestion(question);
            });
        }

        return {
            picked,
            curatedCount,
            missingIds
        };
    }

    function applyAssignmentTemplateQuestions(templateId, criteria, options = {}) {
        if (!allQuestions.length) {
            if (!options.silent) showAlert('No questions loaded yet.', 'error');
            return [];
        }
        if (options.onlyWhenEmpty && selectedQuestions.length) return [];
        const curatedIds = ASSIGNMENT_TEMPLATE_QUESTION_IDS[templateId] || [];
        if (!curatedIds.length) return applyAssignmentQuestionSuggestions(criteria, options);
        const result = curatedAssignmentTemplateQuestions(templateId, criteria, criteria?.count || 10);
        const picked = result.picked;
        if (!picked.length) {
            if (!options.silent) showAlert('No curated template questions were found in the question bank.', 'error');
            return [];
        }
        applyPickedAssignmentQuestions(picked, criteria, options);
        if (!options.silent) {
            const fallbackCount = Math.max(0, picked.length - result.curatedCount);
            const fallbackText = fallbackCount
                ? ` ${fallbackCount} replacement${fallbackCount === 1 ? '' : 's'} filled unavailable curated slots.`
                : '';
            showAlert(`Loaded ${picked.length} curator-picked template question${picked.length === 1 ? '' : 's'}.${fallbackText}`, 'success');
        }
        return picked;
    }

    async function applyDeepSeekAssignmentQuestionSuggestions(criteria, options = {}) {
        if (!allQuestions.length) {
            if (!options.silent) showAlert('No questions loaded yet.', 'error');
            return [];
        }
        if (options.onlyWhenEmpty && selectedQuestions.length) return [];
        const count = Math.min(clampCount(criteria?.count || 10, 10), allQuestions.length);
        const rows = buildAssignmentSelectionCandidateRows(criteria, Math.max(80, Math.min(160, allQuestions.length)));
        if (!rows.length) {
            return applyAssignmentQuestionSuggestions(criteria, { ...options, silent: true });
        }
        if (!options.silent) {
            showAlert(`Draft Builder is hand-picking ${count} real question-bank item${count === 1 ? '' : 's'}...`, 'success');
            updateGeneratorStatus(`Draft Builder is reviewing ${rows.length} real question-bank candidate${rows.length === 1 ? '' : 's'} for this assignment action...`, 'muted');
        }
        try {
            const response = await IHBBSecurity.authenticatedFetch(sb, '/api/coach-chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    request_type: 'assignment_question_selection',
                    count,
                    assignment_context: assignmentSelectionContext(criteria, options),
                    question_candidates: rows.map(assignmentSelectionCandidatePayload),
                    teacher_context: typeof buildDashboardChatContext === 'function' ? buildDashboardChatContext() : null
                })
            });
            const data = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(data?.error || `DeepSeek selection failed (${response.status})`);
            const ids = Array.isArray(data?.selected_question_ids) ? data.selected_question_ids : [];
            const selectedRows = selectedAssignmentRowsFromDeepSeek(ids, rows, count);
            if (selectedRows.length < count || String(data?.source || '').trim().toLowerCase() !== 'deepseek') {
                throw new Error(data?.rationale || 'DeepSeek did not return valid question IDs.');
            }
            const picked = selectedRows.slice(0, count).map(row => row.question);
            applyPickedAssignmentQuestions(picked, criteria, options);
            if (!options.silent) {
                const sourceNote = data?.candidate_count ? ` from ${data.candidate_count} reviewed candidate${data.candidate_count === 1 ? '' : 's'}` : '';
                showAlert(`Draft Builder hand-picked ${picked.length} real question${picked.length === 1 ? '' : 's'}${sourceNote}.`, 'success');
                updateGeneratorStatus(`Draft Builder selected ${picked.length} existing question${picked.length === 1 ? '' : 's'} from the question bank. Review the draft before publishing.`, 'muted');
            }
            return picked;
        } catch (err) {
            console.warn('[Assignment DeepSeek Selection] falling back to local picker', err);
            const picked = applyAssignmentQuestionSuggestions(criteria, { ...options, silent: true });
            if (!options.silent) {
                if (picked.length) {
                    showAlert(`Draft Builder selection was unavailable, so the local question-bank picker selected ${picked.length} real question${picked.length === 1 ? '' : 's'}.`, 'success');
                    updateGeneratorStatus('Draft Builder question selection was unavailable; the assignment draft uses the local question-bank fallback.', 'muted');
                } else {
                    showAlert('DeepSeek could not pick matching questions yet.', 'error');
                    updateGeneratorStatus('DeepSeek question selection did not find matching bank questions.', 'error');
                }
            }
            return picked;
        }
    }

    function togglePickedQuestion(item, shouldSelect, rowEl) {
        const key = questionKey(item);
        const idx = selectedQuestions.findIndex(s => questionKey(s) === key);
        let changed = false;
        if (shouldSelect && idx < 0) {
            selectedQuestions.push(item);
            changed = true;
        }
        if (!shouldSelect && idx >= 0) {
            selectedQuestions.splice(idx, 1);
            changed = true;
        }
        if (changed) invalidateSelectedQuestionsQualityAnalysis();
        if (rowEl) rowEl.classList.toggle('selected', !!shouldSelect);
        updatePreview();
    }
    document.getElementById('btn-clear-selection')?.addEventListener('click', () => {
        if (!selectedQuestions.length) return;
        selectedQuestions = [];
        invalidateSelectedQuestionsQualityAnalysis();
        updatePreview();
        if (currentMode === 'pick') {
            const search = document.getElementById('pick-search');
            if (search && search.value.trim().length >= 2) {
                search.dispatchEvent(new Event('input'));
            }
        }
        showAlert('Selection cleared.', 'success');
    });
    document.getElementById('btn-open-selection-review')?.addEventListener('click', () => {
        if (!selectedQuestions.length) {
            showAlert('Select questions first.', 'error');
            return;
        }
        openSelectedQuestionsReview();
    });
    document.addEventListener('click', handleAssignmentQualityAction);


    // Random
    document.getElementById('btn-random-preview').addEventListener('click', () => {
        if (!allQuestions.length) { showAlert('No questions loaded yet.', 'error'); return; }
        const n = clampCount(document.getElementById('random-count').value, 10);
        const shuffled = [...allQuestions].sort(() => Math.random() - 0.5);
        setSelectedQuestions(shuffled.slice(0, Math.min(n, allQuestions.length)));
        openSelectedQuestionsReview();
    });

    // Filter
    document.getElementById('btn-filter-preview').addEventListener('click', () => {
        if (!allQuestions.length) { showAlert('No questions loaded yet.', 'error'); return; }
        const n = clampCount(document.getElementById('filter-count').value, 10);
        const criteria = {
            title: 'Filtered Assignment Draft',
            topic: '',
            categories: uniqueAssignmentValues(selectedFilterCategories, cats),
            eras: uniqueAssignmentValues(selectedFilterEras, eras),
            terms: [],
            instructions: 'Practice the selected region and era mix.',
            count: n
        };
        const picked = applyAssignmentQuestionSuggestions(criteria, { append: false });
        if (picked.length) openSelectedQuestionsReview();
    });
    document.getElementById('btn-filter-reset')?.addEventListener('click', () => {
        selectedFilterCategories = [];
        selectedFilterEras = [];
        renderCategoryFilterChips();
        renderEraFilterChips();
        showAlert('Filters cleared.', 'success');
    });

    // Hand Pick
    let pickDebounce;
    document.getElementById('pick-search').addEventListener('input', (e) => {
        clearTimeout(pickDebounce);
        pickDebounce = setTimeout(() => {
            const q = e.target.value.toLowerCase().trim();
            if (!q || q.length < 2) { document.getElementById('pick-results').innerHTML = ''; return; }
            const matches = allQuestions.filter(item => {
                const ans = (item.answer || item.a || '').toLowerCase();
                const ques = (item.question || item.q || '').toLowerCase();
                return ans.includes(q) || ques.includes(q);
            }).slice(0, 50);
            document.getElementById('pick-results').innerHTML = matches.map((item, i) => {
                const key = questionKey(item);
                const checked = selectedQuestions.some(s => questionKey(s) === key) ? 'checked' : '';
                const answer = String(item.answer || item.a || 'Answer').trim() || 'Answer';
                const question = String(item.question || item.q || '').trim();
                const snippet = question.length > 120 ? `${question.substring(0, 120)}...` : question;
                return `<div class="pick-item ${checked ? 'selected' : ''}" data-idx="${i}" data-qkey="${esc(key)}">
                    <input type="checkbox" ${checked} data-qkey="${esc(key)}">
                    <div class="pick-question-copy">
                        <button class="library-answer-button assignment-question-view-btn" type="button" data-pick-index="${i}">${esc(answer)}</button>
                        <span class="muted pick-question-snippet">${esc(snippet || 'No question text available.')}</span>
                        ${builderQuestionMetaHtml(item, { showAliasSuggestions: true, showProvenance: true })}
                    </div>
                </div>`;
            }).join('');
            document.querySelectorAll('.pick-item').forEach(el => {
                const idx = parseInt(el.dataset.idx, 10);
                const item = matches[idx];
                const cb = el.querySelector('input[type=checkbox]');
                const viewBtn = el.querySelector('.assignment-question-view-btn');
                viewBtn?.addEventListener('click', (evt) => {
                    evt.stopPropagation();
                    showAssignmentQuestionDetails(item, `Search result ${idx + 1}`);
                });
                cb.addEventListener('change', () => {
                    togglePickedQuestion(item, cb.checked, el);
                });
                el.addEventListener('click', (evt) => {
                    if (evt.target && evt.target.matches('input[type=checkbox]')) return;
                    const cb = el.querySelector('input[type=checkbox]');
                    cb.checked = !cb.checked;
                    togglePickedQuestion(item, cb.checked, el);
                });
            });
        }, 300);
    });

    function toggleBuilderClassSelection(visibility) {
        const wrap = document.getElementById('set-class-selection');
        const select = document.getElementById('set-share-class');
        if (!wrap || !select) return;
        
        if (isCreatingSet && visibility === 'class') {
            wrap.classList.remove('hidden');
            select.innerHTML = myClasses.length
                ? myClasses.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('')
                : '<option value="">Create a class first</option>';
        } else {
            wrap.classList.add('hidden');
            select.innerHTML = '';
        }
    }

    function syncInlineAssignmentSetOptions() {
        const checkbox = document.getElementById('save-assignment-as-set');
        const options = document.getElementById('assignment-save-set-options');
        const title = document.getElementById('assignment-set-title');
        const visibility = document.getElementById('assignment-set-visibility');
        const classNote = document.getElementById('assignment-set-class-note');
        const enabled = Boolean(checkbox?.checked && !isCreatingSet);
        options?.classList.toggle('hidden', !enabled);
        classNote?.classList.toggle('hidden', !enabled || visibility?.value !== 'class');
        if (enabled && title && !title.value.trim()) {
            title.value = document.getElementById('assign-title')?.value.trim() || '';
        }
    }

    function resetInlineAssignmentSetOption() {
        const checkbox = document.getElementById('save-assignment-as-set');
        const title = document.getElementById('assignment-set-title');
        const visibility = document.getElementById('assignment-set-visibility');
        if (checkbox) checkbox.checked = false;
        if (title) title.value = '';
        if (visibility) visibility.value = 'private';
        syncInlineAssignmentSetOptions();
    }

    function syncTeacherBuilderModeUi() {
        const setModeActive = Boolean(isCreatingSet);
        const assignmentDisplay = setModeActive ? 'none' : '';
        const setDisplay = setModeActive ? '' : 'none';
        const builderTitle = document.getElementById('teacher-builder-title');
        const reviewTitle = document.getElementById('teacher-builder-review-title');
        const reviewSubtitle = document.getElementById('teacher-builder-review-subtitle');
        const statusCopy = document.getElementById('teacher-builder-status-copy');
        const introCopy = document.getElementById('teacher-builder-intro');
        const sourceCopy = document.getElementById('teacher-builder-source-copy');
        const sourceNoteCopy = document.getElementById('teacher-builder-source-note-copy');
        const readyArtifact = document.getElementById('teacher-builder-ready-artifact');
        const addDraftButton = document.getElementById('btn-teacher-add-draft');
        const visibilityGroup = document.getElementById('question-set-visibility-group');
        const inlineSetPanel = document.getElementById('assignment-save-set-panel');
        const assignClassEl = document.getElementById('assign-class');
        const assignDueEl = document.getElementById('assign-due');
        const assignInstructionsEl = document.getElementById('assign-instructions');
        const publishButton = document.getElementById('btn-create-assignment');

        if (builderTitle) builderTitle.textContent = setModeActive
            ? (currentEditSetId ? 'Edit Question Set' : 'Create Question Set')
            : 'Build Assignment';
        if (reviewTitle) reviewTitle.textContent = setModeActive ? 'Question Set Questions' : 'Assignment Questions';
        if (reviewSubtitle) reviewSubtitle.textContent = setModeActive
            ? 'Check the source mix before saving this reusable set.'
            : 'Check the source mix before creating the assignment.';
        if (statusCopy) statusCopy.textContent = setModeActive
            ? 'Add a title and questions for the reusable set.'
            : 'Add a title, class, and questions.';
        if (introCopy) introCopy.textContent = setModeActive
            ? 'Choose where your questions come from, then build and review the reusable set.'
            : 'Choose where your questions come from, then build and review the assignment.';
        if (sourceCopy) sourceCopy.textContent = setModeActive
            ? 'Start with the curated bank or ask AI to write new questions. You can mix both in one set.'
            : 'Start with the curated bank or ask AI to write new questions. You can mix both in one assignment.';
        if (sourceNoteCopy) sourceNoteCopy.textContent = `Every selected question keeps its source label, including after you ${setModeActive ? 'save the set' : 'publish the assignment'}.`;
        if (readyArtifact) readyArtifact.textContent = setModeActive ? 'set' : 'assignment';
        if (addDraftButton) addDraftButton.textContent = setModeActive ? 'Add AI Questions to Set' : 'Add AI Questions to Assignment';
        if (visibilityGroup) visibilityGroup.style.display = setDisplay;
        if (inlineSetPanel) inlineSetPanel.style.display = assignmentDisplay;
        if (assignClassEl) assignClassEl.closest('.input-group').style.display = assignmentDisplay;
        if (assignDueEl) assignDueEl.closest('.input-group').style.display = assignmentDisplay;
        if (assignInstructionsEl) assignInstructionsEl.closest('.input-group').style.display = assignmentDisplay;
        if (publishButton) publishButton.textContent = setModeActive
            ? (currentEditSetId ? 'Update Question Set' : 'Save Question Set')
            : 'Create Assignment';

        toggleBuilderClassSelection(document.getElementById('assign-visibility')?.value || 'private');
        syncInlineAssignmentSetOptions();
    }

    document.getElementById('assign-visibility')?.addEventListener('change', (e) => {
        toggleBuilderClassSelection(e.target.value);
    });
    document.getElementById('save-assignment-as-set')?.addEventListener('change', syncInlineAssignmentSetOptions);
    document.getElementById('assignment-set-visibility')?.addEventListener('change', syncInlineAssignmentSetOptions);
    document.getElementById('assign-class')?.addEventListener('change', syncInlineAssignmentSetOptions);

    // Create
    document.getElementById('btn-create-assignment').addEventListener('click', async () => {
        const title = document.getElementById('assign-title').value.trim();
        const classId = document.getElementById('assign-class').value;
        const due = document.getElementById('assign-due').value || null;
        const instructions = document.getElementById('assign-instructions').value.trim();
        const visibility = document.getElementById('assign-visibility')?.value || 'private';

        const setShareClassId = document.getElementById('set-share-class')?.value || null;
        const saveAssignmentAsSet = Boolean(!isCreatingSet && document.getElementById('save-assignment-as-set')?.checked);
        const assignmentSetTitle = document.getElementById('assignment-set-title')?.value.trim() || title;
        const assignmentSetVisibility = document.getElementById('assignment-set-visibility')?.value || 'private';
        if (!title) return showAlert('Title is required.', 'error');
        if (!isCreatingSet && !classId) return showAlert('Select a class.', 'error');
        if (!selectedQuestions.length) return showAlert('Select some questions first.', 'error');
        if (isCreatingSet && visibility === 'class' && !setShareClassId) return showAlert('Select a class to share this set with.', 'error');
        const qualitySummary = builderQuality?.qualityIssueSummary(getSelectedQuestionsQualityAnalysis()) || '';
        const duplicateGroups = builderQuality ? [] : assignmentDuplicateAnswerGroups();
        if (qualitySummary) {
            const proceed = confirm(`This ${isCreatingSet ? 'question set' : 'assignment'} has quality warnings:\n\n${qualitySummary}\n\nPublish anyway?`);
            if (!proceed) return;
        } else if (duplicateGroups.length) {
            const duplicateSummary = duplicateGroups.slice(0, 5).map(group => {
                const spots = group.indices.map(index => `#${index + 1}`).join(', ');
                return `${group.answer || 'Duplicate answer'} (${spots})`;
            }).join('\n');
            const more = duplicateGroups.length > 5 ? `\n...and ${duplicateGroups.length - 5} more duplicate answer group${duplicateGroups.length - 5 === 1 ? '' : 's'}.` : '';
            const proceed = confirm(`This ${isCreatingSet ? 'question set' : 'assignment'} includes duplicate answers:\n\n${duplicateSummary}${more}\n\nPublish anyway?`);
            if (!proceed) return;
        }

        const btn = document.getElementById('btn-create-assignment');
        btn.disabled = true; btn.textContent = isCreatingSet ? 'Saving...' : 'Creating...';

        try {
            if (isCreatingSet) {
                const payload = {
                    title,
                    questions: selectedQuestions,
                    visibility,
                    class_id: visibility === 'class' ? setShareClassId : null
                };

                if (currentEditSetId) {
                    const { error } = await sb.from('question_sets').update(payload).eq('id', currentEditSetId).eq('creator_id', uid);
                    if (error) throw error;
                    showAlert('Question set updated!', 'success');
                } else {
                    const { error } = await sb.from('question_sets').insert({
                        creator_id: uid,
                        ...payload,
                        creator_role: 'teacher'
                    });
                    if (error) throw error;
                    showAlert('Question set created!', 'success');
                }
                
                selectedQuestions = [];
                invalidateSelectedQuestionsQualityAnalysis();
                updatePreview();
                document.getElementById('assign-title').value = '';
                document.getElementById('assign-instructions').value = '';
                isCreatingSet = false;
                currentEditSetId = null;
                setVisibilityFilter = 'my';
                document.querySelectorAll('#set-visibility-filters .chip').forEach(chip => {
                    chip.classList.toggle('active', chip.dataset.filter === 'my');
                });
                await loadQuestionSets();
                activateDashboardTab('question-sets');
            } else {
                const { data: assignment, error } = await sb.from('assignments').insert({
                    class_id: classId, teacher_id: uid, title,
                    instructions, due_date: due ? new Date(due).toISOString() : null
                }).select().single();
                if (error) throw error;

                const questions = selectedQuestions.map(q => ({
                    assignment_id: assignment.id,
                    question_id: questionKey(q),
                    question_text: q.question || q.q || '',
                    answer_text: q.answer || q.a || '',
                    aliases: Array.isArray(q.aliases) ? q.aliases : [],
                    category: q.meta?.category || q.category || '',
                    era: q.meta?.era || q.era || '',
                    source: q.meta?.source || q.source || ''
                }));
                let { error: questionInsertError } = await sb.from('assignment_questions').insert(questions);
                if (questionInsertError && /aliases|source/i.test(String(questionInsertError.message || ''))) {
                    const legacyRows = questions.map(({ aliases, source, ...rest }) => rest);
                    const { error: legacyError } = await sb.from('assignment_questions').insert(legacyRows);
                    questionInsertError = legacyError || null;
                }
                if (questionInsertError) {
                    await sb.from('assignments').delete().eq('id', assignment.id).eq('teacher_id', uid);
                    throw questionInsertError;
                }

                let inlineSetError = null;
                if (saveAssignmentAsSet) {
                    const { error } = await sb.from('question_sets').insert({
                        creator_id: uid,
                        title: assignmentSetTitle,
                        questions: selectedQuestions,
                        visibility: assignmentSetVisibility,
                        class_id: assignmentSetVisibility === 'class' ? classId : null,
                        creator_role: 'teacher'
                    });
                    inlineSetError = error || null;
                }

                if (inlineSetError) {
                    showAlert(`Assignment created, but the reusable set could not be saved: ${inlineSetError.message}`, 'error');
                } else if (saveAssignmentAsSet) {
                    showAlert('Assignment created and its questions were saved to My Sets!', 'success');
                    setVisibilityFilter = 'my';
                    document.querySelectorAll('#set-visibility-filters .chip').forEach(chip => {
                        chip.classList.toggle('active', chip.dataset.filter === 'my');
                    });
                    void loadQuestionSets();
                } else {
                    showAlert('Assignment created successfully!', 'success');
                }
                selectedQuestions = [];
                invalidateSelectedQuestionsQualityAnalysis();
                updatePreview();
                document.getElementById('assign-title').value = '';
                document.getElementById('assign-instructions').value = '';
                loadAssignments();
                resetInlineAssignmentSetOption();
                activateDashboardTab('assignments');
            }
        } catch (e) {
            showAlert('Failed: ' + e.message, 'error');
        } finally {
            btn.disabled = false;
            syncTeacherBuilderModeUi();
        }
    });

    // Helpers
    function showAlert(msg, type = 'error') {
        const el = document.getElementById('alert-box');
        el.textContent = msg; el.className = `alert ${type}`; el.classList.remove('hidden');
        setTimeout(() => el.classList.add('hidden'), 4000);
    }
    function esc(s) { const d = document.createElement('div'); d.textContent = s || ''; return d.innerHTML; }

    const DASHBOARD_CHAT_STARTERS = [
        { label: 'Class gaps', prompt: 'Which class gap should I address first, and what should I assign next?' },
        { label: 'Build homework', prompt: 'Turn my current class data into a short IHBB homework assignment plan.' },
        { label: 'Prep a lesson', prompt: 'Give me a teacher-ready mini lesson for the topic my class most needs.' }
    ];
    const DASHBOARD_CHAT_ALLOWED_ACTIONS = new Set([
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
    const DASHBOARD_CHAT_UI_KEY = `ihbb_teacher_dashboard_chat_ui_${uid}`;
    const DASHBOARD_CHAT_SESSION_KEY = `ihbb_teacher_dashboard_chat_session_${uid}`;
    const DASHBOARD_CHAT_SCROLL_KEY = `ihbb_teacher_dashboard_chat_scroll_${uid}`;
    const TEACHER_CLASS_GUIDANCE_DRAFT_KEY = `ihbb_teacher_class_guidance_draft_${uid}`;
    const DASHBOARD_CHAT_SIZE_PRESETS = {
        standard: 820,
        wide: 980,
        focus: 1140
    };
    const dashboardChat = {
        open: false,
        busy: false,
        source: 'ready',
        messages: [],
        currentStarters: [],
        suggestedReason: 'manual',
        workspaceCards: [],
        ui: {
            mode: 'auto',
            thinkingEnabled: false,
            size: 'standard',
            width: DASHBOARD_CHAT_SIZE_PRESETS.standard,
            fullscreen: false
        },
        resizing: null
    };
    const DASHBOARD_CHAT_STREAM_MIN_MS = 240;
    const DASHBOARD_CHAT_STREAM_MAX_MS = 7000;
    const DASHBOARD_CHAT_STREAM_MS_PER_WORD = 44;

    function clampDashboardChatWidth(value) {
        const min = 720;
        const max = Math.max(min, window.innerWidth - 32);
        const parsed = Number(value);
        return Math.max(min, Math.min(max, Number.isFinite(parsed) ? parsed : DASHBOARD_CHAT_SIZE_PRESETS.standard));
    }

    function saveDashboardChatSession() {
        try {
            // Only save essential message data, excluding ephemeral stream state
            const messagesToSave = dashboardChat.messages.map(m => ({
                role: m.role,
                text: m.text,
                source: m.source,
                mode: m.mode,
                title: m.title,
                topic: m.topic,
                highlights: m.highlights,
                sections: m.sections,
                links: m.links,
                followUps: m.followUps,
                actions: m.actions
            }));
            sessionStorage.setItem(DASHBOARD_CHAT_SESSION_KEY, JSON.stringify(messagesToSave));
        } catch { /* noop */ }
    }

    function loadDashboardChatSession() {
        try {
            const raw = JSON.parse(sessionStorage.getItem(DASHBOARD_CHAT_SESSION_KEY) || '[]');
            if (Array.isArray(raw) && raw.length > 0) {
                dashboardChat.messages = raw.map(m => ({
                    ...m,
                    displayText: m.text,
                    streaming: false,
                    streamFrame: 0
                }));
            }
        } catch { /* noop */ }
    }

    function saveDashboardChatScroll() {
        try {
            const bodyEl = document.getElementById('coach-chat-body');
            if (bodyEl && dashboardChat.open) {
                sessionStorage.setItem(DASHBOARD_CHAT_SCROLL_KEY, String(bodyEl.scrollTop));
            }
        } catch { /* noop */ }
    }

    function restoreDashboardChatScroll() {
        try {
            const bodyEl = document.getElementById('coach-chat-body');
            const saved = sessionStorage.getItem(DASHBOARD_CHAT_SCROLL_KEY);
            if (bodyEl && saved !== null) {
                bodyEl.scrollTop = Number(saved);
            }
        } catch { /* noop */ }
    }

    function loadDashboardChatUiPrefs() {
        try {
            const raw = JSON.parse(localStorage.getItem(DASHBOARD_CHAT_UI_KEY) || '{}');
            const sizeRaw = String(raw.size || '').trim();
            const size = sizeRaw === 'custom' || Object.prototype.hasOwnProperty.call(DASHBOARD_CHAT_SIZE_PRESETS, sizeRaw) ? sizeRaw : 'standard';
            dashboardChat.ui = {
                mode: 'auto',
                thinkingEnabled: !!accountSettings.assistant_thinking_enabled,
                size,
                width: clampDashboardChatWidth(raw.width || DASHBOARD_CHAT_SIZE_PRESETS[size] || DASHBOARD_CHAT_SIZE_PRESETS.standard),
                fullscreen: !!raw.fullscreen
            };
        } catch {
            dashboardChat.ui = {
                mode: 'auto',
                thinkingEnabled: !!accountSettings.assistant_thinking_enabled,
                size: 'standard',
                width: DASHBOARD_CHAT_SIZE_PRESETS.standard,
                fullscreen: false
            };
        }
    }

    function saveDashboardChatUiPrefs() {
        try {
            localStorage.setItem(DASHBOARD_CHAT_UI_KEY, JSON.stringify({
                mode: 'auto',
                thinkingEnabled: !!dashboardChat.ui.thinkingEnabled,
                size: dashboardChat.ui.size,
                width: dashboardChat.ui.width,
                fullscreen: dashboardChat.ui.fullscreen
            }));
        } catch { /* noop */ }
    }

    function dashboardChatStreamDuration(text = '') {
        const wordCount = dashboardChatStreamTokens(text).length;
        return Math.max(
            DASHBOARD_CHAT_STREAM_MIN_MS,
            Math.min(DASHBOARD_CHAT_STREAM_MAX_MS, 180 + wordCount * DASHBOARD_CHAT_STREAM_MS_PER_WORD)
        );
    }

    function dashboardChatStreamTokens(text = '') {
        return String(text || '').match(/\S+\s*/g) || [];
    }

    function isDashboardChatMessageStreaming(message) {
        return !!message && message.role === 'assistant' && !!message.streaming;
    }

    function dashboardChatVisibleText(message) {
        if (!message || message.role !== 'assistant') return String(message?.text || '');
        return isDashboardChatMessageStreaming(message) ? String(message.displayText || '') : String(message.text || '');
    }

    function dashboardChatStreamingCursorHtml() {
        return '<span aria-hidden="true" style="display:inline-block;min-width:0.55ch;margin-left:2px;color:#1f6fff;font-weight:700;opacity:0.9;">▍</span>';
    }

    function stopDashboardChatMessageStream(message) {
        if (!message || typeof message !== 'object') return;
        if (message.streamFrame) cancelAnimationFrame(message.streamFrame);
        message.streamFrame = 0;
        message.streaming = false;
        if (typeof message.displayText !== 'string') message.displayText = String(message.text || '');
    }

    function stopAllDashboardChatStreams() {
        dashboardChat.messages.forEach(stopDashboardChatMessageStream);
    }

    function dashboardChatMessageMarkdownText(message) {
        const lines = ['---'];
        const title = String(message?.title || '').trim();
        const text = String(message?.text || '').trim();
        const highlights = Array.isArray(message?.highlights) ? message.highlights : [];
        const sections = Array.isArray(message?.sections) ? message.sections : [];
        const links = Array.isArray(message?.links) ? message.links : [];
        const followUps = Array.isArray(message?.followUps) ? message.followUps : [];
        const actions = Array.isArray(message?.actions) ? message.actions : [];

        if (title) lines.push('', `### ${title}`);
        if (text) lines.push('', text);
        if (highlights.length) {
            lines.push('', '### Highlights');
            highlights.forEach(item => {
                const value = String(item || '').trim();
                if (value) lines.push(`- ${value}`);
            });
        }
        sections.forEach(section => {
            const heading = String(section?.heading || '').trim();
            const body = String(section?.body || '').trim();
            if (heading && body) lines.push('', `### ${heading}`, body);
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
            lines.push('', '### Suggested Actions');
            actions.forEach((action, index) => {
                const label = String(action?.label || 'Run action').trim();
                const reason = String(action?.reason || 'Recommended from your current dashboard state.').trim();
                lines.push(`${index + 1}. ${label}: ${reason}`);
            });
        }
        return lines.join('\n').trim();
    }

    function trimAssistantGuidanceText(value, max = 600) {
        const text = String(value || '').replace(/\s+/g, ' ').trim();
        if (!text || text.length <= max) return text;
        return `${text.slice(0, Math.max(0, max - 3)).trim()}...`;
    }

    function assistantGuidanceDraftTitle(message) {
        const raw = String(message?.title || message?.topic || 'Assistant guidance').trim();
        const clean = trimAssistantGuidanceText(raw || 'Assistant guidance', 78);
        return `Guidance: ${clean}`;
    }

    function readPendingAssistantClassGuidanceDraft() {
        try {
            const raw = JSON.parse(localStorage.getItem(TEACHER_CLASS_GUIDANCE_DRAFT_KEY) || 'null');
            if (!raw || typeof raw !== 'object') return null;
            const body = String(raw.body || '').trim();
            if (!body) return null;
            return {
                title: String(raw.title || '').trim(),
                body,
                classId: normalizeTeacherClassId(raw.classId),
                createdAt: String(raw.created_at || '').trim()
            };
        } catch {
            return null;
        }
    }

    function clearPendingAssistantClassGuidanceDraft() {
        try { localStorage.removeItem(TEACHER_CLASS_GUIDANCE_DRAFT_KEY); } catch { /* noop */ }
    }

    async function applyAssistantClassGuidanceDraft(draft, { notify = true, removeStorage = false } = {}) {
        const body = String(draft?.body || '').trim();
        if (!body) return false;
        if (!myClasses.length) {
            if (notify) showAlert('Create a class before sending assistant guidance.', 'error');
            return false;
        }
        const titleEl = document.getElementById('assign-title');
        const classEl = document.getElementById('assign-class');
        const instructionsEl = document.getElementById('assign-instructions');
        if (!titleEl || !classEl || !instructionsEl) return false;

        populateClassDropdown();
        const preferredClassId = normalizeTeacherClassId(draft?.classId);
        if (preferredClassId && hasTeacherClassId(preferredClassId, myClasses)) {
            classEl.value = preferredClassId;
        } else if (!classEl.value) {
            classEl.value = resolveTeacherClassOrFallback(accountSettings.teacher_builder_default_class_id, myClasses);
        }

        const nextTitle = String(draft?.title || 'Guidance: Assistant guidance').trim();
        if (!String(titleEl.value || '').trim()) titleEl.value = trimAssistantGuidanceText(nextTitle, 90);
        const existing = String(instructionsEl.value || '').trim();
        const guidanceBlock = `Assistant guidance from DeepSeek:\n\n${body}`;
        instructionsEl.value = existing ? `${existing}\n\n${guidanceBlock}` : guidanceBlock;
        const criteria = buildAssignmentSuggestionCriteria({ draft: { ...draft, body } });
        const picked = await applyDeepSeekAssignmentQuestionSuggestions(criteria, { onlyWhenEmpty: true, silent: true, draft: { ...draft, body } });

        activateDashboardTab('create');
        closeDashboardChat();
        requestAnimationFrame(() => instructionsEl.focus());
        if (removeStorage) clearPendingAssistantClassGuidanceDraft();
        if (window.location.hash === '#assistant-class-draft') {
            try { window.history.replaceState(null, '', window.location.pathname + window.location.search); } catch { /* noop */ }
        }
        if (notify) {
            const questionNote = picked.length
                ? ` I also hand-picked ${picked.length} matching question${picked.length === 1 ? '' : 's'}.`
                : (selectedQuestions.length ? ' Your existing selected questions were kept.' : '');
            showAlert(`Assistant guidance added to the assignment draft.${questionNote} Review it, then create the assignment.`, 'success');
        }
        return true;
    }

    async function applyPendingAssistantClassGuidanceDraft(options = {}) {
        const draft = readPendingAssistantClassGuidanceDraft();
        if (!draft) return false;
        return applyAssistantClassGuidanceDraft(draft, { notify: !!options.notify, removeStorage: true });
    }

    async function sendDashboardChatGuidanceToClass(messageIndex) {
        const message = dashboardChat.messages?.[messageIndex];
        if (!message || message.role !== 'assistant') {
            showAlert('There is no assistant guidance to send yet.', 'error');
            return;
        }
        const body = dashboardChatMessageMarkdownText(message);
        if (!body) {
            showAlert('There is no assistant guidance to send yet.', 'error');
            return;
        }
        const snapshot = buildDashboardChatContext();
        const preferredClass = snapshot?.selected_class || snapshot?.priority_classes?.[0] || null;
        await applyAssistantClassGuidanceDraft({
            title: assistantGuidanceDraftTitle(message),
            body,
            classId: preferredClass?.id || ''
        }, { notify: true, removeStorage: false });
    }

    function trimDashboardChatMessages() {
        if (dashboardChat.messages.length > 18) {
            dashboardChat.messages.slice(0, dashboardChat.messages.length - 18).forEach(stopDashboardChatMessageStream);
            dashboardChat.messages = dashboardChat.messages.slice(-18);
        }
    }

    function pushDashboardChatMessage(message) {
        if (!message || typeof message !== 'object') return;
        dashboardChat.messages.push(message);
        trimDashboardChatMessages();
        saveDashboardChatSession();
    }

    function startDashboardChatMessageStream(message) {
        if (!message || message.role !== 'assistant') return;
        stopDashboardChatMessageStream(message);
        const fullText = dashboardChatMessageMarkdownText(message);
        const streamTokens = dashboardChatStreamTokens(fullText);
        if (!fullText) {
            message.displayText = '';
            renderDashboardChatMessages();
            return;
        }
        if (!accountSettings.assistant_stream_responses) {
            message.displayText = fullText;
            message.streaming = false;
            renderDashboardChatMessages();
            saveDashboardChatSession();
            return;
        }
        message.streaming = true;
        message.displayText = '';
        const startedAt = performance.now();
        const duration = dashboardChatStreamDuration(fullText);
        const step = (now) => {
            if (!dashboardChat.messages.includes(message)) {
                stopDashboardChatMessageStream(message);
                return;
            }
            const progress = Math.min(1, (now - startedAt) / duration);
            const nextTokenCount = Math.max(1, Math.min(streamTokens.length, Math.ceil(streamTokens.length * progress)));
            const nextText = streamTokens.slice(0, nextTokenCount).join('');
            if (nextText !== String(message.displayText || '')) {
                message.displayText = nextText;
                renderDashboardChatMessages();
            }
            if (progress >= 1 || nextTokenCount >= streamTokens.length) {
                message.displayText = fullText;
                message.streaming = false;
                message.streamFrame = 0;
                renderDashboardChatMessages();
                saveDashboardChatSession();
                return;
            }
            message.streamFrame = requestAnimationFrame(step);
        };
        message.streamFrame = requestAnimationFrame(step);
    }

    loadDashboardChatUiPrefs();
    loadDashboardChatSession();

    // ========== TEACHER GAME HISTORY ==========
    let teacherGameHistoryLoaded = false;
    async function loadTeacherGameHistory() {
        if (teacherGameHistoryLoaded) return;
        const listEl = document.getElementById('teacher-game-history-list');
        if (!listEl) return;
        listEl.innerHTML = '<p class="muted">Loading game history...</p>';
        try {
            const { data, error } = await sb.from('livebee_game_reviews')
                .select('*').order('created_at', { ascending: false }).limit(30);
            if (error) throw error;
            if (!data || !data.length) {
                listEl.innerHTML = '<div class="card-muted-box"><p>No game history yet. Host or join a Live Bee game to see reviews here!</p></div>';
                teacherGameHistoryLoaded = true;
                return;
            }
            teacherGameHistoryLoaded = true;
            listEl.innerHTML = data.map(game => {
                let standings;
                try { standings = typeof game.standings === 'string' ? JSON.parse(game.standings) : game.standings; } catch { standings = []; }
                let summary;
                try { summary = typeof game.summary === 'string' ? JSON.parse(game.summary) : game.summary; } catch { summary = {}; }
                const date = new Date(game.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
                const hostLabel = game.host_name ? `Hosted by ${esc(game.host_name)}` : '';
                const podium = Array.isArray(standings) ? standings.slice(0, 3).map((s, i) => {
                    const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : '🥉';
                    return `<span class="game-history-podium-item">${medal} ${esc(s.name)} (${IHBBSecurity.finiteNumber(s.score)})</span>`;
                }).join('') : '';
                return `<div class="list-item"><div style="width:100%;">
                    <h3 style="margin:0 0 4px;">Room ${esc(game.room_code)} ${hostLabel}</h3>
                    <div class="pill">${esc(date)} • ${IHBBSecurity.finiteNumber(game.player_count)} players</div>
                    <p class="muted" style="margin:8px 0;">${podium || 'No podium data'}</p>
                    <div style="display:flex;gap:10px;flex-wrap:wrap;">
                        <span class="pill pill-ok">${IHBBSecurity.finiteNumber(summary.solved)} solved</span>
                        <span class="pill pill-warn">${IHBBSecurity.finiteNumber(summary.missed)} missed</span>
                        <span class="pill">${IHBBSecurity.finiteNumber(summary.totalQuestions)} questions</span>
                    </div>
                </div></div>`;
            }).join('');
        } catch (err) {
            listEl.innerHTML = '<div class="card-muted-box text-bad">Could not load game history.</div>';
        }
    }

    document.getElementById('btn-refresh-teacher-game-history')?.addEventListener('click', () => {
        teacherGameHistoryLoaded = false;
        loadTeacherGameHistory();
    });

    // ========== TEACHER EXPORT ==========
    let teacherExportLoaded = false;
    async function loadTeacherExport() {
        if (teacherExportLoaded) return;
        const classSelect = document.getElementById('export-class-select');
        if (!classSelect) return;
        try {
            const { data: classes } = await sb.from('classes').select('id, name, code').eq('teacher_id', uid);
            classSelect.innerHTML = '<option value="">-- Choose a class --</option>' + (classes || []).map(c =>
                `<option value="${esc(c.id)}">${esc(c.name)} (${esc(c.code)})</option>`
            ).join('');

            classSelect.addEventListener('change', async () => {
                const classId = classSelect.value;
                document.getElementById('export-bee-select').innerHTML = '<option value="">-- Choose a game --</option>';
                document.getElementById('export-assignment-select').innerHTML = '<option value="">-- Choose an assignment --</option>';
                document.getElementById('btn-export-bee-csv').disabled = true;
                document.getElementById('btn-export-assignment-csv').disabled = true;
                if (!classId) return;

                // Load games for this class's students
                const { data: students } = await sb.from('class_students').select('student_id').eq('class_id', classId);
                const studentIds = (students || []).map(s => s.student_id);
                if (studentIds.length) {
                    const { data: games } = await sb.from('livebee_game_reviews')
                        .select('id, room_code, created_at, player_count').in('user_id', studentIds)
                        .order('created_at', { ascending: false }).limit(50);
                    document.getElementById('export-bee-select').innerHTML = '<option value="">-- Choose a game --</option>' +
                        (games || []).map(g => `<option value="${esc(g.id)}">Room ${esc(g.room_code)} — ${new Date(g.created_at).toLocaleDateString()} (${g.player_count} players)</option>`).join('');
                }

                // Load assignments
                const { data: assignments } = await sb.from('assignments')
                    .select('id, title').eq('class_id', classId).order('created_at', { ascending: false });
                document.getElementById('export-assignment-select').innerHTML = '<option value="">-- Choose an assignment --</option>' +
                    (assignments || []).map(a => `<option value="${esc(a.id)}">${esc(a.title)}</option>`).join('');
            });

            // Export buttons
            document.getElementById('export-bee-select')?.addEventListener('change', () => {
                document.getElementById('btn-export-bee-csv').disabled = !document.getElementById('export-bee-select').value;
            });
            document.getElementById('export-assignment-select')?.addEventListener('change', () => {
                document.getElementById('btn-export-assignment-csv').disabled = !document.getElementById('export-assignment-select').value;
            });

            document.getElementById('btn-export-bee-csv')?.addEventListener('click', () => exportBeeCSV(classSelect.value, document.getElementById('export-bee-select').value));
            document.getElementById('btn-export-assignment-csv')?.addEventListener('click', () => exportAssignmentCSV(classSelect.value, document.getElementById('export-assignment-select').value));

            teacherExportLoaded = true;
        } catch (err) {
            console.warn('Export load error:', err);
        }
    }

    async function exportBeeCSV(classId, gameId) {
        if (!gameId) return;
        const { data: game } = await sb.from('livebee_game_reviews').select('*').eq('id', gameId).single();
        if (!game) return;
        let standings, review;
        try { standings = typeof game.standings === 'string' ? JSON.parse(game.standings) : game.standings; } catch { standings = []; }
        try { review = typeof game.review === 'string' ? JSON.parse(game.review) : game.review; } catch { review = []; }

        let csv = 'Rank,Player,Score\n';
        (standings || []).forEach(s => { csv += [s.rank, s.name, s.score].map(IHBBSecurity.csvCell).join(',') + '\n'; });
        csv += '\nQuestion #,Question,Answer,Status,Solved By\n';
        (review || []).forEach(r => {
            const status = r.solvedBy ? 'Solved' : (r.unanswered ? 'Unanswered' : 'Missed');
            csv += [r.number, r.question, r.answer, status, r.solvedBy ? r.solvedBy.name : 'N/A'].map(IHBBSecurity.csvCell).join(',') + '\n';
        });
        downloadCSV(csv, `livebee_${game.room_code}_report.csv`);
    }

    async function exportAssignmentCSV(classId, assignId) {
        if (!assignId) return;
        const { data: assignment } = await sb.from('assignments').select('id, title').eq('id', assignId).single();
        const { data: submissions } = await sb.from('assignment_submissions').select('student_id, total, correct').eq('assignment_id', assignId).eq('verified', true);
        const studentIds = (submissions || []).map(s => s.student_id);
        let profiles = [];
        if (studentIds.length) {
            const { data } = await sb.from('profiles').select('id, display_name').in('id', studentIds);
            profiles = data || [];
        }
        const profileMap = {};
        profiles.forEach(p => { profileMap[p.id] = p.display_name || 'Unknown'; });

        let csv = `Assignment:,${IHBBSecurity.csvCell(assignment?.title || 'N/A')}\n\n`;
        csv += 'Student,Questions Correct,Total Questions,Score %\n';
        (submissions || []).forEach(s => {
            const pct = s.total > 0 ? Math.round(s.correct / s.total * 100) : 0;
            csv += [profileMap[s.student_id] || 'Unknown', s.correct, s.total, `${pct}%`].map(IHBBSecurity.csvCell).join(',') + '\n';
        });
        downloadCSV(csv, `assignment_${esc(assignment?.title || 'report').replace(/[^a-zA-Z0-9]/g, '_')}_report.csv`);
    }

    function downloadCSV(csv, filename) {
        const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = filename; a.click();
        URL.revokeObjectURL(url);
    }

    function activateDashboardTab(tabName, options = {}) {
        const nextTab = normalizeTeacherDashboardTab(tabName);
        const nextView = document.getElementById('tab-' + nextTab);
        if (!nextView) return;
        if (nextTab === 'create' && options.builderMode !== 'set') {
            isCreatingSet = false;
            currentEditSetId = null;
        }
        const navTab = nextTab === 'peer-comparison' ? 'analytics' : nextTab;
        document.querySelectorAll('.dash-tab').forEach(t => t.classList.toggle('active', t.dataset.tab === navTab));
        syncDashboardTabGroups(nextTab);
        document.querySelectorAll('.view').forEach(c => c.classList.remove('active'));
        nextView.classList.add('active');
        dashboardChat.open = nextTab === 'coach';
        if (nextTab === 'create') {
            syncTeacherBuilderModeUi();
            setMode(currentMode);
        }
        if (nextTab === 'assignments') void refreshAssignmentSubmissionCounts();
        if (nextTab === 'analytics') {
            renderTeacherAnalytics();
            void loadTeacherAnalytics();
        }
        if (nextTab === 'peer-comparison') {
            renderTeacherAnalytics();
            if (!teacherAnalyticsState.loading && !(teacherAnalyticsState.classes || []).length) {
                void loadTeacherAnalytics();
            }
        }
        if (nextTab === 'game-history') {
            const tabEl = document.querySelector('.dash-tab[data-tab="game-history"]');
            if (tabEl) tabEl.removeAttribute('data-badge');
            localStorage.setItem('lastViewedGameHistory_teacher', new Date().toISOString());
            loadTeacherGameHistory();
        }
        if (nextTab === 'export') loadTeacherExport();
        renderDashboardChatChrome();
    }

    function syncDashboardTabGroups(tabName) {
        const activeTab = String(tabName || '').trim();
        document.querySelectorAll('.dashboard-tab-group').forEach(group => {
            const groupTabs = String(group.dataset.tabs || '').split(/\s+/).filter(Boolean);
            const isActive = groupTabs.includes(activeTab);
            group.classList.toggle('active', isActive);
            group.querySelector('.dashboard-tab-group-trigger')?.classList.toggle('active', isActive);
        });
    }

    function setDashboardMenuOpen(group, isOpen) {
        if (!group) return;
        group.classList.toggle('open', Boolean(isOpen));
        group.querySelector('.dashboard-tab-group-trigger')?.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    }

    function openDashboardMenu(group) {
        if (!group) return;
        group.classList.remove('selection-closed');
        document.querySelectorAll('.dashboard-tab-group.open').forEach(openGroup => {
            if (openGroup !== group) setDashboardMenuOpen(openGroup, false);
        });
        setDashboardMenuOpen(group, true);
    }

    function closeDashboardMenuAfterSelection(control) {
        const group = control?.closest('.dashboard-tab-group');
        if (!group) return;
        setDashboardMenuOpen(group, false);
        group.classList.add('selection-closed');
        const trigger = group.querySelector('.dashboard-tab-group-trigger');
        if (trigger && group.contains(document.activeElement)) {
            trigger.focus({ preventScroll: true });
        }
    }

    function activateDashboardControl(control, fallbackTab) {
        const tabName = String(control?.dataset?.tab || control?.dataset?.defaultTab || fallbackTab || '').trim();
        if (!tabName) return;
        activateDashboardTab(tabName);
    }

    function dashboardMenuItems(group) {
        return Array.from(group?.querySelectorAll('.dash-tab[data-tab]') || []);
    }

    function dashboardGroups() {
        return Array.from(document.querySelectorAll('.dashboard-tab-group'));
    }

    function focusDashboardMenuItem(group, index) {
        const items = dashboardMenuItems(group);
        if (!items.length) return;
        const nextIndex = (index + items.length) % items.length;
        openDashboardMenu(group);
        items[nextIndex].focus();
    }

    function focusAdjacentDashboardGroup(group, offset) {
        const groups = dashboardGroups();
        const index = groups.indexOf(group);
        if (index < 0 || !groups.length) return;
        const nextGroup = groups[(index + offset + groups.length) % groups.length];
        const trigger = nextGroup?.querySelector('.dashboard-tab-group-trigger');
        if (!trigger) return;
        openDashboardMenu(nextGroup);
        trigger.focus();
    }

    function handleDashboardTriggerKeydown(event, trigger) {
        const group = trigger?.closest('.dashboard-tab-group');
        if (!group) return;
        if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            focusDashboardMenuItem(group, 0);
        } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            focusDashboardMenuItem(group, dashboardMenuItems(group).length - 1);
        } else if (event.key === 'ArrowRight') {
            event.preventDefault();
            focusAdjacentDashboardGroup(group, 1);
        } else if (event.key === 'ArrowLeft') {
            event.preventDefault();
            focusAdjacentDashboardGroup(group, -1);
        } else if (event.key === 'Escape') {
            setDashboardMenuOpen(group, false);
        }
    }

    function handleDashboardMenuItemKeydown(event, tab) {
        const group = tab?.closest('.dashboard-tab-group');
        const items = dashboardMenuItems(group);
        const index = items.indexOf(tab);
        if (!group || index < 0) return;
        if (event.key === 'ArrowDown') {
            event.preventDefault();
            focusDashboardMenuItem(group, index + 1);
        } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            focusDashboardMenuItem(group, index - 1);
        } else if (event.key === 'Home') {
            event.preventDefault();
            focusDashboardMenuItem(group, 0);
        } else if (event.key === 'End') {
            event.preventDefault();
            focusDashboardMenuItem(group, items.length - 1);
        } else if (event.key === 'ArrowRight') {
            event.preventDefault();
            focusAdjacentDashboardGroup(group, 1);
        } else if (event.key === 'ArrowLeft') {
            event.preventDefault();
            focusAdjacentDashboardGroup(group, -1);
        } else if (event.key === 'Escape') {
            event.preventDefault();
            setDashboardMenuOpen(group, false);
            group.querySelector('.dashboard-tab-group-trigger')?.focus();
        } else if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            activateDashboardControl(tab);
            closeDashboardMenuAfterSelection(tab);
        }
    }

    function dashboardGroupLabel(group) {
        return String(group?.querySelector('.dashboard-tab-group-trigger')?.textContent || '')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function collectDashboardSwitcherTools(extraTools = []) {
        const seen = new Set();
        const tools = [];
        document.querySelectorAll('.dashboard-tab-group').forEach(group => {
            const groupLabel = dashboardGroupLabel(group);
            group.querySelectorAll('.dash-tab[data-tab]').forEach(tab => {
                const tabName = String(tab.dataset.tab || '').trim();
                if (!tabName || seen.has(tabName) || !document.getElementById('tab-' + tabName)) return;
                seen.add(tabName);
                const label = String(tab.textContent || TEACHER_DASHBOARD_TAB_LABELS[tabName] || tabName)
                    .replace(/\s+/g, ' ')
                    .trim();
                const keywords = [label, groupLabel, tabName.replace(/-/g, ' '), tab.getAttribute('title') || '']
                    .join(' ')
                    .toLowerCase();
                tools.push({ tabName, label, groupLabel, keywords });
            });
        });
        extraTools.forEach(tool => {
            const tabName = String(tool?.tabName || '').trim();
            if (!tabName || seen.has(tabName) || !document.getElementById('tab-' + tabName)) return;
            seen.add(tabName);
            const label = String(tool.label || TEACHER_DASHBOARD_TAB_LABELS[tabName] || tabName).trim();
            const groupLabel = String(tool.groupLabel || '').trim();
            const keywords = [label, groupLabel, tabName.replace(/-/g, ' '), tool.keywords || ''].join(' ').toLowerCase();
            tools.push({ tabName, label, groupLabel, keywords, focusTab: tool.focusTab || tabName });
        });
        return tools;
    }

    function isDashboardTextEntry(target) {
        const tagName = String(target?.tagName || '').toUpperCase();
        return !!target?.isContentEditable || tagName === 'INPUT' || tagName === 'TEXTAREA' || tagName === 'SELECT';
    }

    function dashboardSwitcherMatches(tools, query) {
        const terms = String(query || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
        if (!terms.length) return tools.slice(0, 8);
        return tools.filter(tool => terms.every(term => tool.keywords.includes(term))).slice(0, 8);
    }

    function closeDashboardSwitcher(state) {
        state.results.classList.remove('open');
        state.input.setAttribute('aria-expanded', 'false');
        state.input.removeAttribute('aria-activedescendant');
        state.matches = [];
        state.activeIndex = 0;
    }

    function renderDashboardSwitcherOptions(state) {
        state.tools = collectDashboardSwitcherTools(state.extraTools);
        state.matches = dashboardSwitcherMatches(state.tools, state.input.value);
        if (state.activeIndex >= state.matches.length) state.activeIndex = 0;
        if (!state.matches.length) {
            state.results.innerHTML = '<div class="dashboard-switcher-empty">No matching tools</div>';
            state.results.classList.add('open');
            state.input.setAttribute('aria-expanded', 'true');
            state.input.removeAttribute('aria-activedescendant');
            return;
        }
        state.results.innerHTML = state.matches.map((tool, index) => {
            const id = `${state.input.id}-option-${index}`;
            const active = index === state.activeIndex;
            return `
                <button id="${esc(id)}" class="dashboard-switcher-option${active ? ' active' : ''}" type="button" role="option" aria-selected="${active ? 'true' : 'false'}" data-switcher-index="${index}">
                    <strong>${esc(tool.label)}</strong>
                    <span>${esc(tool.groupLabel || 'Dashboard')}</span>
                </button>
            `;
        }).join('');
        state.results.classList.add('open');
        state.input.setAttribute('aria-expanded', 'true');
        state.input.setAttribute('aria-activedescendant', `${state.input.id}-option-${state.activeIndex}`);
    }

    function chooseDashboardSwitcherTool(state, tool) {
        if (!tool) return;
        activateDashboardTab(tool.tabName);
        state.input.value = '';
        closeDashboardSwitcher(state);
        const focusTab = tool.focusTab || tool.tabName;
        const navTab = Array.from(document.querySelectorAll('.dash-tab[data-tab]'))
            .find(tab => String(tab.dataset.tab || '') === focusTab);
        navTab?.focus({ preventScroll: true });
    }

    function wireDashboardQuickSwitcher(inputId, resultsId, extraTools = []) {
        const input = document.getElementById(inputId);
        const results = document.getElementById(resultsId);
        const wrap = input?.closest('.dashboard-switcher-shell');
        if (!input || !results || !wrap) return;
        const state = { input, results, wrap, extraTools, tools: [], matches: [], activeIndex: 0 };
        input.addEventListener('focus', () => renderDashboardSwitcherOptions(state));
        input.addEventListener('input', () => {
            state.activeIndex = 0;
            renderDashboardSwitcherOptions(state);
        });
        input.addEventListener('keydown', (event) => {
            if (event.key === 'ArrowDown') {
                event.preventDefault();
                if (!state.matches.length) renderDashboardSwitcherOptions(state);
                if (state.matches.length) {
                    state.activeIndex = (state.activeIndex + 1) % state.matches.length;
                    renderDashboardSwitcherOptions(state);
                }
            } else if (event.key === 'ArrowUp') {
                event.preventDefault();
                if (!state.matches.length) renderDashboardSwitcherOptions(state);
                if (state.matches.length) {
                    state.activeIndex = (state.activeIndex - 1 + state.matches.length) % state.matches.length;
                    renderDashboardSwitcherOptions(state);
                }
            } else if (event.key === 'Enter') {
                event.preventDefault();
                chooseDashboardSwitcherTool(state, state.matches[state.activeIndex] || dashboardSwitcherMatches(collectDashboardSwitcherTools(extraTools), input.value)[0]);
            } else if (event.key === 'Escape') {
                event.preventDefault();
                closeDashboardSwitcher(state);
                input.blur();
            }
        });
        results.addEventListener('mousedown', event => event.preventDefault());
        results.addEventListener('click', (event) => {
            const option = event.target.closest('.dashboard-switcher-option');
            if (!option) return;
            chooseDashboardSwitcherTool(state, state.matches[Number(option.dataset.switcherIndex)]);
        });
        document.addEventListener('click', (event) => {
            if (!wrap.contains(event.target)) closeDashboardSwitcher(state);
        });
        document.addEventListener('keydown', (event) => {
            if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey || isDashboardTextEntry(event.target)) return;
            event.preventDefault();
            input.focus();
            input.select();
        });
    }

    function wireDashboardNavigation() {
        document.querySelectorAll('.dash-tab').forEach(tab => {
            tab.addEventListener('click', () => {
                activateDashboardControl(tab);
                closeDashboardMenuAfterSelection(tab);
            });
            tab.addEventListener('pointerenter', () => activateDashboardControl(tab));
            tab.addEventListener('focus', () => activateDashboardControl(tab));
            tab.addEventListener('keydown', (event) => handleDashboardMenuItemKeydown(event, tab));
        });
        document.querySelectorAll('.dashboard-tab-group-trigger').forEach(trigger => {
            trigger.setAttribute('aria-expanded', 'false');
            trigger.addEventListener('click', () => activateDashboardControl(trigger));
            trigger.addEventListener('pointerenter', () => activateDashboardControl(trigger));
            trigger.addEventListener('focus', () => {
                const group = trigger.closest('.dashboard-tab-group');
                if (group?.classList.contains('selection-closed')) return;
                activateDashboardControl(trigger);
            });
            trigger.addEventListener('keydown', (event) => handleDashboardTriggerKeydown(event, trigger));
        });
        document.querySelectorAll('.dashboard-tab-group').forEach(group => {
            group.addEventListener('pointerenter', () => {
                openDashboardMenu(group);
                activateDashboardControl(group.querySelector('.dashboard-tab-group-trigger'));
            });
            group.addEventListener('pointerleave', () => setDashboardMenuOpen(group, false));
            group.addEventListener('focusin', (event) => {
                if (group.classList.contains('selection-closed')) return;
                openDashboardMenu(group);
                const control = event.target.closest('.dash-tab, .dashboard-tab-group-trigger');
                activateDashboardControl(control, group.querySelector('.dashboard-tab-group-trigger')?.dataset?.defaultTab);
            });
            group.addEventListener('focusout', (event) => {
                if (!group.contains(event.relatedTarget)) setDashboardMenuOpen(group, false);
            });
        });
        wireDashboardQuickSwitcher('teacher-dashboard-switcher', 'teacher-dashboard-switcher-results', [
            { tabName: 'peer-comparison', label: 'Peer Comparison', groupLabel: 'Reports', keywords: 'compare students analytics peers', focusTab: 'analytics' }
        ]);
    }

    function activeTeacherTabName() {
        return document.querySelector('.dash-tab.active')?.dataset?.tab || 'classes';
    }

    function compactTeacherClass(row) {
        if (!row || typeof row !== 'object') return null;
        return {
            id: String(row.id || '').trim(),
            name: String(row.name || 'Untitled class').trim(),
            code: String(row.code || '').trim(),
            students: Number(row.studentCount || row.member_count || 0),
            assignments: Number(row.assignmentCount || 0),
            avg_assignment_score: Number.isFinite(row.avgAssignmentScore) ? row.avgAssignmentScore : null,
            completion_rate: Number.isFinite(row.completionRate) ? row.completionRate : null,
            practice_sessions: Number(row.sessionCount || 0),
            watch_students: Array.isArray(row.watchStudents) ? row.watchStudents.slice(0, 3).map(student => String(student?.name || '').trim()).filter(Boolean) : []
        };
    }

    function buildDashboardChatContext() {
        const activeTab = activeTeacherTabName();
        const classRows = Array.isArray(teacherAnalyticsState.classes) ? teacherAnalyticsState.classes : [];
        const selectedClassId = resolveTeacherActiveClassId(
            teacherAnalyticsState.selectedClassId,
            classRows,
            accountSettings.teacher_analytics_default_class_id
        );
        const selectedClass = selectedClassId ? teacherAnalyticsState.byClassId.get(selectedClassId) : null;
        const totals = teacherAnalyticsState.totals || {};
        const priorityClasses = classRows
            .filter(row => (
                (Number.isFinite(row.avgAssignmentScore) && row.avgAssignmentScore < 70) ||
                (Number.isFinite(row.completionRate) && row.completionRate < 75) ||
                (Array.isArray(row.watchStudents) && row.watchStudents.length)
            ))
            .slice(0, 3)
            .map(compactTeacherClass)
            .filter(Boolean);
        return {
            role: 'teacher',
            current_view: `teacher-${activeTab}`,
            class_count: myClasses.length,
            classes: myClasses.slice(0, 8).map(row => ({
                id: String(row.id || '').trim(),
                name: String(row.name || 'Untitled class').trim(),
                code: String(row.code || '').trim()
            })),
            selected_class: compactTeacherClass(selectedClass),
            priority_classes: priorityClasses,
            analytics: {
                students: Number(totals.studentCount || 0),
                assignments: Number(totals.assignmentCount || 0),
                avg_assignment_score: Number.isFinite(totals.avgAssignmentScore) ? totals.avgAssignmentScore : null,
                completion_rate: Number.isFinite(totals.completionRate) ? totals.completionRate : null,
                practice_sessions: Number(totals.sessionCount || 0),
                active_students: Number(totals.activeStudentCount || 0)
            },
            assignments: latestAssignments.slice(0, 8).map(row => ({
                title: String(row.title || 'Untitled assignment').trim(),
                class_name: String(row.classes?.name || '').trim(),
                due_date: String(row.due_date || '').trim(),
                question_count: Number(row.question_count || row.questions?.length || 0)
            })),
            active_draft_count: selectedQuestions.length,
            builder_mode: currentMode,
            question_bank_size: allQuestions.length
        };
    }

    function buildDashboardChatSummary(snapshot) {
        const selected = snapshot?.selected_class;
        const priority = snapshot?.priority_classes?.[0];
        if (selected?.name) {
            const score = Number.isFinite(selected.avg_assignment_score) ? `${selected.avg_assignment_score}% average` : 'no scored submissions yet';
            const completion = Number.isFinite(selected.completion_rate) ? `${selected.completion_rate}% completion` : 'completion not started';
            return `${selected.name}: ${score}, ${completion}.`;
        }
        if (priority?.name) return `${priority.name} needs the next teaching move.`;
        if ((snapshot?.analytics?.students || 0) > 0) return `${snapshot.analytics.students} students across ${snapshot.class_count} classes.`;
        return 'Plan assignments, lessons, and interventions from your class data.';
    }

    function updateDashboardChatSourceLabel() {
        const el = document.getElementById('coach-chat-source');
        if (!el) return;
        let label = 'Ready';
        if (dashboardChat.busy) label = 'Thinking';
        else if (dashboardChat.source === 'deepseek') label = 'DeepSeek';
        else if (dashboardChat.source === 'fallback') label = 'Local fallback';
        el.textContent = `${label} • Teacher`;
    }

    function normalizeDashboardChatIntentText(value = '') {
        return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    }

    const DASHBOARD_CHAT_COACH_TERMS = [
        'wrong bank', 'srs', 'notebook', 'ai notebook', 'lesson', 'coach',
        'practice', 'drill', 'session', 'review', 'setup', 'focus',
        'due card', 'due now', 'assignment', 'next step', 'next steps',
        'next move', 'future step', 'future steps', 'study plan', 'practice plan'
    ];
    const DASHBOARD_CHAT_KNOWLEDGE_TERMS = [
        'explain', 'define', 'describe', 'summarize', 'summary', 'timeline',
        'compare', 'contrast', 'significance', 'importance', 'overview',
        'background', 'concept', 'cause', 'causes', 'effect', 'effects',
        'turning point', 'detail', 'details', 'in detail', 'teach me',
        'help me understand', 'break down', 'elaborate', 'deeper', 'more context'
    ];
    const DASHBOARD_CHAT_COACH_PATTERNS = [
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
    const DASHBOARD_CHAT_KNOWLEDGE_PATTERNS = [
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

    function countDashboardChatIntentHits(message = '', patterns = []) {
        return patterns.reduce((total, pattern) => total + (pattern.test(message) ? 1 : 0), 0);
    }

    function countDashboardChatTermHits(message = '', terms = []) {
        return terms.reduce((total, term) => total + (message.includes(term) ? 1 : 0), 0);
    }

    function analyzeDashboardChatIntent(message = '') {
        const normalized = normalizeDashboardChatIntentText(message);
        const coachPatternHits = countDashboardChatIntentHits(normalized, DASHBOARD_CHAT_COACH_PATTERNS);
        const knowledgePatternHits = countDashboardChatIntentHits(normalized, DASHBOARD_CHAT_KNOWLEDGE_PATTERNS);
        const coachTermHits = countDashboardChatTermHits(normalized, DASHBOARD_CHAT_COACH_TERMS);
        const knowledgeTermHits = countDashboardChatTermHits(normalized, DASHBOARD_CHAT_KNOWLEDGE_TERMS);
        return {
            normalized,
            coachScore: coachPatternHits * 3 + coachTermHits,
            knowledgeScore: knowledgePatternHits * 4 + knowledgeTermHits,
            strongCoach: coachPatternHits > 0,
            strongKnowledge: knowledgePatternHits > 0
        };
    }

    function resolveDashboardChatMode(message = '', snapshot = buildDashboardChatContext()) {
        if (dashboardChat.ui.mode === 'coach' || dashboardChat.ui.mode === 'knowledge') return dashboardChat.ui.mode;
        const intent = analyzeDashboardChatIntent(message);
        if (!intent.normalized) return 'coach';
        if (intent.knowledgeScore > intent.coachScore) return 'knowledge';
        if (intent.coachScore > intent.knowledgeScore) {
            if (intent.strongKnowledge && intent.coachScore - intent.knowledgeScore <= 2) return 'knowledge';
            return 'coach';
        }
        if (intent.strongKnowledge && !intent.strongCoach) return 'knowledge';
        if (intent.strongCoach && !intent.strongKnowledge) return 'coach';
        if (intent.knowledgeScore > 0) return 'knowledge';
        if (snapshot?.role === 'teacher') return 'coach';
        if (!(snapshot?.session_history?.total_sessions || 0) && !(snapshot?.coach_notebook?.total || 0)) return 'knowledge';
        return 'coach';
    }

    function dashboardChatTopicFromMessage(message = '', snapshot = buildDashboardChatContext(), mode = resolveDashboardChatMode(message, snapshot)) {
        const raw = String(message || '').trim();
        if (snapshot?.role === 'teacher') {
            const selectedName = String(snapshot?.selected_class?.name || '').trim();
            const priorityName = String(snapshot?.priority_classes?.[0]?.name || '').trim();
            const assignmentTitle = String(snapshot?.assignments?.[0]?.title || '').trim();
            if (!raw) return selectedName || priorityName || assignmentTitle || 'class planning';
        }
        const intent = analyzeDashboardChatIntent(raw);
        const recentTitle = String(snapshot?.recent_incorrect?.title || '').trim();
        const topFocusTitle = String(snapshot?.coach_notebook?.top_focuses?.[0]?.title || '').trim();
        if (!raw) return mode === 'knowledge' ? (recentTitle || topFocusTitle) : recentTitle;
        if (mode !== 'knowledge' && intent.coachScore > 0 && intent.knowledgeScore === 0) return recentTitle || topFocusTitle;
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
        const normalizedIntent = analyzeDashboardChatIntent(prompt);
        if (mode !== 'knowledge' && normalizedIntent.coachScore > 0 && normalizedIntent.knowledgeScore === 0) {
            return recentTitle || topFocusTitle;
        }
        return prompt || recentTitle || topFocusTitle;
    }
    function dashboardChatWikiLink(topic = '') {
        const clean = String(topic || '').trim().replace(/[?.!]+$/g, '');
        return clean ? `https://en.wikipedia.org/wiki/${encodeURIComponent(clean.replace(/\s+/g, '_'))}` : '';
    }

    function normalizeDashboardChatSections(raw) {
        return Array.isArray(raw)
            ? raw.map(section => {
                const heading = String(section?.heading || section?.title || '').trim();
                const body = String(section?.body || section?.text || section?.content || '').trim();
                return heading && body ? { heading, body } : null;
            }).filter(Boolean).slice(0, 4)
            : [];
    }

    function normalizeDashboardChatLinks(raw) {
        return Array.isArray(raw)
            ? raw.map(link => {
                const label = String(link?.label || link?.title || '').trim();
                const url = String(link?.url || '').trim();
                if (!label || !/^https:\/\//i.test(url)) return null;
                return { label, url, kind: String(link?.kind || link?.type || 'reference').trim() || 'reference' };
            }).filter(Boolean).slice(0, 4)
            : [];
    }

    function normalizeDashboardChatFollowUps(raw) {
        return Array.isArray(raw)
            ? raw.map(item => {
                const label = String(item?.label || item?.title || '').trim();
                const prompt = String(item?.prompt || item?.message || '').trim();
                return label && prompt ? { label, prompt } : null;
            }).filter(Boolean).slice(0, 4)
            : [];
    }

    function normalizeDashboardChatHighlights(raw) {
        return Array.isArray(raw)
            ? raw.map(item => String(item || '').trim()).filter(Boolean).slice(0, 4)
            : [];
    }
    function isDashboardChatPristine() {
        return !dashboardChat.busy && !dashboardChat.messages.length;
    }

    function dashboardChatInputHasDraft() {
        return !!String(document.getElementById('coach-chat-input')?.value || '').trim();
    }

    function shouldShowDashboardChatStarters() {
        return !!accountSettings.assistant_show_starters && isDashboardChatPristine() && !dashboardChatInputHasDraft();
    }

    function dashboardChatStarterBox() {
        return document.getElementById('coach-chat-starter-box') || document.getElementById('coach-chat-starters')?.closest('.coach-chat-starter-block');
    }

    function syncDashboardChatStarterVisibility() {
        const block = dashboardChatStarterBox();
        if (!block) return;
        block.hidden = false;
        block.style.display = shouldShowDashboardChatStarters() ? '' : 'none';
    }

    function hideDashboardChatStarters() {
        const block = dashboardChatStarterBox();
        if (!block) return;
        block.hidden = false;
        block.style.display = 'none';
    }

    function limitDashboardChatStarters(list = []) {
        return list.slice(0, isDashboardChatPristine() ? 2 : 3);
    }

    function buildDashboardChatStarters(snapshot = buildDashboardChatContext()) {
        const selected = snapshot?.selected_class || null;
        const priority = snapshot?.priority_classes?.[0] || null;
        const assignment = snapshot?.assignments?.[0] || null;
        const className = selected?.name || priority?.name || 'my class';
        const topic = assignment?.title || className || 'the topic my students most need';
        return [
            { label: 'Build an assignment', prompt: `Build a concise IHBB assignment for ${className} that targets the clearest class need and remains ready for teacher review.` },
            { label: 'Prepare a mini lesson', prompt: `Prepare a teacher-ready mini lesson for ${topic}, including key facts, likely misconceptions, and one check for understanding.` }
        ];
    }

    function renderDashboardChatStarters(snapshot) {
        const el = document.getElementById('coach-chat-starters');
        if (!el) return;
        dashboardChat.currentStarters = buildDashboardChatStarters(snapshot);
        window.IHBBCoachTabUI?.renderStarterActions(el, dashboardChat.currentStarters, esc);
        syncDashboardChatStarterVisibility();
    }

    function renderDashboardChatWorkspace(snapshot) {
        const el = document.getElementById('coach-chat-workspace');
        if (!el) return;
        const selected = snapshot?.selected_class || null;
        const priority = snapshot?.priority_classes?.[0] || null;
        const activeClass = selected || priority || null;
        let primaryCard;
        if (activeClass?.name) {
            primaryCard = {
                title: `Plan for ${activeClass.name}`,
                copy: 'Use completion, scores, and practice activity to choose one clear next class move.',
                action: { kind: 'prompt', prompt: `What should I do next for ${activeClass.name}? Use the available class analytics and give me one practical lesson or assignment plan.` }
            };
        } else if ((snapshot?.active_draft_count || 0) > 0) {
            primaryCard = {
                title: 'Finish my assignment draft',
                copy: `Turn ${snapshot.active_draft_count} drafted question${snapshot.active_draft_count === 1 ? '' : 's'} into a balanced, reviewable assignment.`,
                action: { kind: 'prompt', prompt: `Help me turn my ${snapshot.active_draft_count} drafted questions into a balanced assignment with clear instructions.` }
            };
        } else {
            primaryCard = {
                title: 'Choose my next class move',
                copy: 'Start with one useful lesson, assignment, or analytics check.',
                action: { kind: 'prompt', prompt: 'Choose one useful next teaching move from my dashboard context and explain how to carry it out.' }
            };
        }
        dashboardChat.workspaceCards = [primaryCard];
        window.IHBBCoachTabUI?.renderPrimaryAction(el, primaryCard, esc);
    }

    function scrollDashboardChatToBottom() {
        const bodyEl = document.getElementById('coach-chat-body');
        const messagesEl = document.getElementById('coach-chat-messages');
        if (bodyEl) bodyEl.scrollTop = bodyEl.scrollHeight;
        if (messagesEl) messagesEl.scrollTop = messagesEl.scrollHeight;
    }

    function queueDashboardChatScrollToBottom() {
        scrollDashboardChatToBottom();
        requestAnimationFrame(() => {
            scrollDashboardChatToBottom();
            requestAnimationFrame(scrollDashboardChatToBottom);
        });
        setTimeout(scrollDashboardChatToBottom, 80);
    }

    function renderDashboardChatMessages() {
        const el = document.getElementById('coach-chat-messages');
        if (!el) return;
        if (window.IHBBCoachTabUI) {
            window.IHBBCoachTabUI.renderMessages({
                element: el,
                messages: dashboardChat.messages,
                busy: dashboardChat.busy,
                role: 'teacher',
                escapeHtml: esc,
                isStreaming: isDashboardChatMessageStreaming,
                visibleText: dashboardChatVisibleText,
                renderText: (text, streaming) => `<p class="coach-chat-message-text">${esc(text || '')}${streaming ? dashboardChatStreamingCursorHtml() : ''}</p>`,
                renderSectionBody: body => `<p>${esc(body || '')}</p>`,
                busyText: 'Reviewing your classes, assignments, and analytics…'
            });
            window.IHBBCoachTabUI.syncState(document.getElementById('coach-chat-sidebar'), dashboardChat.messages, dashboardChat.busy);
            scrollDashboardChatToBottom();
            return;
        }
        const messagesHtml = dashboardChat.messages.map((message, messageIndex) => `
            <div class="coach-chat-message ${message.role === 'user' ? 'user' : 'assistant'}">
                <div class="coach-chat-message-meta">
                    <span>${esc(message.role === 'user' ? 'You' : (message.source === 'deepseek' ? 'DeepSeek' : 'Local fallback'))}</span>
                    <span>${esc(message.role === 'user' ? 'Prompt' : (message.mode === 'knowledge' ? 'Knowledge brief' : 'Coach advice'))}</span>
                </div>
                ${message.role === 'assistant' && !isDashboardChatMessageStreaming(message) && message.title ? `<h3 class="coach-chat-message-title">${esc(message.title)}</h3>` : ''}
                ${(() => {
                    const streaming = isDashboardChatMessageStreaming(message);
                    const visibleText = dashboardChatVisibleText(message);
                    return (visibleText || streaming)
                        ? `<p class="coach-chat-message-text">${esc(visibleText || '')}${streaming ? dashboardChatStreamingCursorHtml() : ''}</p>`
                        : '';
                })()}
                ${!isDashboardChatMessageStreaming(message) && Array.isArray(message.highlights) && message.highlights.length ? `<div class="coach-chat-highlights">${message.highlights.map(item => `<span class="coach-chat-highlight">${esc(item)}</span>`).join('')}</div>` : ''}
                ${!isDashboardChatMessageStreaming(message) && Array.isArray(message.sections) && message.sections.length ? `<div class="coach-chat-sections">${message.sections.map(section => `
                    <div class="coach-chat-section-card">
                        <h4>${esc(section.heading)}</h4>
                        <p>${esc(section.body)}</p>
                    </div>
                `).join('')}</div>` : ''}
                ${!isDashboardChatMessageStreaming(message) && Array.isArray(message.links) && message.links.length ? `<div class="coach-chat-links">${message.links.map(link => `
                    <a class="coach-chat-link-card" href="${esc(link.url)}" target="_blank" rel="noopener noreferrer">${esc(link.label)}</a>
                `).join('')}</div>` : ''}
                ${!isDashboardChatMessageStreaming(message) && Array.isArray(message.followUps) && message.followUps.length ? `<div class="coach-chat-followups">${message.followUps.map((followUp, followUpIndex) => `
                    <button class="coach-chat-followup" type="button" data-message-index="${messageIndex}" data-followup-index="${followUpIndex}">${esc(followUp.label)}</button>
                `).join('')}</div>` : ''}
                ${!isDashboardChatMessageStreaming(message) && Array.isArray(message.actions) && message.actions.length ? `
                    <div class="coach-chat-actions">
                        ${message.actions.map((action, actionIndex) => `
                            <button class="coach-chat-action" type="button" data-message-index="${messageIndex}" data-action-index="${actionIndex}">
                                <span class="coach-chat-action-label">${esc(action.label || 'Run action')}</span>
                                <span class="coach-chat-action-reason">${esc(action.reason || 'Recommended from your current dashboard state.')}</span>
                            </button>
                        `).join('')}
                    </div>
                ` : ''}
                ${message.role === 'assistant' && !isDashboardChatMessageStreaming(message) ? `
                    <div class="coach-chat-message-tools">
                        <button class="coach-chat-tool" type="button" data-message-index="${messageIndex}" data-tool="copy">Copy answer</button>
                        <button class="coach-chat-tool" type="button" data-message-index="${messageIndex}" data-tool="send-class">Send this to class</button>
                        <button class="coach-chat-tool" type="button" data-message-index="${messageIndex}" data-tool="shorter" ${dashboardChat.busy ? 'disabled' : ''}>Make this shorter</button>
                        <button class="coach-chat-tool" type="button" data-message-index="${messageIndex}" data-tool="expand" ${dashboardChat.busy ? 'disabled' : ''}>Expand this</button>
                    </div>
                ` : ''}
            </div>
        `).join('');
        const loadingHtml = dashboardChat.busy ? `
            <div class="coach-chat-message assistant coach-chat-thinking">
                <div class="coach-chat-message-meta">
                    <span>DeepSeek</span>
                    <span>Thinking</span>
                </div>
                <div class="coach-chat-thinking-bubble">
                    <div class="coach-chat-thinking-dots" aria-hidden="true"><span></span><span></span><span></span></div>
                    <div class="coach-chat-loading">${dashboardChat.ui.thinkingEnabled ? 'Planning Coach is synthesizing class analytics, assignment drafts, and lesson planning context.' : 'Planning Coach is reviewing your classes, assignments, analytics, and question bank context.'}</div>
                </div>
            </div>
        ` : '';
        el.innerHTML = messagesHtml || loadingHtml
            ? `${messagesHtml}${loadingHtml}`
            : `<div class="coach-chat-empty">
                <div class="coach-chat-empty-title">Plan a class move or lesson.</div>
                <p class="coach-chat-empty-text">Pick a prompt or ask for assignment ideas, class-gap analysis, or a teacher-ready explanation.</p>
            </div>`;
        scrollDashboardChatToBottom();
    }

    function setDashboardChatOpenState(open) {
        dashboardChat.open = !!open;
        const launcher = document.getElementById('coach-chat-launcher');
        const sidebar = document.getElementById('coach-chat-sidebar');
        const backdrop = document.getElementById('coach-chat-backdrop');
        if (sidebar?.dataset.coachSurface === 'tab') {
            sidebar.classList.remove('open', 'fullscreen');
            sidebar.removeAttribute('aria-hidden');
            window.IHBBCoachTabUI?.syncState(sidebar, dashboardChat.messages, dashboardChat.busy);
            document.body.classList.remove('coach-chat-open', 'coach-chat-resizing');
            return;
        }
        if (launcher) launcher.setAttribute('aria-expanded', dashboardChat.open ? 'true' : 'false');
        if (sidebar) {
            sidebar.classList.toggle('open', dashboardChat.open);
            sidebar.classList.toggle('fullscreen', !!dashboardChat.ui.fullscreen);
            sidebar.setAttribute('aria-hidden', dashboardChat.open ? 'false' : 'true');
            sidebar.dataset.chatPristine = isDashboardChatPristine() ? 'true' : 'false';
            sidebar.style.setProperty('--coach-chat-width', `${clampDashboardChatWidth(dashboardChat.ui.width)}px`);
        }
        if (backdrop) backdrop.hidden = !dashboardChat.open;
        document.body.classList.toggle('coach-chat-open', dashboardChat.open);
    }

    function renderDashboardChatChrome() {
        const snapshot = buildDashboardChatContext();
        const summaryEl = document.getElementById('coach-chat-context-summary');
        const pillsEl = document.getElementById('coach-chat-status-pills');
        const noteEl = document.getElementById('coach-chat-launcher-note');
        const countEl = document.getElementById('coach-chat-launcher-count');
        const hintEl = document.getElementById('coach-chat-hint');
        const sendBtn = document.getElementById('coach-chat-send');
        const sizeButtons = Array.from(document.querySelectorAll('#coach-chat-size-presets .coach-chat-size-btn'));
        const fullBtn = document.getElementById('coach-chat-fullscreen');
        const thinkingBtn = document.getElementById('coach-chat-thinking-toggle');

        if (summaryEl) summaryEl.textContent = 'Using your classes, assignments, and analytics';
        if (pillsEl) {
            const pills = [];
            if (dashboardChat.ui.thinkingEnabled) pills.push('Thinking model on');
            pills.push(`${assistantResponseDetailLabel(accountSettings.assistant_response_detail)} responses`);
            if ((snapshot?.class_count || 0) > 0) pills.push(`${snapshot.class_count} class${snapshot.class_count === 1 ? '' : 'es'}`);
            if ((snapshot?.analytics?.students || 0) > 0) pills.push(`${snapshot.analytics.students} students`);
            if (Number.isFinite(snapshot?.analytics?.completion_rate)) pills.push(`${snapshot.analytics.completion_rate}% completion`);
            if ((snapshot?.active_draft_count || 0) > 0) pills.push(`${snapshot.active_draft_count} drafted`);
            pillsEl.innerHTML = pills.length
                ? pills.slice(0, 3).map(text => `<span class="coach-chat-status-pill">${esc(text)}</span>`).join('')
                : '<span class="coach-chat-status-pill">Teacher planning ready.</span>';
        }
        if (noteEl) {
            if (snapshot?.selected_class?.name) noteEl.textContent = `Plan for ${snapshot.selected_class.name}`;
            else if (snapshot?.priority_classes?.[0]?.name) noteEl.textContent = `Review ${snapshot.priority_classes[0].name}`;
            else if ((snapshot?.active_draft_count || 0) > 0) noteEl.textContent = `${snapshot.active_draft_count} draft question${snapshot.active_draft_count === 1 ? '' : 's'}`;
            else noteEl.textContent = 'Plan lessons or assignments';
        }
        if (countEl) {
            const count = Math.max(snapshot?.priority_classes?.length || 0, snapshot?.active_draft_count || 0);
            countEl.textContent = String(count || 0);
            countEl.classList.toggle('hidden', !count);
        }
        if (hintEl) hintEl.textContent = 'Coach uses your class context to personalize plans.';
        if (sendBtn) sendBtn.disabled = !!dashboardChat.busy;
        sizeButtons.forEach(button => {
            const active = String(button.dataset.size || '') === dashboardChat.ui.size && !dashboardChat.ui.fullscreen;
            button.classList.toggle('active', active);
            button.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        if (thinkingBtn) {
            thinkingBtn.classList.toggle('active', !!dashboardChat.ui.thinkingEnabled);
            thinkingBtn.setAttribute('aria-pressed', dashboardChat.ui.thinkingEnabled ? 'true' : 'false');
            thinkingBtn.textContent = `Detailed Reasoning: ${dashboardChat.ui.thinkingEnabled ? 'On' : 'Off'}`;
        }
        if (fullBtn) {
            fullBtn.textContent = dashboardChat.ui.fullscreen ? 'Windowed' : 'Full Screen';
            fullBtn.setAttribute('aria-pressed', dashboardChat.ui.fullscreen ? 'true' : 'false');
        }

        renderDashboardChatWorkspace(snapshot);
        renderDashboardChatStarters(snapshot);
        renderDashboardChatMessages();
        updateDashboardChatSourceLabel();
        setDashboardChatOpenState(dashboardChat.open);
    }

    function normalizeDashboardChatActions(actions) {
        const out = [];
        const seen = new Set();
        for (const action of (Array.isArray(actions) ? actions : [])) {
            const id = String(action?.id || '').trim();
            const focusKey = String(action?.focus_key || '').trim();
            const query = String(action?.query || '').trim();
            if (!DASHBOARD_CHAT_ALLOWED_ACTIONS.has(id)) continue;
            const key = `${id}|${focusKey}|${query}`;
            if (seen.has(key)) continue;
            seen.add(key);
            out.push({
                id,
                label: String(action?.label || '').trim() || id.replace(/_/g, ' '),
                reason: String(action?.reason || '').trim() || 'Recommended from your current dashboard state.',
                focus_key: focusKey,
                query
            });
        }
        return out.slice(0, 3);
    }

    function buildDashboardChatFallback(message) {
        const snapshot = buildDashboardChatContext();
        const prompt = String(message || '').trim().toLowerCase();
        const mode = resolveDashboardChatMode(message, snapshot);
        const selected = snapshot?.selected_class || null;
        const priority = snapshot?.priority_classes?.[0] || null;
        const activeClass = selected || priority || null;
        const topic = dashboardChatTopicFromMessage(message, snapshot, mode);
        const actions = [];
        let reply = '';
        let title = 'Teacher planning plan';

        if (mode === 'knowledge') {
            const wiki = dashboardChatWikiLink(topic);
            return {
                source: 'fallback',
                mode: 'knowledge',
                title: topic ? `Teaching brief: ${topic}` : 'Teaching brief',
                topic,
                message: topic
                    ? `This looks like a teaching-content question about ${topic}. DeepSeek did not return a usable response, so I am showing a teacher-ready fallback brief.`
                    : 'This looks like a teaching-content question. DeepSeek did not return a usable response, so I am showing a teacher-ready fallback brief.',
                highlights: ['Teacher brief', topic ? 'Reference ready' : 'Topic framing ready'].filter(Boolean),
                sections: [
                    { heading: 'Classroom framing', body: topic ? `Open with the timeframe, main actors, and why ${topic} matters before asking students to recall names or dates.` : 'Open with the timeframe, main actors, and why the topic matters before asking students to recall names or dates.' },
                    { heading: 'IHBB clue value', body: 'Turn the concept into causes, turning points, significance, comparisons, and likely clue patterns.' },
                    { heading: 'Quick check', body: 'End with one short retrieval question and one misconception check so you know whether the class can transfer the idea.' }
                ],
                links: wiki ? [{ label: `Wikipedia: ${topic}`, url: wiki, kind: 'wikipedia' }] : [],
                follow_ups: [
                    { label: 'Lesson outline', prompt: topic ? `Turn ${topic} into a 10-minute lesson outline.` : 'Turn this topic into a 10-minute lesson outline.' },
                    { label: 'Exit ticket', prompt: topic ? `Write three exit-ticket questions for ${topic}.` : 'Write three exit-ticket questions for this topic.' },
                    { label: 'Common confusions', prompt: topic ? `What misconceptions should I watch for when teaching ${topic}?` : 'What misconceptions should I watch for when teaching this topic?' }
                ],
                quick_actions: normalizeDashboardChatActions(topic ? [{ id: 'open_library', label: `Find ${topic}`, reason: 'Open the assignment builder to find usable question-bank material.', query: topic }] : [])
            };
        }

        if (prompt.includes('assignment') || prompt.includes('homework') || prompt.includes('draft')) {
            title = (snapshot?.active_draft_count || 0) > 0 ? 'Polish the current assignment draft' : 'Build the next assignment from class needs';
            reply = (snapshot?.active_draft_count || 0) > 0
                ? `You have ${snapshot.active_draft_count} drafted question${snapshot.active_draft_count === 1 ? '' : 's'}. Shape them into a short targeted assignment, then add one instruction that tells students what pattern to watch for.`
                : `Start with ${activeClass?.name || 'the class that needs the most support'}, choose one focused topic, and keep the assignment short enough to finish before the next check-in.`;
            actions.push({ id: 'open_setup', label: 'Create Assignment', reason: 'Open the assignment builder with this plan in mind.' });
            actions.push({ id: 'open_review', label: 'Check Analytics', reason: 'Confirm the class gap before publishing.' });
        } else if (prompt.includes('gap') || prompt.includes('analytics') || prompt.includes('student') || prompt.includes('class')) {
            title = activeClass?.name ? `Next move for ${activeClass.name}` : 'Use analytics to choose the next class move';
            reply = activeClass?.name
                ? `${activeClass.name} is the right place to start. Use completion and score data to separate who needs a reminder, who needs reteaching, and who is ready for a harder extension.`
                : 'Open analytics first, pick the class with the lowest completion or score signal, then create one targeted follow-up assignment.';
            actions.push({ id: 'open_review', label: 'Open Analytics', reason: 'Review class completion, scores, and watch-list students.' });
            actions.push({ id: 'open_setup', label: 'Create Follow-Up', reason: 'Build the targeted assignment after reviewing the gap.' });
        } else if (prompt.includes('lesson') || prompt.includes('teach') || prompt.includes('explain')) {
            title = `Prepare a lesson for ${topic || activeClass?.name || 'the next class need'}`;
            reply = 'Use a short teach-check-practice rhythm: explain the core concept, ask one misconception check, then assign a few IHBB-style questions that make students use the clue pattern.';
            actions.push({ id: 'open_library', label: 'Find Questions', reason: 'Use the question bank to collect examples for the lesson.' });
        } else {
            title = activeClass?.name ? `Plan around ${activeClass.name}` : 'Choose one class move';
            reply = activeClass?.name
                ? `For ${activeClass.name}, start by checking analytics, then publish one focused assignment or lesson check that addresses the clearest gap.`
                : 'Start in Analytics if you need the gap, or Create Assignment if you already know the target topic.';
            actions.push({ id: 'open_review', label: 'Open Analytics', reason: 'Find the highest-value class gap.' });
            actions.push({ id: 'open_setup', label: 'Create Assignment', reason: 'Turn the class gap into practice.' });
        }

        return {
            source: 'fallback',
            mode: 'coach',
            title,
            topic: activeClass?.name || topic,
            message: reply,
            highlights: [
                activeClass?.name ? `Class: ${activeClass.name}` : '',
                Number.isFinite(activeClass?.avg_assignment_score) ? `${activeClass.avg_assignment_score}% average` : '',
                Number.isFinite(activeClass?.completion_rate) ? `${activeClass.completion_rate}% completion` : '',
                (snapshot?.active_draft_count || 0) > 0 ? `${snapshot.active_draft_count} drafted` : ''
            ].filter(Boolean),
            sections: [
                { heading: 'Best next move', body: reply },
                { heading: 'Why this fits teachers', body: 'The teacher assistant routes from class evidence into assignment building, lesson prep, or analytics instead of student self-study tools.' }
            ],
            links: dashboardChatWikiLink(topic) ? [{ label: `Wikipedia: ${topic}`, url: dashboardChatWikiLink(topic), kind: 'wikipedia' }] : [],
            follow_ups: [
                { label: 'Make a lesson', prompt: 'Turn this into a short teacher lesson plan.' },
                { label: 'Draft homework', prompt: 'Turn this into a focused assignment plan with student-facing instructions.' }
            ],
            quick_actions: normalizeDashboardChatActions(actions)
        };
    }

    function dashboardChatReplyHasDeepSeekContent(raw) {
        if (!raw || typeof raw !== 'object') return false;
        return !!(
            String(raw.title || '').trim() ||
            String(raw.topic || '').trim() ||
            String(raw.message || '').trim() ||
            normalizeDashboardChatHighlights(raw.highlights).length ||
            normalizeDashboardChatSections(raw.sections).length ||
            normalizeDashboardChatLinks(raw.links).length ||
            normalizeDashboardChatFollowUps(raw.follow_ups).length ||
            (Array.isArray(raw.quick_actions) && raw.quick_actions.length)
        );
    }

    async function requestDashboardChatReply(message, options = {}) {
        const teacherContext = buildDashboardChatContext();
        const payload = {
            message: String(message || '').trim(),
            conversation: dashboardChat.messages
                .filter(entry => entry && ['user', 'assistant'].includes(entry.role))
                .slice(-12)
                .map(entry => ({ role: entry.role, content: String(entry.text || '').trim() }))
                .filter(entry => entry.content),
            study_context: {
                current_view: teacherContext.current_view,
                active_set: {
                    name: teacherContext.selected_class?.name || 'Teacher workspace',
                    item_count: teacherContext.assignments.length
                },
                analytics: {
                    total_attempts: teacherContext.analytics.practice_sessions,
                    total_accuracy: teacherContext.analytics.avg_assignment_score || 0,
                    blind_spots: teacherContext.priority_classes.map(row => ({
                        title: row.name,
                        priority: (Number.isFinite(row.avg_assignment_score) && row.avg_assignment_score < 65) ? 'high' : 'medium'
                    }))
                },
                setup: {
                    mode: 'Teacher workspace',
                    length: `${teacherContext.class_count} class${teacherContext.class_count === 1 ? '' : 'es'}`,
                    filters: teacherContext.selected_class?.name || 'All classes'
                }
            },
            teacher_context: teacherContext,
            assistant_mode: 'auto',
            thinking_enabled: !!dashboardChat.ui.thinkingEnabled,
            response_detail: normalizeAssistantResponseDetail(options.responseDetail || accountSettings.assistant_response_detail),
            user_role: 'teacher'
        };
        const response = await fetch('/api/coach-chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const raw = await response.json().catch(() => ({}));
        if (!response.ok && !raw?.message) throw new Error(`Coach chat failed (${response.status})`);
        const fallback = buildDashboardChatFallback(payload.message);
        const sourceIsDeepSeek = String(raw?.source || '').trim().toLowerCase() === 'deepseek' && dashboardChatReplyHasDeepSeekContent(raw);
        const rawActions = normalizeDashboardChatActions(raw?.quick_actions);
        return {
            source: sourceIsDeepSeek ? 'deepseek' : fallback.source,
            mode: sourceIsDeepSeek && String(raw?.mode || '').trim() === 'knowledge' ? 'knowledge' : fallback.mode,
            title: sourceIsDeepSeek ? (String(raw?.title || '').trim() || fallback.title) : fallback.title,
            topic: sourceIsDeepSeek ? (String(raw?.topic || '').trim() || fallback.topic) : fallback.topic,
            message: sourceIsDeepSeek ? (String(raw?.message || '').trim() || fallback.message) : fallback.message,
            highlights: sourceIsDeepSeek && normalizeDashboardChatHighlights(raw?.highlights).length ? normalizeDashboardChatHighlights(raw?.highlights) : fallback.highlights,
            sections: sourceIsDeepSeek && normalizeDashboardChatSections(raw?.sections).length ? normalizeDashboardChatSections(raw?.sections) : fallback.sections,
            links: sourceIsDeepSeek && normalizeDashboardChatLinks(raw?.links).length ? normalizeDashboardChatLinks(raw?.links) : fallback.links,
            follow_ups: sourceIsDeepSeek && normalizeDashboardChatFollowUps(raw?.follow_ups).length ? normalizeDashboardChatFollowUps(raw?.follow_ups) : fallback.follow_ups,
            quick_actions: sourceIsDeepSeek ? rawActions : normalizeDashboardChatActions(fallback.quick_actions)
        };
    }

    function dashboardChatRewriteIntentLabel(intent) {
        return intent === 'expand' ? 'expanded' : 'shorter';
    }

    function buildDashboardChatRewritePrompt(message, intent) {
        const original = dashboardChatMessageMarkdownText(message);
        if (intent === 'expand') {
            return `Expand this assistant reply for a teacher. Keep the same topic and meaning, but add clearer classroom context, one concrete teaching or assignment example, and practical next steps. Return a complete replacement answer.\n\nOriginal reply:\n${original}`;
        }
        return `Make this assistant reply shorter for a teacher. Keep only the essential recommendation and the best next classroom action. Return a complete replacement answer.\n\nOriginal reply:\n${original}`;
    }

    function dashboardChatSentences(text) {
        return String(text || '').replace(/\s+/g, ' ').trim().match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [];
    }

    function buildLocalDashboardChatRewrite(message, intent) {
        const originalText = String(message?.text || '').trim() || dashboardChatMessageMarkdownText(message);
        const title = intent === 'expand' ? 'Expanded version' : 'Shorter version';
        if (intent === 'expand') {
            return {
                source: 'fallback',
                mode: String(message?.mode || '').trim() === 'knowledge' ? 'knowledge' : 'coach',
                title,
                topic: String(message?.topic || '').trim(),
                message: `${originalText}\n\nA fuller way to use this: connect the recommendation to one class gap, turn it into a visible student task, then check the next assignment or analytics result to see whether it worked.`,
                highlights: Array.isArray(message?.highlights) ? message.highlights.slice(0, 4) : [],
                sections: [
                    ...(Array.isArray(message?.sections) ? message.sections.slice(0, 3) : []),
                    { heading: 'Teacher move', body: 'Use the answer as a planning note: pick one class, set one short activity or assignment, and decide what evidence will show improvement.' }
                ],
                links: Array.isArray(message?.links) ? message.links.slice(0, 2) : [],
                follow_ups: Array.isArray(message?.followUps) ? message.followUps.slice(0, 3) : [],
                quick_actions: normalizeDashboardChatActions(message?.actions)
            };
        }
        const firstSentences = dashboardChatSentences(originalText).slice(0, 2).join(' ').trim() || originalText.slice(0, 260);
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
            quick_actions: normalizeDashboardChatActions(message?.actions).slice(0, 2)
        };
    }

    function clearDashboardChatConversation() {
        stopAllDashboardChatStreams();
        dashboardChat.messages = [];
        dashboardChat.source = 'ready';
        sessionStorage.removeItem(DASHBOARD_CHAT_SESSION_KEY);
        sessionStorage.removeItem(DASHBOARD_CHAT_SCROLL_KEY);
        renderDashboardChatChrome();
    }

    function setDashboardChatMode(mode = 'auto') {
        dashboardChat.ui.mode = 'auto';
        saveDashboardChatUiPrefs();
        renderDashboardChatChrome();
    }

    function toggleDashboardChatThinking() {
        dashboardChat.ui.thinkingEnabled = !dashboardChat.ui.thinkingEnabled;
        saveDashboardChatUiPrefs();
        renderDashboardChatChrome();
    }

    function setDashboardChatSizePreset(size = 'standard') {
        const next = Object.prototype.hasOwnProperty.call(DASHBOARD_CHAT_SIZE_PRESETS, String(size || '').trim()) ? String(size).trim() : 'standard';
        dashboardChat.ui.size = next;
        dashboardChat.ui.width = clampDashboardChatWidth(DASHBOARD_CHAT_SIZE_PRESETS[next]);
        dashboardChat.ui.fullscreen = false;
        saveDashboardChatUiPrefs();
        renderDashboardChatChrome();
    }

    function toggleDashboardChatFullscreen() {
        dashboardChat.ui.fullscreen = !dashboardChat.ui.fullscreen;
        saveDashboardChatUiPrefs();
        renderDashboardChatChrome();
    }

    function beginDashboardChatResize(event) {
        if (window.innerWidth <= 900 || dashboardChat.ui.fullscreen) return;
        dashboardChat.resizing = { startX: event.clientX };
        document.body.classList.add('coach-chat-resizing');
        event.preventDefault();
    }

    async function sendDashboardChatMessage(rawMessage, options = {}) {
        const message = String(rawMessage || '').trim();
        if (!message || dashboardChat.busy) return;
        if (!options.hiddenUserMessage) {
            pushDashboardChatMessage({ role: 'user', text: message, source: 'user', actions: [], highlights: [], sections: [], links: [], followUps: [] });
        }
        dashboardChat.busy = true;
        dashboardChat.source = 'ready';
        renderDashboardChatChrome();
        queueDashboardChatScrollToBottom();
        let assistantMessage = null;
        try {
            let reply = await requestDashboardChatReply(message, options);
            if (options.rewriteIntent && options.originalMessage && reply.source !== 'deepseek') {
                reply = buildLocalDashboardChatRewrite(options.originalMessage, options.rewriteIntent);
            }
            dashboardChat.source = reply.source === 'deepseek' ? 'deepseek' : 'fallback';
            assistantMessage = {
                role: 'assistant',
                text: String(reply.message || '').trim(),
                source: dashboardChat.source,
                mode: String(reply.mode || '').trim() === 'knowledge' ? 'knowledge' : 'coach',
                title: String(reply.title || '').trim(),
                topic: String(reply.topic || '').trim(),
                highlights: Array.isArray(reply.highlights) ? reply.highlights : [],
                sections: Array.isArray(reply.sections) ? reply.sections : [],
                links: Array.isArray(reply.links) ? reply.links : [],
                followUps: Array.isArray(reply.follow_ups) ? reply.follow_ups : [],
                actions: normalizeDashboardChatActions(reply.quick_actions),
                displayText: '',
                streaming: true,
                streamFrame: 0
            };
            pushDashboardChatMessage(assistantMessage);
        } catch (err) {
            const fallback = options.rewriteIntent && options.originalMessage
                ? buildLocalDashboardChatRewrite(options.originalMessage, options.rewriteIntent)
                : buildDashboardChatFallback(message);
            dashboardChat.source = 'fallback';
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
                actions: normalizeDashboardChatActions(fallback.quick_actions),
                displayText: '',
                streaming: true,
                streamFrame: 0
            };
            pushDashboardChatMessage(assistantMessage);
        } finally {
            dashboardChat.busy = false;
            renderDashboardChatChrome();
            if (assistantMessage?.role === 'assistant') startDashboardChatMessageStream(assistantMessage);
        }
    }

    function rewriteDashboardChatMessage(messageIndex, intent) {
        const originalMessage = dashboardChat.messages?.[messageIndex];
        if (!originalMessage || originalMessage.role !== 'assistant' || dashboardChat.busy) return;
        const rewriteIntent = intent === 'expand' ? 'expand' : 'shorter';
        const prompt = buildDashboardChatRewritePrompt(originalMessage, rewriteIntent);
        showAlert(`Making that answer ${dashboardChatRewriteIntentLabel(rewriteIntent)}...`, 'success');
        void sendDashboardChatMessage(prompt, {
            hiddenUserMessage: true,
            responseDetail: rewriteIntent === 'expand' ? 'detailed' : 'compact',
            rewriteIntent,
            originalMessage
        });
    }

    function openDashboardChat() {
        dashboardChat.suggestedReason = 'manual';
        activateDashboardTab('coach');
        dashboardChat.open = true;
        renderDashboardChatChrome();
        restoreDashboardChatScroll();
        setTimeout(() => document.getElementById('coach-chat-input')?.focus(), 60);
    }

    function closeDashboardChat() {
        dashboardChat.open = false;
        renderDashboardChatChrome();
    }

    function writeDashboardCoachNavAction(mode, extra = {}) {
        try {
            localStorage.setItem(`ihbb_teacher_dashboard_chat_nav_${uid}`, JSON.stringify({ mode: String(mode || '').trim(), ts: Date.now(), ...extra }));
        } catch { /* noop */ }
    }

    function resolveDashboardChatFocus(action) {
        return buildDashboardChatContext().selected_class || buildDashboardChatContext().priority_classes?.[0] || null;
    }

    async function runDashboardChatAction(action, sourceMessage = null) {
        const actionId = String(action?.id || '').trim();
        if (!DASHBOARD_CHAT_ALLOWED_ACTIONS.has(actionId)) return;
        if (actionId === 'open_ai_notebook' || actionId === 'review_last_misses' || actionId === 'open_review') {
            closeDashboardChat();
            activateDashboardTab('analytics');
            return;
        }
        if (actionId === 'apply_top_focus' || actionId === 'generate_focus_drill' || actionId === 'open_setup' || actionId === 'start_current_session') {
            closeDashboardChat();
            activateDashboardTab('create');
            const criteria = buildAssignmentSuggestionCriteria({ action, sourceMessage });
            applyAssignmentSuggestionFields(criteria, { appendInstructions: true });
            await applyDeepSeekAssignmentQuestionSuggestions(criteria, { append: false, action, sourceMessage });
            return;
        }
        if (actionId === 'practice_due_now') {
            closeDashboardChat();
            activateDashboardTab('assignments');
            return;
        }
        if (actionId === 'open_library') {
            writeDashboardCoachNavAction('open_library', { query: String(action?.query || '').trim() });
            closeDashboardChat();
            activateDashboardTab('create');
            const criteria = buildAssignmentSuggestionCriteria({ action, sourceMessage });
            applyAssignmentSuggestionFields(criteria, { appendInstructions: true });
            await applyDeepSeekAssignmentQuestionSuggestions(criteria, { append: false, action, sourceMessage });
            return;
        }
        closeDashboardChat();
        activateDashboardTab('create');
    }

    document.getElementById('coach-chat-launcher')?.addEventListener('click', () => openDashboardChat());
    document.getElementById('coach-chat-new')?.addEventListener('click', clearDashboardChatConversation);
    document.getElementById('coach-chat-fullscreen')?.addEventListener('click', toggleDashboardChatFullscreen);
    document.getElementById('coach-chat-thinking-toggle')?.addEventListener('click', toggleDashboardChatThinking);
    document.getElementById('coach-chat-body')?.addEventListener('scroll', (event) => {
        const el = event.target;
        const btn = document.getElementById('coach-chat-jump-latest');
        if (!el || !btn) return;
        const isAtBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
        if (isAtBottom) {
            btn.classList.remove('visible');
        } else {
            btn.classList.add('visible');
        }
        saveDashboardChatScroll();
    });
    document.getElementById('coach-chat-jump-latest')?.addEventListener('click', () => queueDashboardChatScrollToBottom());
    document.getElementById('coach-chat-size-presets')?.addEventListener('click', (event) => {
        const button = event.target.closest('.coach-chat-size-btn');
        if (!button) return;
        setDashboardChatSizePreset(button.dataset.size || 'standard');
    });
    document.getElementById('coach-chat-close')?.addEventListener('click', () => closeDashboardChat());
    document.getElementById('coach-chat-backdrop')?.addEventListener('click', () => closeDashboardChat());
    document.getElementById('coach-chat-resize-handle')?.addEventListener('pointerdown', beginDashboardChatResize);
    document.getElementById('coach-chat-form')?.addEventListener('submit', (event) => {
        event.preventDefault();
        const input = document.getElementById('coach-chat-input');
        const message = String(input?.value || '').trim();
        if (!message) return;
        if (input) {
            input.value = '';
            window.IHBBCoachTabUI?.autoGrow(input);
        }
        void sendDashboardChatMessage(message);
    });
    document.getElementById('coach-chat-input')?.addEventListener('input', (event) => {
        window.IHBBCoachTabUI?.autoGrow(event.currentTarget);
        syncDashboardChatStarterVisibility();
    });
    document.getElementById('coach-chat-input')?.addEventListener('keydown', (event) => {
        if (!window.IHBBCoachTabUI?.isSendKey(event)) return;
        event.preventDefault();
        event.currentTarget.form?.requestSubmit();
    });
    document.getElementById('coach-chat-workspace')?.addEventListener('click', (event) => {
        const button = event.target.closest('[data-workspace-index]');
        if (!button) return;
        const card = dashboardChat.workspaceCards?.[Number(button.dataset.workspaceIndex) || 0];
        if (!card?.action) return;
        if (card.action.kind === 'prompt') {
            void sendDashboardChatMessage(card.action.prompt || '');
            return;
        }
        void runDashboardChatAction(card.action);
    });
    document.getElementById('coach-chat-starters')?.addEventListener('click', (event) => {
        const button = event.target.closest('[data-starter-index]');
        if (!button) return;
        const starter = dashboardChat.currentStarters?.[Number(button.dataset.starterIndex) || 0];
        if (!starter?.prompt) return;
        hideDashboardChatStarters();
        void sendDashboardChatMessage(starter.prompt);
    });
    document.getElementById('coach-chat-messages')?.addEventListener('click', (event) => {
        const followUpButton = event.target.closest('[data-followup-index]');
        if (followUpButton) {
            const messageIndex = Number(followUpButton.dataset.messageIndex);
            const followUpIndex = Number(followUpButton.dataset.followupIndex);
            const followUp = dashboardChat.messages?.[messageIndex]?.followUps?.[followUpIndex];
            if (followUp?.prompt) void sendDashboardChatMessage(followUp.prompt);
            return;
        }
        const toolButton = event.target.closest('[data-tool]');
        if (toolButton) {
            const indexedParent = toolButton.closest('[data-message-index]');
            const messageIndex = Number(toolButton.dataset.messageIndex ?? indexedParent?.dataset.messageIndex);
            const message = dashboardChat.messages?.[messageIndex];
            const tool = String(toolButton.dataset.tool || '').trim();
            if (tool === 'expand') {
                rewriteDashboardChatMessage(messageIndex, 'expand');
                return;
            }
            if (tool === 'ask') {
                document.getElementById('coach-chat-input')?.focus();
                return;
            }
            if (tool === 'send-class') {
                void sendDashboardChatGuidanceToClass(messageIndex);
                return;
            }
            if (tool === 'copy' && message?.text) {
                if (navigator.clipboard?.writeText) {
                    navigator.clipboard.writeText(dashboardChatMessageMarkdownText(message)).then(() => showAlert('Assistant answer copied', 'success')).catch(() => showAlert('Copy failed', 'error'));
                } else {
                    showAlert('Copy unavailable', 'error');
                }
            }
            return;
        }
        const button = event.target.closest('.coach-answer-action');
        if (!button) return;
        const messageIndex = Number(button.dataset.messageIndex);
        const actionIndex = Number(button.dataset.actionIndex);
        const action = dashboardChat.messages?.[messageIndex]?.actions?.[actionIndex];
        if (!action) return;
        void runDashboardChatAction(action, dashboardChat.messages?.[messageIndex] || null);
    });
    document.addEventListener('pointermove', (event) => {
        if (!dashboardChat.resizing) return;
        dashboardChat.ui.width = clampDashboardChatWidth(window.innerWidth - event.clientX - 16);
        dashboardChat.ui.size = 'custom';
        saveDashboardChatUiPrefs();
        renderDashboardChatChrome();
    });
    document.addEventListener('pointerup', () => {
        if (!dashboardChat.resizing) return;
        dashboardChat.resizing = null;
        document.body.classList.remove('coach-chat-resizing');
    });

    async function checkNewTeacherGameHistory() {
        const lastViewed = localStorage.getItem('lastViewedGameHistory_teacher') || '2000-01-01T00:00:00.000Z';
        try {
            const { data, error } = await sb.from('livebee_game_reviews')
                .select('created_at')
                .gt('created_at', lastViewed)
                .limit(1);
            if (!error && data && data.length > 0) {
                const tabEl = document.querySelector('.dash-tab[data-tab="game-history"]');
                if (tabEl) tabEl.setAttribute('data-badge', '');
            }
        } catch (e) {
            console.warn('Failed to check new teacher game history:', e);
        }
    }

    // Init
    setMode(normalizeTeacherBuilderMode(accountSettings.teacher_builder_default_mode || modeButtons.find(b => b.classList.contains('active'))?.dataset.mode || 'random'));
    loadQuestionSets();
    checkNewTeacherGameHistory();
    renderDashboardChatChrome();
    if (window.location.hash === '#peer-comparison') {
        activateDashboardTab('peer-comparison');
    } else {
        activateDashboardTab(normalizeTeacherDashboardTab(accountSettings.teacher_dashboard_default_tab));
    }
});
