import { test, expect } from '@playwright/test';
import { ActionsService, parseDependentsCount, formatDependentsCount } from '../src/services/actionsService';

type FetchStub = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

test.describe('example action stats', () => {
  test('preserves measured zero and partial description coverage', async () => {
    const originalFetch = global.fetch;
    const exampleActions = {
      method: 'description-v1', withDescription: 2, withoutDescription: 3,
      helloWorldCandidates: 0, templateCandidates: 0, candidates: 0
    };
    const exampleImplementations = {
      version: 1, match: 0, inspected_nonmatch: 1, unknown: 1, uninspected: 3
    };
    global.fetch = async () => new Response(JSON.stringify({ total: 5, exampleActions, exampleImplementations }));
    const service = new ActionsService();
    try {
      const stats = await service.fetchStats();
      expect(stats.exampleActions).toEqual(exampleActions);
      expect(stats.exampleImplementations).toEqual(exampleImplementations);
    } finally {
      service.destroy();
      global.fetch = originalFetch;
    }
  });

  test('does not fabricate counts from an older stats response', async () => {
    const originalFetch = global.fetch;
    global.fetch = async () => new Response(JSON.stringify({ total: 5 }));
    const service = new ActionsService();
    try {
      const stats = await service.fetchStats();
      expect(stats.exampleActions).toBeNull();
      expect(stats.exampleImplementations).toBeNull();
    } finally {
      service.destroy();
      global.fetch = originalFetch;
    }
  });

  test('preserves the complete nested source observation when fetching a full action', async () => {
    const originalFetch = global.fetch;
    const exampleImplementation = {
      version: 1, status: 'unknown', reason: 'unsupported_runtime',
      checkedAt: '2026-12-11T18:00:00Z', sourceCommit: 'b'.repeat(40),
      mirrorCommit: null, definitionPath: 'action.yml', entrypointPath: null,
      evidence: []
    };
    global.fetch = async () => new Response(JSON.stringify({
      owner: 'test', name: 'action', actionType: { actionType: 'Node', exampleImplementation }
    }));
    const service = new ActionsService();
    try {
      const action = await service.fetchActionDetail('test', 'action');
      expect(action?.actionType.exampleImplementation).toEqual(exampleImplementation);
    } finally {
      service.destroy();
      global.fetch = originalFetch;
    }
  });
});

function makeCountingFetch(): { fetchStub: FetchStub; getCallCount: () => number } {
  let callCount = 0;
  const fetchStub: FetchStub = async () => {
    callCount += 1;
    return {
      ok: true,
      status: 200,
      statusText: 'OK',
      text: async () => `content-${callCount}`
    } as Response;
  };
  return { fetchStub, getCallCount: () => callCount };
}

