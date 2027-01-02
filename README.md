# 🌟 별빛 퍼즐 아케이드 (Kids Puzzle Arcade)

초등학생 아이들을 위한
**닌텐도·커비풍 퍼즐 미니게임 아케이드 웹앱 + Android WebView APK**입니다.

- 웹앱 소스: `work/kids-puzzle-arcade/`
- 게임 **7종** — 1~5번째(2026-12-24) + 6번째 **🧱 블록 블라스트** (2026-12-30, v1.2.0) + 7번째 **🐱 미야오도쿠** (2027-01-02, v1.4.0)
- Android APK: `downloads/kids_puzzle_arcade.apk` / `KidsPuzzleArcade_v1.4.0.apk` (`com.kimtaeyoun.kidspuzzle`, v1.4.0, versionCode 4)
- 웹 주소: `https://kimtaeyoun0917.github.io/kids-puzzle-arcade/` (GitHub Pages)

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
│  ├─ meowdoku/               🐱 미야오도쿠 (고양이 영역 퍼즐 · 20스테이지 5×5→8×8 / 무한 레벨 / 오늘의 퍼즐 / 2~6인 레이스·응원) — core.js(생성기·솔버), stages.js, game.js, style.css
│  ├─ block-blast/            🧱 블록 블라스트 (8×8 블록 퍼즐 · 1인 10스테이지 💎 보석 모으기 / 클래식 무한 / 2인 90초·1000점 레이스)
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
│  ├─ verify_blockblast.py    🧱 블록 블라스트 1인 검증 (드래그·터치 오프셋·줄 클리어·콤보·스테이지·클래식·로비)
│  ├─ verify_blockblast_p2p.py 🧱 블록 블라스트 2인 대결 검증 (90초 점수 대결·1000점 레이스·재대결)
│  ├─ verify_meowdoku.py     🐱 미야오도쿠 UI·기능·반응형 5종 검증
│  ├─ verify_meowdoku_levels.py 스테이지 20개·생성기 100개·데일리 14일·무한 30레벨 유일해 독립 검증
│  ├─ verify_meowdoku_mp.py  🐱 미야오도쿠 2인 대결 레이스·3인 응원 모드 루프백 검증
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
   `?app=1&v=1.2.0&t=<timestamp>` 로 불러오고(`WebSettings.LOAD_DEFAULT`),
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

## 3. 게임 7종 (2027-01-02 · v1.4.0)

> v1.3.0(2026-12-31)부터 모든 게임이 초대코드 2~6인 멀티플레이·💖 응원 모드·태블릿 반응형을 지원합니다.

