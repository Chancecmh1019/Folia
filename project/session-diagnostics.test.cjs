'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createDiagnostics } = require('../sources/ytm/main/sessionDiagnostics.cjs');

test('session reports exclude values, paths, query strings and unrecognized names', () => {
  const report = createDiagnostics(() => 3100);
  report.start(100, '/secret/Google Chrome', 'Chrome/135.0.1.2', [
    { name: 'SID', value: 'secret', expires: 50 }, { name: 'secret', value: 'secret' },
  ]);
  report.observe('https://music.youtube.com/youtubei/v1/browse?secret', {
    headers: new Headers({ 'Set-Cookie': 'SIDCC=secret', 'Sec-Session-Test': 'secret' }), status: 401,
  });
  report.failure('/secret', 'guest');
  const data = report.copy();
  assert.doesNotMatch(JSON.stringify(data), /secret/);
  assert.deepEqual(data.cookies, [{ name: 'SID', expires: 50 }]);
  assert.deepEqual(data.updates, ['SIDCC']);
  assert.equal(data.sessionHeader, true);
  assert.deepEqual(data.firstFailure, { endpoint: 'browse', kind: '401', elapsedMs: 3000 });
  report.reset();
  assert.equal(report.copy().firstFailure, null);
  assert.deepEqual(report.copy().cookies, []);
});

test('history caps events and sanitizes persisted reports on restart', () => {
  const { sessionHistory } = require('../sources/ytm/main/sessionDiagnostics.cjs');
  const store = new Map();
  let time = 0;
  const history = sessionHistory(store, () => time);
  for (let i = 0; i < 120; i++) {
    time += 300001;
    history.add('guest', { endpoint: 'browse', raw: 'private-value' });
  }
  const saved = store.get('ytm-session-events');
  assert.equal(saved.length, 100);
  saved[0].endpoint = 'private-value';
  saved[0].untrusted = 'private-value';
  const restored = sessionHistory(store, () => time);
  assert.equal(restored.needsReauth(), true);
  assert.doesNotMatch(JSON.stringify(restored.snapshot()), /private-value/);
  restored.recovered();
  assert.equal(restored.needsReauth(), false);
  restored.add('logout');
  assert.equal(restored.snapshot().events.length, 100);
});

test('API observations survive restart with explicit unknown browser state and no values', () => {
  const { sessionHistory } = require('../sources/ytm/main/sessionDiagnostics.cjs');
  const store = new Map();
  let time = 101;
  const history = sessionHistory(store, () => time);
  const report = createDiagnostics(() => time, data => history.observe(data));
  report.start(100);
  assert.equal(report.copy().isDbsc, 'unknown');
  assert.equal(report.copy().sessionHeader, 'unknown');
  report.observe('https://music.youtube.com/youtubei/v1/browse?private-path', {
    headers: new Headers({ 'Set-Cookie': 'SIDCC=private-token', 'Sec-Session-Test': 'private-value' }), status: 401,
  });
  report.config(true);
  time += 500;
  const saved = sessionHistory(store, () => time).snapshot();
  assert.equal(saved.browserObservation, 'unknown');
  assert.deepEqual(saved.apiObservation.updates, ['SIDCC']);
  assert.equal(saved.apiObservation.status, 401);
  assert.equal(saved.apiObservation.isDbsc, true);
  assert.equal(saved.apiObservation.sessionHeader, true);
  assert.equal(saved.apiObservation.ageMs, 500);
  assert.doesNotMatch(JSON.stringify([...store.values()]), /private-/);
  history.add('logout');
  assert.equal(sessionHistory(store, () => time).snapshot().apiObservation, null);
});
