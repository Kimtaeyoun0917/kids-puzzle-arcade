# 🌟 별빛 퍼즐 아케이드 (Kids Puzzle Arcade)

김태연 님의 초등학생 딸 **연아**(3학년)와 아들 **연우**(1학년)를 위한
**닌텐도·커비풍 퍼즐 미니게임 아케이드 웹앱 + Android WebView APK**입니다.

- 웹앱 소스: `work/kids-puzzle-arcade/`
- 릴리스 게임 4종 (2026-12-24) + 5번째 게임 **움직이는 동물·캐릭터 퍼즐** (2026-12-24 추가)
- Android APK: `downloads/kids_puzzle_arcade.apk` (`com.kimtaeyoun.kidspuzzle`, v1.0.0)
- 예정 웹 주소: `https://kimtaeyoun0917.github.io/kids-puzzle-arcade/` *(아직 원격 배포 전 — `DEPLOY.md` 참고)*

---

## 1. 한눈에 보는 구조

```
work/kids-puzzle-arcade/
├─ index.html                 아케이드 런처 — games/manifest.json 을 fetch 해 게임 카드를 동적으로 그림
├─ manifest.webmanifest       PWA 메타
├─ assets/icon-192.png, icon-512.png
├─ styles/arcade.css          런처 전용 스타일
├─ shared/
│  ├─ config.js               앱 버전·FIREBASE_DB_URL·PeerJS CDN·방 코드 접두사·플레이어 색
│  ├─ theme.css               공용 파스텔 카툰 테마 (버튼·모달·로비·플레이바·커비풍 blob 캐릭터)
│  ├─ audio.js                Web Audio API 효과음 15종 + 🔊 음소거 토글(localStorage)
│  ├─ storage.js              localStorage 별점·최고기록·플레이어 이름/색 저장
│  ├─ ui.js                   별 표시·토스트·색종이·모달 공용 도우미
│  ├─ multiplayer.js          2인 실시간 통신(PeerJS 기본 / Firebase RTDB 옵션) + 로비·플레이바 UI
│  └─ vendor/peerjs.min.js    CDN 실패 시 대체용 PeerJS 1.5.4 내장본
├─ games/
│  ├─ manifest.json           게임 목록 (id·title·subtitle·icon·badge·players·path·stages·weekAdded…)
│  ├─ moving-puzzle/          🧩 움직이는 동물·캐릭터 퍼즐 (살아 움직이는 캔버스 장면 8종 · 1인 8단계 2×2→4×4 / 2인 레이스 3판 2선승)
│  ├─ star-reflex/            ⚡ 별빛 찰나 대결   (1인 AI Lv.1~10 / 2인 실시간 대결)
│  ├─ push-push/              📦 푸시푸시! 창고 퍼즐 (1인 10단계 / 2인 협동 5단계) + levels.json
│  ├─ pipe-connect/           💧 길 잇기 파이프   (1인 10단계 / 2인 레이스 3판 2선승)
│  └─ candy-flip/             🍬 냠냠 별사탕 뒤집기 (1인 8단계 4×2→4×5 / 2인 턴제 점수 대결)
├─ android/                   Android WebView APK 프로젝트 + 빌드 스크립트 + 서명 키
│  ├─ app/src/main/java/com/kimtaeyoun/kidspuzzle/MainActivity.java
│  ├─ app/src/main/assets/offline.html      내장 오프라인 안내 화면
│  ├─ app/src/main/assets/www/              APK 내장 웹앱 스냅샷(빌드 시 자동 동기화)
│  ├─ kids-puzzle-arcade.keystore           이 앱 전용 서명 키 (패스워드 kids-puzzle-arcade-2026)
│  └─ build-apk.sh            aapt2 + d8 + zipalign + apksigner 로컬 빌드
├─ tests/
│  ├─ verify_ui.py            1인 화면 렌더링·클릭 플레이·레이아웃 검증 (Playwright 390×844)
│  ├─ verify_p2p.py           2인 실시간 흐름 4게임 검증 (테스트용 루프백 전송)
│  ├─ verify_network.py       실제 PeerJS CDN·시그널링 방 생성 / Firebase 분기 확인
│  ├─ verify_levels.py        푸시푸시 15개 레벨 최적해(par) 독립 검증
│  ├─ screenshots/            검증 스크린샷 30여 장
│  └─ test_report*.json       검증 결과 JSON
├─ tools/make_icons.py        앱 아이콘 생성 스크립트
└─ DEPLOY.md                  호스팅(GitHub Pages/Netlify) & APK 배포 안내
```

