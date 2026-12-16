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

test('semleges szokás: nincs cél, nem számít a „kész” arányba', async ({ page }) => {
  await finishOnboarding(page);
  await page.goto('/#/szokas/uj');
  await page.getByLabel('Név').fill('Kávé');
  await page.getByRole('radio', { name: 'Semleges' }).click();
  await page.getByRole('button', { name: 'Felvétel' }).click();
  await expect(page.getByText('Koppints, ha megtörtént')).toBeVisible();
  const before = await page.getByText(/\d+ \/ \d+ kész/).first().textContent();
  await page.getByRole('button', { name: 'Kávé: nem történt meg' }).click();
  await expect(page.getByText(/^Megtörtént( · \d\d:\d\d)?$/)).toBeVisible();
  await expect(page.getByText(/\d+ \/ \d+ kész/).first()).toHaveText(before!);
});

test('szinkron beállítása: hibás adatokra érthető hibaüzenet, semmi nem indul', async ({ page }) => {
  await finishOnboarding(page);
  await page.goto('/#/beallitasok/szinkron');
  await page.getByRole('radio', { name: 'GitHub-tároló' }).click();
  await page.getByLabel('Tároló').fill('rossz formátum');
  await page.getByRole('button', { name: 'Mentés és szinkron' }).click();
  await expect(page.getByText(/felhasználó\/tároló/).last()).toBeVisible();
  await page.getByLabel('Tároló').fill('valaki/adatok');
  await page.getByRole('button', { name: 'Mentés és szinkron' }).click();
  await expect(page.getByText('Add meg a GitHub-tokent.')).toBeVisible();
});

