const { ActionRecord } = require('../lib/actionRecord');
const { getTableClient, getActionEntity } = require('../lib/tableStorage');
const { prepareActionEntity } = require('../lib/actionPayloadStore');
const { withCorsHeaders } = require('../lib/cors');
const { updateStatsCache } = require('../ActionsUpsert');

module.exports = async function actionsConditionalUpsert(context, req) {
  const headers = withCorsHeaders(req, { 'Cache-Control': 'no-store', Allow: 'POST,OPTIONS' });
  if (req.method === 'OPTIONS') {
    context.res = { status: 204, headers };
    return;
  }
  if (req.method !== 'POST') {
    context.res = { status: 405, headers, body: { error: 'Method not allowed.' } };
    return;
  }
  const requestHeaders = req.headers || {};
  const match = requestHeaders['if-match'] ?? requestHeaders['If-Match'];
  const noneMatch = requestHeaders['if-none-match'] ?? requestHeaders['If-None-Match'];
  if (match === undefined && noneMatch === undefined) {
    context.res = { status: 428, headers, body: { error: 'A write precondition is required.', code: 'PRECONDITION_REQUIRED' } };
    return;
  }
  if ((match !== undefined && noneMatch !== undefined)
    || (match !== undefined && (typeof match !== 'string' || !match.trim() || match.trim() === '*' || match.includes(',')))
    || (noneMatch !== undefined && noneMatch !== '*')) {
    context.res = { status: 400, headers, body: { error: 'Invalid write precondition.', code: 'INVALID_PRECONDITION' } };
    return;
  }
  let record;
  try {
    record = ActionRecord.fromRequest(req.body);
  } catch (error) {
    context.res = { status: 400, headers, body: { error: error.message, code: 'INVALID_PAYLOAD' } };
    return;
  }
  try {
    const tableClient = getTableClient();
    const existing = await getActionEntity(record.partitionKey, record.rowKey, { tableClient });
    if (noneMatch !== undefined && !existing) {
      const legacy = await getActionEntity(record.partitionKey, `${record.partitionKey}_${record.rowKey}`, { tableClient });
      if (legacy) {
        context.res = { status: 409, headers, body: { error: 'Legacy action key requires intervention.', code: 'LEGACY_ACTION_KEY' } };
        return;
      }
    }
    if ((match !== undefined && (!existing || existing.etag !== match))
      || (noneMatch !== undefined && existing)) {
      context.res = { status: 412, headers, body: { error: 'Write precondition failed; re-read the action.', code: 'PRECONDITION_FAILED' } };
      return;
    }
    const entity = await prepareActionEntity(record);
    try {
      if (match !== undefined) {
        await tableClient.updateEntity(entity, 'Replace', { etag: match });
      } else {
        await tableClient.createEntity(entity);
      }
    } catch (error) {
      if ((match !== undefined && (error.statusCode === 412 || error.statusCode === 404))
        || (noneMatch !== undefined && error.statusCode === 409)) {
        context.res = { status: 412, headers, body: { error: 'Write precondition failed; re-read the action.', code: 'PRECONDITION_FAILED' } };
        return;
      }
      throw error;
    }
    const result = { updated: true, created: !existing, lastSyncedUtc: entity.LastSyncedUtc };
    updateStatsCache(tableClient, record, existing, result).catch((error) => {
      context.log.warn('Failed to update stats cache: %s', error.message);
    });
    context.res = { status: result.created ? 201 : 200, headers, body: {
      ...result, owner: record.owner, name: record.name
    } };
  } catch (error) {
    context.log.error('Failed to conditionally persist action: %s', error.message);
    context.res = { status: 500, headers, body: { error: 'Failed to persist action.' } };
  }
};
