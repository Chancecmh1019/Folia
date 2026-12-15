'use strict';
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { test } = require('node:test');
const { isDocsOnlyPullRequest } = require('./ci-scope.cjs');
function fixture(t, addChanges) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'folia-matrix-test-'));
  t.after(() => fs.rmSync(cwd, {recursive: true, force: true}));
  const git = (...args) => execFileSync('git', args, {cwd, encoding:'utf8', stdio:['ignore','pipe','pipe']}).trim();
  git('init','-b','main'); git('config','user.name','Fixture'); git('config','user.email','fixture@example.invalid');
  fs.writeFileSync(path.join(cwd, 'README.md'), 'initial');
  fs.writeFileSync(path.join(cwd, 'runtime.js'), 'original');
  git('add','.'); git('commit','-m','base');
  const base=git('rev-parse','HEAD');
  git('checkout','-b','topic');
  addChanges(cwd); git('add','-A'); git('commit','--allow-empty','-m','candidate');
  const head=git('rev-parse','HEAD');
  git('checkout','main'); git('merge','--no-ff','--no-edit','topic');
  return { event:'pull_request',base,head,cwd };
}
test('exact docs-only merge uses lightweight lane', t=>{
 const data=fixture(t,cwd=>fs.writeFileSync(path.join(cwd,'README.md'),'localized'));
 assert.equal(isDocsOnlyPullRequest(data),true);
 assert.equal(isDocsOnlyPullRequest({...data, event:'workflow_dispatch'}),false);
 assert.equal(isDocsOnlyPullRequest({...data, head:data.base}),false);
});
test('runtime rename into docs cannot bypass full qualification', t=>{
 const data=fixture(t,cwd=>{fs.mkdirSync(path.join(cwd,'docs'));fs.renameSync(path.join(cwd,'runtime.js'),path.join(cwd,'docs','example.md'))});
 assert.equal(isDocsOnlyPullRequest(data),false);
});
test('an empty comparison or a mixed change runs full qualification', t=>{
 assert.equal(isDocsOnlyPullRequest(fixture(t,()=>{})),false);
 assert.equal(isDocsOnlyPullRequest(fixture(t,cwd=>{fs.writeFileSync(path.join(cwd,'README.md'),'localized');fs.writeFileSync(path.join(cwd,'runtime.js'),'updated')})),false);
});
