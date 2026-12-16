'use strict';

const { setTimeout: delay } = require('node:timers/promises');

async function openImportedFolderByCard(page, folderName, trackName, { timeout = 45_000 } = {}) {
  const deadline = Date.now() + timeout;
  let centered = false;
  let opened = false;
  let evidence;
  do {
    // Keep target identification and hit testing in one renderer evaluation.
    // The packaged Windows renderer has timed out in Locator polling even
    // when controls were present; do not force or synthesize a DOM click.
    evidence = await page.evaluate(({ folderName, trackName, centered, opened }) => {
      const visible = el => Boolean(el?.getClientRects().length &&
        getComputedStyle(el).visibility === 'visible');
      const label = el => el?.textContent?.trim() ?? '';
      const sliders = [...document.querySelectorAll('[data-grid3d-slider]')].filter(visible);
      const cards = sliders.flatMap(slider => [...slider.querySelectorAll('[data-grid3d-index]')].filter(visible));
      const matches = cards.filter(card => label(card.querySelector('[data-folia-card-title]')) === folderName);
      const target = matches.length === 1 ? matches[0] : null;
      const slider = target?.closest('[data-grid3d-slider]');
      const focused = slider && [...slider.parentElement.querySelectorAll('h3')].some(el =>
        !slider.contains(el) && visible(el) && label(el) === folderName);
      const track = [...document.querySelectorAll('[data-grid-canvas] [data-folia-card-title]')]
        .some(el => visible(el) && label(el) === trackName);
      const blockers = [...document.querySelectorAll('[role="dialog"], dialog[open]')].filter(visible).length;
      const cardRect = target?.getBoundingClientRect();
      const viewport = slider?.getBoundingClientRect();
      let point = null;
      if (!opened && !blockers && cardRect && viewport && (!centered || focused)) {
        const left = Math.max(0, cardRect.left, viewport.left);
        const right = Math.min(innerWidth, cardRect.right, viewport.right);
        const top = Math.max(0, cardRect.top, viewport.top);
        const bottom = Math.min(innerHeight, cardRect.bottom, viewport.bottom);
        if (left < right && top < bottom) {
          const x = (left + right) / 2;
          const y = (top + bottom) / 2;
          if (target.contains(document.elementFromPoint(x, y))) point = { x, y };
        }
      }
      return { sliders: sliders.length, cards: cards.length, matches: matches.length,
        focused: Boolean(focused), track, blockers, point };
    }, { folderName, trackName, centered, opened });
    if (opened && evidence.track && !evidence.blockers) return;
    if (evidence.point) {
      await page.mouse.click(evidence.point.x, evidence.point.y);
      if (evidence.focused) opened = true;
      else centered = true;
    }
    await delay(100);
  } while (Date.now() < deadline);
  throw new Error(`Named folder or track not actionable: ${JSON.stringify({ ...evidence, centered, opened })}`);
}

module.exports = { openImportedFolderByCard };
