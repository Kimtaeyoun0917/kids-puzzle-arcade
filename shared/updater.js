/*
 * 별빛 퍼즐 아케이드 — 공통 자동 업데이트 확인 · 알림 배너 · [업데이트] 버튼 (v1.3.0)
 * ----------------------------------------------------------------------------
 * - Android APK 모드(window.ArcadeBridge.startUpdate 존재):
 *     앱 시작 시 GitHub Releases latest API 를 백그라운드에서 확인 →
 *     현재 버전보다 새 버전이 있으면 런처 상단에
 *     "새 버전 vX.X.X가 있어요 · [업데이트]" 배너(닫기 가능) →
 *     [업데이트] 탭 시 ArcadeBridge.startUpdate(apkUrl, version) 로 APK 다운로드 진행률 →
 *     설치 화면(FileProvider 격 ContentProvider + REQUEST_INSTALL_PACKAGES) 을 연다.
 * - 웹 / 아이폰 PWA 모드:
 *     games/manifest.json 의 version 을 비교(또는 sw.js waiting 감지) →
 *     상단 배너 → [업데이트] 탭 시 즉시 새로고침(캐시 우회)으로 최신 화면 반영.
 * - 실패는 조용히 무시(수동 확인 때만 안내).
 */
(function () {
  'use strict';

  var REPO = 'Kimtaeyoun0917/kids-puzzle-arcade';
  var API_LATEST = 'https://api.github.com/repos/' + REPO + '/releases/latest';
  var PREF_KEY = 'kpa_auto_update_check';

  var state = {
    current: '0.0.0',
    latest: null,
    kind: null,      // 'apk' | 'web' | 'sw'
    url: null,
    notes: '',
    visible: false,
    phase: 'idle',   // idle | checking | found | downloading | reloading | error | uptodate
    progress: null,
    lastError: null
  };
  var bannerEl = null;
  var inited = false;

  function currentVersion() {
    try { return (window.ARCADE_CONFIG && window.ARCADE_CONFIG.VERSION) || '0.0.0'; } catch (e) { return '0.0.0'; }
  }
  function isApk() {
    return !!(window.ArcadeBridge && typeof window.ArcadeBridge.startUpdate === 'function');
  }
  function parseVer(v) {
    var m = String(v || '').replace(/^v/i, '').match(/(\d+)(?:\.(\d+))?(?:\.(\d+))?/);
    if (!m) return [0, 0, 0];
    return [Number(m[1]) || 0, Number(m[2]) || 0, Number(m[3]) || 0];
  }
  function cmpVer(a, b) {
    var x = parseVer(a), y = parseVer(b);
    for (var i = 0; i < 3; i++) {
      if (x[i] !== y[i]) return x[i] > y[i] ? 1 : -1;
    }
    return 0;
  }
  function autoPref() {
    try { return localStorage.getItem(PREF_KEY) !== '0'; } catch (e) { return true; }
  }
  function setAutoPref(on) {
    try { localStorage.setItem(PREF_KEY, on ? '1' : '0'); } catch (e) {}
    syncToggle();
  }

  function ensureBanner() {
    if (bannerEl && bannerEl.parentNode) return bannerEl;
    bannerEl = document.getElementById('updateBanner');
    if (!bannerEl) {
      bannerEl = document.createElement('div');
      bannerEl.id = 'updateBanner';
      bannerEl.className = 'update-banner hidden';
      var wrap = document.querySelector('.arcade-wrap') || document.body;
      if (wrap.firstChild) wrap.insertBefore(bannerEl, wrap.firstChild);
      else wrap.appendChild(bannerEl);
    }
    return bannerEl;
  }

  function renderBanner() {
    var el = ensureBanner();
    if (!state.visible || !state.latest) {
      el.classList.add('hidden');
      el.innerHTML = '';
      return;
    }
    el.classList.remove('hidden');
    var sub = '';
    if (state.phase === 'downloading') sub = 'APK 다운로드 중... ' + (state.progress === null ? '0' : state.progress) + '%';
    else if (state.kind === 'apk') sub = '업데이트를 누르면 새 APK를 내려받아 설치 화면이 열려요';
    else if (state.kind === 'sw') sub = '업데이트를 누르면 새 버전으로 새로고침돼요';
    else sub = '업데이트를 누르면 새 화면으로 바로 새로고침돼요';
    el.innerHTML =
      '<span class="ub-text">🎉 새 버전 <b>v' + esc(state.latest) + '</b>가 있어요<small>' + esc(sub) + '</small></span>' +
      '<button type="button" class="ub-btn" id="updateApplyBtn">업데이트</button>' +
      '<button type="button" class="ub-close" id="updateCloseBtn" aria-label="닫기">✕</button>';
    el.querySelector('#updateApplyBtn').addEventListener('click', function () { applyUpdate(); });
    el.querySelector('#updateCloseBtn').addEventListener('click', function () {
      state.visible = false;
      renderBanner();
    });
  }

  function esc(s) {
    return String(s === undefined || s === null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function showFound(ver, kind, url, notes) {
    state.latest = ver;
    state.kind = kind;
    state.url = url || null;
    state.notes = notes || '';
    state.visible = true;
    state.phase = 'found';
    renderBanner();
    setStatus('새 버전 v' + ver + '를 찾았어요! [업데이트]를 눌러 주세요.');
  }

  function applyUpdate() {
    if (!state.latest) return;
    if (state.kind === 'apk' && isApk()) {
      state.phase = 'downloading';
      state.progress = 0;
      renderBanner();
      setStatus('새 APK를 다운로드하고 있어요...');
      try { window.ArcadeBridge.startUpdate(state.url, state.latest); } catch (e) { state.lastError = String(e); }
      return;
    }
    // 웹 / PWA: 즉시 새로고침 (캐시 우회)
    state.phase = 'reloading';
    try {
      if (state.kind === 'sw' && navigator.serviceWorker && navigator.serviceWorker.getRegistration) {
        navigator.serviceWorker.getRegistration().then(function (reg) {
          if (reg && reg.waiting) { try { reg.waiting.postMessage({ type: 'SKIP_WAITING' }); } catch (e) {} }
        }).catch(function () {});
      }
      var url = location.pathname + '?v=' + Date.now();
      location.replace(url);
    } catch (e) {
      try { location.reload(); } catch (e2) {}
    }
  }

  function onDownloadProgress(pct) {
    state.phase = 'downloading';
    state.progress = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
    renderBanner();
    setStatus('새 APK 다운로드 중... ' + state.progress + '%');
  }

  function setStatus(text) {
    var el = document.getElementById('updateStatusText');
    if (el) el.textContent = text || '';
  }

  function check(manual) {
    state.current = currentVersion();
    state.phase = 'checking';
    if (manual) setStatus('업데이트를 확인하고 있어요...');
    if (isApk()) {
      return fetch(API_LATEST, { cache: 'no-store', headers: { 'Accept': 'application/vnd.github+json' } })
        .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then(function (rel) {
          var tag = String((rel && (rel.tag_name || rel.name)) || '').replace(/^v/i, '');
          if (!tag) throw new Error('no tag');
          if (cmpVer(tag, state.current) > 0) {
            var asset = null;
            var assets = (rel && rel.assets) || [];
            for (var i = 0; i < assets.length; i++) {
              if (/\.apk$/i.test(assets[i].name || '')) { asset = assets[i]; break; }
            }
            if (asset) {
              showFound(tag, 'apk', asset.browser_download_url, rel.body || '');
              return state;
            }
          }
          state.phase = 'uptodate';
          setStatus('이미 최신 버전이에요 (v' + state.current + ')');
          if (manual) toast('이미 최신 버전이에요! (v' + state.current + ') ✨');
          return state;
        })
        .catch(function (err) {
          state.phase = 'error';
          state.lastError = String(err && err.message || err);
          setStatus('업데이트 확인에 실패했어요 (인터넷 연결을 확인해 주세요)');
          if (manual) toast('업데이트 확인에 실패했어요. 잠시 후 다시 시도해 주세요.');
          return state;
        });
    }
    // 웹 / PWA: 최신 manifest 버전 비교
    return fetch('games/manifest.json?t=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (data) {
        var ver = String((data && data.version) || '');
        if (ver && cmpVer(ver, state.current) > 0) {
          showFound(ver, 'web', null, '');
          return state;
        }
        // 서비스워커가 대기 중이면 새 버전 있음
        if (navigator.serviceWorker && navigator.serviceWorker.getRegistration) {
          var swReg = null;
          try { swReg = navigator.serviceWorker.getRegistration(); } catch (e) {}
          if (swReg && typeof swReg.then === 'function') {
            return swReg.then(function (reg) {
              if (reg && reg.waiting) { showFound(state.current, 'sw', null, ''); return state; }
              state.phase = 'uptodate';
              setStatus('이미 최신 버전이에요 (v' + state.current + ')');
              if (manual) toast('이미 최신 버전이에요! (v' + state.current + ') ✨');
              return state;
            }).catch(function () {
              state.phase = 'uptodate';
              setStatus('이미 최신 버전이에요 (v' + state.current + ')');
              return state;
            });
          }
        }
        state.phase = 'uptodate';
        setStatus('이미 최신 버전이에요 (v' + state.current + ')');
        if (manual) toast('이미 최신 버전이에요! (v' + state.current + ') ✨');
        return state;
      })
      .catch(function (err) {
        state.phase = 'error';
        state.lastError = String(err && err.message || err);
        setStatus('업데이트 확인에 실패했어요 (인터넷 연결을 확인해 주세요)');
        if (manual) toast('업데이트 확인에 실패했어요. 잠시 후 다시 시도해 주세요.');
        return state;
      });
  }

  function toast(msg) {
    try {
      if (window.ArcadeUI && ArcadeUI.toast) ArcadeUI.toast(msg, 1800);
    } catch (e) {}
  }

  function syncToggle() {
    var t = document.getElementById('autoUpdateToggle');
    if (t) t.setAttribute('aria-pressed', autoPref() ? 'true' : 'false');
    var v = document.getElementById('appVersion');
    if (v) v.textContent = 'v' + currentVersion();
  }

  function init() {
    if (inited) return;
    inited = true;
    state.current = currentVersion();
    syncToggle();
    var toggle = document.getElementById('autoUpdateToggle');
    if (toggle) toggle.addEventListener('click', function () { setAutoPref(!autoPref()); });
    var btn = document.getElementById('updateCheckBtn');
    if (btn) btn.addEventListener('click', function () { check(true); });
    // 앱 시작 시 백그라운드 확인 (토글 기본 ON)
    if (autoPref()) {
      setTimeout(function () { check(false); }, 500);
    } else {
      setStatus('자동 확인이 꺼져 있어요. [업데이트 확인]으로 직접 확인할 수 있어요.');
    }
  }

  window.ArcadeUpdater = {
    REPO: REPO,
    API_LATEST: API_LATEST,
    init: init,
    check: check,
    applyUpdate: applyUpdate,
    onDownloadProgress: onDownloadProgress,
    showFound: showFound,
    autoPref: autoPref,
    setAutoPref: setAutoPref,
    currentVersion: currentVersion,
    getState: function () { return JSON.parse(JSON.stringify(state)); }
  };
})();
