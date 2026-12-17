'use strict';

const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');

const trackName = 'Folia Offline Qualification';
const folderName = 'Folia QA Music';
const cueThree = 2.6;
const duration = 16;

// Generate a bundled-free deterministic mono PCM WAV, long enough to seek beyond all three cues.
function generateWave() {
  const rate = 22050;
  const bytes = rate * duration * 2;
  const wave = Buffer.alloc(44 + bytes);
  wave.write('RIFF'); wave.writeUInt32LE(36 + bytes, 4); wave.write('WAVEfmt ', 8);
  wave.writeUInt32LE(16, 16); wave.writeUInt16LE(1, 20); wave.writeUInt16LE(1, 22);
  wave.writeUInt32LE(rate, 24); wave.writeUInt32LE(rate * 2, 28);
  wave.writeUInt16LE(2, 32); wave.writeUInt16LE(16, 34);
  wave.write('data', 36); wave.writeUInt32LE(bytes, 40);
  for (let i = 0; i < bytes / 2; i++) {
    wave.writeInt16LE(Math.round(Math.sin(2 * Math.PI * 261.63 * i / rate) * 1600), 44 + i * 2);
  }
  return wave.toString('base64');
}

async function openLibraryAfterOnboarding(page) {
  const library = page.locator('[aria-label="Folder"]');
  const prompt = page.getByTestId('playback-entry-view-prompt');
  const continuePrompt = prompt.getByTestId('playback-entry-view-prompt-next')
    .or(prompt.getByTestId('playback-entry-view-prompt-confirm'));
  const notes = page.getByRole('dialog', { name: /^(?:Version updates|What's New|版本更新)$/i });
  const closeNotes = notes.getByRole('button', { name: /^(?:Close|關閉)$/i }).filter({ visible: true }).first();
  const deadline = Date.now() + 30_000;
  let lastTimeout;

  // Electron may rehydrate its preferences after reload and withdraw a prompt
  // mid-animation. Re-evaluate what is actionable instead of waiting for the
  // withdrawn control to come back. Only a real click on Folder can succeed.
  while (Date.now() < deadline) {
    const action = await notes.isVisible() ? closeNotes : await prompt.isVisible() ? continuePrompt : library;
    try {
      const remaining = Math.min(4_000, Math.max(1, deadline - Date.now()));
      if (action === closeNotes) {
        await closeNotes.click({ timeout: remaining });
      } else if (action === continuePrompt) {
        // The setup dialog supports keyboard activation; no forced clicks,
        // fixed coordinates, fixture-store writes or disabling animation.
        const ready = continuePrompt.filter({ visible: true }).first();
        await ready.waitFor({ state: 'visible', timeout: remaining });
        await ready.press('Enter', { timeout: remaining });
      } else {
        await library.click({ timeout: remaining });
        return;
      }
    } catch (error) {
      if (error.name !== 'TimeoutError') throw error;
      lastTimeout = error;
    }
  }
  // Preserve Playwright's last actionability reason (hidden/disabled/stability/interception).
  // Also sample the live element, without focusing it or dispatching an artificial action.
  const target = await page.evaluate(() => {
    const element = document.querySelector('[aria-label="Folder"]');
    const context = {
      language: document.documentElement.lang,
      setupPage: document.querySelector('[data-onboarding-page]')?.getAttribute('data-onboarding-page') ?? null,
      visibleDialogs: [...document.querySelectorAll('[role="dialog"]')].filter(node => node.getClientRects().length)
        .map(node => node.getAttribute('data-testid') ?? node.getAttribute('aria-labelledby') ?? '<unnamed>').slice(0, 8),
    };
    if (!element) return { ...context, target: null };
    const box = element.getBoundingClientRect();
    const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    const describe = node => node && ({
      tag: node.tagName,
      role: node.getAttribute('role'),
      marker: node.getAttribute('data-home-group') ?? node.getAttribute('data-bravais-tab'),
      inert: Boolean(node.closest('[inert]')),
    });
    return {
      ...context,
      bounds: [box.x, box.y, box.width, box.height].map(Math.round),
      disabled: element.matches(':disabled') || element.getAttribute('aria-disabled') === 'true',
      pointerEvents: getComputedStyle(element).pointerEvents,
      target: describe(element),
      hit: describe(hit),
      hitInsideTarget: Boolean(hit && element.contains(hit)),
    };
  }).catch(() => null);
  console.error('Folder actionability:', JSON.stringify(target));
  throw new Error(`Could not open the library after startup onboarding: ${lastTimeout?.message ?? 'no action completion'}`, { cause: lastTimeout });
}

async function exerciseOfflinePlayback(page, version, {
  waitForMedia = (predicate, timeout) => page.waitForFunction(predicate, undefined, { timeout }),
} = {}) {
  // This is a disposable profile. Select a stable UI and decoder without testing preferences here.
  await page.evaluate(version => {
    const preferences = {
      folia_app_language: 'en',
      folia_last_seen_guide_version: version,
      folia_last_seen_ponder_onboarding_version: version,
      library_suite_prompt_seen: 'true',
      playback_entry_view_chosen: 'true',
      playback_entry_view: 'player',
      library_suite: 'grid',
      folia_hifi_enabled: 'false',
    };
    for (const [key, value] of Object.entries(preferences)) localStorage.setItem(key, value);
  }, version);
  await page.reload({ waitUntil: 'domcontentloaded' });

  // Replace only Chromium's native directory picker; the genuine FileSystemDirectoryHandle
  // points at an origin-private test directory and works with normal library persistence.
  await page.evaluate(async ({ wave, trackName, folderName }) => {
    const root = await navigator.storage.getDirectory();
    const fixture = await root.getDirectoryHandle(folderName, { create: true });
    const entries = [
      ['wav', Uint8Array.from(atob(wave), char => char.charCodeAt(0))],
      ['lrc', '[00:00.00]Qualification lyric one\n[00:01.20]Qualification lyric two\n[00:02.60]Qualification lyric three\n[00:10.00]Qualification lyric four\n'],
    ];
    for (const [suffix, value] of entries) {
      const file = await fixture.getFileHandle(trackName + '.' + suffix, { create: true });
      const writable = await file.createWritable();
      await writable.write(value);
      await writable.close();
    }
    window.showDirectoryPicker = async () => fixture;
  }, { wave: generateWave(), trackName, folderName });

  await openLibraryAfterOnboarding(page);
  await page.getByRole('button', { name: 'Import Folder', exact: true }).first().click({ timeout: 20_000 });
  // A folder appearing on the carousel proves import created a group, not that
  // the detail view opened. Use its real keyboard activation and assert the
  // visible track row, not the first matching node in the transition tree.
  const cardTitle = page.locator('[data-folia-card-title]').filter({ hasText: folderName });
  const slider = page.locator('[data-grid3d-slider]').filter({ has: cardTitle, visible: true });
  const track = page.getByText(trackName, { exact: true }).filter({ visible: true }).first();
  try {
    await slider.waitFor({ timeout: 30_000 });
    console.log('PASS local library displays the imported folder');
    await slider.press('Enter', { timeout: 5_000 });
    await track.waitFor({ timeout: 20_000 });
    console.log('PASS local folder view displays the imported track');
  } catch (error) {
    console.error('Folder navigation state:', {
      folderSliders: await slider.count(),
      trackNodes: await page.getByText(trackName, { exact: true }).count(),
      visibleTrackNodes: await track.count(),
      visibleDialogs: await page.getByRole('dialog').count(),
      visibleLocalActions: await page.locator('[data-ponder="local-folder-actions"]').filter({ visible: true }).count(),
    });
    throw error;
  }
  // Desktop also exposes a Play button in the click-through title bar.
  // Target the imported track's own control, not a global accessible name.
  const trackTitle = page.locator('[data-folia-card-title]').filter({ hasText: trackName });
  const trackCard = page.locator('[data-grid-canvas] [data-folia-morph-frame]')
    .filter({ has: trackTitle, visible: true });
  // Record only fixture interaction and numeric media state. Never print paths or URL contents.
  // A successful automation click alone does not establish that a deck received or decoded a source.
  const probe = await page.evaluateHandle(() => {
    const events = [];
    const kinds = ['loadstart', 'loadedmetadata', 'canplay', 'play', 'playing', 'waiting', 'stalled', 'pause', 'error'];
    const snapshot = audio => ({
      deck: audio.getAttribute('data-playback-deck'),
      sourceType: /^(blob|file|https?|folia-mod|folia-local):/.exec(audio.currentSrc || audio.getAttribute('src') || '')?.[1] ?? null,
      paused: audio.paused, time: audio.currentTime, duration: Number.isFinite(audio.duration) ? audio.duration : null,
      ready: audio.readyState, network: audio.networkState, error: audio.error?.code ?? null,
    });
    const click = event => {
      if (event.target instanceof Element && event.target.closest('button[data-grid-card-play]')) {
        if (events.length < 30) events.push({ type: 'card-click', trusted: event.isTrusted });
      }
    };
    const media = event => {
      const audio = event.target;
      if (events.length < 30 && audio instanceof HTMLAudioElement && audio.hasAttribute('data-playback-deck')) {
        events.push({ type: event.type, ...snapshot(audio) });
      }
    };
    document.addEventListener('click', click, true);
    for (const type of kinds) document.addEventListener(type, media, true);
    return {
      report: () => ({ events, decks: Array.from(document.querySelectorAll('audio[data-playback-deck]'), snapshot) }),
      stop: () => {
        document.removeEventListener('click', click, true);
        for (const type of kinds) document.removeEventListener(type, media, true);
      },
    };
  });
  try {
    await trackCard.locator('button[data-grid-card-play="play"]').click({ timeout: 20_000 });
    await waitForMedia(() => [...document.querySelectorAll('audio[data-playback-deck]')]
      .some(audio => !audio.paused && audio.currentTime > 0.25 && Number.isFinite(audio.duration)),
    20_000);
  } catch (error) {
    const evidence = await probe.evaluate(state => state.report()).catch(() => null);
    console.error('Initial local playback diagnostics:', JSON.stringify(evidence));
    throw error;
  } finally {
    await probe.evaluate(state => state.stop()).catch(() => {});
    await probe.dispose().catch(() => {});
  }

  const seek = page.locator('[data-folium-part="progress.track"] input[type=range]').filter({ visible: true }).first();
  await seek.waitFor({ timeout: 15_000 });
  const box = await seek.boundingBox();
  assert(box && box.width > 0, 'Missing enabled seek control');
  await seek.click({ position: { x: Math.round(box.width * 0.34), y: Math.round(box.height / 2) } });
  await waitForMedia(() => [...document.querySelectorAll('audio[data-playback-deck]')]
    .some(audio => !audio.paused && audio.currentTime >= 4 && audio.currentTime < 10),
  5_000);
  await page.locator(`[data-overlap-fit-line="${cueThree}"]`).first().waitFor({ timeout: 4_000 });

  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('Space');
  await waitForMedia(() => [...document.querySelectorAll('audio[data-playback-deck]')]
    .some(audio => audio.paused && audio.currentTime >= 4),
  4_000);
  const clock = () => page.evaluate(() => [...document.querySelectorAll('audio[data-playback-deck]')]
    .find(audio => audio.paused && audio.currentTime >= 4)?.currentTime ?? null);
  const before = await clock();
  await delay(350);
  const after = await clock();
  assert(before !== null && after !== null && Math.abs(after - before) <= 0.05, 'Playback clock advanced after pause');
}

module.exports = { exerciseOfflinePlayback, openLibraryAfterOnboarding };
