'use strict';

const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');
const { openImportedFolderByCard } = require('./open-imported-folder.cjs');
const { pressInstalledImportButton } = require('./import-button.cjs');
const { observeImport } = require('./import-progress.cjs');

const trackName = 'Folia Offline Qualification';
const folderName = 'Folia QA Music';
const cueThree = 2.6;
const defaultDuration = 16;

// Generate a bundled-free deterministic mono PCM WAV, long enough to seek beyond all three cues.
function generateWave(duration) {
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
  if (keyboardOnboarding) {
    const deadline = Date.now() + 60_000;
    let actedOnStep = null;
    let folderActivated = false;
    let evidence = null;
    while (Date.now() < deadline) {
      // Packaged CI found Sources in the live DOM, but Locator polling timed out
      // before sending any key. Read and focus the real controls in one renderer
      // round trip, with ordinary keyboard input and the existing playback gate.
      evidence = await page.evaluate(({ actedOnStep, folderActivated }) => {
        const visible = node => Boolean(node?.isConnected && node.getClientRects().length
          && getComputedStyle(node).visibility === 'visible');
        const prompt = [...document.querySelectorAll('[data-testid="playback-entry-view-prompt"]')].find(visible);
        const step = prompt?.getAttribute('data-onboarding-page') ?? null;
        const buttons = prompt ? [...prompt.querySelectorAll(
          'button[data-testid="playback-entry-view-prompt-next"], button[data-testid="playback-entry-view-prompt-confirm"]',
        )] : [];
        const folder = document.querySelector('[aria-label="Folder"]');
        const ready = !prompt && [...document.querySelectorAll('button')].some(button =>
          visible(button) && !button.disabled
          && (button.getAttribute('aria-label') ?? button.textContent?.trim()) === 'Import Folder');
        const target = prompt ? (step && step !== actedOnStep ? buttons.find(visible) : null)
          : (!folderActivated && !ready && visible(folder) ? folder : null);
        const actionable = Boolean(target && !target.matches(':disabled, [aria-disabled="true"]'));
        if (actionable) target.focus();
        return {
          ready, prompt: Boolean(prompt), step, buttons: buttons.length,
          actionable, prepared: Boolean(actionable && document.activeElement === target),
          focused: document.hasFocus(), folderVisible: visible(folder),
        };
      }, { actedOnStep, folderActivated });
      if (evidence.ready) return;
      if (!evidence.prompt) actedOnStep = null;
      if (evidence.prepared) {
        await page.keyboard.press('Enter');
        if (evidence.prompt) {
          actedOnStep = evidence.step;
          folderActivated = false;
        } else {
          folderActivated = true;
        }
      }
      await delay(75);
    }
    console.error('Installed library startup evidence:', JSON.stringify({ ...evidence, actedOnStep, folderActivated }));
    throw new Error('The library did not become actionable after keyboard activation');
  }

  const library = page.locator('[aria-label="Folder"]');
  const prompt = page.getByTestId('playback-entry-view-prompt');
  const continuePrompt = prompt.getByTestId('playback-entry-view-prompt-next')
    .or(prompt.getByTestId('playback-entry-view-prompt-confirm'));
  const deadline = Date.now() + 30_000;
  let lastTimeout;
  while (Date.now() < deadline) {
    const action = await prompt.isVisible() ? continuePrompt : library;
    try {
      const timeout = Math.min(750, Math.max(1, deadline - Date.now()));
      await action.click({ timeout });
      if (action === library) return;
    } catch (error) {
      if (error.name !== 'TimeoutError') throw error;
      lastTimeout = error;
    }
  }
  throw new Error('Could not open the library after startup onboarding', { cause: lastTimeout });
}