test('szinkron: alapból Google-fiók, bejelentkező gombbal', async ({ page }) => {
  await finishOnboarding(page);
  await page.goto('/#/beallitasok/szinkron');
  await expect(page.getByRole('radio', { name: 'Google-fiók' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('button', { name: 'Bejelentkezés Google-lel' })).toBeEnabled();
  await expect(page.getByLabel('Tároló')).toHaveCount(0);
});

test.describe('iPhone Safariban', () => {
  test.use({
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
    viewport: { width: 390, height: 844 },
  });
  test('telepítési útmutató a Beállításokban, elrejthető', async ({ page }) => {
    await finishOnboarding(page);
    await page.goto('/#/beallitasok');
    const hint = page.getByRole('region', { name: 'Telepítés iPhone-ra' });
    await expect(hint.getByText('Hozzáadás a Főképernyőhöz')).toBeVisible();
    await hint.getByRole('button', { name: 'Elrejtés' }).click();
    await expect(hint).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Beállítások' })).toBeVisible();
    await expect(hint).toHaveCount(0);
  });
});

test('heti N-szer: bármelyik szám 1 és 7 között kiválasztható', async ({ page }) => {
  await finishOnboarding(page);
  await page.goto('/#/szokas/uj');
  await page.getByLabel('Név').fill('Úszás');
  await page.getByRole('radio', { name: 'Heti N-szer' }).click();
  await page.getByRole('radio', { name: 'Hetente 4×' }).click();
  await expect(page.getByRole('radio', { name: 'Hetente 4×' })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('button', { name: 'Felvétel' }).click();
  await expect(page.getByText('0 / 4 ezen a héten')).toBeVisible();
});

test('a kerülendő szokások külön fülön vannak, a Ma képernyő a jókkal indul', async ({ page }) => {
  await finishOnboarding(page);
  for (const [name, avoid] of [['Futás', false], ['Cigi', true]] as const) {
    await page.goto('/#/szokas/uj');
    await page.getByLabel('Név').fill(name);
    if (avoid) await page.getByRole('radio', { name: 'Kerülendő' }).click();
    await page.getByRole('button', { name: 'Felvétel' }).click();
    await expect(page.getByRole('heading', { name: 'Ma', exact: true })).toBeVisible();
  }
  await page.goto('/#/');
  await expect(page.getByRole('tab', { name: 'Szokások' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Futás', { exact: true })).toBeVisible();
  await expect(page.getByText('Cigi', { exact: true })).toHaveCount(0);
  await page.getByRole('tab', { name: 'Kerülendő' }).click();
  await expect(page.getByText('Cigi', { exact: true })).toBeVisible();
  await expect(page.getByText('Futás', { exact: true })).toHaveCount(0);
});

test('étkezés: értékelés egy koppintással, automatikus időpont, címke; nasiból több', async ({ page }) => {
  await finishOnboarding(page);
  await page.getByRole('button', { name: 'Ebéd: nincs megadva' }).click();
  await page.getByRole('radio', { name: 'Jó' }).click();
  await page.getByRole('button', { name: 'Fehérjedús' }).click();
  await expect(page.getByRole('button', { name: 'Fehérjedús' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Kész' }).click();
  await expect(page.getByRole('button', { name: /^Ebéd: jó · \d\d:\d\d$/ })).toBeVisible();
  for (const r of ['Gyenge', 'Közepes']) {
    await page.getByRole('button', { name: /^Nasi:/ }).click();
    await page.getByRole('radio', { name: r }).click();
    await page.getByRole('button', { name: 'Kész' }).click();
  }
  await expect(page.getByRole('button', { name: 'Nasi: 2 alkalom; új hozzáadása' })).toBeVisible();
  await page.getByRole('button', { name: 'Reggeli: nincs megadva' }).click();
  await page.getByRole('radio', { name: 'Kimaradt' }).click();
  await expect(page.getByRole('button', { name: 'Reggeli: kimaradt' })).toBeVisible();
});

test('étkezés: saját címke felvétele, használata és eltávolítása', async ({ page }) => {
  await finishOnboarding(page);
  await page.getByRole('button', { name: 'Vacsora: nincs megadva' }).click();
  await page.getByRole('radio', { name: 'Közepes' }).click();
  await page.getByRole('textbox', { name: 'Saját címke hozzáadása' }).fill('Laktózos');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Laktózos' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Kész' }).click();
  // Új nasinál is ott van a saját címke.
  await page.getByRole('button', { name: /^Nasi:/ }).click();
  await page.getByRole('radio', { name: 'Jó' }).click();
  await expect(page.getByRole('button', { name: 'Laktózos' })).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: 'Saját címkék szerkesztése' }).click();
  await page.getByRole('button', { name: 'Laktózos címke eltávolítása' }).click();
  await expect(page.getByRole('button', { name: /Laktózos/ })).toHaveCount(0);
});

test('események: külön fül a Naplóban, kiegészítés a korábbi nevekből', async ({ page }) => {
  await finishOnboarding(page);
  await page.getByRole('link', { name: 'Napló' }).click();
  await page.getByRole('tab', { name: 'Események' }).click();
  const input = page.getByRole('combobox', { name: 'Mi volt?' });
  await input.fill('Koncert');
  await page.getByLabel('Időpont').fill('2000');
  await page.getByRole('button', { name: 'Hozzáadás' }).click();
  await expect(page.getByRole('button', { name: 'Koncert törlése' })).toBeVisible();
  // Előző napra egy másik, aztán a kiegészítés felajánlja a korábbit.
  await page.getByRole('button', { name: 'Előző nap (←)' }).click();
  await input.fill('ko');
  await expect(page.getByRole('option', { name: /Koncert/ })).toBeVisible();
  await page.getByRole('option', { name: /Koncert/ }).click();
  await expect(input).toHaveValue('Koncert');
  await page.getByRole('button', { name: 'Hozzáadás' }).click();
  await expect(page.getByText('2× · utoljára')).toBeVisible();
  // Gyakori események gyors választóként, ha üres a mező.
  await expect(page.getByRole('button', { name: 'Koncert', exact: true })).toBeVisible();
});
