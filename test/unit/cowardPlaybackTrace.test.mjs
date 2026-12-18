import { spawnSync } from 'node:child_process';
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { strict as assert } from 'node:assert';

const script = new URL('../../project/coward-playback-trace.mjs', import.meta.url).pathname;

function classify(entries) {
  const dir = mkdtempSync(join(tmpdir(), 'folia-har-'));
  try {
    const file = join(dir, 'capture.har');
    writeFileSync(file, JSON.stringify({ log: { entries } }));
    const run = spawnSync(process.execPath, [script, file], { encoding: 'utf8' });
    return { exit: run.status, output: run.stdout, parsed: JSON.parse(run.stdout) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('206 media is a candidate, not verified sound or a matching recording', () => {
  const result = classify([{
    request: { url: 'https://aac.saavncdn.com/example_320.mp4?token=PRIVATE_TOKEN' },
    response: { status: 206, bodySize: 1000, content: { mimeType: 'audio/mp4' } },
  }]);
  assert.equal(result.exit, 0);
  assert.deepEqual(result.parsed.candidateMediaRoutes, ['saavn-media']);
  assert.equal(result.parsed.fullRecordingConfirmed, false);
  assert.equal(result.parsed.soundConfirmed, false);
  assert.doesNotMatch(result.output, /PRIVATE_TOKEN|example_320/);
});

test('metadata alone never proves playback', () => {
  const result = classify([{
    request: { url: 'https://invidious.f5.si/api/v1/videos/Ggaks-34Fuc' },
    response: { status: 200, content: { mimeType: 'application/json' } },
  }]);
  assert.equal(result.exit, 1);
  assert.deepEqual(result.parsed.candidateMediaRoutes, []);
});

test('an unrelated URL cannot be mistaken for an audio provider', () => {
  const result = classify([{
    request: { url: 'https://wrong.invalid/audio/Ggaks-34Fuc' },
    response: { status: 200, content: { mimeType: 'audio/mp4' } },
  }]);
  assert.equal(result.exit, 1);
  assert.equal(result.parsed.evidence.length, 0);
});

test('a failed media response never counts as a playable candidate', () => {
  const result = classify([{
    request: { url: 'https://r1---sn.googlevideo.com/videoplayback?id=Ggaks-34Fuc' },
    response: { status: 403, content: { mimeType: 'text/html' } },
  }]);
  assert.equal(result.exit, 1);
  assert.deepEqual(result.parsed.candidateMediaRoutes, []);
});