---

## 2. 자동 업데이트 구조 (APK 재설치 없음)

1. 런처 `index.html` 은 열릴 때마다 `games/manifest.json?v=<timestamp>` 를 `cache: 'no-store'` 로 받아
   게임 카드를 그립니다. (`weekAdded`·`badge`·`players`·`stages` 등은 manifest 값 그대로 표시)
2. APK(`MainActivity`)는 항상 `https://kimtaeyoun0917.github.io/kids-puzzle-arcade/` 를
   `?app=1&v=1.0.0&t=<timestamp>` 로 불러오고(`WebSettings.LOAD_DEFAULT`),
   사이트 주소의 모든 GET 요청을 **네트워크 우선 + `Cache-Control: no-cache`** 로 직접 받아옵니다.
3. 그래서 피클이 **새 게임 HTML을 추가하고 `games/manifest.json`만 갱신해 배포하면**
   아이들 폰의 앱을 다시 설치하지 않아도 다음 실행부터 새 게임 카드가 자동으로 나타납니다.
4. 네트워크가 없거나 아직 원격 배포 전(404 등)이면 APK `assets/www/` 내장 스냅샷을
   **같은 https 주소**로 응답합니다. (`fetch('games/manifest.json')` 도 같은 출처라 그대로 동작,
   오프라인에서도 이전에 모은 별점·진행도 `localStorage` 유지)
   이때 런처 상단에 “📦 내장된 게임으로 실행 중” 안내 띠가 보입니다.
5. 네트워크가 아예 없으면 내장 `assets/offline.html` 오프라인 안내 화면이 먼저 뜨고,
   **[🎮 내장 게임으로 놀기]** / **[🔄 다시 연결하기]** 버튼을 제공합니다.

### 새 게임 추가하는 법 (피클용)
1. `games/<새-id>/index.html` (+ `style.css`, `game.js`)을 만든다.
   공용 스크립트는 `../../shared/theme.css`, `../../shared/audio.js`, `../../shared/storage.js`,
   `../../shared/ui.js`, `../../shared/multiplayer.js` 를 불러오고, 상단에 아케이드로 돌아가는
   `<a class="btn-back" href="../../index.html">◀ 아케이드</a>` 와 `.sound-btn` 을 둔다.
2. `games/manifest.json` 의 `games` 배열에 항목을 추가하고 `updatedAt`·`weekLabel`·`version` 을 갱신한다.
   ```json
   {
     "id": "new-game-id",
     "title": "새 게임 제목",
     "subtitle": "한 줄 소개",
     "icon": "🎈",
     "badge": "NEW",
     "players": "1인",              // "1인" | "1~2인 협동" | "1~2인 대결"
     "path": "games/new-game-id/index.html",
     "stages": 10,
     "stagesLabel": "10스테이지",
     "weekAdded": "2026-12-31",
     "theme": ["#a1e8ff", "#5cc8ff"],
     "accent": "#3aa8ff",
     "starsMax": 30
   }
   ```
   `starsMax` 는 그 게임에서 모을 수 있는 최대 별 수(일반적으로 `1인 스테이지 수 × 3`).
   런처의 “모은 별 x / y” 계산에 쓰인다.
3. 웹 호스팅에 push/배포만 하면 **APK 재설치 없이** 다음 실행부터 자동 반영.
   오프라인 내장 스냅샷까지 최신으로 만들려면 `bash android/build-apk.sh` 로 APK만 다시 빌드(같은 키로 덮어 설치).

---

## 3. 게임 5종 (2026-12-24)

