# NFC 주보 자동 확인

[교회 주보 게시판](https://www.godswillseed.or.kr/bbs/board.php?bo_table=weekly)과 [NFC 연결 결과](https://gwseed-bulletin-nfc.vercel.app/api/get-latest)의 `wr_id`를 비교합니다.

## 확인 일정

모든 시각은 한국 시간입니다. 시놀로지의 기존 주말 일정은 그대로 둡니다.

- GitHub Actions가 매주 토요일 15시와 18시, 일요일 오전 7시와 9시에 확인합니다.
- 매년 12월 24일, 25일, 30일, 31일에는 09시, 15시, 18시, 21시에 추가로 확인합니다.
- 매주 토요일 0시부터 일요일 낮 12시 직전까지 NFC를 찍을 때마다 교회 게시판을 새로 조회합니다. 매년 12월 24일, 25일, 30일, 31일에도 하루 종일 같은 방식으로 확인합니다. 주말과 겹쳐도 한 번만 조회합니다.
- 실시간 확인 중 더 큰 게시물 번호가 발견되면 비공개 Vercel Blob에 저장하고 바로 연결합니다. 다른 기기에서도 다음 주보가 올라올 때까지 이 주보를 열 수 있습니다. 실시간 확인 시간 외에는 응답을 최대 5분간 재사용합니다.

## 동작과 복구

1. NFC는 접속 시각과 관계없이 시놀로지의 `latest_bulletin.json`, GitHub Actions의 `backup_bulletin.json`, Vercel Blob의 `nfc/production/latest.json`과 배포본 중 가장 큰 게시물 번호를 선택합니다. NFC로 찾은 새 주보는 Blob에만 저장하며 저장소에는 번호, 제목, 교회 링크, 확인 시각만 남깁니다. 미리보기는 별도 경로를 사용합니다.
2. Vercel 빌드에서만 정적 페이지와 JSON의 번호를 맞춥니다. 저장소의 `index.html`과 `latest_bulletin.json`에는 시놀로지가 마지막으로 확인한 번호가 남을 수 있습니다.
3. 예약 작업은 서울 리전의 [실시간 조회](https://gwseed-bulletin-nfc.vercel.app/api/get-latest?check=1)를 사용합니다. 실패하면 게시판을 직접 확인합니다. 둘 다 실패하면 작업을 실패로 표시하고 기존 주보를 보존합니다.
4. 필요하면 [Auto Update Latest Bulletin](https://github.com/purplestory/gwseed-bulletin-nfc/actions/workflows/auto-update.yml)에서 **Run workflow**를 선택하고 `main`에서 실행합니다. 저장된 번호보다 큰 주보가 있을 때만 백업을 커밋합니다.

## 저장 오류 확인

게시판 조회에 실패하면 읽을 수 있는 저장본 중 최신 주보를 엽니다. Blob 저장에 실패해도 이번 방문에는 새 주보를 열고, 다음 실시간 확인 때 새 주보가 여전히 저장본보다 최신이면 다시 저장합니다. Vercel 로그에서 `NFC bulletin save failed` 또는 `Bulletin read failed: storage`를 확인하고 주보 프로젝트의 비공개 Blob 연결 상태를 점검하세요. 동시에 여러 사람이 접속했을 때는 파일 버전을 확인해 더 큰 번호를 유지합니다.

## 로컬 검증

Node.js 22 이상에서 `node --test tests/*.test.mjs`로 날짜와 게시물 선택을 검증합니다. `node scripts/sync.mjs --direct`는 교회 게시판을 직접 조회하며 더 새 글이 있을 때에만 로컬 백업을 갱신합니다. `--build`는 배포용 파일을 수정하므로 별도 빌드 디렉터리에서만 실행합니다.
