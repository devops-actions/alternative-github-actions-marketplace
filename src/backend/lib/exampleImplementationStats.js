const VERSION = 1;
const REFERENCES = [
  ['actions/typescript-action', '57b9acc0d972b482f0db345fa09703f3612fda95', 'dist/index.js'],
  ['actions/javascript-action', '1fead38ed9c0cc1cee241ecea2e5b3e28772eab6', 'dist/index.js'],
  ['actions/hello-world-docker-action', '8bcd8e1af3c095561f1043123848fc8b2db0f189', 'Dockerfile']
];

function emptyExampleImplementationStats() {
  return { version: VERSION, match: 0, inspected_nonmatch: 0, unknown: 0, uninspected: 0 };
}

function isCommit(value) {
  return typeof value === 'string' && /^[a-f0-9]{40}$/i.test(value);
}

function inspectionStatus(payload) {
  const actionType = payload.actionType;
  if (!actionType || !Object.prototype.hasOwnProperty.call(actionType, 'exampleImplementation')) {
    return 'uninspected';
  }

  const observation = actionType.exampleImplementation;
  if (!observation || observation.version !== VERSION) return 'unknown';
  if (observation.status === 'unknown') return 'unknown';
  if (observation.status !== 'match' && observation.status !== 'inspected_nonmatch') return 'unknown';
  if (!isCommit(observation.sourceCommit)
    || typeof observation.checkedAt !== 'string' || !Number.isFinite(Date.parse(observation.checkedAt))
    || !Array.isArray(observation.evidence) || observation.evidence.length === 0
    || observation.evidence.some(file => !file || typeof file.path !== 'string'
      || !file.path.trim() || !isCommit(file.gitBlobSha))) return 'unknown';

  if (observation.status === 'match') {
    const reference = observation.reference;
    if (!reference || !REFERENCES.some(([repository, commit, path]) =>
      reference.repository === repository && reference.commit === commit && reference.path === path)) {
      return 'unknown';
    }
    if (!observation.evidence.some(file => file.path === reference.path)) return 'unknown';
    if (reference.path === 'Dockerfile'
      && !observation.evidence.some(file => file.path === 'entrypoint.sh')) return 'unknown';
  }

  return observation.status;
}

function updateExampleImplementationStats(stats, newPayload, oldPayload = null) {
  const updated = { ...stats };
  if (oldPayload) updated[inspectionStatus(oldPayload)] -= 1;
  if (newPayload) updated[inspectionStatus(newPayload)] += 1;
  return updated;
}

module.exports = { VERSION, emptyExampleImplementationStats, updateExampleImplementationStats };