async function openImportedFolderWithKeyboard(page, { timeout = 30_000 } = {}) {
  const deadline = Date.now() + timeout;
  let activated = false;
  let moved = false;
  let evidence;
  do {
    // The synthetic import creates two cards: All Songs is initially focused,
    // and the imported folder is adjacent. Identify the actual folder first,
    // verify the focused heading, then send one ordinary navigation key.
    evidence = await page.evaluate(({ folderName, trackName, activated, moved }) => {
      const visible = node => Boolean(node?.isConnected && node.getClientRects().length
        && getComputedStyle(node).visibility === 'visible');
      const titleOf = node => node.textContent?.trim() ?? '';
      const matches = [...document.querySelectorAll('[data-grid3d-slider]')].filter(slider =>
        visible(slider) && [...slider.querySelectorAll('[data-folia-card-title]')].some(title => visible(title) && titleOf(title) === folderName),
      );
      const slider = matches.length === 1 ? matches[0] : null;
      const names = slider ? [...slider.querySelectorAll('[data-folia-card-title]')].filter(visible).map(titleOf) : [];
      const focused = slider ? [...(slider.parentElement?.querySelectorAll('h3') ?? [])].filter(title =>
        !slider.contains(title) && visible(title)).map(titleOf) : [];
      const track = [...document.querySelectorAll('[data-grid-canvas] [data-folia-card-title]')]
        .some(title => visible(title) && titleOf(title) === trackName);
      const dialog = [...document.querySelectorAll('[role="dialog"], dialog[open]')].some(visible);
      let key = null;
      if (!activated && !dialog && slider && focused.length === 1) {
        const current = names.indexOf(focused[0]);
        const target = names.indexOf(folderName);
        if (focused[0] === folderName) key = 'Enter';
        else if (!moved && current >= 0 && Math.abs(target - current) === 1) key = target > current ? 'ArrowRight' : 'ArrowLeft';
        if (key) slider.focus();
      }
      return { track, dialog, matchingSliders: matches.length, documentFocused: document.hasFocus(),
        cardCount: names.length, focused: focused[0] === folderName ? 'imported-folder' : focused.length === 1 ? 'another-card' : 'unknown',
        prepared: Boolean(key && document.activeElement === slider), key };
    }, { folderName, trackName, activated, moved });
    if (activated && evidence.track && !evidence.dialog) return;
    if (evidence.prepared && evidence.key) {
      await page.keyboard.press(evidence.key);
      if (evidence.key === 'Enter') {
        console.log('PASS activated the verified imported folder card');
        activated = true;
      } else {
        console.log('PASS moved from the current card toward the imported folder');
        moved = true;
      }
    }
    await delay(75);
  } while (Date.now() < deadline);
  throw new Error(`Imported folder did not open in the installed library: ${JSON.stringify({ ...evidence, activated, moved })}`);
}

async function readMediaFixtureState(page) {
  return page.evaluate(() => ({
    visibility: document.visibilityState,
    focus: document.hasFocus(),
    decks: [...document.querySelectorAll('audio[data-playback-deck]')].slice(0, 4).map(audio => ({
      paused: audio.paused,
      time: Number.isFinite(audio.currentTime) ? Number(audio.currentTime.toFixed(3)) : null,
      duration: Number.isFinite(audio.duration) ? Number(audio.duration.toFixed(3)) : null,
      ready: audio.readyState,
      network: audio.networkState,
      error: audio.error?.code ?? null,
      ended: audio.ended,
      sourceKind: /^(blob:|file:|https?:|data:)/.exec(audio.currentSrc)?.[0] ?? null,
    })),
    input: window.__foliaOfflineFixtureEvents?.slice(-16) ?? [],
  }));
}

async function beginMediaFixtureTrace(page) {
  await page.evaluate(() => {
    const events = [];
    window.__foliaOfflineFixtureEvents = events;
    const record = event => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const kind = target.matches('audio[data-playback-deck]') ? 'deck'
        : target.closest('button[data-grid-card-play="play"]') ? 'play'
        : target.closest('[data-folium-part="progress.track"]') ? 'seek'
        : event.type === 'keydown' && event.code === 'Space' ? 'space'
        : null;
      if (kind === null) return;
      events.push({ type: event.type, kind, trusted: event.isTrusted });
      if (events.length > 16) events.shift();
    };
    for (const type of ['click', 'keydown', 'play', 'playing', 'pause', 'seeked', 'error']) {
      document.addEventListener(type, record, true);
    }
  });
}

