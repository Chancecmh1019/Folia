'use strict';

const { setTimeout: delay } = require('node:timers/promises');

const importLabel = 'Import Folder';
const traceKey = '__foliaQualificationImportTrace';

// Run in the disposable installed renderer; do not trust geometry alone. A
// real overlay, a clipped button or a disabled state means nothing is clicked.
function readImportTarget({ label }) {
  const describe = node => node instanceof Element
    ? { tag: node.tagName, role: node.getAttribute('role'), testId: node.getAttribute('data-testid') }
    : null;
  const visible = node => Boolean(node?.isConnected && node.getClientRects().length
    && getComputedStyle(node).visibility === 'visible' && getComputedStyle(node).display !== 'none');
  const exact = node => node instanceof Element && node.tagName === 'BUTTON'
    && (node.getAttribute('aria-label') ?? node.textContent?.trim()) === label;
  const buttons = [...document.querySelectorAll('button')].filter(node => exact(node) && visible(node));
  const enabled = buttons.filter(button => !button.matches(':disabled, [aria-disabled="true"]'));
  const targets = enabled.map(button => {
    const rect = button.getBoundingClientRect();
    const point = { x: Math.round(rect.x + rect.width / 2), y: Math.round(rect.y + rect.height / 2) };
    const inViewport = rect.width > 0 && rect.height > 0 && point.x >= 0 && point.y >= 0
      && point.x < innerWidth && point.y < innerHeight;
    const hit = inViewport ? document.elementFromPoint(point.x, point.y) : null;
    return { ...point, inViewport, hasHit: !!hit && (hit === button || button.contains(hit)), hit: describe(hit) };
  });
  const ready = targets.filter(target => target.hasHit);
  return {
    focus: document.hasFocus(), visibility: document.visibilityState, buttons: buttons.length, enabled: enabled.length,
    blockers: targets.filter(target => !target.hasHit).slice(0, 3).map(({ inViewport, hit }) => ({ inViewport, hit })),
    point: ready.length === 1 ? { x: ready[0].x, y: ready[0].y } : null,
    hitTargets: ready.length,
  };
}

async function pressInstalledImportButton(page, { timeout = 12_000, interval = 75, verifyPicker, log = console.log } = {}) {
  if (typeof verifyPicker !== 'function') throw new TypeError('A picker evidence reader is required');
  await page.evaluate(({ label, key }) => {
    const events = [];
    const handler = event => {
      if (events.length >= 12) return;
      const button = event.target instanceof Element ? event.target.closest('button') : null;
      const intended = !!button && (button.getAttribute('aria-label') ?? button.textContent?.trim()) === label;
      events.push({ type: event.type, trusted: event.isTrusted, intended });
    };
    for (const type of ['pointerdown', 'pointerup', 'click']) window.addEventListener(type, handler, true);
    window[key] = { events, stop: () => {
      for (const type of ['pointerdown', 'pointerup', 'click']) window.removeEventListener(type, handler, true);
    } };
  }, { label: importLabel, key: traceKey });

  let observed;
  let point;
  let clicked = false;
  let pickerReached = false;
  let evidence = {};
  const deadline = Date.now() + timeout;
  try {
    while (Date.now() < deadline) {
      observed = await page.evaluate(readImportTarget, { label: importLabel });
      const next = observed.point;
      if (next && point && next.x === point.x && next.y === point.y) break;
      point = next;
      await delay(interval);
    }
    if (!point || !observed?.point || Date.now() >= deadline) {
      throw new Error('Installed Import Folder did not have one stable, unobstructed target');
    }
    await page.mouse.click(point.x, point.y);
    clicked = true;
    do {
      pickerReached = await verifyPicker();
      if (pickerReached) break;
      await delay(interval);
    } while (Date.now() < deadline);
    if (!pickerReached) throw new Error('Installed Import Folder did not invoke the fixture picker');
  } finally {
    const events = await page.evaluate(key => {
      const trace = window[key];
      trace?.stop();
      delete window[key];
      return trace?.events ?? [];
    }, traceKey).catch(() => []);
    evidence = { observed, clicked, pickerReached, events };
    log('Windows installed Import Folder evidence:', JSON.stringify(evidence));
  }
  if (!evidence.events.some(event => event.type === 'click' && event.trusted && event.intended)) {
    throw new Error('Import Folder picker was not reached by a trusted click on the intended button');
  }
  return evidence;
}

module.exports = { readImportTarget, pressInstalledImportButton };