| 게임 | 플레이 | 스테이지 | 핵심 내용 |
| --- | --- | --- | --- |
| 🧩 **움직이는 동물·캐릭터 퍼즐** (`moving-puzzle`) | 1~2인 대결 | 1인 **8단계** (2×2→4×4) / 2인 레이스 **3판 2선승** | 정적 그림이 아니라 **HTML5 Canvas로 매 프레임 살아 움직이는 장면**(깜빡임·귀 쫑긋·팔 흔들기·드레스·리본 살랑·떠다니는 하트·별·꽃잎)을 원본 캔버스에 그린 뒤 조각으로 잘라 맞추는 퍼즐. 동물 4종(🐰 깡총 아기 토끼, 🐱 윙크 아기 고양이, 🐼 대나무 냠냠 판다, 🐶 산책 강아지) + 여자 캐릭터 4종(👸 별빛 드레스 공주, 🧚‍♀️ 꽃요정 소녀, 🪄 마법소녀 루나, 🎀 리본 발레리나). 기본 **톡톡 교환**(두 조각 바꾸기) 모드 + **🕳 빈칸 슬라이딩** 모드 전환. 👀 그림 보기(원본 2초 미리보기), 완성하면 캐릭터가 크게 춤추며 축하. 적게 움직일수록 별 1~3개(최대 24개). 2인: 호스트가 같은 그림·같은 시드의 섞인 배치를 보내고 진행률(%)을 실시간 대결, 먼저 완성하면 1승. |
| ⚡ **별빛 찰나 대결** (`star-reflex`) | 1~2인 대결 | 1인 AI **Lv.1~10** / 2인 | “준비…” → **지금!!** 신호에 먼저 터치하는 반응속도 대결. Lv.6부터 **보라색 가짜 신호(“아니야! ✖”)** 등장(가짜에 누르면 페인트!). AI 반응속도 Lv.1 약 0.95초 → Lv.10 약 0.20초, 3판 2선승. 2인은 호스트가 신호 타이밍을 결정하고 각 기기에서 표시된 순간부터 반응시간을 측정해 공정하게 비교. |
| 📦 **푸시푸시! 창고 퍼즐** (`push-push`) | 1~2인 협동 | 1인 **10단계** / 2인 협동 **5단계** | 소코반. 상자를 밀어 별칸(⭐)에 넣기. 1인: 이동·되돌리기(무제한)·다시 하기·별점 저장, 최적해(par) 대비 이동 수로 별 1~3개. 2인 협동: 연아(핑크)·연우(블루)가 각자 폰에서 자기 캐릭터를 동시에 움직이고, **두 별 스위치를 동시에 밟아야 별문이 열려요**(한 번 열리면 유지). 상자를 별칸에 모두 넣고 둘 다 출구(🌈)로 들어가면 클리어. 호스트가 상태를 관리하고 게스트는 이동/되돌리기/다시 하기를 요청, 재연결 시 호스트가 전체 상태를 다시 보냄. 15개 레벨 모두 BFS/A* 로 풀이 및 par 검증 완료. |
| 💧 **길 잇기 파이프** (`pipe-connect`) | 1~2인 대결 | 1인 **10단계** / 2인 레이스 **3판 2선승** | 💧(왼쪽 위)→🌈(오른쪽 아래) 길이 이어지도록 파이프를 터치로 90° 회전. 랜덤 DFS 신장 트리에서 경로를 뽑아 시작·끝·꺾임·직선·미끼 파이프를 만들고, 이어지는 파이프는 **반짝파랑 물길**로 빛남. 3×3 → 5×5, 경로 길이·기준 돌리기 수로 별점. 2인: 호스트가 시드·판 크기를 보내 두 기기에 **똑같은 퍼즐**을 생성, 회전할 때마다 상대 **진행률(%)** 이 실시간 표시되며 먼저 ⇒🌈 를 이으면 1승. |
| 🍬 **냠냠 별사탕 뒤집기** (`candy-flip`) | 1~2인 대결 | 1인 **8단계** (4×2→4×5) / 2인 4×4 | 기억력 카드 짝맞추기. 1인: 4×2(8장) → 4×3(12장) → 4×4(16장) → 4×5(20장), 크기별 ‘연습/도전’ 2단계씩 총 8단계(처음 외우는 시간 점점 짧아짐). 실수 횟수로 별점(⭐⭐⭐), 최고 시간·실수 저장. 2인: 4×4(8쌍) 판에서 **번갈아** 두 장씩 뒤집기, 짝을 맞추면 +1점 & 한 번 더, 틀리면 상대에게 턴 넘김, 점수가 높은 사람이 승리(호스트가 턴·점수 관리, 재대결 시 시작 순서 번갈이). |

