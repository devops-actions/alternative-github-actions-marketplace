import { test, expect } from '@playwright/test';

test('About displays measured candidates, coverage, and source-comparison limitations', async ({ page }) => {
  await page.route('**/api/actions/stats', route => route.fulfill({ json: {
    total: 12, byType: {}, verified: 0, archived: 2, withOssf: 0,
    exampleActions: {
      method: 'description-v1', withDescription: 8, withoutDescription: 4,
      helloWorldCandidates: 2, templateCandidates: 1, candidates: 3
    }
  } }));
  await page.goto('/about');
  const card = page.locator('.status-card').filter({
    has: page.getByRole('heading', { name: 'Hello World and template candidates' })
  });
  await expect(card).toContainText('3 metadata candidates among 12 stored Actions');
  await expect(card).toContainText('Non-empty descriptions checked: 8');
  await expect(card).toContainText('Missing descriptions (unknown): 4');
  await expect(card).toContainText('Source-inspection counts are shown separately below');
  await expect(card).toContainText('These are not confirmed copies');
});

test('About distinguishes an older cache from a measured zero', async ({ page }) => {
  await page.route('**/api/actions/stats', route => route.fulfill({ json: {
    total: 12, archived: 0, exampleActions: null
  } }));
  await page.goto('/about');
  await expect(page.getByText('Example metrics are not available in the current stats cache yet', { exact: false })).toBeVisible();
  await expect(page.getByText('0 metadata candidates', { exact: false })).toHaveCount(0);
});

test('About shows zero metadata matches without claiming missing descriptions are original code', async ({ page }) => {
  await page.route('**/api/actions/stats', route => route.fulfill({ json: {
    total: 12, archived: 0,
    exampleActions: {
      method: 'description-v1', withDescription: 0, withoutDescription: 12,
      helloWorldCandidates: 0, templateCandidates: 0, candidates: 0
    }
  } }));
  await page.goto('/about');
  await expect(page.getByText('0 metadata candidates', { exact: false })).toBeVisible();
  await expect(page.getByText('Missing descriptions (unknown): 12', { exact: false })).toBeVisible();
  await expect(page.getByText('Non-matches are not proof of original code', { exact: false })).toBeVisible();
});

test('About shows an explicit stats fetch failure', async ({ page }) => {
  await page.route('**/api/actions/stats', route => route.fulfill({ status: 500, body: 'failed' }));
  await page.goto('/about');
  await expect(page.getByRole('alert')).toHaveText('Example metrics could not be loaded.');
  await expect(page.getByText('Source-inspection metrics could not be loaded.')).toBeVisible();
});

test('About separates source inspection statuses and limits their interpretation', async ({ page }) => {
  await page.route('**/api/actions/stats', route => route.fulfill({ json: {
    total: 12, archived: 0,
    exampleImplementations: { version: 1, match: 2, inspected_nonmatch: 3, unknown: 1, uninspected: 6 }
  } }));
  await page.goto('/about');
  const card = page.locator('.status-card').filter({
    has: page.getByRole('heading', { name: 'Example implementation source inspection' })
  });
  await expect(card).toContainText('Matched pinned examples: 2');
  await expect(card).toContainText('Inspected non-matches: 3');
  await expect(card).toContainText('Unknown inspection results: 1');
  await expect(card).toContainText('Uninspected (no observation): 6');
  await expect(card).toContainText('upstream default-branch files');
  await expect(card).toContainText('They do not inspect published releases');
  await expect(card).toContainText('not proof of original code');
});

test('About distinguishes missing source coverage from an entirely uninspected dataset', async ({ page }) => {
  await page.route('**/api/actions/stats', route => route.fulfill({ json: { total: 12, archived: 0 } }));
  await page.goto('/about');
  await expect(page.getByText('Source-inspection coverage is unavailable', { exact: false })).toBeVisible();
  await expect(page.getByText('Matched pinned examples: 0', { exact: false })).toHaveCount(0);
  await page.unroute('**/api/actions/stats');
  await page.route('**/api/actions/stats', route => route.fulfill({ json: {
    total: 12, archived: 0,
    exampleImplementations: { version: 1, match: 0, inspected_nonmatch: 0, unknown: 0, uninspected: 12 }
  } }));
  await page.reload();
  await expect(page.getByText('Matched pinned examples: 0', { exact: false })).toBeVisible();
  await expect(page.getByText('Uninspected (no observation): 12', { exact: false })).toBeVisible();
});
