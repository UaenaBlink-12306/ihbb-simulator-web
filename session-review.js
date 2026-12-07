(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.IHBBSessionReview = factory();
})(typeof globalThis === 'object' ? globalThis : this, function () {
  function summarize(record) {
    const results = Array.isArray(record?.results) ? record.results : [];
    const detailed = results.length > 0;
    const correct = detailed ? results.filter(result => result === true).length : Number(record?.correct) || 0;
    const missed = detailed ? results.filter(result => result === false).length : Math.max(0, (Number(record?.total) || 0) - correct);
    const pending = results.filter(result => result === null).length;
    const ruled = correct + missed;
    return { correct, missed, pending, accuracy: ruled ? Math.round(100 * correct / ruled) : null };
  }

  // Saved question snapshots allow replay after a custom set has been removed.
  function selectQuestions(record, onlyMissed, findItem) {
    if (!Array.isArray(record?.items)) return [];
    const items = [];
    record.items.forEach((rawId, index) => {
      if (onlyMissed && record.results?.[index] !== false) return;
      const id = String(rawId || '').trim();
      if (!id) return;
      const saved = record.meta?.[index];
      const original = findItem(id);
      if (saved?.question_text && saved.expected_answer) {
        const same = original?.question === saved.question_text && original.answer === saved.expected_answer;
        items.push({
          ...(same ? original : {}),
          id, question: saved.question_text, answer: saved.expected_answer,
          aliases: saved.aliases || (same ? original.aliases : []) || [],
          instructions: saved.instructions || (same ? original.instructions : []) || [],
          meta: { category: saved.category || '', era: saved.era || '', source: saved.source || '' }
        });
      } else if (original) items.push(original);
    });
    return items;
  }

  return { summarize, selectQuestions };
});