| 게임 | 플레이 | 스테이지 | 핵심 내용 |
| --- | --- | --- | --- |
| 🐱 **미야오도쿠** (`meowdoku`) | 1~6인 대결·응원 | 1인 **20스테이지** (5×5×5 → 6×6×5 → 7×7×5 → 8×8×5) / ♾️ 무한 레벨 / 📅 오늘의 퍼즐(날짜 시드) / 레이스 | 색으로 나뉜 영역마다 고양이 **정확히 1마리**, 가로줄·세로줄마다 1마리, 고양이끼리 **8방향 인접 금지**(퀸즈 퍼즐 계열). 빈 칸 **한 번 탭 = ❌**, **두 번 톡톡(더블탭) = 🐱**, 하단 도구로 **❓ 추리 메모**·**💡 힌트(논리적 이유 한국어 표시)**·**↩️ 되돌리기**·**🔄 다시 하기**. 고양이를 맞게 놓으면 같은 색 영역·행·열·주변 8칸에 **자동 X**(설정에서 ON/OFF, 기본 ON). 틀린 칸에 놓으면 **하트 -1** + 위반한 규칙 배지 강조·주변 경고 반짝임, 하트 3개 소진 시 재시도. 놓을 때마다 **유일해(해 1개)** 를 백트래킹 솔버로 검증(스테이지 20개·생성기 전부). 스테이지 별점 3개(실수·힌트 0이면 3별)·무한 최고 레벨·데일리 완료 저장. 멀티: 같은 보드 레이스(진행률 placed/N·남은 하트 실시간, 먼저 완성 1위), 💖 응원 모드는 팀 별빛 게이지·응원 스티커. |
| 🧱 **블록 블라스트** (`block-blast`) | 1~6인 대결 | 1인 **10단계** (💎 보석 3~8개·목표 점수) / 클래식 무한 / 대결 | 8×8 판에 아래 3개 블록을 **끌어다 놓기**(터치 시 조각이 손끝보다 56px 위로 떠서 손가락에 가리지 않고, 보드에 놓일 자리 고스트 프리뷰 + 완성될 줄 반짝 강조, 놓을 수 없으면 튕겨 돌아감). 블록 34종(1×1~1×5, 2×2, 3×3, L·J·T·S·Z·십자·2×3). 가로/세로 한 줄을 가득 채우면 **파티클·점수 팝업**과 함께 터지고, 한 번에 여러 줄은 **더블/트리플/쿼드**, 연속으로 터뜨리면 **콤보 배수(최대 ×3)**. 3개를 다 놓으면 새 3개, 놓을 자리가 없으면 게임 오버. **스테이지**: 💎 보석 칸이 있는 줄을 터뜨려 보석을 모두 모으고 목표 점수 달성 → 별 1~3개(점수 구간별)·최고 점수 저장. **클래식**: 끝까지 최고 점수 도전. **2인**: 4자리 방 코드 → 3·2·1 카운트다운 → ⏱ **90초 점수 대결** 또는 🏁 **먼저 1000점 레이스**, 상대 점수 실시간 표시, 재대결. |
| 🧩 **움직이는 동물·캐릭터 퍼즐** (`moving-puzzle`) | 1~2인 대결 | 1인 **8단계** (2×2→4×4) / 2인 레이스 **3판 2선승** | 정적 그림이 아니라 **HTML5 Canvas로 매 프레임 살아 움직이는 장면**(깜빡임·귀 쫑긋·팔 흔들기·드레스·리본 살랑·떠다니는 하트·별·꽃잎)을 원본 캔버스에 그린 뒤 조각으로 잘라 맞추는 퍼즐. 동물 4종(🐰 깡총 아기 토끼, 🐱 윙크 아기 고양이, 🐼 대나무 냠냠 판다, 🐶 산책 강아지) + 여자 캐릭터 4종(👸 별빛 드레스 공주, 🧚‍♀️ 꽃요정 소녀, 🪄 마법소녀 루나, 🎀 리본 발레리나). 기본 **톡톡 교환**(두 조각 바꾸기) 모드 + **🕳 빈칸 슬라이딩** 모드 전환. 👀 그림 보기(원본 2초 미리보기), 완성하면 캐릭터가 크게 춤추며 축하. 적게 움직일수록 별 1~3개(최대 24개). 2인: 호스트가 같은 그림·같은 시드의 섞인 배치를 보내고 진행률(%)을 실시간 대결, 먼저 완성하면 1승. |
| ⚡ **별빛 찰나 대결** (`star-reflex`) | 1~2인 대결 | 1인 AI **Lv.1~10** / 2인 | “준비…” → **지금!!** 신호에 먼저 터치하는 반응속도 대결. Lv.6부터 **보라색 가짜 신호(“아니야! ✖”)** 등장(가짜에 누르면 페인트!). AI 반응속도 Lv.1 약 0.95초 → Lv.10 약 0.20초, 3판 2선승. 2인은 호스트가 신호 타이밍을 결정하고 각 기기에서 표시된 순간부터 반응시간을 측정해 공정하게 비교. |
| 📦 **푸시푸시! 창고 퍼즐** (`push-push`) | 1~2인 협동 | 1인 **10단계** / 2인 협동 **5단계** | 소코반. 상자를 밀어 별칸(⭐)에 넣기. 1인: 이동·되돌리기(무제한)·다시 하기·별점 저장, 최적해(par) 대비 이동 수로 별 1~3개. 2인 협동: 아이1(핑크)·아이2(블루)가 각자 폰에서 자기 캐릭터를 동시에 움직이고, **두 별 스위치를 동시에 밟아야 별문이 열려요**(한 번 열리면 유지). 상자를 별칸에 모두 넣고 둘 다 출구(🌈)로 들어가면 클리어. 호스트가 상태를 관리하고 게스트는 이동/되돌리기/다시 하기를 요청, 재연결 시 호스트가 전체 상태를 다시 보냄. 15개 레벨 모두 BFS/A* 로 풀이 및 par 검증 완료. |
| 💧 **길 잇기 파이프** (`pipe-connect`) | 1~2인 대결 | 1인 **10단계** / 2인 레이스 **3판 2선승** | 💧(왼쪽 위)→🌈(오른쪽 아래) 길이 이어지도록 파이프를 터치로 90° 회전. 랜덤 DFS 신장 트리에서 경로를 뽑아 시작·끝·꺾임·직선·미끼 파이프를 만들고, 이어지는 파이프는 **반짝파랑 물길**로 빛남. 3×3 → 5×5, 경로 길이·기준 돌리기 수로 별점. 2인: 호스트가 시드·판 크기를 보내 두 기기에 **똑같은 퍼즐**을 생성, 회전할 때마다 상대 **진행률(%)** 이 실시간 표시되며 먼저 ⇒🌈 를 이으면 1승. |
| 🍬 **냠냠 별사탕 뒤집기** (`candy-flip`) | 1~2인 대결 | 1인 **8단계** (4×2→4×5) / 2인 4×4 | 기억력 카드 짝맞추기. 1인: 4×2(8장) → 4×3(12장) → 4×4(16장) → 4×5(20장), 크기별 ‘연습/도전’ 2단계씩 총 8단계(처음 외우는 시간 점점 짧아짐). 실수 횟수로 별점(⭐⭐⭐), 최고 시간·실수 저장. 2인: 4×4(8쌍) 판에서 **번갈아** 두 장씩 뒤집기, 짝을 맞추면 +1점 & 한 번 더, 틀리면 상대에게 턴 넘김, 점수가 높은 사람이 승리(호스트가 턴·점수 관리, 재대결 시 시작 순서 번갈이). |

