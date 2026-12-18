#!/usr/bin/env node
/**
 * Read-only, isolated guest playback probe for ytify. Do not save audio.
 * Runs a normal Chromium user click and measures PCM from a local PulseAudio
 * monitor sink. No stream URLs, cookies, or credentials are emitted.
 *
 * Output proves measured audio only, never recording equivalence or reuse rights.
 */
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const TRACK_ID = 'Ggaks-34Fuc';
const WAIT_MS = 33_000;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const safeHost = raw => {
  try { return new URL(raw).hostname; } catch { return null; }
};
const classification = raw => {
  const host = safeHost(raw) || '';
  if (host === 'fast-saavn-nine.vercel.app') return 'saavn-resolver';
  if (host === 'aac.saavncdn.com' || host.endsWith('.saavncdn.com')) return 'saavn-media';
  if (host === 'googlevideo.com' || host.endsWith('.googlevideo.com')) return 'youtube-media';
  if (/^invidious\./iu.test(host) || /chocolatemoo53\.com$/iu.test(host) || host === 'inv.nadeko.net') return 'invidious';
  return null;
};

function startMonitor() {
  const p = spawn('ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-nostdin',
    '-f', 'pulse', '-i', 'folia_probe.monitor',
    '-ac', '1', '-ar', '8000', '-f', 'f32le', 'pipe:1',
  ], { stdio: ['ignore', 'pipe', 'pipe'] });
  let tail = Buffer.alloc(0);
  let power = 0, count = 0;
  const rmsBySecond = [];
  let error = '';
  p.stderr.on('data', b => { error = (error + String(b)).slice(0, 300); });
  p.stdout.on('data', chunk => {
    const all = Buffer.concat([tail, chunk]);
    const aligned = all.length - (all.length % 4);
    for (let i = 0; i < aligned; i += 4) {
      const value = all.readFloatLE(i);
      if (Number.isFinite(value)) power += value * value;
      count += 1;
      if (count === 8000) {
        rmsBySecond.push(Math.sqrt(power / count));
        count = 0;
        power = 0;
      }
    }
    tail = all.subarray(aligned);
  });
  const recent = (seconds = 5) => rmsBySecond.slice(-seconds).map(x => Number(x.toFixed(6)));
  const audible = values => values.filter(x => x > 0.0005).length >= 2;
  const stop = () => p.kill('SIGTERM');
  return { p, recent, audible, stop, get error() { return error; }, get seconds() { return rmsBySecond.length; } };
}

const routes = new Map();
let selected = false, browser, context;
let stage = 'initialize';
let result = {
  recordingId: TRACK_ID,
  browserUsed: 'Chromium headed on isolated Linux virtual display',
  selectedExactResult: false,
  decodedSpeakerAudioAfter30s: false,
  decodedSpeakerAudioNearEnd: false,
  fullSongRecordingIdentityByListeningConfirmed: false,
  inFoliaPlaybackConfirmed: false,
};
const monitor = startMonitor();

