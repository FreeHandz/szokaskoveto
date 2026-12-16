import { expect, test } from '@playwright/test';
import { finishOnboarding } from './util';

const CSV = [
  'Dátum;Alvási pontszám;Alvás időtartama;Nyugalmi pulzus;Lépések;Egyéb',
  '2026. dec. 14.;78;7:10;53;"8 123";x',
  '2026. dec. 15.;81;7h 32m;52;10 004;y',
  'összesen;;;;;',
].join('\r\n');

test('CSV-import: felismert oszlopok, előnézet, kézi érték védelme, előbeállítás', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-16T10:00:00+01:00'));
  await finishOnboarding(page);
  // Kézi érték dec. 15-re: az import alapból nem írja felül.
  await page.goto('/#/naplo/egeszseg/2026-12-15');
  await page.getByLabel(/Nyugalmi pulzus/).fill('50');
  await page.getByLabel(/Nyugalmi pulzus/).blur();

  await page.goto('/#/beallitasok/csv-import');
  await page.getByLabel('CSV-fájl').setInputFiles({ name: 'garmin.csv', mimeType: 'text/csv', buffer: Buffer.from('﻿' + CSV, 'utf8') });
  await expect(page.getByText('garmin.csv: 3 sor.', { exact: false })).toBeVisible();
  await expect(page.getByLabel('Dátum oszlop mezője')).toHaveValue('date');
  await expect(page.getByLabel('Alvás időtartama oszlop mezője')).toHaveValue('sleepMinutes');
  await expect(page.getByLabel('Egyéb oszlop mezője')).toHaveValue('ignore');
  await page.getByLabel('Előbeállítás neve').fill('Garmin heti jelentés');
  await page.getByRole('button', { name: 'Hozzárendelés mentése' }).click();

  await page.getByRole('button', { name: 'Előnézet' }).click();
  await expect(page.getByText(/1 sor kimarad/)).toBeVisible();
  await expect(page.getByText(/1 kézzel bevitt értéket a fájl máshogy tartalmaz/)).toBeVisible();
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(page.getByText(/2 nap, \d+ érték került be\. 1 kézzel bevitt érték változatlan maradt\./)).toBeVisible();

  await page.getByRole('link', { name: 'Egészségadatok megtekintése' }).click();
  await expect(page.getByRole('row', { name: /dec\. 15\..*7:32.*81.*50.*10 004/ })).toBeVisible();
  await expect(page.getByRole('row', { name: /dec\. 14\..*7:10.*78.*53.*8123/ })).toBeVisible();

  // Újra betöltve az előbeállítás magától érvényes.
  await page.goto('/#/beallitasok/csv-import');
  await page.getByLabel('CSV-fájl').setInputFiles({ name: 'garmin.csv', mimeType: 'text/csv', buffer: Buffer.from(CSV, 'utf8') });
  await expect(page.getByText('Előbeállítás betöltve: Garmin heti jelentés')).toBeVisible();
});