### 공통 디자인·사운드·저장
- 파스텔·비비드 닌텐도풍 카툰 UI, 커비풍 동글동글 `blob` 캐릭터(아이1=핑크, 아이2=블루), 큰 터치 버튼(최소 44~66px), 390×844 모바일 세로 화면 기준 설계·검증.
- **Web Audio API** 로 합성한 귀여운 8비트/카툰 효과음 15종(터치·회전·밀기·충돌·반짝·매치·미스·출발·가짜·승리·완료·패배 등). 상단바 🔊 버튼으로 음소거(설정 `localStorage` 유지). 외부 음원 파일 없음.
- 진행도는 `localStorage['arcade_progress_v1']` 에 게임별 `stars`, `best`(최고 기록), 마지막 플레이어 이름/색으로 저장. 런처는 게임별 별점 합계를 읽어 카드와 상단 “모은 별 x / y” 에 표시.

---

## 4. 실시간 2인 통신 (`shared/multiplayer.js`)

- **기본값: PeerJS(WebRTC)** — CDN(unpkg → jsDelivr)에서 불러오고, 실패하면 내장 `shared/vendor/peerjs.min.js` 로 대체.
  - 로비: 닉네임 **🌸 아이1 / ⭐ 아이2** 빠른 선택(직접 입력 가능), 4자리 숫자 방 코드(🎲 새 코드), 방 만들기 / 코드 입력 참가.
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
- **meowdoku**: 호스트가 라운드마다 스테이지 번호를 보내 양쪽이 **똑같은 퍼즐**을 시작(`md:start`). 고양이를 놓거나 하트를 잃을 때마다 `md:progress {placed, hearts, done, out}` → 호스트가 실시간 순위표(`md:standings`)를 브로드캐스트하고, 모두 완성/탈락하면 완성 순서·진행률·하트로 순위를 정해 `md:result` 로 결과 모달. 매치 후 `md:rematch`. 💖 응원 모드는 `createCheerKit` 의 팀 별빛 게이지(진행률 평균 + 응원 보너스)·응원 스티커를 그대로 사용합니다.
- **block-blast**: 호스트가 `{mode:'timed'|'race', duration:90, target:1000}` 를 보내 양쪽이 같은 조건으로 자기 판을 시작(`bb:start`, 앱 안에서 3·2·1 카운트다운 후 시작). 블록을 놓을 때마다 `bb:progress {score}` 로 상대 점수를 실시간 표시, 목표 달성(레이스)이나 시간 종료(타이머) 때 `bb:done {score}` → 호스트가 승자 판정(`bb:result {winner, score}`)해 양쪽에 결과 모달. 매치 후 `bb:rematch`. 2인에서는 판이 막히면 점수를 유지한 채 판과 블록 3개를 새로 받습니다. 로비에서 호스트가 대결 방식(⏱ 90초 / 🏁 1000점 레이스)을 고릅니다.

