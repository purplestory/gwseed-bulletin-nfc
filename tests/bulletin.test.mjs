import { test } from 'node:test';
import assert from 'node:assert/strict';
import { board, isHolidayCheck, newest, parseBoard } from '../scripts/bulletin.mjs';

test('the extra checks use exactly four Korean dates each year', () => {
  for (const year of [2026, 2027, 2028]) {
    for (let month = 1; month <= 12; month++) {
      for (let day = 1; day <= new Date(Date.UTC(year, month, 0)).getUTCDate(); day++) {
        const enabled = month === 12 && [24, 25, 30, 31].includes(day);
        const midnight = Date.UTC(year, month - 1, day, -9);
        assert.equal(isHolidayCheck(new Date(midnight)), enabled);
        assert.equal(isHolidayCheck(new Date(midnight + 86399999)), enabled);
      }
    }
  }
});

test('only links to valid posts on the weekly board qualify', () => {
  const html = '<a href="' + board + '&amp;wr_id=819">송구영신예배 주보</a>' +
    '<a href="./board.php?bo_table=weekly&wr_id=817">12월 25일 주보</a>' +
    '<a href="https://example.org/bbs/board.php?bo_table=weekly&wr_id=999">주보</a>' +
    '<a href="./board.php?bo_table=other&wr_id=900">주보</a>' +
    '<a href="./board.php?bo_table=weekly&wr_id=901">사진</a>';
  assert.equal(parseBoard(html).url, board + '&wr_id=819');
  assert.throws(() => parseBoard('<html>Unavailable</html>'));
});

test('a delayed update or old backup cannot replace a newer bulletin', () => {
  const older = { wr_id: '818' };
  const special = { wr_id: '819', url: 'https://example.org/' };
  assert.equal(newest(older, special).url, board + '&wr_id=819');
  assert.equal(newest(special, older, { wr_id: '820' }).wr_id, '820');
  assert.equal(newest(undefined, { wr_id: 'x' }, older).wr_id, '818');
});

test('a failed live check is visible to Actions while NFC keeps its saved link', async t => {
  const { default: handler } = await import('../api/get-latest.js');
  const { readFileSync } = await import('node:fs');
  const saved = JSON.parse(readFileSync('latest_bulletin.json'));
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('offline'); });
  t.mock.method(console, 'error', () => {});
  t.mock.method(console, 'warn', () => {});
  const res = {
    setHeader() {},
    status(status) { this.code = status; return this; },
    json(post) { this.post = post; },
  };
  await handler({ method: 'GET', query: { check: '1' } }, res);
  assert.equal(res.code, 502);
  await handler({ method: 'GET', query: {} }, res);
  assert.equal(res.code, 200);
  assert.equal(res.post.url, saved.url);
});