### 공통 디자인·사운드·저장
- 파스텔·비비드 닌텐도풍 카툰 UI, 커비풍 동글동글 `blob` 캐릭터(연아=핑크, 연우=블루), 큰 터치 버튼(최소 44~66px), 390×844 모바일 세로 화면 기준 설계·검증.
- **Web Audio API** 로 합성한 귀여운 8비트/카툰 효과음 15종(터치·회전·밀기·충돌·반짝·매치·미스·출발·가짜·승리·완료·패배 등). 상단바 🔊 버튼으로 음소거(설정 `localStorage` 유지). 외부 음원 파일 없음.
- 진행도는 `localStorage['arcade_progress_v1']` 에 게임별 `stars`, `best`(최고 기록), 마지막 플레이어 이름/색으로 저장. 런처는 게임별 별점 합계를 읽어 카드와 상단 “모은 별 x / y” 에 표시.

---

## 4. 실시간 2인 통신 (`shared/multiplayer.js`)

- **기본값: PeerJS(WebRTC)** — CDN(unpkg → jsDelivr)에서 불러오고, 실패하면 내장 `shared/vendor/peerjs.min.js` 로 대체.
  - 로비: 닉네임 **🌸 연아 / ⭐ 연우** 빠른 선택(직접 입력 가능), 4자리 숫자 방 코드(🎲 새 코드), 방 만들기 / 코드 입력 참가.
  - 연결 상태 표시(연결 중·대기 중·연결됨·재연결 중·오류), 4자리 방 코드 표시, 핑/와치독(12초 무응답 시 재연결), 게스트 자동 재연결(1.8초 간격), 호스트 시그널 `peer.reconnect()`.
  - 둘 다 **준비 완료** 를 누르면 게임 시작. 연결된 뒤 방 코드 화면에서 😆🥰😱👏🍬⭐💪😴 이모지 리액션(상대 화면에 떠오르는 이모지 + 소리).
  - 플레이 중 상단 컴팩트 바: 연결 상태(초록 점 + 상대 이름) · 방 코드 · 이모지 4개 · 나가기.
  - 방 코드 충돌(`unavailable-id`), 없는 방(`peer-unavailable`), 인터넷 오류·시간 초과 등은 아이들이 읽을 수 있는 한국어 안내로 표시.
- **Firebase Realtime Database 옵션** — `shared/config.js` 의 `FIREBASE_DB_URL` 을 비워 두지 않고 프로젝트 주소(예: `https://my-arcade-default-rtdb.firebaseio.com`)를 넣으면
  REST(PUT/PATCH/DELETE) + SSE(EventSource) 로 같은 `Session` 인터페이스를 사용합니다.
  `arcade_rooms/<4자리 코드>/` 아래 `meta`, `players`, `messages` 만 읽고 씁니다.
  Firestore가 아닌 **Realtime Database** 이며, 보안 규칙에서 `arcade_rooms` 경로 읽기/쓰기를 허용해야 합니다.
  *(현재 `FIREBASE_DB_URL` 미설정 상태라 실제 Firebase 서버 연결은 미검증입니다.)*
- **로컬 루프백 전송 (?mp=loopback)** — 개발·자동검증 전용. 같은 브라우저 출처의 두 창이 `BroadcastChannel('kpa_loop_<코드>')` 로 연결되어, WebRTC 없이도 2인 게임 로직·메시지·상태 동기화를 끝까지 검증할 수 있습니다.
  기본(쿼리 없음)은 항상 PeerJS 입니다. (`ARCADE_CONFIG.TRANSPORT = 'loopback'` 으로도 켤 수 있음 — 배포 시 설정하지 마세요.)

