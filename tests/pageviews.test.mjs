import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const page = readFileSync('index.html', 'utf8');
const scripts = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);

function loadAnalytics(path) {
  const tags = [];
  const context = {
    window: {},
    location: new URL(path, 'https://example.org'),
    document: { createElement: name => ({name}), head: { appendChild: el => tags.push(el) } },
  };
  runInNewContext(scripts.find(code => code.includes('window.va')), context);
  return { tags, queue: context.window.vaq };
}

test('each bulletin load queues one nonblocking pageview script and strips query parameters', () => {
  assert.equal(page.match(/\/_vercel\/insights\/script\.js/g).length, 1);
  for (const path of ['/', '/index.html', '/?share=example#hash']) {
    const { tags, queue } = loadAnalytics(path);
    assert.equal(tags.length, 1);
    assert.equal(tags[0].src, '/_vercel/insights/script.js');
    assert.equal(tags[0].async, true);
    assert.equal(queue[0][0], 'beforeSend');
    assert.equal(queue[0][1]({ url: 'https://example.org' + path }).url, 'https://example.org/');
  }
});

test('API calls, thumbnails, and unknown paths do not install the tracking script', () => {
  for (const path of ['/api/get-latest?check=1', '/assets/thumbnail_2026.jpg', '/favicon.ico', '/random']) {
    assert.equal(loadAnalytics(path).tags.length, 0);
  }
});