---

## 5. Android APK (`downloads/kids_puzzle_arcade.apk`)

| 항목 | 값 |
| --- | --- |
| 패키지명 | `com.kimtaeyoun.kidspuzzle` |
| 앱 이름 | 별빛 퍼즐 아케이드 |
| 버전 | versionCode 4 / versionName 1.4.0 |
| 최소 SDK / 타깃 | Android 7.0(API 24) / API 34 |
| 권한 | INTERNET, ACCESS_NETWORK_STATE, VIBRATE |
| 기본 주소 | `https://kimtaeyoun0917.github.io/kids-puzzle-arcade/?app=1&v=1.4.0&t=<timestamp>` |
| 서명 키 | `work/kids-puzzle-arcade/android/kids-puzzle-arcade.keystore` (alias `kidspuzzle`, storepass `kids-puzzle-arcade-2026`, RSA 2048) — 다른 앱 키들과 별개 |
| 인증서 SHA-256 | `40f6b7698e063e459f6d22ff3eb0364af29a636a1e30d32bb7cbdfefcd05ece1` |
| 서명 | APK Signature Scheme v2·v3 검증 통과 (`apksigner verify` → Verifies) |

- **전체화면 WebView**: NoActionBar + 몰입형 전체화면, 세로 고정, 화면 켜짐 유지, 외부 링크 차단(사이트 주소만 앱 안에서 열림).
- **캐시 우회**: `WebSettings.LOAD_DEFAULT` + 실행 시 `?v=<timestamp>`, 모든 사이트 요청을 가로채 네트워크에서 `Cache-Control: no-cache` 로 직접 GET.
- **오프라인/배포 전 동작**: 네트워크가 없으면 `assets/offline.html` 안내 화면 → [내장 게임으로 놀기] 로 APK 내장 웹앱 스냅샷(`assets/www/`, 최신 7게임)을 같은 https 주소로 서빙. 배포된 웹앱(위 주소)에는 다음 실행부터 최신 웹앱이 자동으로 반영됩니다.
- **재빌드**:
  ```bash
  bash /workspace/work/kids-puzzle-arcade/android/build-apk.sh
  # → /workspace/downloads/kids_puzzle_arcade.apk (서명·검증·assets 확인까지 자동)
  ```
  기존 키를 유지하므로 새 버전은 기존 설치 위에 덮어 설치됩니다. (키를 잃으면 업데이트 불가!)

---

## 6. 검증 결과 요약 (2026-12-30 · v1.2.0)

> 이 컨테이너에는 Node·Playwright가 없어, Playwright Python + Chromium headless shell을 로컬에 준비해 사용했습니다.
> 실행 환경: `LD_LIBRARY_PATH=/workspace/.pwlibs/usr/lib/x86_64-linux-gnu PLAYWRIGHT_BROWSERS_PATH=/workspace/.cache/ms-playwright TMPDIR=/workspace/tmp`

