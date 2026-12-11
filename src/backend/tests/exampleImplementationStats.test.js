const { emptyExampleImplementationStats, updateExampleImplementationStats } = require('../lib/exampleImplementationStats');
const observation = require('./data/exampleImplementation.json');

function payload(value = observation, actionType = 'Node') {
  return { actionType: { actionType, nodeVersion: '24', exampleImplementation: value } };
}

describe('example implementation coverage', () => {
  it.each([
    null,
    { ...observation, version: 2 },
    { ...observation, status: 'future_status' },
    { ...observation, sourceCommit: null },
    { ...observation, checkedAt: 'invalid' },
    { ...observation, evidence: [] },
    { ...observation, evidence: [{ path: 'dist/index.js', gitBlobSha: 'invalid' }] },
    { ...observation, reference: { ...observation.reference, commit: 'a'.repeat(40) } }
  ])('counts invalid or unsupported observations as unknown, not matches (%j)', (value) => {
    const stats = updateExampleImplementationStats(emptyExampleImplementationStats(), payload(value));
    expect(stats).toEqual({ version: 1, match: 0, inspected_nonmatch: 0, unknown: 1, uninspected: 0 });
  });

  it('keeps unknown and missing inspection distinct while applying status changes', () => {
    const missing = { actionType: { actionType: 'Node' } };
    let stats = updateExampleImplementationStats(emptyExampleImplementationStats(), missing);
    stats = updateExampleImplementationStats(stats, payload(), missing);
    expect(stats).toEqual({ version: 1, match: 1, inspected_nonmatch: 0, unknown: 0, uninspected: 0 });
    const nonmatch = payload({ ...observation, status: 'inspected_nonmatch', reference: null });
    stats = updateExampleImplementationStats(stats, nonmatch, payload());
    expect(stats).toEqual({ version: 1, match: 0, inspected_nonmatch: 1, unknown: 0, uninspected: 0 });
    stats = updateExampleImplementationStats(stats, payload({ ...observation, status: 'unknown' }), nonmatch);
    expect(stats).toEqual({ version: 1, match: 0, inspected_nonmatch: 0, unknown: 1, uninspected: 0 });
  });

  it.each([
    observation.reference,
    {
      repository: 'actions/javascript-action',
      commit: '1fead38ed9c0cc1cee241ecea2e5b3e28772eab6',
      path: 'dist/index.js'
    }
  ])('requires Node reference-path evidence for $repository', (reference) => {
    const node = {
      ...observation,
      reference,
      evidence: [{ path: 'README.md', gitBlobSha: 'd'.repeat(40) }]
    };
    expect(updateExampleImplementationStats(emptyExampleImplementationStats(), payload(node)).unknown).toBe(1);
    node.evidence.push({ path: 'dist/index.js', gitBlobSha: 'e'.repeat(40) });
    expect(updateExampleImplementationStats(emptyExampleImplementationStats(), payload(node)).match).toBe(1);
  });

  it('requires the Docker entrypoint evidence as well as the pinned reference', () => {
    const docker = {
      ...observation,
      entrypointPath: 'entrypoint.sh',
      evidence: [{ path: 'Dockerfile', gitBlobSha: 'd'.repeat(40) }],
      reference: {
        repository: 'actions/hello-world-docker-action',
        commit: '8bcd8e1af3c095561f1043123848fc8b2db0f189',
        path: 'Dockerfile'
      }
    };
    const withoutEntrypoint = updateExampleImplementationStats(emptyExampleImplementationStats(), payload(docker, 'Docker'));
    expect(withoutEntrypoint.unknown).toBe(1);
    docker.evidence.push({ path: 'entrypoint.sh', gitBlobSha: 'e'.repeat(40) });
    expect(updateExampleImplementationStats(emptyExampleImplementationStats(), payload(docker, 'Docker')).match).toBe(1);
  });

  it('uses the source observation rather than assuming adjacent runtime metadata has the same revision', () => {
    const stats = updateExampleImplementationStats(emptyExampleImplementationStats(), {
      actionType: { actionType: 'Node', nodeVersion: '20', exampleImplementation: observation }
    });
    expect(stats.match).toBe(1);
    const unsupported = updateExampleImplementationStats(emptyExampleImplementationStats(), payload({
      ...observation, status: 'unknown', reason: 'unsupported_runtime'
    }));
    expect(unsupported.unknown).toBe(1);
  });
});
