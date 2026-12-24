# 🚀 별빛 퍼즐 아케이드 — 호스팅·배포 안내

현재 상태(2026-12-24): 웹앱·APK 완성, **원격 호스팅 연결만 남음**.
APK 기본 주소는 계획대로 `https://kimtaeyoun0917.github.io/kids-puzzle-arcade/` 로 설정되어 있습니다.
그래서 아래 1)만 하면 APK 재설치 없이 아이들 폰에서 최신 웹앱이 자동으로 열립니다.

---

## 1) GitHub Pages 로 배포 (권장 — APK 기본 주소와 일치)

저장소 이름: `kids-puzzle-arcade` (Public) · 브랜치: `main` · 배포 폴더: 저장소 루트

### 방법 A. 브라우저에서 저장소 만들기 (Pickle GitHub App은 저장소 생성 권한이 없음)
1. GitHub 웹 로그인 → **New repository** → 이름 `kids-puzzle-arcade` → Public → Create.
2. 설정 → **Pages** → Build and deployment: *Deploy from a branch* → Branch `main` / `/(root)` → Save.
3. 아래 명령으로 파일을 푸시합니다 (저장소 루트에 `index.html` 이 바로 오도록 `work/kids-puzzle-arcade` 내용을 그대로 올림).

```bash
# 예시: 임시 폴더에서 git 초기화 후 푸시
cd /workspace/work/kids-puzzle-arcade
git init -b main
git add index.html manifest.webmanifest styles shared games assets README.md  # android/tests/tools 는 제외해도 됨
git commit -m "feat: 별빛 퍼즐 아케이드 v1.0.0 (게임 4종)"
git remote add origin https://github.com/Kimtaeyoun0917/kids-puzzle-arcade.git
git push -u origin main
```
> `android/`·`tests/`·`tools/` 는 웹 호스팅에 필요 없고, `android/kids-puzzle-arcade.keystore`(비밀번호 포함 파일)는 **절대 Public 저장소에 올리지 마세요.**
> `.gitignore` 에 `android/`, `tests/`, `tools/` 를 넣어 두는 것을 권장합니다.

### 방법 B. 기존처럼 저장소 없이 `gh`/GitHub API 로 올리기
- `gh` 는 이미 사용자 GitHub로 로그인되어 있지만, Pickle GitHub App 권한에 저장소 생성이 없어 새 저장소 생성은 403이 날 수 있습니다.
- 이미 저장소가 만들어져 있다면 아래로 Pages 브랜치에 푸시할 수 있습니다:
```bash
cd /workspace/work/kids-puzzle-arcade
git init -b main && git add . && git commit -m "feat: 별빛 퍼즐 아케이드 v1.0.0"
git remote add origin https://github.com/Kimtaeyoun0917/kids-puzzle-arcade.git
git push -u origin main
# Pages 활성화(권한 있으면): gh api -X POST repos/Kimtaeyoun0917/kids-puzzle-arcade/pages -f source[branch]=main -f source[path]=/
```
- 배포 확인: 1~2분 뒤 `curl -sI https://kimtaeyoun0917.github.io/kids-puzzle-arcade/games/manifest.json` → `200`.

### 방법 C. Netlify 로 임시 배포 (GitHub Pages가 막힐 때)
```bash
# netlify CLI 가 없다면 npx/웹 드래그앤드롭 사용
cd /workspace/work/kids-puzzle-arcade
# 웹 배포용 폴더만 복사
mkdir -p /tmp/kpa-web && cp -r index.html manifest.webmanifest styles shared games assets /tmp/kpa-web/
# Netlify Drop(https://app.netlify.com/drop)에 /tmp/kpa-web 폴더를 올리면 끝
```
- 이 경우 주소가 `https://<이름>.netlify.app/` 로 바뀝니다.
- APK도 그 주소를 쓰게 하려면 `android/app/src/main/java/com/kimtaeyoun/kidspuzzle/MainActivity.java` 의
  `SITE_HOST`·`SITE_PATH`·`BASE_URL` 세 곳을 바꾸고 `bash android/build-apk.sh` 로 재빌드·재설치하세요.
  웹앱 내부 링크는 모두 상대 경로라 수정할 것이 없습니다.

---

## 2) 배포 후 동작 확인 체크리스트
- [ ] `https://kimtaeyoun0917.github.io/kids-puzzle-arcade/` 접속 → 게임 카드 4개 표시
- [ ] `.../games/manifest.json` → JSON 200 (캐시 없이 최신 `updatedAt`)
- [ ] 폰에서 각 게임 1단계 클릭 플레이·소리·별점 저장 확인
- [ ] (APK) 앱 실행 → 상단 “내장 게임” 띠가 사라지고 원격 최신 화면 표시
- [ ] (2인) 같은 Wi‑Fi 두 폰에서 방 코드 입력 → 연결 → 준비 완료 → 게임 시작 확인
  - 연결이 안 되면: 두 폰의 인터넷/방화벽 확인, 방 코드 재확인, 그래도 UDP가 막힌 망이면 `shared/config.js` 의 `FIREBASE_DB_URL` 설정(아래 3) 검토

## 3) Firebase Realtime Database 옵션 켜기 (선택)
1. Firebase 콘솔에서 Realtime Database 생성(서울 리전 권장).
2. Rules 예시(익명 공개 방 — 방 코드 4자리로만 접근, 개인정보 없음):
```json
{
  "rules": {
    "arcade_rooms": {
      ".read": true,
      ".write": true,
      "$code": {
        ".validate": "newData.exists() || !data.exists()"
      }
    }
  }
}
```
3. `shared/config.js` 에서 `FIREBASE_DB_URL: 'https://<프로젝트>-default-rtdb.firebaseio.com'` 입력 → 배포.
   APK는 웹앱을 불러오므로 APK 재빌드 없이도 다음 실행부터 Firebase 모드로 동작합니다.

## 4) 웹앱만 업데이트할 때 (새 게임 추가 등)
1. `games/<id>/` 추가 + `games/manifest.json` 갱신 (`updatedAt`·`weekLabel`·`version` 포함).
2. `git add` → `git commit` → `git push` (또는 Netlify 재배포).
3. 아이들 폰 APK는 재설치 불필요 — 다음 실행 시 자동 반영.
4. APK 오프라인 내장 스냅샷까지 최신으로 하려면: `bash android/build-apk.sh` → 새 APK 전달(같은 키라 기존 앱 위에 덮어 설치).
   - 새 버전 번호를 올리려면 `android/build-apk.sh` 의 `VERSION_CODE`·`VERSION_NAME` 과 `AndroidManifest.xml` 의 versionCode/Name, `MainActivity.APP_VERSION` 을 함께 수정.
