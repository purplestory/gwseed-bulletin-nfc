import { readFileSync } from 'node:fs';
import { newest, isHolidayCheck, readBoard } from '../scripts/bulletin.mjs';

async function readSnapshot(name) {
  const url = 'https://raw.githubusercontent.com/purplestory/gwseed-bulletin-nfc/main/' + name;
  const res = await fetch(url, { signal: AbortSignal.timeout(2200), redirect: 'error' });
  if (!res.ok) throw new Error(name + ' HTTP ' + res.status);
  return res.json();
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
  res.setHeader('Vercel-CDN-Cache-Control', 's-maxage=300');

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

  const sources = [readSnapshot('latest_bulletin.json'), readSnapshot('backup_bulletin.json')];
  // 예약 실행이 지연되더라도 네 날짜에는 NFC 접속 시 게시판도 확인한다.
  if (isHolidayCheck(new Date())) sources.push(readBoard());
  const results = await Promise.allSettled(sources);
  for (const result of results) {
    if (result.status === 'rejected') console.warn(result.reason.message);
  }
  const local = JSON.parse(readFileSync('latest_bulletin.json', 'utf8'));
  return res.status(200).json(newest(...results.map(r => r.value), local));
}
