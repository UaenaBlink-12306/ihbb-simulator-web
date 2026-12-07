/* Account-scoped, browser-local assignment checkpoints. */
(function (root) {
  const prefix = 'ihbb_assignment_progress_';
  const key = (user, id, mode = 'first') => prefix + encodeURIComponent(user) + '_' + encodeURIComponent(id) + '_' + mode;
  function read(user, id, mode = 'first') {
    try {
      const value = JSON.parse(localStorage.getItem(key(user, id, mode)));
      if (!user || !value || value.version !== 1 || value.user !== user || value.id !== id || value.mode !== mode || !Array.isArray(value.items) || !value.items.length || !value.items.every(item => item && item.id && typeof item.question === 'string' && typeof item.answer === 'string') || !Array.isArray(value.results) || value.results.length > value.items.length || !value.results.every(x => x === null || typeof x === 'boolean') || !Array.isArray(value.answers) || value.answers.length !== value.results.length) return null;
      return value;
    } catch { return null; }
  }
  function officialAttempts(submission) {
    return (Array.isArray(submission?.attempts) ? submission.attempts : [])
      .filter(attempt => attempt && Object.prototype.hasOwnProperty.call(attempt, 'system_correct'))
      .map(attempt => {
        const ruling = submission.grading_overrides?.[attempt.question_id];
        const reviewed = ruling?.active === true;
        return { ...attempt, reviewed, correct: reviewed ? ruling.correct : attempt.system_correct };
      });
  }

  function applyOfficialResults(session, submission, rows) {
    if (!session || !Array.isArray(session.results) || !Array.isArray(session.meta)
        || !session.meta.some(meta => meta?.assignment_id === submission.assignment_id && meta.retry_mode === 'first')) return false;
    const byAttempt = new Map(rows.map(row => [row.client_attempt_id, row]));
    let changed = false;
    session.meta.forEach((meta, i) => {
      if (meta?.assignment_id !== submission.assignment_id || meta.retry_mode !== 'first') return;
      const row = byAttempt.get(meta.client_attempt_id);
      if (!row) return;
      const status = row.correct === null ? 'pending' : row.correct ? 'correct' : 'incorrect';
      const reason = row.reviewed ? 'Teacher ruling.' : row.reason;
      const requested = !row.reviewed && row.review_requested;
      if (session.results[i] === row.correct && meta.status === status && meta.reason === reason
          && !!meta.review_requested === !!requested) return;
      session.results[i] = row.correct;
      Object.assign(meta, { status, reason, review_requested: requested, failure_code: '' });
      changed = true;
    });
    if (changed) {
      session.total = session.results.filter(value => typeof value === 'boolean').length;
      session.correct = session.results.filter(value => value === true).length;
      session.acc = session.total ? Math.round(100 * session.correct / session.total) : 0;
    }
    return changed;
  }
  root.AssignmentProgress = {
    read, officialAttempts, applyOfficialResults,
    save(user, id, mode, data) {
      if (!user || !id) return false;
      try { localStorage.setItem(key(user, id, mode), JSON.stringify({ ...data, version: 1, user, id, mode, savedAt: Date.now() })); return true; } catch { return false; }
    },
    remove(user, id, mode) { try { localStorage.removeItem(key(user, id, mode)); } catch {} },
    list(user) {
      const found = [];
      try { for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k.startsWith(prefix)) continue;
        try { const v = JSON.parse(localStorage.getItem(k)); const valid = v && read(user, v.id, v.mode); if (valid) found.push(valid); } catch {}
      } } catch {}
      return found.sort((a, b) => b.savedAt - a.savedAt);
    },
    matches(saved, items) {
      return saved && saved.items.length === items.length && saved.items.every(old => items.some(item => String(item.id) === String(old.id) && item.question === old.question && item.answer === old.answer));
    }
  };
})(window);
