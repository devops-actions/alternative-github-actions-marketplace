const { computeStats } = require('../lib/computeStats');
const { STATS_CACHE_PARTITION, STATS_CACHE_ROW } = require('../lib/statsCache');
const { emptyExampleActionStats, updateExampleActionStats } = require('../lib/exampleActionStats');
const { emptyExampleImplementationStats } = require('../lib/exampleImplementationStats');
const observation = require('./data/exampleImplementation.json');

function fakeTableClient(entities) {
  return {
    async *listEntities() {
      for (const e of entities) {
        yield e;
      }
    }
  };
}

function actionEntity(owner, name, payload = {}) {
  return {
    partitionKey: owner,
    rowKey: name,
    PayloadJson: JSON.stringify({ owner, name, ...payload })
  };
}

describe('computeStats', () => {
  it('does not count the stats cache row that lives in the same table', async () => {
    // Regression: the cache entity has CacheJson rather than PayloadJson, so it
    // parsed to an empty payload and still incremented `total`. That made
    // /actions/stats report exactly one more action than /actions/list
    // returned, which looked like the two endpoints disagreed.
    const client = fakeTableClient([
      actionEntity('alpha', 'one'),
      actionEntity('beta', 'two'),
      {
        partitionKey: STATS_CACHE_PARTITION,
        rowKey: STATS_CACHE_ROW,
        CacheJson: JSON.stringify({ stats: { total: 999 } })
      }
    ]);

    const stats = await computeStats(client);

    expect(stats.total).toBe(2);
  });

  it('aggregates type, verified, archived and OpenSSF counts', async () => {
    const client = fakeTableClient([
      actionEntity('a', '1', { actionType: { actionType: 'Node' }, verified: true, openssf_score: 7 }),
      actionEntity('b', '2', { actionType: { actionType: 'Docker' }, repoInfo: { archived: true } }),
      actionEntity('c', '3', { actionType: { actionType: 'Node' }, ossf: true })
    ]);

    const stats = await computeStats(client);

    expect(stats).toEqual({
      total: 3,
      byType: { Node: 2, Docker: 1 },
      verified: 1,
      archived: 1,
      // 'a' has a leftover openssf_score but ossf !== true, so it is not
      // counted -- only ossf === true reflects a confirmed Scorecard result.
      withOssf: 1,
      exampleActions: { ...emptyExampleActionStats(), withoutDescription: 3 },
      exampleImplementations: { ...emptyExampleImplementationStats(), uninspected: 3 }
    });
  });

  it('returns zeroed counts for an empty table', async () => {
    const stats = await computeStats(fakeTableClient([]));

    expect(stats).toEqual({
      total: 0, byType: {}, verified: 0, archived: 0, withOssf: 0,
      exampleActions: emptyExampleActionStats(),
      exampleImplementations: emptyExampleImplementationStats()
    });
  });

  it('counts description indicators and unknown coverage without treating forks as copies', async () => {
    const stats = await computeStats(fakeTableClient([
      actionEntity('a', 'one', { description: ' A Hello, World! example with extra functionality ' }),
      actionEntity('b', 'two', { description: 'Greet someone and record the time.' }),
      actionEntity('c', 'three', { description: ' Provide  a description HERE! ' }),
      actionEntity('d', 'hello-world', { description: 'Deploy production', forkFound: true }),
      actionEntity('e', 'five', { description: null }),
      actionEntity('f', 'six', { description: ' ' }),
      actionEntity('g', 'seven', { description: { text: 'hello world' } }),
      { PayloadJson: 'invalid' },
      { partitionKey: STATS_CACHE_PARTITION, CacheJson: '{}' }
    ]));
    expect(stats.total).toBe(7);
    expect(stats.exampleActions).toEqual({
      method: 'description-v1',
      withDescription: 4,
      withoutDescription: 3,
      helloWorldCandidates: 2,
      templateCandidates: 1,
      candidates: 3
    });
  });

  it('applies creation, metadata changes, and missing-description deltas consistently', () => {
    const template = { description: 'Provide a description here' };
    const greeting = { description: 'HELLO-WORLD' };
    let stats = updateExampleActionStats(emptyExampleActionStats(), template);
    stats = updateExampleActionStats(stats, greeting, template);
    expect(stats).toEqual({
      ...emptyExampleActionStats(), withDescription: 1, helloWorldCandidates: 1, candidates: 1
    });
    stats = updateExampleActionStats(stats, {}, greeting);
    expect(stats).toEqual({ ...emptyExampleActionStats(), withoutDescription: 1 });
    stats = updateExampleActionStats(stats, { description: 'helloworld deployment' }, {});
    expect(stats).toEqual({ ...emptyExampleActionStats(), withDescription: 1 });
  });

  it('partitions source inspection coverage independently from description candidates', async () => {
    const entities = ['match', 'inspected_nonmatch', 'unknown'].map((status, i) =>
      actionEntity('a', String(i), {
        description: 'Deploy production',
        actionType: { actionType: 'Node', nodeVersion: '24', exampleImplementation: { ...observation, status } }
      }));
    entities.push(actionEntity('b', 'uninspected', { description: 'Hello World' }));
    const stats = await computeStats(fakeTableClient(entities));
    expect(stats.exampleImplementations).toEqual({
      version: 1, match: 1, inspected_nonmatch: 1, unknown: 1, uninspected: 1
    });
    expect(stats.total).toBe(4);
    expect(stats.exampleActions.candidates).toBe(1);
  });
});
