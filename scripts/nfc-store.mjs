import { get, put } from '@vercel/blob';
import { newest } from './bulletin.mjs';

export function createBulletinStore(path, blob = { get, put }) {
  async function read(signal) {
    const result = await blob.get(path, { access: 'private', useCache: false, abortSignal: signal });
    if (!result) return null;
    if (!result.blob.etag) throw new Error('Missing bulletin version');
    const post = newest(await new Response(result.stream).json());
    return { post, etag: result.blob.etag };
  }

  async function save(post, version, signal) {
    const { wr_id, title, url, timestamp } = newest(post);
    const body = JSON.stringify({ wr_id, title, url, timestamp });
    // null은 빈 저장소, undefined는 첫 조회 실패를 뜻한다.
    if (version === undefined) version = await read(signal);
    for (let attempt = 0; attempt < 3; attempt++) {
      if (version && Number(version.post.wr_id) >= Number(wr_id)) return version.post;
      try {
        await blob.put(path, body, {
          access: 'private', contentType: 'application/json', addRandomSuffix: false,
          abortSignal: signal,
          ...(version ? { allowOverwrite: true, ifMatch: version.etag } : { allowOverwrite: false }),
        });
        return post;
      } catch (error) {
        if (signal.aborted) throw error;
        // 동시에 생성하거나 수정한 요청이 있으면 새 버전과 다시 비교한다.
        const current = await read(signal);
        if (current?.etag === version?.etag) throw error;
        version = current;
      }
    }
    if (Number(version?.post.wr_id) >= Number(wr_id)) return version.post;
    throw new Error('Concurrent updates to bulletin');
  }

  return { read, save };
}

const scope = process.env.VERCEL_ENV === 'production' ? 'production' : 'preview';
export const nfcStore = createBulletinStore('nfc/' + scope + '/latest.json');
