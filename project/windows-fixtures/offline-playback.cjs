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

async function openLibraryAfterOnboarding(page, { keyboardOnboarding = false } = {}) {
  const library = page.locator('[aria-label="Folder"]');
  const prompt = page.getByTestId('playback-entry-view-prompt');
  const continuePrompt = prompt.getByTestId('playback-entry-view-prompt-next')
    .or(prompt.getByTestId('playback-entry-view-prompt-confirm'));
  const importFolder = page.getByRole('button', { name: 'Import Folder', exact: true }).first();
  const deadline = Date.now() + 30_000;
  let lastTimeout;
  let folderActivated = false;
  let actedOnStep = null;
  let lastAction = null;

  // Electron may rehydrate its preferences after reload and withdraw a prompt
  // mid-animation. Re-evaluate what is actionable instead of waiting for the
  // withdrawn control to come back. Exercise the real Folder control.
  while (Date.now() < deadline) {
    const action = await prompt.isVisible() ? continuePrompt : library;
    try {
      const timeout = Math.min(750, Math.max(1, deadline - Date.now()));
      if (keyboardOnboarding) {
        if (await importFolder.isVisible()) return;
        const step = action === continuePrompt
          ? await prompt.getAttribute("data-onboarding-page", { timeout })
          : null;
        if (action === library) {
          actedOnStep = null;
          if (folderActivated) {
            // Sources onboarding can arrive after the packaged renderer mounts.
            // Keep watching for it without activating a still-opening folder twice.
            await delay(75);
            continue;
          }
        } else if (actedOnStep !== null && step === actedOnStep) {
          await delay(75);
          continue;
        }
        await action.waitFor({ state: "visible", timeout });
        if (!(await action.isEnabled({ timeout }))) {
          await delay(75);
          continue;
        }
        if (action === library) {
          await library.press("Enter", { timeout });
          folderActivated = true;
        } else {
          // The real Sources dialog can be visible while mouse hit testing still
          // targets an overlay. Its enabled native button supports ordinary Enter.
          // Keep at most one activation per phase; never dismiss via private state.
          await continuePrompt.focus({ timeout });
          const focused = await prompt.evaluate(node => {
            const target = document.activeElement;
            const kind = target?.getAttribute('data-testid');
            return node.contains(target) && (kind === 'playback-entry-view-prompt-next'
              || kind === 'playback-entry-view-prompt-confirm');
          }, undefined, { timeout });
          if (!focused) {
            lastAction = { step, result: 'focus-not-confirmed' };
            await delay(75);
            continue;
          }
          await page.keyboard.press('Enter');
          actedOnStep = step;
          lastAction = { step, result: 'enter-sent' };
          folderActivated = false;
        }
      } else {
        await action.click({ timeout });
        if (action === library) return;
      }
    } catch (error) {
      if (error.name !== 'TimeoutError') throw error;
      lastTimeout = error;
    }
  }
  if (keyboardOnboarding) {
    try {
      // A second activation can close the library while it is mounting.
      await importFolder.waitFor({ state: 'visible', timeout: 20_000 });
      return;
    } catch (error) {
      const rendered = await page.evaluate(() => {
        const folder = document.querySelector('[aria-label="Folder"]');
        const phase = document.querySelector('[data-testid="playback-entry-view-prompt"]')?.getAttribute('data-onboarding-page');
        return {
          focused: document.hasFocus(),
          folderPresent: Boolean(folder),
          folderVisible: Boolean(folder?.getClientRects().length),
          modalCount: [...document.querySelectorAll('[role="dialog"]')].filter(node => node.getClientRects().length > 0).length,
          onboardingStep: ['sources', 'library-suite', 'playback-entry-view'].includes(phase) ? phase : null,
        };
      }).catch(() => null);
      console.error('Installed library startup evidence:', JSON.stringify({
        ...rendered,
        folderActivated,
        lastAction,
        lastTimeout: lastTimeout?.name ?? null,
      }));
      throw new Error('The library did not become actionable after keyboard activation', { cause: error });
    }
  }
  throw new Error('Could not open the library after startup onboarding', { cause: lastTimeout });
}

async function exerciseOfflinePlayback(page, version, {
  keyboardOnboarding = false,
  prepareNavigation = page => page.reload({ waitUntil: "domcontentloaded" }),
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
  await prepareNavigation(page);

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

  await openLibraryAfterOnboarding(page, { keyboardOnboarding });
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
  await trackCard.locator('button[data-grid-card-play="play"]').click({ timeout: 20_000 });
  await waitForMedia(() => [...document.querySelectorAll('audio[data-playback-deck]')]
    .some(audio => !audio.paused && audio.currentTime > 0.25 && Number.isFinite(audio.duration)),
  20_000);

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