try {
  browser = await chromium.launch({
    headless: false,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  context = await browser.newContext({ viewport: { width: 1366, height: 780 }, locale: 'en-US' });
  const page = await context.newPage();
  await page.addInitScript(() => {
    const Original = window.Audio;
    window.__foliaAudioInstances = [];
    function TrackedAudio(...args) {
      const el = new Original(...args);
      window.__foliaAudioInstances.push(el);
      return el;
    }
    TrackedAudio.prototype = Original.prototype;
    Object.setPrototypeOf(TrackedAudio, Original);
    window.Audio = TrackedAudio;
  });
  page.on('response', response => {
    const kind = classification(response.url());
    if (!kind) return;
    const key = kind + ':' + response.status();
    routes.set(key, (routes.get(key) || 0) + 1);
  });
  stage = 'visit';
  await page.goto('https://ytify.pp.ua/?q=PENTAGON%20Coward&f=song', {
    waitUntil: 'domcontentloaded', timeout: 35_000,
  });
  const item = page.locator('a.streamItem[href*="' + TRACK_ID + '"]').first();
  if (!(await item.isVisible().catch(() => false))) {
    stage = 'search';
    const search = page.locator('input.superInput').first();
    await search.fill('PENTAGON Coward');
    await search.press('Enter');
    await page.locator('select.searchFilters').selectOption('song').catch(() => {});
  }
  await item.waitFor({ state: 'visible', timeout: 35_000 });
  stage = 'select-exact-result';
  await item.click();
  selected = true;
  result.selectedExactResult = true;

  const state = () => page.evaluate(() => {
    const a = window.__foliaAudioInstances?.at(-1) || document.querySelector('audio');
    return a ? {
      paused: a.paused,
      ended: a.ended,
      currentTime: Number(a.currentTime?.toFixed(2)),
      duration: Number(a.duration?.toFixed(2)),
      readyState: a.readyState,
      errorCode: a.error?.code || null,
      host: (() => { try { return new URL(a.currentSrc || a.src).hostname; } catch { return null; } })(),
    } : null;
  });

  stage = 'start-playback';
  await page.waitForFunction(() => {
    const a = window.__foliaAudioInstances?.at(-1) || document.querySelector('audio');
    return Boolean(a && !a.paused && a.currentTime > 1);
  }, undefined, { timeout: 35_000 });
  result.initial = await state();
  stage = 'normal-play-for-over-30-seconds';
  await sleep(WAIT_MS);
  result.afterThirtySeconds = await state();
  result.speakerRmsAfterThirtySeconds = monitor.recent(5);
  result.decodedSpeakerAudioAfter30s = monitor.audible(result.speakerRmsAfterThirtySeconds);
  result.clockPassedThirtySeconds = result.afterThirtySeconds?.currentTime >= 30;

  stage = 'pause';
  await page.locator('#playButton').first().click({ timeout: 6000 });
  const paused = await state();
  await sleep(2000);
  const stillPaused = await state();
  result.pauseHeld = paused?.paused && stillPaused?.paused &&
    Math.abs(stillPaused.currentTime - paused.currentTime) < 0.6;

  stage = 'resume';
  await page.locator('#playButton').first().click({ timeout: 6000 });
  await sleep(2500);
  const resumed = await state();
  result.resumeAdvanced = resumed?.currentTime > stillPaused?.currentTime + 1;

  stage = 'seek-near-end';
  await page.evaluate(() => {
    const a = window.__foliaAudioInstances?.at(-1) || document.querySelector('audio');
    if (!a) throw new Error('No audio node for seek');
    a.currentTime = 185;
  });
  await sleep(8_000);
  result.nearEnd = await state();
  result.speakerRmsNearEnd = monitor.recent(5);
  result.decodedSpeakerAudioNearEnd = monitor.audible(result.speakerRmsNearEnd);
  result.seekReachedNearEnd = result.nearEnd?.currentTime >= 185;
  result.audioMediaHost = result.nearEnd?.host || result.afterThirtySeconds?.host || null;
} catch (err) {
  result.failedAt = stage;
  result.error = String(err?.message || err).split('\n')[0].slice(0, 220);
} finally {
  result.monitorSeconds = monitor.seconds;
  result.monitorError = monitor.error || null;
  result.providerResponses = [...routes].map(([key, count]) => {
    const [route, code] = key.split(':');
    return { route, status: Number(code), count };
  });
  result.pcmPlaybackChecksPassed = Boolean(
    selected && result.clockPassedThirtySeconds && result.decodedSpeakerAudioAfter30s &&
    result.pauseHeld && result.resumeAdvanced &&
    result.seekReachedNearEnd && result.decodedSpeakerAudioNearEnd
  );
  console.log(JSON.stringify(result, null, 2));
  monitor.stop();
  await context?.close().catch(() => {});
  await browser?.close().catch(() => {});
}
process.exitCode = result.pcmPlaybackChecksPassed ? 0 : 1;
