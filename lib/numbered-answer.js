(function (root, factory) {
  const check = factory();
  if (typeof module === 'object' && module.exports) module.exports = check;
  else root.ihbbNumberedAnswer = check;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  const romans = 'I II III IV V VI VII VIII IX X XI XII XIII XIV XV XVI XVII XVIII XIX XX XXI XXII XXIII XXIV XXV XXVI XXVII XXVIII XXIX XXX XXXI XXXII XXXIII XXXIV XXXV XXXVI XXXVII XXXVIII XXXIX'.split(' ');
  const clean = s => String(s ?? '').normalize('NFKC').replace(/[^a-z0-9]+/gi, ' ').trim();
  function number(token, war) {
    if (/^[1-9][0-9]?$/.test(token)) return Number(token);
    if (war && /^one$/i.test(token)) return 1;
    if (war && /^two$/i.test(token)) return 2;
    return romans.indexOf(token.toUpperCase()) + 1;
  }
  // null leaves ordinary names and other answer formats to the existing grader.
  function numberedAnswer(user, expected, aliases = []) {
    const guess = clean(user).toLowerCase();
    if (!guess) return null;
    const targets = [expected, ...aliases];
    if (targets.some(target => clean(target).toLowerCase() === guess)) return null;
    let conflict = false;
    for (const target of targets) {
      const match = clean(target).match(/^(.+) (\S+)$/);
      if (!match) continue;
      const [, rawStem, token] = match;
      const stem = rawStem.toLowerCase();
      const war = stem === 'world war';
      // For other names, require an explicitly Roman-numbered answer key.
      if (!war && !romans.includes(token)) continue;
      const intended = number(token, war);
      if (!intended) continue;
      if (guess === stem) conflict = true;
      const prefix = stem + ' ';
      if (!guess.startsWith(prefix)) continue;
      const given = number(guess.slice(prefix.length), war);
      if (!given) continue;
      if (given === intended) return true;
      conflict = true;
    }
    return conflict ? false : null;
  }

  // Only a single four-digit key, optionally with an audited numeric prompt.
  // Do not interpret date ranges, era-specific dates, or other moderator notes.
  const yearFormat = /^(?:in\s+)?([1-9][0-9]{3})[.!]?$/i;
  numberedAnswer.exactYear = function (user, expected, aliases = [], question = "") {
    const key = String(expected ?? '').trim().match(/^([1-9][0-9]{3})(?:\s*\(prompt on [“"']?[0-9]{1,3}[”"']?\))?$/i);
    if (!key || (!key[0].includes("(") && !/\b(?:year|date|when)\b/i.test(String(question).slice(-175)))) return null;
    const guess = String(user ?? '').normalize('NFKC').trim();
    return guess.match(yearFormat)?.[1] === key[1] ||
      Boolean(guess) && aliases.some(alias => guess.toLowerCase() === String(alias ?? '').normalize('NFKC').trim().toLowerCase());
  };
  return numberedAnswer;
});
