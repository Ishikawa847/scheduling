import assert from 'node:assert/strict';
import { test } from 'node:test';

import worker from '../src/index.js';

const requests = [
  ['GET', '/api/events/abc'],
  ['POST', '/api/events/abc/answers'],
  ['GET', '/api/events'],
  ['GET', '/api/'],
  ['GET', '/unknown'],
];

for (const [method, path] of requests) {
  test(`${method} ${path} は 404 の JSON を返す`, async () => {
    const response = await worker.fetch(new Request(`https://example.com${path}`, { method }));

    assert.equal(response.status, 404);
    assert.match(response.headers.get('content-type'), /^application\/json/);
    assert.deepEqual(await response.json(), { error: 'not found' });
  });
}
