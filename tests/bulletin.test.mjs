import { test } from 'node:test';
import { createBulletinStore, nfcStore } from '../scripts/nfc-store.mjs';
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
  t.mock.method(nfcStore, 'read', async () => { throw new Error('offline'); });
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

async function setupTaps(t, start) {
  const { default: handler } = await import('../api/get-latest.js');
  const { readFileSync } = await import('node:fs');
  const saved = Number(JSON.parse(readFileSync('latest_bulletin.json')).wr_id);
  t.mock.timers.enable({ apis: ['Date'], now: start - 360000 });
  t.mock.method(console, 'warn', () => {});
  const blob = memoryBlob();
  const store = createBulletinStore('test', blob);
  t.mock.method(nfcStore, 'read', store.read);
  t.mock.method(nfcStore, 'save', store.save);
  let boardCalls = 0;
  const site = { current: saved };
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url !== board) return Response.json({ wr_id: String(saved) });
    boardCalls++;
    assert.equal(options.cache, 'no-store');
    if (!site.current) throw new Error('Board unavailable');
    return new Response('<a href="' + board + '&amp;wr_id=' + site.current + '">주보</a>');
  });

  async function tap(time, expectedId, calls, cached) {
    t.mock.timers.setTime(time);
    const headers = {};
    const res = {
      setHeader(key, value) { headers[key] = value; },
      status(code) { assert.equal(code, 200); return this; },
      json(value) { return value; },
    };
    const post = await handler({ method: 'GET', query: {} }, res);
    assert.equal(post.url, board + '&wr_id=' + expectedId);
    assert.equal(boardCalls, calls);
    assert.equal(headers['Vercel-CDN-Cache-Control'], cached ? 's-maxage=300' : 'no-store');
    if (!cached) assert.equal(headers['Cache-Control'], 'no-store');
  }

  return { tap, saved, site, blob };
}

test('Saturday taps save new posts from midnight through the last second and keep them on Sunday', async t => {
  const start = Date.parse('2027-01-02T00:00:00+09:00');
  const sunday = start + 86400000;
  const { tap, saved, site, blob } = await setupTaps(t, start);
  await tap(start - 360000, saved, 0, true);
  await tap(start - 1, saved, 0, false);
  site.current++;
  await tap(start, site.current, 1, false);
  await tap(start + 12 * 3600000, site.current, 2, false);
  assert.equal(blob.writes, 1);
  site.current++;
  await tap(sunday - 1, site.current, 3, false);
  site.current = saved;
  await tap(sunday, saved + 2, 4, false);
  await tap(sunday + 14 * 3600000, saved + 2, 4, true);
  assert.equal(blob.writes, 2);
});

test('Sunday morning NFC reads the board on every tap, including when a post appears between taps', async t => {
  const start = Date.parse('2027-01-03T00:00:00+09:00');
  const { tap, saved, site, blob } = await setupTaps(t, start);
  await tap(start, saved, 1, false);
  const morning = start + 9 * 3600000;
  await tap(morning, saved, 2, false);
  site.current++;
  await tap(morning + 1000, site.current, 3, false);
  site.current = null;
  const noon = start + 12 * 3600000;
  await tap(noon - 1, saved + 1, 4, false);
  await tap(noon, saved + 1, 4, true);
  await tap(noon + 3 * 3600000, saved + 1, 4, true);
  assert.equal(blob.writes, 1);

  // A holiday falling on Sunday still needs just one board request per tap.
  site.current = saved + 2;
  await tap(Date.parse('2028-12-24T08:30:00+09:00'), site.current, 5, false);
  assert.equal(blob.writes, 2);
  site.current++;
  await tap(Date.parse('2028-12-24T13:00:00+09:00'), site.current, 6, false);
  assert.equal(blob.writes, 3);
});

for (const firstDay of [24, 30]) {
  test('NFC saves both days starting December ' + firstDay + ' KST and retains the post after midnight', async t => {
    const start = Date.parse('2026-12-' + firstDay + 'T00:00:00+09:00');
    const day = 86400000;
    const { tap, saved, site, blob } = await setupTaps(t, start);
    await tap(start - 360000, saved, 0, true);
    await tap(start - 1, saved, 0, false);
    site.current++;
    await tap(start, site.current, 1, false);
    await tap(start + day - 1, site.current, 2, false);
    assert.equal(blob.writes, 1);
    site.current = null;
    await tap(start + day, saved + 1, 3, false);
    site.current = saved + 2;
    await tap(start + 2 * day - 1, site.current, 4, false);
    assert.equal(blob.writes, 2);
    // December 26, 2026 is a Saturday, while January 1, 2027 is a Friday.
    const saturday = firstDay === 24;
    await tap(start + 2 * day, saved + 2, saturday ? 5 : 4, !saturday);
    assert.equal(blob.writes, 2);
  });
}

function memoryBlob() {
  let value;
  let writes = 0;
  return {
    get writes() { return writes; },
    async get(path, options) {
      assert.equal(options.access, 'private');
      assert.equal(options.useCache, false);
      return value ? { blob: { etag: String(writes) }, stream: new Response(value).body } : null;
    },
    async put(path, body, options) {
      assert.equal(options.access, 'private');
      if (value && (!options.allowOverwrite || options.ifMatch !== String(writes))) {
        throw new Error('Version changed');
      }
      writes++;
      value = body;
    },
  };
}

test('competing taps cannot overwrite a higher post or save duplicate versions', async () => {
  const blob = memoryBlob();
  const store = createBulletinStore('test', blob);
  const signal = AbortSignal.timeout(5000);
  const post = wr_id => ({ wr_id, title: '주보', url: 'https://example.org/', visitor: 'ignored' });
  await Promise.all([store.save(post('820'), null, signal), store.save(post('821'), null, signal)]);
  const stale = await store.read(signal);
  assert.equal(stale.post.wr_id, '821');
  await store.save(post('823'), stale, signal);
  const winner = await store.save(post('822'), stale, signal);
  assert.equal(winner.wr_id, '823');
  assert.equal(winner.url, board + '&wr_id=823');
  assert.equal('visitor' in winner, false);
  const count = blob.writes;
  await store.save(post('823'), await store.read(signal), signal);
  assert.equal(blob.writes, count);
});

test('failed saves do not block redirection and the next tap retries', async t => {
  const { default: handler } = await import('../api/get-latest.js');
  const { readFileSync } = await import('node:fs');
  const id = Number(JSON.parse(readFileSync('latest_bulletin.json')).wr_id) + 1;
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2027-01-03T10:00:00+09:00') });
  t.mock.method(console, 'error', () => {});
  t.mock.method(globalThis, 'fetch', async url => url === board
    ? new Response('<a href="' + board + '&wr_id=' + id + '">주보</a>')
    : Response.json({ wr_id: String(id - 1) }));
  const blob = memoryBlob();
  const save = blob.put;
  blob.put = async () => { throw new Error('offline'); };
  const store = createBulletinStore('test', blob);
  t.mock.method(nfcStore, 'read', store.read);
  t.mock.method(nfcStore, 'save', store.save);
  const tap = () => handler({ method: 'GET', query: { wr_id: '999999' } }, {
    setHeader() {}, status(code) { assert.equal(code, 200); return this; }, json(post) { return post; },
  });
  assert.equal((await tap()).wr_id, String(id));
  assert.equal(blob.writes, 0);
  blob.put = save;
  assert.equal((await tap()).wr_id, String(id));
  assert.equal(blob.writes, 1);
  await tap();
  assert.equal(blob.writes, 1);
});
