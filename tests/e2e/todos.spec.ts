import { expect, test, type Page } from '@playwright/test';
import { finishOnboarding } from './util';

async function addTodo(page: Page, title: string) {
  await page.getByLabel('Új teendő', { exact: true }).fill(title);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: `${title} (szerkesztés)` })).toBeVisible();
}

const group = (page: Page, name: string) => page.getByRole('region', { name, exact: true });

test.describe('teendők', () => {
  test('N billentyű, felvétel Enterrel, kipipálás visszavonással, Kész csoport', async ({ page }) => {
    await finishOnboarding(page);
    await page.keyboard.press('n');
    await expect(page.getByLabel('Új teendő', { exact: true })).toBeFocused();
    await addTodo(page, 'Számla befizetése');
    await addTodo(page, 'Bevásárlás');
    // Az újabb felül van.
    await expect(group(page, 'Ma').getByRole('listitem').first()).toContainText('Bevásárlás');

    await page.getByRole('button', { name: 'Számla befizetése: kész' }).click();
    await expect(page.getByText('Kész: Számla befizetése')).toBeVisible();
    await expect(page.getByRole('button', { name: /Kész \(1\) · ma 1/ })).toBeVisible();
    await page.getByRole('button', { name: 'Visszavonás' }).click();
    await expect(page.getByRole('button', { name: /Kész \(0\)/ })).toBeVisible();
    await expect(group(page, 'Ma').getByText('Számla befizetése')).toBeVisible();

    await page.getByRole('button', { name: 'Számla befizetése: kész' }).click();
    await page.getByRole('button', { name: /Kész \(1\)/ }).click();
    await expect(group(page, 'Kész').getByRole('button', { name: /Számla befizetése: kész, visszanyitás/ })).toBeVisible();

    await page.reload();
    await expect(page.getByRole('button', { name: /Kész \(1\) · ma 1/ })).toBeVisible();
  });

  test('helyben szerkesztés, határidő, csillag, törlés a Kukába', async ({ page }) => {
    await finishOnboarding(page);
    await page.goto('/#/teendok');
    await addTodo(page, 'Zongorahangoló');
    await page.getByRole('button', { name: 'Zongorahangoló (szerkesztés)' }).click();
    await page.getByLabel('Teendő címe').fill('Zongorahangolót hívni');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: 'Zongorahangolót hívni (szerkesztés)' })).toBeVisible();

    await page.getByRole('button', { name: 'Zongorahangolót hívni: fő feladat' }).click();
    await expect(page.getByRole('button', { name: 'Zongorahangolót hívni: fő feladat' })).toHaveAttribute('aria-pressed', 'true');

    await page.getByRole('button', { name: 'Zongorahangolót hívni: további műveletek' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Holnap' }).click();
    await dialog.getByRole('button', { name: 'Áthelyezés: Később' }).click();
    await expect(group(page, 'Később').getByText('holnap')).toBeVisible();

    // A lejárt határidő pirossal, és a Ma csoportba kerül.
    await page.getByRole('button', { name: 'Zongorahangolót hívni: további műveletek' }).click();
    await dialog.getByLabel('Határidő').fill('2020-01-01');
    // A feladat átkerül a Ma csoportba; a menü ilyenkor bezárul.
    if (await dialog.isVisible()) await page.keyboard.press('Escape');
    await expect(group(page, 'Ma').locator('.todo-due.due-overdue')).toBeVisible();

    await page.getByRole('button', { name: 'Zongorahangolót hívni: további műveletek' }).click();
    await dialog.getByRole('button', { name: 'Törlés (Kukába)' }).click();
    await expect(page.getByText('Kukába téve: Zongorahangolót hívni')).toBeVisible();
    await page.goto('/#/beallitasok/kuka');
    await expect(page.getByText('Zongorahangolót hívni', { exact: true })).toBeVisible();
  });

  test('húzás a Ma csoportból a Később csoportba', async ({ page }) => {
    await finishOnboarding(page);
    await page.goto('/#/teendok');
    await addTodo(page, 'Első');
    await addTodo(page, 'Második');
    const handle = await page.getByRole('button', { name: 'Második: húzás' }).boundingBox();
    const target = await group(page, 'Később').boundingBox();
    await page.mouse.move(handle!.x + handle!.width / 2, handle!.y + handle!.height / 2);
    await page.mouse.down();
    await page.mouse.move(target!.x + 200, target!.y + target!.height - 10, { steps: 8 });
    await page.mouse.up();
    await expect(page.getByText('Áthelyezve: Később')).toBeVisible();
    await expect(group(page, 'Később').getByText('Második')).toBeVisible();
    await expect(group(page, 'Ma').getByText('Második')).toHaveCount(0);
  });

  test('Ma képernyő kártyája: mai teendők, kipipálás és felvétel', async ({ page }) => {
    await finishOnboarding(page);
    const card = page.getByRole('region', { name: 'Mai teendők' });
    await expect(card.getByText('Nincs mai teendő.')).toBeVisible();
    await card.getByLabel('Új mai teendő').fill('Posta');
    await page.keyboard.press('Enter');
    await card.getByRole('button', { name: 'Posta: kész' }).click();
    await expect(card.getByText('ma kész: 1')).toBeVisible();
    await expect(card.getByText('Nincs mai teendő.')).toBeVisible();
  });
});