test.describe('actionsService README client-side cache', () => {
  let originalFetch: typeof fetch;

  test.beforeEach(() => {
    originalFetch = global.fetch;
  });

  test.afterEach(() => {
    global.fetch = originalFetch;
  });

  test('a second call within the TTL does not hit the network again', async () => {
    const { fetchStub, getCallCount } = makeCountingFetch();
    global.fetch = fetchStub as typeof fetch;

    const service = new ActionsService();
    try {
      const first = await service.fetchReadme('owner1', 'repo1', 'v1.0.0');
      expect(getCallCount()).toBe(1);
      expect(first).toBe('content-1');

      const second = await service.fetchReadme('owner1', 'repo1', 'v1.0.0');
      expect(getCallCount()).toBe(1);
      expect(second).toBe('content-1');
    } finally {
      service.destroy();
    }
  });

  test('a call for a different version fetches again', async () => {
    const { fetchStub, getCallCount } = makeCountingFetch();
    global.fetch = fetchStub as typeof fetch;

    const service = new ActionsService();
    try {
      await service.fetchReadme('owner1', 'repo1', 'v1.0.0');
      expect(getCallCount()).toBe(1);

      await service.fetchReadme('owner1', 'repo1', 'v2.0.0');
      expect(getCallCount()).toBe(2);
    } finally {
      service.destroy();
    }
  });

  test('a call for a different owner or name fetches again', async () => {
    const { fetchStub, getCallCount } = makeCountingFetch();
    global.fetch = fetchStub as typeof fetch;

    const service = new ActionsService();
    try {
      await service.fetchReadme('owner1', 'repo1', 'v1.0.0');
      expect(getCallCount()).toBe(1);

      await service.fetchReadme('owner2', 'repo1', 'v1.0.0');
      expect(getCallCount()).toBe(2);

      await service.fetchReadme('owner1', 'repo2', 'v1.0.0');
      expect(getCallCount()).toBe(3);
    } finally {
      service.destroy();
    }
  });

  test('cache entry expires after the TTL and triggers a new fetch', async () => {
    const { fetchStub, getCallCount } = makeCountingFetch();
    global.fetch = fetchStub as typeof fetch;

    const realNow = Date.now;
    let now = realNow();
    Date.now = () => now;

    const service = new ActionsService();
    try {
      await service.fetchReadme('owner1', 'repo1', 'v1.0.0');
      expect(getCallCount()).toBe(1);

      // Still within the 10-minute TTL.
      now += 9 * 60 * 1000;
      await service.fetchReadme('owner1', 'repo1', 'v1.0.0');
      expect(getCallCount()).toBe(1);

      // Past the 10-minute TTL.
      now += 2 * 60 * 1000;
      const afterExpiry = await service.fetchReadme('owner1', 'repo1', 'v1.0.0');
      expect(getCallCount()).toBe(2);
      expect(afterExpiry).toBe('content-2');
    } finally {
      Date.now = realNow;
      service.destroy();
    }
  });

  test('a 404 response is cached as a miss and is not retried within the TTL', async () => {
    let callCount = 0;
    global.fetch = (async () => {
      callCount += 1;
      return {
        ok: false,
        status: 404,
        statusText: 'Not Found',
        text: async () => ''
      } as Response;
    }) as typeof fetch;

    const service = new ActionsService();
    try {
      const first = await service.fetchReadme('owner1', 'repo1', 'v1.0.0');
      expect(callCount).toBe(1);
      expect(first).toBeNull();

      const second = await service.fetchReadme('owner1', 'repo1', 'v1.0.0');
      expect(callCount).toBe(1);
      expect(second).toBeNull();
    } finally {
      service.destroy();
    }
  });
});

test.describe('dependents count parsing', () => {
  test('parseDependentsCount strips thousands separators instead of truncating', () => {
    // Regression test: parseInt() alone stops at the first comma, so
    // "16,842,392" would incorrectly parse as 16.
    expect(parseDependentsCount('16,842,392')).toBe(16842392);
    expect(parseDependentsCount('15,356,161')).toBe(15356161);
    expect(parseDependentsCount('999')).toBe(999);
    expect(parseDependentsCount('999+')).toBe(999.5);
    expect(parseDependentsCount('1,234+')).toBe(1234.5);
    expect(parseDependentsCount('0')).toBe(0);
    expect(parseDependentsCount(undefined)).toBeNull();
    expect(parseDependentsCount(null)).toBeNull();
    expect(parseDependentsCount('')).toBeNull();
    expect(parseDependentsCount('not-a-number')).toBeNull();
    expect(parseDependentsCount('12oops')).toBeNull();
  });

  test('formatDependentsCount strips thousands separators instead of truncating', () => {
    // Use toLocaleString() for the expected value so this test doesn't
    // depend on the runtime's locale (thousands separator may be "," or ".").
    expect(formatDependentsCount('16,842,392')).toBe((16842392).toLocaleString());
    expect(formatDependentsCount('15,356,161')).toBe((15356161).toLocaleString());
    expect(formatDependentsCount('999')).toBe('999');
    expect(formatDependentsCount('999+')).toBe('999+');
    expect(formatDependentsCount('1,234+')).toBe(`${(1234).toLocaleString()}+`);
    expect(formatDependentsCount('0')).toBe('0');
    expect(formatDependentsCount(undefined)).toBe('Unknown');
    expect(formatDependentsCount(null)).toBe('Unknown');
    expect(formatDependentsCount('')).toBe('Unknown');
    expect(formatDependentsCount('not-a-number')).toBe('Unknown');
  });
});
