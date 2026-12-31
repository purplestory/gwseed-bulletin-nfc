import { readFileSync, writeFileSync } from 'node:fs';
import { newest, readBoard } from './bulletin.mjs';

const load = file => JSON.parse(readFileSync(file, 'utf8'));
const saved = newest(load('latest_bulletin.json'), load('backup_bulletin.json'));
const save = (file, post) => writeFileSync(file, JSON.stringify(post, null, 2) + '\n');

if (process.argv[2] === '--build') {
  // Vercel 빌드에서만 정적 링크를 합친다. NAS가 관리하는 원본 두 파일은 커밋하지 않는다.
  const html = readFileSync('index.html', 'utf8');
  writeFileSync('index.html', html.replace(/wr_id=\d+/g, 'wr_id=' + saved.wr_id));
  save('latest_bulletin.json', saved);
} else {
  let post;
  if (process.argv[2] === '--direct') {
    post = await readBoard();
  } else {
    try {
      const response = await fetch('https://gwseed-bulletin-nfc.vercel.app/api/get-latest?check=1',
        { signal: AbortSignal.timeout(8000), redirect: 'error' });
      if (!response.ok) throw new Error('Board check HTTP ' + response.status);
      const data = await response.json();
      if (data.source !== 'board') throw new Error('No live board result');
      post = newest(data.bulletin);
    } catch (error) {
      console.warn(error.message, 'Trying the church board directly.');
      post = await readBoard();
    }
  }
  console.log('Board:', post.wr_id, 'Saved:', saved.wr_id);
  if (Number(post.wr_id) > Number(saved.wr_id)) save('backup_bulletin.json', post);
}
