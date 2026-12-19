import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

async function signIn(page: Page, email: string, trusted = false) {
  // The emulator widget loads decorative CDN assets before binding its form events.
  await page.context().route(/^https:\/\/(unpkg\.com|fonts\.googleapis\.com|fonts\.gstatic\.com)\//, (route) => route.abort());
  await page.goto('/inbox');
  if (trusted) await page.getByRole('checkbox', { name: /trusted device/ }).check();
  const [popup] = await Promise.all([
    page.waitForEvent('popup', { timeout: 20000 }),
    page.getByRole('button', { name: 'Continue with Google' }).click(),
  ]);
  await popup.waitForLoadState('domcontentloaded');
  const existing = popup.getByText(email, { exact: true });
  await expect(popup.getByRole('button', { name: 'Add new account' })).toBeVisible();
  if (await existing.count()) await existing.click();
  else {
    await popup.getByRole('button', { name: 'Add new account' }).click();
    await popup.locator('#email-input').fill(email);
    await popup.locator('#display-name-input').fill(email.split('@')[0]);
    await popup.locator('#sign-in').click();
  }
  await expect(page.getByRole('heading', { name: 'Inbox', exact: true })).toBeVisible();
}

async function addTask(page: Page, title: string) {
  const input = page.getByRole('textbox', { name: 'Task title' });
  await input.fill(title);
  await input.press('Enter');
  await expect(page.getByRole('button', { name: `Open ${title}` })).toBeVisible();
}

async function desktopNav(page: Page, name: string) {
  await page.locator('.sidebar').getByRole('link', { name, exact: true }).click();
}

async function addList(page: Page, name: string) {
  await page.getByRole('navigation', { name: 'Workspace', exact: true }).getByRole('button', { name: 'New list' }).click();
  const dialog = page.getByRole('dialog', { name: 'New list' });
  await dialog.getByLabel('Name').fill(name);
  await dialog.getByRole('button', { name: 'Create list' }).click();
  await expect(page.locator('.sidebar').getByRole('link', { name, exact: true })).toBeVisible();
}

test('task lifecycle, list management and a backup round trip across accounts', async ({ page }) => {
  const seed = Date.now();
  await signIn(page, `alice-${seed}@example.test`);
  await addList(page, 'Home');
  await addList(page, 'Work');
  const capture = page.getByRole('textbox', { name: 'Task title' });
  for (const view of ['Today', 'Upcoming', 'Home', 'All tasks', 'Inbox']) {
    await desktopNav(page, view);
    await expect(page.getByRole('heading', { name: view, exact: true })).toBeVisible();
    await expect(capture).toHaveCount(1);
    await expect(capture).toHaveValue('');
    await capture.fill(`Draft in ${view}`);
    await expect(capture).toHaveValue(`Draft in ${view}`);
  }
  await desktopNav(page, 'Completed');
  await expect(page.getByRole('heading', { name: 'Completed', exact: true })).toBeVisible();
  await expect(capture).toHaveCount(0);
  await desktopNav(page, 'My lists');
  await page.getByRole('button', { name: 'Move Work up' }).click();
  await expect(page.locator('.list-management a')).toHaveText(['Inbox', 'Work', 'Home']);
  await desktopNav(page, 'Inbox');
  await addTask(page, 'Water basil');
  await page.getByRole('button', { name: 'Open Water basil' }).click();
  const details = page.getByRole('complementary', { name: 'Task details' });
  await details.getByRole('combobox', { name: 'List', exact: true }).selectOption({ label: 'Home' });
  await details.getByRole('textbox', { name: 'Notes', exact: true }).fill('Kitchen window');
  await details.getByLabel('Due date', { exact: true }).fill('2030-03-15');
  await details.getByRole('combobox', { name: 'Priority', exact: true }).selectOption('high');
  await details.getByRole('textbox', { name: 'New checklist item' }).fill('Check soil');
  await details.getByRole('button', { name: 'Add checklist item' }).click();
  await details.getByRole('button', { name: 'Save changes' }).click();
  await desktopNav(page, 'Home');
  await expect(page.getByText('high priority', { exact: false })).toBeVisible();
  await page.getByRole('searchbox').fill('kitchen');
  await expect(page.getByRole('button', { name: 'Open Water basil' })).toBeVisible();
  await page.getByRole('checkbox', { name: 'Complete Water basil' }).click();
  await desktopNav(page, 'Completed');
  await expect(page.getByRole('checkbox', { name: 'Complete Water basil' })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('checkbox', { name: 'Complete Water basil' }).click();
  await desktopNav(page, 'Home');
  await page.getByRole('button', { name: 'Open Water basil' }).click();
  await expect(details.getByRole('checkbox', { name: 'Complete step Check soil' })).not.toBeChecked();
  await details.getByRole('button', { name: 'Move to trash' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Move to trash' }).click();
  await desktopNav(page, 'Trash');
  await page.getByRole('button', { name: 'Restore', exact: true }).click();
  await desktopNav(page, 'My lists');
  await page.getByRole('button', { name: 'Archive list Home' }).click();
  await page.getByRole('button', { name: 'Archive list', exact: true }).click();
  await expect(page.locator('.sidebar').getByRole('link', { name: 'Home' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Archived lists' }).click();
  await page.getByRole('button', { name: 'Restore', exact: true }).click();
  await expect(page.locator('.sidebar').getByRole('link', { name: 'Home' })).toBeVisible();

  await desktopNav(page, 'Settings');
  const [backup] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export JSON' }).click()]);
  const contents = await readFile(await backup.path());
  expect(JSON.parse(contents.toString()).tasks).toHaveLength(1);
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
  await signIn(page, `bob-${seed}@example.test`);
  await expect(page.locator('.sidebar').getByRole('link', { name: 'Home' })).toHaveCount(0);
  await desktopNav(page, 'Settings');
  for (let attempt = 0; attempt < 2; attempt++) {
    await page.getByLabel('Import JSON').setInputFiles({ name: 'todo.json', mimeType: 'application/json', buffer: contents });
    await page.getByRole('dialog', { name: 'Confirm import' }).getByRole('button', { name: 'Import', exact: true }).click();
    await expect(page.getByText('Import complete.')).toBeVisible();
  }
  await desktopNav(page, 'Home');
  await expect(page.getByRole('button', { name: 'Open Water basil' })).toHaveCount(1);
});

test('two browsers sync field edits and a 360px trusted device reloads and queues writes offline', async ({ page, browser }) => {
  const email = `sync-${Date.now()}@example.test`;
  await signIn(page, email);
  await addTask(page, 'Pack charger');
  const phoneContext = await browser.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true });
  try {
    const phone = await phoneContext.newPage();
    await signIn(phone, email, true);
    await expect(phone.getByRole('button', { name: 'Open Pack charger' })).toBeVisible();
    expect(await phone.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

    await page.getByRole('button', { name: 'Open Pack charger' }).click();
    await phone.getByRole('button', { name: 'Open Pack charger' }).click();
    await page.getByRole('textbox', { name: 'Notes', exact: true }).fill('Spare by the door');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await phone.getByRole('dialog').getByLabel('Title').fill('Pack both chargers');
    await phone.getByRole('button', { name: 'Save changes' }).click();
    await page.getByRole('button', { name: 'Open Pack both chargers' }).click();
    await expect(page.getByRole('textbox', { name: 'Notes', exact: true })).toHaveValue('Spare by the door');
    await page.getByRole('button', { name: 'Close task details' }).click();

    await phone.evaluate(async () => { await navigator.serviceWorker.ready; });
    await phone.reload();
    await expect.poll(() => phone.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    await expect(phone.locator('.sync-state')).toHaveText('Online');
    await phoneContext.setOffline(true);
    await phone.reload();
    await expect(phone.getByRole('button', { name: 'Open Pack both chargers' })).toBeVisible();
    await addTask(phone, 'Offline note');
    await phone.getByRole('checkbox', { name: 'Complete Pack both chargers' }).click();
    await expect(phone.locator('.sync-state')).toHaveText('Offline · changes queued');
    await expect(page.getByRole('button', { name: 'Open Offline note' })).toHaveCount(0);
    await phoneContext.setOffline(false);
    await expect(page.getByRole('button', { name: 'Open Offline note' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Open Pack both chargers' })).toHaveCount(0);
    await expect(phone.locator('.sync-state')).toHaveText('Online');
    await phone.getByLabel('Open more views', { exact: true }).click();
    await phone.getByRole('navigation', { name: 'More views', exact: true }).getByRole('link', { name: 'Settings', exact: true }).click();
    await phone.getByRole('button', { name: 'Clear local data' }).click();
    await phone.getByRole('dialog').getByRole('button', { name: 'Clear local data' }).click();
    await expect(phone.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
    await expect(phone.getByRole('checkbox', { name: /trusted device/ })).not.toBeChecked();
  } finally { await phoneContext.close(); }
});
