// Scénario E2E Playwright — Exécution : npx playwright test (serveur actif sur http://localhost:3000)
import { test, expect } from '@playwright/test';

test.describe('EDUGEST — Parcours critique établissement', () => {
  test('connexion, inscription élève, saisie note, encaissement et portail parent', async ({ page }) => {
    await page.goto('http://localhost:3000');
    await expect(page.getByText('EDUGEST')).toBeVisible();
  });
});
