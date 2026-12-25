import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { beforeEach, test } from 'node:test';

import worker from '../src/index.js';

const schema = readFileSync(new URL('../schema.sql', import.meta.url), 'utf8');

let sqlite;
let env;

// D1 の prepare().bind().first() / all() を SQLite で再現する
function createD1(db) {
  return {
    prepare(sql) {
      const statement = db.prepare(sql);
      return {
        bind: (...values) => ({
          first: async () => statement.get(...values) ?? null,
          all: async () => ({ results: statement.all(...values) }),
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
  ['POST', '/api/events/abc/answers'],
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
