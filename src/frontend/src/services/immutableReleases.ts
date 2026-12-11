import { Action, ImmutableReleaseCoverage } from '../types/Action';

export type LatestReleaseState = 'immutable' | 'notImmutable' | 'unknown' | 'noReleases' | 'unavailable';

export function releaseCoverage(action: Action): ImmutableReleaseCoverage | undefined {
  const c = action.immutableReleaseCoverage;
  if (!c || typeof c !== 'object') return undefined;
  const counts = [c.releasesConsidered, c.immutableCount, c.notImmutableCount, c.unknownCount];
  if (!counts.every(n => Number.isInteger(n) && n >= 0 && n <= 10) ||
      c.immutableCount + c.notImmutableCount + c.unknownCount !== c.releasesConsidered ||
      !['immutable', 'notImmutable', 'unknown'].includes(c.latestReleaseImmutable) ||
      (c.latestReleaseImmutable === 'immutable' && c.immutableCount === 0) ||
      (c.latestReleaseImmutable === 'notImmutable' && c.notImmutableCount === 0) ||
      (c.latestReleaseImmutable === 'unknown' && c.releasesConsidered > 0 && c.unknownCount === 0)) return undefined;
  return c;
}

export function latestReleaseState(action: Action): LatestReleaseState {
  const c = releaseCoverage(action);
  if (!c) return 'unavailable';
  return c.releasesConsidered === 0 ? 'noReleases' : c.latestReleaseImmutable;
}
