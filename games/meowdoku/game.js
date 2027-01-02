/* 🐱 미야오도쿠 — 고양이 영역 퍼즐: 스테이지 20단계 + 무한 레벨 + 오늘의 퍼즐 + 2~6인 레이스·응원 */
(function () {
  'use strict';

  var GAME_ID = 'meowdoku';
  var Core = window.MeowCore;
  var STAGES = window.MEOWDOKU_STAGES || [];
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return ArcadeUI.esc(s); };

  var MAX_HEARTS = 3;
  var AUTO_X_KEY = 'md_auto_x';
  var TAP_WINDOW = 380; // ms — 이 안에 같은 칸을 두 번 탭하면 고양이 놓기

  var DOW_KO = ['일', '월', '화', '수', '목', '금', '토'];

  // 크기별 파스텔 팔레트 (스크린샷의 따뜻한 색감 참고 — 외부 이미지 없음)
  var PALETTES = {
    5: ['#f78fb3', '#8ed99a', '#ffd15c', '#7cc4ea', '#b39ddb'],
    6: ['#f78fb3', '#ffd15c', '#4fd1c5', '#7cc4ea', '#b39ddb', '#c08552'],
    7: ['#e8558f', '#4fd1c5', '#ffd15c', '#c08552', '#f7a6cf', '#b39ddb', '#7cc4ea'],
    8: ['#f78fb3', '#ffd15c', '#8ed99a', '#4fd1c5', '#7cc4ea', '#b39ddb', '#c08552', '#9aa5b1'],
    9: ['#f78fb3', '#ffd15c', '#8ed99a', '#4fd1c5', '#7cc4ea', '#b39ddb', '#c08552', '#9aa5b1', '#e8558f']
  };

  var CAT_SVG = '<svg class="md-cat" viewBox="0 0 100 100"><use href="#catFace"/></svg>';
  var X_SVG = '<svg class="md-x-svg" viewBox="0 0 100 100"><path d="M25 25 L75 75 M75 25 L25 75" fill="none" stroke="#ffffff" stroke-width="15" stroke-linecap="round"/></svg>';
  var Q_SVG = '<svg class="md-q-svg" viewBox="0 0 100 100"><text x="50" y="79" text-anchor="middle" font-size="80" font-weight="900" font-family="Arial, \'Segoe UI\', sans-serif" fill="#ffffff">?</text></svg>';
  var HEART_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7.4-4.6-9.9-9.3C.5 8.4 2 4.6 5.6 4.2c2.4-.2 4.6 1.1 6.4 3.2 1.8-2.1 4-3.4 6.4-3.2C22 4.6 23.5 8.4 22 11.7 19.4 16.4 12 21 12 21z" fill="#f04a52"/></svg>';

  // 2~6인 레이스에 쓰는 스테이지 (0-기반: Lv.3 5×5, Lv.8 6×6, Lv.13 7×7)
  var RACE_POOL = [2, 7, 12];

  var RULE_TEXT = {
    1: '같은 색 영역에는 고양이가 한 마리만 살 수 있어요!',
    2: '가로줄과 세로줄에는 고양이가 한 마리씩만 있어야 해요!',
    3: '고양이끼리 닿으면 안 돼요! 대각선으로 닿아도 안 돼요!'
  };

  /* ----------------------- DOM ----------------------- */
  var menuEl, playEl, stagePanel, stageGrid, lobbyWrap, lobbyBox, playBarEl, mpSide;
  var boardEl, raceBanner, levelTitle, levelSub, placedText, heartsBox, countPill;
  var ruleBadges, hintBar, settingsPanel, autoXToggle, soundToggle, soundStateText;
  var btnHint, btnUndo, btnReset, btnPlayBack, btnSettings, btnHelp;
  var modeBtns, infBestLabel, dailyLabel;

  /* ----------------------- 상태 ----------------------- */
  var mode = null; // 'stage' | 'inf' | 'daily' | 'party' | null
  var state = {
    phase: 'idle', // idle | countdown | playing | cleared | over
    puzzle: null,
    cats: {}, manualX: {}, manualQ: {}, blocked: {}, warn: {},
    hearts: MAX_HEARTS, mistakes: 0, hintsUsed: 0, lastStars: 0,
    history: [], hint: null, tapInfo: null,
    tool: 'x', // 'x' | 'cat' | 'q'
    stageIdx: 0, infLevel: 1, dailyDate: null,
    startTs: 0, info: null, mpOut: false
  };
  var autoXOn = true;
  var cellEls = [];
  var timers = [];
  var currentModal = null;
  var ruleTimer = null, warnTimer = null, shakeTimer = null;
  var genCache = {};

  // 멀티플레이
  var mpSession = null, mpRole = 'host', partyMode = null, mpState = null;
  var lobbyCtl = null, playBarCtl = null, lbCtl = null, cheerKit = null;

  /* ----------------------- 유틸 ----------------------- */
  function copyObj(o) { var r = {}; for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) r[k] = o[k]; return r; }
  function after(fn, ms) { var id = setTimeout(fn, ms); timers.push(id); return id; }
  function clearTimers() { while (timers.length) clearTimeout(timers.pop()); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function fmtYmd(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function parseYmd(ymd) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd)); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(); }
  function hashStr(s) {
    var h = 2166136261 >>> 0;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h >>> 0;
  }

  function closeCurrentModal() {
    if (currentModal) { try { currentModal.close(); } catch (e) {} currentModal = null; }
  }

  /* ----------------------- 퍼즐 준비 ----------------------- */
  function infSize(level) { return level <= 5 ? 5 : level <= 12 ? 6 : level <= 24 ? 7 : 8; }
  function infSeed(level) { return (hashStr('meowdoku-inf-' + level) ^ Math.imul(level, 2654435761)) >>> 0; }
  function dailySize(d) { return [5, 5, 6, 6, 7, 7, 8][d.getDay()]; }
  function dailySeed(ymd) { return hashStr('meowdoku-daily-' + ymd) >>> 0; }

  function computeColors(p) {
    var pal = PALETTES[p.size] || PALETTES[8];
    var rot = (p.seed || 0) % p.size;
    var colors = [];
    for (var g = 0; g < p.size; g++) colors.push(pal[(g + rot) % p.size]);
    return colors;
  }

  function puzzleFromStage(idx) {
    var st = STAGES[idx];
    return { size: st.size, regions: st.regions.slice(), solution: st.solution.slice(), seed: st.seed || ((idx + 1) * 131), from: 'stage', _key: 'stage-' + idx };
  }

  function getGeneratedPuzzle(size, seed) {
    var key = size + ':' + seed;
    if (genCache[key]) return genCache[key];
    var p = null;
    try { p = Core.generatePuzzle(size, seed); } catch (e) { p = null; }
    if (!p) {
      // 안전장치: 생성 실패 시 같은 크기의 검증된 스테이지 퍼즐로 대체
      for (var i = 0; i < STAGES.length; i++) {
        if (STAGES[i].size === size) { p = puzzleFromStage(i); p.seed = seed; break; }
      }
    }
    p.from = 'generated';
    p._key = 'gen-' + size + '-' + seed;
    genCache[key] = p;
    return p;
  }

  function loadPuzzle(puzzle, info) {
    puzzle.colors = computeColors(puzzle);
    state.puzzle = puzzle;
    state.info = info || null;
    state.cats = {}; state.manualX = {}; state.manualQ = {}; state.blocked = {}; state.warn = {};
    state.hearts = MAX_HEARTS; state.mistakes = 0; state.hintsUsed = 0; state.lastStars = 0;
    state.history = []; state.hint = null; state.tapInfo = null; state.mpOut = false;
    state.phase = 'playing'; state.startTs = Date.now();
    hideHintBar(); clearWarn(true); clearRuleHighlight();
    if (shakeTimer) { clearTimeout(shakeTimer); shakeTimer = null; }
    boardEl.classList.remove('shake', 'is-cleared');
    buildBoardDom(puzzle);
    updateAll();
  }

  function resetBoardState() {
    if (!state.puzzle) return;
    state.cats = {}; state.manualX = {}; state.manualQ = {}; state.blocked = {}; state.warn = {};
    state.hearts = MAX_HEARTS; state.mistakes = 0; state.hintsUsed = 0;
    state.history = []; state.hint = null; state.tapInfo = null; state.mpOut = false;
    state.phase = 'playing'; state.startTs = Date.now();
    hideHintBar(); clearWarn(true); clearRuleHighlight();
    boardEl.classList.remove('shake', 'is-cleared');
    updateAll();
  }

  function computeBlockedForCats(catsMap, n, regions) {
    var b = {};
    var keys = Object.keys(catsMap);
    for (var k = 0; k < keys.length; k++) {
      var i = +keys[k], r = Math.floor(i / n), c = i % n, g = regions[i];
      for (var x = 0; x < n; x++) { b[r * n + x] = 1; b[x * n + c] = 1; }
      for (var j = 0; j < n * n; j++) if (regions[j] === g) b[j] = 1;
      for (var dr = -1; dr <= 1; dr++) {
        for (var dc = -1; dc <= 1; dc++) {
          var nr = r + dr, nc = c + dc;
          if (nr >= 0 && nr < n && nc >= 0 && nc < n) b[nr * n + nc] = 1;
        }
      }
    }
    for (var m = 0; m < keys.length; m++) delete b[+keys[m]];
    return b;
  }

  function recomputeBlocked() {
    var p = state.puzzle;
    state.blocked = p ? computeBlockedForCats(state.cats, p.size, p.regions) : {};
  }

  function viewOf(i) {
    if (state.cats[i]) return 'cat';
    if (autoXOn && state.blocked[i]) return 'x';
    if (state.manualX[i]) return 'x';
    if (state.manualQ[i]) return 'q';
    return 'empty';
  }

  function countCats() { return Object.keys(state.cats).length; }

  /* ----------------------- 보드 DOM & 그리기 ----------------------- */
  function buildBoardDom(p) {
    var n = p.size;
    boardEl.style.setProperty('--n', n);
    boardEl.innerHTML = '';
    cellEls = [];
    for (var r = 0; r < n; r++) {
      var row = [];
      for (var c = 0; c < n; c++) {
        var g = p.regions[r * n + c];
        var el = document.createElement('button');
        el.type = 'button';
        el.className = 'md-cell';
        el.setAttribute('data-r', String(r));
        el.setAttribute('data-c', String(c));
        el.setAttribute('data-region', String(g));
        el.setAttribute('data-state', 'empty');
        el.setAttribute('role', 'gridcell');
        el.setAttribute('aria-label', (r + 1) + '행 ' + (c + 1) + '열');
        el.style.setProperty('--rc', p.colors[g]);
        el.innerHTML = '<span class="md-mark" aria-hidden="true"></span>';
        boardEl.appendChild(el);
        row.push(el);
      }
      cellEls.push(row);
    }
  }

  function paint() {
    var p = state.puzzle;
    if (!p) return;
    var n = p.size;
    for (var r = 0; r < n; r++) {
      for (var c = 0; c < n; c++) {
        var i = r * n + c, el = cellEls[r][c];
        if (!el) continue;
        var view = viewOf(i);
        var hintHere = !!(state.hint && state.hint.r === r && state.hint.c === c);
        var warnHere = !!state.warn[i];
        var cls = 'md-cell';
        if (view === 'cat') cls += ' is-cat';
        else if (view === 'x') cls += ' is-x';
        else if (view === 'q') cls += ' is-q';
        if (warnHere) cls += ' is-warn';
        if (hintHere) cls += ' is-hint';
        var mark = '';
        if (view === 'cat') mark = CAT_SVG;
        else if (view === 'x') mark = X_SVG;
        else if (view === 'q') mark = Q_SVG;
        else if (hintHere) mark = '<span class="md-preview">' + (state.hint.kind === 'cat' ? CAT_SVG : X_SVG) + '</span>';
        var sig = cls + '|' + mark + '|' + view;
        if (el.__sig !== sig) {
          el.__sig = sig;
          el.className = cls;
          el.setAttribute('data-state', view);
          el.innerHTML = '<span class="md-mark" aria-hidden="true">' + mark + '</span>';
        }
      }
    }
  }

  function updateHud(popHeart) {
    var p = state.puzzle;
    var n = p ? p.size : 0;
    var placed = countCats();
    placedText.textContent = placed + '/' + n;
    countPill.classList.toggle('done', !!p && placed === n);
    // 하트
    var html = '';
    for (var i = 0; i < MAX_HEARTS; i++) {
      var lost = i >= state.hearts;
      html += '<span class="md-heart' + (lost ? ' is-lost' : '') + (popHeart && lost && i === state.hearts ? ' pop' : '') + '">' + HEART_SVG + '</span>';
    }
    heartsBox.innerHTML = html;
    heartsBox.setAttribute('aria-label', '하트 ' + state.hearts + '개');
    heartsBox.setAttribute('data-hearts', String(state.hearts));
    updateControls();
  }

  function updateControls() {
    var playing = state.phase === 'playing';
    btnUndo.disabled = !playing || state.history.length === 0;
    btnHint.disabled = !playing;
  }

  function updateAll(popHeart) {
    recomputeBlocked();
    paint();
    updateHud(popHeart);
  }

  /* ----------------------- 규칙/효과 ----------------------- */
  function clearRuleHighlight() {
    if (ruleTimer) { clearTimeout(ruleTimer); ruleTimer = null; }
    if (ruleBadges) {
      var els = ruleBadges.querySelectorAll('.md-rule');
      for (var i = 0; i < els.length; i++) els[i].classList.remove('violate');
    }
  }

  function highlightRules(rules, ms) {
    clearRuleHighlight();
    for (var i = 0; i < rules.length; i++) {
      var el = ruleBadges.querySelector('.md-rule[data-rule="' + rules[i] + '"]');
      if (el) el.classList.add('violate');
    }
    ruleTimer = setTimeout(function () {
      var els = ruleBadges.querySelectorAll('.md-rule.violate');
      for (var j = 0; j < els.length; j++) els[j].classList.remove('violate');
      ruleTimer = null;
    }, ms || 1600);
  }

  function clearWarn(skipPaint) {
    if (warnTimer) { clearTimeout(warnTimer); warnTimer = null; }
    var had = Object.keys(state.warn || {}).length > 0;
    state.warn = {};
    if (had && !skipPaint) paint();
  }

  function highlightWarn(rules, ms) {
    clearWarn(true);
    var p = state.puzzle;
    if (!p) return;
    var n = p.size, w = {};
    var catKeys = Object.keys(state.cats);
    for (var k = 0; k < catKeys.length; k++) {
      var i = +catKeys[k], r = Math.floor(i / n), c = i % n, g = p.regions[i];
      for (var ri = 0; ri < rules.length; ri++) {
        var rule = rules[ri];
        if (rule === 3) {
          for (var dr = -1; dr <= 1; dr++) for (var dc = -1; dc <= 1; dc++) {
            if (!dr && !dc) continue;
            var nr = r + dr, nc = c + dc;
            if (nr >= 0 && nr < n && nc >= 0 && nc < n) w[nr * n + nc] = 1;
          }
        } else if (rule === 2) {
          for (var x = 0; x < n; x++) { w[r * n + x] = 1; w[x * n + c] = 1; }
        } else if (rule === 1) {
          for (var j = 0; j < n * n; j++) if (p.regions[j] === g) w[j] = 1;
        }
      }
    }
    for (var kk in w) if (state.cats[kk]) delete w[kk];
    state.warn = w;
    paint();
    warnTimer = setTimeout(function () { state.warn = {}; warnTimer = null; paint(); }, ms || 1600);
  }

  function shakeBoard() {
    boardEl.classList.remove('shake');
    void boardEl.offsetWidth;
    boardEl.classList.add('shake');
    if (shakeTimer) clearTimeout(shakeTimer);
    shakeTimer = setTimeout(function () { boardEl.classList.remove('shake'); shakeTimer = null; }, 520);
  }

  function ruleMessage(rules) {
    var parts = [];
    for (var i = 0; i < rules.length; i++) if (RULE_TEXT[rules[i]]) parts.push(RULE_TEXT[rules[i]]);
    return parts.join(' ');
  }

  // 틀린 칸에 고양이를 놓았을 때: 어떤 규칙을 어겼는지 찾아낸다
  function explainWrong(r, c) {
    var p = state.puzzle, n = p.size, i0 = r * n + c, g0 = p.regions[i0];
    var rules = {};
    var catKeys = Object.keys(state.cats);
    for (var k = 0; k < catKeys.length; k++) {
      var i = +catKeys[k], cr = Math.floor(i / n), cc = i % n;
      if (p.regions[i] === g0) rules[1] = true;
      if (cr === r || cc === c) rules[2] = true;
      if (Math.abs(cr - r) <= 1 && Math.abs(cc - c) <= 1) rules[3] = true;
    }
    if (!rules[1] && !rules[2] && !rules[3]) {
      // 눈에 보이는 충돌은 없지만 정답이 아닌 칸: 놓으면 자리가 없어지는 줄/영역을 찾는다
      var sim = copyObj(state.cats); sim[i0] = true;
      var b2 = computeBlockedForCats(sim, n, p.regions);
      var rowH = {}, colH = {}, regH = {};
      Object.keys(sim).forEach(function (key) { var q = +key, qr = Math.floor(q / n), qc = q % n; rowH[qr] = 1; colH[qc] = 1; regH[p.regions[q]] = 1; });
      var i2, j2;
      for (var rr = 0; rr < n; rr++) if (!rowH[rr]) {
        var anyR = false; for (i2 = 0; i2 < n; i2++) if (!b2[rr * n + i2]) { anyR = true; break; }
        if (!anyR) rules[2] = true;
      }
      for (var cc2 = 0; cc2 < n; cc2++) if (!colH[cc2]) {
        var anyC = false; for (i2 = 0; i2 < n; i2++) if (!b2[i2 * n + cc2]) { anyC = true; break; }
        if (!anyC) rules[2] = true;
      }
      for (var gg = 0; gg < n; gg++) if (!regH[gg]) {
        var anyG = false; for (j2 = 0; j2 < n * n; j2++) if (p.regions[j2] === gg && !b2[j2]) { anyG = true; break; }
        if (!anyG) rules[1] = true;
      }
    }
    var out = [];
    [1, 2, 3].forEach(function (x) { if (rules[x]) out.push(x); });
    if (!out.length) out = [2];
    return out;
  }

  /* ----------------------- 기록 ----------------------- */
  function pushHistory() {
    state.history.push({
      cats: copyObj(state.cats), manualX: copyObj(state.manualX), manualQ: copyObj(state.manualQ),
      hearts: state.hearts, mistakes: state.mistakes, hintsUsed: state.hintsUsed
    });
    if (state.history.length > 300) state.history.shift();
  }

  function hideHintBar() {
    if (hintBar) { hintBar.classList.add('hidden'); hintBar.textContent = ''; }
  }

  function computeStars() {
    if (state.mistakes === 0 && state.hintsUsed === 0) return 3;
    if (state.mistakes <= 1 && state.hintsUsed <= 1) return 2;
    return 1;
  }

  /* ----------------------- 플레이 동작 ----------------------- */
  function placeCat(r, c, opts) {
    opts = opts || {};
    if (state.phase !== 'playing') return;
    var p = state.puzzle, n = p.size, i = r * n + c;
    if (state.cats[i]) return;
    if (p.solution[r] !== c) { wrongAttempt(r, c); return; }
    if (!opts.skipPush) pushHistory();
    clearWarn(true);
    state.cats[i] = true;
    delete state.manualX[i]; delete state.manualQ[i];
    state.hint = null; hideHintBar();
    updateAll();
    ArcadeAudio.play('star'); ArcadeUI.vibrate(10);
    if (countCats() === n) onLevelClear();
    else sendMpProgress();
  }

  function wrongAttempt(r, c) {
    var p = state.puzzle;
    state.mistakes++;
    state.hearts = Math.max(0, state.hearts - 1);
    var rules = explainWrong(r, c);
    highlightRules(rules, 1700);
    highlightWarn(rules, 1700);
    shakeBoard();
    ArcadeAudio.play('miss'); ArcadeUI.vibrate([35, 45, 35]);
    ArcadeUI.toast('😿 ' + ruleMessage(rules), 2100);
    state.hint = null; hideHintBar();
    updateAll(true);
    sendMpProgress();
    if (state.hearts <= 0) onOutOfHearts();
  }

  function removeCat(r, c) {
    if (state.phase !== 'playing') return;
    var p = state.puzzle, i = r * p.size + c;
    if (!state.cats[i]) return;
    pushHistory();
    delete state.cats[i];
    state.hint = null; hideHintBar(); clearWarn(true);
    updateAll();
    ArcadeAudio.play('flip');
    sendMpProgress();
  }

  function singleMark(i, kind) {
    if (state.phase !== 'playing') return;
    if (state.blocked[i]) {
      ArcadeAudio.play('bump'); ArcadeUI.vibrate(8);
      ArcadeUI.toast('여기는 이미 고양이가 될 수 없는 칸이에요!', 1300);
      return;
    }
    state.hint = null; hideHintBar(); clearWarn(true);
    if (kind === 'x') {
      if (state.manualX[i]) { pushHistory(); delete state.manualX[i]; ArcadeAudio.play('flip'); }
      else { pushHistory(); state.manualX[i] = true; delete state.manualQ[i]; ArcadeAudio.play('tap'); }
    } else {
      if (state.manualQ[i]) { pushHistory(); delete state.manualQ[i]; ArcadeAudio.play('flip'); }
      else { pushHistory(); state.manualQ[i] = true; delete state.manualX[i]; ArcadeAudio.play('pop'); }
    }
    updateAll();
  }

  function onBoardClick(e) {
    var cell = e.target && e.target.closest ? e.target.closest('.md-cell') : null;
    if (!cell) return;
    if (state.phase !== 'playing') return;
    var p = state.puzzle;
    if (!p) return;
    var r = +cell.getAttribute('data-r'), c = +cell.getAttribute('data-c'), n = p.size, i = r * n + c;
    var now = (window.performance && performance.now) ? performance.now() : Date.now();
    var last = state.tapInfo;
    // 더블탭(고양이 놓기)은 '빈 칸'을 처음 탭한 직후 같은 칸을 한 번 더 탭했을 때만!
    // (이미 X·? 가 있던 칸을 두 번 눌러 표시를 껐다 켜는 동작이 실수로 고양이 시도가 되지 않게)
    var isDouble = !!(last && last.r === r && last.c === c && (now - last.t) < TAP_WINDOW && state.tool !== 'cat' && last.fromEmpty);
    if (state.cats[i]) { state.tapInfo = null; removeCat(r, c); return; }
    if (isDouble) { state.tapInfo = null; placeCat(r, c, { skipPush: true }); return; }
    var preView = viewOf(i);
    state.tapInfo = { r: r, c: c, t: now, fromEmpty: preView === 'empty' };
    if (state.tool === 'cat') { state.tapInfo = null; placeCat(r, c); return; }
    if (state.tool === 'x') singleMark(i, 'x');
    else if (state.tool === 'q') singleMark(i, 'q');
  }

  function undoMove() {
    if (state.phase !== 'playing') return;
    if (!state.history.length) { ArcadeUI.toast('되돌릴 동작이 없어요!', 1200); return; }
    var snap = state.history.pop();
    state.cats = snap.cats; state.manualX = snap.manualX; state.manualQ = snap.manualQ;
    state.hearts = snap.hearts; state.mistakes = snap.mistakes; state.hintsUsed = snap.hintsUsed;
    state.hint = null; state.tapInfo = null; hideHintBar(); clearWarn(true);
    updateAll();
    ArcadeAudio.play('flip');
    sendMpProgress();
  }

  function manualReset() {
    if (mode === 'party') return;
    if (state.phase === 'cleared' || state.phase === 'over') { retryCurrent(); return; }
    if (!state.puzzle) return;
    resetBoardState();
    updateTitle();
    ArcadeUI.toast('처음부터 다시 시작했어요! 🔄', 1400);
  }

  function retryCurrent() {
    if (mode === 'stage') startStage(state.stageIdx);
    else if (mode === 'inf') startInfinite(state.infLevel);
    else if (mode === 'daily') startDaily(parseYmd(state.dailyDate));
  }

  /* ----------------------- 힌트 ----------------------- */
  function fallbackHintFromSolution() {
    var p = state.puzzle, n = p.size;
    for (var r = 0; r < n; r++) {
      var i = r * n + p.solution[r];
      if (!state.cats[i]) return { r: r, c: p.solution[r], kind: 'cat', reason: '정답을 살짝 엿보면, 이 칸이 바로 고양이 자리예요!' };
    }
    for (var fx = 0; fx < n * n; fx++) {
      var fr = Math.floor(fx / n), fc = fx % n;
      if (!state.cats[fx] && !state.manualX[fx] && !state.blocked[fx] && p.solution[fr] !== fc) {
        return { r: fr, c: fc, kind: 'x', reason: '정답을 살짝 엿보면, 이 칸에는 고양이가 없어요!' };
      }
    }
    return null;
  }

  function computeHint() {
    var p = state.puzzle, n = p.size;
    var rowHas = {}, colHas = {}, regHas = {};
    Object.keys(state.cats).forEach(function (k) { var i = +k, r = Math.floor(i / n), c = i % n; rowHas[r] = 1; colHas[c] = 1; regHas[p.regions[i]] = 1; });
    function isCand(i) { return !state.cats[i] && !state.blocked[i]; }

    // 1) 한 가로줄에 들어갈 수 있는 칸이 하나뿐 → 확정 고양이
    for (var r = 0; r < n; r++) if (!rowHas[r]) {
      var cands = [];
      for (var c = 0; c < n; c++) { var i = r * n + c; if (isCand(i)) cands.push(i); }
      if (cands.length === 1) return { r: Math.floor(cands[0] / n), c: cands[0] % n, kind: 'cat', reason: (r + 1) + '번째 가로줄에서 고양이가 들어갈 수 있는 칸은 여기 하나뿐이에요!' };
    }
    // 2) 한 세로줄에 하나뿐 → 확정 고양이
    for (var c2 = 0; c2 < n; c2++) if (!colHas[c2]) {
      var cands2 = [];
      for (var r2 = 0; r2 < n; r2++) { var i2 = r2 * n + c2; if (isCand(i2)) cands2.push(i2); }
      if (cands2.length === 1) return { r: Math.floor(cands2[0] / n), c: cands2[0] % n, kind: 'cat', reason: (c2 + 1) + '번째 세로줄에서 고양이가 들어갈 수 있는 칸은 여기 하나뿐이에요!' };
    }
    // 3) 한 색 영역에 하나뿐 → 확정 고양이
    for (var g = 0; g < n; g++) if (!regHas[g]) {
      var cands3 = [];
      for (var j = 0; j < n * n; j++) if (p.regions[j] === g && isCand(j)) cands3.push(j);
      if (cands3.length === 1) return { r: Math.floor(cands3[0] / n), c: cands3[0] % n, kind: 'cat', reason: '이 색 영역에서 고양이가 들어갈 수 있는 칸은 여기 하나뿐이에요!' };
    }
    // 4) 여기에 고양이를 놓으면 다른 줄/영역에 자리가 없어지는 칸 → 확정 X
    for (var rr = 0; rr < n; rr++) for (var cc = 0; cc < n; cc++) {
      var ii = rr * n + cc;
      if (!isCand(ii)) continue;
      var sim = copyObj(state.cats); sim[ii] = true;
      var b2 = computeBlockedForCats(sim, n, p.regions);
      var rowH = {}, colH = {}, regH = {};
      Object.keys(sim).forEach(function (key) { var q = +key, qr = Math.floor(q / n), qc = q % n; rowH[qr] = 1; colH[qc] = 1; regH[p.regions[q]] = 1; });
      var dead = null, k;
      for (var r4 = 0; r4 < n && !dead; r4++) if (!rowH[r4]) {
        var any = false; for (k = 0; k < n; k++) if (!b2[r4 * n + k]) { any = true; break; }
        if (!any) dead = '가로줄';
      }
      for (var c5 = 0; c5 < n && !dead; c5++) if (!colH[c5]) {
        var any2 = false; for (k = 0; k < n; k++) if (!b2[k * n + c5]) { any2 = true; break; }
        if (!any2) dead = '세로줄';
      }
      for (var g2 = 0; g2 < n && !dead; g2++) if (!regH[g2]) {
        var any3 = false; for (k = 0; k < n * n; k++) if (p.regions[k] === g2 && !b2[k]) { any3 = true; break; }
        if (!any3) dead = '색 영역';
      }
      if (dead) return { r: rr, c: cc, kind: 'x', reason: '여기에 고양이를 놓으면 ' + dead + '에 고양이 자리가 없어져요. 그래서 이 칸은 X예요!' };
    }
    // 5) 그래도 없으면 정답에서 안내
    return fallbackHintFromSolution();
  }

  function doHint() {
    if (state.phase !== 'playing') return;
    var h = computeHint();
    if (!h) { ArcadeUI.toast('지금은 알려 줄 힌트가 없어요!', 1200); return; }
    if ((h.kind === 'cat' && state.puzzle.solution[h.r] !== h.c) || (h.kind === 'x' && state.puzzle.solution[h.r] === h.c)) {
      h = fallbackHintFromSolution();
      if (!h) return;
    }
    state.hintsUsed++;
    state.hint = h;
    state.hintText = h.reason;
    hintBar.textContent = '💡 ' + h.reason;
    hintBar.classList.remove('hidden');
    updateAll();
    ArcadeAudio.play('pop');
  }

  /* ----------------------- 클리어 / 게임 오버 ----------------------- */
  function onLevelClear() {
    state.phase = 'cleared';
    boardEl.classList.add('is-cleared');
    var n = state.puzzle.size;
    var secs = Math.max(0.1, (Date.now() - state.startTs) / 1000);
    var stars = computeStars();
    state.lastStars = stars;
    if (mode === 'stage') {
      ArcadeStorage.recordStars(GAME_ID, 'stage-' + (state.stageIdx + 1), stars);
      ArcadeStorage.recordBest(GAME_ID, 'stage-' + (state.stageIdx + 1) + '-time', Math.round(secs * 10) / 10, true);
    } else if (mode === 'inf') {
      ArcadeStorage.recordBest(GAME_ID, 'inf-best', state.infLevel, false);
      ArcadeStorage.recordBest(GAME_ID, 'inf-time-' + state.infLevel, Math.round(secs * 10) / 10, true);
    } else if (mode === 'daily') {
      ArcadeStorage.recordBest(GAME_ID, 'daily-' + state.dailyDate, 1, false);
      ArcadeStorage.recordBest(GAME_ID, 'daily-time-' + state.dailyDate, Math.round(secs * 10) / 10, true);
    }
    ArcadeAudio.play('complete');
    after(function () { ArcadeAudio.play('win'); }, 170);
    ArcadeUI.confetti(46);
    ArcadeUI.vibrate([40, 30, 60]);
    updateHud();
    if (mode === 'party') {
      sendMpProgress();
      if (state.phase === 'cleared') showRaceBanner('🎉 완성!', partyMode === 'cheer' ? '팀 별빛 게이지를 채워요!' : '친구들이 끝날 때까지 기다려요...', 'win');
      return;
    }
    after(function () { showClearModal(stars, secs); }, 850);
  }

  function showClearModal(stars, secs) {
    if (state.phase !== 'cleared') return;
    var n = state.puzzle.size;
    var title = mode === 'stage' ? '레벨 ' + (state.stageIdx + 1) + ' 성공!' : mode === 'inf' ? '무한 레벨 ' + state.infLevel + ' 성공!' : '오늘의 퍼즐 성공!';
    var html = '<div class="big-stars">' + ArcadeUI.starsHTML(stars, 3) + '</div>' +
      '<div class="result-line">실수 ' + state.mistakes + '번 · 힌트 ' + state.hintsUsed + '번 · ' + ArcadeUI.fmtSec(secs * 1000) + '</div>' +
      '<div class="result-line small">🐱 고양이 ' + n + '마리를 모두 찾았어요!</div>';
    var buttons = [];
    if (mode === 'stage' && state.stageIdx + 1 < STAGES.length) {
      buttons.push({ label: '다음 레벨 ▶', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; var nx = state.stageIdx + 1; setTimeout(function () { startStage(nx); }, 60); } });
    } else if (mode === 'inf') {
      buttons.push({ label: '다음 레벨 ▶', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; var lv = state.infLevel + 1; setTimeout(function () { startInfinite(lv); }, 60); } });
    }
    buttons.push({ label: '🔁 다시 도전', variant: 'blue', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { retryCurrent(); }, 60); } });
    buttons.push({ label: mode === 'stage' ? '🗺 스테이지 목록' : '🏠 게임 메뉴로', variant: 'white', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { exitToMenu(mode === 'stage'); }, 60); } });
    currentModal = ArcadeUI.modal({
      icon: '🎉🐱', title: title,
      subtitle: mode === 'stage' ? STAGES[state.stageIdx].name + ' · ' + n + '×' + n : (n + '×' + n + ' 퍼즐'),
      html: html, buttons: buttons, dismissible: false
    });
  }

  function onOutOfHearts() {
    state.phase = 'over';
    if (mode === 'party') {
      if (partyMode === 'cheer') {
        state.mpOut = false;
        updateAll();
        showCheerRetryModal();
        return;
      }
      state.mpOut = true;
      updateAll();
      sendMpProgress();
      showRaceBanner('😿 하트를 다 썼어요!', '친구들이 끝날 때까지 기다려요...', 'lose');
      ArcadeAudio.play('lose');
      if (mpRole === 'host') checkAllFinished();
      return;
    }
    updateAll();
    after(function () {
      if (state.phase !== 'over') return;
      ArcadeAudio.play('lose');
      currentModal = ArcadeUI.modal({
        icon: '😿', title: '하트를 다 썼어요!', subtitle: '괜찮아요! 다시 도전하면 돼요.',
        buttons: [
          { label: '🔁 다시 도전', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { retryCurrent(); }, 60); } },
          { label: '🏠 게임 메뉴로', variant: 'white', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { exitToMenu(mode === 'stage'); }, 60); } }
        ],
        dismissible: false
      });
    }, 520);
  }

  function showCheerRetryModal() {
    closeCurrentModal();
    currentModal = ArcadeUI.modal({
      icon: '😿', title: '하트를 다 썼어요!', subtitle: '응원 모드에서는 몇 번이든 다시 도전할 수 있어요!',
      buttons: [
        { label: '🔁 다시 도전', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { if (mode === 'party' && mpState && mpState.roundActive) { resetBoardState(); sendMpProgress(); } }, 60); } },
        { label: '😺 이번 판은 그만 보기', variant: 'white', sfx: 'tap', onClick: function () { currentModal = null; state.mpOut = true; state.phase = 'over'; sendMpProgress(); showRaceBanner('😺 친구들이 끝나면 결과를 보여 줄게요!', '잠시만 기다려 주세요', 'wait'); } }
      ],
      dismissible: false
    });
  }

  /* ----------------------- 화면 전환 ----------------------- */
  function showPlay() {
    menuEl.classList.add('hidden');
    playEl.classList.remove('hidden');
    try { window.scrollTo(0, 0); } catch (e) {}
  }

  function updateTitle() {
    var t = '', sub = '';
    if (mode === 'stage') {
      var st = STAGES[state.stageIdx];
      t = '레벨 ' + (state.stageIdx + 1);
      sub = state.puzzle.size + '×' + state.puzzle.size + ' · ' + st.name;
    } else if (mode === 'inf') {
      t = '무한 레벨 ' + state.infLevel;
      sub = state.puzzle.size + '×' + state.puzzle.size + ' · 도전!';
    } else if (mode === 'daily') {
      var d = parseYmd(state.dailyDate);
      t = '오늘의 퍼즐';
      sub = (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + DOW_KO[d.getDay()] + '요일 · ' + state.puzzle.size + '×' + state.puzzle.size;
    } else if (mode === 'party') {
      t = partyMode === 'cheer' ? '💖 응원 모드' : '⚔️ 미야오도쿠 레이스';
      sub = state.puzzle.size + '×' + state.puzzle.size + ' · ' + (mpSession ? mpSession.getPlayers().length : 2) + '명';
    }
    levelTitle.textContent = t;
    levelSub.textContent = sub;
  }

  function refreshMenuLabels() {
    var best = ArcadeStorage.getBest(GAME_ID, 'inf-best', 0);
    infBestLabel.textContent = best > 0 ? ('최고 레벨 ' + best + ' · 이어서 레벨 ' + (best + 1) + ' 도전!') : '레벨 1부터 시작! 레벨이 오를수록 보드가 커져요';
    var now = new Date(), ymd = fmtYmd(now);
    var cleared = ArcadeStorage.getBest(GAME_ID, 'daily-' + ymd, 0) === 1;
    var t = ArcadeStorage.getBest(GAME_ID, 'daily-time-' + ymd, 0);
    dailyLabel.textContent = (now.getMonth() + 1) + '월 ' + now.getDate() + '일 ' + DOW_KO[now.getDay()] + '요일 · ' + dailySize(now) + '×' + dailySize(now) +
      (cleared ? (' · ✅ 오늘 완료' + (t ? ' (' + t + '초)' : '')) : ' · 아직 안 풀었어요!');
  }

  function renderStages() {
    stageGrid.innerHTML = '';
    STAGES.forEach(function (st, idx) {
      var stars = ArcadeStorage.getStars(GAME_ID, 'stage-' + (idx + 1));
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'md-stage-btn';
      btn.setAttribute('data-idx', String(idx));
      btn.setAttribute('data-sfx', 'tap');
      btn.innerHTML =
        '<div class="st-top"><span class="st-num">Lv.' + (idx + 1) + '</span><span class="st-stars">' + ArcadeUI.starsHTML(stars, 3) + '</span></div>' +
        '<div class="st-name">' + esc(st.name) + '</div>' +
        '<div class="st-sub">' + st.size + '×' + st.size + ' · 고양이 ' + st.size + '마리</div>';
      stageGrid.appendChild(btn);
    });
  }

  function exitToMenu(showStages) {
    clearTimers(); closeCurrentModal();
    clearWarn(true); clearRuleHighlight(); hideRaceBanner(); hideHintBar();
    if (mpSession) { try { mpSession.leave(); } catch (e) {} }
    cleanupParty();
    if (shakeTimer) { clearTimeout(shakeTimer); shakeTimer = null; }
    boardEl.classList.remove('is-cleared', 'shake');
    state.phase = 'idle';
    state.puzzle = null;
    mode = null;
    playEl.classList.add('hidden');
    menuEl.classList.remove('hidden');
    stagePanel.classList.add('hidden');
    lobbyWrap.classList.add('hidden');
    destroyLobby();
    refreshMenuLabels();
    if (showStages) { stagePanel.classList.remove('hidden'); renderStages(); }
    try { window.scrollTo(0, 0); } catch (e) {}
  }

  function confirmExit() {
    if (mode === 'party') { exitToMenu(); return; }
    if (state.phase === 'playing' && countCats() > 0) {
      closeCurrentModal();
      currentModal = ArcadeUI.modal({
        icon: '🐱', title: '그만둘까요?', subtitle: '지금까지 찾은 고양이가 사라져요.',
        buttons: [
          { label: '계속 놀기', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; } },
          { label: '그만두기', variant: 'white', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { exitToMenu(mode === 'stage'); }, 60); } }
        ],
        dismissible: true
      });
      return;
    }
    exitToMenu(mode === 'stage');
  }

  /* ----------------------- 시작: 스테이지/무한/데일리 ----------------------- */
  function startStage(idx) {
    idx = Math.max(0, Math.min(STAGES.length - 1, Number(idx) || 0));
    cleanupParty();
    clearTimers(); closeCurrentModal();
    mode = 'stage'; state.stageIdx = idx;
    playBarEl.innerHTML = ''; mpSide.innerHTML = '';
    btnReset.classList.remove('hidden');
    loadPuzzle(puzzleFromStage(idx), { kind: 'stage', idx: idx });
    showPlay(); updateTitle();
    ArcadeAudio.play('go');
  }

  function startInfinite(level) {
    level = Math.max(1, Number(level) || 1);
    cleanupParty();
    clearTimers(); closeCurrentModal();
    mode = 'inf'; state.infLevel = level;
    playBarEl.innerHTML = ''; mpSide.innerHTML = '';
    btnReset.classList.remove('hidden');
    var p = getGeneratedPuzzle(infSize(level), infSeed(level));
    loadPuzzle({ size: p.size, regions: p.regions.slice(), solution: p.solution.slice(), seed: p.seed, from: 'generated' }, { kind: 'inf', level: level });
    showPlay(); updateTitle();
    ArcadeAudio.play('go');
  }

  function startDaily(when) {
    var d = when instanceof Date ? when : new Date();
    cleanupParty();
    clearTimers(); closeCurrentModal();
    mode = 'daily'; state.dailyDate = fmtYmd(d);
    playBarEl.innerHTML = ''; mpSide.innerHTML = '';
    btnReset.classList.remove('hidden');
    var p = getGeneratedPuzzle(dailySize(d), dailySeed(state.dailyDate));
    loadPuzzle({ size: p.size, regions: p.regions.slice(), solution: p.solution.slice(), seed: p.seed, from: 'generated' }, { kind: 'daily', ymd: state.dailyDate });
    showPlay(); updateTitle();
    ArcadeAudio.play('go');
  }

  /* ----------------------- 설정 ----------------------- */
  function updateSoundToggle() {
    var muted = ArcadeAudio.isMuted();
    if (soundToggle) soundToggle.textContent = muted ? '🔇 소리 꺼짐' : '🔊 소리 켜짐';
    if (soundStateText) soundStateText.textContent = muted ? '꺼짐' : '켜짐';
  }

  function setAutoX(on) {
    autoXOn = !!on;
    try { window.localStorage.setItem(AUTO_X_KEY, autoXOn ? '1' : '0'); } catch (e) {}
    autoXToggle.setAttribute('aria-pressed', autoXOn ? 'true' : 'false');
    if (state.puzzle) paint();
  }

  function showHelp() {
    closeCurrentModal();
    currentModal = ArcadeUI.modal({
      icon: '🐱', title: '미야오도쿠 노는 법',
      subtitle: '세 가지 규칙만 지키면 돼요!',
      html: '<div style="text-align:left;line-height:1.65;font-weight:700;font-size:0.9rem;">' +
        '<p>① <b>색상당 고양이 1마리</b> — 같은 색 영역마다 딱 한 마리!</p>' +
        '<p>② <b>열과 행당 고양이 1마리</b> — 가로줄·세로줄마다 딱 한 마리!</p>' +
        '<p>③ <b>고양이는 서로 닿을 수 없어요</b> — 상하좌우는 물론 대각선도 안 돼요!</p>' +
        '<p>👆 빈 칸 <b>한 번 탭</b> → ❌ 표시, <b>두 번 톡톡(더블탭)</b> → 🐱 놓기</p>' +
        '<p>아래 도구로 <b>❓ 메모</b>, <b>💡 힌트</b>, <b>↩️ 되돌리기</b>도 써 보세요. 틀린 곳에 고양이를 놓으면 하트가 하나 줄어요!</p>' +
        '</div>',
      buttons: [{ label: '알겠어요!', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; } }],
      dismissible: true
    });
  }

  /* ----------------------- 멀티플레이 (2~6인 레이스 · 응원) ----------------------- */
  function blankProgress(total) { return { placed: 0, hearts: MAX_HEARTS, done: false, out: false, order: 0, total: total || 0 }; }
  function heartsText(h) { h = Number(h) || 0; if (h <= 0) return '💔 하트 없음'; var s = ''; for (var i = 0; i < h; i++) s += '❤️'; return s; }

  function hideRaceBanner() { if (raceBanner) raceBanner.className = 'race-banner hidden'; }
  function showRaceBanner(title, sub, kind) {
    raceBanner.className = 'race-banner ' + (kind || 'wait');
    raceBanner.innerHTML = '<div class="rb-title">' + esc(title) + '</div>' + (sub ? '<div class="rb-sub">' + esc(sub) + '</div>' : '');
  }

  function destroyLobby() {
    if (lobbyCtl) { try { lobbyCtl.destroy(); } catch (e) {} lobbyCtl = null; }
  }

  function cleanupParty() {
    clearTimers();
    hideRaceBanner();
    if (playBarCtl) { try { playBarCtl.destroy(); } catch (e) {} playBarCtl = null; }
    if (lbCtl) { try { lbCtl.destroy(); } catch (e) {} lbCtl = null; }
    if (cheerKit) { try { cheerKit.destroy(); } catch (e) {} cheerKit = null; }
    if (playBarEl) playBarEl.innerHTML = '';
    if (mpSide) mpSide.innerHTML = '';
    mpSession = null; mpState = null; partyMode = null;
    if (btnReset) btnReset.classList.remove('hidden');
  }

  function findPlayer(id) {
    if (!mpSession) return null;
    var ps = mpSession.getPlayers();
    for (var i = 0; i < ps.length; i++) if (ps[i].id === id) return ps[i];
    return null;
  }

  function openLobbyMP() {
    stagePanel.classList.add('hidden');
    lobbyWrap.classList.remove('hidden');
    destroyLobby();
    lobbyCtl = ArcadeMP.openLobby(lobbyBox, {
      gameId: GAME_ID,
      icon: '🐱',
      onStart: function (s) {
        if (s.roomMode === 'cheer') openPartyFromLobby(s, 'cheer');
        else openPartyFromLobby(s, 'battle');
      },
      onCancel: function () { lobbyCtl = null; lobbyWrap.classList.add('hidden'); }
    });
  }

  function openPartyFromLobby(s, kind) {
    cleanupParty();
    partyMode = kind; mpSession = s; mpRole = s.role; mode = 'party';
    mpState = { active: true, roundActive: false, round: 0, matchCount: 0, stageIdx: 0, total: 0, orderCounter: 0, progress: {}, phase: 'waiting' };
    s.getPlayers().forEach(function (p) { mpState.progress[p.id] = blankProgress(); });
    lobbyWrap.classList.add('hidden'); stagePanel.classList.add('hidden');
    closeCurrentModal(); clearTimers();
    showPlay();
    playBarCtl = ArcadeMP.mountPlayBar(playBarEl, s, { onLeave: confirmExit });
    btnReset.classList.add('hidden');
    if (partyMode === 'cheer') {
      cheerKit = ArcadeMP.createCheerKit(s, {
        container: mpSide,
        title: '🐱 미야오도쿠 응원 모드',
        panelTitle: '💖 우리 팀 별빛 게이지',
        goalLabel: '같은 보드를 함께 풀어 팀 별빛 게이지를 채워요! 승패는 없어요',
        onFinish: function () { if (mpState) { mpState.active = false; mpState.roundActive = false; } },
        onRestart: function () { hostStartMatch(); },
        onExit: function () { exitToMenu(); }
      });
    } else {
      lbCtl = ArcadeMP.mountLeaderboard(mpSide, s, { title: '🏆 실시간 레이스 (완성 순서)' });
    }
    showRaceBanner('곧 시작...', mpRole === 'host' ? '첫 판을 준비해요!' : '호스트가 시작하길 기다리는 중...', 'wait');
    updateMpUi();

    s.on('message', onPartyMessage);
    s.on('peerBye', function (d) {
      if (mpRole === 'guest' && d && d.id === 'host') {
        clearTimers(); if (mpState) mpState.active = false;
        closeCurrentModal(); hideRaceBanner();
        currentModal = ArcadeUI.modal({
          icon: '😢', title: '호스트가 나갔어요', subtitle: '방장이 나가서 게임을 계속할 수 없어요.',
          buttons: [{ label: '🎮 게임 메뉴로', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { exitToMenu(); }, 60); } }],
          dismissible: false
        });
      } else if (mpRole === 'host') {
        ArcadeUI.toast((d && d.name ? d.name + ' 님이 나갔어요. ' : '한 명이 나갔어요. ') + '나머지 친구들과 계속해요!', 1900);
        updateMpUi();
        checkAllFinished();
      }
    });
    s.on('players', function () { updateMpUi(); });
    s.on('peerJoin', function (d) { if (d && d.reconnected) ArcadeUI.toast('다시 연결됐어요! 🎉', 1400); });
    s.on('error', function (e) { if (playEl && !playEl.classList.contains('hidden')) ArcadeUI.toast(ArcadeMP.errorMessageFor(e)); });
    if (mpRole === 'host') {
      after(function () { if (mpSession && !mpSession.closed && mpState && mpState.active) hostStartMatch(); }, 350);
    }
  }

  function hostStartMatch() {
    if (!mpSession || mpSession.closed || mpRole !== 'host' || !mpState) return;
    clearTimers(); closeCurrentModal();
    var stageIdx = RACE_POOL[mpState.matchCount % RACE_POOL.length];
    mpState.matchCount++;
    mpState.round = 1; mpState.orderCounter = 0; mpState.active = true; mpState.roundActive = true;
    mpState.stageIdx = stageIdx;
    mpState.total = STAGES[stageIdx].size;
    if (partyMode === 'cheer' && cheerKit) { try { cheerKit.reset(); } catch (e) {} }
    mpSession.send('md:start', { round: 1, stageIdx: stageIdx, cheer: partyMode === 'cheer' });
    localStartRound(1, stageIdx);
    // 안전장치: 아주 오래 걸리면 호스트가 판을 마무리 (5분)
    after(function () { if (mpState && mpState.roundActive) { if (partyMode === 'cheer') { if (cheerKit && !cheerKit.isFinished()) cheerKit.finish(); } else hostFinishRace(); } }, 300000);
  }

  function localStartRound(round, stageIdx) {
    clearTimers(); closeCurrentModal(); clearWarn(true); clearRuleHighlight();
    if (!mpState) return;
    mpState.round = round || 1;
    mpState.roundActive = true;
    mpState.phase = 'countdown';
    mpState.stageIdx = stageIdx;
    var puzzle = puzzleFromStage(stageIdx);
    mpState.total = puzzle.size;
    mpState.orderCounter = 0;
    mpSession.getPlayers().forEach(function (p) { mpState.progress[p.id] = blankProgress(puzzle.size); });
    loadPuzzle(puzzle, { kind: 'party', stageIdx: stageIdx });
    state.phase = 'countdown';
    updateTitle();
    updateMpUi();
    var label = (partyMode === 'cheer' ? '💖 함께 풀어요!' : '🏁 먼저 완성하면 1위!') + ' (' + puzzle.size + '×' + puzzle.size + ')';
    var n = 3;
    after(function step() {
      if (!mpState || !mpState.roundActive) return;
      if (n > 0) {
        showRaceBanner(String(n), label, 'wait');
        ArcadeAudio.play('tick');
        n--;
        after(step, 650);
      } else {
        hideRaceBanner();
        state.phase = 'playing';
        if (mpState) mpState.phase = 'playing';
        state.startTs = Date.now();
        updateControls();
        ArcadeAudio.play('go');
      }
    }, 120);
  }

  function cheerPct(pr) {
    if (!pr) return 0;
    var total = pr.total || (mpState && mpState.total) || 1;
    if (pr.done) return 100;
    return Math.max(0, Math.min(100, Math.round((pr.placed || 0) / total * 100)));
  }

  function myProgressSnapshot() {
    var n = state.puzzle ? state.puzzle.size : 0;
    var out = state.phase === 'over' && (partyMode !== 'cheer' || state.mpOut);
    return { placed: countCats(), hearts: state.hearts, total: n, done: state.phase === 'cleared', out: !!out };
  }

  function hostApplyProgress(id, snap) {
    if (!mpState || !mpState.roundActive) return;
    var pr = mpState.progress[id];
    if (!pr) pr = mpState.progress[id] = blankProgress(snap.total || mpState.total);
    if (pr.done || pr.out) return;
    pr.total = snap.total || mpState.total || pr.total;
    pr.placed = Math.max(pr.placed || 0, Number(snap.placed) || 0);
    pr.hearts = Math.max(0, Number(snap.hearts === undefined ? pr.hearts : snap.hearts) || 0);
    if (snap.done) { pr.done = true; pr.placed = pr.total; pr.order = ++mpState.orderCounter; }
    else if (snap.out) { pr.out = true; }
    if (partyMode === 'cheer' && cheerKit) { try { cheerKit.setPlayerProgress(id, cheerPct(pr)); } catch (e) {} }
    broadcastStandings();
    updateMpUi();
    checkAllFinished();
  }

  function broadcastStandings() {
    if (mpRole !== 'host' || !mpSession || mpSession.closed || !mpState) return;
    var ids = mpSession.getPlayers().map(function (p) { return p.id; });
    var st = ids.map(function (id) {
      var pr = mpState.progress[id] || blankProgress(mpState.total);
      return { id: id, placed: pr.placed || 0, hearts: pr.hearts || 0, done: !!pr.done, out: !!pr.out, order: pr.order || 0, total: pr.total || mpState.total };
    });
    mpSession.send('md:standings', { round: mpState.round, standings: st });
  }

  function checkAllFinished() {
    if (mpRole !== 'host' || !mpSession || mpSession.closed || !mpState || !mpState.roundActive) return;
    var ids = mpSession.getPlayers().map(function (p) { return p.id; });
    if (!ids.length) return;
    var all = ids.every(function (id) { var pr = mpState.progress[id]; return pr && (pr.done || pr.out); });
    if (!all) return;
    if (partyMode === 'cheer') {
      if (cheerKit && cheerKit.isFinished()) { mpState.roundActive = false; return; }
      after(function () {
        if (mpState && mpState.roundActive && cheerKit && !cheerKit.isFinished()) {
          mpState.roundActive = false;
          cheerKit.finish();
        }
      }, 260);
    } else {
      after(function () { if (mpState && mpState.roundActive) hostFinishRace(); }, 220);
    }
  }

  function cmpRaceRows(a, b) {
    if (a.done && b.done) return a.order - b.order;
    if (a.done) return -1;
    if (b.done) return 1;
    if (a.out !== b.out) return a.out ? 1 : -1;
    if (b.placed !== a.placed) return b.placed - a.placed;
    return b.hearts - a.hearts;
  }

  function hostFinishRace() {
    if (mpRole !== 'host' || !mpState || !mpState.roundActive) return;
    mpState.roundActive = false;
    var ids = mpSession.getPlayers().map(function (p) { return p.id; });
    var rows = ids.map(function (id) {
      var pr = mpState.progress[id] || blankProgress(mpState.total);
      return { id: id, placed: pr.done ? (pr.total || mpState.total) : (pr.placed || 0), hearts: pr.hearts || 0, total: pr.total || mpState.total, done: !!pr.done, out: !!pr.out, order: pr.order || 0 };
    });
    rows.sort(cmpRaceRows);
    rows.forEach(function (r, i) { r.rank = i + 1; });
    var data = { round: mpState.round, rows: rows, cheer: false, matchOver: true };
    mpSession.send('md:result', data);
    applyRaceResult(data);
  }

  function applyRaceResult(data) {
    clearTimers(); closeCurrentModal(); clearWarn(true);
    if (!mpState) return;
    mpState.roundActive = false;
    mpState.phase = 'result';
    if (state.phase === 'playing' || state.phase === 'countdown') state.phase = 'over';
    var myId = mpSession ? mpSession.me.id : 'host';
    var myRow = null;
    (data.rows || []).forEach(function (r) {
      var pr = mpState.progress[r.id] || (mpState.progress[r.id] = blankProgress(r.total));
      pr.placed = r.placed; pr.hearts = r.hearts; pr.done = !!r.done; pr.out = !!r.out; pr.order = r.order; pr.total = r.total;
      if (r.id === myId) myRow = r;
    });
    updateMpUi(); updateHud(); updateControls();
    var rank = myRow ? myRow.rank : null;
    if (myRow && myRow.done && rank === 1) {
      showRaceBanner('🏆 1위!', '가장 먼저 고양이를 모두 찾았어요!', 'win');
      ArcadeAudio.play('win'); ArcadeUI.confetti(42); ArcadeUI.vibrate([45, 35, 70]);
    } else if (myRow && myRow.done) {
      showRaceBanner('👏 ' + rank + '위!', '고양이를 모두 찾았어요!', 'win');
      ArcadeAudio.play('star');
    } else if (myRow && myRow.out) {
      showRaceBanner('😿 ' + rank + '위', '하트를 다 써서 이번 판은 아쉬웠어요!', 'lose');
      ArcadeAudio.play('lose');
    } else {
      showRaceBanner('👏 ' + (rank || '') + '위!', '끝까지 잘 풀었어요!', 'wait');
      ArcadeAudio.play('connect');
    }
    after(function () { showRaceResultModal(data, myRow); }, 1400);
  }

  function showRaceResultModal(data, myRow) {
    var myId = mpSession ? mpSession.me.id : 'host';
    var ranking = data.rows || [];
    var medals = ['🥇', '🥈', '🥉'];
    var html = '<div class="mp-final-rank">';
    ranking.forEach(function (r, i) {
      var p = findPlayer(r.id) || { name: r.name || '친구', color: '#cfc4e6', avatar: '🐱' };
      html += '<div class="mp-final-row' + (r.id === myId ? ' me' : '') + '">' +
        '<span>' + (i < 3 ? medals[i] : (i + 1)) + '</span>' +
        '<span class="mfr-dot" style="background:' + esc(p.color) + '">' + esc(p.avatar || '🐱') + '</span>' +
        '<b>' + esc(p.name) + '</b>' +
        '<span>' + (r.done ? '완성 🐱' : (r.placed + '/' + r.total)) + ' · ❤️' + r.hearts + '</span></div>';
    });
    html += '</div><div class="result-line small">같은 보드 · 먼저 완성한 사람이 1위!</div>';
    var buttons = [];
    if (mpRole === 'host') {
      buttons.push({ label: '🔁 다시 레이스', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { hostStartMatch(); }, 60); } });
    } else {
      buttons.push({ label: '🔁 다시 레이스 요청', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; if (mpSession && !mpSession.closed) { mpSession.send('md:rematch', {}); ArcadeUI.toast('다시 레이스를 요청했어요! 🐱', 1600); } } });
    }
    buttons.push({ label: '🏠 게임 메뉴로', variant: 'white', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { exitToMenu(); }, 60); } });
    var win = myRow && myRow.rank === 1 && myRow.done;
    currentModal = ArcadeUI.modal({
      icon: win ? '🏆' : '🐱',
      title: win ? '미야오도쿠 레이스 승리!' : (myRow && myRow.done ? '완성! ' + myRow.rank + '위예요!' : '레이스 끝! 잘했어요!'),
      subtitle: '실시간 미야오도쿠 레이스 · ' + ranking.length + '명',
      html: html, buttons: buttons, dismissible: false
    });
  }

  function updateMpUi() {
    if (mode !== 'party' || !mpSession || !mpState) return;
    var ps = mpSession.getPlayers();
    var total = mpState.total || (state.puzzle ? state.puzzle.size : 0) || 1;
    var rows = ps.map(function (p) {
      var pr = mpState.progress[p.id] || blankProgress(total);
      var t = pr.total || total;
      var pct = pr.done ? 100 : Math.min(100, Math.round((pr.placed || 0) / t * 100));
      var text = pr.done ? '완성 🐱' : (pr.out ? '탈락 😿' : ((pr.placed || 0) + '/' + t));
      var sub = pr.done ? ('❤️ ' + (pr.hearts || 0) + ' 남기고 완성') : (pr.out ? '하트 소진' : heartsText(pr.hearts));
      return { id: p.id, value: pct, text: text, sub: sub, _placed: pr.placed || 0, _hearts: pr.hearts || 0, _done: !!pr.done, _out: !!pr.out, _order: pr.order || 0 };
    });
    rows.sort(function (a, b) {
      if (a._done && b._done) return a._order - b._order;
      if (a._done) return -1;
      if (b._done) return 1;
      if (a._out !== b._out) return a._out ? 1 : -1;
      if (b._placed !== a._placed) return b._placed - a._placed;
      return b._hearts - a._hearts;
    });
    if (lbCtl) lbCtl.update(rows.map(function (r) { return { id: r.id, value: r.value, text: r.text, sub: r.sub }; }));
    var sub = (state.puzzle ? state.puzzle.size : 0) + '×' + (state.puzzle ? state.puzzle.size : 0) + ' · ' + ps.length + '명';
    levelSub.textContent = sub;
  }

  function sendMpProgress() {
    if (mode !== 'party' || !mpSession || mpSession.closed || !mpState || !mpState.roundActive) return;
    if (state.phase === 'countdown' || state.phase === 'idle' || state.phase === 'cleared' && !mpState.roundActive) return;
    var snap = myProgressSnapshot();
    var myId = mpSession.me.id;
    if (mpRole === 'host') {
      hostApplyProgress(myId, snap);
    } else {
      // 게스트: 내 화면에는 바로 반영(낙관적)하고 호스트에게 보낸다
      var pr = mpState.progress[myId] || (mpState.progress[myId] = blankProgress(snap.total));
      pr.total = snap.total;
      pr.placed = Math.max(pr.placed || 0, snap.placed);
      pr.hearts = snap.hearts;
      if (snap.done) { pr.done = true; if (!pr.order) pr.order = 9999; }
      if (snap.out) pr.out = true;
      updateMpUi();
      mpSession.send('md:progress', snap);
    }
  }

  function onPartyMessage(msg) {
    if (!mpSession || mpSession.closed || !mpState || !msg) return;
    var t = msg.type, data = msg.data || {};
    if (mpRole === 'host') {
      if (t === 'md:progress') hostApplyProgress(msg.from, data);
      else if (t === 'md:rematch') { if (!mpState.roundActive) { closeCurrentModal(); hostStartMatch(); } }
      return;
    }
    if (t === 'md:start') {
      clearTimers(); closeCurrentModal();
      localStartRound(data.round || 1, data.stageIdx);
    } else if (t === 'md:standings') {
      (data.standings || []).forEach(function (st) {
        var pr = mpState.progress[st.id] || (mpState.progress[st.id] = blankProgress(st.total));
        pr.placed = st.placed; pr.hearts = st.hearts; pr.done = !!st.done; pr.out = !!st.out; pr.order = st.order; pr.total = st.total;
      });
      updateMpUi();
    } else if (t === 'md:result') {
      applyRaceResult(data);
    }
  }

  /* ----------------------- 초기화 ----------------------- */
  function init() {
    menuEl = $('menu'); playEl = $('play');
    stagePanel = $('stagePanel'); stageGrid = $('stageGrid');
    lobbyWrap = $('lobbyWrap'); lobbyBox = $('lobbyBox');
    playBarEl = $('playBar'); mpSide = $('mpSide');
    boardEl = $('board'); raceBanner = $('raceBanner');
    levelTitle = $('levelTitle'); levelSub = $('levelSub');
    placedText = $('placedText'); heartsBox = $('heartsBox'); countPill = $('countPill');
    ruleBadges = $('ruleBadges'); hintBar = $('hintBar');
    settingsPanel = $('settingsPanel'); autoXToggle = $('autoXToggle'); soundToggle = $('soundToggle'); soundStateText = $('soundStateText');
    btnHint = $('btnHint'); btnUndo = $('btnUndo'); btnReset = $('btnReset');
    btnPlayBack = $('btnPlayBack'); btnSettings = $('btnSettings'); btnHelp = $('btnHelp');
    modeBtns = Array.prototype.slice.call(document.querySelectorAll('.md-mode-btn'));
    infBestLabel = $('infBestLabel'); dailyLabel = $('dailyLabel');

    try { autoXOn = window.localStorage.getItem(AUTO_X_KEY) !== '0'; } catch (e) { autoXOn = true; }
    autoXToggle.setAttribute('aria-pressed', autoXOn ? 'true' : 'false');
    updateSoundToggle();

    renderStages();
    refreshMenuLabels();
    updateHud();
    updateControls();

    // 메뉴 버튼
    $('btnStages').addEventListener('click', function () {
      destroyLobby(); lobbyWrap.classList.add('hidden');
      stagePanel.classList.remove('hidden');
      renderStages();
    });
    $('btnStageBack').addEventListener('click', function () { stagePanel.classList.add('hidden'); });
    stageGrid.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.md-stage-btn') : null;
      if (!b) return;
      startStage(Number(b.getAttribute('data-idx')) || 0);
    });
    $('btnInfinite').addEventListener('click', function () {
      var best = ArcadeStorage.getBest(GAME_ID, 'inf-best', 0);
      startInfinite(Math.max(1, best + 1));
    });
    $('btnDaily').addEventListener('click', function () { startDaily(new Date()); });
    $('btnMP').addEventListener('click', openLobbyMP);
    $('backLink').addEventListener('click', function (e) {
      if (!lobbyWrap.classList.contains('hidden')) {
        e.preventDefault(); destroyLobby(); lobbyWrap.classList.add('hidden');
        if (mpSession) { try { mpSession.leave(); } catch (err) {} mpSession = null; }
      }
    });

    // 보드 입력
    boardEl.addEventListener('click', onBoardClick);

    // 도구 선택
    modeBtns.forEach(function (b) {
      b.addEventListener('click', function () {
        state.tool = b.getAttribute('data-mode');
        state.tapInfo = null;
        modeBtns.forEach(function (x) { x.classList.toggle('selected', x === b); });
      });
    });

    // 조작 버튼
    btnHint.addEventListener('click', doHint);
    btnUndo.addEventListener('click', undoMove);
    btnReset.addEventListener('click', manualReset);
    btnPlayBack.addEventListener('click', confirmExit);
    btnSettings.addEventListener('click', function () { settingsPanel.classList.toggle('hidden'); });
    autoXToggle.addEventListener('click', function () {
      setAutoX(!autoXOn);
      ArcadeAudio.play('tap');
      ArcadeUI.toast(autoXOn ? '자동 X 표시를 켰어요! ✕' : '자동 X 표시를 껐어요', 1400);
    });
    soundToggle.addEventListener('click', function () {
      ArcadeAudio.toggleMute();
      updateSoundToggle();
    });
    btnHelp.addEventListener('click', showHelp);

    // 규칙 배지 탭 → 설명
    ruleBadges.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.md-rule') : null;
      if (!b) return;
      var r = Number(b.getAttribute('data-rule'));
      if (RULE_TEXT[r]) ArcadeUI.toast('📜 ' + RULE_TEXT[r], 1900);
    });

    window.addEventListener('beforeunload', function () {
      if (mpSession) { try { mpSession.leave(); } catch (e) {} }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  /* ----------------------- 테스트용 디버그 API ----------------------- */
  window.__mdDebug = {
    getState: function () {
      var p = state.puzzle;
      var cats = Object.keys(state.cats).map(Number);
      var blocked = Object.keys(state.blocked || {}).map(Number);
      return {
        screen: playEl && !playEl.classList.contains('hidden') ? 'play' : 'menu',
        mode: mode, partyMode: partyMode, phase: state.phase,
        stageIdx: state.stageIdx, infLevel: state.infLevel, dailyDate: state.dailyDate,
        size: p ? p.size : 0, placed: cats.length, total: p ? p.size : 0,
        cats: cats, manualX: Object.keys(state.manualX).map(Number), manualQ: Object.keys(state.manualQ).map(Number),
        blocked: blocked,
        hearts: state.hearts, mistakes: state.mistakes, hintsUsed: state.hintsUsed,
        tool: state.tool, autoXOn: autoXOn, historyLen: state.history.length,
        hint: state.hint ? { r: state.hint.r, c: state.hint.c, kind: state.hint.kind } : null,
        hintText: hintBar && !hintBar.classList.contains('hidden') ? hintBar.textContent : '',
        modalOpen: !!document.querySelector('.modal-overlay .modal-card'),
        modalTitle: (function () { var el = document.querySelector('.modal-overlay .modal-title'); return el ? el.textContent : null; })(),
        banner: raceBanner && !raceBanner.classList.contains('hidden') ? raceBanner.textContent : null,
        violateRules: Array.prototype.map.call(document.querySelectorAll('.md-rule.violate'), function (el) { return Number(el.getAttribute('data-rule')); }),
        warnCells: document.querySelectorAll('.md-cell.is-warn').length,
        hintCells: document.querySelectorAll('.md-cell.is-hint').length,
        clearedClass: boardEl ? boardEl.classList.contains('is-cleared') : false,
        lastStars: state.lastStars || 0,
        stageStars: ArcadeStorage.getStars(GAME_ID, 'stage-' + ((state.stageIdx || 0) + 1)),
        infBest: ArcadeStorage.getBest(GAME_ID, 'inf-best', 0),
        dailyCleared: state.dailyDate ? ArcadeStorage.getBest(GAME_ID, 'daily-' + state.dailyDate, 0) : 0,
        mp: mpState ? {
          role: mpRole, round: mpState.round, roundActive: mpState.roundActive, stageIdx: mpState.stageIdx,
          total: mpState.total, phase: mpState.phase, playerCount: mpSession ? mpSession.getPlayers().length : 0,
          progress: JSON.parse(JSON.stringify(mpState.progress)),
          gauge: cheerKit ? cheerKit.getGauge() : null,
          lbRows: document.querySelectorAll('.mp-leaderboard .mp-lb-row').length
        } : null
      };
    },
    getPuzzle: function () {
      if (!state.puzzle) return null;
      return { size: state.puzzle.size, regions: state.puzzle.regions.slice(), solution: state.puzzle.solution.slice(), seed: state.puzzle.seed, colors: (state.puzzle.colors || []).slice() };
    },
    cellCenter: function (r, c) {
      var el = cellEls[r] && cellEls[r][c];
      if (!el) return null;
      var b = el.getBoundingClientRect();
      return { x: b.left + b.width / 2, y: b.top + b.height / 2, w: b.width, h: b.height };
    },
    generatePuzzle: function (n, seed) { return Core.generatePuzzle(n, seed); },
    validatePuzzle: function (p) { return Core.validatePuzzle(p); },
    dailyInfo: function (when) {
      var d = when ? new Date(when) : new Date();
      return { date: fmtYmd(d), size: dailySize(d), seed: dailySeed(fmtYmd(d)) };
    },
    infInfo: function (level) { return { level: level, size: infSize(level), seed: infSeed(level) }; },
    stageInfo: function (idx) { var st = STAGES[idx]; return st ? { id: st.id, name: st.name, size: st.size, regions: st.regions.slice(), solution: st.solution.slice() } : null; },
    stageCount: function () { return STAGES.length; }
  };
})();