| 검증 | 스크립트 | 결과 |
| --- | --- | --- |
| **🐱 미야오도쿠 유일해** — 스테이지 20개(5×5~8×8)·생성기 100개·데일리 14일·무한 30레벨 독립 Python 솔버 검증 + 결정성 | `tests/verify_meowdoku_levels.py` | **3 / 3 통과** (`tests/test_report_meowdoku_levels.json`) |
| **🐱 미야오도쿠 UI·기능·반응형** — 런처 7번째 카드 / 탭 X·되돌리기·❓메모·더블탭 고양이·자동 X 토글 / 오답 규칙 1·2·3 배지 + 하트 / 게임 오버·재시도 / 힌트·Undo·Reset / 레벨 클리어·별 3개 저장 / 7×7·8×8 / 데일리 8×8 / 무한 레벨 / 설정·도움말 / 멀티 로비 / 390×844·844×390·768×1024·1024×768·1280×800 | `tests/verify_meowdoku.py` | **12 / 12 통과** (`tests/test_report_meowdoku.json`) |
| **🐱 미야오도쿠 멀티플레이**(루프백) — 2인 대결 레이스(같은 보드·실시간 진행률/하트·게스트 1위·재대결 6×6·호스트 나감 안내) / 3인 💖 응원 모드(팀 게이지·응원 스티커 +2%·팀 성공·한 번 더 함께) | `tests/verify_meowdoku_mp.py` | **2 / 2 통과** (`tests/test_report_meowdoku_mp.json`) |
| **🧱 블록 블라스트 1인** — 런처 6게임·manifest v1.2.0·금지어 0건 / 메뉴·10스테이지·로비 모드 버튼·사운드 / 실제 마우스 드래그(고스트 프리뷰·스냅) / 놓을 수 없는 칸·보드 밖 드롭 튕김 / 터치(pointerType=touch) 손끝 56px 위 오프셋 / 가로·세로 줄 클리어·파티클·점수 팝업 / 더블+콤보×3 540점 / 보석 클리어 / 스테이지 클리어·별점 저장·다음 스테이지 / 클래식 게임 오버·최고 점수 / 2인 로비 / 기존 5게임 회귀 | `tests/verify_blockblast.py` | **12 / 12 통과** (`tests/test_report_blockblast.json`) |
| **🧱 블록 블라스트 2인** (루프백 두 창) — 90초 점수 대결: 연결·실시간 점수 동기화·시간 종료·호스트 승리·게스트 재대결 요청 / 1000점 레이스: 카운트다운 입력 차단·게스트 선착순 승리 / 배너·모달 화면 밖 넘침 없음 | `tests/verify_blockblast_p2p.py` | **2 / 2 통과** (`tests/test_report_blockblast_p2p.json`) |
| 런처·5게임 렌더링, 실제 클릭으로 1스테이지 클리어, 390×844 레이아웃, JS 콘솔 에러 없음, `manifest.json` 동적 로드, 오프라인 화면 (12-24 기준, 5게임) | `tests/verify_ui.py` | 8 / 8 통과 (`tests/test_report.json`) |
| 2인 실시간 흐름 4게임 (루프백 전송, 두 창) — 찰나 대결 2:0 승리·재대결·게스트 라운드 승리 / 푸시푸시 1·2단계 실제 풀이·되돌리기 동기화 / 파이프 3판 2선승·진행률 동기화 / 별사탕 턴제·점수·턴 넘김·8쌍 완료 (12-24 기준) | `tests/verify_p2p.py` | 5 / 5 통과 (`tests/test_report_p2p.json`) |
| 실제 네트워크: PeerJS CDN 로드 + 시그널링 방 생성, 없는 방 코드 오류 처리, Firebase 설정 분기 | `tests/verify_network.py` | **3 / 3 통과** (`tests/test_report_network.json`) |
| 푸시푸시 1인 10단계 + 협동 5단계 최적해(par) 독립 검증 | `tests/verify_levels.py` | **15 / 15 통과** (`tests/test_report_levels.json`) |
| 파이프 10단계 생성 검증 (경로 길이≥minPath, 초기 0% 정렬, 기준 돌리기 수) | `tests/verify_ui.py` 상세 | 10단계 모두 통과 |
| APK 서명·패키지·권한·assets 포함 확인 | `android/build-apk.sh` | 통과 (`apksigner verify` → Verifies) |