### 2인 모드별 프로토콜 요약
- **star-reflex**: 호스트가 라운드·가짜 신호·`go` 신호를 브로드캐스트(`sr:round`, `sr:signal`, `sr:tap`, `sr:result`, `sr:replay`, `sr:rematch`). 각 기기는 신호가 화면에 표시된 순간부터 반응시간(ms)을 재고, 호스트가 승자를 판정해 양쪽에 결과를 보냄. 라운드 2부터 가짜 신호가 나올 수 있음.
- **push-push**: 호스트가 스테이지를 만들고(`pp:load`), 게스트 입력(`pp:move`)을 호스트가 검증·적용한 뒤 전체 상태(`pp:sync`)를 브로드캐스트. 게스트 되돌리기(`pp:undo`)·다시 하기(`pp:restart`), 클리어(`pp:clear`)도 호스트가 중재.
- **pipe-connect**: 호스트가 라운드마다 `{rows, cols, seed, minPath}` 를 보내 양쪽이 동일 퍼즐 생성(`pc:round`). 회전할 때마다 `pc:progress` 로 진행률 동기화, 먼저 이으면 `pc:done` → 호스트가 승자 판정(`pc:result`). 3판 2선승, 매치 후 `pc:rematch`.
- **candy-flip**: 호스트가 16장 덱·선공을 보내고(`cf:start`), 게스트 뒤집기 요청(`cf:flip`)을 호스트가 검증. 매 카드/매칭/턴 전환마다 `cf:state` 전체 동기화, 완료 시 양쪽 모달.
- **moving-puzzle**: 호스트가 라운드마다 `{theme, rows, cols, seed}` 를 보내 양쪽이 같은 섞인 배치를 만들어요(`mv:round`). 조각을 바꿀 때마다 `mv:progress` 로 진행률을 동기화하고, 먼저 완성하면 `mv:done` → 호스트가 승자 판정(`mv:result`). 3판 2선승, 매치 후 `mv:rematch`.

---

## 5. Android APK (`downloads/kids_puzzle_arcade.apk`)

| 항목 | 값 |
| --- | --- |
| 패키지명 | `com.kimtaeyoun.kidspuzzle` |
| 앱 이름 | 별빛 퍼즐 아케이드 |
| 버전 | versionCode 1 / versionName 1.0.0 |
| 최소 SDK / 타깃 | Android 7.0(API 24) / API 34 |
| 권한 | INTERNET, ACCESS_NETWORK_STATE, VIBRATE |
| 기본 주소 | `https://kimtaeyoun0917.github.io/kids-puzzle-arcade/?app=1&v=1.0.0&t=<timestamp>` |
| 서명 키 | `work/kids-puzzle-arcade/android/kids-puzzle-arcade.keystore` (alias `kidspuzzle`, storepass `kids-puzzle-arcade-2026`, RSA 2048) — 다른 앱 키들과 별개 |
| 인증서 SHA-256 | `40f6b7698e063e459f6d22ff3eb0364af29a636a1e30d32bb7cbdfefcd05ece1` |
| 서명 | APK Signature Scheme v2·v3 검증 통과 (`apksigner verify` → Verifies) |

- **전체화면 WebView**: NoActionBar + 몰입형 전체화면, 세로 고정, 화면 켜짐 유지, 외부 링크 차단(사이트 주소만 앱 안에서 열림).
- **캐시 우회**: `WebSettings.LOAD_DEFAULT` + 실행 시 `?v=<timestamp>`, 모든 사이트 요청을 가로채 네트워크에서 `Cache-Control: no-cache` 로 직접 GET.
- **오프라인/배포 전 동작**: 네트워크가 없으면 `assets/offline.html` 안내 화면 → [내장 게임으로 놀기] 로 APK 내장 웹앱 스냅샷(`assets/www/`)을 같은 https 주소로 서빙. 아직 GitHub Pages에 배포하지 않았어도(404 → 내장 스냅샷) APK를 설치하면 바로 4개 게임을 놀 수 있고, 배포 후에는 다음 실행부터 최신 웹앱을 자동으로 불러옵니다.
- **재빌드**:
  ```bash
  bash /workspace/work/kids-puzzle-arcade/android/build-apk.sh
  # → /workspace/downloads/kids_puzzle_arcade.apk (서명·검증·assets 확인까지 자동)
  ```
  기존 키를 유지하므로 새 버전은 기존 설치 위에 덮어 설치됩니다. (키를 잃으면 업데이트 불가!)

---

## 6. 검증 결과 요약 (2026-12-24)

