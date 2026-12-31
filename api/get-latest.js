import { readFileSync } from 'node:fs';
import { nfcStore } from '../scripts/nfc-store.mjs';
import { newest, isHolidayCheck, isSundayMorning, readBoard } from '../scripts/bulletin.mjs';

const cacheSeconds = 300;

function shouldCheckBoard(now) {
  return isSundayMorning(now) || isHolidayCheck(now);
}

async function readSnapshot(name) {
  const url = 'https://raw.githubusercontent.com/purplestory/gwseed-bulletin-nfc/main/' + name;
  const res = await fetch(url, { signal: AbortSignal.timeout(2200), redirect: 'error' });
  if (!res.ok) throw new Error(name + ' HTTP ' + res.status);
  return res.json();
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
  res.setHeader('Vercel-CDN-Cache-Control', 's-maxage=' + cacheSeconds);

  // 예약 작업은 게시판을 실제로 읽은 경우에만 성공한다.
  if (req.query?.check === '1') {
    try {
      return res.status(200).json({ source: 'board', bulletin: await readBoard() });
    } catch (error) {
      console.error('Board check failed:', error.message);
      res.setHeader('Vercel-CDN-Cache-Control', 'no-store');
      return res.status(502).json({ error: 'Board unavailable' });
    }
  }

  const checkBoard = shouldCheckBoard(new Date());
  const deadline = AbortSignal.timeout(4500);
  const results = await Promise.allSettled([
    readSnapshot('latest_bulletin.json'),
    readSnapshot('backup_bulletin.json'),
    nfcStore.read(AbortSignal.timeout(2000)),
    checkBoard ? readBoard() : null,
  ]);
  const [weekly, backup, shared, board] = results;
  for (const [i, result] of results.entries()) {
    if (result.status === 'rejected') {
      console.warn('Bulletin read failed:', ['weekly', 'backup', 'storage', 'board'][i], result.reason?.name);
    }
  }

  // 실시간 확인 기간이 시작되면 이전 응답이 남아 있지 않도록 한다.
  if (checkBoard || shouldCheckBoard(new Date(Date.now() + cacheSeconds * 1000)) ||
      shared.status === 'rejected') {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Vercel-CDN-Cache-Control', 'no-store');
  }

  const local = JSON.parse(readFileSync('latest_bulletin.json', 'utf8'));
  const saved = newest(shared.value?.post, weekly.value, backup.value, local);
  let latest = newest(saved, board.value);
  // 요청에서 받은 값은 저장하지 않는다. 교회 게시판이 직접 반환한 새 글만 저장한다.
  if (checkBoard && Number(board.value?.wr_id) > Number(saved.wr_id)) {
    try {
      latest = await nfcStore.save(board.value, shared.value, deadline);
    } catch (error) {
      // 저장소 장애 중에도 확인한 새 주보를 열고 다음 접속에서 다시 시도한다.
      console.error('NFC bulletin save failed:', board.value.wr_id, error.name);
    }
  }
  return res.status(200).json(latest);
}
