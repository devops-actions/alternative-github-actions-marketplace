const { Readable } = require('stream');
const { ActionRecord } = require('../lib/actionRecord');
const { setTableClient } = require('../lib/tableStorage');
const { setSnapshotBlobClient } = require('../lib/snapshotStore');
const { FakeTableClient } = require('../integration/support/fakeTableClient');
const get = require('../ActionsAuthoritativeGet');
const write = require('../ActionsConditionalUpsert');

function context() {
  return {
    bindingData: { owner: 'example', name: 'action' },
    log: { warn: jest.fn(), error: jest.fn() }
  };
}

describe('authoritative collector contract', () => {
  let table;
  let blobs;

  beforeEach(() => {
    table = new FakeTableClient();
    setTableClient(table);
    blobs = new Map();
    setSnapshotBlobClient(null, {
      createIfNotExists: jest.fn(),
      getBlockBlobClient: (name) => ({
        upload: async (body) => { blobs.set(name, Buffer.from(body)); },
        download: async () => {
          if (!blobs.has(name)) throw Object.assign(new Error('Missing blob'), { statusCode: 404 });
          return { readableStreamBody: Readable.from([blobs.get(name)]) };
        }
      })
    });
  });

  afterEach(() => {
    setTableClient(null);
    setSnapshotBlobClient(null, null);
    jest.restoreAllMocks();
  });

  it('hydrates the exact stored payload, without adding or removing decorated fields', async () => {
    const payload = {
      owner: 'example', name: 'action', ossfScore: 7,
      _metadata: { custom: true }, openssf_score: 'original',
      immutableReleaseObservations: [{ tag: 'v1', sha: 'a'.repeat(40) }],
      description: 'x'.repeat(33000)
    };
    const create = context();
    await write(create, { method: 'POST', headers: { 'if-none-match': '*' }, body: payload });
    expect(create.res.status).toBe(201);
    const entity = await table.getEntity('example', 'action');
    expect(entity.PayloadBlobName).toBeDefined();
    const result = context();
    await get(result, { method: 'GET' });
    expect(result.res.status).toBe(200);
    expect(result.res.headers['Cache-Control']).toBe('no-store');
    expect(result.res.body).toEqual({ payload, etag: entity.etag });

    blobs.clear();
    const missing = context();
    await get(missing, { method: 'GET' });
    expect(missing.res.status).toBe(500);
  });

  it('does not inject derived properties into an undecorated record', async () => {
    const payload = { owner: 'example', name: 'action', ossfScore: 9 };
    await table.createEntity(ActionRecord.fromRequest(payload).toEntity());
    const result = context();
    await get(result, { method: 'GET' });
    expect(result.res.body.payload).toEqual(payload);
    expect(result.res.body.payload).not.toHaveProperty('_metadata');
    expect(result.res.body.payload).not.toHaveProperty('openssf_score');
  });

  it('rejects stale reads even when the stale body matches the latest payload', async () => {
    const payload = { owner: 'example', name: 'action', immutableReleaseObservations: [{ tag: 'v1' }] };
    await table.createEntity(ActionRecord.fromRequest(payload).toEntity());
    const initial = context();
    await get(initial, { method: 'GET' });
    const newer = { ...payload, immutableReleaseObservations: [...payload.immutableReleaseObservations, { tag: 'v2' }] };
    await table.updateEntity(ActionRecord.fromRequest(newer).toEntity(), 'Replace', { etag: initial.res.body.etag });
    const stale = context();
    await write(stale, { method: 'POST', headers: { 'if-match': initial.res.body.etag }, body: newer });
    expect(stale.res.status).toBe(412);
    expect(stale.res.body.code).toBe('PRECONDITION_FAILED');
    expect(JSON.parse((await table.getEntity('example', 'action')).PayloadJson)).toEqual(newer);
  });

  it('updates against the returned revision and preserves the merged history', async () => {
    const payload = { owner: 'example', name: 'action', extra: { kept: true }, immutableReleaseObservations: [{ tag: 'v1' }] };
    await table.createEntity(ActionRecord.fromRequest(payload).toEntity());
    const read = context();
    await get(read, { method: 'GET' });
    const merged = { ...read.res.body.payload, immutableReleaseObservations: [...payload.immutableReleaseObservations, { tag: 'v2' }] };
    const result = context();
    await write(result, { method: 'POST', headers: { 'if-match': read.res.body.etag }, body: merged });
    expect(result.res.status).toBe(200);
    const reread = context();
    await get(reread, { method: 'GET' });
    expect(reread.res.body.payload).toEqual(merged);
    expect(reread.res.body.etag).not.toBe(read.res.body.etag);
  });

  it.each(['create', 'replace'])('rejects a concurrent %s without retrying the stale payload', async (operation) => {
    const payload = { owner: 'example', name: 'action', value: 'stale' };
    const newer = { ...payload, value: 'newer', immutableReleaseObservations: [{ tag: 'v2' }] };
    let etag;
    if (operation === 'replace') {
      await table.createEntity(ActionRecord.fromRequest(payload).toEntity());
      etag = (await table.getEntity('example', 'action')).etag;
      const update = table.updateEntity.bind(table);
      jest.spyOn(table, 'updateEntity').mockImplementationOnce(async (...args) => {
        await update(ActionRecord.fromRequest(newer).toEntity(), 'Replace', { etag });
        return update(...args);
      });
    } else {
      const create = table.createEntity.bind(table);
      jest.spyOn(table, 'createEntity').mockImplementationOnce(async (...args) => {
        await create(ActionRecord.fromRequest(newer).toEntity());
        return create(...args);
      });
    }
    const result = context();
    await write(result, { method: 'POST', headers: operation === 'replace'
      ? { 'if-match': etag } : { 'if-none-match': '*' }, body: payload });
    expect(result.res.status).toBe(412);
    expect(result.res.headers['Cache-Control']).toBe('no-store');
    expect(JSON.parse((await table.getEntity('example', 'action')).PayloadJson)).toEqual(newer);
    expect(operation === 'replace' ? table.updateEntity : table.createEntity).toHaveBeenCalledTimes(1);
    const reread = context();
    await get(reread, { method: 'GET' });
    expect(reread.res.body.payload).toEqual(newer);
    expect(reread.res.body.etag).toBeDefined();
  });

  it('does not publish an oversized stale payload when its Table CAS fails', async () => {
    const original = { owner: 'example', name: 'action', immutableReleaseObservations: [{ tag: 'v1' }] };
    await table.createEntity(ActionRecord.fromRequest(original).toEntity());
    const etag = (await table.getEntity('example', 'action')).etag;
    const latest = { ...original, immutableReleaseObservations: [...original.immutableReleaseObservations, { tag: 'v2' }] };
    const update = table.updateEntity.bind(table);
    jest.spyOn(table, 'updateEntity').mockImplementationOnce(async (...args) => {
      await update(ActionRecord.fromRequest(latest).toEntity(), 'Replace', { etag });
      return update(...args);
    });
    const result = context();
    await write(result, { method: 'POST', headers: { 'if-match': etag }, body: { ...original, description: 'x'.repeat(33000) } });
    expect(result.res.status).toBe(412);
    expect(blobs.size).toBe(1);
    const read = context();
    await get(read, { method: 'GET' });
    expect(read.res.body.payload).toEqual(latest);
  });

  it('requires an unambiguous precondition and never falls back to legacy writes', async () => {
    const body = { owner: 'example', name: 'action' };
    for (const [headers, status] of [
      [{}, 428], [{ 'if-match': '*' }, 400],
      [{ 'if-match': '"a"', 'if-none-match': '*' }, 400],
      [{ 'if-none-match': '"a"' }, 400]
    ]) {
      const result = context();
      await write(result, { method: 'POST', headers, body });
      expect(result.res.status).toBe(status);
      expect(result.res.headers['Cache-Control']).toBe('no-store');
    }
    expect(table.store.size).toBe(0);
  });

  it('fails closed for legacy-only keys and gives uncached 404 for absence', async () => {
    const missing = context();
    await get(missing, { method: 'GET' });
    expect(missing.res.status).toBe(404);
    expect(missing.res.headers['Cache-Control']).toBe('no-store');
    await table.createEntity(ActionRecord.fromRequest({ owner: 'example', name: 'example_action' }).toEntity());
    const legacy = context();
    await get(legacy, { method: 'GET' });
    expect(legacy.res.status).toBe(409);
    expect(legacy.res.body.code).toBe('LEGACY_ACTION_KEY');
    const create = context();
    await write(create, { method: 'POST', headers: { 'if-none-match': '*' }, body: { owner: 'example', name: 'action' } });
    expect(create.res.status).toBe(409);
    expect(create.res.body.code).toBe('LEGACY_ACTION_KEY');
    expect(table.store.size).toBe(1);
  });
});
