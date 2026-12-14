const assert = require('node:assert/strict');
const { existsSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');

const root = join(__dirname, '..');
const config = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8'));

test('Vercel uses the locked Vite build and the project Node version', () => {
  assert.equal(config.framework, 'vite');
  assert.equal(config.installCommand, 'npm ci --ignore-scripts --include=dev');
  assert.equal(config.buildCommand, 'npm run build');
  assert.equal(config.outputDirectory, 'dist');
  assert.equal(readFileSync(join(root, '.nvmrc'), 'utf8').trim(), '24');
  assert.ok(existsSync(join(root, 'package-lock.json')));
});

test('the QQ rewrite does not intercept the static guide or other API entry points', () => {
  assert.deepEqual(config.rewrites, [
    { source: '/api/qq/:path*', destination: '/api/qq?path=/:path*' },
  ]);
  assert.equal(config.routes, undefined);
  assert.ok(existsSync(join(root, 'api/qq.js')));
  for (const page of ['index', 'en', 'ja', 'ko']) {
    assert.ok(existsSync(join(root, 'public/guide', page + '.html')));
  }
});
