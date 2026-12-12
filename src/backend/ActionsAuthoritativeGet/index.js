const { getActionEntity } = require('../lib/tableStorage');
const { readActionPayload } = require('../lib/actionPayloadStore');
const { normalizePartitionKey, normalizeRowKey } = require('../lib/keyUtils');
const { withCorsHeaders } = require('../lib/cors');

module.exports = async function actionsAuthoritativeGet(context, req) {
  const headers = withCorsHeaders(req, { 'Cache-Control': 'no-store', Allow: 'GET,OPTIONS' });
  if (req.method === 'OPTIONS') {
    context.res = { status: 204, headers };
    return;
  }
  if (req.method !== 'GET') {
    context.res = { status: 405, headers, body: { error: 'Method not allowed.' } };
    return;
  }
  const { owner, name } = context.bindingData || {};
  if (!owner || !name) {
    context.res = { status: 400, headers, body: { error: 'Owner and name route parameters are required.' } };
    return;
  }
  try {
    const partitionKey = normalizePartitionKey(owner);
    const rowKey = normalizeRowKey(name);
    const entity = await getActionEntity(partitionKey, rowKey);
    if (!entity) {
      const legacy = await getActionEntity(partitionKey, `${partitionKey}_${rowKey}`);
      context.res = legacy
        ? { status: 409, headers, body: { error: 'Legacy action key requires intervention.', code: 'LEGACY_ACTION_KEY' } }
        : { status: 404, headers, body: { error: 'Action not found.' } };
      return;
    }
    const payload = await readActionPayload(entity);
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)
      || typeof entity.etag !== 'string' || !entity.etag) {
      throw new Error('Stored action payload or ETag is invalid.');
    }
    context.res = { status: 200, headers, body: { payload, etag: entity.etag } };
  } catch (error) {
    context.log.error('Failed to retrieve authoritative action: %s', error.message);
    context.res = { status: 500, headers, body: { error: 'Failed to retrieve authoritative action.' } };
  }
};