### 아직 확인하지 못한 것 (솔직하게)
1. **실제 두 폰 간 PeerJS WebRTC 데이터 채널**: 시그널링(방 생성)·CDN 로드는 확인했지만, 이 샌드박스의 헤드리스 Chromium은 WebRTC UDP/ICE가 차단(`ICE failed`)되어 실제 P2P 데이터 채널 개통은 여기서 확인할 수 없었습니다. 대신 게임 로직·프로토콜은 루프백 전송으로 두 창에서 끝까지 검증했습니다. 실제 폰(같은/다른 Wi‑Fi, 이동통신)에서 첫 연결 확인이 필요합니다. (일부 학교/회사 Wi‑Fi는 UDP를 막을 수 있어, 그런 망에서는 `FIREBASE_DB_URL` 옵션이 대안입니다.)
2. **Firebase RTDB 모드**: 코드 경로는 구현·전송 분기 확인했지만 실제 프로젝트 주소를 설정해 연결해 보지는 않았습니다. 사용 시 RTDB 규칙에 `arcade_rooms` 읽기/쓰기 허용이 필요합니다.
3. **실기기 APK 설치·터치·소리·진동**: APK 빌드·서명·정적 검증까지 완료했으며 실제 안드로이드 기기 설치 테스트는 하지 않았습니다. (아이들 폰 설치·실동작은 사용자 확인 몫)
4. **호스팅 URL이 바뀔 경우** (예: Netlify 주소로 변경): `MainActivity.java` 의 `SITE_HOST`/`SITE_PATH`/`BASE_URL` 과 `shared/config.js` 의 `GITHUB_PAGES_URL`, `games/manifest.json` 경로는 상대 경로라 그대로 동작; APK의 기본 URL만 바꿔 재빌드하면 됩니다.

---

## v1.4.0 (2027-01-02) — 🐱 미야오도쿠 추가 (고양이 영역 퍼즐)

- **7번째 게임 `games/meowdoku/`**: 색깔 영역 × 행/열 × 8방향 인접 금지 규칙의 고양이 영역 퍼즐(퀸즈 계열). `core.js`(생성기+백트래킹 유일해 솔버), `stages.js`(유일해 검증된 20스테이지), `game.js`(UI·입력·힌트·멀티), `style.css`(크림 파스텔 테마 + 자체 제작 SVG 턱시도 고양이).
- **규칙 3배지 + 즉시 피드백**: `색상당 고양이 1마리` / `열과 행당 고양이 1마리` / `고양이는 서로 닿을 수 없어요`. 틀린 칸에 고양이를 놓으면 하트 -1, 위반한 배지 강조 + 관련 칸 노란 경고 반짝임 + 흔들림/효과음/진동. 하트 3개 소진 시 `하트를 다 썼어요!` → 다시 도전.
- **조작**: 빈 칸 한 번 탭 = ❌ 토글, 두 번 톡톡(더블탭) = 🐱 배치(빈 칸에서 시작한 더블탭만 — X/❓ 칸을 껐다 켜다 실수로 고양이 시도가 되지 않게), 하단 도구 🐱 고양이 / ❌ X / ❓ ? 추리 메모. 맞게 배치하면 같은 색 영역·행·열·주변 8칸에 **자동 X**(⚙️ 설정에서 OFF/ON, 기본 ON).
- **도우미**: 💡 힌트(한 줄·영역의 유일 후보 → 확정 고양이, 놓으면 자리가 없어지는 칸 → 확정 X, 마지막엔 정답 기반 안내; 짧은 한국어 이유 표시), ↩️ 되돌리기(히스토리), 🔄 다시 하기.
- **모드**: 스테이지 20개(5×5 5개 → 6×6 5개 → 7×7 5개 → 8×8 5개, 별 최대 60개 → 아케이드 총 228개), ♾️ 무한 레벨(1–5 5×5, 6–12 6×6, 13–24 7×7, 25+ 8×8 · 레벨 시드 결정적), 📅 오늘의 퍼즐(날짜 시드, 요일별 5→8 크기; 오늘 2027-01-02 토요일 = 8×8), ⚔️ 2~6인 실시간 레이스(같은 보드, 진행률 placed/N·남은 하트 실시간, 먼저 완성 1위), 💖 응원 모드(팀 별빛 게이지·응원 스티커).
- **수학적 검증**: 모든 스테이지·데일리·무한 퍼즐을 독립 Python 백트래킹 솔버로 **유일해(정답 1개)** 확인. 생성기는 영역을 성장시킨 뒤 대안 해를 깨는 경계 이동으로 유일해까지 다듬고, 최대 시도 제한·검증 퍼즐 대체 안전장치 포함.
- **v1.3.0 공통 기능 연동**: 초대코드 로비(`ArcadeMP.openLobby`) · 실시간 순위표/응원 키트 · 자동 업데이트 확인(`manifest.json` 1.4.0) · 태블릿·PC·모바일 가로/세로 반응형(가로에서는 왼쪽 보드 + 오른쪽 도구/순위표 2단).
- 버전: `1.4.0` (`versionCode 4`) · APK: `KidsPuzzleArcade_v1.4.0.apk` (기존 서명 키 유지)

