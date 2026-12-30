/* 💧 길 잇기 파이프 — 1인 퍼즐 10단계 + 2인 실시간 레이스 (3판 2선승) */
(function () {
  'use strict';

  var GAME_ID = 'pipe-connect';
  var $ = function (id) { return document.getElementById(id); };

  var BIT = { U: 1, R: 2, D: 4, L: 8 };
  var DIRS = [
    { name: 'up', bit: 1, opp: 4, dr: -1, dc: 0 },
    { name: 'right', bit: 2, opp: 8, dr: 0, dc: 1 },
    { name: 'down', bit: 4, opp: 1, dr: 1, dc: 0 },
    { name: 'left', bit: 8, opp: 2, dr: 0, dc: -1 }
  ];

  var STAGES = [
    { name: '첫 물길', rows: 3, cols: 3, seed: 101, minPath: 5 },
    { name: '별빛 샘', rows: 3, cols: 3, seed: 202, minPath: 7 },
    { name: '반짝 골목', rows: 4, cols: 3, seed: 303, minPath: 8 },
    { name: '구불구불', rows: 4, cols: 3, seed: 404, minPath: 10 },
    { name: '별빛 광장', rows: 4, cols: 4, seed: 505, minPath: 10 },
    { name: '물길 미로', rows: 4, cols: 4, seed: 606, minPath: 12 },
    { name: '하늘 수로', rows: 5, cols: 4, seed: 707, minPath: 13 },
    { name: '반짝 터널', rows: 5, cols: 4, seed: 808, minPath: 15 },
    { name: '별빛 정원', rows: 5, cols: 5, seed: 909, minPath: 15 },
    { name: '무지개 대수로', rows: 5, cols: 5, seed: 1010, minPath: 17 }
  ];

  var RACE_STAGES = [
    { name: '첫 물길', rows: 3, cols: 3, minPath: 6 },
    { name: '별빛 광장', rows: 4, cols: 4, minPath: 11 },
    { name: '무지개 대수로', rows: 5, cols: 5, minPath: 15 }
  ];

  var menuEl, playEl, stagePanel, stageGrid, lobbyWrap, lobbyBox, playBarEl;
  var soloHud, raceHud, hudStage, hudTaps, hudPct;
  var raceMeName, raceOppName, raceMeDot, raceOppDot, raceMeFill, raceOppFill, raceMePct, raceOppPct;
  var raceRoundPill, raceScorePill, raceTapsPill;
  var boardEl, raceBanner, pipeTipEl, btnReset, btnQuit, backLink, btnStageBack;

  var mode = '1p'; // 1p | race
  var stageIdx = 0;
  var localBoard = null;
  var soloTaps = 0;
  var phase = 'idle'; // idle | waiting | playing | cleared | over
  var timers = [];

  var session = null;
  var role = 'host';
  var lobbyCtl = null;
  var playBarCtl = null;
  var currentModal = null;
  var players = { me: { name: '아이1', color: '#ff6fa8' }, opp: { name: '친구', color: '#4f9dff' } };

  // race state
  var raceRound = 0;
  var raceScore = { me: 0, opp: 0 };
  var racePhase = 'idle'; // idle | waiting | playing | resolving | result | paused | over
  var myTaps = 0, myPct = 0, oppPct = 0, oppTaps = 0;
  var hostDoneLocal = false, guestDone = false;
  var cellNodes = [];
  // v1.3.0: 3~6인 파티 / 💖 응원 모드
  var partyMode = null; // null | 'party' | 'cheer'
  var party = null;
  var lbCtl = null;
  var cheerKit = null;

  function after(fn, ms) {
    var id = setTimeout(function () {
      var i = timers.indexOf(id); if (i >= 0) timers.splice(i, 1);
      fn();
    }, ms);
    timers.push(id); return id;
  }
  function clearTimers() { for (var i = 0; i < timers.length; i++) clearTimeout(timers[i]); timers = []; }
  function closeCurrentModal() { if (currentModal) { try { currentModal.close(); } catch (e) {} currentModal = null; } }
  function currentStageIdx() { return mode === '1p' ? stageIdx : Math.max(0, raceRound - 1); }

  /* ----------------------- 파이프 퍼즐 생성 ----------------------- */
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

  function rotateMaskCW(mask, times) {
    var m = mask & 15;
    for (var i = 0; i < times; i++) m = ((m << 1) & 15) | ((m >> 3) & 1);
    return m;
  }

  function offsetBit(dr, dc) {
    if (dr === -1) return BIT.U;
    if (dr === 1) return BIT.D;
    if (dc === -1) return BIT.L;
    if (dc === 1) return BIT.R;
    return 0;
  }
  function dirBitTo(a, b) { return offsetBit(b.r - a.r, b.c - a.c); }

  function buildBoardOnce(rows, cols, seed) {
    var rng = mulberry32(seed);
    // 1) 랜덤 DFS 신장 트리
    var visited = {}; var edges = {};
    var startKey = '0,0';
    visited[startKey] = true;
    var stack = [{ r: 0, c: 0 }];
    var order = [{ dr: -1, dc: 0 }, { dr: 1, dc: 0 }, { dr: 0, dc: -1 }, { dr: 0, dc: 1 }];
    while (stack.length) {
      var cur = stack[stack.length - 1];
      var nbrs = [];
      for (var i = 0; i < 4; i++) {
        var nr = cur.r + order[i].dr, nc = cur.c + order[i].dc;
        if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && !visited[nr + ',' + nc]) nbrs.push({ r: nr, c: nc });
      }
      if (!nbrs.length) { stack.pop(); continue; }
      var pick = nbrs[Math.floor(rng() * nbrs.length)];
      var ck = cur.r + ',' + cur.c, pk = pick.r + ',' + pick.c;
      (edges[ck] = edges[ck] || []).push(pick);
      (edges[pk] = edges[pk] || []).push(cur);
      visited[pk] = true;
      stack.push(pick);
    }
    // 2) 트리에서 (0,0) → (rows-1, cols-1) 경로 찾기
    var endKey = (rows - 1) + ',' + (cols - 1);
    var prev = {}; var seen = {}; seen[startKey] = true;
    var q = [{ r: 0, c: 0 }];
    while (q.length) {
      var c0 = q.shift();
      if (c0.r + ',' + c0.c === endKey) break;
      var nb = edges[c0.r + ',' + c0.c] || [];
      for (var j = 0; j < nb.length; j++) {
        var n = nb[j], nk = n.r + ',' + n.c;
        if (!seen[nk]) { seen[nk] = true; prev[nk] = c0; q.push(n); }
      }
    }
    var path = [];
    var p = { r: rows - 1, c: cols - 1 };
    while (p) {
      path.push({ r: p.r, c: p.c });
      if (p.r === 0 && p.c === 0) break;
      var pr = prev[p.r + ',' + p.c];
      if (!pr) break;
      p = pr;
    }
    path.reverse();

    // 3) 칸 만들기
    var cells = [];
    for (var r = 0; r < rows; r++) {
      cells.push([]);
      for (var c = 0; c < cols; c++) cells[r].push(null);
    }
    var pathMap = {};
    for (var pi = 0; pi < path.length; pi++) {
      var pos = path[pi];
      var baseMask = 0, type = 'elbow';
      if (pi === 0) { baseMask = dirBitTo(pos, path[1]); type = 'start'; }
      else if (pi === path.length - 1) { baseMask = dirBitTo(pos, path[pi - 1]); type = 'end'; }
      else {
        baseMask = dirBitTo(pos, path[pi - 1]) | dirBitTo(pos, path[pi + 1]);
        type = (baseMask === (BIT.U | BIT.D) || baseMask === (BIT.R | BIT.L)) ? 'straight' : 'elbow';
      }
      var rot;
      if (type === 'straight') rot = rng() < 0.5 ? 1 : 3;
      else rot = 1 + Math.floor(rng() * 3);
      cells[pos.r][pos.c] = { baseMask: baseMask, rot: rot, type: type, isPath: true, pathIdx: pi };
      pathMap[pos.r + ',' + pos.c] = pi;
    }
    for (var r2 = 0; r2 < rows; r2++) {
      for (var c2 = 0; c2 < cols; c2++) {
        if (cells[r2][c2]) continue;
        var isStraight = rng() < 0.5;
        var m;
        if (isStraight) m = rng() < 0.5 ? (BIT.U | BIT.D) : (BIT.L | BIT.R);
        else {
          var corners = [BIT.U | BIT.R, BIT.R | BIT.D, BIT.D | BIT.L, BIT.L | BIT.U];
          m = corners[Math.floor(rng() * 4)];
        }
        cells[r2][c2] = { baseMask: m, rot: Math.floor(rng() * 4), type: isStraight ? 'straight' : 'elbow', isPath: false, pathIdx: -1 };
      }
    }
    // 4) 기준 돌리기 횟수 (경로 칸을 정답 방향으로 돌리는 최소 탭 수)
    var par = 0;
    for (var i2 = 0; i2 < path.length; i2++) {
      var cell = cells[path[i2].r][path[i2].c];
      var n = 0;
      for (var k = 1; k <= 4; k++) {
        if (rotateMaskCW(cell.baseMask, (cell.rot + k) % 4) === cell.baseMask) { n = k % 4; break; }
      }
      par += n;
    }
    return { rows: rows, cols: cols, seed: seed, cells: cells, path: path, pathMap: pathMap, par: par, pathLen: path.length };
  }

  function generateBoard(rows, cols, seed, minPath, name) {
    minPath = minPath || 0;
    var best = null;
    for (var attempt = 0; attempt < 90; attempt++) {
      var s = ((seed >>> 0) + attempt * 7919) >>> 0;
      var b = buildBoardOnce(rows, cols, s);
      b.requestedSeed = seed;
      if (!best) best = b;
      if (b.pathLen >= minPath) { best = b; break; }
      if (b.pathLen > best.pathLen) best = b;
    }
    best.name = name || '';
    return best;
  }

  function effMask(board, r, c) {
    var cell = board.cells[r][c];
    return rotateMaskCW(cell.baseMask, cell.rot);
  }

  function computeFlow(board) {
    var vis = {};
    var startKey = '0,0';
    vis[startKey] = true;
    var q = [{ r: 0, c: 0 }];
    while (q.length) {
      var cur = q.shift();
      var m = effMask(board, cur.r, cur.c);
      for (var i = 0; i < DIRS.length; i++) {
        var d = DIRS[i];
        if (!(m & d.bit)) continue;
        var nr = cur.r + d.dr, nc = cur.c + d.dc;
        if (nr < 0 || nr >= board.rows || nc < 0 || nc >= board.cols) continue;
        var nk = nr + ',' + nc;
        if (vis[nk]) continue;
        if (effMask(board, nr, nc) & d.opp) { vis[nk] = true; q.push({ r: nr, c: nc }); }
      }
    }
    return vis;
  }

  function pathPercent(board) {
    var solved = 0;
    for (var i = 0; i < board.path.length; i++) {
      var pos = board.path[i];
      var cell = board.cells[pos.r][pos.c];
      if (effMask(board, pos.r, pos.c) === cell.baseMask) solved++;
    }
    return Math.round(solved / board.path.length * 100);
  }

  /* ----------------------- 보드 렌더 ----------------------- */
  function armsHtml(mask) {
    var html = '';
    for (var i = 0; i < DIRS.length; i++) {
      if (mask & DIRS[i].bit) html += '<div class="arm ' + DIRS[i].name + '"></div>';
    }
    return html;
  }

  function buildPipeBoard(board) {
    boardEl.style.setProperty('--cols', board.cols);
    boardEl.style.setProperty('--rows', board.rows);
    var html = '';
    cellNodes = [];
    for (var r = 0; r < board.rows; r++) {
      cellNodes.push([]);
      for (var c = 0; c < board.cols; c++) {
        var cell = board.cells[r][c];
        var cls = 'pipe-cell ' + cell.type + (cell.type === 'start' ? ' start' : '') + (cell.type === 'end' ? ' end' : '');
        var icon = cell.type === 'start' ? '💧' : (cell.type === 'end' ? '🌈' : '');
        html += '<button type="button" class="' + cls + '" data-r="' + r + '" data-c="' + c + '" aria-label="파이프 ' + (r + 1) + '행 ' + (c + 1) + '열 돌리기">' +
          '<div class="pipe-rot" style="transform: rotate(' + (cell.rot * 90) + 'deg)">' + armsHtml(cell.baseMask) + '<div class="hub"></div></div>' +
          (icon ? '<span class="cell-icon" aria-hidden="true">' + icon + '</span>' : '') +
          '</button>';
      }
    }
    boardEl.innerHTML = html;
    var nodes = boardEl.querySelectorAll('.pipe-cell');
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      var rr = Number(n.getAttribute('data-r')), cc = Number(n.getAttribute('data-c'));
      cellNodes[rr][cc] = { el: n, rotEl: n.querySelector('.pipe-rot') };
    }
    return updateFlowUI(board);
  }

  function updateFlowUI(board) {
    var vis = computeFlow(board);
    for (var r = 0; r < board.rows; r++) {
      for (var c = 0; c < board.cols; c++) {
        var node = cellNodes[r] && cellNodes[r][c];
        if (!node) continue;
        node.el.classList.toggle('flow', !!vis[r + ',' + c]);
      }
    }
    var won = !!vis[(board.rows - 1) + ',' + (board.cols - 1)];
    var pct = won ? 100 : pathPercent(board);
    if (won) {
      for (var r2 = 0; r2 < board.rows; r2++) for (var c2 = 0; c2 < board.cols; c2++) {
        var nd = cellNodes[r2] && cellNodes[r2][c2];
        if (nd) nd.el.classList.toggle('flow', !!vis[r2 + ',' + c2]);
      }
    }
    return { vis: vis, won: won, pct: pct };
  }

  function rotateCellVisual(board, r, c) {
    var cell = board.cells[r][c];
    cell.rot = (cell.rot + 1) % 4;
    var node = cellNodes[r] && cellNodes[r][c];
    if (node) node.rotEl.style.transform = 'rotate(' + (cell.rot * 90) + 'deg)';
  }

  /* ----------------------- HUD/배너 ----------------------- */
  function updateSoloHud(pct) {
    hudStage.textContent = '스테이지 ' + (stageIdx + 1) + '/' + STAGES.length + ' · ' + STAGES[stageIdx].name;
    hudTaps.textContent = '돌리기 ' + soloTaps;
    hudPct.textContent = '연결 ' + (pct === undefined ? 0 : pct) + '%';
  }

  function updateRaceHud() {
    raceMeName.textContent = players.me.name;
    raceOppName.textContent = players.opp.name;
    raceMeDot.style.background = players.me.color;
    raceOppDot.style.background = players.opp.color;
    raceMeFill.style.width = Math.max(0, Math.min(100, Number(myPct) || 0)) + '%';
    raceOppFill.style.width = Math.max(0, Math.min(100, Number(oppPct) || 0)) + '%';
    raceMePct.textContent = Math.round(Number(myPct) || 0) + '%';
    raceOppPct.textContent = Math.round(Number(oppPct) || 0) + '%';
    raceRoundPill.textContent = '라운드 ' + Math.max(1, raceRound) + '/3' + (localBoard && localBoard.name ? ' · ' + localBoard.name : '');
    raceScorePill.textContent = '나 ' + raceScore.me + ' : ' + raceScore.opp + ' 상대';
    raceTapsPill.textContent = '돌리기 ' + myTaps;
  }

  function showRaceBanner(title, sub, kind) {
    raceBanner.className = 'race-banner ' + (kind || 'wait');
    raceBanner.innerHTML = '<div class="rb-title">' + ArcadeUI.esc(title) + '</div>' + (sub ? '<div class="rb-sub">' + ArcadeUI.esc(sub) + '</div>' : '');
  }
  function hideRaceBanner() { raceBanner.className = 'race-banner hidden'; }

  /* ----------------------- 메뉴/화면 ----------------------- */
  function renderStages() {
    var html = '';
    for (var i = 0; i < STAGES.length; i++) {
      var stars = ArcadeStorage.getStars(GAME_ID, 'p' + (i + 1));
      var best = ArcadeStorage.getBest(GAME_ID, 'taps_p' + (i + 1), null);
      html +=
        '<button type="button" class="pipe-stage-btn" data-idx="' + i + '" data-sfx="tap">' +
          '<span class="st-top"><span class="st-num">' + (i + 1) + '단계</span><span class="st-stars">' + ArcadeUI.starsHTML(stars, 3) + '</span></span>' +
          '<span class="st-name">' + ArcadeUI.esc(STAGES[i].name) + '</span>' +
          '<span class="st-sub">' + (best !== null ? '최고 ' + best + '번 돌리기' : STAGES[i].rows + '×' + STAGES[i].cols + ' 퍼즐') + '</span>' +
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
    if (playBarCtl) { try { playBarCtl.destroy(); } catch (e) {} playBarCtl = null; }
    if (lbCtl) { try { lbCtl.destroy(); } catch (e) {} lbCtl = null; }
    if (cheerKit) { try { cheerKit.destroy(); } catch (e) {} cheerKit = null; }
    if (lobbyCtl) { try { lobbyCtl.destroy(); } catch (e) {} lobbyCtl = null; }
    if (session) { try { session.leave(); } catch (e) {} session = null; }
  }

  function exitToMenu(openStages) {
    clearTimers();
    closeCurrentModal();
    phase = 'idle'; racePhase = 'idle';
    party = null; partyMode = null;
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
      subtitle: mode === 'race' ? '2인 레이스 연결이 끊어져요.' : '지금 나가면 이번 스테이지는 기록되지 않아요.',
      buttons: [
        { label: '▶ 계속 놀기', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; } },
        { label: '← 그만두기', variant: 'white', sfx: 'tap', onClick: function () { currentModal = null; clearTimers(); setTimeout(function () { exitToMenu(false); }, 60); } }
      ],
      dismissible: true
    });
  }

  /* ----------------------- 1인 플레이 ----------------------- */
  function startStage1P(idx) {
    clearTimers(); closeCurrentModal(); cleanupSession();
    playBarEl.innerHTML = '';
    mode = '1p'; phase = 'playing';
    stageIdx = Math.max(0, Math.min(STAGES.length - 1, idx));
    var cfg = STAGES[stageIdx];
    localBoard = generateBoard(cfg.rows, cfg.cols, cfg.seed, cfg.minPath, cfg.name);
    soloTaps = 0;
    soloHud.classList.remove('hidden');
    raceHud.classList.add('hidden');
    btnReset.classList.remove('hidden');
    hideRaceBanner();
    showPlayScreen();
    var res = buildPipeBoard(localBoard);
    updateSoloHud(res.pct);
    pipeTipEl.textContent = '💡 별 3개 도전: ' + (localBoard.par + 2) + '번 이하로 돌리기! (기준 ' + localBoard.par + '번)';
  }

  function finishStage1P() {
    if (phase !== 'playing') return;
    phase = 'cleared';
    var stars = soloTaps <= localBoard.par + 2 ? 3 : (soloTaps <= Math.ceil(localBoard.par * 1.7) ? 2 : 1);
    ArcadeStorage.recordStars(GAME_ID, 'p' + (stageIdx + 1), stars);
    ArcadeStorage.recordBest(GAME_ID, 'taps_p' + (stageIdx + 1), soloTaps, true);
    ArcadeAudio.play('win');
    ArcadeUI.confetti(stars === 3 ? 46 : 26);
    ArcadeUI.vibrate([45, 35, 70]);
    renderStages();
    var idx = stageIdx;
    var hasNext = idx < STAGES.length - 1;
    var html =
      '<div class="big-stars">' + ArcadeUI.starsHTML(stars, 3) + '</div>' +
      '<div class="result-line">파이프 <b>' + soloTaps + '번</b> 돌리기 · 기준 ' + localBoard.par + '번</div>' +
      '<div class="result-line small">' + (stars === 3 ? '반짝반짝 완벽한 물길! 💧🌈' : (stars === 2 ? '아주 잘 이었어요! ✨' : '길을 이었어요! 다음엔 더 적게 돌려 봐요!')) + '</div>';
    currentModal = ArcadeUI.modal({
      icon: '🌈',
      title: '물길 완성!',
      subtitle: (idx + 1) + '단계 · ' + ArcadeUI.esc(STAGES[idx].name),
      html: html,
      buttons: [
        { label: hasNext ? '다음 스테이지 ▶' : '🗺 스테이지 목록', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { if (hasNext) startStage1P(idx + 1); else exitToMenu(true); }, 60); } },
        { label: '🔁 다시 도전', variant: 'blue', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { startStage1P(idx); }, 60); } },
        { label: '🗺 스테이지 목록', variant: 'white', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { exitToMenu(true); }, 60); } }
      ],
      dismissible: false
    });
  }

  /* ----------------------- 2인 레이스 ----------------------- */
  function openLobby2P() {
    stagePanel.classList.add('hidden');
    lobbyWrap.classList.remove('hidden');
    if (lobbyCtl) { try { lobbyCtl.destroy(); } catch (e) {} }
    lobbyCtl = ArcadeMP.openLobby(lobbyBox, {
      gameId: GAME_ID,
      icon: '⚡',
      onStart: function (s) {
        if (s.roomMode === 'cheer') return openPartyFromLobby(s, 'cheer');
        if (s.getPlayers().length <= 2) return startRaceFromLobby(s);
        return openPartyFromLobby(s, 'party');
      },
      onCancel: function () { lobbyCtl = null; lobbyWrap.classList.add('hidden'); }
    });
  }

  /* ----------------------- v1.3.0: 3~6인 파티 / 💖 응원 모드 ----------------------- */
  function copyObj(o) { var r = {}; for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) r[k] = o[k]; return r; }

  function buildPartyRanking() {
    var ps = session.getPlayers();
    var arr = ps.map(function (p) { return { id: p.id, name: p.name, color: p.color, avatar: p.avatar, score: party.totals[p.id] || 0 }; });
    arr.sort(function (a, b) { return b.score - a.score; });
    arr.forEach(function (r, i) { r.rank = i + 1; });
    return arr;
  }

  function updatePartyUi() {
    if (!party) return;
    var ps = session ? session.getPlayers() : [];
    var rows = ps.map(function (p) {
      var pr = party.progress[p.id] || { pct: 0, done: false };
      var pct = pr.done ? 100 : Math.max(0, Math.min(100, Number(pr.pct) || 0));
      var tot = party.totals[p.id] || 0;
      return { id: p.id, value: pct, text: pr.done ? '완성!' : Math.round(pct) + '%', sub: partyMode === 'cheer' ? ('라운드 ' + party.round + '/' + party.totalRounds) : ('누적 ' + tot + '점 · 라운드 ' + party.round + '/' + party.totalRounds), done: !!pr.done, pct: pct };
    });
    rows.sort(function (a, b) { if (a.pct !== b.pct) return b.pct - a.pct; return (party.totals[b.id] || 0) - (party.totals[a.id] || 0); });
    if (lbCtl) lbCtl.update(rows);
    raceRoundPill.textContent = '라운드 ' + Math.max(1, party.round) + '/' + party.totalRounds + (localBoard && localBoard.name ? ' · ' + localBoard.name : '');
    raceScorePill.textContent = partyMode === 'cheer' ? '💖 응원 모드' : '🏆 3판 점수 합산';
    raceTapsPill.textContent = '돌리기 ' + myTaps;
  }

  function openPartyFromLobby(s, kind) {
    partyMode = kind;
    session = s; role = s.role; mode = 'party';
    players.me = { name: s.me.name, color: s.me.color };
    party = { active: false, totalRounds: 3, round: 0, progress: {}, totals: {}, orderCounter: 0, roundActive: false, roundTimer: null };
    s.getPlayers().forEach(function (p) { party.totals[p.id] = 0; party.progress[p.id] = { pct: 0, taps: 0, done: false, order: 0 }; });
    raceRound = 0; myTaps = 0; myPct = 0; oppPct = 0; oppTaps = 0;
    racePhase = 'waiting'; phase = 'playing'; localBoard = null;
    lobbyWrap.classList.add('hidden');
    showPlayScreen();
    playBarCtl = ArcadeMP.mountPlayBar(playBarEl, s, { onLeave: confirmExit });
    soloHud.classList.add('hidden');
    raceHud.classList.add('hidden');
    btnReset.classList.add('hidden');
    boardEl.innerHTML = '';
    boardEl.style.setProperty('--cols', 3);
    boardEl.style.setProperty('--rows', 3);
    if (partyMode === 'cheer') {
      cheerKit = ArcadeMP.createCheerKit(s, {
        container: playBarEl,
        title: '💧 길 잇기 응원 모드',
        panelTitle: '💖 우리 팀 별빛 게이지',
        goalLabel: '세 판의 퍼즐 진행률을 모두 함께 모아 100%를 채워요! 승패는 없어요',
        onFinish: function () { party.active = false; clearTimers(); },
        onRestart: function () { hostStartPartyMatch(); },
        onExit: function () { exitToMenu(false); }
      });
      pipeTipEl.textContent = '💖 같은 퍼즐을 함께 풀어 우리 팀 별빛 게이지를 채워요!';
    } else {
      lbCtl = ArcadeMP.mountLeaderboard(playBarEl, s, { title: '🏆 실시간 순위 (진행률 레이스)' });
      pipeTipEl.textContent = '🏁 3판 점수 합산 레이스! 먼저 이으면 높은 점수를 받아요!';
    }
    updatePartyUi();
    showRaceBanner('곧 시작...', role === 'host' ? '첫 라운드를 준비해요!' : '호스트가 시작하길 기다리는 중...', 'wait');
    s.on('message', onPartyMessage);
    s.on('peerBye', function (d) {
      if (role === 'guest' && d && d.id === 'host') {
        clearTimers(); if (party) party.active = false;
        closeCurrentModal();
        currentModal = ArcadeUI.modal({
          icon: '😢', title: '호스트가 나갔어요', subtitle: '방장이 나가서 게임을 계속할 수 없어요.',
          buttons: [{ label: '🎮 게임 메뉴로', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { exitToMenu(false); }, 60); } }],
          dismissible: false
        });
      } else if (role === 'host') {
        ArcadeUI.toast((d && d.name ? d.name + ' 님이 나갔어요. ' : '한 명이 나갔어요. ') + '나머지 친구들과 계속해요!', 1900);
        updatePartyUi();
      }
    });
    s.on('peerJoin', function (d) { if (d && d.reconnected) ArcadeUI.toast('다시 연결됐어요! 🎉', 1400); });
    s.on('error', function (e) { if (playEl && !playEl.classList.contains('hidden')) ArcadeUI.toast(ArcadeMP.errorMessageFor(e)); });
    if (role === 'host') {
      after(function () { if (session && !session.closed) hostStartPartyMatch(); }, 300);
    } else {
      racePhase = 'waiting';
    }
  }

  function hostStartPartyMatch() {
    if (!session || session.closed || role !== 'host' || !party) return;
    clearTimers(); closeCurrentModal();
    var ps = session.getPlayers();
    party.totals = {};
    ps.forEach(function (p) { party.totals[p.id] = 0; });
    party.round = 0; party.active = true; party.roundActive = false;
    if (partyMode === 'cheer' && cheerKit) cheerKit.reset();
    session.send('pcp:start', { totalRounds: party.totalRounds, cheer: partyMode === 'cheer' });
    racePhase = 'waiting';
    showRaceBanner('곧 시작...', '첫 라운드를 준비해요!', 'wait');
    updatePartyUi();
    after(function () { if (party.active && session && !session.closed) hostStartPartyRound(false); }, 300);
  }

  function hostStartPartyRound(keepRound) {
    if (!session || session.closed || role !== 'host' || !party || !party.active) return;
    clearTimers(); closeCurrentModal();
    party.round = keepRound ? Math.max(1, party.round) : party.round + 1;
    var cfg = RACE_STAGES[Math.min(party.round - 1, RACE_STAGES.length - 1)];
    var seed = Math.floor(Math.random() * 899999999) + 1;
    party.progress = {}; party.orderCounter = 0;
    session.getPlayers().forEach(function (p) { party.progress[p.id] = { pct: 0, taps: 0, done: false, order: 0 }; });
    party.roundActive = true;
    localBoard = generateBoard(cfg.rows, cfg.cols, seed, cfg.minPath, cfg.name);
    myTaps = 0; myPct = 0;
    racePhase = 'playing'; phase = 'playing';
    hideRaceBanner();
    buildPipeBoard(localBoard);
    updatePartyUi();
    session.send('pcp:round', { round: party.round, totalRounds: party.totalRounds, rows: cfg.rows, cols: cfg.cols, seed: seed, minPath: cfg.minPath, name: cfg.name, cheer: partyMode === 'cheer' });
    ArcadeAudio.play('tick');
    if (party.roundTimer) clearTimeout(party.roundTimer);
    party.roundTimer = setTimeout(function () { if (party && party.roundActive) hostFinishPartyRound(); }, 45000);
  }

  function cheerOverallPct(id) {
    var pr = party.progress[id] || { pct: 0 };
    var pct = pr.done ? 100 : (Number(pr.pct) || 0);
    return Math.min(100, Math.round((((party.round - 1) * 100) + pct) / party.totalRounds));
  }

  function pushPartyStandings() {
    if (role !== 'host' || !party) return;
    var ids = session.getPlayers().map(function (p) { return p.id; });
    var st = ids.map(function (id) {
      var pr = party.progress[id] || { pct: 0, taps: 0, done: false, order: 0 };
      return { id: id, pct: pr.pct, taps: pr.taps, done: !!pr.done, order: pr.order };
    });
    session.send('pcp:standings', { round: party.round, standings: st, totals: copyObj(party.totals) });
    updatePartyUi();
  }

  function hostSetProgress(id, pct, taps) {
    if (role !== 'host' || !party || !party.roundActive) return;
    var pr = party.progress[id];
    if (!pr) { pr = party.progress[id] = { pct: 0, taps: 0, done: false, order: 0 }; }
    if (pr.done) return;
    pct = Math.max(0, Math.min(100, Number(pct) || 0));
    pr.pct = Math.max(pr.pct, pct);
    pr.taps = Number(taps) || pr.taps;
    if (pr.pct >= 100) { pr.pct = 100; pr.done = true; pr.order = ++party.orderCounter; }
    if (partyMode === 'cheer' && cheerKit) cheerKit.setPlayerProgress(id, cheerOverallPct(id));
    pushPartyStandings();
    var ids = session.getPlayers().map(function (p) { return p.id; });
    var allDone = ids.length > 0 && ids.every(function (x) { return party.progress[x] && party.progress[x].done; });
    if (allDone) {
      if (party.roundTimer) clearTimeout(party.roundTimer);
      party.roundTimer = null;
      after(function () { hostFinishPartyRound(); }, 160);
    }
  }

  function hostFinishPartyRound() {
    if (role !== 'host' || !party || !party.roundActive) return;
    party.roundActive = false;
    if (party.roundTimer) clearTimeout(party.roundTimer);
    var ids = session.getPlayers().map(function (p) { return p.id; });
    var n = Math.max(1, ids.length);
    var rows = ids.map(function (id) {
      var pr = party.progress[id] || { pct: 0, taps: 0, done: false, order: 0 };
      return { id: id, pct: pr.done ? 100 : pr.pct, taps: pr.taps, done: !!pr.done, order: pr.order };
    });
    rows.sort(function (a, b) { if (a.done && b.done) return a.order - b.order; if (a.done) return -1; if (b.done) return 1; return b.pct - a.pct; });
    rows.forEach(function (r, i) { r.rank = i + 1; r.pts = partyMode === 'cheer' ? 0 : (n - i); });
    if (partyMode !== 'cheer') rows.forEach(function (r) { party.totals[r.id] = (party.totals[r.id] || 0) + r.pts; });
    var over = party.round >= party.totalRounds;
    var data = { round: party.round, totalRounds: party.totalRounds, cheer: partyMode === 'cheer', rows: rows, totals: copyObj(party.totals), matchOver: over && partyMode !== 'cheer' };
    if (over && partyMode !== 'cheer') data.finalRanking = buildPartyRanking();
    session.send('pcp:result', data);
    applyPartyResult(data);
    if (partyMode === 'cheer') {
      if (cheerKit && cheerKit.isFinished()) { party.active = false; return; }
      if (over) {
        party.active = false;
        after(function () { if (cheerKit && !cheerKit.isFinished()) cheerKit.finish(); }, 1500);
        return;
      }
      after(function () { if (party.active && session && !session.closed) hostStartPartyRound(false); }, 1750);
    } else if (!data.matchOver) {
      after(function () { if (party.active && session && !session.closed) hostStartPartyRound(false); }, 1750);
    } else {
      party.active = false;
    }
  }

  function applyPartyResult(data) {
    if (!party) return;
    clearTimers();
    party.round = data.round || party.round;
    if (data.totals) party.totals = data.totals;
    if (data.rows) data.rows.forEach(function (r) { if (!party.progress[r.id]) party.progress[r.id] = { pct: 0, taps: 0, done: false, order: 0 }; party.progress[r.id].pct = r.pct; party.progress[r.id].done = !!r.done; });
    racePhase = 'result';
    var myId = session ? session.me.id : 'host';
    var myRow = null;
    (data.rows || []).forEach(function (r) { if (r.id === myId) myRow = r; });
    updatePartyUi();
    if (data.cheer) {
      showRaceBanner(myRow && myRow.done ? '👏 완성했어요!' : '💪 함께 채워 가요!', '라운드 ' + data.round + '/' + data.totalRounds + (myRow && myRow.done ? ' · ' + myRow.taps + '번 돌렸어요' : ' · 진행 ' + Math.round(myRow ? myRow.pct : 0) + '%'), myRow && myRow.done ? 'win' : 'wait');
      if (myRow && myRow.done) { ArcadeAudio.play('star'); }
    } else {
      var rank = myRow ? myRow.rank : null;
      if (rank === 1) {
        showRaceBanner('🥇 1위!', '라운드 ' + data.round + (data.matchOver ? ' · 경기 종료!' : ' · 다음 라운드 준비!'), 'win');
        ArcadeAudio.play('star'); ArcadeAudio.play('win'); ArcadeUI.confetti(30); ArcadeUI.vibrate([45, 35, 70]);
      } else if (rank) {
        showRaceBanner('👏 ' + rank + '위!', '라운드 ' + data.round + ' · +' + myRow.pts + '점 (누적 ' + (party.totals[myId] || 0) + '점)', 'win');
        ArcadeAudio.play('tick');
      } else {
        showRaceBanner('다음엔 더!', '라운드 ' + data.round, 'lose');
      }
    }
    after(function () {
      if (!party) return;
      if (data.matchOver) showPartyFinal(data);
      else if (role === 'guest' && party.active) showRaceBanner('다음 라운드 준비 중...', '호스트가 시작하면 바로 시작돼요!', 'wait');
    }, 1700);
  }

  function showPartyFinal(data) {
    var ranking = data.finalRanking || buildPartyRanking();
    var myId = session.me.id;
    var myRank = 1;
    ranking.forEach(function (r) { if (r.id === myId) myRank = r.rank; });
    var medals = ['🥇', '🥈', '🥉'];
    var html = '<div class="mp-final-rank">';
    ranking.forEach(function (r, i) {
      html += '<div class="mp-final-row' + (r.id === myId ? ' me' : '') + '"><span>' + (i < 3 ? medals[i] : (i + 1)) + '</span>' +
        '<span class="mfr-dot" style="background:' + ArcadeUI.esc(r.color) + '">' + ArcadeUI.esc(r.avatar || '') + '</span>' +
        '<b>' + ArcadeUI.esc(r.name) + '</b><span>' + r.score + '점</span></div>';
    });
    html += '</div>';
    var buttons = [];
    if (role === 'host') {
      buttons.push({ label: '🔁 다시 레이스', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { hostStartPartyMatch(); }, 60); } });
    } else {
      buttons.push({ label: '🔁 다시 레이스 요청', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; if (session) { session.send('pcp:rematch', {}); ArcadeUI.toast('다시 레이스를 요청했어요! ⚡'); } } });
    }
    buttons.push({ label: '🏠 게임 메뉴로', variant: 'white', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { exitToMenu(false); }, 60); } });
    currentModal = ArcadeUI.modal({
      icon: myRank === 1 ? '🏆' : '👏',
      title: myRank === 1 ? '레이스 승리! 1위예요!' : myRank + '위! 잘했어요!',
      subtitle: '3판 점수 합산 · ' + ranking.length + '명 실시간 레이스',
      html: html,
      buttons: buttons,
      dismissible: false
    });
    if (myRank === 1) { ArcadeAudio.play('win'); ArcadeUI.confetti(46); }
    else ArcadeAudio.play('connect');
  }

  function onPartyMessage(msg) {
    if (!session || session.closed || !party) return;
    var t = msg.type, data = msg.data || {};
    if (role === 'host') {
      if (t === 'pcp:progress') hostSetProgress(msg.from, data.pct, data.taps);
      else if (t === 'pcp:rematch') { if (partyMode === 'party' && !party.active) { closeCurrentModal(); hostStartPartyMatch(); } }
      return;
    }
    if (t === 'pcp:start') {
      clearTimers(); closeCurrentModal();
      party.round = 0; party.totals = {}; party.totalRounds = data.totalRounds || 3; party.active = true;
      party.progress = {};
      session.getPlayers().forEach(function (p) { party.totals[p.id] = 0; party.progress[p.id] = { pct: 0, taps: 0, done: false, order: 0 }; });
      raceRound = 0; racePhase = 'waiting';
      updatePartyUi();
    } else if (t === 'pcp:round') {
      clearTimers(); closeCurrentModal(); hideRaceBanner();
      party.round = data.round || 1;
      party.roundActive = true;
      myTaps = 0; myPct = 0;
      raceRound = party.round;
      racePhase = 'playing'; phase = 'playing';
      party.progress = party.progress || {};
      session.getPlayers().forEach(function (p) { if (!party.progress[p.id]) party.progress[p.id] = { pct: 0, taps: 0, done: false, order: 0 }; else { party.progress[p.id].pct = 0; party.progress[p.id].done = false; party.progress[p.id].taps = 0; } });
      localBoard = generateBoard(data.rows, data.cols, data.seed, data.minPath, data.name);
      buildPipeBoard(localBoard);
      updatePartyUi();
      ArcadeAudio.play('tick');
    } else if (t === 'pcp:standings') {
      if (data.totals) party.totals = data.totals;
      (data.standings || []).forEach(function (st) {
        if (!party.progress[st.id]) party.progress[st.id] = { pct: 0, taps: 0, done: false, order: 0 };
        party.progress[st.id].pct = st.pct; party.progress[st.id].done = !!st.done; party.progress[st.id].taps = st.taps; party.progress[st.id].order = st.order;
      });
      updatePartyUi();
    } else if (t === 'pcp:result') {
      party.roundActive = false;
      applyPartyResult(data);
    }
  }

  function reportPartyProgress(pct, taps) {
    if (!party || !party.roundActive) return;
    var myId = session.me.id;
    if (role === 'host') {
      hostSetProgress('host', pct, taps);
    } else {
      var pr = party.progress[myId] || { pct: 0, done: false };
      if (pr.done) return;
      pr.pct = Math.max(pr.pct || 0, pct); pr.taps = taps; if (pct >= 100) pr.done = true;
      updatePartyUi();
      session.send('pcp:progress', { pct: pct, taps: taps });
    }
  }

  function startRaceFromLobby(s) {
    session = s; role = s.role; mode = 'race';
    players.me = { name: s.me.name, color: s.me.color };
    players.opp = s.peerInfo ? { name: s.peerInfo.name, color: s.peerInfo.color } : { name: '친구', color: '#4f9dff' };
    raceRound = 0; raceScore = { me: 0, opp: 0 };
    myTaps = 0; myPct = 0; oppPct = 0; oppTaps = 0;
    hostDoneLocal = false; guestDone = false;
    racePhase = role === 'host' ? 'waiting' : 'waiting';
    phase = 'playing';
    localBoard = null;
    lobbyWrap.classList.add('hidden');
    showPlayScreen();
    playBarCtl = ArcadeMP.mountPlayBar(playBarEl, s, { onLeave: confirmExit });
    soloHud.classList.add('hidden');
    raceHud.classList.remove('hidden');
    btnReset.classList.add('hidden');
    boardEl.innerHTML = '';
    boardEl.style.setProperty('--cols', 3);
    boardEl.style.setProperty('--rows', 3);
    pipeTipEl.textContent = '💡 먼저 💧→🌈 길을 이으면 1승! 3판 2선승 레이스!';
    updateRaceHud();
    showRaceBanner('곧 시작...', role === 'host' ? '첫 라운드를 준비해요!' : '호스트가 시작하길 기다리는 중...', 'wait');

    s.on('message', onRaceMessage);
    s.on('peer', function (d) {
      if (d && d.peer) { players.opp = { name: d.peer.name, color: d.peer.color }; updateRaceHud(); }
    });
    s.on('peerBye', function (d) {
      clearTimers();
      if (playEl.classList.contains('hidden')) return;
      racePhase = 'over'; phase = 'over';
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
      if (playEl.classList.contains('hidden') || racePhase === 'over' || racePhase === 'idle') return;
      racePhase = 'paused';
      clearTimers();
      showRaceBanner('연결 다시 잡는 중...', '잠시만 기다려 주세요!', 'wait');
      ArcadeUI.toast('연결이 잠시 끊겼어요. 다시 연결하는 중...', 2000);
    });
    s.on('peerJoin', function (d) {
      if (!d || !d.reconnected || racePhase === 'over') return;
      ArcadeUI.toast('다시 연결됐어요! 🎉', 1600);
      if (role === 'host' && racePhase === 'paused') {
        after(function () {
          if (session && !session.closed && role === 'host' && racePhase === 'paused') {
            if (raceRound < 1) startRaceMatch();
            else hostStartRaceRound(true);
          }
        }, 650);
      } else if (role === 'guest') {
        showRaceBanner('다시 연결됐어요! 🎉', '호스트가 라운드를 다시 준비해요!', 'wait');
      }
    });
    s.on('error', function (e) { if (!playEl.classList.contains('hidden')) ArcadeUI.toast(ArcadeMP.errorMessageFor(e)); });

    if (role === 'host') {
      after(function () { if (session && role === 'host') startRaceMatch(); }, 280);
    }
  }

  function startRaceMatch() {
    if (!session || session.closed || role !== 'host') return;
    clearTimers(); closeCurrentModal();
    raceRound = 0; raceScore = { me: 0, opp: 0 };
    hostDoneLocal = false; guestDone = false;
    updateRaceHud();
    showRaceBanner('곧 시작...', '첫 라운드를 준비해요!', 'wait');
    after(function () {
      if (session && !session.closed && role === 'host') hostStartRaceRound(false);
    }, 280);
  }

  function hostStartRaceRound(keepRound) {
    if (!session || session.closed || role !== 'host') return;
    clearTimers(); closeCurrentModal();
    raceRound = keepRound ? Math.max(1, raceRound) : raceRound + 1;
    var cfg = RACE_STAGES[Math.min(raceRound - 1, RACE_STAGES.length - 1)];
    var seed = Math.floor(Math.random() * 899999999) + 1;
    localBoard = generateBoard(cfg.rows, cfg.cols, seed, cfg.minPath, cfg.name);
    myTaps = 0; myPct = 0; oppPct = 0; oppTaps = 0;
    hostDoneLocal = false; guestDone = false;
    racePhase = 'playing';
    hideRaceBanner();
    buildPipeBoard(localBoard);
    updateRaceHud();
    session.send('pc:round', { round: raceRound, rows: cfg.rows, cols: cfg.cols, seed: seed, minPath: cfg.minPath, name: cfg.name });
    ArcadeAudio.play('tick');
  }

  function onRaceProgress(msg) {
    oppPct = Math.max(0, Math.min(100, Number(msg.pct) || 0));
    oppTaps = Number(msg.taps) || 0;
    updateRaceHud();
  }

  function onGuestDone(msg) {
    if (role !== 'host' || racePhase !== 'playing' || hostDoneLocal) return;
    guestDone = true;
    oppPct = 100;
    finishRaceRound('guest', { guestTaps: Number(msg.taps) || 0 });
  }

  function finishRaceRound(winnerRole, info) {
    if (role !== 'host' || racePhase !== 'playing') return;
    clearTimers();
    racePhase = 'result';
    hostDoneLocal = false;
    if (winnerRole === 'host') raceScore.me++; else raceScore.opp++;
    var over = raceScore.me >= 2 || raceScore.opp >= 2;
    var data = {
      round: raceRound,
      winner: winnerRole,
      score: { host: raceScore.me, guest: raceScore.opp },
      matchOver: over,
      taps: { host: winnerRole === 'host' ? myTaps : 0, guest: winnerRole === 'guest' ? (info && info.guestTaps) || 0 : 0 }
    };
    session.send('pc:result', data);
    applyRaceResult(data);
  }

  function applyRaceResult(data) {
    clearTimers();
    racePhase = 'result';
    var myRole = role;
    raceScore.me = myRole === 'host' ? data.score.host : data.score.guest;
    raceScore.opp = myRole === 'host' ? data.score.guest : data.score.host;
    raceRound = data.round || raceRound;
    var didIWin = data.winner === myRole;
    oppPct = 100;
    if (didIWin) myPct = 100;
    updateRaceHud();
    if (didIWin) {
      showRaceBanner('⚡ ' + players.me.name + ' 승리!', '라운드 ' + data.round + (data.matchOver ? ' · 경기 종료!' : ' · 다음 라운드 준비!'), 'win');
      ArcadeAudio.play('star');
      ArcadeAudio.play('win');
      ArcadeUI.confetti(30);
      ArcadeUI.vibrate([45, 35, 70]);
    } else {
      showRaceBanner('😤 아쉬워요!', '상대가 먼저 길을 이었어요!', 'lose');
      ArcadeAudio.play('lose');
      ArcadeUI.vibrate([20, 40, 20]);
    }
    after(function () {
      if (mode !== 'race' || phase === 'idle') return;
      if (data.matchOver) {
        finishRaceMatch(data);
      } else if (role === 'host') {
        racePhase = 'waiting';
        after(function () {
          if (session && !session.closed && role === 'host') hostStartRaceRound(false);
        }, 350);
      } else {
        racePhase = 'waiting';
        showRaceBanner('다음 라운드 준비 중...', '호스트가 시작하면 바로 시작돼요!', 'wait');
      }
    }, 1750);
  }

  function finishRaceMatch(data) {
    racePhase = 'over';
    var didIWin = data.winner === role;
    var hostName = role === 'host' ? players.me.name : players.opp.name;
    var guestName = role === 'guest' ? players.me.name : players.opp.name;
    var html = '<div class="result-line"><b>' + ArcadeUI.esc(hostName) + ' ' + data.score.host + ' : ' + data.score.guest + ' ' + ArcadeUI.esc(guestName) + '</b></div>' +
      '<div class="result-line small">3판 2선승 레이스</div>';
    var buttons = [];
    if (role === 'host') {
      buttons.push({ label: '🔁 다시 레이스', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { startRaceMatch(); }, 60); } });
    } else {
      buttons.push({ label: '🔁 다시 레이스 요청', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; if (session) { session.send('pc:rematch', {}); ArcadeUI.toast('다시 레이스를 요청했어요! ⚡'); } } });
    }
    buttons.push({ label: '🏠 게임 메뉴로', variant: 'white', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { exitToMenu(false); }, 60); } });
    currentModal = ArcadeUI.modal({
      icon: didIWin ? '🏆' : '😢',
      title: didIWin ? '레이스 승리!' : '아쉽게 졌어요!',
      subtitle: '2인 실시간 파이프 레이스',
      html: html,
      buttons: buttons,
      dismissible: false
    });
  }

  function onRaceMessage(msg) {
    if (!session || session.closed) return;
    var type = msg.type;
    var data = msg.data || {};
    if (role === 'host') {
      if (type === 'pc:progress') onRaceProgress(data);
      else if (type === 'pc:done') onGuestDone(data);
      else if (type === 'pc:rematch') {
        if (racePhase === 'over') { closeCurrentModal(); startRaceMatch(); }
      }
      return;
    }
    // 게스트
    if (type === 'pc:round') {
      clearTimers(); closeCurrentModal(); hideRaceBanner();
      if (data.round === 1) raceScore = { me: 0, opp: 0 };
      raceRound = data.round || 1;
      localBoard = generateBoard(data.rows, data.cols, data.seed, data.minPath, data.name);
      myTaps = 0; myPct = 0; oppPct = 0; oppTaps = 0;
      guestDone = false;
      racePhase = 'playing';
      buildPipeBoard(localBoard);
      updateRaceHud();
      ArcadeAudio.play('tick');
    } else if (type === 'pc:progress') {
      onRaceProgress(data);
    } else if (type === 'pc:result') {
      applyRaceResult(data);
    }
  }

  /* ----------------------- 칸 회전 ----------------------- */
  function onBoardClick(r, c) {
    if (!localBoard || !localBoard.cells[r] || !localBoard.cells[r][c]) return;
    if (mode === '1p') {
      if (phase !== 'playing') return;
      rotateCellVisual(localBoard, r, c);
      ArcadeAudio.play('rotate');
      soloTaps++;
      var res = updateFlowUI(localBoard);
      updateSoloHud(res.pct);
      if (res.won) finishStage1P();
      return;
    }
    if (mode === 'race') {
      if (racePhase !== 'playing' || !session || session.closed || !session.peerOnline) return;
      if (role === 'host' && hostDoneLocal) return;
      if (role === 'guest' && guestDone) return;
      rotateCellVisual(localBoard, r, c);
      ArcadeAudio.play('rotate');
      myTaps++;
      var res2 = updateFlowUI(localBoard);
      myPct = res2.won ? 100 : Math.min(99, res2.pct);
      updateRaceHud();
      session.send('pc:progress', { pct: myPct, taps: myTaps });
      if (res2.won) onLocalWinRace();
      return;
    }
    if (mode === 'party') {
      if (racePhase !== 'playing' || !session || session.closed || !party || !party.roundActive) return;
      var mine = party.progress[session.me.id];
      if (mine && mine.done) return;
      rotateCellVisual(localBoard, r, c);
      ArcadeAudio.play('rotate');
      myTaps++;
      var res3 = updateFlowUI(localBoard);
      var pct3 = res3.won ? 100 : Math.min(99, res3.pct);
      myPct = pct3;
      reportPartyProgress(pct3, myTaps);
    }
  }

  function onLocalWinRace() {
    if (role === 'host') {
      if (hostDoneLocal) return;
      hostDoneLocal = true;
      myPct = 100; updateRaceHud();
      session.send('pc:progress', { pct: 100, taps: myTaps });
      session.send('pc:done', { taps: myTaps });
      showRaceBanner('다 이었어요! 🎉', '결과를 확인하는 중...', 'wait');
      after(function () {
        if (racePhase === 'playing' && !guestDone) finishRaceRound('host', {});
      }, 180);
    } else {
      if (guestDone) return;
      guestDone = true;
      myPct = 100; updateRaceHud();
      racePhase = 'resolving';
      session.send('pc:progress', { pct: 100, taps: myTaps });
      session.send('pc:done', { taps: myTaps });
      showRaceBanner('다 이었어요! 🎉', '결과를 기다리는 중...', 'wait');
    }
  }

  /* ----------------------- 초기화 ----------------------- */
  function init() {
    menuEl = $('menu'); playEl = $('play');
    stagePanel = $('stagePanel'); stageGrid = $('stageGrid');
    lobbyWrap = $('lobbyWrap'); lobbyBox = $('lobbyBox'); playBarEl = $('playBar');
    soloHud = $('soloHud'); raceHud = $('raceHud');
    hudStage = $('hudStage'); hudTaps = $('hudTaps'); hudPct = $('hudPct');
    raceMeName = $('raceMeName'); raceOppName = $('raceOppName');
    raceMeDot = $('raceMeDot'); raceOppDot = $('raceOppDot');
    raceMeFill = $('raceMeFill'); raceOppFill = $('raceOppFill');
    raceMePct = $('raceMePct'); raceOppPct = $('raceOppPct');
    raceRoundPill = $('raceRoundPill'); raceScorePill = $('raceScorePill'); raceTapsPill = $('raceTapsPill');
    boardEl = $('pipeBoard'); raceBanner = $('raceBanner'); pipeTipEl = $('pipeTip');
    btnReset = $('btnReset'); btnQuit = $('btnQuit');
    backLink = $('backLink'); btnStageBack = $('btnStageBack');

    renderStages();

    $('btn1p').addEventListener('click', function () {
      if (lobbyCtl) { try { lobbyCtl.destroy(); } catch (e) {} lobbyCtl = null; }
      lobbyWrap.classList.add('hidden');
      stagePanel.classList.remove('hidden');
      renderStages();
    });
    $('btn2p').addEventListener('click', openLobby2P);
    btnStageBack.addEventListener('click', function () { stagePanel.classList.add('hidden'); });
    stageGrid.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.pipe-stage-btn') : null;
      if (!b) return;
      startStage1P(Number(b.getAttribute('data-idx')) || 0);
    });
    boardEl.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.pipe-cell') : null;
      if (!b) return;
      onBoardClick(Number(b.getAttribute('data-r')), Number(b.getAttribute('data-c')));
    });
    btnReset.addEventListener('click', function () {
      if (mode === '1p' && phase === 'playing') startStage1P(stageIdx);
    });
    btnQuit.addEventListener('click', confirmExit);

    backLink.addEventListener('click', function (e) {
      if (!playEl.classList.contains('hidden')) { e.preventDefault(); confirmExit(); return; }
      if (!lobbyWrap.classList.contains('hidden')) {
        e.preventDefault();
        if (lobbyCtl) { try { lobbyCtl.destroy(); } catch (err) {} lobbyCtl = null; }
        lobbyWrap.classList.add('hidden');
        if (session) { try { session.leave(); } catch (err) {} session = null; }
      }
    });
    window.addEventListener('beforeunload', function () {
      if (session) { try { session.leave(); } catch (e) {} }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.__pipeDebug = {
    getState: function () {
      return {
        mode: mode, role: role, phase: phase, racePhase: racePhase, stageIdx: stageIdx, raceRound: raceRound,
        soloTaps: soloTaps, myTaps: myTaps, myPct: myPct, oppPct: oppPct, score: { me: raceScore.me, opp: raceScore.opp },
        partyMode: partyMode, partyActive: party ? !!party.active : false, partyRound: party ? party.round : 0,
        partyProgress: party ? (function () { var o = {}; Object.keys(party.progress).forEach(function (k) { o[k] = party.progress[k].pct; }); return o; })() : {},
        partyTotals: party ? copyObj(party.totals) : {}, gauge: cheerKit ? cheerKit.getGauge() : null,
        playerCount: session ? session.getPlayers().length : 0,
        partyDomFilter: document.querySelectorAll('.mp-leaderboard .mp-lb-row').length,
        board: localBoard ? {
          rows: localBoard.rows, cols: localBoard.cols, par: localBoard.par, pathLen: localBoard.pathLen,
          path: localBoard.path.map(function (p) { return [p.r, p.c]; }),
          solved: (function () {
            var n = 0;
            for (var i = 0; i < localBoard.path.length; i++) {
              var p = localBoard.path[i];
              if (effMask(localBoard, p.r, p.c) === localBoard.cells[p.r][p.c].baseMask) n++;
            }
            return n;
          })()
        } : null
      };
    },
    solveClicks: function () {
      if (!localBoard) return [];
      var clicks = [];
      for (var i = 0; i < localBoard.path.length; i++) {
        var pos = localBoard.path[i];
        var cell = localBoard.cells[pos.r][pos.c];
        for (var k = 1; k <= 4; k++) {
          if (rotateMaskCW(cell.baseMask, (cell.rot + k) % 4) === cell.baseMask) {
            var n = k % 4;
            for (var j = 0; j < n; j++) clicks.push([pos.r, pos.c]);
            break;
          }
        }
      }
      return clicks;
    },
    _test: { generateBoard: generateBoard, STAGES: STAGES, RACE_STAGES: RACE_STAGES, rotateMaskCW: rotateMaskCW }
  };
})();
