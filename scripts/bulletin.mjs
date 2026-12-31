export const board = 'https://www.godswillseed.or.kr/bbs/board.php?bo_table=weekly';

function koreanTime(now) {
  return new Date(now.getTime() + 9 * 3600_000);
}

export function isWeekendCheck(now) {
  const kst = koreanTime(now);
  const day = kst.getUTCDay();
  return day === 6 || (day === 0 && kst.getUTCHours() < 12);
}

export function isHolidayCheck(now) {
  const kst = koreanTime(now);
  return kst.getUTCMonth() === 11 && [24, 25, 30, 31].includes(kst.getUTCDate());
}

export function newest(...records) {
  const valid = records.filter(r => /^[1-9]\d{0,9}$/.test(r?.wr_id));
  const post = valid.sort((a, b) => b.wr_id - a.wr_id)[0];
  if (!post) throw new Error('No valid weekly bulletin');
  return { ...post, wr_id: String(post.wr_id), url: board + '&wr_id=' + post.wr_id };
}

export function parseBoard(html, now = new Date()) {
  const posts = [];
  const base = new URL(board);
  for (const [, href, text] of html.matchAll(/<a\b[^>]*\bhref=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const title = text.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
    if (!/주보|순서지/.test(title)) continue;
    let link;
    try {
      link = new URL(href.replace(/&amp;/g, '&'), board);
    } catch {
      continue;
    }
    if (link.origin !== base.origin || link.pathname !== base.pathname ||
        link.searchParams.get('bo_table') !== 'weekly') continue;
    posts.push({ wr_id: link.searchParams.get('wr_id'), title, timestamp: now.toISOString() });
  }
  return newest(...posts);
}

export async function readBoard() {
  const res = await fetch(board, { cache: 'no-store', signal: AbortSignal.timeout(3500), redirect: 'error' });
  if (!res.ok) throw new Error('Bulletin board HTTP ' + res.status);
  return parseBoard(await res.text());
}
