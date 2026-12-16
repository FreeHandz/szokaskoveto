import { expect, test } from '@playwright/test';
import { finishOnboarding } from './util';

test.describe('esti napló és reggeli check-in', () => {
  test('esti napló: azonnali mentés, újratöltés után megvan, Kész bezárja, megjelenik a Napló listában', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-16T21:00:00+01:00'));
    await finishOnboarding(page, ['Víz']);
    // Este 20:00 után a Ma képernyőn ott a kártya.
    await page.getByRole('link', { name: /Esti napló/ }).click();
    await expect(page.getByRole('heading', { name: 'Esti napló' })).toBeVisible();
    await expect(page.getByText('0/6 skála')).toBeVisible();

    await page.getByRole('radio', { name: 'Hangulat: 4' }).click();
    await page.getByRole('radio', { name: /Stressz: 2/ }).click();
    await page.getByRole('button', { name: 'Nagy munkanap' }).click();
    await page.getByPlaceholder('Mi történt ma?').fill('Hosszú próba, utána séta.');
    // Az összegző sávból a hiányzó szokás is beírható.
    await expect(page.getByRole('button', { name: 'Víz: nincs kész' })).toBeVisible();
    await page.getByPlaceholder('Mi történt ma?').blur();

    await page.reload();
    await expect(page.getByRole('radio', { name: 'Hangulat: 4' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByRole('button', { name: 'Nagy munkanap' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByPlaceholder('Mi történt ma?')).toHaveValue('Hosszú próba, utána séta.');
    await expect(page.getByText('2/6 skála')).toBeVisible();

    // Újabb koppintás a kiválasztott értékre törli.
    await page.getByRole('radio', { name: /Stressz: 2/ }).click();
    await expect(page.getByText('1/6 skála')).toBeVisible();

    await page.getByRole('button', { name: 'Kész', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Ma', level: 1 })).toBeVisible();
    await expect(page.getByRole('link', { name: /Esti napló.*1\/6/ })).toBeVisible();

    await page.getByRole('link', { name: 'Napló', exact: true }).click();
    await expect(page.getByText('Hosszú próba, utána séta.')).toBeVisible();
    await page.getByLabel('Keresés a szövegben').fill('nincs ilyen');
    await expect(page.getByText('Nincs a szűrésnek megfelelő bejegyzés.')).toBeVisible();
    await page.getByLabel('Keresés a szövegben').fill('séta');
    await expect(page.getByText('Hosszú próba, utána séta.')).toBeVisible();
    await page.getByRole('tab', { name: 'Trendek' }).click();
    await expect(page.getByRole('heading', { name: /Hangulat.*1 nap/ })).toBeVisible();
  });

  test('esti napló telefonon görgetés nélkül kitölthető 6 skálával', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await finishOnboarding(page);
    await page.keyboard.press('j');
    await expect(page.getByRole('heading', { name: 'Esti napló' })).toBeVisible();
    await expect(page.locator('.scale')).toHaveCount(6);
    const m = await page.evaluate(() => {
      const foot = document.querySelector('.journal-foot')!.getBoundingClientRect();
      const nav = document.querySelector('.nav')!.getBoundingClientRect();
      // A „még nincs külső mentés” sáv a tesztkörnyezetben mindig látszik; beállított mentési mappánál nincs ott.
      const banner = document.querySelector('.banner')?.getBoundingClientRect().height ?? 0;
      return { bottom: foot.bottom - banner, navTop: nav.top };
    });
    expect(m.bottom).toBeLessThanOrEqual(m.navTop);
  });

  test('reggeli check-in: időpontok, Garmin-adat, automatikus szokás', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-16T07:30:00+01:00'));
    await finishOnboarding(page);
    const card = page.getByRole('region', { name: 'Reggeli check-in' });
    await expect(card).toBeVisible();
    await card.getByRole('radio', { name: /Alvás minősége: 4/ }).click();
    await card.getByRole('radio', { name: /Energia ébredéskor: 3/ }).click();
    await card.getByPlaceholder('ÓÓ:PP').first().fill('23.40');
    await card.getByPlaceholder('ÓÓ:PP').nth(1).fill('6:50');
    await card.getByPlaceholder('ÓÓ:PP').nth(1).blur();
    await card.getByRole('button', { name: /Garmin-adatok/ }).click();
    const pulse = card.getByLabel(/Nyugalmi pulzus/);
    await pulse.fill('200');
    await pulse.blur();
    await expect(card.getByRole('alert')).toHaveText('30–120 közötti érték lehet.');
    await pulse.fill('52');
    await card.getByLabel(/Alvás időtartama/).fill('7:20');
    await card.getByLabel(/Alvás időtartama/).blur();
    await expect(card.getByRole('alert')).toHaveCount(0);

    // Automatikus szokás bekapcsolása: alvás legalább 7 óra.
    await page.getByRole('link', { name: 'Beállítások' }).click();
    await page.getByRole('link', { name: /Napló és egészségadatok/ }).click();
    const sleepToggle = page.getByRole('checkbox', { name: /Alvás legalább X óra/ });
    await sleepToggle.click();
    await expect(sleepToggle).toBeChecked();
    await page.getByRole('link', { name: 'Ma', exact: true }).click();
    await expect(page.getByText('Automatikus · 7:20 alvás (cél: 7 ó)')).toBeVisible();
    await expect(page.getByRole('img', { name: 'teljesült' })).toBeVisible();

    await page.reload();
    await expect(card.getByPlaceholder('ÓÓ:PP').first()).toHaveValue('23:40');
    await page.getByRole('link', { name: 'Napló', exact: true }).click();
    await page.getByRole('tab', { name: 'Egészség' }).click();
    await expect(page.getByRole('row', { name: /dec\. 16\..*7:20.*52/ })).toBeVisible();
  });

  test('skála átnevezése figyelmeztetéssel, új címke a naplóból', async ({ page }) => {
    await finishOnboarding(page);
    await page.goto('/#/beallitasok/naplo');
    await expect(page.getByText(/a régi adatok nem lesznek összevethetők/)).toBeVisible();
    await page.getByRole('button', { name: 'Fókusz', exact: true }).click();
    await page.getByLabel('Név').fill('Koncentráció');
    await page.getByRole('button', { name: 'Mentés' }).click();
    await page.goto('/#/naplo/esti');
    await expect(page.getByRole('radiogroup', { name: /Koncentráció/ })).toBeVisible();
    await page.getByRole('button', { name: '+ új címke' }).click();
    await page.getByLabel('Új címke neve').fill('Edzőterem');
    await page.getByRole('button', { name: 'Hozzáadás' }).click();
    await expect(page.getByRole('button', { name: 'Edzőterem' })).toHaveAttribute('aria-pressed', 'true');
  });
});
