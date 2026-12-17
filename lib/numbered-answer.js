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
  return function numberedAnswer(user, expected, aliases = []) {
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
  };
});
