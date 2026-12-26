import { Action } from '../types/Action';
import { parseDependentsCount } from './actionsService';

const DAY_MS = 24 * 60 * 60 * 1000;

// An action is "low usage & stale" when BOTH conditions are true.
export const LOW_USAGE_DEPENDENTS_THRESHOLD = 10;
export const STALE_DAYS = 90;

const ISO_TIMESTAMP = /^(\d{4})-(\d{2})-(\d{2})T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

// Returns null for a missing or malformed date: unknown is not "very old".
// `new Date` alone is too lenient: it reads '0' as 2000 and rolls Feb 30 into March.
export function parseUpdatedAt(value?: string | null): Date | null {
  const match = ISO_TIMESTAMP.exec(value || '');
  if (!match) return null;
  const [year, month, day] = match.slice(1).map(Number);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day > daysInMonth) return null;
  const date = new Date(match[0]);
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
