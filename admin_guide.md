# NFC 주보 자동 확인

[교회 주보 게시판](https://www.godswillseed.or.kr/bbs/board.php?bo_table=weekly)과 [NFC 연결 결과](https://gwseed-bulletin-nfc.vercel.app/api/get-latest)의 `wr_id`를 비교합니다.

## 확인 일정

모든 시각은 한국 시간입니다. 시놀로지의 기존 주말 일정은 그대로 둡니다.

- GitHub Actions가 매주 토요일 15시와 18시, 일요일 오전 7시와 9시에 확인합니다.
- 매년 12월 24일, 25일, 30일, 31일에는 09시, 15시, 18시, 21시에 추가로 확인합니다.
- 매주 일요일 자정부터 낮 12시 전까지 NFC를 찍을 때마다 교회 게시판을 새로 조회합니다. 새 주보가 있으면 바로 연결하고, 조회에 실패하면 저장된 주보 중 가장 최근 글을 엽니다. NFC 조회는 저장 파일을 변경하지 않습니다.
- 위 12월 네 날짜에는 종일 NFC 접속 시 게시판도 확인합니다. 일요일 오전을 제외하면 최대 5분간 응답을 재사용할 수 있습니다.

## 동작과 복구

1. 시놀로지가 관리하는 `latest_bulletin.json`과 GitHub Actions가 관리하는 `backup_bulletin.json` 중 큰 게시물 번호를 사용합니다. 시놀로지와 백업 작업이 같은 파일에 쓰지 않도록 분리했습니다.
2. Vercel 빌드에서만 정적 페이지와 JSON의 번호를 맞춥니다. 저장소의 `index.html`과 `latest_bulletin.json`에는 시놀로지가 마지막으로 확인한 번호가 남을 수 있습니다.
3. 예약 작업은 서울 리전의 [실시간 조회](https://gwseed-bulletin-nfc.vercel.app/api/get-latest?check=1)를 사용합니다. 실패하면 게시판을 직접 확인합니다. 둘 다 실패하면 작업을 실패로 표시하고 기존 주보를 보존합니다.
4. 필요하면 [Auto Update Latest Bulletin](https://github.com/purplestory/gwseed-bulletin-nfc/actions/workflows/auto-update.yml)에서 **Run workflow**를 선택하고 `main`에서 실행합니다. 저장된 번호보다 큰 주보가 있을 때만 백업을 커밋합니다.

## 로컬 검증

Node.js 22 이상에서 `node --test tests/*.test.mjs`로 날짜와 게시물 선택을 검증합니다. `node scripts/sync.mjs --direct`는 교회 게시판을 직접 조회하며 더 새 글이 있을 때에만 로컬 백업을 갱신합니다. `--build`는 배포용 파일을 수정하므로 별도 빌드 디렉터리에서만 실행합니다.
