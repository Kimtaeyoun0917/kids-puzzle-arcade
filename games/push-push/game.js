/* 📦 푸시푸시! 창고 퍼즐 — 1인 소코반 10단계 + 2인 실시간 협동 5단계 */
(function () {
  'use strict';

  var GAME_ID = 'push-push';
  var $ = function (id) { return document.getElementById(id); };

  var menuEl, playEl, stagePanel, stageGrid, lobbyWrap, lobbyBox, playBarEl;
  var boardWrap, boardEl, cellsEl, entitiesEl, stageNameEl, pushTipEl, coopLineEl;
  var hudStage, hudMoves, hudGoal, hudSwitches, hudGate;
  var backLink, btnStageBack, btnUndo, btnRestart, btnQuit;

  var levels = { single: [], coop: [] };
  var levelsReady = false;
  var mode = '1p';
  var state = null;
  var history = [];
  var stageIdx = 0;
  var phase = 'idle'; // idle | waiting | playing | cleared | over
  var timers = [];

  var session = null;
  var role = 'host';
  var lobbyCtl = null;
  var playBarCtl = null;
  var currentModal = null;
  var coopStage = 0;
  var coopPlayers = { host: { name: '아이1', color: '#ff6fa8' }, guest: { name: '아이2', color: '#4f9dff' } };
  // v1.3.0: 3~6인 파티 / 💖 응원 모드 (각자 같은 스테이지를 풀어 점수/진행률을 모아요)
  var partyMode = null; // null | 'party' | 'cheer'
  var party = null;
  var lbCtl = null;
  var cheerKit = null;
  var boxEls = [];
  var playerEls = [];
  var cellEls = {};

  var DIRS = { up: [-1, 0], down: [1, 0], left: [0, -1], right: [0, 1] };

  function keyOf(r, c) { return r + ',' + c; }
  function after(fn, ms) {
    var id = setTimeout(function () {
      var i = timers.indexOf(id); if (i >= 0) timers.splice(i, 1);
      fn();
    }, ms);
    timers.push(id); return id;
  }
  function clearTimers() { for (var i = 0; i < timers.length; i++) clearTimeout(timers[i]); timers = []; }
  function closeCurrentModal() { if (currentModal) { try { currentModal.close(); } catch (e) {} currentModal = null; } }
  function colorClass(color) {
    if (!color) return 'pink';
    var c = String(color).toLowerCase();
    if (c.indexOf('4f9dff') >= 0 || c.indexOf('59a8') >= 0 || c.indexOf('blue') >= 0) return 'blue';
    if (c.indexOf('9b7c') >= 0 || c.indexOf('7ee8') >= 0) return 'mint';
    return 'pink';
  }

  /* ----------------------- 레벨 파싱 ----------------------- */
  function padLines(lines) {
    var cols = 0, i;
    for (i = 0; i < lines.length; i++) cols = Math.max(cols, lines[i].length);
    var out = [];
    for (i = 0; i < lines.length; i++) out.push(lines[i] + new Array(cols - lines[i].length + 1).join(' '));
    return { lines: out, rows: lines.length, cols: cols };
  }

  function parseSingle(map) {
    var p = padLines(map);
    var st = { rows: p.rows, cols: p.cols, walls: {}, goals: {}, switches: [], gates: {}, exits: {}, boxes: [], players: [], latched: false, moves: 0 };
    for (var r = 0; r < p.rows; r++) {
      for (var c = 0; c < p.cols; c++) {
        var ch = p.lines[r][c];
        var k = keyOf(r, c);
        if (ch === '#') st.walls[k] = 1;
        if (ch === '.' || ch === '*' || ch === '+') st.goals[k] = 1;
        if (ch === '$' || ch === '*') st.boxes.push({ r: r, c: c });
        if (ch === '@' || ch === '+') st.players.push({ r: r, c: c, name: '나', color: '#ff6fa8' });
      }
    }
    return st;
  }

  function parseCoop(map) {
    var p = padLines(map);
    var st = { rows: p.rows, cols: p.cols, walls: {}, goals: {}, switches: [], gates: {}, exits: {}, boxes: [], players: [], latched: false, moves: 0 };
    var spawn1 = null, spawn2 = null;
    for (var r = 0; r < p.rows; r++) {
      for (var c = 0; c < p.cols; c++) {
        var ch = p.lines[r][c];
        var k = keyOf(r, c);
        if (ch === '#') st.walls[k] = 1;
        else if (ch === '.') st.goals[k] = 1;
        else if (ch === '$') st.boxes.push({ r: r, c: c });
        else if (ch === '1') spawn1 = { r: r, c: c, name: '아이1', color: '#ff6fa8' };
        else if (ch === '2') spawn2 = { r: r, c: c, name: '아이2', color: '#4f9dff' };
        else if (ch === 'S' || ch === 'T') st.switches.push(k);
        else if (ch === 'D') st.gates[k] = 1;
        else if (ch === 'E') st.exits[k] = 1;
      }
    }
    // 스위치 순서를 고정(S 먼저, T 다음)하기 위해 map 스캔 순서를 그대로 사용
    if (spawn1) st.players.push(spawn1);
    if (spawn2) st.players.push(spawn2);
    return st;
  }

  function buildSingleState(idx) {
    var lv = levels.single[idx];
    var st = parseSingle(lv.map);
    st.name = lv.name; st.par = lv.par; st.stageIdx = idx; st.isCoop = false;
    var saved = ArcadeStorage.getPlayer();
    if (st.players[0]) {
      st.players[0].name = (saved && saved.name) || '아이1';
      st.players[0].color = (saved && saved.color) || '#ff6fa8';
    }
    st.tip = '💡 상자를 밀어 별칸(⭐)에 넣어요! ⭐⭐⭐ 도전: ' + (st.par + 2) + '번 이하';
    return st;
  }

  function buildCoopState(idx) {
    var lv = levels.coop[idx];
    var st = parseCoop(lv.map);
    st.name = lv.name; st.par = lv.par; st.stageIdx = idx; st.isCoop = true;
    if (st.players[0]) { st.players[0].name = coopPlayers.host.name; st.players[0].color = coopPlayers.host.color; }
    if (st.players[1]) { st.players[1].name = coopPlayers.guest.name; st.players[1].color = coopPlayers.guest.color; }
    st.tip = '💡 ' + (lv.tip || '두 별 스위치를 동시에 밟아 별문을 열어요!');
    return st;
  }

  /* ----------------------- 퍼즐 규칙 ----------------------- */
  function inBounds(st, r, c) { return r >= 0 && r < st.rows && c >= 0 && c < st.cols; }
  function boxAt(st, r, c) { for (var i = 0; i < st.boxes.length; i++) if (st.boxes[i].r === r && st.boxes[i].c === c) return i; return -1; }
  function playerAt(st, r, c) { for (var i = 0; i < st.players.length; i++) if (st.players[i].r === r && st.players[i].c === c) return i; return -1; }
  function gateClosed(st, r, c) { return !!st.gates[keyOf(r, c)] && !st.latched; }

  function tryMove(st, playerIdx, dr, dc) {
    var p = st.players[playerIdx];
    if (!p) return { moved: false, reason: 'no-player' };
    var nr = p.r + dr, nc = p.c + dc;
    if (!inBounds(st, nr, nc) || st.walls[keyOf(nr, nc)] || gateClosed(st, nr, nc)) return { moved: false, reason: 'blocked' };
    if (playerAt(st, nr, nc) >= 0) return { moved: false, reason: 'player' };
    var bi = boxAt(st, nr, nc);
    var pushed = false, pushedIdx = -1, boxOnGoalNow = false;
    if (bi >= 0) {
      var br = nr + dr, bc = nc + dc;
      if (!inBounds(st, br, bc) || st.walls[keyOf(br, bc)] || gateClosed(st, br, bc)) return { moved: false, reason: 'box-blocked' };
      if (boxAt(st, br, bc) >= 0 || playerAt(st, br, bc) >= 0) return { moved: false, reason: 'box-blocked' };
      st.boxes[bi].r = br; st.boxes[bi].c = bc;
      pushed = true; pushedIdx = bi;
      boxOnGoalNow = !!st.goals[keyOf(br, bc)];
    }
    p.r = nr; p.c = nc; st.moves++;
    var res = { moved: true, pushed: pushed, pushedIdx: pushedIdx, latchedNow: false, boxOnGoalNow: boxOnGoalNow };
    if (st.isCoop && st.switches.length === 2 && !st.latched) {
      var got = [keyOf(st.players[0].r, st.players[0].c), keyOf(st.players[1].r, st.players[1].c)].sort().join('|');
      var need = st.switches.slice().sort().join('|');
      if (got === need) { st.latched = true; res.latchedNow = true; }
    }
    res.complete = isComplete(st);
    return res;
  }

  function isComplete(st) {
    if (!st || !st.boxes) return false;
    for (var i = 0; i < st.boxes.length; i++) {
      if (!st.goals[keyOf(st.boxes[i].r, st.boxes[i].c)]) return false;
    }
    // 목표 칸 수와 상자 수가 같아야 완료
    if (Object.keys(st.goals).length !== st.boxes.length) return false;
    if (st.isCoop) {
      if (!st.latched || Object.keys(st.exits).length !== 2) return false;
      var pk = [keyOf(st.players[0].r, st.players[0].c), keyOf(st.players[1].r, st.players[1].c)].sort().join('|');
      var ek = Object.keys(st.exits).sort().join('|');
      if (pk !== ek) return false;
    }
    return true;
  }

  function snapshotOf(st) {
    return {
      boxes: st.boxes.map(function (b) { return { r: b.r, c: b.c }; }),
      players: st.players.map(function (p) { return { r: p.r, c: p.c }; }),
      latched: !!st.latched,
      moves: st.moves
    };
  }
  function restoreSnapshot(st, snap) {
    st.boxes = snap.boxes.map(function (b) { return { r: b.r, c: b.c }; });
    for (var i = 0; i < st.players.length; i++) {
      if (snap.players[i]) { st.players[i].r = snap.players[i].r; st.players[i].c = snap.players[i].c; }
    }
    st.latched = !!snap.latched;
    st.moves = snap.moves;
  }
  function serializeState(st) {
    return {
      stage: st.stageIdx,
      players: st.players.map(function (p) { return { r: p.r, c: p.c }; }),
      boxes: st.boxes.map(function (b) { return { r: b.r, c: b.c }; }),
      latched: !!st.latched,
      moves: st.moves
    };
  }
  function applySync(st, data) {
    if (!data) return;
    if (Array.isArray(data.boxes)) st.boxes = data.boxes.map(function (b) { return { r: b.r, c: b.c }; });
    if (Array.isArray(data.players)) {
      for (var i = 0; i < st.players.length; i++) {
        if (data.players[i]) { st.players[i].r = data.players[i].r; st.players[i].c = data.players[i].c; }
      }
    }
    if (data.latched !== undefined) st.latched = !!data.latched;
    if (data.moves !== undefined) st.moves = Number(data.moves) || 0;
  }
  function boxSig(st) {
    return st.boxes.map(function (b) { return b.r + ',' + b.c; }).join('|');
  }

  /* ----------------------- 렌더링 ----------------------- */
  function setBoardVisible(v) {
    var controls = document.querySelector('.controls');
    if (boardWrap) boardWrap.classList.toggle('hidden', !v);
    if (controls) controls.classList.toggle('hidden', !v);
  }

  function buildBoard(st) {
    boardWrap.style.setProperty('--cols', st.cols);
    boardWrap.style.setProperty('--rows', st.rows);
    boardEl.style.setProperty('--cols', st.cols);
    boardEl.style.setProperty('--rows', st.rows);
    var html = '';
    cellEls = {};
    for (var r = 0; r < st.rows; r++) {
      for (var c = 0; c < st.cols; c++) {
        var k = keyOf(r, c);
        var cls = 'cell';
        if (st.walls[k]) cls += ' wall';
        else {
          cls += ' floor';
          if (st.goals[k]) cls += ' goal';
          if (st.switches.indexOf(k) >= 0) cls += ' switch';
          if (st.gates[k]) cls += ' gate';
          if (st.exits[k]) cls += ' exit';
        }
        html += '<div class="' + cls + '" data-k="' + k + '"><div class="cell-inner"></div></div>';
      }
    }
    cellsEl.innerHTML = html;
    var nodes = cellsEl.children;
    for (var i = 0; i < nodes.length; i++) cellEls[nodes[i].getAttribute('data-k')] = nodes[i];
    buildEntities(st);
    renderEntities(st, null, -1);
    renderCellsDynamic(st, false);
  }

  function buildEntities(st) {
    var html = '';
    for (var i = 0; i < st.boxes.length; i++) {
      html += '<div class="entity box" data-box="' + i + '"><div class="em-box">📦</div></div>';
    }
    for (var p = 0; p < st.players.length; p++) {
      var pl = st.players[p];
      var isLocal = (mode === '1p' && p === 0) || (mode === 'coop' && ((role === 'host' && p === 0) || (role === 'guest' && p === 1))) || (mode === 'party' && p === 0);
      html += '<div class="entity player ' + colorClass(pl.color) + (isLocal ? ' local' : '') + '" data-player="' + p + '">' +
        '<span class="p-tag">' + ArcadeUI.esc(pl.name) + '</span>' +
        '<div class="blob ' + colorClass(pl.color) + '"><i class="eye l"></i><i class="eye r"></i><i class="cheek l"></i><i class="cheek r"></i><i class="mouth"></i></div>' +
      '</div>';
    }
    entitiesEl.innerHTML = html;
    boxEls = [];
    playerEls = [];
    var nodes = entitiesEl.children;
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      if (n.hasAttribute('data-box')) boxEls[Number(n.getAttribute('data-box'))] = n;
      else if (n.hasAttribute('data-player')) playerEls[Number(n.getAttribute('data-player'))] = n;
    }
  }

  function renderEntities(st, movedInfo, movedPlayer) {
    for (var i = 0; i < st.boxes.length; i++) {
      var b = st.boxes[i];
      var el = boxEls[i];
      if (!el) continue;
      el.style.transform = 'translate(' + (b.c * 100) + '%,' + (b.r * 100) + '%)';
      el.classList.toggle('on-goal', !!st.goals[keyOf(b.r, b.c)]);
      if (movedInfo && movedInfo.pushedIdx === i) {
        el.classList.remove('pushing');
        void el.offsetWidth;
        el.classList.add('pushing');
        (function (node) { setTimeout(function () { node.classList.remove('pushing'); }, 180); })(el);
      }
    }
    for (var p = 0; p < st.players.length; p++) {
      var pl = st.players[p];
      var pe = playerEls[p];
      if (!pe) continue;
      pe.style.transform = 'translate(' + (pl.c * 100) + '%,' + (pl.r * 100) + '%)';
      pe.classList.toggle('moving', movedPlayer === p);
    }
    if (movedPlayer >= 0) {
      setTimeout(function () {
        for (var q = 0; q < playerEls.length; q++) if (playerEls[q]) playerEls[q].classList.remove('moving');
      }, 180);
    }
  }

  function switchPressed(st, swKey) {
    return playerAt(st, Number(swKey.split(',')[0]), Number(swKey.split(',')[1])) >= 0;
  }
  function exitFilled(st, exKey) {
    return playerAt(st, Number(exKey.split(',')[0]), Number(exKey.split(',')[1])) >= 0;
  }

  function renderCellsDynamic(st, latchedAnim) {
    if (!st) return;
    for (var i = 0; i < st.switches.length; i++) {
      var swKey = st.switches[i];
      var el = cellEls[swKey];
      if (el) el.classList.toggle('pressed', switchPressed(st, swKey));
    }
    Object.keys(st.gates).forEach(function (gk) {
      var g = cellEls[gk];
      if (!g) return;
      g.classList.toggle('open', !!st.latched);
      g.classList.remove('latched-anim');
      if (latchedAnim && st.latched) { void g.offsetWidth; g.classList.add('latched-anim'); }
    });
    Object.keys(st.exits).forEach(function (ek) {
      var e = cellEls[ek];
      if (e) e.classList.toggle('filled', exitFilled(st, ek));
    });
  }

  function updateHud(st) {
    if (!st) return;
    var total = mode === '1p' ? levels.single.length : (mode === 'party' ? (party ? party.totalRounds : 3) : levels.coop.length);
    var idx = mode === '1p' ? stageIdx : (mode === 'party' ? Math.max(0, (party ? party.round : 1) - 1) : coopStage);
    hudStage.textContent = (mode === '1p' ? '스테이지 ' : (mode === 'party' ? '🌟 함께 ' : '협동 ')) + (idx + 1) + '/' + total;
    hudMoves.textContent = '이동 ' + st.moves;
    var onGoal = 0;
    for (var i = 0; i < st.boxes.length; i++) if (st.goals[keyOf(st.boxes[i].r, st.boxes[i].c)]) onGoal++;
    hudGoal.textContent = '상자 ' + onGoal + '/' + st.boxes.length;
    stageNameEl.textContent = st.name;
    pushTipEl.textContent = st.tip || '';
    if (mode === 'coop') {
      coopLineEl.classList.remove('hidden');
      var on0 = st.switches[0] && switchPressed(st, st.switches[0]);
      var on1 = st.switches[1] && switchPressed(st, st.switches[1]);
      hudSwitches.innerHTML = '별 스위치 <span class="sw' + (on0 ? ' on' : '') + '">⭐</span> <span class="sw' + (on1 ? ' on' : '') + '">⭐</span>';
      hudGate.textContent = st.latched ? '🔓 별문 열림!' : '🔒 별문 닫힘';
      hudGate.classList.toggle('gate-open', !!st.latched);
    } else {
      coopLineEl.classList.add('hidden');
    }
  }

  function shakeBoard() {
    boardEl.classList.remove('board-shake');
    void boardEl.offsetWidth;
    boardEl.classList.add('board-shake');
    setTimeout(function () { boardEl.classList.remove('board-shake'); }, 220);
  }

  function feedbackForMove(res) {
    if (res.latchedNow) {
      ArcadeAudio.play('connect');
      ArcadeUI.toast('별문이 열렸어요! ✨', 1500);
      ArcadeUI.confetti(18);
      ArcadeUI.vibrate([35, 30, 50]);
    } else if (res.boxOnGoalNow) {
      ArcadeAudio.play('star');
    } else if (res.pushed) {
      ArcadeAudio.play('push');
    } else {
      ArcadeAudio.play('tap');
    }
  }

  /* ----------------------- 메뉴 ----------------------- */
  function renderStages() {
    if (!levelsReady) return;
    var html = '';
    for (var i = 0; i < levels.single.length; i++) {
      var lv = levels.single[i];
      var stars = ArcadeStorage.getStars(GAME_ID, 's' + (i + 1));
      var best = ArcadeStorage.getBest(GAME_ID, 'moves_s' + (i + 1), null);
      html +=
        '<button type="button" class="stage-btn" data-idx="' + i + '" data-sfx="tap">' +
          '<span class="st-top"><span class="st-num">' + (i + 1) + '단계</span><span class="st-stars">' + ArcadeUI.starsHTML(stars, 3) + '</span></span>' +
          '<span class="st-name">' + ArcadeUI.esc(lv.name) + '</span>' +
          '<span class="st-sub">' + (best !== null ? '최고 ' + best + '번 이동' : '도전해 보세요!') + '</span>' +
        '</button>';
    }
    stageGrid.innerHTML = html;
  }

  function loadLevels() {
    stageGrid.innerHTML = '<div class="state-card" style="grid-column:1/-1"><div class="spinner"></div><p style="margin-top:8px">스테이지를 불러오는 중...</p></div>';
    fetch('levels.json?v=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (data) {
        if (!data || !Array.isArray(data.single) || !Array.isArray(data.coop)) throw new Error('bad levels');
        levels = data; levelsReady = true;
        renderStages();
        if (mode === 'coop' && role === 'host' && phase === 'waiting' && session) {
          // 레벨이 늦게 로드된 경우
          hostLoadCoopStage(0);
        }
      })
      .catch(function (err) {
        console.error(err);
        stageGrid.innerHTML =
          '<div class="state-card" style="grid-column:1/-1"><div class="state-emoji">🧩</div><h3>스테이지를 불러오지 못했어요</h3><p>인터넷 연결을 확인하고 다시 시도해 주세요.</p><button class="btn btn-pink" id="levelsRetry" type="button" data-sfx="tap">🔄 다시 불러오기</button></div>';
        var b = $('levelsRetry');
        if (b) b.addEventListener('click', loadLevels);
      });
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
    phase = 'idle';
    party = null; partyMode = null;
    cleanupSession();
    playBarEl.innerHTML = '';
    playEl.classList.add('hidden');
    menuEl.classList.remove('hidden');
    lobbyWrap.classList.add('hidden');
    stagePanel.classList.toggle('hidden', !openStages);
    if (openStages) renderStages();
    currentModal = null;
    window.scrollTo(0, 0);
  }

  function confirmExit() {
    if (phase === 'idle' || playEl.classList.contains('hidden')) return;
    currentModal = ArcadeUI.modal({
      icon: '🚪',
      title: '게임을 그만둘까요?',
      subtitle: mode === 'coop' ? '2인 연결이 끊어져요.' : '지금 나가면 이번 스테이지는 기록되지 않아요.',
      buttons: [
        { label: '▶ 계속 놀기', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; } },
        { label: '← 그만두기', variant: 'white', sfx: 'tap', onClick: function () { currentModal = null; clearTimers(); setTimeout(function () { exitToMenu(false); }, 60); } }
      ],
      dismissible: true
    });
  }

  /* ----------------------- 1인 플레이 ----------------------- */
  function startStage1P(idx) {
    if (!levelsReady) return;
    clearTimers(); closeCurrentModal(); cleanupSession();
    playBarEl.innerHTML = '';
    mode = '1p'; stageIdx = idx; stageIdx = Math.max(0, Math.min(levels.single.length - 1, idx));
    state = buildSingleState(stageIdx);
    history = [];
    phase = 'playing';
    coopLineEl.classList.add('hidden');
    showPlayScreen();
    setBoardVisible(true);
    hudStage.textContent = '스테이지 ' + (stageIdx + 1) + '/' + levels.single.length;
    buildBoard(state);
    updateHud(state);
  }

  function handleMove1P(dr, dc) {
    if (mode !== '1p' || phase !== 'playing' || !state) return;
    var snap = snapshotOf(state);
    var res = tryMove(state, 0, dr, dc);
    if (!res.moved) {
      ArcadeAudio.play('bump');
      shakeBoard();
      return;
    }
    history.push(snap);
    if (history.length > 400) history.shift();
    feedbackForMove(res);
    renderEntities(state, res, 0);
    renderCellsDynamic(state, res.latchedNow);
    updateHud(state);
    if (res.complete) finishStage1P();
  }

  function undo1P() {
    if (mode !== '1p' || phase !== 'playing' || !history.length) {
      ArcadeAudio.play('bump');
      return;
    }
    restoreSnapshot(state, history.pop());
    renderEntities(state, null, -1);
    renderCellsDynamic(state, false);
    updateHud(state);
    ArcadeAudio.play('tap');
  }

  function finishStage1P() {
    if (phase !== 'playing') return;
    phase = 'cleared';
    var stars = state.moves <= state.par + 2 ? 3 : (state.moves <= Math.ceil(state.par * 1.7) ? 2 : 1);
    ArcadeStorage.recordStars(GAME_ID, 's' + (stageIdx + 1), stars);
    ArcadeStorage.recordBest(GAME_ID, 'moves_s' + (stageIdx + 1), state.moves, true);
    ArcadeAudio.play('complete');
    ArcadeUI.confetti(stars === 3 ? 46 : 26);
    ArcadeUI.vibrate([45, 35, 70]);
    renderStages();
    var idx = stageIdx;
    var hasNext = idx < levels.single.length - 1;
    var html =
      '<div class="big-stars">' + ArcadeUI.starsHTML(stars, 3) + '</div>' +
      '<div class="result-line">이동 <b>' + state.moves + '번</b> · 기준 ' + state.par + '번</div>' +
      '<div class="result-line small">' + (stars === 3 ? '완벽해요! 🌟' : (stars === 2 ? '아주 잘했어요! ✨' : '해냈어요! 다음엔 더 적게 움직여 봐요!')) + '</div>';
    currentModal = ArcadeUI.modal({
      icon: '🎉',
      title: '스테이지 클리어!',
      subtitle: (idx + 1) + '단계 · ' + ArcadeUI.esc(state.name),
      html: html,
      buttons: [
        { label: hasNext ? '다음 스테이지 ▶' : '🗺 스테이지 목록', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { if (hasNext) startStage1P(idx + 1); else exitToMenu(true); }, 60); } },
        { label: '🔁 다시 도전', variant: 'blue', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { startStage1P(idx); }, 60); } },
        { label: '🗺 스테이지 목록', variant: 'white', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { exitToMenu(true); }, 60); } }
      ],
      dismissible: false
    });
  }

  /* ----------------------- 2인 협동 ----------------------- */
  function openLobby2P() {
    stagePanel.classList.add('hidden');
    lobbyWrap.classList.remove('hidden');
    if (lobbyCtl) { try { lobbyCtl.destroy(); } catch (e) {} }
    lobbyCtl = ArcadeMP.openLobby(lobbyBox, {
      gameId: GAME_ID,
      icon: '🤝',
      onStart: function (s) {
        if (s.roomMode === 'cheer') return openPartyFromLobby(s, 'cheer');
        if (s.getPlayers().length <= 2) return startCoopFromLobby(s);
        return openPartyFromLobby(s, 'party');
      },
      onCancel: function () { lobbyCtl = null; lobbyWrap.classList.add('hidden'); }
    });
  }

  /* ----------------------- v1.3.0: 3~6인 함께 풀기 / 💖 응원 모드 ----------------------- */
  function copyObj(o) { var r = {}; for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) r[k] = o[k]; return r; }
  var PARTY_STAGE_SEQ = [0, 1, 2];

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
      return { id: p.id, value: pct, text: pr.done ? '완성!' : Math.round(pct) + '%', sub: '누적 ' + tot + '점 · 라운드 ' + party.round + '/' + party.totalRounds };
    });
    rows.sort(function (a, b) { return (Number(b.value) || 0) - (Number(a.value) || 0); });
    if (lbCtl) lbCtl.update(rows);
  }

  function openPartyFromLobby(s, kind) {
    partyMode = kind;
    session = s; role = s.role; mode = 'party';
    party = { active: false, totalRounds: PARTY_STAGE_SEQ.length, round: 0, progress: {}, totals: {}, orderCounter: 0, roundActive: false, roundTimer: null };
    s.getPlayers().forEach(function (p) { party.totals[p.id] = 0; party.progress[p.id] = { pct: 0, taps: 0, done: false, order: 0 }; });
    phase = 'waiting'; state = null; history = []; coopStage = 0; stageIdx = 0;
    lobbyWrap.classList.add('hidden');
    showPlayScreen();
    playBarCtl = ArcadeMP.mountPlayBar(playBarEl, s, { onLeave: confirmExit });
    coopLineEl.classList.add('hidden');
    hudStage.textContent = '🌟 함께 1/' + PARTY_STAGE_SEQ.length;
    hudMoves.textContent = '이동 0';
    hudGoal.textContent = '상자 0/0';
    stageNameEl.textContent = role === 'host' ? '준비 중...' : '호스트가 스테이지를 준비 중...';
    pushTipEl.textContent = partyMode === 'cheer' ? '💖 각자 같은 스테이지를 풀어 우리 팀 별빛 게이지를 채워요!' : '🏁 각자 같은 스테이지를 풀어 누가 먼저 깨는지 겨루어요!';
    setBoardVisible(false);
    if (partyMode === 'cheer') {
      cheerKit = ArcadeMP.createCheerKit(s, {
        container: playBarEl,
        title: '📦 푸시푸시 응원 모드',
        panelTitle: '💖 우리 팀 별빛 게이지',
        goalLabel: '세 판의 퍼즐 진행률을 모두 함께 모아 100%를 채워요! 승패는 없어요',
        onFinish: function () { if (party) party.active = false; clearTimers(); },
        onRestart: function () { hostStartPartyMatch(); },
        onExit: function () { exitToMenu(false); }
      });
    } else {
      lbCtl = ArcadeMP.mountLeaderboard(playBarEl, s, { title: '🏆 실시간 순위 (진행률 레이스)' });
    }
    updatePartyUi();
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
      after(function tryStart() {
        if (!session || session.closed) return;
        if (levelsReady) hostStartPartyMatch();
        else after(tryStart, 250);
      }, 300);
    }
  }

  function hostStartPartyMatch() {
    if (!session || session.closed || role !== 'host' || !party || !levelsReady) return;
    clearTimers(); closeCurrentModal();
    var ps = session.getPlayers();
    party.totals = {};
    ps.forEach(function (p) { party.totals[p.id] = 0; });
    party.round = 0; party.active = true; party.roundActive = false;
    if (partyMode === 'cheer' && cheerKit) cheerKit.reset();
    session.send('ppp:start', { totalRounds: party.totalRounds, cheer: partyMode === 'cheer' });
    after(function () { if (party && party.active && session && !session.closed) hostStartPartyRound(false); }, 300);
  }

  function hostStartPartyRound(keepRound) {
    if (!session || session.closed || role !== 'host' || !party || !party.active) return;
    clearTimers(); closeCurrentModal();
    party.round = keepRound ? Math.max(1, party.round) : party.round + 1;
    var singleIdx = PARTY_STAGE_SEQ[Math.min(party.round - 1, PARTY_STAGE_SEQ.length - 1)];
    party.progress = {}; party.orderCounter = 0;
    session.getPlayers().forEach(function (p) { party.progress[p.id] = { pct: 0, taps: 0, done: false, order: 0 }; });
    party.roundActive = true;
    phase = 'playing';
    setBoardVisible(true);
    state = buildSingleState(singleIdx);
    state.isCoop = false;
    state.players[0].name = session.me.name;
    state.players[0].color = session.me.color;
    history = [];
    buildBoard(state);
    updateHud(state);
    updatePartyUi();
    session.send('ppp:round', { round: party.round, totalRounds: party.totalRounds, stage: singleIdx, cheer: partyMode === 'cheer' });
    ArcadeAudio.play('tick');
    if (party.roundTimer) clearTimeout(party.roundTimer);
    party.roundTimer = setTimeout(function () { if (party && party.roundActive) hostFinishPartyRound(); }, 60000);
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
    session.send('ppp:standings', { round: party.round, standings: st, totals: copyObj(party.totals) });
    updatePartyUi();
  }

  function hostSetProgress(id, pct, moves) {
    if (role !== 'host' || !party || !party.roundActive) return;
    var pr = party.progress[id];
    if (!pr) { pr = party.progress[id] = { pct: 0, taps: 0, done: false, order: 0 }; }
    if (pr.done) return;
    pct = Math.max(0, Math.min(100, Number(pct) || 0));
    pr.pct = Math.max(pr.pct, pct);
    pr.taps = Number(moves) || pr.taps;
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
    session.send('ppp:result', data);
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
    var myId = session ? session.me.id : 'host';
    var myRow = null;
    (data.rows || []).forEach(function (r) { if (r.id === myId) myRow = r; });
    phase = 'cleared';
    updatePartyUi();
    if (data.cheer) {
      ArcadeUI.toast(myRow && myRow.done ? '👏 완성했어요! 함께 만든 별빛!' : '💪 좋아요! 다음 스테이지도 함께!', 1600);
      if (myRow && myRow.done) { ArcadeAudio.play('complete'); ArcadeUI.confetti(26); }
    } else {
      var rank = myRow ? myRow.rank : null;
      if (rank === 1) {
        ArcadeAudio.play('star'); ArcadeAudio.play('win'); ArcadeUI.confetti(30); ArcadeUI.vibrate([45, 35, 70]);
        ArcadeUI.toast('🥇 1위! 가장 먼저 깼어요!', 1700);
      } else if (rank) {
        ArcadeAudio.play('tick');
        ArcadeUI.toast('👏 ' + rank + '위! +' + myRow.pts + '점', 1700);
      }
    }
    after(function () {
      if (!party) return;
      if (data.matchOver) showPartyFinal(data);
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
      buttons.push({ label: '🔁 다시 도전', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { hostStartPartyMatch(); }, 60); } });
    } else {
      buttons.push({ label: '🔁 다시 도전 요청', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; if (session) { session.send('ppp:rematch', {}); ArcadeUI.toast('다시 함께 도전하자고 요청했어요! 🤝'); } } });
    }
    buttons.push({ label: '🏠 게임 메뉴로', variant: 'white', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { exitToMenu(false); }, 60); } });
    currentModal = ArcadeUI.modal({
      icon: myRank === 1 ? '🏆' : '👏',
      title: myRank === 1 ? '푸시푸시 1위예요!' : myRank + '위! 잘했어요!',
      subtitle: '3판 점수 합산 · ' + ranking.length + '명 함께 풀기',
      html: html,
      buttons: buttons,
      dismissible: false
    });
    if (myRank === 1) { ArcadeAudio.play('win'); ArcadeUI.confetti(44); }
    else ArcadeAudio.play('connect');
  }

  function onPartyMessage(msg) {
    if (!session || session.closed || !party) return;
    var t = msg.type, data = msg.data || {};
    if (role === 'host') {
      if (t === 'ppp:progress') hostSetProgress(msg.from, data.pct, data.moves);
      else if (t === 'ppp:restart') { if (phase === 'playing' || phase === 'cleared') hostStartPartyRound(true); }
      else if (t === 'ppp:rematch') { if (partyMode === 'party' && !party.active) { closeCurrentModal(); hostStartPartyMatch(); } }
      return;
    }
    if (t === 'ppp:start') {
      clearTimers(); closeCurrentModal();
      party.round = 0; party.totals = {}; party.totalRounds = data.totalRounds || 3; party.active = true;
      party.progress = {};
      session.getPlayers().forEach(function (p) { party.totals[p.id] = 0; party.progress[p.id] = { pct: 0, taps: 0, done: false, order: 0 }; });
      updatePartyUi();
    } else if (t === 'ppp:round') {
      clearTimers(); closeCurrentModal();
      if (!levelsReady || !levels.single[data.stage]) {
        var iv = setInterval(function () { if (levelsReady && levels.single[data.stage]) { clearInterval(iv); onPartyMessage(msg); } }, 100);
        return;
      }
      party.round = data.round || 1;
      party.roundActive = true;
      party.progress = party.progress || {};
      session.getPlayers().forEach(function (p) { if (!party.progress[p.id]) party.progress[p.id] = { pct: 0, taps: 0, done: false, order: 0 }; else { party.progress[p.id].pct = 0; party.progress[p.id].done = false; party.progress[p.id].taps = 0; } });
      phase = 'playing';
      setBoardVisible(true);
      state = buildSingleState(data.stage);
      state.isCoop = false;
      state.players[0].name = session.me.name;
      state.players[0].color = session.me.color;
      history = [];
      buildBoard(state);
      updateHud(state);
      updatePartyUi();
      ArcadeAudio.play('tick');
    } else if (t === 'ppp:standings') {
      if (data.totals) party.totals = data.totals;
      (data.standings || []).forEach(function (st) {
        if (!party.progress[st.id]) party.progress[st.id] = { pct: 0, taps: 0, done: false, order: 0 };
        party.progress[st.id].pct = st.pct; party.progress[st.id].done = !!st.done; party.progress[st.id].taps = st.taps; party.progress[st.id].order = st.order;
      });
      updatePartyUi();
    } else if (t === 'ppp:result') {
      party.roundActive = false;
      applyPartyResult(data);
    }
  }

  function handleMoveParty(dr, dc) {
    if (mode !== 'party' || phase !== 'playing' || !state || !party || !party.roundActive) return;
    var mine = party.progress[session.me.id];
    if (mine && mine.done) return;
    var snap = snapshotOf(state);
    var res = tryMove(state, 0, dr, dc);
    if (!res.moved) {
      ArcadeAudio.play('bump');
      shakeBoard();
      return;
    }
    history.push(snap);
    if (history.length > 400) history.shift();
    feedbackForMove(res);
    renderEntities(state, res, 0);
    renderCellsDynamic(state, res.latchedNow);
    updateHud(state);
    var goalOn = 0;
    for (var i = 0; i < state.boxes.length; i++) if (state.goals[keyOf(state.boxes[i].r, state.boxes[i].c)]) goalOn++;
    var pct = res.complete ? 100 : Math.min(95, Math.round(goalOn / Math.max(1, state.boxes.length) * 95));
    if (!res.complete && pct < 5) pct = 5;
    reportPartyProgress(pct, state.moves);
    if (res.complete) {
      ArcadeAudio.play('complete');
      ArcadeUI.confetti(26);
      ArcadeUI.vibrate([45, 35, 70]);
    }
  }

  function reportPartyProgress(pct, moves) {
    if (!party || !party.roundActive) return;
    var myId = session.me.id;
    if (role === 'host') {
      hostSetProgress('host', pct, moves);
    } else {
      var pr = party.progress[myId] || { pct: 0, done: false };
      if (pr.done) return;
      pr.pct = Math.max(pr.pct || 0, pct); pr.taps = moves; if (pct >= 100) pr.done = true;
      updatePartyUi();
      session.send('ppp:progress', { pct: pct, moves: moves });
    }
  }

  function startCoopFromLobby(s) {
    session = s; role = s.role; mode = 'coop'; coopStage = 0; phase = 'waiting'; history = [];
    if (role === 'host') {
      coopPlayers.host = { name: s.me.name, color: s.me.color };
      coopPlayers.guest = s.peerInfo ? { name: s.peerInfo.name, color: s.peerInfo.color } : { name: '친구', color: '#4f9dff' };
    } else {
      coopPlayers.guest = { name: s.me.name, color: s.me.color };
      coopPlayers.host = s.peerInfo ? { name: s.peerInfo.name, color: s.peerInfo.color } : { name: '친구', color: '#ff6fa8' };
    }
    lobbyWrap.classList.add('hidden');
    showPlayScreen();
    playBarCtl = ArcadeMP.mountPlayBar(playBarEl, s, { onLeave: confirmExit });
    coopLineEl.classList.remove('hidden');
    hudStage.textContent = '협동 1/' + (levels.coop.length || 5);
    hudMoves.textContent = '이동 0';
    hudGoal.textContent = '상자 0/0';
    hudSwitches.innerHTML = '별 스위치 <span class="sw">⭐</span> <span class="sw">⭐</span>';
    hudGate.textContent = '🔒 별문 닫힘';
    stageNameEl.textContent = role === 'host' ? '준비 중...' : '호스트가 스테이지를 준비 중...';
    pushTipEl.textContent = '💡 두 별 스위치를 동시에 밟으면 별문이 열려요!';
    setBoardVisible(false);

    s.on('message', onCoopMessage);
    s.on('peer', function (d) {
      if (!d || !d.peer) return;
      if (role === 'host') coopPlayers.guest = { name: d.peer.name, color: d.peer.color };
      else coopPlayers.host = { name: d.peer.name, color: d.peer.color };
    });
    s.on('peerBye', function (d) {
      clearTimers();
      if (playEl.classList.contains('hidden')) return;
      phase = 'over';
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
      if (phase === 'idle' || phase === 'over') return;
      ArcadeUI.toast('연결이 잠시 끊겼어요. 다시 연결하는 중...', 2000);
    });
    s.on('peerJoin', function (d) {
      if (!d || !d.reconnected || phase === 'over') return;
      ArcadeUI.toast('다시 연결됐어요! 🎉', 1600);
      if (role === 'host' && state) {
        if (phase === 'cleared') {
          s.send('pp:load', { stage: coopStage, state: serializeState(state) });
          s.send('pp:clear', { stage: coopStage, moves: state.moves, par: state.par, stars: lastClearStars, hasNext: coopStage < levels.coop.length - 1 });
        } else {
          s.send('pp:load', { stage: coopStage, state: serializeState(state) });
        }
      }
    });
    s.on('error', function (e) { if (!playEl.classList.contains('hidden')) ArcadeUI.toast(ArcadeMP.errorMessageFor(e)); });

    if (role === 'host') {
      if (levelsReady) after(function () { if (session && role === 'host') hostLoadCoopStage(0); }, 260);
      // levels.json 로드가 끝나면 loadLevels() 콜백에서 hostLoadCoopStage(0)를 시작한다.
    }
  }

  var lastClearStars = 0;

  function hostLoadCoopStage(idx) {
    if (!session || session.closed || role !== 'host' || !levelsReady) return;
    clearTimers(); closeCurrentModal();
    coopStage = Math.max(0, Math.min(levels.coop.length - 1, idx));
    state = buildCoopState(coopStage);
    history = [];
    phase = 'playing';
    setBoardVisible(true);
    buildBoard(state);
    updateHud(state);
    session.send('pp:load', { stage: coopStage, state: serializeState(state) });
    ArcadeAudio.play('tick');
  }

  function handleMoveCoopHost(dr, dc) {
    if (mode !== 'coop' || role !== 'host' || phase !== 'playing' || !state || !session || session.closed || !session.peerOnline) return;
    var snap = snapshotOf(state);
    var res = tryMove(state, 0, dr, dc);
    if (!res.moved) {
      ArcadeAudio.play('bump');
      shakeBoard();
      return;
    }
    history.push(snap);
    if (history.length > 500) history.shift();
    session.send('pp:sync', { state: serializeState(state) });
    feedbackForMove(res);
    renderEntities(state, res, 0);
    renderCellsDynamic(state, res.latchedNow);
    updateHud(state);
    if (res.complete) hostStageClear();
  }

  function canMovePreview(st, idx, dr, dc) {
    var clone = {
      rows: st.rows, cols: st.cols, walls: st.walls, goals: st.goals, gates: st.gates,
      switches: st.switches, exits: st.exits, latched: st.latched, moves: 0,
      boxes: st.boxes.map(function (b) { return { r: b.r, c: b.c }; }),
      players: st.players.map(function (p) { return { r: p.r, c: p.c }; }),
      isCoop: st.isCoop
    };
    return tryMove(clone, idx, dr, dc).moved;
  }

  function handleMoveCoopGuest(dr, dc) {
    if (mode !== 'coop' || role !== 'guest' || phase !== 'playing' || !state || !session || session.closed || !session.peerOnline) return;
    if (!canMovePreview(state, 1, dr, dc)) {
      ArcadeAudio.play('bump');
      shakeBoard();
      return;
    }
    session.send('pp:move', { dr: dr, dc: dc });
  }

  function hostUndoCoop() {
    if (role !== 'host' || phase !== 'playing' || !history.length) { ArcadeAudio.play('bump'); return; }
    restoreSnapshot(state, history.pop());
    session.send('pp:sync', { state: serializeState(state), undo: true });
    renderEntities(state, null, -1);
    renderCellsDynamic(state, false);
    updateHud(state);
    ArcadeAudio.play('tap');
  }

  function hostStageClear() {
    if (phase !== 'playing') return;
    phase = 'cleared';
    var stars = state.moves <= state.par + 2 ? 3 : (state.moves <= Math.round(state.par * 1.6) ? 2 : 1);
    lastClearStars = stars;
    ArcadeStorage.recordStars(GAME_ID, 'c' + (coopStage + 1), stars);
    ArcadeStorage.recordBest(GAME_ID, 'moves_c' + (coopStage + 1), state.moves, true);
    var hasNext = coopStage < levels.coop.length - 1;
    session.send('pp:clear', { stage: coopStage, moves: state.moves, par: state.par, stars: stars, hasNext: hasNext });
    ArcadeAudio.play('complete');
    ArcadeUI.confetti(44);
    ArcadeUI.vibrate([45, 35, 70]);
    var idx = coopStage;
    var html =
      '<div class="big-stars">' + ArcadeUI.starsHTML(stars, 3) + '</div>' +
      '<div class="result-line">함께 <b>' + state.moves + '번</b> 움직였어요!</div>' +
      '<div class="result-line small">기준 ' + state.par + '번 · ' + (stars === 3 ? '완벽한 호흡! 🤝' : '최고의 팀워크! ✨') + '</div>';
    currentModal = ArcadeUI.modal({
      icon: '🎉',
      title: '협동 클리어!',
      subtitle: '협동 ' + (idx + 1) + '/' + levels.coop.length + ' · ' + ArcadeUI.esc(state.name),
      html: html,
      buttons: [
        { label: hasNext ? '다음 스테이지 ▶' : '🌟 처음부터 다시', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { hostLoadCoopStage(hasNext ? idx + 1 : 0); }, 60); } },
        { label: '🔁 다시 도전', variant: 'blue', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { hostLoadCoopStage(idx); }, 60); } },
        { label: '🏠 게임 메뉴로', variant: 'white', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { exitToMenu(false); }, 60); } }
      ],
      dismissible: false
    });
  }

  function showGuestClear(data) {
    phase = 'cleared';
    if (state) { state.moves = data.moves; updateHud(state); }
    ArcadeAudio.play('complete');
    ArcadeUI.confetti(data.stars === 3 ? 44 : 26);
    ArcadeUI.vibrate([45, 35, 70]);
    var html =
      '<div class="big-stars">' + ArcadeUI.starsHTML(data.stars || 1, 3) + '</div>' +
      '<div class="result-line">함께 <b>' + data.moves + '번</b> 움직였어요!</div>' +
      '<div class="result-line small">호스트가 다음 스테이지로 넘어가면 자동으로 시작돼요!</div>';
    currentModal = ArcadeUI.modal({
      icon: '🎉',
      title: '협동 클리어!',
      subtitle: '협동 ' + ((data.stage || 0) + 1) + '/' + levels.coop.length + (state ? ' · ' + ArcadeUI.esc(state.name) : ''),
      html: html,
      buttons: [
        { label: '🙌 확인', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; } },
        { label: '🏠 게임 메뉴로', variant: 'white', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { exitToMenu(false); }, 60); } }
      ],
      dismissible: false
    });
  }

  function onCoopMessage(msg) {
    if (!session || session.closed) return;
    var type = msg.type;
    var data = msg.data || {};
    if (role === 'host') {
      if (type === 'pp:move') {
        if (phase !== 'playing' || !state) return;
        var snap = snapshotOf(state);
        var res = tryMove(state, 1, Number(data.dr) || 0, Number(data.dc) || 0);
        if (!res.moved) {
          session.send('pp:bump', {});
          return;
        }
        history.push(snap);
        if (history.length > 500) history.shift();
        session.send('pp:sync', { state: serializeState(state) });
        feedbackForMove(res);
        renderEntities(state, res, 1);
        renderCellsDynamic(state, res.latchedNow);
        updateHud(state);
        if (res.complete) hostStageClear();
      } else if (type === 'pp:undo') {
        hostUndoCoop();
      } else if (type === 'pp:restart') {
        if (phase === 'playing' || phase === 'cleared') hostLoadCoopStage(coopStage);
      }
      return;
    }
    // 게스트
    if (type === 'pp:load') {
      if (!levelsReady || !levels.coop[data.stage]) {
        var retryLoad = setInterval(function () {
          if (levelsReady && levels.coop[data.stage]) { clearInterval(retryLoad); onCoopMessage(msg); }
        }, 100);
        return;
      }
      clearTimers(); closeCurrentModal();
      coopStage = data.stage;
      state = buildCoopState(coopStage);
      applySync(state, data.state);
      history = [];
      phase = isComplete(state) ? 'cleared' : 'playing';
      setBoardVisible(true);
      buildBoard(state);
      updateHud(state);
      ArcadeAudio.play('tick');
    } else if (type === 'pp:sync') {
      if (!state) return;
      var prevSig = boxSig(state);
      var prevMoves = state.moves;
      var prevLatched = state.latched;
      applySync(state, data.state);
      var latchedNow = !prevLatched && state.latched;
      renderEntities(state, null, -1);
      renderCellsDynamic(state, latchedNow);
      updateHud(state);
      phase = isComplete(state) ? 'cleared' : 'playing';
      if (latchedNow) {
        ArcadeAudio.play('connect');
        ArcadeUI.toast('별문이 열렸어요! ✨', 1500);
        ArcadeUI.confetti(18);
        ArcadeUI.vibrate([35, 30, 50]);
      } else if (boxSig(state) !== prevSig) {
        ArcadeAudio.play('push');
      } else if (state.moves !== prevMoves) {
        ArcadeAudio.play('tap');
      } else if (data.undo) {
        ArcadeAudio.play('tap');
      }
    } else if (type === 'pp:bump') {
      ArcadeAudio.play('bump');
      shakeBoard();
    } else if (type === 'pp:clear') {
      if (data.stage !== coopStage) coopStage = data.stage;
      showGuestClear(data);
    }
  }

  /* ----------------------- 입력 ----------------------- */
  function handleInput(dr, dc) {
    if (mode === '1p') handleMove1P(dr, dc);
    else if (mode === 'party') handleMoveParty(dr, dc);
    else if (role === 'host') handleMoveCoopHost(dr, dc);
    else handleMoveCoopGuest(dr, dc);
  }

  function onUndo() {
    if (mode === '1p' || mode === 'party') undo1P();
    else if (role === 'host') hostUndoCoop();
    else if (phase === 'playing' && session && session.peerOnline) session.send('pp:undo', {});
  }

  function onRestart() {
    if (mode === '1p') {
      if (!levelsReady) return;
      startStage1P(stageIdx);
    } else if (mode === 'party') {
      if (role === 'host') hostStartPartyRound(true);
      else if (session) { session.send('ppp:restart', {}); ArcadeUI.toast('다시 시작을 요청했어요!', 1300); }
    } else if (role === 'host') {
      hostLoadCoopStage(coopStage);
    } else if (session && session.peerOnline) {
      session.send('pp:restart', {});
    }
  }

  function bindSwipe() {
    var sx = 0, sy = 0, swiping = false;
    boardWrap.addEventListener('pointerdown', function (e) {
      if (phase !== 'playing') return;
      swiping = true; sx = e.clientX; sy = e.clientY;
    });
    boardWrap.addEventListener('pointerup', function (e) {
      if (!swiping) return;
      swiping = false;
      var dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
      if (Math.abs(dx) > Math.abs(dy)) handleInput(0, dx > 0 ? 1 : -1);
      else handleInput(dy > 0 ? 1 : -1, 0);
    });
    boardWrap.addEventListener('pointercancel', function () { swiping = false; });
  }

  function init() {
    menuEl = $('menu'); playEl = $('play');
    stagePanel = $('stagePanel'); stageGrid = $('stageGrid');
    lobbyWrap = $('lobbyWrap'); lobbyBox = $('lobbyBox'); playBarEl = $('playBar');
    boardWrap = $('boardWrap'); boardEl = $('board'); cellsEl = $('cells'); entitiesEl = $('entities');
    stageNameEl = $('stageName'); pushTipEl = $('pushTip'); coopLineEl = $('coopLine');
    hudStage = $('hudStage'); hudMoves = $('hudMoves'); hudGoal = $('hudGoal');
    hudSwitches = $('hudSwitches'); hudGate = $('hudGate');
    backLink = $('backLink'); btnStageBack = $('btnStageBack');
    btnUndo = $('btnUndo'); btnRestart = $('btnRestart'); btnQuit = $('btnQuit');

    loadLevels();

    $('btn1p').addEventListener('click', function () {
      if (lobbyCtl) { try { lobbyCtl.destroy(); } catch (e) {} lobbyCtl = null; }
      lobbyWrap.classList.add('hidden');
      stagePanel.classList.remove('hidden');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      renderStages();
    });
    btnStageBack.addEventListener('click', function () { stagePanel.classList.add('hidden'); window.scrollTo({ top: 0, behavior: 'smooth' }); });
    $('btn2p').addEventListener('click', openLobby2P);

    stageGrid.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.stage-btn') : null;
      if (!b) return;
      startStage1P(Number(b.getAttribute('data-idx')) || 0);
    });

    document.querySelectorAll('.dpad-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var d = DIRS[btn.getAttribute('data-dir')];
        if (!d) return;
        if (phase === 'playing') handleInput(d[0], d[1]);
      });
    });

    btnUndo.addEventListener('click', onUndo);
    btnRestart.addEventListener('click', onRestart);
    btnQuit.addEventListener('click', confirmExit);

    bindSwipe();

    document.addEventListener('keydown', function (e) {
      if (playEl.classList.contains('hidden')) return;
      var map = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1], w: [-1, 0], s: [1, 0], a: [0, -1], d: [0, 1], W: [-1, 0], S: [1, 0], A: [0, -1], D: [0, 1] };
      var mv = map[e.key];
      if (!mv) return;
      if (document.activeElement && document.activeElement.tagName === 'INPUT') return;
      e.preventDefault();
      if (phase === 'playing') handleInput(mv[0], mv[1]);
    });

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

  window.__ppDebug = {
    isReady: function () { return levelsReady; },
    getState: function () {
      return {
        mode: mode, role: role, phase: phase, stageIdx: stageIdx, coopStage: coopStage,
        moves: state ? state.moves : 0, latched: state ? !!state.latched : false,
        boxes: state ? state.boxes.map(function (b) { return { r: b.r, c: b.c }; }) : [],
        players: state ? state.players.map(function (p) { return { r: p.r, c: p.c, name: p.name }; }) : [],
        rows: state ? state.rows : 0, cols: state ? state.cols : 0, complete: state ? isComplete(state) : false,
        partyMode: partyMode, partyActive: party ? !!party.active : false, partyRound: party ? party.round : 0,
        partyProgress: party ? (function () { var o = {}; Object.keys(party.progress).forEach(function (k) { o[k] = party.progress[k].pct; }); return o; })() : {},
        partyTotals: party ? copyObj(party.totals) : {}, gauge: cheerKit ? cheerKit.getGauge() : null,
        playerCount: session ? session.getPlayers().length : 0
      };
    },
    _test: { tryMove: tryMove, buildSingleState: buildSingleState, buildCoopState: buildCoopState },
    reportNow: function (pct, moves) { if (mode === 'party') { reportPartyProgress(pct, moves || 1); return true; } return false; }
  };
})();
