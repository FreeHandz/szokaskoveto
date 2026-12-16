import { expect, type Page } from '@playwright/test';

/** Első indítás végigjárása; `habits` esetén a javaslatok közül ezeket veszi fel. */
export async function finishOnboarding(page: Page, habits: string[] = []) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Kezdjük' }).click();
  // Edge-ben van mappaválasztó; a natív ablakot a teszt nem kezeli, ezért kihagyja.
  await page.getByRole('button', { name: /Most kihagyom|Rendben/ }).click();
  if (habits.length) {
    for (const h of habits) await page.getByRole('button', { name: new RegExp(h) }).click();
    await page.getByRole('button', { name: /Felvétel és tovább/ }).click();
  } else {
    await page.getByRole('button', { name: 'Most nem, majd később' }).click();
  }
  await page.getByRole('button', { name: 'Kezdés', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Ma', level: 1 })).toBeVisible();
}
