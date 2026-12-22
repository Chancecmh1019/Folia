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
