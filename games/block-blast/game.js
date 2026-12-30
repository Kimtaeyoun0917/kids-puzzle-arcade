/* 🧱 블록 블라스트 — 8×8 블록 퍼즐: 1인 스테이지 10단계 + 클래식 무한 + 2인 실시간 대결 */
(function () {
  'use strict';

  var GAME_ID = 'block-blast';
  var $ = function (id) { return document.getElementById(id); };
  var SIZE = 8;

  var PALETTE = ['#ff7eb3', '#59a8ff', '#ffd94a', '#7ee8a2', '#b78bfa', '#ffa24d', '#4fe0d0', '#ff6b7a'];

  /* ----------------------- 블록 조각 정의 ----------------------- */
  var SHAPE_LIST = [
    { id: 'dot', g: ['X'] },
    { id: 'h2', g: ['XX'] },
    { id: 'v2', g: ['X', 'X'] },
    { id: 'h3', g: ['XXX'] },
    { id: 'v3', g: ['X', 'X', 'X'] },
    { id: 'h4', g: ['XXXX'] },
    { id: 'v4', g: ['X', 'X', 'X', 'X'] },
    { id: 'h5', g: ['XXXXX'] },
    { id: 'v5', g: ['X', 'X', 'X', 'X', 'X'] },
    { id: 'sq2', g: ['XX', 'XX'] },
    { id: 'sq3', g: ['XXX', 'XXX', 'XXX'] },
    { id: 'r23', g: ['XXX', 'XXX'] },
    { id: 'r32', g: ['XX', 'XX', 'XX'] },
    { id: 'c1', g: ['XX', 'X.'] },
    { id: 'c2', g: ['XX', '.X'] },
    { id: 'c3', g: ['X.', 'XX'] },
    { id: 'c4', g: ['.X', 'XX'] },
    { id: 'l1', g: ['X.', 'X.', 'XX'] },
    { id: 'l2', g: ['XXX', 'X..'] },
    { id: 'l3', g: ['XX', '.X', '.X'] },
    { id: 'l4', g: ['..X', 'XXX'] },
    { id: 'j1', g: ['.X', '.X', 'XX'] },
    { id: 'j2', g: ['X..', 'XXX'] },
    { id: 'j3', g: ['XX', 'X.', 'X.'] },
    { id: 'j4', g: ['XXX', '..X'] },
    { id: 't1', g: ['XXX', '.X.'] },
    { id: 't2', g: ['.X', 'XX', '.X'] },
    { id: 't3', g: ['.X.', 'XXX'] },
    { id: 't4', g: ['X.', 'XX', 'X.'] },
    { id: 's1', g: ['.XX', 'XX.'] },
    { id: 's2', g: ['X.', 'XX', '.X'] },
    { id: 'z1', g: ['XX.', '.XX'] },
    { id: 'z2', g: ['.X', 'XX', 'X.'] },
    { id: 'plus', g: ['.X.', 'XXX', '.X.'] }
  ];
  var WEIGHTS = {
    dot: 3, h2: 8, v2: 8, h3: 5, v3: 5, h4: 2, v4: 2, h5: 1, v5: 1,
    sq2: 6, sq3: 1, r23: 3, r32: 3,
    c1: 5, c2: 5, c3: 5, c4: 5,
    l1: 3, l2: 3, l3: 3, l4: 3, j1: 3, j2: 3, j3: 3, j4: 3,
    t1: 2, t2: 2, t3: 2, t4: 2,
    s1: 1, s2: 1, z1: 1, z2: 1, plus: 1
  };
  var SHAPES = {};
  var TOTAL_WEIGHT = 0;
  (function buildShapes() {
    for (var i = 0; i < SHAPE_LIST.length; i++) {
      var d = SHAPE_LIST[i];
      var cells = [], w = 0;
      for (var r = 0; r < d.g.length; r++) {
        for (var c = 0; c < d.g[r].length; c++) {
          if (d.g[r][c] === 'X') { cells.push([r, c]); if (c + 1 > w) w = c + 1; }
        }
      }
      SHAPES[d.id] = { id: d.id, cells: cells, w: w, h: d.g.length, size: cells.length };
      TOTAL_WEIGHT += WEIGHTS[d.id] || 1;
    }
  })();

  /* ----------------------- 스테이지 (10단계) ----------------------- */
  var STAGES = [
    { name: '첫 블록', gems: 3, target: 240, s2: 360, s3: 500, seed: 1101 },
    { name: '반짝 보석', gems: 4, target: 320, s2: 480, s3: 650, seed: 2202 },
    { name: '보석 광산', gems: 5, target: 420, s2: 620, s3: 850, seed: 3303 },
    { name: '줄줄이 콤보', gems: 5, target: 520, s2: 760, s3: 1000, seed: 4404 },
    { name: '별빛 상자', gems: 6, target: 620, s2: 900, s3: 1200, seed: 5505 },
    { name: '보석 미로', gems: 6, target: 740, s2: 1050, s3: 1400, seed: 6606 },
    { name: '번개 블록', gems: 7, target: 860, s2: 1200, s3: 1600, seed: 7707 },
    { name: '무지개 광산', gems: 7, target: 1000, s2: 1400, s3: 1850, seed: 8808 },
    { name: '별빛 대장', gems: 8, target: 1150, s2: 1600, s3: 2100, seed: 9909 },
    { name: '블록블라스트 왕', gems: 8, target: 1350, s2: 1850, s3: 2400, seed: 10110 }
  ];

  var TIMED_DURATION = 90;
  var TARGET_SCORE = 1000;
  var TOUCH_LIFT = 56;

  /* ----------------------- DOM ----------------------- */
  var menuEl, playEl, stagePanel, stageGrid, lobbyWrap, lobbyBox, playBarEl;
  var soloHud, raceHud, hudStage, hudScore, hudGems, hudBest, hudCombo;
  var raceMeDot, raceMeName, raceMeFill, raceMeScore, raceOppDot, raceOppName, raceOppFill, raceOppScore;
  var raceModePill, raceTimePill, raceComboPill;
  var boardEl, boardFxEl, raceBanner, trayEl, slotEls, blockTipEl, btnReset, btnQuit, backLink, btnStageBack;
  var dragRoot, modeTimedBtn, modeRaceBtn;
  var cellEls = [];

  /* ----------------------- 상태 ----------------------- */
  var mode = 'stage'; // stage | classic | battle
  var phase = 'idle'; // idle | playing | clearing | cleared | over | battle
  var stageIdx = 0;
  var grid = [];
  var gems = {};
  var gemsTotal = 0, gemsCleared = 0;
  var tray = [null, null, null];
  var score = 0, combo = 0, piecesPlaced = 0;
  var rng = Math.random;
  var timers = [];
  var currentModal = null;
  var battleInterval = null;

  // 2인 대결
  var session = null, role = 'host', lobbyCtl = null, playBarCtl = null;
  var players = { me: { name: '아이1', color: '#ff6fa8' }, opp: { name: '아이2', color: '#4f9dff' } };
  var battleMode = 'timed'; // timed | race
  var battleCfg = { mode: 'timed', duration: TIMED_DURATION, target: TARGET_SCORE };
  var battlePhase = 'idle'; // idle | countdown | playing | resolving | paused | over
  var battleScore = { me: 0, opp: 0 };
  var battleTimeLeft = 0;
  var battleDoneLocal = false, battleOppDone = false, battleOppDoneScore = 0;
  var battleResultShown = false;
  var battleLastResult = null;
  // v1.3.0: 3~6인 파티 / 💖 응원 모드
  var partyMode = null; // null | 'party' | 'cheer'
  var bParty = null; // {scores, done, ranking, over, finishTimer}
  var lbCtl = null;
  var cheerKit = null;
  var CHEER_POINT_GOAL = 500;

  // 드래그
  var drag = null;

  /* ----------------------- 공용 도우미 ----------------------- */
  function after(fn, ms) {
    var id = setTimeout(function () {
      var i = timers.indexOf(id); if (i >= 0) timers.splice(i, 1);
      fn();
    }, ms);
    timers.push(id);
    return id;
  }
  function clearTimers() {
    for (var i = 0; i < timers.length; i++) clearTimeout(timers[i]);
    timers = [];
    clearBattleInterval();
  }
  function clearBattleInterval() {
    if (battleInterval) { clearInterval(battleInterval); battleInterval = null; }
  }
  function closeCurrentModal() { if (currentModal) { try { currentModal.close(); } catch (e) {} currentModal = null; } }
  function esc(s) { return ArcadeUI.esc(s); }
  function emptyGrid() {
    var g = [];
    for (var r = 0; r < SIZE; r++) { g.push([]); for (var c = 0; c < SIZE; c++) g[r].push(null); }
    return g;
  }
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function inArrayNumber(arr, x) { for (var i = 0; i < arr.length; i++) if (arr[i] === x) return true; return false; }

  /* ----------------------- 조각 생성 ----------------------- */
  function makePiece(r, color) {
    var x = r() * TOTAL_WEIGHT, id = null;
    for (var i = 0; i < SHAPE_LIST.length; i++) {
      var idc = SHAPE_LIST[i].id, w = WEIGHTS[idc] || 1;
      if (x < w) { id = idc; break; }
      x -= w;
    }
    var def = SHAPES[id || 'dot'];
    return { id: def.id, cells: def.cells, w: def.w, h: def.h, size: def.size, color: color };
  }
  function newTray(r) {
    var colors = PALETTE.slice();
    for (var i = colors.length - 1; i > 0; i--) {
      var j = Math.floor(r() * (i + 1));
      var t = colors[i]; colors[i] = colors[j]; colors[j] = t;
    }
    var out = [];
    for (var k = 0; k < 3; k++) out.push(makePiece(r, colors[k]));
    return out;
  }

  /* ----------------------- 판 규칙 ----------------------- */
  function canPlace(piece, r0, c0) {
    if (!piece) return false;
    for (var i = 0; i < piece.cells.length; i++) {
      var r = r0 + piece.cells[i][0], c = c0 + piece.cells[i][1];
      if (r < 0 || r >= SIZE || c < 0 || c >= SIZE) return false;
      if (grid[r][c]) return false;
    }
    return true;
  }
  function anyMoveFor(piece) {
    if (!piece) return null;
    for (var r = 0; r <= SIZE - piece.h; r++) {
      for (var c = 0; c <= SIZE - piece.w; c++) {
        if (canPlace(piece, r, c)) return { row: r, col: c };
      }
    }
    return null;
  }
  function hasAnyMove() {
    for (var s = 0; s < 3; s++) {
      if (tray[s] && anyMoveFor(tray[s])) return true;
    }
    return false;
  }
  function hypoFilled(piece, r0, c0, r, c) {
    if (grid[r][c]) return true;
    for (var i = 0; i < piece.cells.length; i++) {
      if (r0 + piece.cells[i][0] === r && c0 + piece.cells[i][1] === c) return true;
    }
    return false;
  }
  function previewLines(piece, r0, c0) {
    var rows = [], cols = [], r, c, full;
    for (r = 0; r < SIZE; r++) {
      full = true;
      for (c = 0; c < SIZE; c++) { if (!hypoFilled(piece, r0, c0, r, c)) { full = false; break; } }
      if (full) rows.push(r);
    }
    for (c = 0; c < SIZE; c++) {
      full = true;
      for (r = 0; r < SIZE; r++) { if (!hypoFilled(piece, r0, c0, r, c)) { full = false; break; } }
      if (full) cols.push(c);
    }
    return { rows: rows, cols: cols };
  }

  /* ----------------------- 렌더 ----------------------- */
  function buildBoardDom() {
    var html = '';
    for (var r = 0; r < SIZE; r++) {
      for (var c = 0; c < SIZE; c++) {
        html += '<div class="bb-cell" data-r="' + r + '" data-c="' + c + '"><span class="fill"></span><span class="gem">💎</span></div>';
      }
    }
    boardEl.innerHTML = html;
    cellEls = [];
    var nodes = boardEl.querySelectorAll('.bb-cell');
    for (var i = 0; i < nodes.length; i++) {
      var rr = Number(nodes[i].getAttribute('data-r')), cc = Number(nodes[i].getAttribute('data-c'));
      if (!cellEls[rr]) cellEls[rr] = [];
      cellEls[rr][cc] = nodes[i];
    }
  }

  function renderBoard() {
    for (var r = 0; r < SIZE; r++) {
      for (var c = 0; c < SIZE; c++) {
        var el = cellEls[r] && cellEls[r][c];
        if (!el) continue;
        var cell = grid[r][c];
        el.classList.remove('clearing');
        el.classList.toggle('filled', !!cell);
        if (cell) el.style.setProperty('--col', cell.color); else el.style.removeProperty('--col');
        el.classList.toggle('gem', !!gems[r + ',' + c]);
      }
    }
    refreshCellSize();
  }

  function refreshCellSize() {
    if (!cellEls[0] || !cellEls[0][0]) return;
    var w = cellEls[0][0].getBoundingClientRect().width;
    if (w > 0) boardEl.style.setProperty('--cell-size', Math.round(w * 0.6) + 'px');
  }

  function pieceHtml(piece, o) {
    var html = '<div class="bb-piece" style="--pitch:' + o.pitch + 'px;--cw:' + o.cw + 'px;--ch:' + o.ch + 'px;--pw:' + piece.w + ';--ph:' + piece.h + ';">';
    for (var i = 0; i < piece.cells.length; i++) {
      html += '<i class="pcell" style="--r:' + piece.cells[i][0] + ';--c:' + piece.cells[i][1] + ';--col:' + piece.color + ';"></i>';
    }
    return html + '</div>';
  }

  function renderTray() {
    if (playEl.classList.contains('hidden')) return;
    for (var i = 0; i < 3; i++) {
      var slotEl = slotEls[i];
      if (!slotEl) continue;
      var piece = tray[i];
      slotEl.classList.toggle('empty', !piece);
      slotEl.classList.remove('dragging');
      if (!piece) { slotEl.innerHTML = ''; continue; }
      var rect = slotEl.getBoundingClientRect();
      var availW = Math.max(30, rect.width - 16), availH = Math.max(30, rect.height - 14);
      var pc = Math.floor(Math.min(availW / piece.w, availH / piece.h, 22));
      pc = Math.max(8, pc);
      slotEl.innerHTML = pieceHtml(piece, { pitch: pc, cw: pc - 2, ch: pc - 2 });
    }
  }

  function measure() {
    if (!cellEls[0] || !cellEls[0][0] || !cellEls[1] || !cellEls[0][1]) return null;
    var c0 = cellEls[0][0].getBoundingClientRect();
    var c1 = cellEls[0][1].getBoundingClientRect();
    var c8 = cellEls[1][0].getBoundingClientRect();
    if (c0.width <= 0) return null;
    return { x0: c0.left, y0: c0.top, cw: c0.width, ch: c0.height, sx: c1.left - c0.left, sy: c8.top - c0.top };
  }

  /* ----------------------- HUD ----------------------- */
  function battleTip() {
    if (battleCfg.mode === 'race') return '🏁 먼저 ' + battleCfg.target + '점을 넘기면 승리!';
    return '⏱ ' + battleCfg.duration + '초 안에 최고 점수를 만들어요!';
  }
  function updateTip() {
    if (mode === 'stage') {
      var st = STAGES[stageIdx];
      if (gemsCleared >= gemsTotal) {
        blockTipEl.textContent = '💎 보석 완성! 목표 점수까지 ' + Math.max(0, st.target - score) + '점 남았어요!';
      } else {
        blockTipEl.textContent = '💡 블록을 끌어서 💎 보석 칸이 있는 줄을 완성해 터뜨려요!';
      }
    } else if (mode === 'classic') {
      blockTipEl.textContent = '💡 한 줄을 가득 채우면 터져요! 콤보를 이어 가요!';
    } else if (mode === 'battle') {
      blockTipEl.textContent = battleTip();
    }
  }
  function updateHud() {
    if (mode === 'battle') {
      soloHud.classList.add('hidden');
      raceHud.classList.remove('hidden');
      updateBattleHud();
      updateTip();
      return;
    }
    soloHud.classList.remove('hidden');
    raceHud.classList.add('hidden');
    if (mode === 'stage') {
      var st = STAGES[stageIdx];
      hudStage.textContent = (stageIdx + 1) + '/' + STAGES.length + ' · ' + st.name;
      hudScore.textContent = '점수 ' + score + ' / ' + st.target;
      hudGems.textContent = '💎 ' + gemsCleared + '/' + gemsTotal;
      hudGems.classList.remove('hidden');
      hudBest.classList.add('hidden');
    } else {
      hudStage.textContent = '♾️ 클래식 무한';
      hudScore.textContent = '점수 ' + score;
      hudGems.classList.add('hidden');
      var best = ArcadeStorage.getBest(GAME_ID, 'classic_best', 0);
      hudBest.textContent = '🏆 ' + Math.max(best, score);
      hudBest.classList.remove('hidden');
    }
    if (combo >= 2) { hudCombo.textContent = '🔥 콤보 ×' + combo; hudCombo.classList.remove('hidden'); }
    else hudCombo.classList.add('hidden');
    updateTip();
  }

  /* ----------------------- 스테이지 목록 ----------------------- */
  function renderStages() {
    var html = '';
    for (var i = 0; i < STAGES.length; i++) {
      var st = STAGES[i];
      var stars = ArcadeStorage.getStars(GAME_ID, 's' + (i + 1));
      var best = ArcadeStorage.getBest(GAME_ID, 'score_s' + (i + 1), null);
      html +=
        '<button type="button" class="bb-stage-btn" data-idx="' + i + '" data-sfx="tap">' +
          '<span class="st-top"><span class="st-num">' + (i + 1) + '단계</span><span class="st-stars">' + ArcadeUI.starsHTML(stars, 3) + '</span></span>' +
          '<span class="st-name">' + esc(st.name) + '</span>' +
          '<span class="st-sub">💎 ' + st.gems + '개 · 목표 ' + st.target + '점' + (best !== null ? ' · 최고 ' + best : '') + '</span>' +
        '</button>';
    }
    stageGrid.innerHTML = html;
  }

  function showPlayScreen() {
    menuEl.classList.add('hidden');
    playEl.classList.remove('hidden');
    window.scrollTo(0, 0);
  }

  function cleanupSession() {
    cancelDrag();
    if (playBarCtl) { try { playBarCtl.destroy(); } catch (e) {} playBarCtl = null; }
    if (lbCtl) { try { lbCtl.destroy(); } catch (e) {} lbCtl = null; }
    if (cheerKit) { try { cheerKit.destroy(); } catch (e) {} cheerKit = null; }
    if (lobbyCtl) { try { lobbyCtl.destroy(); } catch (e) {} lobbyCtl = null; }
    if (session) { try { session.leave(); } catch (e) {} session = null; }
  }
  function destroyLobby() {
    if (lobbyCtl) { try { lobbyCtl.destroy(); } catch (e) {} lobbyCtl = null; }
  }

  function exitToMenu(openStages) {
    clearTimers();
    closeCurrentModal();
    cancelDrag();
    phase = 'idle'; battlePhase = 'idle';
    partyMode = null; bParty = null;
    cleanupSession();
    playBarEl.innerHTML = '';
    hideRaceBanner();
    playEl.classList.add('hidden');
    menuEl.classList.remove('hidden');
    lobbyWrap.classList.add('hidden');
    stagePanel.classList.toggle('hidden', !openStages);
    if (openStages) renderStages();
    window.scrollTo(0, 0);
  }

  function confirmExit() {
    if (playEl.classList.contains('hidden')) return;
    currentModal = ArcadeUI.modal({
      icon: '🚪',
      title: '게임을 그만둘까요?',
      subtitle: mode === 'battle' ? '2인 대결 연결이 끊어져요.' : '지금 나가면 이번 판은 기록되지 않아요.',
      buttons: [
        { label: '▶ 계속 놀기', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; } },
        { label: '← 그만두기', variant: 'white', sfx: 'tap', onClick: function () { currentModal = null; clearTimers(); setTimeout(function () { exitToMenu(false); }, 60); } }
      ],
      dismissible: true
    });
  }

  /* ----------------------- 보드 초기화 ----------------------- */
  function placeStageGems(stage) {
    gems = {};
    gemsTotal = stage.gems;
    gemsCleared = 0;
    var grng = mulberry32(((stage.seed * 2654435761) ^ 0x5bd1e995) >>> 0);
    var all = [];
    for (var r = 0; r < SIZE; r++) for (var c = 0; c < SIZE; c++) all.push([r, c]);
    for (var i = all.length - 1; i > 0; i--) {
      var j = Math.floor(grng() * (i + 1));
      var t = all[i]; all[i] = all[j]; all[j] = t;
    }
    for (var k = 0; k < stage.gems && k < all.length; k++) gems[all[k][0] + ',' + all[k][1]] = true;
  }

  function startStage1P(idx) {
    clearTimers(); closeCurrentModal(); cleanupSession();
    playBarEl.innerHTML = '';
    mode = 'stage';
    stageIdx = Math.max(0, Math.min(STAGES.length - 1, idx));
    phase = 'playing';
    var st = STAGES[stageIdx];
    grid = emptyGrid();
    placeStageGems(st);
    score = 0; combo = 0; piecesPlaced = 0;
    rng = mulberry32(st.seed);
    tray = newTray(rng);
    btnReset.classList.remove('hidden');
    btnReset.textContent = '🔄 다시 도전';
    hideRaceBanner();
    showPlayScreen();
    renderBoard(); renderTray(); updateHud();
  }

  function startClassic1P() {
    clearTimers(); closeCurrentModal(); cleanupSession();
    playBarEl.innerHTML = '';
    mode = 'classic';
    stageIdx = -1;
    phase = 'playing';
    grid = emptyGrid();
    gems = {}; gemsTotal = 0; gemsCleared = 0;
    score = 0; combo = 0; piecesPlaced = 0;
    rng = mulberry32(((Date.now() % 2147483647) ^ Math.floor(Math.random() * 1e9)) >>> 0);
    tray = newTray(rng);
    btnReset.classList.remove('hidden');
    btnReset.textContent = '🔄 다시 시작';
    hideRaceBanner();
    showPlayScreen();
    renderBoard(); renderTray(); updateHud();
  }

  function refillTray() {
    tray = newTray(rng);
    renderTray();
    ArcadeAudio.play('pop');
  }

  /* ----------------------- 파티클·팝업 ----------------------- */
  function spawnClearFx(clearSet, lines, comboNow, gained, clearedGems) {
    var wrapRect = boardFxEl.getBoundingClientRect();
    for (var k = 0; k < clearSet.length; k++) {
      var r = clearSet[k][0], c = clearSet[k][1];
      var cr = cellEls[r][c].getBoundingClientRect();
      var cx = cr.left + cr.width / 2 - wrapRect.left;
      var cy = cr.top + cr.height / 2 - wrapRect.top;
      var col = (grid[r][c] && grid[r][c].color) || '#ffd94a';
      for (var i = 0; i < 5; i++) {
        var p = document.createElement('i');
        p.className = 'bb-particle' + (i === 4 ? ' star' : '');
        var ang = Math.random() * Math.PI * 2, dist = 24 + Math.random() * 44;
        p.style.left = (cx + (Math.random() * 10 - 5)) + 'px';
        p.style.top = (cy + (Math.random() * 10 - 5)) + 'px';
        p.style.setProperty('--dx', (Math.cos(ang) * dist).toFixed(1) + 'px');
        p.style.setProperty('--dy', (Math.sin(ang) * dist - 14).toFixed(1) + 'px');
        p.style.setProperty('--col', i === 4 ? '#fff3a8' : col);
        p.style.animationDelay = (Math.random() * 0.07).toFixed(2) + 's';
        boardFxEl.appendChild(p);
        (function (node) {
          setTimeout(function () { if (node.parentNode) node.parentNode.removeChild(node); }, 820);
        })(p);
      }
    }
    var sub = [];
    if (lines === 2) sub.push('더블! ×2');
    else if (lines === 3) sub.push('트리플! ×3');
    else if (lines >= 4) sub.push('쿼드! ×' + lines);
    if (comboNow >= 2) sub.push('콤보 ×' + comboNow);
    if (clearedGems > 0) sub.push('💎 +' + (clearedGems * 50));
    var pop = document.createElement('div');
    pop.className = 'bb-popup';
    pop.innerHTML = '<b>+' + gained + '</b>' + (sub.length ? '<small>' + esc(sub.join(' · ')) + '</small>' : '');
    boardFxEl.appendChild(pop);
    setTimeout(function () { if (pop.parentNode) pop.parentNode.removeChild(pop); }, 1150);
  }

  /* ----------------------- 블록 놓기 ----------------------- */
  function doPlace(slotIdx, r0, c0) {
    var piece = tray[slotIdx];
    if (!piece) return false;
    if (mode === 'battle') { if (battlePhase !== 'playing' || phase !== 'battle') return false; }
    else if (phase !== 'playing') return false;
    if (!canPlace(piece, r0, c0)) return false;

    var placedCells = [];
    for (var i = 0; i < piece.cells.length; i++) {
      var r = r0 + piece.cells[i][0], c = c0 + piece.cells[i][1];
      grid[r][c] = { color: piece.color };
      placedCells.push([r, c]);
    }
    tray[slotIdx] = null;
    piecesPlaced++;
    score += piece.size * 2;

    // 가득 찬 줄 계산
    var fullRows = [], fullCols = [], clearSet = [], seen = {};
    for (var rr = 0; rr < SIZE; rr++) {
      var full = true;
      for (var cc = 0; cc < SIZE; cc++) { if (!grid[rr][cc]) { full = false; break; } }
      if (full) fullRows.push(rr);
    }
    for (var cc2 = 0; cc2 < SIZE; cc2++) {
      var full2 = true;
      for (var rr2 = 0; rr2 < SIZE; rr2++) { if (!grid[rr2][cc2]) { full2 = false; break; } }
      if (full2) fullCols.push(cc2);
    }
    var k, key;
    for (k = 0; k < fullRows.length; k++) {
      for (var c3 = 0; c3 < SIZE; c3++) { key = fullRows[k] + ',' + c3; if (!seen[key]) { seen[key] = 1; clearSet.push([fullRows[k], c3]); } }
    }
    for (k = 0; k < fullCols.length; k++) {
      for (var r3 = 0; r3 < SIZE; r3++) { key = r3 + ',' + fullCols[k]; if (!seen[key]) { seen[key] = 1; clearSet.push([r3, fullCols[k]]); } }
    }

    var lines = fullRows.length + fullCols.length;
    var clearedGems = 0, gained = 0, mult = 1;
    if (lines > 0) {
      combo++;
      for (k = 0; k < clearSet.length; k++) {
        key = clearSet[k][0] + ',' + clearSet[k][1];
        if (gems[key]) { delete gems[key]; clearedGems++; }
      }
      gemsCleared += clearedGems;
      var base = 100 * lines + 50 * lines * (lines - 1);
      mult = Math.min(3, 1 + 0.4 * (combo - 1));
      gained = Math.round(base * mult) + clearedGems * 50;
      score += gained;
    } else {
      combo = 0;
    }

    renderBoard();
    for (k = 0; k < placedCells.length; k++) cellEls[placedCells[k][0]][placedCells[k][1]].classList.add('pop');
    after(function () {
      for (var p = 0; p < placedCells.length; p++) {
        var el = cellEls[placedCells[p][0]][placedCells[p][1]];
        if (el) el.classList.remove('pop');
      }
    }, 260);
    renderTray();
    updateHud();

    if (lines > 0) {
      phase = 'clearing';
      for (k = 0; k < clearSet.length; k++) cellEls[clearSet[k][0]][clearSet[k][1]].classList.add('clearing');
      spawnClearFx(clearSet, lines, combo, gained, clearedGems);
      ArcadeAudio.play(lines >= 2 ? 'star' : 'match');
      ArcadeUI.vibrate(lines >= 2 ? [25, 20, 35] : [15, 15, 20]);
      after(function () {
        for (var q = 0; q < clearSet.length; q++) grid[clearSet[q][0]][clearSet[q][1]] = null;
        phase = mode === 'battle' ? 'battle' : 'playing';
        renderBoard();
        finishTurn();
      }, 270);
    } else {
      ArcadeAudio.play('push');
      ArcadeUI.vibrate(10);
      finishTurn();
    }
    return true;
  }

  function finishTurn() {
    if (mode === 'stage' && gemsCleared >= gemsTotal && score >= STAGES[stageIdx].target) {
      finishStage();
      return;
    }
    if (!tray[0] && !tray[1] && !tray[2]) refillTray();
    if (!hasAnyMove()) {
      if (mode === 'battle') { resetBattleBoard(); return; }
      gameOver();
      return;
    }
    phase = mode === 'battle' ? 'battle' : 'playing';
    updateHud();
    if (mode === 'battle') syncBattleProgress();
  }

  function finishStage() {
    if (phase === 'cleared') return;
    phase = 'cleared';
    clearTimers();
    var st = STAGES[stageIdx];
    var stars = score >= st.s3 ? 3 : (score >= st.s2 ? 2 : 1);
    ArcadeStorage.recordStars(GAME_ID, 's' + (stageIdx + 1), stars);
    ArcadeStorage.recordBest(GAME_ID, 'score_s' + (stageIdx + 1), score);
    ArcadeAudio.play('win');
    ArcadeUI.confetti(stars === 3 ? 48 : 28);
    ArcadeUI.vibrate([45, 35, 70]);
    renderStages();
    var idx = stageIdx;
    var hasNext = idx < STAGES.length - 1;
    var html =
      '<div class="big-stars">' + ArcadeUI.starsHTML(stars, 3) + '</div>' +
      '<div class="result-line">점수 <b>' + score + '</b> (목표 ' + st.target + ')</div>' +
      '<div class="result-line small">💎 보석 ' + gemsCleared + '/' + gemsTotal + ' · 놓은 블록 ' + piecesPlaced + '개</div>' +
      '<div class="result-line small">' + (stars === 3 ? '완벽해요! 블록 대장! 🧱✨' : (stars === 2 ? '멋져요! 한 번 더 하면 별 3개! 🌟' : '스테이지 클리어! 더 높은 점수에 도전해 봐요!')) + '</div>';
    currentModal = ArcadeUI.modal({
      icon: '🧱',
      title: '스테이지 클리어!',
      subtitle: (idx + 1) + '단계 · ' + esc(st.name),
      html: html,
      buttons: [
        { label: hasNext ? '다음 스테이지 ▶' : '🗺 스테이지 목록', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { if (hasNext) startStage1P(idx + 1); else exitToMenu(true); }, 60); } },
        { label: '🔁 다시 도전', variant: 'blue', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { startStage1P(idx); }, 60); } },
        { label: '🗺 스테이지 목록', variant: 'white', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { exitToMenu(true); }, 60); } }
      ],
      dismissible: false
    });
  }

  function gameOver() {
    phase = 'over';
    clearTimers();
    if (mode === 'stage') {
      ArcadeAudio.play('lose');
      ArcadeUI.vibrate([30, 40, 60]);
      var st = STAGES[stageIdx];
      var failHint = gemsCleared < gemsTotal
        ? '💎 보석 칸이 있는 줄을 완성하면 보석이 터져요! (보석 ' + gemsCleared + '/' + gemsTotal + ')'
        : '목표 점수까지 ' + Math.max(0, st.target - score) + '점 남았어요!';
      var html =
        '<div class="result-line">점수 <b>' + score + '</b> / 목표 ' + st.target + '</div>' +
        '<div class="result-line small">💎 보석 ' + gemsCleared + '/' + gemsTotal + ' · 놓은 블록 ' + piecesPlaced + '개</div>' +
        '<div class="result-line small">' + failHint + '</div>';
      currentModal = ArcadeUI.modal({
        icon: '😢',
        title: '아쉽게 끝났어요!',
        subtitle: (stageIdx + 1) + '단계 · ' + esc(st.name),
        html: html,
        buttons: [
          { label: '🔁 다시 도전', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { startStage1P(stageIdx); }, 60); } },
          { label: '🗺 스테이지 목록', variant: 'blue', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { exitToMenu(true); }, 60); } },
          { label: '🏠 게임 메뉴로', variant: 'white', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { exitToMenu(false); }, 60); } }
        ],
        dismissible: false
      });
    } else {
      var res = ArcadeStorage.recordBest(GAME_ID, 'classic_best', score);
      var best = res.value;
      var isRecord = res.improved && score > 0;
      var html2 =
        '<div class="result-line">이번 점수 <b>' + score + '</b></div>' +
        '<div class="result-line small">🏆 최고 점수 ' + best + (isRecord ? ' · 신기록! 🎉' : '') + '</div>' +
        '<div class="result-line small">놓은 블록 ' + piecesPlaced + '개</div>';
      currentModal = ArcadeUI.modal({
        icon: isRecord ? '🏆' : '🧱',
        title: isRecord ? '신기록 달성!' : '게임 오버!',
        subtitle: '♾️ 클래식 무한 모드',
        html: html2,
        buttons: [
          { label: '🔁 다시 도전', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { startClassic1P(); }, 60); } },
          { label: '🏠 게임 메뉴로', variant: 'white', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { exitToMenu(false); }, 60); } }
        ],
        dismissible: false
      });
      if (isRecord) { ArcadeAudio.play('win'); ArcadeUI.confetti(36); ArcadeUI.vibrate([45, 35, 70]); }
      else { ArcadeAudio.play('lose'); ArcadeUI.vibrate([30, 40, 60]); }
    }
  }

  /* ----------------------- 드래그 & 드롭 ----------------------- */
  function clearPreviewDom() {
    for (var r = 0; r < SIZE; r++) {
      for (var c = 0; c < SIZE; c++) {
        var el = cellEls[r] && cellEls[r][c];
        if (el) el.classList.remove('ghost', 'will-clear');
      }
    }
  }
  function showPreview(piece, r0, c0) {
    clearPreviewDom();
    var i, r, c, el;
    for (i = 0; i < piece.cells.length; i++) {
      r = r0 + piece.cells[i][0]; c = c0 + piece.cells[i][1];
      el = cellEls[r][c];
      el.classList.add('ghost');
      el.style.setProperty('--col', piece.color);
    }
    var lines = previewLines(piece, r0, c0);
    var k;
    for (k = 0; k < lines.rows.length; k++) {
      for (c = 0; c < SIZE; c++) { el = cellEls[lines.rows[k]][c]; if (el) el.classList.add('will-clear'); }
    }
    for (k = 0; k < lines.cols.length; k++) {
      for (r = 0; r < SIZE; r++) { el = cellEls[r][lines.cols[k]]; if (el) el.classList.add('will-clear'); }
    }
  }

  function onTrayPointerDown(e) {
    if (drag) return;
    if (mode === 'battle') { if (battlePhase !== 'playing' || phase !== 'battle') return; }
    else if (phase !== 'playing') return;
    var slotEl = e.target && e.target.closest ? e.target.closest('.tray-slot') : null;
    if (!slotEl) return;
    var idx = Number(slotEl.getAttribute('data-slot'));
    var piece = tray[idx];
    if (!piece) return;
    if (e.pointerType === 'mouse' && e.button !== undefined && e.button !== 0) return;
    var m = measure();
    if (!m) return;
    e.preventDefault();
    var gw = (piece.w - 1) * m.sx + m.cw;
    var gh = (piece.h - 1) * m.sy + m.ch;
    // 터치: 조각의 아랫변이 손끝보다 TOUCH_LIFT px 위로 떠서 손가락에 가리지 않는다
    var lift = e.pointerType === 'mouse' ? 0 : (TOUCH_LIFT + gh / 2);
    var ghost = document.createElement('div');
    ghost.className = 'drag-ghost';
    ghost.innerHTML = pieceHtml(piece, { pitch: m.sx, cw: m.cw, ch: m.ch });
    dragRoot.appendChild(ghost);
    slotEl.classList.add('dragging');
    drag = {
      slotIdx: idx, piece: piece, pointerId: e.pointerId, pointerType: e.pointerType || 'mouse',
      lift: lift, gw: gw, gh: gh, m: m, slotEl: slotEl, ghostEl: ghost, cur: null,
      startX: e.clientX, startY: e.clientY, lastX: e.clientX, lastY: e.clientY
    };
    updateDrag(e.clientX, e.clientY);
    window.addEventListener('pointermove', onDragMove);
    window.addEventListener('pointerup', onDragEnd);
    window.addEventListener('pointercancel', onDragCancel);
    ArcadeAudio.play('tap');
  }

  function updateDrag(x, y) {
    if (!drag) return;
    var left = x - drag.gw / 2;
    var top = y - drag.lift - drag.gh / 2;
    drag.lastX = x; drag.lastY = y;
    drag.ghostEl.style.transform = 'translate3d(' + left.toFixed(1) + 'px,' + top.toFixed(1) + 'px,0)';
    var col = Math.round((left - drag.m.x0) / drag.m.sx);
    var row = Math.round((top - drag.m.y0) / drag.m.sy);
    var valid = canPlace(drag.piece, row, col);
    var prev = drag.cur;
    if (valid) {
      if (!prev || !prev.valid || prev.row !== row || prev.col !== col) showPreview(drag.piece, row, col);
    } else if (!prev || prev.valid) {
      clearPreviewDom();
    }
    drag.cur = { row: row, col: col, valid: valid };
  }

  function removeGhost(d) {
    if (d.ghostEl && d.ghostEl.parentNode) d.ghostEl.parentNode.removeChild(d.ghostEl);
  }
  function bounceGhost(d) {
    var g = d.ghostEl;
    if (!g) return;
    var sr = d.slotEl.getBoundingClientRect();
    var left = sr.left + (sr.width - d.gw) / 2;
    var top = sr.top + (sr.height - d.gh) / 2;
    g.classList.add('returning');
    g.style.transform = 'translate3d(' + left.toFixed(1) + 'px,' + top.toFixed(1) + 'px,0)';
    setTimeout(function () { if (g.parentNode) g.parentNode.removeChild(g); }, 220);
  }
  function endDragListeners() {
    window.removeEventListener('pointermove', onDragMove);
    window.removeEventListener('pointerup', onDragEnd);
    window.removeEventListener('pointercancel', onDragCancel);
  }
  function cancelDrag() {
    if (!drag) return;
    endDragListeners();
    removeGhost(drag);
    if (drag.slotEl) drag.slotEl.classList.remove('dragging');
    clearPreviewDom();
    drag = null;
  }

  function onDragMove(e) {
    if (!drag || (e.pointerId !== undefined && e.pointerId !== drag.pointerId)) return;
    if (e.cancelable) e.preventDefault();
    updateDrag(e.clientX, e.clientY);
  }
  function onDragEnd(e) {
    if (!drag || (e.pointerId !== undefined && e.pointerId !== drag.pointerId)) return;
    var d = drag;
    endDragListeners();
    drag = null;
    d.slotEl.classList.remove('dragging');
    clearPreviewDom();
    if (d.cur && d.cur.valid && canPlace(d.piece, d.cur.row, d.cur.col)) {
      removeGhost(d);
      doPlace(d.slotIdx, d.cur.row, d.cur.col);
    } else {
      ArcadeAudio.play('bump');
      ArcadeUI.vibrate(12);
      bounceGhost(d);
    }
  }
  function onDragCancel(e) {
    if (!drag) return;
    cancelDrag();
  }

  /* ----------------------- 2인 실시간 대결 ----------------------- */
  function showRaceBanner(title, sub, kind) {
    raceBanner.className = 'race-banner ' + (kind || 'wait');
    raceBanner.innerHTML = '<div class="rb-title">' + esc(title) + '</div>' + (sub ? '<div class="rb-sub">' + esc(sub) + '</div>' : '');
  }
  function hideRaceBanner() { raceBanner.className = 'race-banner hidden'; }

  function updateBattleHud() {
    raceMeName.textContent = players.me.name;
    raceOppName.textContent = players.opp.name;
    raceMeDot.style.background = players.me.color;
    raceOppDot.style.background = players.opp.color;
    raceMeScore.textContent = String(battleScore.me);
    raceOppScore.textContent = String(battleScore.opp);
    var denom = battleCfg.target || TARGET_SCORE;
    raceMeFill.style.width = Math.max(0, Math.min(100, battleScore.me / denom * 100)) + '%';
    raceOppFill.style.width = Math.max(0, Math.min(100, battleScore.opp / denom * 100)) + '%';
    raceModePill.textContent = battleCfg.mode === 'race' ? '🏁 먼저 ' + denom + '점' : '⏱ ' + battleCfg.duration + '초 대결';
    if (battleCfg.mode === 'timed') {
      raceTimePill.textContent = '⏱ ' + Math.ceil(Math.max(0, battleTimeLeft) / 1000) + '초';
      raceTimePill.classList.remove('hidden');
    } else {
      raceTimePill.textContent = '🏁 레이스';
      raceTimePill.classList.remove('hidden');
    }
    if (combo >= 2) { raceComboPill.textContent = '🔥 콤보 ×' + combo; raceComboPill.classList.remove('hidden'); }
    else raceComboPill.classList.add('hidden');
  }

  function openLobby2P() {
    stagePanel.classList.add('hidden');
    lobbyWrap.classList.remove('hidden');
    destroyLobby();
    lobbyCtl = ArcadeMP.openLobby(lobbyBox, {
      gameId: GAME_ID,
      icon: '🧱',
      onStart: function (s) {
        if (s.roomMode === 'cheer') return openPartyFromLobby(s, 'cheer');
        if (s.getPlayers().length <= 2) return startBattleFromLobby(s);
        return openPartyFromLobby(s, 'party');
      },
      onCancel: function () { lobbyCtl = null; lobbyWrap.classList.add('hidden'); }
    });
  }

  /* ----------------------- v1.3.0: 3~6인 파티 / 💖 응원 모드 ----------------------- */
  function copyObj(o) { var r = {}; for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) r[k] = o[k]; return r; }

  function updatePartyUi() {
    if (!bParty) return;
    var ps = session ? session.getPlayers() : [];
    var rows = ps.map(function (p) {
      var sc = Number(bParty.scores[p.id]) || 0;
      return { id: p.id, value: Math.min(100, sc / TARGET_SCORE * 100), text: sc + '점', sub: (bParty.done[p.id] ? '✅ 완료 · ' : '') + (partyMode === 'cheer' ? '함께 모으는 중' : '목표 ' + TARGET_SCORE + '점') };
    });
    rows.sort(function (a, b) { return (Number(bParty.scores[b.id]) || 0) - (Number(bParty.scores[a.id]) || 0); });
    if (lbCtl) lbCtl.update(rows);
    if (partyMode !== 'cheer') raceModePill.textContent = (battleCfg.mode === 'race' ? '🏁 먼저 ' + battleCfg.target + '점' : '⏱ ' + battleCfg.duration + '초 팀 대결') + ' · ' + ps.length + '명';
  }

  function openPartyFromLobby(s, kind) {
    partyMode = kind;
    session = s; role = s.role; mode = 'battle';
    players.me = { name: s.me.name, color: s.me.color };
    bParty = { scores: {}, done: {}, ranking: null, winnerId: null, over: false, finishTimer: null, active: true };
    s.getPlayers().forEach(function (p) { bParty.scores[p.id] = 0; bParty.done[p.id] = false; });
    battlePhase = 'idle';
    battleScore = { me: 0, opp: 0 };
    battleDoneLocal = false; battleOppDone = false; battleOppDoneScore = 0; battleResultShown = false; battleLastResult = null;
    battleTimeLeft = 0;
    phase = 'battle';
    grid = emptyGrid(); gems = {}; gemsTotal = 0; gemsCleared = 0;
    score = 0; combo = 0; piecesPlaced = 0; tray = [null, null, null];
    lobbyWrap.classList.add('hidden');
    stagePanel.classList.add('hidden');
    showPlayScreen();
    playBarCtl = ArcadeMP.mountPlayBar(playBarEl, s, { onLeave: confirmExit });
    btnReset.classList.add('hidden');
    renderBoard(); renderTray(); updateHud();
    soloHud.classList.add('hidden');
    raceHud.classList.remove('hidden');
    raceHud.querySelectorAll('.race-row').forEach(function (el) { el.classList.add('hidden'); });
    if (partyMode === 'cheer') {
      cheerKit = ArcadeMP.createCheerKit(s, {
        container: playBarEl,
        title: '🧱 블록 블라스트 응원 모드',
        panelTitle: '💖 우리 팀 별빛 게이지',
        goalLabel: '90초 동안 블록 점수를 모두 함께 모아 100%를 채워요! (한 사람 목표 ' + CHEER_POINT_GOAL + '점) 승패는 없어요',
        onFinish: function () { if (bParty) bParty.active = false; clearTimers(); },
        onRestart: function () { hostStartPartyMatch(); },
        onExit: function () { exitToMenu(false); }
      });
    } else {
      lbCtl = ArcadeMP.mountLeaderboard(playBarEl, s, { title: '🏆 실시간 순위 (점수 대결)' });
    }
    updatePartyUi();
    showRaceBanner('곧 시작...', role === 'host' ? '첫 판을 준비해요!' : '호스트가 시작하길 기다리는 중...', 'wait');
    s.on('message', onBattlePartyMessage);
    s.on('peerBye', function (d) {
      if (role === 'guest' && d && d.id === 'host') {
        clearTimers(); if (bParty) bParty.active = false;
        closeCurrentModal();
        currentModal = ArcadeUI.modal({
          icon: '😢', title: '호스트가 나갔어요', subtitle: '방장이 나가서 게임을 계속할 수 없어요.',
          buttons: [{ label: '🎮 게임 메뉴로', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { exitToMenu(false); }, 60); } }],
          dismissible: false
        });
      } else if (role === 'host') {
        ArcadeUI.toast((d && d.name ? d.name + ' 님이 나갔어요. ' : '한 명이 나갔어요. ') + '나머지 친구들과 계속해요!', 1900);
      }
    });
    s.on('peerJoin', function (d) { if (d && d.reconnected) ArcadeUI.toast('다시 연결됐어요! 🎉', 1400); });
    s.on('error', function (e) { if (playEl && !playEl.classList.contains('hidden')) ArcadeUI.toast(ArcadeMP.errorMessageFor(e)); });
    if (role === 'host') {
      after(function () { if (session && !session.closed && partyMode) hostStartPartyMatch(); }, 350);
    }
  }

  function hostStartPartyMatch() {
    if (!session || session.closed || role !== 'host' || !bParty) return;
    clearTimers(); closeCurrentModal();
    if (bParty.finishTimer) { clearTimeout(bParty.finishTimer); bParty.finishTimer = null; }
    bParty.over = false; bParty.ranking = null; bParty.winnerId = null; bParty.active = true;
    session.getPlayers().forEach(function (p) { bParty.scores[p.id] = 0; bParty.done[p.id] = false; });
    if (partyMode === 'cheer' && cheerKit) cheerKit.reset();
    var cfg = { mode: (partyMode === 'cheer' ? 'timed' : (battleMode === 'race' ? 'race' : 'timed')), duration: TIMED_DURATION, target: TARGET_SCORE };
    session.send('bbp:start', cfg);
    localStartRound(cfg);
    updatePartyUi();
  }

  function cheerPctFor(id) {
    var sc = Number(bParty.scores[id]) || 0;
    return Math.min(100, Math.round(sc / CHEER_POINT_GOAL * 100));
  }

  function hostSetPartyScore(id, sc) {
    if (role !== 'host' || !bParty || bParty.over) return;
    sc = Math.max(0, Number(sc) || 0);
    if (sc > (bParty.scores[id] || 0)) bParty.scores[id] = sc;
    if (partyMode === 'cheer' && cheerKit) cheerKit.setPlayerProgress(id, cheerPctFor(id));
    session.send('bbp:standings', { scores: copyObj(bParty.scores), done: copyObj(bParty.done) });
    updatePartyUi();
  }

  function hostPartyMarkDone(id) {
    if (role !== 'host' || !bParty || bParty.over) return;
    bParty.done[id] = true;
    session.send('bbp:standings', { scores: copyObj(bParty.scores), done: copyObj(bParty.done) });
    updatePartyUi();
    var ids = session.getPlayers().map(function (p) { return p.id; });
    if (partyMode !== 'cheer' && battleCfg.mode === 'race') { hostPartyFinish(id); return; }
    var allDone = ids.length > 0 && ids.every(function (x) { return bParty.done[x]; });
    if (allDone) { hostPartyFinish(null); return; }
    if (!bParty.finishTimer) {
      bParty.finishTimer = setTimeout(function () { if (bParty && !bParty.over) hostPartyFinish(null); }, 2600);
    }
  }

  function hostPartyFinish(winnerId) {
    if (role !== 'host' || !bParty || bParty.over) return;
    bParty.over = true;
    if (bParty.finishTimer) { clearTimeout(bParty.finishTimer); bParty.finishTimer = null; }
    if (partyMode === 'cheer') {
      bParty.active = false;
      if (cheerKit && !cheerKit.isFinished()) cheerKit.finish();
      return;
    }
    var ps = session.getPlayers();
    var arr = ps.map(function (p) { return { id: p.id, name: p.name, color: p.color, avatar: p.avatar, score: Number(bParty.scores[p.id]) || 0 }; });
    arr.sort(function (a, b) { return b.score - a.score; });
    var prevScore = null, prevRank = 0;
    arr.forEach(function (r, i) { r.rank = (prevScore !== null && r.score === prevScore) ? prevRank : (i + 1); prevScore = r.score; prevRank = r.rank; });
    var w = winnerId || (arr.length ? arr[0].id : null);
    if (winnerId) { var wi = arr.findIndex(function (x) { return x.id === winnerId; }); if (wi >= 0) w = arr[wi].id; }
    bParty.ranking = arr; bParty.winnerId = w;
    var data = { mode: battleCfg.mode, ranking: arr, scores: copyObj(bParty.scores), winnerId: w, cheer: false };
    session.send('bbp:result', data);
    applyPartyResult(data);
    bParty.active = false;
  }

  function applyPartyResult(data) {
    clearTimers(); closeCurrentModal();
    if (!bParty) return;
    battlePhase = 'over';
    if (data.scores) bParty.scores = data.scores;
    bParty.ranking = data.ranking || bParty.ranking;
    bParty.winnerId = data.winnerId || null;
    var myId = session.me.id;
    var myRank = null;
    (data.ranking || []).forEach(function (r) { if (r.id === myId) myRank = r.rank; });
    updatePartyUi();
    if (data.winnerId === myId) {
      showRaceBanner('🏆 1위!', '점수 대결에서 가장 높은 점수예요!', 'win');
      ArcadeAudio.play('win'); ArcadeUI.confetti(42); ArcadeUI.vibrate([45, 35, 70]);
    } else if (myRank) {
      showRaceBanner('👏 ' + myRank + '위!', '잘했어요! 다음에 또 도전해요!', 'wait');
      ArcadeAudio.play('connect');
    }
    after(function () { if (partyMode) showPartyResultModal(data, myRank); }, 1400);
  }

  function showPartyResultModal(data, myRank) {
    if (battleResultShown) return;
    battleResultShown = true;
    var ranking = data.ranking || [];
    var myId = session.me.id;
    var medals = ['🥇', '🥈', '🥉'];
    var html = '<div class="mp-final-rank">';
    ranking.forEach(function (r, i) {
      html += '<div class="mp-final-row' + (r.id === myId ? ' me' : '') + '"><span>' + (r.rank <= 3 ? medals[r.rank - 1] : r.rank) + '</span>' +
        '<span class="mfr-dot" style="background:' + ArcadeUI.esc(r.color) + '">' + ArcadeUI.esc(r.avatar || '') + '</span>' +
        '<b>' + ArcadeUI.esc(r.name) + '</b><span>' + r.score + '점</span></div>';
    });
    html += '</div><div class="result-line small">' + (data.mode === 'race' ? '🏁 먼저 ' + TARGET_SCORE + '점 레이스' : '⏱ ' + TIMED_DURATION + '초 점수 대결') + '</div>';
    var buttons = [];
    if (role === 'host') {
      buttons.push({ label: '🔁 다시 대결', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { hostStartPartyMatch(); }, 60); } });
    } else {
      buttons.push({ label: '🔁 다시 대결 요청', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; if (session && !session.closed) { session.send('bbp:rematch', {}); ArcadeUI.toast('다시 대결을 요청했어요! 🧱'); } } });
    }
    buttons.push({ label: '🏠 게임 메뉴로', variant: 'white', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { exitToMenu(false); }, 60); } });
    currentModal = ArcadeUI.modal({
      icon: data.winnerId === myId ? '🏆' : '👏',
      title: data.winnerId === myId ? '블록 대결 승리! 1위예요!' : (myRank ? myRank + '위! 잘했어요!' : '잘했어요!'),
      subtitle: '실시간 블록 대결 · ' + ranking.length + '명',
      html: html,
      buttons: buttons,
      dismissible: false
    });
  }

  function onBattlePartyMessage(msg) {
    if (!session || session.closed || !bParty) return;
    var t = msg.type, data = msg.data || {};
    if (role === 'host') {
      if (t === 'bbp:progress') hostSetPartyScore(msg.from, data.score);
      else if (t === 'bbp:done') { hostSetPartyScore(msg.from, data.score); hostPartyMarkDone(msg.from); }
      else if (t === 'bbp:rematch') { if (bParty.over) { closeCurrentModal(); hostStartPartyMatch(); } }
      return;
    }
    if (t === 'bbp:start') {
      clearTimers(); closeCurrentModal();
      battleResultShown = false;
      localStartRound(data);
    } else if (t === 'bbp:standings') {
      if (data.scores) bParty.scores = data.scores;
      if (data.done) bParty.done = data.done;
      updatePartyUi();
    } else if (t === 'bbp:result') {
      applyPartyResult(data);
    }
  }

  function partySyncScore() {
    if (!bParty || !session) return;
    var myId = session.me.id;
    if (role === 'host') {
      hostSetPartyScore('host', score);
    } else {
      bParty.scores[myId] = Math.max(Number(bParty.scores[myId]) || 0, score);
      updatePartyUi();
      session.send('bbp:progress', { score: score });
    }
  }

  function partyLocalDone() {
    var myId = session.me.id;
    if (role === 'host') {
      hostSetPartyScore('host', score);
      hostPartyMarkDone('host');
    } else {
      bParty.scores[myId] = Math.max(Number(bParty.scores[myId]) || 0, score);
      bParty.done[myId] = true;
      updatePartyUi();
      session.send('bbp:progress', { score: score });
      session.send('bbp:done', { score: score });
    }
    if (partyMode === 'cheer') {
      battlePhase = 'resolving';
      showRaceBanner('⏰ 시간 종료!', '함께 모은 점수를 계산하는 중...', 'wait');
      return;
    }
    battlePhase = 'resolving';
    if (battleCfg.mode === 'race') showRaceBanner('목표 달성! 🎉', '결과를 기다리는 중...', 'win');
    else showRaceBanner('⏰ 시간 종료!', '결과를 기다리는 중...', 'wait');
    ArcadeAudio.play('tick');
  }

  function startBattleFromLobby(s) {
    session = s; role = s.role; mode = 'battle';
    players.me = { name: s.me.name, color: s.me.color };
    players.opp = s.peerInfo ? { name: s.peerInfo.name, color: s.peerInfo.color } : { name: '아이2', color: '#4f9dff' };
    battlePhase = 'idle';
    battleScore = { me: 0, opp: 0 };
    battleDoneLocal = false; battleOppDone = false; battleOppDoneScore = 0; battleResultShown = false; battleLastResult = null;
    battleTimeLeft = 0;
    phase = 'battle';
    grid = emptyGrid(); gems = {}; gemsTotal = 0; gemsCleared = 0;
    score = 0; combo = 0; piecesPlaced = 0; tray = [null, null, null];
    lobbyWrap.classList.add('hidden');
    stagePanel.classList.add('hidden');
    showPlayScreen();
    playBarCtl = ArcadeMP.mountPlayBar(playBarEl, s, { onLeave: confirmExit });
    btnReset.classList.add('hidden');
    renderBoard(); renderTray(); updateHud();
    showRaceBanner('곧 시작...', role === 'host' ? '첫 판을 준비해요!' : '호스트가 시작하길 기다리는 중...', 'wait');

    s.on('message', onBattleMessage);
    s.on('peer', function (d) {
      if (d && d.peer) { players.opp = { name: d.peer.name, color: d.peer.color }; updateBattleHud(); }
    });
    s.on('peerBye', function (d) {
      clearTimers();
      if (playEl.classList.contains('hidden')) return;
      battlePhase = 'over';
      closeCurrentModal();
      currentModal = ArcadeUI.modal({
        icon: '😢',
        title: '상대가 나갔어요',
        subtitle: (d && d.name ? d.name + ' 님이 ' : '') + '게임을 나갔어요.',
        buttons: [{ label: '🎮 게임 메뉴로', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { exitToMenu(false); }, 60); } }],
        dismissible: false
      });
    });
    s.on('peerLeave', function () {
      if (playEl.classList.contains('hidden') || battlePhase === 'over' || battlePhase === 'idle') return;
      if (battlePhase === 'playing' || battlePhase === 'countdown') battlePhase = 'paused';
      clearBattleInterval();
      showRaceBanner('연결 다시 잡는 중...', '잠시만 기다려 주세요!', 'wait');
      ArcadeUI.toast('연결이 잠시 끊겼어요. 다시 연결하는 중...', 2000);
    });
    s.on('peerJoin', function (d) {
      if (!d || !d.reconnected || battlePhase === 'over') return;
      ArcadeUI.toast('다시 연결됐어요! 🎉', 1600);
      if (role === 'host') {
        after(function () {
          if (session && !session.closed && role === 'host' && mode === 'battle' && battlePhase !== 'over' && playEl && !playEl.classList.contains('hidden')) {
            hostStartMatch();
          }
        }, 650);
      } else {
        showRaceBanner('다시 연결됐어요! 🎉', '호스트가 판을 다시 준비해요!', 'wait');
      }
    });
    s.on('error', function (e) { if (!playEl.classList.contains('hidden')) ArcadeUI.toast(ArcadeMP.errorMessageFor(e)); });

    if (role === 'host') {
      after(function () {
        if (session && !session.closed && role === 'host' && mode === 'battle' && battlePhase === 'idle') hostStartMatch();
      }, 350);
    }
  }

  function hostStartMatch() {
    if (!session || session.closed || role !== 'host') return;
    var cfg = { mode: battleMode === 'race' ? 'race' : 'timed', duration: TIMED_DURATION, target: TARGET_SCORE };
    session.send('bb:start', cfg);
    localStartRound(cfg);
  }

  function localStartRound(cfg) {
    clearTimers(); closeCurrentModal();
    battleCfg = {
      mode: cfg.mode === 'race' ? 'race' : 'timed',
      duration: Number(cfg.duration) || TIMED_DURATION,
      target: Number(cfg.target) || TARGET_SCORE
    };
    battleScore = { me: 0, opp: 0 };
    battleDoneLocal = false; battleOppDone = false; battleOppDoneScore = 0;
    battleResultShown = false; battleLastResult = null;
    mode = 'battle'; phase = 'battle';
    grid = emptyGrid(); gems = {}; gemsTotal = 0; gemsCleared = 0;
    score = 0; combo = 0; piecesPlaced = 0;
    rng = mulberry32((Math.floor(Math.random() * 1e9) + 1) >>> 0);
    tray = newTray(rng);
    battleTimeLeft = battleCfg.duration * 1000;
    battlePhase = 'countdown';
    renderBoard(); renderTray(); updateHud();

    var label = battleCfg.mode === 'race' ? '먼저 ' + battleCfg.target + '점 레이스!' : battleCfg.duration + '초 점수 대결!';
    var n = 3;
    function step() {
      if (mode !== 'battle' || battlePhase === 'over' || battlePhase === 'paused') return;
      if (n > 0) {
        showRaceBanner(String(n), label, 'wait');
        ArcadeAudio.play('tick');
        n--;
        after(step, 650);
      } else {
        hideRaceBanner();
        battlePhase = 'playing';
        ArcadeAudio.play('go');
        startBattleClock();
      }
    }
    after(step, 300);
  }

  function startBattleClock() {
    clearBattleInterval();
    if (battleCfg.mode === 'timed') {
      battleInterval = setInterval(function () {
        if (mode !== 'battle' || battlePhase !== 'playing') return;
        battleTimeLeft -= 100;
        if (battleTimeLeft <= 0) {
          battleTimeLeft = 0;
          updateBattleHud();
          clearBattleInterval();
          onLocalTimeUp();
          return;
        }
        updateBattleHud();
      }, 100);
    }
    updateBattleHud();
  }

  function syncBattleProgress() {
    if (mode !== 'battle' || !session || session.closed) return;
    battleScore.me = score;
    if (partyMode) partySyncScore();
    else session.send('bb:progress', { score: score });
    updateBattleHud();
    if (battlePhase === 'playing' && battleCfg.mode === 'race' && score >= battleCfg.target && !battleDoneLocal) {
      onLocalReachTarget();
    }
  }

  function onLocalReachTarget() {
    if (battleDoneLocal) return;
    battleDoneLocal = true;
    battleScore.me = score;
    if (partyMode) { partyLocalDone(); return; }
    session.send('bb:progress', { score: score });
    session.send('bb:done', { score: score });
    updateBattleHud();
    ArcadeAudio.play('star');
    if (role === 'host') {
      battlePhase = 'resolving';
      showRaceBanner('목표 달성! 🎉', '결과를 확인하는 중...', 'win');
      after(function () { finishBattleMatch('host'); }, 260);
    } else {
      battlePhase = 'resolving';
      showRaceBanner('목표 달성! 🎉', '결과를 기다리는 중...', 'win');
    }
  }

  function onLocalTimeUp() {
    if (battleDoneLocal || battlePhase !== 'playing') return;
    battleDoneLocal = true;
    clearBattleInterval();
    battleScore.me = score;
    if (partyMode) { partyLocalDone(); return; }
    session.send('bb:progress', { score: score });
    session.send('bb:done', { score: score });
    updateBattleHud();
    ArcadeAudio.play('tick');
    if (role === 'host') {
      battlePhase = 'resolving';
      showRaceBanner('⏰ 시간 종료!', '결과를 계산하는 중...', 'wait');
      after(function () { finishBattleMatch(null); }, battleOppDone ? 350 : 2200);
    } else {
      battlePhase = 'resolving';
      showRaceBanner('⏰ 시간 종료!', '결과를 기다리는 중...', 'wait');
    }
  }

  function finishBattleMatch(forcedWinner) {
    if (role !== 'host' || battlePhase === 'over' || mode !== 'battle') return;
    clearBattleInterval();
    battlePhase = 'over';
    var hs = battleScore.me;
    var gs = Math.max(battleScore.opp, battleOppDoneScore);
    battleScore.opp = gs;
    var winner;
    if (battleCfg.mode === 'race') winner = forcedWinner || 'host';
    else winner = hs > gs ? 'host' : (gs > hs ? 'guest' : 'tie');
    var data = { mode: battleCfg.mode, winner: winner, score: { host: hs, guest: gs } };
    session.send('bb:result', data);
    applyBattleResult(data);
  }

  function applyBattleResult(data) {
    clearTimers(); closeCurrentModal();
    battlePhase = 'over';
    battleResultShown = false;
    battleLastResult = data;
    battleScore.me = role === 'host' ? data.score.host : data.score.guest;
    battleScore.opp = role === 'host' ? data.score.guest : data.score.host;
    updateBattleHud();
    var didIWin = data.winner === role, tie = data.winner === 'tie';
    if (tie) {
      showRaceBanner('🤝 무승부!', '점수가 똑같아요!', 'wait');
      ArcadeAudio.play('connect');
    } else if (didIWin) {
      showRaceBanner('🏆 승리!', '상대보다 더 많이 터뜨렸어요!', 'win');
      ArcadeAudio.play('win'); ArcadeUI.confetti(40); ArcadeUI.vibrate([45, 35, 70]);
    } else {
      showRaceBanner('😢 아쉽게 졌어요!', '다음에 또 도전해요!', 'lose');
      ArcadeAudio.play('lose'); ArcadeUI.vibrate([20, 40, 20]);
    }
    after(function () {
      if (mode !== 'battle') return;
      showBattleResultModal(data, didIWin, tie);
    }, 1500);
  }

  function showBattleResultModal(data, didIWin, tie) {
    battleResultShown = true;
    var hostName = role === 'host' ? players.me.name : players.opp.name;
    var guestName = role === 'guest' ? players.me.name : players.opp.name;
    var label = data.mode === 'race' ? '🏁 먼저 ' + battleCfg.target + '점 레이스' : '⏱ ' + battleCfg.duration + '초 점수 대결';
    var html = '<div class="result-line"><b>' + esc(hostName) + ' ' + data.score.host + ' : ' + data.score.guest + ' ' + esc(guestName) + '</b></div>' +
      '<div class="result-line small">' + label + '</div>';
    var buttons = [];
    if (role === 'host') {
      buttons.push({ label: '🔁 다시 대결', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { hostStartMatch(); }, 60); } });
    } else {
      buttons.push({ label: '🔁 다시 대결 요청', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; if (session && !session.closed) { session.send('bb:rematch', {}); ArcadeUI.toast('다시 대결을 요청했어요! 🧱'); } } });
    }
    buttons.push({ label: '🏠 게임 메뉴로', variant: 'white', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { exitToMenu(false); }, 60); } });
    currentModal = ArcadeUI.modal({
      icon: tie ? '🤝' : (didIWin ? '🏆' : '😢'),
      title: tie ? '무승부!' : (didIWin ? '블록 대결 승리!' : '아쉽게 졌어요!'),
      subtitle: '2인 실시간 블록 대결',
      html: html,
      buttons: buttons,
      dismissible: false
    });
  }

  function onOppProgress(data) {
    if (role === 'host' && battleOppDone) return;
    battleScore.opp = Math.max(0, Number(data.score) || 0);
    updateBattleHud();
  }

  function onOppDone(data) {
    if (role !== 'host' || battlePhase === 'over') return;
    battleOppDone = true;
    battleOppDoneScore = Math.max(0, Number(data.score) || 0);
    battleScore.opp = Math.max(battleScore.opp, battleOppDoneScore);
    updateBattleHud();
    if (battleCfg.mode === 'race') {
      if (!battleDoneLocal) finishBattleMatch('guest');
    } else if (battleDoneLocal) {
      clearTimers();
      after(function () { finishBattleMatch(null); }, 150);
    }
  }

  function onBattleMessage(msg) {
    if (!session || session.closed) return;
    if (partyMode) { onBattlePartyMessage(msg); return; }
    var type = msg.type;
    var data = msg.data || {};
    if (role === 'host') {
      if (type === 'bb:progress') onOppProgress(data);
      else if (type === 'bb:done') onOppDone(data);
      else if (type === 'bb:rematch') {
        if (battlePhase === 'over') { closeCurrentModal(); hostStartMatch(); }
      }
      return;
    }
    if (type === 'bb:start') {
      localStartRound(data);
    } else if (type === 'bb:progress') {
      onOppProgress(data);
    } else if (type === 'bb:result') {
      applyBattleResult(data);
    }
  }

  function resetBattleBoard() {
    ArcadeUI.toast('놓을 자리가 없어서 판을 새로 받았어요! ✨', 1800);
    ArcadeAudio.play('pop');
    grid = emptyGrid();
    tray = newTray(rng);
    phase = 'battle';
    renderBoard(); renderTray(); updateHud();
    syncBattleProgress();
  }

  /* ----------------------- 초기화 ----------------------- */
  function init() {
    menuEl = $('menu'); playEl = $('play');
    stagePanel = $('stagePanel'); stageGrid = $('stageGrid');
    lobbyWrap = $('lobbyWrap'); lobbyBox = $('lobbyBox'); playBarEl = $('playBar');
    soloHud = $('soloHud'); raceHud = $('raceHud');
    hudStage = $('hudStage'); hudScore = $('hudScore'); hudGems = $('hudGems'); hudBest = $('hudBest'); hudCombo = $('hudCombo');
    raceMeDot = $('raceMeDot'); raceMeName = $('raceMeName'); raceMeFill = $('raceMeFill'); raceMeScore = $('raceMeScore');
    raceOppDot = $('raceOppDot'); raceOppName = $('raceOppName'); raceOppFill = $('raceOppFill'); raceOppScore = $('raceOppScore');
    raceModePill = $('raceModePill'); raceTimePill = $('raceTimePill'); raceComboPill = $('raceComboPill');
    boardEl = $('blockBoard'); boardFxEl = $('boardFx'); raceBanner = $('raceBanner');
    trayEl = $('tray'); blockTipEl = $('blockTip');
    btnReset = $('btnReset'); btnQuit = $('btnQuit');
    backLink = $('backLink'); btnStageBack = $('btnStageBack');
    dragRoot = $('dragRoot');
    modeTimedBtn = $('modeTimed'); modeRaceBtn = $('modeRace');

    trayEl.innerHTML = '<div class="tray-slot" data-slot="0"></div><div class="tray-slot" data-slot="1"></div><div class="tray-slot" data-slot="2"></div>';
    slotEls = trayEl.querySelectorAll('.tray-slot');

    buildBoardDom();
    grid = emptyGrid();
    renderStages();

    $('btnStage').addEventListener('click', function () {
      destroyLobby();
      lobbyWrap.classList.add('hidden');
      stagePanel.classList.remove('hidden');
      renderStages();
    });
    $('btnClassic').addEventListener('click', function () {
      destroyLobby();
      lobbyWrap.classList.add('hidden');
      stagePanel.classList.add('hidden');
      startClassic1P();
    });
    $('btn2p').addEventListener('click', openLobby2P);
    btnStageBack.addEventListener('click', function () { stagePanel.classList.add('hidden'); });
    stageGrid.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.bb-stage-btn') : null;
      if (!b) return;
      startStage1P(Number(b.getAttribute('data-idx')) || 0);
    });
    modeTimedBtn.addEventListener('click', function () { battleMode = 'timed'; modeTimedBtn.classList.add('selected'); modeRaceBtn.classList.remove('selected'); });
    modeRaceBtn.addEventListener('click', function () { battleMode = 'race'; modeRaceBtn.classList.add('selected'); modeTimedBtn.classList.remove('selected'); });

    trayEl.addEventListener('pointerdown', onTrayPointerDown);

    btnReset.addEventListener('click', function () {
      if (mode === 'stage') startStage1P(stageIdx);
      else if (mode === 'classic') startClassic1P();
    });
    btnQuit.addEventListener('click', confirmExit);

    backLink.addEventListener('click', function (e) {
      if (!playEl.classList.contains('hidden') && (mode === 'stage' || mode === 'classic')) { e.preventDefault(); confirmExit(); return; }
      if (!lobbyWrap.classList.contains('hidden')) {
        e.preventDefault();
        destroyLobby();
        lobbyWrap.classList.add('hidden');
        if (session) { try { session.leave(); } catch (err) {} session = null; }
      }
    });
    window.addEventListener('resize', function () {
      if (playEl.classList.contains('hidden')) return;
      renderTray();
      refreshCellSize();
    });
    window.addEventListener('beforeunload', function () {
      if (session) { try { session.leave(); } catch (e) {} }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  /* ----------------------- 테스트용 디버그 API ----------------------- */
  window.__bbDebug = {
    getState: function () {
      var st = mode === 'stage' ? STAGES[stageIdx] : null;
      return {
        mode: mode, phase: phase, stageIdx: stageIdx, score: score, combo: combo, piecesPlaced: piecesPlaced,
        gemsLeft: gemsTotal - gemsCleared, gemsTotal: gemsTotal, gemsCleared: gemsCleared,
        target: st ? st.target : (mode === 'battle' ? battleCfg.target : null),
        s2: st ? st.s2 : null, s3: st ? st.s3 : null,
        grid: grid.map(function (row) { return row.map(function (c) { return c ? c.color : null; }); }),
        gems: Object.keys(gems),
        tray: tray.map(function (p) { return p ? { id: p.id, w: p.w, h: p.h, size: p.size, color: p.color, cells: p.cells } : null; }),
        filledDom: document.querySelectorAll('.bb-cell.filled').length,
        ghostDom: document.querySelectorAll('.bb-cell.ghost').length,
        willClearDom: document.querySelectorAll('.bb-cell.will-clear').length,
        ghostEl: !!document.querySelector('.drag-ghost'),
        particles: document.querySelectorAll('.bb-particle').length,
        popup: (function () { var p = document.querySelector('.bb-popup'); return p ? p.textContent : null; })(),
        classicBest: ArcadeStorage.getBest(GAME_ID, 'classic_best', 0),
        banner: raceBanner && !raceBanner.classList.contains('hidden') ? raceBanner.textContent : null,
        modalOpen: !!document.querySelector('.modal-overlay .modal-card'),
        battle: {
          role: role, selectedMode: battleMode, mode: battleCfg.mode, duration: battleCfg.duration, target: battleCfg.target,
          phase: battlePhase, me: battleScore.me, opp: battleScore.opp, timeLeft: battleTimeLeft,
          doneLocal: battleDoneLocal, oppDone: battleOppDone, resultShown: battleResultShown, result: battleLastResult
        },
        partyMode: partyMode, partyActive: bParty ? !!bParty.active : false, partyOver: bParty ? !!bParty.over : false,
        partyScores: bParty ? copyObj(bParty.scores) : {}, partyRanking: bParty && bParty.ranking ? bParty.ranking.map(function (r) { return { id: r.id, score: r.score, rank: r.rank }; }) : null,
        gauge: cheerKit ? cheerKit.getGauge() : null, playerCount: session ? session.getPlayers().length : 0,
        lbRows: document.querySelectorAll('.mp-leaderboard .mp-lb-row').length
      };
    },
    getMetrics: function () { return measure(); },
    slotCenter: function (slotIdx) {
      var r = slotEls[slotIdx].getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    },
    trayPointer: function (slotIdx, row, col) {
      var p = tray[slotIdx]; if (!p) return null;
      var m = measure(); if (!m) return null;
      var gw = (p.w - 1) * m.sx + m.cw, gh = (p.h - 1) * m.sy + m.ch;
      return { x: m.x0 + col * m.sx + gw / 2, y: m.y0 + row * m.sy + gh / 2, gw: gw, gh: gh, lift: TOUCH_LIFT + gh / 2, liftGap: TOUCH_LIFT };
    },
    findMove: function () {
      var best = null;
      for (var s = 0; s < 3; s++) {
        var p = tray[s]; if (!p) continue;
        for (var r = 0; r <= SIZE - p.h; r++) {
          for (var c = 0; c <= SIZE - p.w; c++) {
            if (!canPlace(p, r, c)) continue;
            var lines = previewLines(p, r, c);
            var ln = lines.rows.length + lines.cols.length;
            var val = ln * 100 + p.size;
            if (!best || val > best.val) best = { slot: s, r: r, c: c, lines: ln, val: val };
          }
        }
      }
      return best;
    },
    setupState: function (o) {
      o = o || {};
      if (o.grid) {
        grid = o.grid.map(function (row) {
          if (typeof row !== 'string') return row.slice();
          return row.split('').map(function (ch) {
            if (ch === '.' || ch === ' ') return null;
            var n = parseInt(ch, 10);
            return { color: PALETTE[(isNaN(n) ? 0 : n) % PALETTE.length] };
          });
        });
      }
      if (o.gems) {
        gems = {};
        for (var i = 0; i < o.gems.length; i++) gems[o.gems[i][0] + ',' + o.gems[i][1]] = true;
        gemsTotal = o.gems.length; gemsCleared = 0;
      }
      if (o.tray) {
        tray = o.tray.map(function (id, idx) {
          if (!id) return null;
          var def = SHAPES[id]; if (!def) return null;
          return { id: def.id, cells: def.cells, w: def.w, h: def.h, size: def.size, color: PALETTE[idx % PALETTE.length] };
        });
      }
      if (o.score !== undefined) score = Number(o.score) || 0;
      if (o.combo !== undefined) combo = Number(o.combo) || 0;
      phase = mode === 'battle' ? 'battle' : 'playing';
      renderBoard(); renderTray(); updateHud();
      return true;
    },
    checkNow: function () {
      if (phase !== 'playing' && phase !== 'battle') return false;
      if (mode === 'stage' && gemsCleared >= gemsTotal && score >= STAGES[stageIdx].target) { finishStage(); return true; }
      if (!tray[0] && !tray[1] && !tray[2]) refillTray();
      if (!hasAnyMove()) {
        if (mode === 'battle') resetBattleBoard(); else gameOver();
        return true;
      }
      return false;
    },
    setScore: function (n) { score = Math.max(0, Number(n) || 0); updateHud(); return score; },
    forceScore: function (n) { score = Math.max(0, Number(n) || 0); updateHud(); if (mode === 'battle') syncBattleProgress(); return score; },
    partyDoneNow: function () { if (mode === 'battle' && battlePhase === 'playing') { if (battleCfg.mode === 'timed') onLocalTimeUp(); else onLocalReachTarget(); return true; } return false; },
    expireTimer: function () { if (mode === 'battle' && battlePhase === 'playing') { battleTimeLeft = 0; updateBattleHud(); onLocalTimeUp(); return true; } return false; },
    _test: { SHAPES: SHAPES, STAGES: STAGES, PALETTE: PALETTE }
  };
})();
