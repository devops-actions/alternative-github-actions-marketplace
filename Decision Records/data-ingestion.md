# Data Ingestion & Update Plan

## Goal
Provide an HTTP API that accepts a single GitHub Actions record, stores it in Azure Table Storage with private Blob Storage overflow for oversized payloads, and only writes when the payload differs from what is already persisted. The API must support external callers that bulk-load new data and later push targeted updates, with an emphasis on low-latency and atomic writes.

## Storage Layout
- **Table**: `actions` (same as baseline template).
- **Keys**:
  - `PartitionKey`: normalized owner (e.g., lowercase repo owner). Clustering by owner keeps related actions co-located and enables efficient point lookups.
  - `RowKey`: normalized action name (unique per owner). Combined key yields a stable identifier while staying inside 1 KB row-key limit.
- **Columns**:
  - `LastSyncedUtc`: timestamp of the last successfully persisted payload.
  - `PayloadHash`: lowercase hexadecimal SHA-256 hash of the canonical JSON payload to detect changes quickly.
  - `PayloadJson`: canonical JSON for records up to 32,768 UTF-16 code units (Azure's 64 KB string-property limit).
  - `PayloadBlobName`: for larger records, replaces `PayloadJson` with a private blob reference, `payloads/{PayloadHash}.json`, in the existing snapshot container. The blob contains the complete canonical JSON, including append-only `immutableReleaseObservations`.

### Oversized Payloads
The November 2026 uploader failures include `overtrue/overtrue_phplint` (36,882
canonical JSON code units, 33,993 in observation history) and
`python-semantic-release/python-semantic-release_python-semantic-release`
(83,366 code units). These cannot fit in a single Table string property.
Trimming release lists is not sufficient, and trimming observation history would
lose required data. Splitting across Table properties would merely move the
failure to the 1 MB entity limit as history grows.

Write the content-addressed blob before publishing its Table reference. Creation
uses `If-None-Match: *`; an already existing blob is not overwritten. Table
creation and ETag-conditional replacement remain the atomic commit point. Failed
or competing Table writes may leave unreferenced blobs, but must never delete
blobs in the request path: another row/writer/reader can still reference them.
No production migration or garbage collection is performed by this change.

All API, direct-client, snapshot, versions, and stats readers hydrate references
and verify the SHA-256 before parsing. Missing, corrupt, or unreadable referenced
blobs fail explicitly rather than returning metadata-only records or omitting
actions from feeds. Legacy inline rows remain readable, and small updates use
Table `Replace` to remove obsolete references. Canonical hashes and HTTP payloads
are unchanged.

This reuses private Blob Storage, its connection string/managed identity, and
the existing snapshot container (default `snapshots`); no new Azure service or
role is required. Only oversized writes/reads add blob operations and retained
payload versions add storage cost. Direct Table clients need the updated package,
blob read/write access, and `blobEndpoint` (or the storage connection string);
existing HTTP uploaders require no package or checks-repository change.

## Ingestion Workflow
1. **Request**: Client `POST /api/ActionsUpsert` with JSON body matching the record schema.
2. **Validation**: Function validates required fields (`owner`, `name`) and canonicalizes values (trim, lowercase for keys, ISO timestamps).
3. **Lookup**: Use `TableClient.getEntity(partitionKey, rowKey)` to retrieve existing entry; handle 404 as "new record".
4. **Change Detection**:
   - Compute new hash from the canonical JSON string.
   - If entity exists and `PayloadHash` matches, return HTTP 200 with `updated: false`.
   - If hashes differ or entity missing, proceed to upsert.
5. **Upsert**:
   - Use `prepareActionEntity` to retain canonical JSON in `PayloadJson` when it is at most 32,768 UTF-16 code units, or first create/verify the immutable private blob and then store its `PayloadBlobName` reference for larger records.
   - For a new row, create the entity. For an existing row, replace it using its current ETag; on a `412 Precondition Failed`, read again and retry or return unchanged if the hash now matches.
   - Do not remove content-addressed blobs from a request path: a failed or competing Table write can leave an unreferenced blob, and other readers or rows may still use it.
6. **Response**: Return HTTP 200 with `updated: true` and timestamps; 201 optional for new inserts.

### Conditional collector contract

The existing upsert remains compatible with legacy clients; its conflict retry
can replace a concurrent payload without re-merging it. Collectors instead use
the separate authoritative point-read and conditional-write endpoints described
in the [backend API documentation](../src/backend/README.md#safe-collector-reads-and-writes).
The read supplies the complete verified payload and opaque Table ETag, without
list/detail decorations, and uses no-store responses. The write requires an
exact ETag or create-if-absent condition and never retries a stale body; 412
requires a fresh read and merge. Distinct routes prevent a stripped condition
from silently reverting to legacy upsert and keep existing cached representations
separate. Legacy-only prefixed keys fail closed; concurrent creation of those
legacy keys cannot be coordinated atomically with canonical-key creation.
Oversized conditional writes still prepare immutable blobs before the Table CAS;
failed writes can leave unreferenced blobs. Neither summary projections nor
versions feeds change.

## Implementation Notes
- **Language**: Node.js Azure Functions (v4 runtime). Use `@azure/data-tables` SDK for async operations and ETag handling.
- **Cold Start Mitigation**: Keep `TableClient` cached in module scope to reuse connections across invocations.
- **Serialization**: Canonicalize JSON (sorted keys) before hashing to avoid false positives; reuse the same ordering for storage to ensure diffs reflect real changes.
- **Concurrency**: When bulk-loading, parallelize by owner partitions to avoid throttling. Each Function call handles one record; orchestrate via durable queue/logic outside scope.
- **Latency**: Typical single-entity operations run sub-50ms; ensure the function returns early without writes when unchanged to reduce RU/s consumption.

## Future Enhancements
- Batch API (`POST /api/ActionsUpsert/batch`) to handle up to 100 records per call using `TableTransactionAction` for grouped updates.
- Secondary cache (Redis) to accelerate read-heavy search once the dataset grows beyond memory-friendly sizes.
- Scheduled job to purge stale records or archive payload history to Blob Storage for audit trails.

## Example Action Metrics (December 2026)

The About dashboard reports **metadata candidates**, not confirmed template
copies or a measure of implementation quality. It uses the existing top-level
`description`, parsed from `action.yml` / `action.yaml` by
`rajbos/actions-marketplace-checks`'s `.github/workflows/repoInfo.ps1`
(`GetActionType`). No uploader or stored-record contract changes are needed.

`GET /api/actions/stats` adds nullable `exampleActions`:
`{ method: "description-v1", withDescription, withoutDescription,
helloWorldCandidates, templateCandidates, candidates }`. All counters are
integers over successfully hydrated stored action rows, including archived
repositories, excluding the stats partition and malformed inline JSON, just as
the existing stats total does. Blob hydration failures still fail explicitly.
This is the ingested dataset, not necessarily all current Marketplace listings.

Rules for `description-v1`:

- Non-empty string descriptions are evaluated; absent, blank, null, or non-string
  descriptions are unknown and counted in `withoutDescription`.
- Case and repeated whitespace are normalized; trailing periods and exclamation
  marks are ignored.
- `helloWorldCandidates` matches the words `hello world` separated by whitespace
  or greeting punctuation (comma, exclamation/question mark, underscore, hyphen),
  or the exact description `Greet someone and record the time`.
- `templateCandidates` matches the exact description `Provide a description here`.
- `candidates` counts the union once per stored action. Names, fork status, repo
  size, action type, and security fields are not evidence of a copy.

Reference descriptions were verified on December 11, 2026 against `action.yml` in
[`actions/hello-world-docker-action`](https://github.com/actions/hello-world-docker-action/blob/8bcd8e1af3c095561f1043123848fc8b2db0f189/action.yml),
[`actions/hello-world-javascript-action`](https://github.com/actions/hello-world-javascript-action/blob/79ac0da13ee392da3fdd151813d5ce4658cb7e27/action.yml),
[`actions/typescript-action`](https://github.com/actions/typescript-action/blob/57b9acc0d972b482f0db345fa09703f3612fda95/action.yml), and
[`actions/javascript-action`](https://github.com/actions/javascript-action/blob/1fead38ed9c0cc1cee241ecea2e5b3e28772eab6/action.yml).
The named method freezes these rules; future reference changes do not silently
alter the metric. These indicators can produce both false positives (useful
implementations retaining example text) and false negatives (copies with edited
descriptions). Non-matches are not classified as original implementations.

`StatsWarmup` recomputes these counts in the existing eight-hour scan, and
`ActionsUpsert` applies description deltas to initialized caches. Legacy caches
return `exampleActions: null` until recomputed; requests do not start extra scans
just to migrate the cache. The existing explicit `refresh=true` remains available
to operators. The overview snapshot and versions feed are unchanged, and this
metric never hides Actions or publishes source/security details.

### Source Inspection Contract

The companion implementation in `rajbos/actions-marketplace-checks` adds optional
`actionType.exampleImplementation`. This repository consumes that contract
without changing its shape:

- `version`: integer `1`.
- `status`: `match`, `inspected_nonmatch`, or `unknown`.
- `reason` and `checkedAt`: explanation and observation time.
- `sourceCommit` and `mirrorCommit`: upstream default-branch and mirror
  revisions, independently nullable when unavailable.
- `definitionPath` and `entrypointPath`: inspected paths, nullable when unknown.
- `evidence`: array of `{ path, gitBlobSha }`.
- For matches, `reference`: `{ repository, commit, path }`.

Version 1 supports these pinned implementation references:

| Repository | Commit | Reference path |
| --- | --- | --- |
| actions/typescript-action | `57b9acc0d972b482f0db345fa09703f3612fda95` | `dist/index.js` |
| actions/javascript-action | `1fead38ed9c0cc1cee241ecea2e5b3e28772eab6` | `dist/index.js` |
| actions/hello-world-docker-action | `8bcd8e1af3c095561f1043123848fc8b2db0f189` | `Dockerfile`, plus exact `entrypoint.sh` blob |

The Node references are Node 24 builds. This is a comparison of selected
upstream **default-branch files**, not a release inspection, mirror validation,
or proof that the whole repository is an unchanged template copy. Non-matches
are only relative to those supported pinned references. Historical templates,
other runtimes/paths, hook-bearing definitions, and semantic adaptations are
not covered; the collector reports unsupported or failed inspections as unknown.
Stored observations may be stale, and neither a pipeline deployment nor a recent
record upload proves a historical source backfill has happened.

`GET /api/actions/stats` adds independently nullable `exampleImplementations`:
`{ version: 1, match, inspected_nonmatch, unknown, uninspected }`. Every hydrated
action contributes to exactly one bucket. Absence of the nested property is
uninspected, not non-match. An explicit unknown, malformed observation, unsupported
version/status, missing source revision or evidence, or unsupported match
reference counts as unknown. Match/non-match observations require a valid
40-hex source commit, parseable observation time, and non-empty file/blob evidence.
Node matches also require evidence for the pinned `dist/index.js` path.
Docker matches require both Dockerfile and entrypoint.sh evidence. The
backend checks observation shape/scope; it does not re-fetch or execute source
code and trusts the collector's blob comparison result. Adjacent runtime metadata
can have a different revision; it is not used to reinterpret a source observation.
Unsupported runtime/path/hook results come from the collector's unknown status.

The four coverage counts use the same stored dataset and cache lifecycle as
the existing stats total (including archived actions, excluding the stats
partition). `StatsWarmup` initializes/recomputes them; uploads apply status deltas
only to initialized version-1 caches. Legacy caches return `null` for this
section rather than guessed zeroes or an extra request-path scan. These counts
remain separate from `exampleActions` description candidates, and do not hide
actions or extrapolate to uninspected records or the whole Marketplace.

The full nested object is preserved through canonicalization, HTTP and direct
client uploads, inline/private Blob Storage, hydration, and full-record HTTP or
client reads. No storage migration or payload trimming is needed. Frontend
full-record normalization preserves the object, with a corresponding TypeScript
type. The overview summary snapshot intentionally does **not** carry this
revision-bearing object: its SHA-free contract and the separate versions feed
are unchanged. The About page gets only aggregate coverage from `/actions/stats`.

Initial rollout on December 11, 2026: the companion changes are on an unmerged
branch and no production backfill has run. Merge/deploy the collector and run its
inspection/backfill before treating dashboard coverage as a measured production
result. No release-inspection or full-repository-copy measure is promised.
