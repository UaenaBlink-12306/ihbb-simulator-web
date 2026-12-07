'use strict';

const { SUPABASE_URL, SUPABASE_AUTH_KEY, SUPABASE_SERVICE_ROLE_KEY } = require('./_security');

const pending = { correct: null, status: 'pending', source: 'fallback', fallback_code: 'HOMEWORK_REVIEW',
  reason: 'Your answer will be saved for teacher review.' };

async function gradeAssignment(req, res, access, gradePayload) {
  const { assignment_id, question_id, client_attempt_id } = req.body;
  const answer = String(req.body.user_answer ?? req.body.answer ?? '');
  if (!/^[0-9a-f-]{36}$/i.test(assignment_id) || !question_id || !client_attempt_id || String(client_attempt_id).length > 120 || answer.length > 500) {
    return res.status(400).json({ error: 'Invalid homework attempt.' });
  }
  try {
    const keyUrl = new URL(SUPABASE_URL + '/rest/v1/assignment_questions');
    keyUrl.search = new URLSearchParams({ assignment_id: 'eq.' + assignment_id, question_id: 'eq.' + question_id,
      select: 'question_text,answer_text,aliases', limit: '1' }).toString();
    const keyResponse = await fetch(keyUrl, { headers: { apikey: SUPABASE_AUTH_KEY, Authorization: 'Bearer ' + access.token },
      signal: AbortSignal.timeout(5000) });
    if (!keyResponse.ok) return res.status(200).json(pending);
    const [question] = await keyResponse.json();
    if (!question) return res.status(404).json({ error: 'Assignment question unavailable.' });
    // Only the saved assignment and typed answer may influence the official grade.
    let verdict;
    const capture = { status() { return this; }, json(value) { verdict = value; } };
    await gradePayload({ body: { question: question.question_text, expected: question.answer_text,
      aliases: question.aliases || [], user_answer: answer } }, capture, access);
    if (typeof verdict?.correct !== 'boolean') return res.status(200).json(verdict?.correct === null ? verdict : pending);
    const saved = await fetch(SUPABASE_URL + '/rest/v1/rpc/save_assignment_ruling', {
      method: 'POST', signal: AbortSignal.timeout(5000),
      headers: { apikey: SUPABASE_SERVICE_ROLE_KEY, Authorization: 'Bearer ' + SUPABASE_SERVICE_ROLE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_assignment: assignment_id, p_student: access.user.id, p_question: question_id,
        p_attempt: client_attempt_id, p_answer: answer, p_correct: verdict.correct, p_reason: String(verdict.reason || ''),
        p_expected: question.answer_text, p_aliases: question.aliases || [], p_prompt: question.question_text })
    });
    if (!saved.ok) return res.status(200).json(pending);
    const ruling = await saved.json();
    if (typeof ruling?.correct !== 'boolean') return res.status(200).json(pending);
    return res.status(200).json({ ...verdict, ...ruling, status: ruling.correct ? 'correct' : 'incorrect' });
  } catch {
    return res.status(200).json(pending);
  }
}

module.exports = { gradeAssignment };