> 이 컨테이너에는 Node·Playwright가 없어, Playwright Python + Chromium headless shell을 로컬에 준비해 사용했습니다.
> 실행 환경: `LD_LIBRARY_PATH=/workspace/.pwlibs/usr/lib/x86_64-linux-gnu PLAYWRIGHT_BROWSERS_PATH=/workspace/.cache/ms-playwright TMPDIR=/workspace/tmp`

| 검증 | 스크립트 | 결과 |
| --- | --- | --- |
| 런처·4게임 렌더링, 실제 클릭으로 1스테이지 클리어, 390×844 레이아웃, JS 콘솔 에러 없음, `manifest.json` 동적 로드, 오프라인 화면 | `tests/verify_ui.py` | **8 / 8 통과** (`tests/test_report.json`) |
| 2인 실시간 흐름 4게임 (루프백 전송, 두 창) — 찰나 대결 2:0 승리·재대결·게스트 라운드 승리 / 푸시푸시 1·2단계 실제 풀이·되돌리기 동기화 / 파이프 3판 2선승·진행률 동기화 / 별사탕 턴제·점수·턴 넘김·8쌍 완료 | `tests/verify_p2p.py` | **5 / 5 통과** (`tests/test_report_p2p.json`) |
| 실제 네트워크: PeerJS CDN 로드 + 시그널링 방 생성, 없는 방 코드 오류 처리, Firebase 설정 분기 | `tests/verify_network.py` | **3 / 3 통과** (`tests/test_report_network.json`) |
| 푸시푸시 1인 10단계 + 협동 5단계 최적해(par) 독립 검증 | `tests/verify_levels.py` | **15 / 15 통과** (`tests/test_report_levels.json`) |
| 파이프 10단계 생성 검증 (경로 길이≥minPath, 초기 0% 정렬, 기준 돌리기 수) | `tests/verify_ui.py` 상세 | 10단계 모두 통과 |
| APK 서명·패키지·권한·assets 포함 확인 | `android/build-apk.sh` | 통과 (`apksigner verify` → Verifies) |

### 아직 확인하지 못한 것 (솔직하게)
1. **원격 호스팅 연결 전**: `https://kimtaeyoun0917.github.io/kids-puzzle-arcade/` 에 아직 배포하지 않았습니다. `DEPLOY.md` 절차로 배포만 하면 APK가 자동으로 최신 웹앱을 불러옵니다. 배포 전에는 APK가 내장 스냅샷으로 동작합니다.
2. **실제 두 폰 간 PeerJS WebRTC 데이터 채널**: 시그널링(방 생성)·CDN 로드는 확인했지만, 이 샌드박스의 헤드리스 Chromium은 WebRTC UDP/ICE가 차단(`ICE failed`)되어 실제 P2P 데이터 채널 개통은 여기서 확인할 수 없었습니다. 대신 게임 로직·프로토콜은 루프백 전송으로 두 창에서 끝까지 검증했습니다. 실제 폰(같은/다른 Wi‑Fi, 이동통신)에서 첫 연결 확인이 필요합니다. (일부 학교/회사 Wi‑Fi는 UDP를 막을 수 있어, 그런 망에서는 `FIREBASE_DB_URL` 옵션이 대안입니다.)
3. **Firebase RTDB 모드**: 코드 경로는 구현·전송 분기 확인했지만 실제 프로젝트 주소를 설정해 연결해 보지는 않았습니다. 사용 시 RTDB 규칙에 `arcade_rooms` 읽기/쓰기 허용이 필요합니다.
4. **실기기 APK 설치·터치·소리·진동**: APK 빌드·서명·정적 검증까지 완료했으며 실제 안드로이드 기기 설치 테스트는 하지 않았습니다. (아이들 폰 설치·실동작은 사용자 확인 몫)
5. **호스팅 URL이 바뀔 경우** (예: Netlify 주소로 변경): `MainActivity.java` 의 `SITE_HOST`/`SITE_PATH`/`BASE_URL` 과 `shared/config.js` 의 `GITHUB_PAGES_URL`, `games/manifest.json` 경로는 상대 경로라 그대로 동작; APK의 기본 URL만 바꿔 재빌드하면 됩니다.
