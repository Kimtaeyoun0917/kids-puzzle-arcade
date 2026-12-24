/*
 * 별빛 퍼즐 아케이드 공용 설정
 * ------------------------------------------------------------
 * [2인 실시간 통신 설정]
 * 1) 기본값(아래 FIREBASE_DB_URL = '') : PeerJS(WebRTC) + 4자리 방 코드
 *    - CDN에서 PeerJS를 불러오고, 실패하면 shared/vendor/peerjs.min.js 로 대체합니다.
 *    - 별도 서버 설정 없이 바로 아이1·아이2 폰끼리 연결됩니다.
 * 2) Firebase Realtime Database 를 쓰고 싶을 때 :
 *    FIREBASE_DB_URL 에 프로젝트 주소를 넣으면 REST + SSE 방식으로 통신합니다.
 *    예) FIREBASE_DB_URL: 'https://my-arcade-default-rtdb.firebaseio.com'
 *    (규칙에서 arcade_rooms 경로 읽기/쓰기를 허용해야 하며, 4자리 방 코드로만 접속합니다.)
 */
window.ARCADE_CONFIG = {
  VERSION: '1.0.0',
  APP_NAME: '별빛 퍼즐 아케이드',
  GITHUB_PAGES_URL: 'https://kimtaeyoun0917.github.io/kids-puzzle-arcade/',

  // 기본값: 비워 둠 → PeerJS(WebRTC) 사용
  FIREBASE_DB_URL: '',

  // PeerJS CDN (순서대로 시도, 마지막에는 내장 vendor 파일로 대체)
  PEERJS_CDN_URLS: [
    'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js',
    'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js'
  ],
  ROOM_ID_PREFIX: 'kpa1-',
  ICE_SERVERS: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ],

  PLAYER_COLORS: {
    '아이1': '#ff6fa8',
    '아이2': '#4f9dff'
  }
};
