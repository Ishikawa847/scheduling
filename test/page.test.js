import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

function meta(key) {
  return html.match(new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)">`))?.[1];
}

test('OGP のタグがある', () => {
  assert.equal(meta('og:title'), '日程調整');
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
