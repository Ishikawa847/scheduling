import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

function meta(key) {
  return html.match(new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)">`))?.[1];
}

test('OGP のタグがある', () => {
  assert.equal(meta('og:title'), '鳥せいちゃん（ちょうせいちゃん）');
  assert.equal(meta('og:description'), '候補日に ○ / △ / × で回答してください');
  assert.equal(meta('og:type'), 'website');
  assert.equal(meta('og:site_name'), '日程調整');
  assert.equal(meta('og:locale'), 'ja_JP');
  assert.equal(meta('og:image'), 'https://scheduling.grek-app.workers.dev/ogp.png');
  assert.ok(meta('og:image:alt'));
  assert.equal(meta('twitter:card'), 'summary_large_image');
});

test('イベント ID のない URL として扱われないように、og:url は付けない', () => {
  assert.doesNotMatch(html, /<meta[^>]*og:url/);
});

test('noindex と no-referrer がある', () => {
  assert.equal(meta('robots'), 'noindex');
  assert.equal(meta('referrer'), 'no-referrer');
});

test('OGP の画像は 1200×630 の PNG で、300KB 以下', () => {
  const png = readFileSync(new URL('../public/ogp.png', import.meta.url));

  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(png.readUInt32BE(16), 1200);
  assert.equal(png.readUInt32BE(20), 630);
  assert.equal(meta('og:image:width'), '1200');
  assert.equal(meta('og:image:height'), '630');
  assert.ok(png.length <= 300 * 1024, `${png.length} bytes`);
});

class FakeElement {
  children = [];
  textContent = '';

  append(...children) {
    this.children.push(...children);
  }

  replaceChildren(...children) {
    this.children = children;
  }

  addEventListener() {}
}

// 画面のスクリプトを最小の偽 DOM で動かし、候補日ごとの ○ の数と「最多」の有無を返す
async function renderCounts(dates, answers) {
  const elements = {};
  const event = { title: 'テスト会', dates, answers: answers.map((choices) => ({ name: 'ダミー', choices })) };

  vm.runInNewContext(html.match(/<script>([\s\S]*)<\/script>/)[1], {
    document: {
      getElementById: (id) => (elements[id] ??= new FakeElement()),
      createElement: () => new FakeElement(),
    },
    location: { search: '?id=abc' },
    URLSearchParams,
    fetch: async () => ({ ok: true, status: 200, json: async () => event }),
  });
  await new Promise((resolve) => setImmediate(resolve));

  return elements['table-body'].children.map((row) => {
    const [, count] = row.children;
    const isBest = row.className === 'best';
    assert.deepEqual(count.children.map((child) => child.textContent), isBest ? ['最多'] : []);
    return [Number(count.textContent), isBest];
  });
}

test('○ が一番多い候補日を目立たせる', async () => {
  assert.deepEqual(await renderCounts(['1/10', '1/11'], [['○', '○'], ['○', '△']]), [[2, true], [1, false]]);
});

test('○ の数が同じなら、すべて目立たせる', async () => {
  assert.deepEqual(await renderCounts(['1/10', '1/11', '1/12'], [['○', '○', '×']]), [[1, true], [1, true], [0, false]]);
});

test('○ がなければ、目立たせない', async () => {
  assert.deepEqual(await renderCounts(['1/10', '1/11'], [['△', '×']]), [[0, false], [0, false]]);
  assert.deepEqual(await renderCounts(['1/10', '1/11'], []), [[0, false], [0, false]]);
});
