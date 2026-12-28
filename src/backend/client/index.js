const { ActionRecord } = require('../lib/actionRecord');
const { createTableClient } = require('../lib/tableStorage');
const { MarketplaceApiError } = require('../lib/errors');
const { normalizePartitionKey } = require('../lib/keyUtils');
const { prepareActionEntity } = require('../lib/actionPayloadStore');

// Matches the Table Storage page cap, so each request costs one table query.
const HTTP_LIST_PAGE_SIZE = 1000;

class ActionsMarketplaceClient {
  constructor(options = {}) {
    if (options.apiUrl) {
      this.apiUrl = options.apiUrl.replace(/\/$/, '');
      this.functionKey = options.functionKey;
      this.useHttpApi = true;
    } else {
      this.tableClient = createTableClient(options);
      this.storageOptions = options;
      this.useHttpApi = false;
    }
  }

  async upsertAction(actionData) {
    const record = ActionRecord.fromRequest(actionData);

    if (this.useHttpApi) {
      return this._upsertViaHttp(record);
    }

    return this._upsertViaTable(record);
  }

  async _upsertViaHttp(record) {
    const payload = record.toActionInfo(false);
    
    let url = `${this.apiUrl}/api/ActionsUpsert`;
    if (this.functionKey) {
      url += `?code=${encodeURIComponent(this.functionKey)}`;
    }
    
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      let errorBody;
      try {
        errorBody = await response.json();
      } catch {
        const textBody = await response.text();
        throw new MarketplaceApiError(
          `Failed to upsert action via HTTP API: ${response.status} ${textBody}`,
          {
            statusCode: response.status,
            details: { responseBody: textBody }
          }
        );
      }

      if (errorBody.errorCode && errorBody.message) {
        throw new MarketplaceApiError(
          errorBody.message,
          {
            code: errorBody.errorCode,
            details: errorBody.details,
            correlationId: errorBody.correlationId,
            statusCode: response.status
          }
        );
      }

      throw new MarketplaceApiError(
        errorBody.error || `Failed to upsert action via HTTP API: ${response.status}`,
        {
          statusCode: response.status,
          details: errorBody
        }
      );
    }

