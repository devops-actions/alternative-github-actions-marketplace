export interface Action {
  owner: string;
  name: string;
  dependabot: {
    alerts: number;
    open: number;
  } | null;
  vulnerabilityStatus: {
    lastUpdated: string;
    critical: number;
    high: number;
  };
  forkFound: boolean;
  actionType: {
    actionType: 'Node' | 'Docker' | 'Composite' | 'Unknown' | 'No file found' | 'Error downloading file';
    fileFound: string;
    actionDockerType: string;
    nodeVersion: string | null;
    /** Collector observation of upstream default-branch files, not a release inspection. */
    exampleImplementation?: ExampleImplementation | null;
  };
  repoInfo: {
    latest_release_published_at: string;
    disabled: boolean;
    updated_at: string;
    archived: boolean;
  };
  tagInfo: string[];
  releaseInfo: string[];
  /** Short blurb from the action's action.yml. Null until the ingest pipeline populates it. */
  description?: string | null;
  versionShaMap?: Record<string, string>;
  dependabotEnabled: boolean;
  mirrorLastUpdated: string | null;
  secretScanningEnabled: boolean;
  repoSize: number | null;
  ossfDateLastUpdate: string;
  dependents: {
    dependentsLastUpdated: string;
    dependents: string | null;
  };
  verified: boolean;
  ossf: boolean;
  ossfScore: number;
  /** Tri-state current immutable-release policy for the repo, as observed by actions-marketplace-checks. Absent until that collector has run for this action. */
  immutableReleasePolicy?: 'enabled' | 'disabled' | 'unknown';
  immutableReleaseSummary?: string;
  /** Latest observations of up to ten currently present published releases. */
  immutableReleaseCoverage?: ImmutableReleaseCoverage;
  _metadata?: {
    partitionKey: string;
    rowKey: string;
    payloadHash: string;
    etag?: string;
    lastSyncedUtc?: string;
  };
}

export interface ImmutableReleaseCoverage {
  releasesConsidered: number;
  immutableCount: number;
  notImmutableCount: number;
  unknownCount: number;
  latestReleaseImmutable: 'immutable' | 'notImmutable' | 'unknown';
}

export type ActionTypeFilter = 'All' | Action['actionType']['actionType'];

export interface DbStatusAgeDistribution {
  within1day: number;
  within7days: number;
  within30days: number;
  olderThan30days: number;
  noTimestamp: number;
}

/**
 * Freshness data from the /api/actions/status endpoint.
 *
 * Note: `newestSyncedUtc` reflects the last time any action's *data changed*
 * in the database — not the last time the pipeline checked it. Actions whose
 * data hasn't changed since a previous run will have an older timestamp.
 */
export interface DbStatus {
  totalCount: number;
  newestSyncedUtc: string | null;
  oldestSyncedUtc: string | null;
  ageDistribution: DbStatusAgeDistribution;
  generatedAt: string;
}

export interface ActionStats {
  total: number;
  byType: Record<string, number>;
  verified: number;
  archived: number;
  withOssf: number;
  /** Metadata candidates, not confirmed copies. Absent on older API/cache versions. */
  exampleActions?: ExampleActionStats | null;
  /** Separate from description candidates; absent on older API/cache versions. */
  exampleImplementations?: ExampleImplementationStats | null;
}

export interface ExampleImplementation {
  version: number;
  status: 'match' | 'inspected_nonmatch' | 'unknown';
  reason: string;
  checkedAt: string;
  sourceCommit: string | null;
  mirrorCommit: string | null;
  definitionPath: string | null;
  entrypointPath: string | null;
  evidence: Array<{ path: string; gitBlobSha: string }>;
  reference?: { repository: string; commit: string; path: string } | null;
}

export interface ExampleImplementationStats {
  version: 1;
  match: number;
  inspected_nonmatch: number;
  unknown: number;
  uninspected: number;
}

export interface ExampleActionStats {
  method: 'description-v1';
  withDescription: number;
  withoutDescription: number;
  helloWorldCandidates: number;
  templateCandidates: number;
  candidates: number;
}
