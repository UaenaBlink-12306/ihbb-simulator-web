const { requireAiAccess } = require('./_security');
const { requestDeepSeekJson } = require('./_deepseek');
const numberedAnswer = require('../lib/numbered-answer');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const access = await requireAiAccess(req, res, { endpoint: 'grade', limit: 180, maxBodyBytes: 65536 });
  if (!access) return;

  try {
    const payload = req.body || {};
    const question = String(payload.question || '');
    const expected = String(payload.expected ?? payload.expected_answer ?? '');
    const aliases = Array.isArray(payload.aliases) ? payload.aliases : [];
    const userAnswer = String(payload.user_answer ?? payload.answer ?? '');
    const strict = !!payload.strict;
    const coachEnabled = !!payload.coach_enabled;
    const coachOnly = !!payload.coach_only;
    const coachDepth = String(payload.coach_depth || 'full');
    const suppliedCorrect = (typeof payload.correct === 'boolean') ? !!payload.correct : null;
    const suppliedReason = String(payload.reason || payload.grade_reason || '');
    const meta = (payload.meta && typeof payload.meta === 'object') ? payload.meta : {};

    function normalize(str) {
      return String(str || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    }

    function normalizeCompact(str) {
      return String(str || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '');
    }

    function basicMatch(userAns, expectedAnswer, acceptedAliases = []) {
      const user = normalizeCompact(userAns);
      if (!user) return false;
      if (user === normalizeCompact(expectedAnswer)) return true;
      for (const alias of acceptedAliases) {
        if (user === normalizeCompact(alias)) return true;
      }
      return false;
    }

    function levenshtein(a, b) {
      const left = String(a || '');
      const right = String(b || '');
      if (!left.length) return right.length;
      if (!right.length) return left.length;

      const prev = new Array(right.length + 1);
      const curr = new Array(right.length + 1);
      for (let j = 0; j <= right.length; j += 1) prev[j] = j;

      for (let i = 1; i <= left.length; i += 1) {
        curr[0] = i;
        for (let j = 1; j <= right.length; j += 1) {
          const cost = left[i - 1] === right[j - 1] ? 0 : 1;
          curr[j] = Math.min(
            prev[j] + 1,
            curr[j - 1] + 1,
            prev[j - 1] + cost
          );
        }
        for (let j = 0; j <= right.length; j += 1) prev[j] = curr[j];
      }

      return prev[right.length];
    }

    function lenientMatch(userAns, expectedAnswer, acceptedAliases = []) {
      const user = normalizeCompact(userAns);
      if (!user) return false;

      const candidates = [expectedAnswer, ...(acceptedAliases || [])]
        .map(normalizeCompact)
        .filter(Boolean);
      for (const candidate of candidates) {
        if (user === candidate) return true;
        const maxLen = Math.max(user.length, candidate.length);
        const distance = levenshtein(user, candidate);
        const similarity = maxLen ? 1 - (distance / maxLen) : 0;
        if ((maxLen <= 8 && distance <= 1) || (maxLen <= 18 && distance <= 2) || similarity >= 0.88) {
          return true;
        }
      }
      return false;
    }

    function guessTopic(q) {
      const t = normalize(q);
      if (!t) return 'General';
      if (/(battle|war|campaign|siege|army|navy|admiral|general|military)/.test(t)) return 'Military';
      if (/(treaty|law|constitution|election|minister|president|senate|parliament|policy)/.test(t)) return 'Politics';
      if (/(religion|church|pope|caliph|bishop|buddhi|islam|christian|hindu)/.test(t)) return 'Religion';
      if (/(econom|trade|market|bank|tax|industry|debt|finance)/.test(t)) return 'Economy';
      if (/(art|painting|novel|poem|literature|music|composer|sculpt)/.test(t)) return 'Culture';
      if (/(science|physics|chemistry|biology|medicine|theory|experiment|astronomy)/.test(t)) return 'Science';
      return 'General';
    }

    function iconForFocus(region, topic) {
      const regionIcons = {
        africa: '🌍',
        europe: '🏰',
        'north america': '🦅',
        'latin america': '🗿',
        'middle east': '🕌',
        'east asia': '🏯',
        'south asia': '🪷',
        'southeast asia': '🌴',
        'central asia': '🐎',
        oceania: '🌊',
        world: '🌐'
      };
      const topicIcons = {
        military: '⚔️',
        politics: '🏛️',
        religion: '🕯️',
        economy: '💰',
        culture: '🎭',
        science: '🧪',
        general: '📘'
      };
      const r = String(region || '').toLowerCase();
      const t = String(topic || '').toLowerCase();
      return regionIcons[r] || topicIcons[t] || '📘';
    }

    function fallbackRelatedFacts(region, era, topic) {
      const r = String(region || 'this region');
      const e = String(era || 'this period');
      const t = String(topic || 'General').toLowerCase();
      return [
        `Fact 1: [Timeline Anchor] - Place this in ${e}; similar clues in different eras often indicate different answers.`,
        `Fact 2: [Regional Anchor] - Keep it tied to ${r}; cross-region lookalikes are a common trap.`,
        `Fact 3: [Theme Link] - This is most testable through ${t} consequences, not isolated name recall.`
      ];
    }

    function canonicalAnswerText(answer) {
      const raw = String(answer || '').trim();
      if (!raw) return '';
      const cleaned = raw
        .replace(/\s*\([^)]*\)/g, '')
        .replace(/\s*\[[^\]]*\]/g, '')
        .replace(/\s+/g, ' ')
        .replace(/[ ,;:.]+$/g, '')
        .trim();
      return cleaned || raw;
    }

    function wikiLinkForAnswer(answer) {
      const canonical = canonicalAnswerText(answer);
      if (!canonical) return '';
      return `https://en.wikipedia.org/wiki/${encodeURIComponent(canonical.replace(/\s+/g, '_'))}`;
    }

    function fallbackExplanationBullets(correct, reasonText, region, era, topic) {
      const user = String(userAnswer || '').trim();
      const comparison = correct
        ? 'Your answer already matched the expected target, so focus on remembering the exact clue pattern that made it uniquely right.'
        : (user
          ? `Your answer "${user}" lived near the right topic, but the clue set narrowed to a different answer.`
          : 'Your response was close to the topic area, but the clue set narrowed to a different answer.');
      const anchors = `Use ${era || 'the era'} and ${region || 'the region'} as elimination anchors before you commit.`;
      const topicNote = `Prioritize ${String(topic || 'General').toLowerCase()} clues such as named events, titles, offices, or signature works that point to one target only.`;
      const reasonNote = String(reasonText || 'Focus on the clue that uniquely separates the expected answer from nearby lookalikes.').trim();
      return [comparison, anchors, topicNote, reasonNote].filter(Boolean);
    }

    function fallbackStudyTip(region, era, topic) {
      const place = String(region || 'this region');
      const when = String(era || '').trim();
      const theme = String(topic || 'General').toLowerCase();
      return `Run a short drill on ${place}${when ? ` in ${when}` : ''} and stop on the first clue that rules out the closest lookalike. Focus especially on ${theme} triggers.`;
    }

    function inferTeachingApproach(userAnswerText, reasonText) {
      const answer = String(userAnswerText || '').trim().toLowerCase();
      const reason = String(reasonText || '').trim().toLowerCase();
      if (!answer) return 'introduce_topic';
      if (/(confus|mix|overlap|close|near|related|instead|different answer|not .* but|plausible)/i.test(reason)) {
        return 'diagnose_confusion';
      }
      return answer.split(/\s+/).filter(Boolean).length >= 2
        ? 'diagnose_confusion'
        : 'introduce_topic';
    }

    function buildFallbackCoach(correct, reasonText) {
      const region = String(meta.category || meta.region || 'World') || 'World';
      const era = String(meta.era || '');
      const topic = guessTopic(question);
      const explanationBullets = fallbackExplanationBullets(correct, reasonText, region, era, topic);
      const relatedFacts = fallbackRelatedFacts(region, era, topic);
      const canonicalAnswer = canonicalAnswerText(expected);
      const teachingApproach = inferTeachingApproach(userAnswer, reasonText);
      return {
        summary: correct
          ? 'You got it right. Keep tying clues to the specific historical context.'
          : (teachingApproach === 'diagnose_confusion'
            ? 'This looks like a close mix-up between related ideas.'
            : 'Start by locking in what the correct topic is and why it matters.'),
        explanation: explanationBullets.join(' '),
        explanation_bullets: explanationBullets,
        related_facts: relatedFacts,
        key_clues: [
          'Identify the most specific clue that disambiguates lookalikes.',
          'Lock the answer to a timeline or region anchor before committing.',
          'Prefer named events, titles, and offices over broad topic similarity.'
        ],
        study_tip: fallbackStudyTip(region, era, topic),
        canonical_answer: canonicalAnswer,
        wiki_link: wikiLinkForAnswer(canonicalAnswer),
        study_focus: {
          region,
          era,
          topic,
          icon: iconForFocus(region, topic)
        },
        teaching_approach: teachingApproach,
        error_diagnosis: teachingApproach === 'diagnose_confusion'
          ? String(reasonText || explanationBullets[0]).trim()
          : `The better move here is to learn the core topic first: ${canonicalAnswer} fits this clue set, so anchor on what it is, where it belongs, and the giveaway clues that point to it.`,
        overlap_explainer: teachingApproach === 'diagnose_confusion'
          ? (reasonText || relatedFacts[0])
          : 'This answer does not need a long error postmortem first; focus on recognizing the correct topic and its signature clues.',
        confidence: 'low'
      };
    }

    function normalizeCoach(rawCoach, correct, reasonText) {
      const rc = (rawCoach && typeof rawCoach === 'object') ? rawCoach : {};
      const givenFocus = (rc.study_focus && typeof rc.study_focus === 'object') ? rc.study_focus : {};
      const region = String(givenFocus.region || meta.category || meta.region || 'World').trim() || 'World';
      const era = String(givenFocus.era || meta.era || '').trim();
      const topic = String(givenFocus.topic || guessTopic(question)).trim() || 'General';
      const icon = String(givenFocus.icon || iconForFocus(region, topic)).trim() || iconForFocus(region, topic);
      const confidenceRaw = String(rc.confidence || '').toLowerCase();
      const confidence = (confidenceRaw === 'high' || confidenceRaw === 'medium' || confidenceRaw === 'low') ? confidenceRaw : 'low';
      const keyClues = Array.isArray(rc.key_clues)
        ? rc.key_clues.map(x => String(x || '').trim()).filter(Boolean).slice(0, 4)
        : [];
      const relatedFacts = Array.isArray(rc.related_facts)
        ? rc.related_facts.map(x => String(x || '').trim()).filter(Boolean).slice(0, 5)
        : [];
      const explanationBullets = Array.isArray(rc.explanation_bullets)
        ? rc.explanation_bullets.map(x => String(x || '').trim()).filter(Boolean).slice(0, 5)
        : (String(rc.explanation || '').trim() ? [String(rc.explanation).trim()] : []);
      const fallbackFacts = fallbackRelatedFacts(region, era, topic);
      const mergedExplanationBullets = explanationBullets.length
        ? explanationBullets
        : fallbackExplanationBullets(correct, reasonText, region, era, topic);
      const mergedRelatedFacts = relatedFacts.length ? relatedFacts : fallbackFacts;
      const canonicalAnswer = canonicalAnswerText(rc.canonical_answer || expected);
      const wikiLink = String(rc.wiki_link || wikiLinkForAnswer(canonicalAnswer)).trim();
      const teachingApproach = ['introduce_topic', 'diagnose_confusion'].includes(String(rc.teaching_approach || '').trim())
        ? String(rc.teaching_approach).trim()
        : inferTeachingApproach(userAnswer, reasonText);

      return {
        summary: String(rc.summary || (correct ? 'Correct answer with good clue alignment.' : 'This answer was not accepted; review clue disambiguation.')).trim(),
        explanation: mergedExplanationBullets.join(' ').trim(),
        explanation_bullets: mergedExplanationBullets,
        related_facts: mergedRelatedFacts,
        teaching_approach: teachingApproach,
        error_diagnosis: String(
          rc.error_diagnosis
            || (teachingApproach === 'diagnose_confusion'
              ? (reasonText || mergedExplanationBullets[0])
              : `Start with the topic itself: ${canonicalAnswer} is the answer to learn here, so focus first on its identity, context, and the clues that make it stand out.`)
        ).trim(),
        overlap_explainer: String(
          rc.overlap_explainer
            || (teachingApproach === 'diagnose_confusion'
              ? (mergedRelatedFacts.join(' | ') || reasonText || 'Use the most specific clues to separate related answers.')
              : 'Treat this as a topic-introduction moment first, then use the clue list to recognize it faster next time.')
        ).trim(),
        key_clues: keyClues.length ? keyClues : [
          'Track clues that uniquely identify the expected answer.',
          'Use era and region to eliminate close alternatives.',
          'Prefer named events, titles, and offices over broad topic overlap.'
        ],
        study_tip: String(rc.study_tip || rc.memory_hook || rc.next_check_question || fallbackStudyTip(region, era, topic)).trim(),
        canonical_answer: canonicalAnswer,
        wiki_link: wikiLink,
        study_focus: { region, era, topic, icon },
        confidence
      };
    }

    let providerFailure = '';
    const fallbackMeta = () => ({ source: 'fallback', fallback_code: providerFailure || 'PROVIDER_INVALID_JSON' });
    function hasCoach(value) {
      const coach = value?.coach || value;
      return !!(coach && (String(coach.summary || '').trim()
        || (Array.isArray(coach.explanation_bullets) && coach.explanation_bullets.length)));
    }
    async function callDeepSeek(messages, maxTokens) {
      try {
        return await requestDeepSeekJson({
          model: process.env.DEEPSEEK_MODEL || 'deepseek-v4-flash',
          thinking: { type: 'disabled' }, messages,
          response_format: { type: 'json_object' }, temperature: 0.0, max_tokens: maxTokens
        }, {
          timeoutMs: coachEnabled ? 18000 : 12000,
          validate: value => coachOnly ? hasCoach(value)
            : (typeof value.correct === 'boolean' && (!coachEnabled || value.correct || hasCoach(value)))
        });
      } catch (error) {
        providerFailure = error.code || 'PROVIDER_NETWORK';
        console.warn('DeepSeek grading unavailable:', providerFailure);
        return null;
      }
    }

    const exactYear = numberedAnswer.exactYear(userAnswer, expected, aliases, question);
    const numbered = basicMatch(userAnswer, expected, aliases) ? null : numberedAnswer(userAnswer, expected, aliases);
    const decision = exactYear ?? numbered;
    if (!coachOnly && decision !== null) {
      const reason = exactYear !== null
        ? (decision ? 'Matched the year or an accepted answer.' : 'Use the exact full year from the answer key.')
        : numbered ? 'Accepted an equivalent number format.' : 'The answer needs the same number as the answer key.';
      const result = { correct: decision, reason, source: 'local' };
      if (coachEnabled) result.coach = decision ? null : buildFallbackCoach(false, reason);
      return res.status(200).json(result);
    }

    const fallbackCorrect = decision ?? lenientMatch(userAnswer, expected, aliases);
    const noKeyReason = 'DeepSeek API key not set, using lenient match.';

    if (!process.env.DEEPSEEK_API_KEY) {
      const lockedCorrect = (coachOnly && suppliedCorrect !== null) ? suppliedCorrect : fallbackCorrect;
      const lockedReason = coachOnly ? (suppliedReason || noKeyReason) : noKeyReason;
      const output = { correct: lockedCorrect, reason: lockedReason, source: 'fallback', fallback_code: 'PROVIDER_NOT_CONFIGURED' };
      if (coachEnabled) output.coach = lockedCorrect ? null : buildFallbackCoach(lockedCorrect, lockedReason);
      return res.status(200).json(output);
    }

    if (!coachEnabled) {
      const messages = [
        {
          role: 'system',
          content: [
            'You are an IHBB short-answer grader.',
            'Be lenient on spelling and minor phonetic variations when the intended answer is clear.',
            'If the student answer is understandable and the phonics line up with the expected answer, mark it correct instead of penalizing small spelling mistakes.',
            'Return only JSON: {"correct":boolean,"reason":string}.'
          ].join(' ')
        },
        {
          role: 'user',
          content: JSON.stringify({ question, expected, aliases, user_answer: userAnswer, strict })
        }
      ];
      const result = await callDeepSeek(messages, 220);
      if (!result || typeof result.correct !== 'boolean') {
        return res.status(200).json({ correct: fallbackCorrect, reason: 'AI grading unavailable; used local answer matching.', ...fallbackMeta() });
      }
      let correct = !!result.correct;
      let reason = String(result.reason || '');
      if (!correct && /(spell|typo|phon|pronoun|misspell|capital)/i.test(reason) && lenientMatch(userAnswer, expected, aliases)) {
        correct = true;
        reason = 'Accepted with lenient spelling matching.';
      }
      return res.status(200).json({
        correct,
        reason,
        source: 'deepseek'
      });
    }

    if (coachOnly) {
      const lockedCorrect = suppliedCorrect === null ? fallbackCorrect : suppliedCorrect;
      const lockedReason = suppliedReason || (lockedCorrect ? 'Correct by prior grading pass.' : 'Incorrect by prior grading pass.');
      if (lockedCorrect) {
        return res.status(200).json({ correct: lockedCorrect, reason: lockedReason, coach: null, source: 'deepseek' });
      }
      const coachOnlySystem = [
        'Act as a personalized IHBB coach. Generate only coaching content for an already-graded incorrect answer.',
        'Do not re-grade. Respect provided is_correct and reason as the locked verdict.',
        'Address the student directly and use their wrong answer to explain the mismatch.',
        'Be lenient on spelling and minor phonetic variations when the intended answer is clear.',
        'If the student answer is understandable and the phonics line up with the expected answer, treat it as correct instead of penalizing small spelling mistakes.',
        'Default to introducing the correct topic, not diagnosing the mistake.',
        'Only switch into detailed confusion analysis when the wrong answer is a genuinely plausible mix-up with the expected answer, such as two similar people, events, empires, texts, offices, or concepts.',
        'If the answer looks random, off-topic, or only loosely connected, keep error_diagnosis focused on introducing the correct topic and its basic context instead of dwelling on what went wrong.',
        'Do not write one large paragraph; use bullet-style strings in arrays.',
        'INSTRUCTIONS:',
        '1) summary: one concise personalized takeaway.',
        '2) teaching_approach: return exactly "introduce_topic" or "diagnose_confusion". Default to "introduce_topic".',
        '3) error_diagnosis: if teaching_approach is "introduce_topic", use this field as a short topic-first introduction to the correct answer; if teaching_approach is "diagnose_confusion", explain the likely confusion.',
        '4) overlap_explainer: if teaching_approach is "diagnose_confusion", explain the distinction between the student answer and the correct answer; otherwise keep this brief and secondary.',
        '5) explanation_bullets: 3 to 4 short bullet strings teaching the answer in context.',
        '5) related_facts: 3 to 5 short bullet strings with valuable adjacent facts.',
        '6) key_clues: 2 to 4 short bullet strings for the best giveaway clues.',
        '7) study_tip: one concrete next study move.',
        '8) canonical_answer: the clean answer only, with parenthetical grading notes removed.',
        '9) wiki_link: https://en.wikipedia.org/wiki/{canonical_answer_with_spaces_replaced_by_underscores}.',
        'Return strict JSON with this shape only:',
        '{"coach":{"summary":"1-sentence definitive takeaway.","teaching_approach":"introduce_topic|diagnose_confusion","error_diagnosis":"Topic-first introduction or confusion diagnosis depending on teaching_approach.","overlap_explainer":"Brief secondary distinction field.","explanation_bullets":["Personalized teaching bullet 1","Personalized teaching bullet 2","Personalized teaching bullet 3"],"related_facts":["Fact bullet 1","Fact bullet 2","Fact bullet 3"],"key_clues":["Specific clue that gives it away","A chronological or spatial anchor"],"study_tip":"A concrete next drill or recall move.","canonical_answer":"Clean canonical answer only","wiki_link":"https://en.wikipedia.org/wiki/Clean_Canonical_Answer","study_focus":{"region":"String","era":"String","topic":"String"},"confidence":"low|medium|high"}}'
      ].join('\n');
      const coachOnlyMessages = [
        { role: 'system', content: coachOnlySystem },
        {
          role: 'user',
          content: JSON.stringify({
            question,
            expected_answer: expected,
            user_answer: userAnswer,
            aliases,
            is_correct: lockedCorrect,
            reason: lockedReason,
            category: String(meta.category || meta.region || ''),
            strict,
            coach_depth: coachDepth,
            meta
          })
        }
      ];
      const coached = await callDeepSeek(coachOnlyMessages, 760);
      if (!coached || typeof coached !== 'object') {
        return res.status(200).json({
          correct: lockedCorrect,
          reason: lockedReason,
          ...fallbackMeta(),
          coach: buildFallbackCoach(lockedCorrect, lockedReason)
        });
      }
      const coach = normalizeCoach(coached.coach || coached, lockedCorrect, lockedReason);
      return res.status(200).json({ correct: lockedCorrect, reason: lockedReason, coach, source: 'deepseek' });
    }

    const coachSystem = [
      'Act as a personalized IHBB coach. Your goal is to provide a high-density "Micro-Lesson" that helps a student not just memorize a fact, but understand its place in a broader system of knowledge.',
      'First, grade the answer and return top-level fields: {"correct":boolean,"reason":string}. If the answer is correct, return coach as null.',
      'CONTEXT KEYS PROVIDED: question, expected_answer, user_answer, aliases, strict, category, meta, coach_depth.',
      'Be lenient on spelling and minor phonetic variations when the intended answer is clear.',
      'If the student answer is understandable and the phonics line up with the expected answer, mark it correct instead of penalizing small spelling mistakes.',
      'When the answer is wrong, default to introducing the correct topic instead of over-diagnosing the error.',
      'Only use detailed confusion analysis when the wrong answer is a believable close cousin of the correct answer and the distinction would genuinely teach something useful.',
      'If the answer seems random, off-topic, or weakly connected, treat the response as a topic introduction moment first.',
      'INSTRUCTIONS:',
      '1) Personalize the lesson to the student wrong answer.',
      '2) Do not write one large paragraph; use bullet-style strings in arrays.',
      '3) teaching_approach: return exactly "introduce_topic" or "diagnose_confusion". Default to "introduce_topic".',
      '4) error_diagnosis: if teaching_approach is "introduce_topic", use it to introduce the correct topic and its core context; if teaching_approach is "diagnose_confusion", explain the likely mix-up.',
      '5) overlap_explainer: if teaching_approach is "diagnose_confusion", explain the distinction; otherwise keep it short and secondary.',
      '6) explanation_bullets: 3 to 4 short bullets teaching why the correct answer fits.',
      '7) related_facts: 3 to 5 short bullets with valuable adjacent facts.',
      '8) key_clues: 2 to 4 short bullets identifying the best giveaway clues.',
      '9) canonical_answer must be the clean answer only, with parenthetical grading notes removed.',
      '10) wiki_link must be https://en.wikipedia.org/wiki/{canonical_answer_with_spaces_replaced_by_underscores}.',
      'Use question-specific clues and avoid generic encyclopedia dumps.',
      'OUTPUT FORMAT (Strict JSON, no markdown):',
      '{"correct":boolean,"reason":string,"coach":{"summary":"1-sentence definitive takeaway.","teaching_approach":"introduce_topic|diagnose_confusion","error_diagnosis":"Topic-first introduction or confusion diagnosis depending on teaching_approach.","overlap_explainer":"Brief secondary distinction field.","explanation_bullets":["Personalized teaching bullet 1","Personalized teaching bullet 2","Personalized teaching bullet 3"],"related_facts":["Fact bullet 1","Fact bullet 2","Fact bullet 3"],"key_clues":["Specific clue that gives it away","A chronological or spatial anchor"],"study_tip":"A concrete next drill or recall move.","canonical_answer":"Clean canonical answer only","wiki_link":"https://en.wikipedia.org/wiki/Clean_Canonical_Answer","study_focus":{"region":"String","era":"String","topic":"String"},"confidence":"low|medium|high"}}'
    ].join('\n');

    const coachMessages = [
      { role: 'system', content: coachSystem },
      {
        role: 'user',
        content: JSON.stringify({
          question,
          expected_answer: expected,
          aliases,
          user_answer: userAnswer,
          category: String(meta.category || meta.region || ''),
          strict,
          coach_depth: coachDepth,
          meta
        })
      }
    ];

    const graded = await callDeepSeek(coachMessages, 900);
    if (!graded || typeof graded.correct !== 'boolean') {
      return res.status(200).json({
        correct: fallbackCorrect,
        reason: 'AI grading unavailable; used local answer matching.',
        ...fallbackMeta(),
        coach: fallbackCorrect ? null : buildFallbackCoach(fallbackCorrect, 'Could not parse DeepSeek response, used fallback coach.')
      });
    }

    const correct = !!graded.correct;
    const reason = String(graded.reason || '');
    if (correct) {
      return res.status(200).json({ correct, reason, coach: null, source: 'deepseek' });
    }
    const coach = normalizeCoach(graded.coach || graded, correct, reason);

    return res.status(200).json({ correct, reason, coach, source: 'deepseek' });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Internal error' });
  }
};
