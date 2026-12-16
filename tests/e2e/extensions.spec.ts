import { expect, test } from '@playwright/test';
import { finishOnboarding } from './util';

test('kihagyás oka egy koppintással, szabadnap, energiamérés', async ({ page }) => {
  await finishOnboarding(page);
  await page.goto('/#/szokas/uj');
  await page.getByLabel('Név').fill('Nyújtás');
  await page.getByRole('button', { name: 'Felvétel' }).click();

  // Kihagyás oka: ⋯ → egy koppintás.
  await page.getByRole('button', { name: 'Nyújtás: megjegyzés, pontos érték, részletek' }).click();
  await page.getByRole('button', { name: 'Nem volt időm' }).click();
  await expect(page.getByText('Kihagyva: nem volt időm')).toBeVisible();

  // Energia most.
  await page.getByRole('button', { name: 'Energia most: 2' }).click();
  await expect(page.getByLabel('Mai mérések').getByRole('button')).toHaveCount(1);

  // Szabadnap.
  await page.getByRole('button', { name: 'Szabadnap vagy beteg nap?' }).click();
  await page.getByRole('button', { name: 'Beteg nap' }).click();
  await expect(page.getByText('A sorozatok nem szakadnak meg, és ez a nap kimarad az elemzésből.')).toBeVisible();
  await page.getByRole('button', { name: 'Törlés', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Szabadnap vagy beteg nap?' })).toBeVisible();
});

test('ismétlődő teendő: kész után új példány a Később csoportban; fő feladat kiemelve', async ({ page }) => {
  await finishOnboarding(page);
  await page.goto('/#/teendok');
  await page.getByLabel(/Új teendő/).fill('Heti bevásárlás');
  await page.getByLabel(/Új teendő/).press('Enter');
  await page.getByRole('button', { name: 'Heti bevásárlás: további műveletek' }).click();
  await page.getByRole('radio', { name: 'hetente' }).click();
  await page.getByRole('radio', { name: 'könnyű' }).click();
  await page.getByRole('button', { name: 'Kész', exact: true }).click();
  await expect(page.getByText('↻ hetente')).toBeVisible();
  await page.getByRole('button', { name: 'Heti bevásárlás: fő feladat' }).click();

  await page.goto('/#/');
  await expect(page.getByRole('heading', { name: 'A nap fő feladatai' })).toBeVisible();
  await page.getByRole('button', { name: 'Heti bevásárlás: kész' }).click();
  await expect(page.getByText(/Kész: Heti bevásárlás · következő:/)).toBeVisible();

  await page.goto('/#/teendok');
  await expect(page.getByRole('button', { name: /Heti bevásárlás \(szerkesztés\)/ })).toHaveCount(1);
});
