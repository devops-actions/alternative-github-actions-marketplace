import { Action } from '../types/Action';
import { parseDependentsCount } from './actionsService';

const DAY_MS = 24 * 60 * 60 * 1000;

// An action is "low usage & stale" when BOTH conditions are true.
export const LOW_USAGE_DEPENDENTS_THRESHOLD = 10;
export const STALE_DAYS = 90;

// Returns null for a missing or malformed date: unknown is not "very old".
export function parseUpdatedAt(value?: string | null): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

// Unknown dependents counts and unknown dates are never classified.
export function isLowUsageAndStale(
  action: Partial<Pick<Action, 'dependents' | 'repoInfo'>>,
  now: number = Date.now()
): boolean {
  const dependents = parseDependentsCount(action?.dependents?.dependents);
  const updatedAt = parseUpdatedAt(action?.repoInfo?.updated_at);
  if (dependents === null || updatedAt === null) return false;
  return dependents < LOW_USAGE_DEPENDENTS_THRESHOLD &&
    now - updatedAt.getTime() > STALE_DAYS * DAY_MS;
}

function ago(count: number, unit: string): string {
  return `${count} ${unit}${count === 1 ? '' : 's'} ago`;
}

// Days are kept up to 120 so ages around the STALE_DAYS cutoff stay exact.
export function formatAge(date: Date, now: number = Date.now()): string {
  const days = Math.floor((now - date.getTime()) / DAY_MS);
  if (days < 1) return 'less than a day ago';
  if (days < 120) return ago(days, 'day');
  const months = Math.floor(days / 30.44);
  return months < 24 ? ago(months, 'month') : ago(Math.floor(months / 12), 'year');
}
