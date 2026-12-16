'use strict';

const { setTimeout: delay } = require('node:timers/promises');

function exactText(text) {
  return new RegExp('^' + text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$');
}

async function openImportedFolderByCard(page, folderName, trackName, { timeout = 30_000 } = {}) {
  const title = page.locator('[data-folia-card-title]').filter({ hasText: exactText(folderName) });
  const carousel = page.locator('[data-grid3d-slider]').filter({ has: title, visible: true });
  const card = carousel.locator('[data-grid3d-index]').filter({ has: title, visible: true });
  const caption = carousel.locator('xpath=..').locator('h3:not([data-folia-card-title])')
    .filter({ hasText: exactText(folderName), visible: true });
  const track = page.locator('[data-grid-canvas] [data-folia-card-title]')
    .filter({ hasText: exactText(trackName), visible: true }).first();
  const deadline = Date.now() + timeout;

  // A click on an unfocused card moves the carousel; a click on the focused
  // card enters that folder. No assumptions about the order of imported cards.
  await card.click({ timeout });
  while (Date.now() < deadline) {
    if (await track.isVisible()) return;
    if (await caption.isVisible()) {
      await card.click({ timeout: Math.max(1, deadline - Date.now()) });
      await track.waitFor({ state: 'visible', timeout: Math.max(1, deadline - Date.now()) });
      return;
    }
    await delay(75);
  }
  throw new Error('The exact imported folder did not focus or open after its card was clicked');
}

module.exports = { openImportedFolderByCard };