// Diagnostic only: compare the same renderer/audio stack after an assertion
// has failed. A progressing control can never satisfy the app acceptance.
async function diagnoseControlAudio(page, timeoutMs = 8_000) {
  return page.evaluate(async ({ wave, timeoutMs }) => {
    for (const deck of document.querySelectorAll('audio[data-playback-deck]')) deck.pause();
    const url = URL.createObjectURL(new Blob(
      [Uint8Array.from(atob(wave), ch => ch.charCodeAt(0))], { type: 'audio/wav' },
    ));
    const audio = document.createElement('audio');
    const events = [];
    const started = performance.now();
    let playError = null;
    let playResolved = false;
    for (const type of ['play', 'playing', 'timeupdate', 'error', 'ended']) {
      audio.addEventListener(type, () => {
        if (events.length < 20) events.push(type);
      });
    }
    audio.src = url;
    document.body.append(audio);
    try {
      audio.play().then(() => { playResolved = true; }).catch(error => { playError = error.name; });
      while (performance.now() - started < timeoutMs && audio.currentTime < 0.25
        && !playError && !audio.error) await new Promise(resolve => setTimeout(resolve, 100));
      return { advanced: audio.currentTime >= 0.25, currentTime: audio.currentTime,
        ready: audio.readyState, network: audio.networkState, mediaError: audio.error?.code ?? null,
        playResolved, playError, events };
    } finally {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      audio.remove();
      URL.revokeObjectURL(url);
    }
  }, { wave: generateWave(4), timeoutMs });
}

