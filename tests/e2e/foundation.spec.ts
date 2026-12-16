import { expect, test, type Page } from '@playwright/test';

async function finishOnboarding(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Kezdjük' }).click();
  // Edge-ben van mappaválasztó; a natív ablakot a teszt nem kezeli, ezért kihagyja.
  const skip = page.getByRole('button', { name: /Most kihagyom|Rendben/ });
  await skip.click();
  await expect(page.getByRole('heading', { name: 'Ma', level: 1 })).toBeVisible();
}

test('első indítás, navigáció és mentésjelző', async ({ page }) => {
  await finishOnboarding(page);
  await expect(page.getByRole('link', { name: /Mentés:/ })).toBeVisible();
  for (const name of ['Napló', 'Teendők', 'Elemzés', 'Beállítások']) {
    await page.getByRole('navigation', { name: 'Fő navigáció' }).getByRole('link', { name }).click();
    await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
  }
  await page.getByRole('link', { name: /Mentések/ }).click();
  await expect(page.getByRole('heading', { name: 'Mentések', level: 1 })).toBeVisible();
});

test('a dátumváltó jövőbe nem enged, billentyűvel is működik', async ({ page }) => {
  await finishOnboarding(page);
  const next = page.getByRole('button', { name: /Következő nap/ });
  await expect(next).toBeDisabled();
  await page.keyboard.press('ArrowLeft');
  await expect(next).toBeEnabled();
  await page.keyboard.press('t');
  await expect(next).toBeDisabled();
});

test('a módosítás azonnal tartós: újratöltés után is megvan', async ({ page }) => {
  await finishOnboarding(page);
  await page.goto('/#/beallitasok');
  await page.getByRole('radio', { name: 'Sötét' }).click();
  // Az élő lekérdezés csak a lezárt (commitolt) tranzakció után frissül.
  await expect(page.getByRole('radio', { name: 'Sötét' })).toHaveAttribute('aria-checked', 'true');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByRole('radio', { name: 'Sötét' })).toHaveAttribute('aria-checked', 'true');
});

test('sérült fájl importja nem módosít semmit, és érthető hibát ad', async ({ page }) => {
  await finishOnboarding(page);
  await page.goto('/#/beallitasok/mentesek');
  await page.locator('input[type=file]').setInputFiles({
    name: 'serult.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"format":"szokaskoveto-backup","schemaVersion":99}'),
  });
  await expect(page.getByRole('alert')).toContainText('újabb appverzióval');
  await expect(page.getByRole('alert')).toContainText('Semmi nem változott');
});

test('export → import körkörösen, pillanatképpel', async ({ page }) => {
  await finishOnboarding(page);
  await page.goto('/#/beallitasok/mentesek');
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: /Teljes export/ }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^szokaskoveto-export-\d{4}-\d{2}-\d{2}\.json$/);
  const path = await download.path();
  await page.locator('input[type=file]').setInputFiles(path);
  await expect(page.getByText('Összesen')).toBeVisible();
  await page.getByRole('button', { name: 'Csere' }).click();
  await expect(page.getByText(/Az adatok visszaállítva/)).toBeVisible();
  await expect(page.getByText('Import előtt').first()).toBeVisible();
});
