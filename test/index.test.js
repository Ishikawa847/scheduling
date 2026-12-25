import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { beforeEach, test } from 'node:test';

import worker from '../src/index.js';

const schema = readFileSync(new URL('../schema.sql', import.meta.url), 'utf8');

let sqlite;
let env;

// D1 の prepare().bind().first() / all() / run() を SQLite で再現する
function createD1(db) {
  return {
    prepare(sql) {
      const statement = db.prepare(sql);
      return {
        bind: (...values) => ({
          first: async () => statement.get(...values) ?? null,
          all: async () => ({ results: statement.all(...values) }),
          run: async () => ({ meta: { changes: Number(statement.run(...values).changes) } }),
        }),
      };
    },
  };
}

function addEvent(id, title, dates) {
  sqlite.prepare('INSERT INTO events (id, title, dates) VALUES (?, ?, ?)').run(id, title, JSON.stringify(dates));
}

function addAnswer(eventId, name, choices) {
  sqlite
    .prepare('INSERT INTO answers (event_id, name, choices) VALUES (?, ?, ?)')
    .run(eventId, name, JSON.stringify(choices));
}

function request(method, path) {
  return worker.fetch(new Request(`https://example.com${path}`, { method }), env);
}

function postAnswer(eventId, body) {
  return worker.fetch(
    new Request(`https://example.com/api/events/${eventId}/answers`, {
      method: 'POST',
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
    env,
  );
}

function savedAnswers() {
  return sqlite
    .prepare('SELECT event_id, name, choices FROM answers ORDER BY id')
    .all()
    .map((row) => ({ ...row }));
}

beforeEach(() => {
  sqlite = new DatabaseSync(':memory:');
  sqlite.exec(schema);
  env = { DB: createD1(sqlite) };
});

test('予定名、候補日、回答一覧を返す', async () => {
  addEvent('event-A_1', 'テスト会', ['1/10', '1/11']);
  addEvent('event-B', '別の会', ['2/1']);
  addAnswer('event-A_1', 'ダミー1', ['○', '×']);
  addAnswer('event-B', '別の人', ['△']);
  addAnswer('event-A_1', 'ダミー2', ['△', '○']);

  const response = await request('GET', '/api/events/event-A_1');

  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /^application\/json/);
  assert.deepEqual(await response.json(), {
    title: 'テスト会',
    dates: ['1/10', '1/11'],
    answers: [
      { name: 'ダミー1', choices: ['○', '×'] },
      { name: 'ダミー2', choices: ['△', '○'] },
    ],
  });
});

test('回答がなければ空の一覧を返す', async () => {
  addEvent('abc', 'テスト会', ['1/10']);

  const response = await request('GET', '/api/events/abc');

  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).answers, []);
});

test('ID は 64 文字まで受け付ける', async () => {
  addEvent('a'.repeat(64), 'テスト会', ['1/10']);
  addEvent('a'.repeat(65), 'テスト会', ['1/10']);

  assert.equal((await request('GET', `/api/events/${'a'.repeat(64)}`)).status, 200);
  assert.equal((await request('GET', `/api/events/${'a'.repeat(65)}`)).status, 404);
});

const notFound = [
  ['GET', '/api/events/unknown'],
  ['GET', "/api/events/'%20OR%20'1'='1"],
  ['GET', '/api/events/%E0%A4%A'],
  ['GET', '/api/events/abc/'],
  ['POST', '/api/events/abc'],
  ['GET', '/api/events/abc/answers'],
  ['POST', '/api/events/unknown/answers'],
  ['GET', '/api/events'],
  ['GET', '/api/events/'],
  ['GET', '/api/'],
  ['GET', '/unknown'],
];

for (const [method, path] of notFound) {
  test(`${method} ${path} は 404 の JSON を返す`, async () => {
    addEvent('abc', 'テスト会', ['1/10']);

    const response = await request(method, path);

    assert.equal(response.status, 404);
    assert.match(response.headers.get('content-type'), /^application\/json/);
    assert.deepEqual(await response.json(), { error: 'not found' });
  });
}

test('回答を追加し、追加した回答を返す', async () => {
  addEvent('abc', 'テスト会', ['1/10', '1/11', '1/12']);

  const response = await postAnswer('abc', { name: '  ダミー1 ', choices: ['○', '△', '×'] });

  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), { name: 'ダミー1', choices: ['○', '△', '×'] });
  assert.deepEqual(savedAnswers(), [{ event_id: 'abc', name: 'ダミー1', choices: '["○","△","×"]' }]);

  const event = await (await request('GET', '/api/events/abc')).json();
  assert.deepEqual(event.answers, [{ name: 'ダミー1', choices: ['○', '△', '×'] }]);
});

test('名前は 30 文字まで受け付ける（絵文字も 1 文字と数える）', async () => {
  addEvent('abc', 'テスト会', ['1/10']);

  assert.equal((await postAnswer('abc', { name: 'あ'.repeat(30), choices: ['○'] })).status, 201);
  assert.equal((await postAnswer('abc', { name: '🍣'.repeat(30), choices: ['○'] })).status, 201);
});

const valid = { name: 'ダミー', choices: ['○', '×'] };
const badRequests = {
  '名前が空': { ...valid, name: '' },
  '名前が空白だけ': { ...valid, name: ' 　' },
  '名前がない': { choices: valid.choices },
  '名前が文字列ではない': { ...valid, name: 123 },
  '名前が 31 文字': { ...valid, name: 'あ'.repeat(31) },
  '回答が候補日より少ない': { ...valid, choices: ['○'] },
  '回答が候補日より多い': { ...valid, choices: ['○', '×', '△'] },
  '回答がない': { name: valid.name },
  '回答が配列ではない': { ...valid, choices: '○×' },
  '○ / △ / × 以外の値': { ...valid, choices: ['○', '◎'] },
  '回答が文字列ではない': { ...valid, choices: ['○', null] },
  'JSON として読めない': '{',
  '本文が空': '',
  '本文が null': 'null',
  '本文が長すぎる': { ...valid, extra: 'a'.repeat(10_000) },
};

for (const [name, body] of Object.entries(badRequests)) {
  test(`${name}ときは 400 を返し、保存しない`, async () => {
    addEvent('abc', 'テスト会', ['1/10', '1/11']);

    const response = await postAnswer('abc', body);

    assert.equal(response.status, 400);
    assert.equal(typeof (await response.json()).error, 'string');
    assert.deepEqual(savedAnswers(), []);
  });
}

test('存在しない ID への回答は 404 を返し、保存しない', async () => {
  const response = await postAnswer('unknown', { name: 'ダミー', choices: ['○'] });

  assert.equal(response.status, 404);
  assert.deepEqual(savedAnswers(), []);
});

test('回答は予定ごとに 50 件までで、超えたら 409 を返し、保存しない', async () => {
  addEvent('abc', 'テスト会', ['1/10']);
  addEvent('other', '別の会', ['1/10']);
  for (let i = 0; i < 49; i++) {
    addAnswer('abc', `ダミー${i}`, ['○']);
  }

  assert.equal((await postAnswer('abc', { name: '50件目', choices: ['○'] })).status, 201);
  const response = await postAnswer('abc', { name: '51件目', choices: ['○'] });

  assert.equal(response.status, 409);
  assert.equal(typeof (await response.json()).error, 'string');
  assert.equal(savedAnswers().length, 50);
  assert.equal((await postAnswer('other', { name: 'ダミー', choices: ['○'] })).status, 201);
});
