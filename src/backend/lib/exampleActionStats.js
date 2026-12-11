// These are metadata indicators, not a source-code or behavior assessment.
const METHOD = 'description-v1';

function emptyExampleActionStats() {
  return {
    method: METHOD,
    withDescription: 0,
    withoutDescription: 0,
    helloWorldCandidates: 0,
    templateCandidates: 0,
    candidates: 0
  };
}

function contribution(payload) {
  const counts = emptyExampleActionStats();
  if (!payload) return counts;

  const description = typeof payload.description === 'string'
    ? payload.description.trim().toLowerCase().replace(/\s+/g, ' ')
    : '';
  if (!description) {
    counts.withoutDescription = 1;
    return counts;
  }

  counts.withDescription = 1;
  const text = description.replace(/[.!]+$/, '').trim();
  counts.helloWorldCandidates = /\bhello[\s,!?_-]+world\b/.test(text)
    || text === 'greet someone and record the time' ? 1 : 0;
  counts.templateCandidates = text === 'provide a description here' ? 1 : 0;
  counts.candidates = counts.helloWorldCandidates || counts.templateCandidates ? 1 : 0;
  return counts;
}

function updateExampleActionStats(stats, newPayload, oldPayload = null) {
  const next = contribution(newPayload);
  const previous = contribution(oldPayload);
  const updated = { ...stats };
  for (const key of Object.keys(next)) {
    if (key !== 'method') updated[key] += next[key] - previous[key];
  }
  return updated;
}

module.exports = { METHOD, emptyExampleActionStats, updateExampleActionStats };