async function exerciseOfflinePlayback(page, version, {
  keyboardOnboarding = false,
  traceMedia = false,
  hostedMediaStartup = false,
  prepareNavigation = async page => {
    await page.reload({ waitUntil: "domcontentloaded" });
    return page;
  },
  waitForMedia,
} = {}) {
  // Keep the production player untouched. Concurrent hosted Windows showed
  // trusted playing events and a decoded clock only after a 20 s test deadline.
  // Preserve the same acceptance predicate, but give that runner enough time
  // and enough media to observe the next seek without racing the end.
  const fixtureDuration = hostedMediaStartup ? 60 : defaultDuration;
  // This is a disposable profile. Select a stable UI and decoder without testing preferences here.
  const preferences = await page.evaluate(version => {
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
    return preferences;
  }, version);
  page = await prepareNavigation(page);
  waitForMedia ??= (predicate, timeout) => page.waitForFunction(predicate, undefined, { timeout });
  const restored = await page.evaluate(keys => Object.fromEntries(
    keys.map(key => [key, localStorage.getItem(key)]),
  ), Object.keys(preferences));
  assert.deepEqual(restored, preferences, "Disposable playback preferences did not survive navigation");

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
    window.__foliaQualificationPickerCalls = 0;
    window.showDirectoryPicker = async () => {
      window.__foliaQualificationPickerCalls++;
      return fixture;
    };
  }, { wave: generateWave(fixtureDuration), trackName, folderName });

  await openLibraryAfterOnboarding(page, { keyboardOnboarding });
  const importTrace = traceMedia ? observeImport(page) : null;
  const importAndOpen = async () => {
    if (keyboardOnboarding) {
      await pressInstalledImportButton(page, {
        verifyPicker: () => page.evaluate(() => window.__foliaQualificationPickerCalls === 1),
      });
    } else {
      await page.getByRole('button', { name: 'Import Folder', exact: true }).first().click({ timeout: 20_000 });
    }
    // A folder appearing on the carousel proves import created a group, not that
    // the detail view opened. Activate the exact folder card through normal UI
    // input and require its visible track before proceeding to playback.
    if (keyboardOnboarding) {
      if (importTrace) {
        // Start the navigation deadline after the independent import phase.
        // The native runner takes >30 s wall-clock to reach the finished phase.
        const deadline = Date.now() + 60_000;
        while (!importTrace.phases.some(phase => phase.phase === 'finished' &&
          phase.count === 1 && phase.total === 1)) {
          if (Date.now() >= deadline || importTrace.phases.some(phase => phase.phase.endsWith('-error'))) {
            throw new Error('Expected exactly one persisted track before navigating the installed library');
          }
          await delay(100);
        }
      }
      await openImportedFolderByCard(page, folderName, trackName);
      console.log('PASS local folder view displays the imported track');
    } else {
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
    }
  };
  try {
    await importAndOpen();
  } finally {
    if (importTrace) {
      importTrace.stop();
      console.log('Installed local import stages:', JSON.stringify(importTrace.phases));
    }
  }
  // Desktop also exposes a Play button in the click-through title bar.
  // Target the imported track's own control, not a global accessible name.
  const trackTitle = page.locator('[data-folia-card-title]').filter({ hasText: trackName });
  const trackCard = page.locator('[data-grid-canvas] [data-folia-morph-frame]')
    .filter({ has: trackTitle, visible: true });
  if (traceMedia) await beginMediaFixtureTrace(page);
  const verifyStep = async (label, action) => {
    try {
      await action();
      if (traceMedia) console.log(`PASS installed playback checkpoint: ${label}`);
    } catch (error) {
      if (!traceMedia) throw error;
      const state = await readMediaFixtureState(page).catch(() => ({ readable: false }));
      let control;
      if (label === 'start imported audio') {
        try {
          control = await diagnoseControlAudio(page);
          console.log('Independent renderer control WAV:', JSON.stringify(control));
        } catch (diagnosticError) {
          console.error('Independent renderer control could not be observed:', diagnosticError.name);
        }
      }
      const failure = new Error(`Installed playback checkpoint failed: ${label}; ${JSON.stringify(state)}; ${error.message}`,
        { cause: error });
      const stalledDeck = state.decks?.some(deck => !deck.paused && deck.ready === 4 &&
        deck.error === null && deck.time < 0.1 && deck.sourceKind === 'blob:');
      if (stalledDeck && control?.advanced === false && control.ready === 4 && control.playResolved &&
        control.mediaError === null && !control.playError && control.events.includes('playing')) {
        failure.qualificationCode = 'FOLIA_BOTH_AUDIO_CLOCKS_STALLED';
      }
      throw failure;
    }
  };
  await verifyStep('start imported audio', async () => {
    await trackCard.locator('button[data-grid-card-play="play"]').click({ timeout: 20_000 });
    await waitForMedia(() => [...document.querySelectorAll('audio[data-playback-deck]')]
      .some(audio => !audio.paused && audio.currentTime > 0.25 && Number.isFinite(audio.duration)),
    hostedMediaStartup ? 65_000 : 20_000);
  });

  await verifyStep('seek imported audio', async () => {
    const seek = page.locator('[data-folium-part="progress.track"] input[type=range]').filter({ visible: true }).first();
    await seek.waitFor({ timeout: 15_000 });
    const box = await seek.boundingBox();
    assert(box && box.width > 0, 'Missing enabled seek control');
    await seek.click({ position: { x: Math.round(box.width * (defaultDuration * 0.34 / fixtureDuration)), y: Math.round(box.height / 2) } });
    await waitForMedia(() => [...document.querySelectorAll('audio[data-playback-deck]')]
      .some(audio => !audio.paused && audio.currentTime >= 4 && audio.currentTime < 10),
    5_000);
  });
  await verifyStep('activate the expected lyric', () =>
    page.locator(`[data-overlap-fit-line="${cueThree}"]`).first().waitFor({ timeout: 4_000 }));

  await verifyStep('pause and stop the playback clock', async () => {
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
  });
}

module.exports = { diagnoseControlAudio, exerciseOfflinePlayback, openLibraryAfterOnboarding, openImportedFolderWithKeyboard };
