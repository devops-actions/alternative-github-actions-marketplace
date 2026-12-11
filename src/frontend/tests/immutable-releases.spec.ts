import { expect, test } from '@playwright/test';
import { latestReleaseState, releaseCoverage } from '../src/services/immutableReleases';
import type { Action, ImmutableReleaseCoverage } from '../src/types/Action';

const coverage: ImmutableReleaseCoverage = {
  releasesConsidered: 3, immutableCount: 1, notImmutableCount: 1, unknownCount: 1,
  latestReleaseImmutable: 'immutable',
};
const action = (value?: ImmutableReleaseCoverage) => ({ immutableReleaseCoverage: value } as Action);

test('distinguishes observed latest states, empty history and unavailable coverage', () => {
  expect(latestReleaseState(action(coverage))).toBe('immutable');
  expect(latestReleaseState(action({ ...coverage, latestReleaseImmutable: 'notImmutable' }))).toBe('notImmutable');
  expect(latestReleaseState(action({ ...coverage, latestReleaseImmutable: 'unknown' }))).toBe('unknown');
  expect(latestReleaseState(action({ releasesConsidered: 0, immutableCount: 0, notImmutableCount: 0, unknownCount: 0, latestReleaseImmutable: 'unknown' }))).toBe('noReleases');
  expect(latestReleaseState(action())).toBe('unavailable');
  expect(latestReleaseState(action({ ...coverage, immutableCount: 0 }))).toBe('unavailable');
  expect(releaseCoverage(action({ ...coverage, releasesConsidered: 11 }))).toBeUndefined();
});

test('filter and state page use observed releases, not repository policy', async ({ page }) => {
  const empty: ImmutableReleaseCoverage = { releasesConsidered: 0, immutableCount: 0, notImmutableCount: 0, unknownCount: 0, latestReleaseImmutable: 'unknown' };
  const entries = [
    { name: 'first', immutableReleaseCoverage: coverage, immutableReleasePolicy: 'disabled' },
    { name: 'second', immutableReleaseCoverage: { ...coverage, latestReleaseImmutable: 'notImmutable' }, immutableReleasePolicy: 'enabled' },
    { name: 'third', immutableReleaseCoverage: { ...coverage, latestReleaseImmutable: 'unknown' } },
    { name: 'empty', immutableReleaseCoverage: empty },
    { name: 'missing' },
  ].map(item => ({
    ...item, owner: 'example', actionType: { actionType: 'Node', nodeVersion: '20' },
    repoInfo: { updated_at: '2026-01-01', archived: false },
    dependents: { dependents: null }, releaseInfo: [], verified: false,
    vulnerabilityStatus: { critical: 0, high: 0 }, ossf: false,
  }));
  await page.route('**/api/actions/snapshot', route => route.fulfill({ json: { items: entries } }));
  await page.route('**/api/actions/stats', route => route.fulfill({ json: { total: 5, byType: { Node: 5 }, verified: 0, archived: 0, withOssf: 0 } }));
  await page.goto('/');
  await expect(page.locator('.action-card')).toHaveCount(5);
  const filter = page.getByTestId('filter-immutable');
  for (const [value, name] of [['immutable', 'first'], ['notImmutable', 'second'], ['unknown', 'third'], ['noReleases', 'empty'], ['unavailable', 'missing']]) {
    await filter.selectOption(value);
    await expect(page.locator('.action-card')).toHaveCount(1);
    await expect(page.locator('.action-card')).toContainText(name);
  }
  await page.reload();
  await expect(filter).toHaveValue('unavailable');
  await page.goto('/state');
  const card = page.getByTestId('immutable-release-observations');
  await expect(card).toContainText('3 immutable, 3 not immutable, 3 unknown');
  for (const label of ['Immutable', 'Not immutable', 'Unknown state', 'No observed releases', 'Coverage unavailable']) {
    await expect(card.getByText(label, { exact: true }).locator('..')).toContainText('1 (20%)');
  }
  await expect(card).toContainText('not all releases');
});
