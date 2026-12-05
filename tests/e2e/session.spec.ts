import { expect, test } from '@playwright/test';

function isLocalUrl(url: string): boolean {
  if (url.startsWith('data:') || url.startsWith('blob:') || url.startsWith('about:')) {
    return true;
  }
  try {
    const parsed = new URL(url);
    return (
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === 'localhost' ||
      parsed.hostname === '[::1]'
    );
  } catch {
    return false;
  }
}

test('full session with 2 teams (human + AI), projector sync, and zero external requests', async ({
  context,
}) => {
  const externalRequests: string[] = [];

  const page = await context.newPage();
  page.on('request', (req) => {
    const url = req.url();
    if (!isLocalUrl(url)) {
      externalRequests.push(url);
    }
  });

  // Start clean on Setup
  await page.goto('/');
  await page.evaluate(() => window.localStorage.clear());
  await page.reload();

  await expect(page.getByTestId('setup-screen')).toBeVisible();
  await expect(page.getByTestId('financial-disclaimer')).toContainText('not financial');

  // Configure 2 teams: Team Human (human market) and Team Bot (AI market), T = 2 days
  await page.getByTestId('team-name-input-0').fill('Team Human');
  await page.getByTestId('team-mode-human-0').click();

  await page.getByTestId('team-name-input-1').fill('Team Bot');
  await page.getByTestId('team-mode-ai-1').click();

  await page.getByTestId('days-per-round-slider').fill('2');

  // Generate generic synthetic market samples (no hardcoded company presets on initial load)
  await page.getByTestId('load-generic-synthetic-button').click();

  // Open second tab for Projector View (/screen) and verify live BroadcastChannel sync
  const projectorPage = await context.newPage();
  projectorPage.on('request', (req) => {
    const url = req.url();
    if (!isLocalUrl(url)) {
      externalRequests.push(url);
    }
  });
  await projectorPage.goto('/screen');
  await expect(projectorPage.getByTestId('projector-route')).toBeVisible();
  await expect(projectorPage.getByTestId('financial-disclaimer')).toContainText('not financial');

  // Start game -> Intro slide 1 -> Intro slide 2 -> Round 1
  await page.getByTestId('start-game-button').click();
  await expect(page.getByTestId('intro-title-screen')).toBeVisible();
  await expect(projectorPage.getByTestId('intro-title-screen')).toBeVisible();

  await page.getByTestId('intro-next-button').click();
  await expect(page.getByTestId('intro-setup-screen')).toBeVisible();

  await page.getByTestId('start-round1-button').click();
  await expect(page.getByTestId('day-screen')).toBeVisible();
  await expect(projectorPage.getByTestId('day-screen')).toBeVisible();

  // Round 1 (2 days x 2 teams)
  for (let day = 1; day <= 2; day += 1) {
    // Team Human turn
    await expect(page.getByTestId('active-team-name')).toHaveText('Team Human');
    await page.getByTestId('chip-zone-bull').click();
    await page.getByTestId('lock-in-button').click();

    // Test Undo on day 1 market move
    if (day === 1) {
      await page.getByTestId('market-up-button').click();
      await expect(page.getByTestId('result-strip')).toBeVisible();
      await page.getByTestId('undo-button').click();
      await expect(page.getByTestId('market-down-button')).toBeVisible();
    }

    await page.getByTestId('market-down-button').click();
    await expect(page.getByTestId('result-strip')).toBeVisible();
    await page.getByTestId('next-turn-button').click();

    // Team Bot turn (AI market moves automatically after ~1s)
    await expect(page.getByTestId('active-team-name')).toHaveText('Team Bot');
    await page.getByTestId('chip-zone-bear').click();
    await page.getByTestId('lock-in-button').click();
    await expect(page.getByTestId('result-strip')).toBeVisible({ timeout: 5000 });
    await page.getByTestId('next-turn-button').click();
  }

  // Round 1 Summary Scoreboard
  await expect(page.getByTestId('round-summary-screen')).toBeVisible();
  await expect(page.getByTestId('scoreboard-table')).toBeVisible();
  await page.getByTestId('round-summary-next-button').click();

  // Round 2: Diversify (2 days x 2 teams)
  for (let day = 1; day <= 2; day += 1) {
    // Team Human: split 5 Bull, 5 Bear via keyboard shortcuts
    await expect(page.getByTestId('active-team-name')).toHaveText('Team Human');
    for (let i = 0; i < 5; i += 1) await page.keyboard.press('1');
    for (let i = 0; i < 5; i += 1) await page.keyboard.press('2');
    await page.getByTestId('lock-in-button').click();
    await page.getByTestId('market-up-button').click();
    await expect(page.getByTestId('round2-drawn-chip')).toBeVisible();
    await expect(page.getByTestId('drawn-chip-highlight')).toBeVisible({ timeout: 3000 });
    await expect(page.getByTestId('round2-drawn-chip')).toContainText('Today you followed:');
    await page.getByTestId('next-turn-button').click();

    // Team Bot: split 4 Bull, 3 Bear, 3 Trend
    await expect(page.getByTestId('active-team-name')).toHaveText('Team Bot');
    for (let i = 0; i < 4; i += 1) await page.keyboard.press('1');
    for (let i = 0; i < 3; i += 1) await page.keyboard.press('2');
    for (let i = 0; i < 3; i += 1) await page.keyboard.press('3');
    await page.getByTestId('lock-in-button').click();
    await expect(page.getByTestId('round2-drawn-chip')).toBeVisible({ timeout: 5000 });
    await page.getByTestId('next-turn-button').click();
  }

  // Round 2 Summary -> Round 3 (Hedge)
  await expect(page.getByTestId('round-summary-screen')).toBeVisible();
  await page.getByTestId('round-summary-next-button').click();

  await expect(page.getByTestId('hedge-screen')).toBeVisible();
  for (let day = 1; day <= 2; day += 1) {
    await page.getByTestId(day === 1 ? 'market-down-button' : 'market-up-button').click();
    await page.getByTestId('hedge-next-button').click();
  }

  // Round 3 Summary -> Real Market
  await expect(page.getByTestId('round-summary-screen')).toBeVisible();
  await expect(page.getByTestId('scoreboard-row-algorithm')).toBeVisible();
  await page.getByTestId('round-summary-next-button').click();

  // Real Market screen: verify prominent share name on both console & projector, slow step, instant jump, and summary table
  await expect(page.getByTestId('real-market-screen')).toBeVisible();
  await expect(page.getByTestId('real-market-share-name')).toContainText('Rising Market');
  await expect(projectorPage.getByTestId('real-market-share-name')).toContainText('Rising Market');
  await page.getByTestId('real-market-step-button').click();
  await page.getByTestId('real-market-instant-button').click();
  await page.getByTestId('real-market-summary-toggle').click();
  await expect(page.getByTestId('real-market-summary-table')).toBeVisible();
  await page.getByTestId('real-market-next-button').click();

  // Debrief: reveal all 4 questions
  await expect(page.getByTestId('debrief-screen')).toBeVisible();
  for (let q = 1; q <= 4; q += 1) {
    await expect(page.getByTestId(`debrief-card-q${q}`)).toBeVisible();
    await page.getByTestId('debrief-reveal-button').click();
    await expect(page.getByTestId('debrief-answer')).toBeVisible();
    await page.getByTestId('debrief-next-button').click();
  }

  // End screen + verify projector synced all the way to End screen!
  await expect(page.getByTestId('end-screen')).toBeVisible();
  await expect(projectorPage.getByTestId('end-screen')).toBeVisible();
  await expect(page.getByTestId('export-json-button')).toBeVisible();
  await expect(page.getByTestId('export-csv-button')).toBeVisible();

  // Privacy requirement (§12): zero requests outside localhost
  expect(externalRequests).toEqual([]);
});
