import { expect, test } from '@playwright/test';
import { finishOnboarding } from './util';

test('igen/nem szokás: 1 koppintás, és azonnali újratöltés után is megvan', async ({ page }) => {
  await finishOnboarding(page, ['Időben lefekvés']);
  const card = page.getByRole('button', { name: /Időben lefekvés: nincs kész/ });
  const t0 = Date.now();
  await card.click();
  await expect(page.getByRole('button', { name: /Időben lefekvés: kész/ })).toBeVisible();
  expect(Date.now() - t0).toBeLessThan(1000);
  await page.reload();
  await expect(page.getByRole('button', { name: /Időben lefekvés: kész/ })).toHaveAttribute('aria-pressed', 'true');
  // visszavonás az üzenetből
  await page.getByRole('button', { name: /Időben lefekvés: kész/ }).click();
  await expect(page.getByRole('button', { name: /Időben lefekvés: nincs kész/ })).toBeVisible();
  await page.getByRole('button', { name: 'Visszavonás' }).click();
  await expect(page.getByRole('button', { name: /Időben lefekvés: kész/ })).toBeVisible();
});

test('futó stopper újratöltés után a helyes eltelt idővel fut tovább', async ({ page }) => {
  await finishOnboarding(page, ['Zongoragyakorlás']);
  await page.getByRole('button', { name: 'Zongoragyakorlás: stopper indítása' }).click();
  const chip = page.getByRole('button', { name: /Zongoragyakorlás stopper/ });
  await expect(chip).toBeVisible();
  await page.waitForTimeout(2200);
  await page.reload();
  // legalább 2 mp telt el; a fejlécben és a kártyán is látszik
  await expect(chip).toHaveAccessibleName(/stopper: 0:0[2-9]/);
  await chip.click();
  await expect(page.getByText(/Zongoragyakorlás: \+0 perc/)).toBeVisible();
  await expect(chip).toBeHidden();
});

test('mennyiség léptetése, pontos érték, pótlás előző napra', async ({ page }) => {
  await finishOnboarding(page, ['Víz']);
  const plus = page.getByRole('button', { name: 'Víz: +0,25' });
  await plus.click();
  await plus.click();
  await expect(page.getByText('0,5 / 2 l')).toBeVisible();
  await page.getByRole('button', { name: 'Víz: pontos érték megadása' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel(/Mennyiség/).fill('2,25');
  await dialog.getByLabel(/Megjegyzés/).fill('meleg nap');
  await dialog.getByRole('button', { name: 'Mentés' }).click();
  await expect(page.getByText('2,25 / 2 l')).toBeVisible();
  await expect(page.getByText('„meleg nap”')).toBeVisible();

  await page.keyboard.press('ArrowLeft');
  await expect(page.getByText('pótlás')).toBeVisible();
  await expect(page.getByText('0 / 2 l')).toBeVisible();
  await plus.click();
  await page.keyboard.press('t');
  await expect(page.getByText('2,25 / 2 l')).toBeVisible();
});

test('kerülendő szokás: számláló és megtörtént jelölés', async ({ page }) => {
  await finishOnboarding(page, ['Alkohol']);
  await page.getByRole('tab', { name: 'Kerülendő' }).click();
  await expect(page.getByText(/1 napja nem/)).toBeVisible();
  await page.getByRole('button', { name: /Alkohol: nem történt meg/ }).click();
  await expect(page.getByText('Ma megtörtént')).toBeVisible();
});

test('új szokás felvétele űrlappal, részletes nézet, archiválás', async ({ page }) => {
  await finishOnboarding(page);
  await page.getByRole('link', { name: '+ Saját szokás' }).click();
  await page.getByLabel('Név').fill('Meditáció');
  await page.getByRole('radio', { name: 'Idő' }).click();
  await page.getByLabel(/^Cél \(/).fill('15');
  await page.getByRole('radio', { name: 'Heti N-szer' }).click();
  await page.getByRole('button', { name: 'Felvétel' }).click();
  await expect(page.getByText('0 / 15 perc · 0 / 3 a héten')).toBeVisible();

  await page.getByRole('button', { name: /Meditáció: megjegyzés/ }).click();
  await page.getByRole('dialog').getByRole('link', { name: 'Részletek' }).click();
  await expect(page.getByRole('heading', { name: 'Meditáció' })).toBeVisible();
  await expect(page.getByText('Az elmúlt 12 hónap')).toBeVisible();
  await page.getByRole('link', { name: 'Szerkesztés' }).click();
  await page.getByRole('button', { name: 'Archiválás' }).click();
  await expect(page.getByRole('heading', { name: 'Archivált' })).toBeVisible();
});
