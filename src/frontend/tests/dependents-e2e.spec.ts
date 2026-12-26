import { test, expect } from '@playwright/test';

test('used-by sorting and low usage & stale filtering distinguish unknown from zero', async ({ page }) => {
  const action = (name: string, count: string | null) => ({
    owner: 'example',
    name,
    actionType: { actionType: 'Node' },
    repoInfo: { archived: false, updated_at: '2020-01-01T00:00:00Z' },
    dependents: { dependents: count }
  });

  const items = [action('unknown', null), action('zero', '0'), action('popular', '20')];
  await page.route('**/api/actions/snapshot', route => route.fulfill({ json: { items } }));
  await page.route('**/api/actions/stats', route => route.fulfill({ json: { total: 3 } }));
  await page.goto('/');

  await expect(page.locator('.action-card')).toHaveCount(2);
  await expect(page.locator('.action-card').filter({ hasText: 'unknown' })).toContainText('Unknown');
  await page.getByTestId('filter-activity').selectOption('show');
  await page.getByTestId('sort-dependents').click();
  await expect(page.locator('.action-name')).toHaveText(['popular', 'zero', 'unknown']);
  await expect(page.locator('.action-card').filter({ hasText: 'zero' })).toContainText('0');
  await page.getByTestId('filter-activity').selectOption('only');
  await expect(page.locator('.action-name')).toHaveText(['zero']);
});

test('low usage & stale filter uses a 90-day cutoff, ignores missing dates, and shows card age', async ({ page }) => {
  const daysAgo = (days: number) => new Date(Date.now() - days * 86400000 - 3600000).toISOString();
  const action = (name: string, updatedAt: string) => ({
    owner: 'example',
    name,
    actionType: { actionType: 'Node' },
    repoInfo: { archived: false, updated_at: updatedAt },
    dependents: { dependents: '0' }
  });
  const items = [action('nodate', ''), action('stale', daysAgo(91)), action('recent', daysAgo(31))];
  await page.route('**/api/actions/snapshot', route => route.fulfill({ json: { items } }));
  await page.route('**/api/actions/stats', route => route.fulfill({ json: { total: 3 } }));
  await page.goto('/');

  await expect(page.locator('.action-name')).toHaveText(['recent', 'nodate']);
  const recent = page.locator('.action-card').filter({ hasText: 'recent' });
  await expect(recent).toContainText('Updated: 31 days ago');
  await expect(recent.locator('time')).toHaveAttribute('title', /\d/);
  await expect(page.locator('.action-card').filter({ hasText: 'nodate' })).toContainText('Updated: Unknown');
  await page.getByTestId('filter-activity').selectOption('only');
  await expect(page.locator('.action-name')).toHaveText(['stale']);
});

test('download error tile reveals affected actions and reset restores defaults', async ({ page }) => {
  const affected = {
    owner: 'example',
    name: 'failed',
    actionType: { actionType: 'Error downloading file' },
    repoInfo: { archived: true, updated_at: '2020-01-01T00:00:00Z' },
    dependents: { dependents: '0' }
  };
  await page.route('**/api/actions/snapshot', route => route.fulfill({ json: { items: [affected] } }));
  await page.route('**/api/actions/stats', route => route.fulfill({
    json: { total: 1, byType: { 'Error downloading file': 1 } }
  }));
  await page.route('**/api/actions/example/failed', route => route.fulfill({ json: affected }));
  await page.route('**/api/actions/example/failed/readme*', route => route.fulfill({ status: 404 }));
  await page.goto('/');
  await page.getByRole('button', { name: 'Filter by Error downloading file actions' }).click();
  await expect(page.locator('.action-name')).toHaveText(['failed']);
  await page.locator('.action-card').click();
  await expect(page.getByText('Details of the error are not available in this record.')).toBeVisible();
  await page.getByText('Back to Overview').click();
  await expect(page.locator('.action-name')).toHaveText(['failed']);
  await page.getByRole('button', { name: 'Reset filters' }).click();
  await expect(page.locator('.action-card')).toHaveCount(0);
});
