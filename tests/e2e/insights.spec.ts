import { expect, test } from '@playwright/test';
import { finishOnboarding } from './util';

test('elemzés: mintaadat a fejlesztői módban, találatkártya, részletek, eltávolítás', async ({ page }) => {
  await finishOnboarding(page);
  await page.goto('/#/elemzes');
  await expect(page.getByText(/napnyi adatod van\. Megbízható összefüggésekhez kb\. 30–60 nap kell\./)).toBeVisible();
  await expect(page.getByText(/Az együttjárás nem bizonyítja az ok-okozatot/)).toBeVisible();

  await page.goto('/#/beallitasok/elemzes');
  await page.getByRole('checkbox', { name: 'Fejlesztői eszközök megjelenítése' }).click();
  await page.getByRole('button', { name: 'Mintaadat generálása (90 nap)' }).click();
  await expect(page.getByText(/minta rekord létrehozva/)).toBeVisible();

  await page.goto('/#/elemzes');
  const card = page.getByRole('button', { name: /előző nap előfordult: Alkohol \(minta\), az energia átlagosan [\d,]+ ponttal alacsonyabb/ });
  await expect(card).toBeVisible({ timeout: 15000 });
  await card.click();
  await expect(page.getByRole('cell', { name: '1 nappal később' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Hétköznap és hétvége' })).toBeVisible();

  // Szűrés eredményre.
  await page.getByLabel('Eredmény').selectOption({ label: 'Lépések' });
  await expect(card).toHaveCount(0);

  await page.getByRole('tab', { name: 'Trendek' }).click();
  await expect(page.getByText('Pontok: napi érték · vonal: 7 napos mozgóátlag.', { exact: false })).toBeVisible();
  await page.getByRole('tab', { name: 'Napi táblázat' }).click();
  await expect(page.getByRole('columnheader', { name: 'Elvégzett teendők' })).toBeVisible();

  await page.goto('/#/beallitasok/elemzes');
  await page.getByRole('button', { name: /Mintaadat eltávolítása/ }).click();
  await expect(page.getByText(/minta rekord eltávolítva/)).toBeVisible();
  await page.goto('/#/elemzes');
  await expect(page.getByText('Még nincs elég adat az összevetéshez.', { exact: false })).toBeVisible();
});
