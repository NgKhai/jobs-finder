import { samplePdf } from '../apps/api/scripts/pdf-fixture.ts';
import { test, expect } from '@playwright/test';
test('versioned resume, private PDF and manual application history', async ({ page }) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.goto('/app/resumes');
  await button('New resume').click();
  await page.getByLabel('Resume name').fill('Backend');
  await page.getByLabel('Summary').fill('Developer');
  await button('Save version').click();
  await expect(page.getByRole('heading', { name: 'Backend · v1' })).toBeVisible();
  const buffer = samplePdf();
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'resume.pdf', mimeType: 'application/pdf', buffer });
  await button('Attach PDF').click();
  await expect(page.getByText('Preview PDF')).toBeVisible();
  const href = await page.getByText('Download', { exact: true }).getAttribute('href');
  const file = await page.request.get(href!);
  expect(file.headers()['content-type']).toContain('application/pdf');
  expect(await file.body()).toEqual(buffer);
  await button('New version').click();
  await page.getByLabel('Summary').fill('New summary');
  await button('Save version').click();
  await expect(page.getByRole('heading', { name: 'Backend · v2' })).toBeVisible();
  await expect(page.getByText('Preview PDF')).toHaveCount(0);
  await page.goto('/app/discover');
  await page.getByRole('link', { name: 'Apply', exact: true }).click();
  await expect(
    page.getByRole('combobox', { name: 'Resume version', exact: true }).locator('option:checked'),
  ).toHaveText('Backend · v1');
  await expect(page.getByRole('combobox', { name: 'Status', exact: true })).toHaveValue('Draft');
  await page.getByLabel('Company').fill('Example');
  await button('Save draft').click();
  const card = page.getByRole('button', { name: /Junior Backend Engineer.*Example/ });
  await card.click();
  await page.getByRole('combobox', { name: 'Status', exact: true }).selectOption('Applied');
  await page.getByLabel(/I already submitted/).check();
  await button('Record submission').click();
  await expect(card).toContainText('Applied');
  await page.reload();
  await card.click();
  await expect(page.getByRole('combobox', { name: 'Resume version', exact: true })).toBeDisabled();
  await expect(page.getByText('History', { exact: true })).toBeVisible();
  await page.goto('/app/discover');
  await expect(page.getByRole('link', { name: 'Apply', exact: true })).toBeVisible();
  await page.keyboard.press('a');
  await expect(page.getByText(/This job has an application/)).toBeVisible();
  await page.setViewportSize({ width: 375, height: 800 });
  for (const path of ['resumes', 'applications']) {
    await page.goto('/app/' + path);
    await expect(page.getByText(/Backend · v1/).first()).toBeAttached();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  }
});