    return response.json();
  }

  async _upsertViaTable(record) {
    const existing = await this._fetchExisting(record.partitionKey, record.rowKey);

    if (record.matchesExisting(existing)) {
      return {
        updated: false,
        created: false,
        owner: record.owner,
        name: record.name,
        lastSyncedUtc: existing.LastSyncedUtc
      };
    }

    const result = await this._persistActionRecord(record, existing);

    return {
      updated: result.updated,
      created: result.created,
      owner: record.owner,
      name: record.name,
      lastSyncedUtc: result.lastSyncedUtc
    };
  }

  async _fetchExisting(partitionKey, rowKey) {
    try {
      return await this.tableClient.getEntity(partitionKey, rowKey);
    } catch (error) {
      if (error.statusCode === 404) {
        return null;
      }
      throw error;
    }
  }

  async _persistActionRecord(record, existing, storedEntity) {
    const entity = storedEntity || await prepareActionEntity(record, this.storageOptions);

    if (!existing) {
      try {
        await this.tableClient.createEntity(entity);
        return { updated: true, created: true, lastSyncedUtc: entity.LastSyncedUtc };
      } catch (error) {
        if (error.statusCode !== 409) {
          throw error;
        }
        const latest = await this.tableClient.getEntity(entity.partitionKey, entity.rowKey);
        return this._persistActionRecord(record, latest, entity);
      }
    }

    try {
      await this.tableClient.updateEntity(entity, 'Replace', { etag: existing.etag });
      return { updated: true, created: false, lastSyncedUtc: entity.LastSyncedUtc };
    } catch (error) {
      if (error.statusCode !== 412) {
        throw error;
      }
      const latest = await this.tableClient.getEntity(entity.partitionKey, entity.rowKey);
      if (record.matchesExisting(latest)) {
        return { updated: false, created: false, lastSyncedUtc: latest.LastSyncedUtc };
      }
      return this._persistActionRecord(record, latest, entity);
    }
  }

  async batchUpsertActions(actions) {
    const results = [];
    
    for (const action of actions) {
      const actionName = (action && action.owner && action.name) 
        ? `${action.owner}/${action.name}` 
        : 'unknown';
      
      try {
        const result = await this.upsertAction(action);
        results.push({ success: true, action: `${action.owner}/${action.name}`, result });
      } catch (error) {
        results.push({ success: false, action: actionName, error: error.message });
      }
    }

    return results;
  }

  async listActions(options = {}) {
    if (this.useHttpApi) {
      return this._listViaHttp(options);
    }

    return this._listViaTable(options);
  }

  async _listViaHttp(options = {}) {
    const parsedLimit = Number(options.limit);
    if (options.limit != null && Number.isFinite(parsedLimit) && parsedLimit > 0) {
      const { items } = await this._fetchListPage(options, Math.floor(parsedLimit));
      return items;
    }

    // Without a limit the endpoint serializes the whole table in one response,
    // which no longer finishes within the gateway timeout. Walk it in pages.
    const actions = [];
    let cursor = null;
    do {
      const page = await this._fetchListPage(options, HTTP_LIST_PAGE_SIZE, cursor);
      actions.push(...page.items);
      if (page.nextCursor && page.nextCursor === cursor) {
        throw new Error('Failed to list actions via HTTP API: pagination cursor did not advance');
      }
      cursor = page.nextCursor;
    } while (cursor);

    return actions;
  }

  async _fetchListPage(options, limit, cursor) {
    const query = new URLSearchParams();
    if (options.owner) {
      query.set('owner', options.owner);
    }
    query.set('limit', String(limit));
    if (cursor) {
      query.set('cursor', cursor);
    }
    if (this.functionKey) {
      query.set('code', this.functionKey);
    }

    // The default timeout applies per page; a caller-supplied signal covers
    // the whole listing.
    const signal = options.signal !== undefined ? options.signal : AbortSignal.timeout(120_000);

    const response = await fetch(`${this.apiUrl}/api/actions/list?${query}`, {
      method: 'GET',
      headers: {
        'Accept': 'application/json'
      },
      signal
    });

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(`Failed to list actions via HTTP API: ${response.status} ${errorBody}`);
    }

    const body = await response.json();

    // Backends without pagination support ignore `limit` and return everything
    // as a plain array.
    if (Array.isArray(body)) {
      return { items: body, nextCursor: null };
    }

    if (body && Array.isArray(body.items)) {
      return { items: body.items, nextCursor: body.nextCursor || null };
    }

    throw new Error('Invalid response format: expected an array of actions');
  }

  async _listViaTable(options = {}) {
    const owner = options.owner;
    const entities = [];
    
    try {
      let queryOptions = {};
      
      if (owner) {
        // Sanitize owner to prevent OData injection - escape single quotes first, then normalize case
        const sanitizedOwner = normalizePartitionKey(String(owner).replace(/'/g, "''"));
        queryOptions = { queryOptions: { filter: `PartitionKey eq '${sanitizedOwner}'` } };
      }
      
      for await (const entity of this.tableClient.listEntities(queryOptions)) {
        try {
          const record = await ActionRecord.fromStoredEntity(entity, this.storageOptions);
          const actionInfo = record.toActionInfo(true, {
            etag: entity.etag,
            lastSyncedUtc: entity.LastSyncedUtc,
            partitionKey: entity.partitionKey,
            rowKey: entity.rowKey
          });
          entities.push(actionInfo);
        } catch (error) {
          if (entity.PayloadBlobName) throw error;
          // Skip entities that can't be parsed
          continue;
        }
      }

      return entities;
    } catch (error) {
      throw new Error(`Failed to list actions from table storage: ${error.message}`, { cause: error });
    }
  }
}

module.exports = {
  ActionsMarketplaceClient,
  ActionRecord,
  MarketplaceApiError
};