---

## v1.3.0 (2026-12-31) — 6인 초대코드 멀티플레이 · 💖 응원 모드 · 자동 업데이트 · 태블릿

- **초대코드로 최대 6명 멀티플레이**: 방장(호스트) 1명 + 게스트 최대 5명(스타 토폴로지, PeerJS WebRTC / Firebase RTDB).
  로비 6칸(닉네임·아바타·색상·👑 방장·준비 완료·연결 상태), 초대코드 복사·초대 링크(`?room=CODE`) 공유, 7번째 입장은 `방이 가득 찼어요 (최대 6명)`으로 거절. 한 명이 나가거나 호스트가 나가도 안내 후 나머지 인원으로 계속 진행.
- **2~6인 게임**: `star-reflex`(5판 반응속도 점수 합산), `pipe-connect`·`moving-puzzle`(3판 진행률 레이스), `candy-flip`(6명 차례 돌아가며 짝 맞추기), `block-blast`(90초 점수 대결 / 먼저 1000점 레이스), `push-push`(2인 협동 유지 + 3~6인 같은 스테이지 함께 풀기). 기존 1인 모드·2인 대전/협동 호환 유지.
- **공통 실시간 순위표(1~6위)**: 각 게임 플레이 화면에 닉네임·색상·점수/진행률/라운드를 실시간 표시.
- **💖 응원 모드(비경쟁 협동)**: 로비에서 `🏆 대결 모드` / `💖 응원 모드` 선택. 승패·꼴등 없이 모두의 점수·진행률을 하나의 `우리 팀 별빛 게이지`로 합산하고, `👏 잘했어! 💖 힘내! ✨ 대단해! 🙌 화이팅! 🌈 멋져!` 원터치 응원 스티커가 상대 화면에 날아오르며 팀 응원 보너스 게이지를 채웁니다. 마무리는 순위 대신 `함께 모은 별`·`주고받은 응원 횟수`·칭찬 배지(`응원대장`, `인기스타`, `끈기왕`, `콤보요정`, `별빛 친구`) 화면.
- **자동 업데이트**(모든 앱 공통 규칙): 런처가 시작 시 백그라운드에서 최신 버전 확인(APK: GitHub Releases latest API, 웹/PWA: manifest 버전·SW waiting). 새 버전이 있으면 상단에 `새 버전 vX.X.X가 있어요 · [업데이트]` 배너(닫기 가능) → APK는 다운로드 진행률 후 설치 화면(`REQUEST_INSTALL_PACKAGES` + `ApkProvider`), 웹은 즉시 새로고침. `⚙️ 설정`에 `앱 시작 시 업데이트 확인` 토글(기본 ON)과 `🔄 업데이트 확인` 버튼.
- **태블릿 반응형**: 768px+ 세로·1024px+ 가로에서 런처 2~3열 카드 그리드, 로비 3×2 슬롯, 게임 화면은 왼쪽 게임판 + 오른쪽 순위표/응원 패널 2단 레이아웃. Android `screenOrientation=fullUser`, `supports-screens` large/xlarge.
- 버전: `1.3.0` (`versionCode 3`) · APK: `KidsPuzzleArcade_v1.3.0.apk`
