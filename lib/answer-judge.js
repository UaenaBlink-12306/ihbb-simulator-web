(function (root, factory) {
  const judge = factory();
  if (typeof module === 'object' && module.exports) module.exports = judge;
  else root.IHBBAnswerJudge = judge;
})(globalThis, function () {
  'use strict';
  const clean = value => String(value ?? '').replace(/\s+/g, ' ').trim();
  const normalize = value => clean(value).normalize('NFKD').replace(/\p{M}/gu, '')
    .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const directive = /^(?:accept|also accept|also|or|prompt|anti-prompt|do not|don't|reject|be lenient|pronounced|pronunciation)\b/i;
  const accept = /^(?:also accept|accept|also|or)\s+/i;
  const qualified = /\b(?:before|after|until|unless|only if|if mentioned|for .+|in place of|equivalents?|descriptions?|but|prompt|reject|do not|any answer)\b/i;

  function parseAnswer(raw, aliases = [], previousInstructions = []) {
    const alternatives = new Set();
    const rules = new Set(Array.isArray(previousInstructions) ? previousInstructions.map(clean).filter(Boolean) : []);
    function addAlternative(value) {
      const candidate = clean(value).replace(/^[“"]|[”"]$/g, '');
      if (candidate) alternatives.add(candidate);
    }
    function parseRule(text, legacyAlias = false) {
      for (const part of text.split(/\s*;\s*|,\s*(?=(?:accept|prompt|do not|reject)\b)/i)) {
        const clause = clean(part);
        if (!clause) continue;
        if (accept.test(clause) && !qualified.test(clause)) {
          clause.replace(accept, '').split(/\s+or\s+/i).forEach(addAlternative);
        } else if (legacyAlias && !directive.test(clause) && !qualified.test(clause)) {
          addAlternative(clause);
        } else rules.add(clause);
      }
    }
    function readLine(value) {
      const line = clean(value);
      // Only remove recognizable moderator directions. Parentheses can be part of the name.
      return clean(line.replace(/\(([^()]*)\)|\[([^\[\]]*)\]/g, (whole, paren, bracket) => {
        const content = clean(paren ?? bracket);
        if (!directive.test(content)) return whole;
        parseRule(content);
        return ' ';
      }));
    }
    const answer = readLine(raw);
    for (const alias of Array.isArray(aliases) ? aliases : []) {
      const value = readLine(alias);
      if (value) parseRule(value, true);
    }
    alternatives.delete(answer);
    return { answer, aliases: [...alternatives], instructions: [...rules] };
  }

  function judgeAnswer(userAnswer, expected, aliases, instructions) {
    const key = parseAnswer(expected, aliases, instructions);
    const submitted = normalize(userAnswer);
    const result = (correct, reason) => ({
      status: correct === null ? 'pending' : correct ? 'correct' : 'incorrect', correct, reason, source: 'local'
    });
    if (!submitted || /^(?:idk|i don t know|i have no idea|just not attempting to answer)$/.test(submitted)) {
      return result(false, 'No answer attempted.');
    }
    if ([key.answer, ...key.aliases].some(candidate => submitted === normalize(candidate))) {
      return result(true, 'Matches the official answer or an accepted alternative.');
    }
    // The numeral identifies a different individual. An edit-distance match here would reverse the ruling.
    const numbered = /^(.+) (\d+|[ivxlcdm]+)$/;
    const given = submitted.match(numbered);
    const required = normalize(key.answer).match(numbered);
    if (given && required && given[1] === required[1] && /^\d+$/.test(given[2]) === /^\d+$/.test(required[2])) {
      return result(false, 'The number differs from the official answer.');
    }
    return result(null, 'This wording needs a ruling.');
  }

  return Object.freeze({ parseAnswer, judgeAnswer });
});
