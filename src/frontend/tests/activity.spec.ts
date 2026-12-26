import { test, expect } from '@playwright/test';
import { formatAge, isLowUsageAndStale, parseUpdatedAt } from '../src/services/activity';

const NOW = Date.parse('2026-12-26T12:00:00Z');
const daysAgo = (days: number) => new Date(NOW - days * 86400000);
const action = (dependents: string | null, updated_at: string) =>
  ({ dependents: { dependents }, repoInfo: { updated_at } }) as any;

test.describe('low usage & stale classification', () => {
  test('requires both few dependents and more than 90 days without an update', () => {
    expect(isLowUsageAndStale(action('9', daysAgo(91).toISOString()), NOW)).toBe(true);
    expect(isLowUsageAndStale(action('9', daysAgo(90).toISOString()), NOW)).toBe(false);
    expect(isLowUsageAndStale(action('9', daysAgo(31).toISOString()), NOW)).toBe(false);
    expect(isLowUsageAndStale(action('10', daysAgo(400).toISOString()), NOW)).toBe(false);
  });

  test('never classifies unknown counts or dates', () => {
    expect(isLowUsageAndStale(action(null, daysAgo(400).toISOString()), NOW)).toBe(false);
    expect(isLowUsageAndStale(action('0', ''), NOW)).toBe(false);
    expect(isLowUsageAndStale(action('0', 'not a date'), NOW)).toBe(false);
    expect(isLowUsageAndStale({}, NOW)).toBe(false);
    expect(parseUpdatedAt(undefined)).toBeNull();
  });

  test('rejects malformed timestamps that Date would accept', () => {
    for (const value of ['0', '2026', '2026-02-30T00:00:00Z', '2025-02-29T00:00:00Z', '2026-13-01T00:00:00Z', '2026-01-01T25:00:00Z']) {
      expect(parseUpdatedAt(value), value).toBeNull();
      expect(isLowUsageAndStale(action('0', value), NOW), value).toBe(false);
    }
    for (const value of ['2024-02-29T00:00:00Z', '2026-01-01T10:00:00.123Z', '2026-01-01T10:00:00.1234567+00:00']) {
      expect(parseUpdatedAt(value), value).not.toBeNull();
    }
  });
});

test('formatAge picks a readable unit', () => {
  const cases: [number, string][] = [
    [-1, 'less than a day ago'], [0, 'less than a day ago'], [1, '1 day ago'], [31, '31 days ago'],
    [119, '119 days ago'], [120, '3 months ago'], [365, '11 months ago'], [730, '23 months ago'],
    [731, '2 years ago'], [1100, '3 years ago']
  ];
  for (const [days, expected] of cases) {
    expect(formatAge(daysAgo(days), NOW)).toBe(expected);
  }
});
