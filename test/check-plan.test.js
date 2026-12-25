import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/check-plan.js', import.meta.url));

function check(input) {
  return spawnSync(process.execPath, [script], { input, encoding: 'utf8' });
}

function change(type, actions) {
  return { address: `${type}.scheduling`, type, change: { actions, after: { account_id: 'SECRET' } } };
}

function plan(...changes) {
  return JSON.stringify({ resource_changes: changes });
}

const D1 = 'cloudflare_d1_database';
const WORKER = 'cloudflare_workers_script';

const allowed = {
  '変更なし': plan(change(D1, ['no-op']), change(WORKER, ['no-op'])),
  'Worker の変更だけ': plan(change(D1, ['no-op']), change(WORKER, ['update'])),
  'Worker の作成': plan(change(D1, ['no-op']), change(WORKER, ['create'])),
};

for (const [name, input] of Object.entries(allowed)) {
  test(`${name} は通す`, () => {
    const { status, stderr } = check(input);
    assert.equal(status, 0, stderr);
  });
}

const rejected = {
  'D1 の作成': plan(change(D1, ['create']), change(WORKER, ['create'])),
  'D1 の変更': plan(change(D1, ['update'])),
  'D1 の削除': plan(change(D1, ['delete'])),
  'D1 の作り直し': plan(change(D1, ['delete', 'create'])),
  'D1 の取り込み': plan({ ...change(D1, ['no-op']), change: { actions: ['no-op'], importing: { id: 'x' } } }),
  'Worker の削除': plan(change(D1, ['no-op']), change(WORKER, ['delete'])),
  'Worker の作り直し（削除が先）': plan(change(WORKER, ['delete', 'create'])),
  'Worker の作り直し（作成が先）': plan(change(WORKER, ['create', 'delete'])),
  '管理から外す操作': plan(change(WORKER, ['forget'])),
  '空の入力': '',
  'plan ではない JSON': '{}',
};

for (const [name, input] of Object.entries(rejected)) {
  test(`${name} は止める`, () => {
    assert.equal(check(input).status, 1);
  });
}

test('ログには変更の対象と操作だけを出す', () => {
  const { stdout, stderr } = check(plan(change(D1, ['update']), change(WORKER, ['update'])));

  assert.match(stdout, /cloudflare_workers_script\.scheduling: update/);
  assert.match(stderr, /cloudflare_d1_database\.scheduling: update/);
  assert.doesNotMatch(stdout + stderr, /SECRET/);
});
