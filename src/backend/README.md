# Actions Marketplace Client

Client library for uploading GitHub Actions metadata to the alternative marketplace API.

The site's `/api/actions/stats` response also provides nullable `exampleActions`
metadata-candidate counts for the About dashboard. `description-v1` measures
Hello World wording and unchanged official template descriptions, with explicit
description coverage; it does not establish copied source or behavior. Older
caches report `null` until the eight-hour stats warmup runs. See
[the ingestion decision record](../../Decision%20Records/data-ingestion.md#example-action-metrics-december-2026)
for rules and limitations.

Separate nullable `exampleImplementations` stats count source `match`,
`inspected_nonmatch`, `unknown`, and absent/uninspected observations. The optional
version-1 `actionType.exampleImplementation` object is preserved losslessly in
inline/blob-backed stored records, HTTP uploads, full-record reads, and direct
clients. Inspection covers upstream default-branch files against three pinned
Node 24/Docker references, not releases or entire repositories. Summary snapshots
remain SHA-free and do not carry this full object. The companion collector must
be merged, deployed, and run before production inspection coverage is available;
an older stats cache returns `null` until warmed.

## Installation

This package is published to GitHub Packages. To install it, you need to configure npm to use GitHub Packages for the `@devops-actions` scope.

Create or edit `.npmrc` in your project root:

```
@devops-actions:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=${GITHUB_TOKEN}
```

Then install the package:

```bash
npm install @devops-actions/actions-marketplace-client
```

**Note:** You need a GitHub personal access token with `read:packages` scope to install packages from GitHub Packages. Set it as the `GITHUB_TOKEN` environment variable or directly in your `.npmrc` file.

## Quick Start

See the [examples/upload-actions.js](examples/upload-actions.js) file for uploading actions and the [examples/list-actions.js](examples/list-actions.js) file for listing actions.

## Backend Configuration

### Environment Variables

The backend Azure Functions support the following environment variables:

#### GitHub Authentication

- **`GITHUB_TOKEN`** - GitHub Personal Access Token for API requests
- **`GITHUB_APP_ID`** - GitHub App ID (preferred over PAT)
- **`GITHUB_APP_PRIVATE_KEY`** - GitHub App private key (PEM format)
- **`GITHUB_APP_INSTALLATION_ID`** - GitHub App installation ID

**GitHub App vs Personal Access Token:**
- GitHub Apps have higher rate limits and better security
- If both are configured, GitHub App authentication is preferred
- Falls back to PAT if GitHub App authentication fails

#### Storage Configuration

- **`ACTIONS_TABLE_NAME`** - Table name for action metadata (default: `actions`)
- **`README_TABLE_NAME`** - Table name for README cache (default: `readmes`)
- **`ACTIONS_TABLE_CONNECTION`** or **`AzureWebJobsStorage`** - Storage connection string
- **`ACTIONS_TABLE_URL`** or **`ACTIONS_TABLE_ENDPOINT`** - Table endpoint URL for Azure Identity authentication
- **`ACTIONS_VERSIONS_BLOB`** - Blob holding the versions feed (default: `actions-versions.json.gz`), in the `ACTIONS_SNAPSHOT_CONTAINER` container
- **`ACTIONS_BLOB_URL`** or **`ACTIONS_BLOB_ENDPOINT`** - Blob endpoint for managed identity authentication (also used for oversized action payloads)
- **`ACTIONS_SNAPSHOT_CONTAINER`** - Private container for feeds and oversized action payloads (default: `snapshots`)

Action payloads up to 32,768 UTF-16 code units are stored inline in `PayloadJson`.
Larger payloads are stored losslessly as `payloads/{PayloadHash}.json` in the
private snapshot container, with only a `PayloadBlobName` reference in Table
Storage. All readers verify and hydrate this reference; HTTP requests/responses
and hashes are unchanged, including the complete `immutableReleaseObservations`
history. Missing/corrupt blobs fail the read rather than returning incomplete
data. Deploy the backend before resuming uploads; no bulk rewrite is needed.

HTTP clients need no changes. Direct Table clients must use a package release containing this change
and provide `blobEndpoint` (or `connectionString`) with blob read/write access
alongside Table access; an optional `payloadContainerName` overrides the default
container. Use `await ActionRecord.fromStoredEntity(entity, storageOptions)` for
raw stored entities; synchronous `fromEntity` only supports inline rows.
Standalone `toEntity` rejects oversized payloads to prevent unsafe Table writes.
Content-addressed blobs are never deleted by a request, including after failed
Table writes; any future cleanup must respect active references and readers.

### Safe collector reads and writes

Collectors that merge new observations into an existing record must not use
the cached/decorated list or detail endpoints as a write baseline. Use these
separate endpoints and send `Cache-Control: no-cache, no-store` on requests:

- `GET /api/actions/authoritative/{owner}/{name}` reads the canonical Table row
  and returns `{ "payload": { ... }, "etag": "..." }`. `payload` is the complete
  stored JSON, including history, without added metadata or derived score fields.
  Blob-backed payloads are hydrated and verified. A missing or corrupt blob,
  missing ETag, or invalid payload returns 500, never a partial record.
- A 404 means neither the canonical key nor its legacy fallback was found.
  A legacy-only row returns 409 with `code: "LEGACY_ACTION_KEY"`; resolve it
  separately rather than treating it as absent. Writers of legacy prefixed keys
  must not run concurrently with this contract: Table Storage cannot atomically
  enforce absence across both keys.
- `POST /api/ActionsConditionalUpsert` requires a function key, the complete
  merged action as its JSON body, and exactly one precondition. Send the opaque
  returned ETag unchanged as `If-Match` for a replacement, or `If-None-Match: *`
  for atomic creation after a 404. The write returns 200 or 201 on success.
  It rejects missing preconditions with 428 and invalid combinations with 400.
  A stale ETag, deleted row, or competing creation returns 412 with
  `code: "PRECONDITION_FAILED"`; re-read and recompute the merge, with bounded
  retries. Never retry the stale body blindly. A legacy-only row returns 409.

All responses from these endpoints use `Cache-Control: no-store`, including
errors and 404s; clients must bypass caches on every read. A successful write
does not return a new revision: re-read if one is needed. A failed conditional
Table write can leave an unreferenced immutable blob, but cannot publish its
payload. The existing list, detail, and unconditional upsert contracts remain
unchanged. No endpoint enforces application-specific history merging: callers
must preserve all fields and append-only observations in their merged body.

### Versions Feed Endpoint

`GET /api/actions/versions` serves the latest version of every action together
with its **commit SHA** and publish date, for clients that resolve versions
locally instead of querying per action - notably the
[VS Code extension](../../vscode-extension/README.md), which answers AI agent
tool calls from a cached copy.

This is **not** the same as `/api/actions/snapshot`. That endpoint serves the
frontend overview and its projection (`lib/actionSummary.js`) deliberately drops
`tagInfo` and `versionShaMap`, so it cannot answer "which commit does `@v4` point
at". They are kept separate so the overview payload, which is on the page-load
hot path, does not grow to carry SHA data the website never reads.

The feed is roughly 4.7 MB of JSON, about 1.6 MB gzipped (measured over a
3,000-record sample of production data), because it keeps only the latest version
per action and stores rows as positional arrays instead of objects.

**Response envelope:**

```json
{
  "schemaVersion": 1,
  "generatedAt": "2026-07-26T04:30:00.000Z",
  "count": 35314,
  "skipped": 0,
  "fields": ["owner", "name", "latestVersion", "latestSha", "publishedAt",
             "actionType", "flags", "ossfScore", "dependents", "floatingTags"],
  "flags": { "verified": 1, "archived": 2, "ossf": 4, "disabled": 8 },
  "actions": [
    ["actions", "checkout", "v7.0.1", "3d3c42e5aac5ba805825da76410c181273ba90b1",
     "2026-07-20T15:10:05Z", "Node", 4, 6.9, 15368157,
     [["v7", "3d3c42e5aac5ba805825da76410c181273ba90b1"]]]
  ]
}
```

`fields` names the row positions so clients can validate the layout rather than
trusting hard-coded indexes. New fields are appended; reordering or removing one
bumps `schemaVersion`. `floatingTags` carries `[tag, sha]` pairs for floating
major/minor tags (`v4`, `v4.1`) - the ones people actually pin - and only when a
SHA is known.

**Caching:**
- `ETag` is a hash of the feed content, not of the blob. A rebuild that finds
  nothing changed keeps the same `ETag`, so clients keep getting `304`s.
- Send `If-None-Match` to get `304 Not Modified` with no body - this is the normal
  outcome of a client's daily refresh.
- `Cache-Control: public, max-age=3600`, and `Content-Encoding: gzip` when the
  client accepts it.
- `?meta=true` returns just `{ schemaVersion, generatedAt, count, etag, rawBytes,
  gzipBytes }` for callers that want to check freshness before downloading.
- `X-Versions-Generated-At`, `X-Versions-Count`, and `X-Versions-Schema-Version`
  are set on every response, including `304`s.

**Building:** `VersionsWarmup` rebuilds the feed daily at 04:30 UTC into blob
storage, because building it is a full O(n) table scan. `ActionsVersions` only
builds on demand when no feed exists at all (the first request after a fresh
deployment), and returns `503` with `Retry-After` if that still yields nothing.

**SHA availability:** about half the dataset stores `tagInfo` as plain version
strings with no SHA. Those rows return `latestSha: null`. A null SHA means
"unknown", and consumers must not substitute a SHA from another version. SHAs are
read from `versionShaMap` when present (see
[the decision record](../../Decision%20Records/version-sha-map.md)) and from
`{ sha, tag }` objects in `tagInfo` otherwise.

**Example:**
```bash
curl -H 'Accept-Encoding: gzip' https://your-api.azurewebsites.net/api/actions/versions --output actions-versions.json.gz
```

### README Endpoint with Caching

The `/api/actions/{owner}/{name}/readme` endpoint fetches and caches README content:

**Features:**
- Caches README content in Azure Table Storage
- Only re-fetches if the action repository was updated
- Returns cached content with `X-Cache: HIT` header
- Returns fresh content with `X-Cache: MISS` header
- Supports version parameter: `?version=v1.0.0`

**Cache Invalidation:**
- README is re-fetched when `repoInfo.updated_at` changes
- Falls back to 1-hour cache if repository timestamp unavailable

**Example:**
```bash
curl https://your-api.azurewebsites.net/api/actions/actions/checkout/readme?version=v4
```

## Usage

The client supports two modes of operation:

1. **Direct Azure Table Storage access** - Most efficient for bulk operations
2. **HTTP API** - Simpler setup, works through the public API

### HTTP API Mode (Recommended for Most Users)

This mode uploads actions through the public HTTP API endpoint.

```javascript
const { ActionsMarketplaceClient } = require('@devops-actions/actions-marketplace-client');

// Create client pointing to the API
const client = new ActionsMarketplaceClient({
  apiUrl: 'https://your-marketplace-api.azurewebsites.net'
});

// Upload a single action
const result = await client.upsertAction({
  owner: 'actions',
  name: 'checkout',
  description: 'Checkout code from a repository',
  version: 'v4.0.0',
  // ... additional metadata
});

console.log(result);
// { updated: true, created: true, owner: 'actions', name: 'checkout', lastSyncedUtc: '2026-01-03T...' }
```

#### Using HTTP API with Function Key Authentication

If your Azure Function is secured with a function key, you can pass it via the `functionKey` option:

```javascript
const { ActionsMarketplaceClient } = require('@devops-actions/actions-marketplace-client');

// Create client with function key
const client = new ActionsMarketplaceClient({
  apiUrl: 'https://your-marketplace-api.azurewebsites.net',
  functionKey: process.env.FUNCTION_KEY  // Azure Function key
});

// Upload a single action
const result = await client.upsertAction({
  owner: 'actions',
  name: 'checkout',
  description: 'Checkout code from a repository',
  version: 'v4.0.0',
  // ... additional metadata
});
```

The function key is automatically appended as a `code` query parameter to API requests.

### Direct Table Storage Mode

This mode requires Azure credentials and direct access to the storage account. It's more efficient for bulk operations but requires proper authentication setup.

```javascript
const { ActionsMarketplaceClient } = require('@devops-actions/actions-marketplace-client');
const { DefaultAzureCredential } = require('@azure/identity');

// Create client with direct table access
const client = new ActionsMarketplaceClient({
  tableEndpoint: 'https://youraccount.table.core.windows.net',
  tableName: 'actions',
  credential: new DefaultAzureCredential()
});

// Upload a single action
const result = await client.upsertAction({
  owner: 'actions',
  name: 'checkout',
  description: 'Checkout code from a repository',
  version: 'v4.0.0',
  // ... additional metadata
});
```

### Batch Operations

Upload multiple actions at once:

```javascript
const actions = [
  {
    owner: 'actions',
    name: 'checkout',
    description: 'Checkout code from a repository',
    version: 'v4.0.0'
  },
  {
    owner: 'actions',
    name: 'setup-node',
    description: 'Setup Node.js environment',
    version: 'v4.0.0'
  }
];

const results = await client.batchUpsertActions(actions);

results.forEach(result => {
  if (result.success) {
    console.log(`✓ ${result.action} - ${result.result.created ? 'created' : 'updated'}`);
  } else {
    console.error(`✗ ${result.action} - ${result.error}`);
  }
});
```

## Authentication Examples

### 1. Using Azure Managed Identity (Recommended for Azure environments)

When running on Azure (VMs, Functions, Container Apps, etc.), use Managed Identity:

```javascript
const { ActionsMarketplaceClient } = require('@devops-actions/actions-marketplace-client');
const { ManagedIdentityCredential } = require('@azure/identity');

const client = new ActionsMarketplaceClient({
  tableEndpoint: 'https://youraccount.table.core.windows.net',
  tableName: 'actions',
  credential: new ManagedIdentityCredential()
});
```

**Setup steps:**
1. Enable Managed Identity on your Azure resource
2. Grant the identity "Storage Table Data Contributor" role on the storage account
3. Deploy your code - authentication is automatic

### 2. Using Service Principal

For applications running outside Azure or requiring explicit credentials:

```javascript
const { ActionsMarketplaceClient } = require('@devops-actions/actions-marketplace-client');
const { ClientSecretCredential } = require('@azure/identity');

const credential = new ClientSecretCredential(
  process.env.AZURE_TENANT_ID,
  process.env.AZURE_CLIENT_ID,
  process.env.AZURE_CLIENT_SECRET
);

const client = new ActionsMarketplaceClient({
  tableEndpoint: 'https://youraccount.table.core.windows.net',
  tableName: 'actions',
  credential
});
```

**Setup steps:**
1. Create an Azure AD App Registration
2. Create a client secret
3. Grant the app "Storage Table Data Contributor" role on the storage account
4. Set environment variables with tenant ID, client ID, and secret

### 3. Using Azure CLI Authentication (Development)

For local development using Azure CLI:

```javascript
const { ActionsMarketplaceClient } = require('@devops-actions/actions-marketplace-client');
const { AzureCliCredential } = require('@azure/identity');

const client = new ActionsMarketplaceClient({
  tableEndpoint: 'https://youraccount.table.core.windows.net',
  tableName: 'actions',
  credential: new AzureCliCredential()
});
```

**Setup steps:**
1. Install Azure CLI
2. Run `az login`
3. Run your application - it will use your Azure CLI credentials

### 4. Using DefaultAzureCredential (Recommended for flexibility)

`DefaultAzureCredential` automatically tries multiple authentication methods in order:

```javascript
const { ActionsMarketplaceClient } = require('@devops-actions/actions-marketplace-client');
const { DefaultAzureCredential } = require('@azure/identity');

const client = new ActionsMarketplaceClient({
  tableEndpoint: 'https://youraccount.table.core.windows.net',
  tableName: 'actions',
  credential: new DefaultAzureCredential()
});
```

It tries in order:
1. Environment variables (Service Principal)
2. Managed Identity
3. Azure CLI
4. Azure PowerShell
5. Interactive browser (development)

### 5. Using Connection String (Simple, but less secure)

For development or when other methods aren't feasible:

```javascript
const { ActionsMarketplaceClient } = require('@devops-actions/actions-marketplace-client');

const client = new ActionsMarketplaceClient({
  connectionString: process.env.AZURE_STORAGE_CONNECTION_STRING,
  tableName: 'actions'
});
```

**Warning:** Connection strings contain full access credentials. Never commit them to source control.

### 6. GitHub Actions Workflow with OIDC (Recommended for CI/CD)

For GitHub Actions workflows, use OIDC authentication:

```yaml
name: Upload Action Metadata

on:
  workflow_dispatch:

permissions:
  id-token: write
  contents: read

jobs:
  upload:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      
      - uses: actions/setup-node@v4
        with:
          node-version: '22'
      
      - name: Install dependencies
        run: npm install @devops-actions/actions-marketplace-client
      
      - name: Azure Login (OIDC)
        uses: azure/login@v2
        with:
          client-id: ${{ secrets.AZURE_CLIENT_ID }}
          tenant-id: ${{ secrets.AZURE_TENANT_ID }}
          subscription-id: ${{ secrets.AZURE_SUBSCRIPTION_ID }}
      
      - name: Upload action metadata
        run: node upload-script.js
        env:
          AZURE_TABLE_ENDPOINT: ${{ vars.AZURE_TABLE_ENDPOINT }}
          AZURE_TABLE_NAME: ${{ vars.AZURE_TABLE_NAME }}
```

**upload-script.js:**

```javascript
const { ActionsMarketplaceClient } = require('@devops-actions/actions-marketplace-client');
const { DefaultAzureCredential } = require('@azure/identity');

async function main() {
  const client = new ActionsMarketplaceClient({
    tableEndpoint: process.env.AZURE_TABLE_ENDPOINT,
    tableName: process.env.AZURE_TABLE_NAME,
    credential: new DefaultAzureCredential()
  });

  const result = await client.upsertAction({
    owner: 'my-org',
    name: 'my-action',
    description: 'My custom action',
    version: 'v1.0.0'
  });

  console.log('Upload result:', result);
}

main().catch(console.error);
```

**Setup steps:**
1. Configure OIDC federation in Azure AD for your GitHub repository
2. Grant the federated identity "Storage Table Data Contributor" role
3. Add secrets to GitHub (AZURE_CLIENT_ID, AZURE_TENANT_ID, AZURE_SUBSCRIPTION_ID)

## Action Data Schema

The action metadata should include at minimum:

```javascript
{
  owner: 'string',        // Required: Action owner/organization
  name: 'string',         // Required: Action name
  description: 'string',  // Recommended: Action description
  version: 'string',      // Recommended: Current version
  // Additional metadata fields...
}
```

The library automatically:
- Normalizes and validates the data
- Generates a unique hash to detect changes
- Handles retries on conflicts
- Creates appropriate partition and row keys for Azure Table Storage

## API Reference

### Exports

```javascript
const { 
  ActionsMarketplaceClient,  // Main client class
  ActionRecord,              // Internal record class (advanced use)
  MarketplaceApiError        // Error class for HTTP API mode
} = require('@devops-actions/actions-marketplace-client');
```

### `new ActionsMarketplaceClient(options)`

Creates a new client instance.

**Options for HTTP API mode:**
- `apiUrl` (string): The base URL of the marketplace API
- `functionKey` (string, optional): Azure Function key for authentication. When provided, it's automatically appended as `?code=<functionKey>` to API requests.

**Options for Direct Table Storage mode:**
- `tableEndpoint` (string): Azure Table Storage endpoint URL
- `tableName` (string): Name of the table (default: 'actions')
- `credential` (TokenCredential): Azure credential for authentication
- `connectionString` (string): Alternative to endpoint + credential

### `client.upsertAction(actionData)`

Uploads or updates a single action.

**Parameters:**
- `actionData` (object): Action metadata with at minimum `owner` and `name` fields

**Returns:** Promise resolving to:
```javascript
{
  updated: boolean,    // Whether the record was updated
  created: boolean,    // Whether the record was newly created
  owner: string,       // Action owner
  name: string,        // Action name
  lastSyncedUtc: string // ISO timestamp of last sync
}
```

**Throws:** 
- `MarketplaceApiError` (HTTP API mode): Enhanced error with `code`, `details`, `correlationId`, and `statusCode` properties
- `Error` (Direct Table Storage mode): Standard Error object

### `client.batchUpsertActions(actions)`

Uploads or updates multiple actions.

**Parameters:**
- `actions` (array): Array of action metadata objects

**Returns:** Promise resolving to array of results:
```javascript
[
  {
    success: true,
    action: 'owner/name',
    result: { updated: true, created: false, ... }
  },
  {
    success: false,
    action: 'owner/name',
    error: 'Error message'
  }
]
```

### `client.listActions(options?)`

Returns an array of actions from the marketplace. Works in both HTTP API and Direct Table Storage modes.

**Parameters:**
- `options` (object, optional):
  - `owner` (string, optional): Filter actions by owner/organization name
  - `limit` (number, optional, HTTP API mode): Return at most this many actions
  - `signal` (AbortSignal, optional, HTTP API mode): Covers the whole listing; by default each page times out after 120 seconds

Without `limit`, HTTP API mode walks `GET /api/actions/list` in pages of 1000 and
returns the combined result. Do not call that endpoint without `limit` yourself: the
unpaged response no longer completes at the current dataset size. If you only
need the number of actions, read `total` from `GET /api/actions/stats`.

**Returns:** Promise resolving to array of action objects:
```javascript
[
  {
    owner: 'actions',
    name: 'checkout',
    description: 'Checkout code from a repository',
    version: 'v4.0.0',
    // ... additional metadata fields
    _metadata: {
      partitionKey: 'actions',
      rowKey: 'checkout',
      payloadHash: 'abc123...',
      etag: 'W/"datetime\'2026-01-05T..."',
      lastSyncedUtc: '2026-01-05T12:34:56Z'
    }
  },
  // ... more actions
]
```

**Example usage with HTTP API mode:**
```javascript
const { ActionsMarketplaceClient } = require('@devops-actions/actions-marketplace-client');

// Create client pointing to the API
const client = new ActionsMarketplaceClient({
  apiUrl: 'https://your-marketplace-api.azurewebsites.net',
  functionKey: process.env.FUNCTION_KEY  // Optional: if API is secured
});

// List all actions
const allActions = await client.listActions();
console.log(`Found ${allActions.length} actions`);

// List actions for a specific owner
const actionsOrgActions = await client.listActions({ owner: 'actions' });
console.log(`Found ${actionsOrgActions.length} actions from 'actions' organization`);

actionsOrgActions.forEach(action => {
  console.log(`- ${action.owner}/${action.name}: ${action.description}`);
});
```

**Example usage with Direct Table Storage mode:**
```javascript
const { ActionsMarketplaceClient } = require('@devops-actions/actions-marketplace-client');
const { DefaultAzureCredential } = require('@azure/identity');

const client = new ActionsMarketplaceClient({
  tableEndpoint: 'https://youraccount.table.core.windows.net',
  tableName: 'actions',
  credential: new DefaultAzureCredential()
});

// List all actions
const actions = await client.listActions();

// List actions by owner
const ownerActions = await client.listActions({ owner: 'github' });
```


## Error Handling

The client throws errors for:
- Invalid action data (missing required fields)
- Network failures
- Authentication issues
- Storage access problems

Always wrap calls in try-catch:

```javascript
try {
  const result = await client.upsertAction(actionData);
  console.log('Success:', result);
} catch (error) {
  console.error('Failed to upload action:', error.message);
  
  // Enhanced error handling (HTTP API mode)
  if (error.code) {
    console.error('Error code:', error.code);
    // Possible error codes:
    // - VALIDATION_FAILED: Invalid or missing required fields
    // - PERSISTENCE_FAILED: Database/storage operation failed
    // - INTERNAL_ERROR: Unexpected server error
  }
  
  if (error.correlationId) {
    console.error('Correlation ID:', error.correlationId);
    // Use this ID when reporting issues to help with debugging
  }
  
  if (error.details) {
    console.error('Error details:', JSON.stringify(error.details, null, 2));
    // Contains specific information about what went wrong
  }
}
```

### Enhanced Error Response (HTTP API Mode)

When using the HTTP API mode, errors thrown by `upsertAction` are instances of `MarketplaceApiError` with the following properties:

- `message` (string): Human-readable error message
- `code` (string): Machine-readable error code (e.g., `VALIDATION_FAILED`, `PERSISTENCE_FAILED`)
- `details` (object|null): Additional context about the error (field names, constraint violations, etc.)
- `correlationId` (string|null): Unique identifier for this error instance, logged server-side for debugging
- `statusCode` (number): HTTP status code (400 for validation errors, 500 for server errors)

**Example error scenarios:**

```javascript
// Validation error (missing field)
try {
  await client.upsertAction({ name: 'my-action' }); // Missing 'owner'
} catch (error) {
  console.log(error.code);          // "VALIDATION_FAILED"
  console.log(error.statusCode);    // 400
  console.log(error.message);       // "Missing required field: owner"
  console.log(error.correlationId); // "abc123..."
}

// Persistence error (database issue)
try {
  await client.upsertAction({ owner: 'test', name: 'action', ... });
} catch (error) {
  console.log(error.code);          // "PERSISTENCE_FAILED"
  console.log(error.statusCode);    // 500
  console.log(error.message);       // "Failed to persist action record."
  console.log(error.details);       // { statusCode: 503, code: 'ServiceUnavailable', ... }
  console.log(error.correlationId); // "xyz789..."
}
```

The `correlationId` is particularly useful when working with support or reviewing server logs, as it allows tracing the exact error instance across systems.

## Development

### Running Tests

```bash
npm test
```

### Linting

```bash
npm run lint
```

## Releasing a New Version

This package is published to GitHub Packages. Releases are automated via GitHub Actions.

### Prerequisites

- Ensure all tests pass: `npm test`
- Ensure linting passes: `npm run lint`
- Update the version number in `package.json` following [semantic versioning](https://semver.org/)
- Commit and push all changes to the main branch

### Creating a Release

#### Option 1: Via GitHub Releases (Recommended)

1. Go to the [Releases page](https://github.com/devops-actions/alternative-github-actions-marketplace/releases)
2. Click "Draft a new release"
3. Create a new tag with format `vX.Y.Z` (e.g., `v0.2.1`)
   - Must match the version in `package.json`
   - Must include the `v` prefix
4. Set the release title (e.g., "v0.2.1")
5. Add release notes describing changes
6. Click "Publish release"

The `publish-npm.yml` workflow will automatically:
- Check out the tagged commit
- Install dependencies
- Run tests and linter
- Update the package version from the tag
- Publish to GitHub Packages

#### Option 2: Manual Workflow Dispatch

If you need to republish a specific tag:

1. Go to [Actions → Publish Package to GitHub Packages](https://github.com/devops-actions/alternative-github-actions-marketplace/actions/workflows/publish-npm.yml)
2. Click "Run workflow"
3. Enter the tag name (e.g., `v0.2.1`)
4. Click "Run workflow"

### Versioning Guidelines

Follow [semantic versioning](https://semver.org/):

- **Patch release** (1.2.3 → 1.2.4): Backward-compatible bug fixes
- **Minor release** (1.2.3 → 1.3.0): New backward-compatible features
- **Major release** (1.2.3 → 2.0.0): Breaking changes

### Post-Release

After publishing:

1. Verify the package appears in [GitHub Packages](https://github.com/orgs/devops-actions/packages?repo_name=alternative-github-actions-marketplace)
2. Test installation in a separate project:
   ```bash
   npm install @devops-actions/actions-marketplace-client@latest
   ```
3. Update any examples or documentation that reference the old version

## License

CC0-1.0 (Public Domain)

## Contributing

Issues and pull requests welcome at https://github.com/devops-actions/alternative-github-actions-marketplace
