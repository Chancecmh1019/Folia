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
  const deadline = Date.now() + 30_000;
  let lastTimeout;

  // Electron may rehydrate its preferences after reload and withdraw a prompt
  // mid-animation. Re-evaluate what is actionable instead of waiting for the
  // withdrawn control to come back. Only a real click on Folder can succeed.
  while (Date.now() < deadline) {
    const action = await prompt.isVisible() ? continuePrompt : library;
    try {
      const timeout = Math.min(750, Math.max(1, deadline - Date.now()));
      if (keyboardOnboarding && action === continuePrompt) {
        // This is the same native button activation as a click. It doesn't
        // depend on pointer hit-testing while the onboarding panel animates.
        await action.waitFor({ state: 'visible', timeout });
        if (await action.isEnabled({ timeout })) await action.press('Enter', { timeout });
        else await delay(100);
      } else if (keyboardOnboarding && action === library) {
        const folderButton = page.getByRole('button', { name: 'Folder', exact: true });
        await folderButton.waitFor({ state: 'visible', timeout });
        if (await folderButton.isEnabled({ timeout })) {
          await folderButton.press('Enter', { timeout });
          break;
        }
        await delay(100);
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
    // Do not toggle Folder a second time while the library is mounting.
    await page.getByRole('button', { name: 'Import Folder', exact: true }).first().waitFor({
      state: 'visible', timeout: 20_000,
    });
    return;
  }
  throw new Error('Could not open the library after startup onboarding', { cause: lastTimeout });
}

async function exerciseOfflinePlayback(page, version, options) {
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

  await openLibraryAfterOnboarding(page, options);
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
  await page.waitForFunction(() => [...document.querySelectorAll('audio[data-playback-deck]')]
    .some(audio => !audio.paused && audio.currentTime > 0.25 && Number.isFinite(audio.duration)),
  undefined, { timeout: 20_000 });

  const seek = page.locator('[data-folium-part="progress.track"] input[type=range]').filter({ visible: true }).first();
  await seek.waitFor({ timeout: 15_000 });
  const box = await seek.boundingBox();
  assert(box && box.width > 0, 'Missing enabled seek control');
  await seek.click({ position: { x: Math.round(box.width * 0.34), y: Math.round(box.height / 2) } });
  await page.waitForFunction(() => [...document.querySelectorAll('audio[data-playback-deck]')]
    .some(audio => !audio.paused && audio.currentTime >= 4 && audio.currentTime < 10),
  undefined, { timeout: 5_000 });
  await page.locator(`[data-overlap-fit-line="${cueThree}"]`).first().waitFor({ timeout: 4_000 });

  await page.evaluate(() => document.activeElement?.blur());
  let shortcutFailure;
  const intelQualification = options?.keyboardOnboarding === true;
  try {
    await page.keyboard.press('Space');
    await page.waitForFunction(intel => [...document.querySelectorAll('audio[data-playback-deck]')]
      .some(audio => audio.paused && audio.currentTime >= 4 && (!intel || !audio.ended)),
    intelQualification, { timeout: 4_000 });
  } catch (error) {
    if (!intelQualification || error.name !== 'TimeoutError') throw error;
    shortcutFailure = error;
    // Keep the shortcut failure visible. Separately exercise the same track's
    // accessible Pause button; never count reaching end of track as a pause.
    const deckState = await page.evaluate(() => [...document.querySelectorAll('audio[data-playback-deck]')]
      .map(({ paused, ended, currentTime }) => ({ paused, ended, currentTime })));
    console.log('Intel Space qualification timed out; audio deck state:', JSON.stringify(deckState));
    const pause = trackCard.locator('button[data-grid-card-play="playing"]');
    try {
      await pause.waitFor({ timeout: 10_000 });
      await pause.press('Enter', { timeout: 10_000 });
      await page.waitForFunction(() => [...document.querySelectorAll('audio[data-playback-deck]')]
        .some(audio => audio.paused && !audio.ended && audio.currentTime >= 4),
      undefined, { timeout: 10_000 });
    } catch (buttonError) {
      throw new AggregateError([shortcutFailure, buttonError], 'Intel Space and track Pause checks did not both pass');
    }
  }
  const clock = () => page.evaluate(() => [...document.querySelectorAll('audio[data-playback-deck]')]
    .find(audio => audio.paused && audio.currentTime >= 4)?.currentTime ?? null);
  const before = await clock();
  await delay(350);
  const after = await clock();
  assert(before !== null && after !== null && Math.abs(after - before) <= 0.05, 'Playback clock advanced after pause');
  if (shortcutFailure) {
    console.log('PASS Intel track Pause button stops the playback clock');
    throw new Error('The Pause button worked, but Intel Space shortcut qualification did not pass', { cause: shortcutFailure });
  }
}

module.exports = { exerciseOfflinePlayback, openLibraryAfterOnboarding };
