const { test, expect } = require('@playwright/test');

// Adresse unique pour éviter de réutiliser une carte existante
function uniqueEmail() {
  return `etu${Date.now()}${Math.floor(Math.random() * 100000)}@test.tn`;
}

test.describe('BuvetteCampus - Tests E2E', () => {

  // =====================================
  // E2E-01 : RECHARGER UNE CARTE
  // =====================================

  test('E2E-01 : recharger une carte de 10 TND', async ({ page }) => {

    await page.goto('/');

    const email = uniqueEmail();

    await page.locator('#email').fill(email);

    await page.locator('#amount').fill('10');

    await page.locator('#topup').click();

    // Vérifier le solde affiché
    await expect(
      page.getByTestId('balance')
    ).toContainText('10');

    // Consulter à nouveau le solde
    await page.locator('#show-balance').click();

    await expect(
      page.getByTestId('balance')
    ).toContainText('10');
  });

  // =====================================
  // E2E-02 : PASSER UNE COMMANDE
  // =====================================

  test('E2E-02 : commander un sandwich', async ({ page }) => {

    await page.goto('/');

    const email = uniqueEmail();

    // Créer et recharger une carte
    await page.locator('#email').fill(email);
    await page.locator('#amount').fill('20');
    await page.locator('#topup').click();

    await expect(
      page.getByTestId('balance')
    ).toContainText('20');

    // Sélectionner un sandwich
    const sandwich = page.locator('#menu li')
      .filter({ hasText: 'Sandwich thon' });

    await expect(sandwich).toBeVisible();

    await sandwich.locator('input').fill('1');

    // Commander
    await page.locator('#order').click();

    // Vérifier le message de confirmation
    await expect(
      page.locator('#message')
    ).toContainText(/commande/i);

    await expect(
      page.locator('#message')
    ).toHaveClass(/ok/);

    // Vérifier le nouveau solde
    await page.locator('#show-balance').click();

    await expect(
      page.getByTestId('balance')
    ).toContainText('16');
  });

  // =====================================
  // E2E-03 : CODE PROMO INVALIDE
  // =====================================

  test('E2E-03 : refuser un code promo incorrect', async ({ page }) => {

    await page.goto('/');

    const email = uniqueEmail();

    // Recharger une carte
    await page.locator('#email').fill(email);
    await page.locator('#amount').fill('20');
    await page.locator('#topup').click();

    await expect(
      page.getByTestId('balance')
    ).toContainText('20');

    // Sélectionner un sandwich
    const sandwich = page.locator('#menu li')
      .filter({ hasText: 'Sandwich thon' });

    await expect(sandwich).toBeVisible();

    await sandwich.locator('input').fill('1');

    // Saisir un code incorrect
    await page.locator('#promo').fill('FAUXCODE');

    // Commander
    await page.locator('#order').click();

    // Vérifier le message d'erreur
    await expect(
      page.locator('#message')
    ).toHaveClass(/error/);

    await expect(
      page.locator('#message')
    ).toContainText(/promo|code/i);

    // Vérifier que la carte n'a pas été débitée
    await page.locator('#show-balance').click();

    await expect(
      page.getByTestId('balance')
    ).toContainText('20');
  });

});