/* 🍬 냠냠 별사탕 뒤집기 — 1인 기억력 퍼즐 8단계 + 2인 실시간 턴제 점수 대결 */
(function () {
  'use strict';

  var GAME_ID = 'candy-flip';
  var $ = function (id) { return document.getElementById(id); };

  var SYMBOLS = ['🍓', '🍬', '🍭', '🧁', '⭐', '🌈', '🍩', '🍪', '🍒', '🍫'];
  var STAGES = [
    { name: '첫 별사탕', rows: 4, cols: 2, pairs: 4, peek: 2400 },
    { name: '반짝반짝', rows: 4, cols: 2, pairs: 4, peek: 1300 },
    { name: '사탕 상자', rows: 4, cols: 3, pairs: 6, peek: 2100 },
    { name: '빠른 눈', rows: 4, cols: 3, pairs: 6, peek: 1100 },
    { name: '별사탕 광장', rows: 4, cols: 4, pairs: 8, peek: 1900 },
    { name: '집중 집중', rows: 4, cols: 4, pairs: 8, peek: 1000 },
    { name: '사탕 가득', rows: 4, cols: 5, pairs: 10, peek: 1700 },
    { name: '별사탕 대장', rows: 4, cols: 5, pairs: 10, peek: 850 }
  ];
  var BATTLE_PAIRS = 8;

  var menuEl, playEl, stagePanel, stageGrid, lobbyWrap, lobbyBox, playBarEl;
  var soloHud, battleHud, hudStage, hudPairs, hudMiss, hudTime;
  var battleMeCard, battleOppCard, battleMeName, battleOppName, battleMeScore, battleOppScore, battleTurn;
  var boardEl, candyTipEl, btnReset, btnQuit, backLink, btnStageBack;

  var mode = '1p'; // 1p | battle
  var phase = 'idle'; // idle | preview | playing | cleared | over
  var stageIdx = 0;
  var timers = [];
  var cardEls = [];

  // 1P state
  var soloDeck = [];
  var soloMatched = [];
  var soloFlipped = [];
  var soloLock = false;
  var soloPreviewing = false;
  var soloMisses = 0;
  var soloPairs = 0;
  var soloStartTime = 0;
  var soloElapsed = 0;
  var soloTimer = null;

  // 2P state
  var session = null;
  var role = 'host';
  var lobbyCtl = null;
  var playBarCtl = null;
  var currentModal = null;
  var players = { me: { name: '아이1', color: '#ff6fa8' }, opp: { name: '아이2', color: '#4f9dff' } };
  var cfState = null;
  var battlePhase = 'waiting'; // waiting | playing | done | paused | over
  var battleFirst = 'host';
  var battleResultShown = false;
  // v1.3.0: 3~6인 파티 / 💖 응원 모드
  var partyMode = null; // null | 'party' | 'cheer'
  var party = null;
  var pf = null; // 파티용 공유 카드 상태
  var lbCtl = null;
  var cheerKit = null;
  var partyResultTimer = null;

  function after(fn, ms) {
    var id = setTimeout(function () {
      var i = timers.indexOf(id); if (i >= 0) timers.splice(i, 1);
      fn();
    }, ms);
    timers.push(id); return id;
  }
  function clearTimers() {
    for (var i = 0; i < timers.length; i++) clearTimeout(timers[i]);
    timers = [];
    clearSoloTimer();
  }
  function clearSoloTimer() {
    if (soloTimer) { clearInterval(soloTimer); soloTimer = null; }
  }
  function closeCurrentModal() { if (currentModal) { try { currentModal.close(); } catch (e) {} currentModal = null; } }
  function fmtTime(sec) {
    sec = Math.max(0, sec || 0);
    var m = Math.floor(sec / 60), s = Math.floor(sec % 60);
    return m + ':' + (s < 10 ? '0' : '') + s;
  }
  function shuffle(arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }
  function colorClass(color) {
    if (!color) return 'pink';
    var c = String(color).toLowerCase();
    if (c.indexOf('4f9dff') >= 0 || c.indexOf('59a8') >= 0 || c.indexOf('blue') >= 0) return 'blue';
    return 'pink';
  }

  /* ----------------------- 메뉴/화면 ----------------------- */
  function renderStages() {
    var html = '';
    for (var i = 0; i < STAGES.length; i++) {
      var st = STAGES[i];
      var stars = ArcadeStorage.getStars(GAME_ID, 's' + (i + 1));
      var bestTime = ArcadeStorage.getBest(GAME_ID, 'time_s' + (i + 1), null);
      html +=
        '<button type="button" class="candy-stage-btn" data-idx="' + i + '" data-sfx="tap">' +
          '<span class="st-top"><span class="st-num">' + (i + 1) + '단계</span><span class="st-stars">' + ArcadeUI.starsHTML(stars, 3) + '</span></span>' +
          '<span class="st-name">' + ArcadeUI.esc(st.name) + '</span>' +
          '<span class="st-sub">' + st.rows + '×' + st.cols + ' · ' + (bestTime !== null ? '최고 ' + fmtTime(bestTime / 1000) : '사탕 ' + (st.pairs * 2) + '장') + '</span>' +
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
    phase = 'idle'; battlePhase = 'waiting';
    party = null; partyMode = null; pf = null; cfState = null;
    cleanupSession();
    playBarEl.innerHTML = '';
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
      subtitle: mode === 'battle' ? '2인 대결 연결이 끊어져요.' : '지금 나가면 이번 스테이지는 기록되지 않아요.',
      buttons: [
        { label: '▶ 계속 놀기', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; } },
        { label: '← 그만두기', variant: 'white', sfx: 'tap', onClick: function () { currentModal = null; clearTimers(); setTimeout(function () { exitToMenu(false); }, 60); } }
      ],
      dismissible: true
    });
  }

  /* ----------------------- 카드 렌더 ----------------------- */
  function buildCards(deck, cols) {
    boardEl.style.setProperty('--cols', cols);
    var html = '';
    for (var i = 0; i < deck.length; i++) {
      html += '<button type="button" class="card" data-idx="' + i + '" aria-label="' + (i + 1) + '번 카드">' +
        '<div class="card-inner">' +
          '<div class="card-face card-back"></div>' +
          '<div class="card-face card-front"><span>' + deck[i] + '</span></div>' +
        '</div>' +
      '</button>';
    }
    boardEl.innerHTML = html;
    cardEls = Array.prototype.slice.call(boardEl.querySelectorAll('.card'));
  }

  function setCardClass(idx, up, matched, sym) {
    var el = cardEls[idx];
    if (!el) return;
    el.classList.toggle('up', !!up);
    el.classList.toggle('matched', !!matched);
    el.setAttribute('aria-label', (idx + 1) + '번 카드' + (matched ? ' (짝 맞춤)' : '') + (up && sym ? ', ' + sym : ''));
  }

  function updateSoloCards() {
    for (var i = 0; i < soloDeck.length; i++) {
      var up = soloPreviewing || soloMatched[i] || soloFlipped.indexOf(i) >= 0;
      setCardClass(i, up, soloMatched[i], soloDeck[i]);
    }
    boardEl.classList.toggle('previewing', soloPreviewing);
    boardEl.classList.remove('waiting-turn');
  }

  function updateBattleCards() {
    if (!cfState) return;
    for (var i = 0; i < cfState.deck.length; i++) {
      var up = cfState.matched[i] || cfState.flipped.indexOf(i) >= 0;
      setCardClass(i, up, cfState.matched[i], cfState.deck[i]);
    }
    var myTurn = cfState.turn === role;
    boardEl.classList.toggle('waiting-turn', !myTurn);
    boardEl.classList.remove('previewing');
  }

  /* ----------------------- 1인 플레이 ----------------------- */
  function updateSoloHud() {
    if (mode !== '1p') return;
    var found = 0;
    for (var i = 0; i < soloMatched.length; i++) if (soloMatched[i]) found++;
    found = Math.floor(found / 2);
    hudStage.textContent = '스테이지 ' + (stageIdx + 1) + '/' + STAGES.length + ' · ' + STAGES[stageIdx].name;
    hudPairs.textContent = '찾은 짝 ' + found + '/' + soloPairs;
    hudMiss.textContent = '실수 ' + soloMisses;
  }
  function updateSoloTime() {
    soloElapsed = performance.now() - soloStartTime;
    hudTime.textContent = '⏱ ' + fmtTime(soloElapsed / 1000);
  }
  function startSoloTimer() {
    clearSoloTimer();
    soloStartTime = performance.now();
    soloElapsed = 0;
    hudTime.textContent = '⏱ 0:00';
    soloTimer = setInterval(updateSoloTime, 250);
  }

  function startStage1P(idx) {
    clearTimers(); closeCurrentModal(); cleanupSession();
    playBarEl.innerHTML = '';
    mode = '1p'; phase = 'preview';
    stageIdx = Math.max(0, Math.min(STAGES.length - 1, idx));
    var st = STAGES[stageIdx];
    soloPairs = st.pairs;
    soloMisses = 0;
    soloFlipped = [];
    soloLock = false;
    soloPreviewing = true;
    soloElapsed = 0;
    soloDeck = [];
    for (var i = 0; i < st.pairs; i++) { soloDeck.push(SYMBOLS[i % SYMBOLS.length]); soloDeck.push(SYMBOLS[i % SYMBOLS.length]); }
    shuffle(soloDeck);
    soloMatched = new Array(soloDeck.length).fill(false);

    soloHud.classList.remove('hidden');
    battleHud.classList.add('hidden');
    btnReset.classList.remove('hidden');
    showPlayScreen();
    buildCards(soloDeck, st.cols);
    updateSoloCards();
    updateSoloHud();
    hudTime.textContent = '⏱ 0:00';
    candyTipEl.className = 'candy-tip preview';
    candyTipEl.textContent = '👀 사탕을 잘 외워 두세요! ' + Math.round(st.peek / 100) / 10 + '초 뒤에 뒤집혀요!';

    after(function () {
      if (mode !== '1p' || phase !== 'preview') return;
      soloPreviewing = false;
      updateSoloCards();
      phase = 'playing';
      candyTipEl.className = 'candy-tip';
      candyTipEl.textContent = '💡 같은 사탕 두 장을 찾아 톡톡!';
      startSoloTimer();
      ArcadeAudio.play('tick');
    }, st.peek);
  }

  function onCardClickSolo(idx) {
    if (mode !== '1p' || phase !== 'playing' || soloLock || soloPreviewing) return;
    if (idx < 0 || idx >= soloDeck.length) return;
    if (soloMatched[idx] || soloFlipped.indexOf(idx) >= 0) return;
    soloFlipped.push(idx);
    setCardClass(idx, true, false, soloDeck[idx]);
    ArcadeAudio.play('flip');
    ArcadeUI.vibrate(12);
    if (soloFlipped.length < 2) return;
    soloLock = true;
    var a = soloFlipped[0], b = soloFlipped[1];
    if (soloDeck[a] === soloDeck[b]) {
      soloMatched[a] = true;
      soloMatched[b] = true;
      soloFlipped = [];
      updateSoloCards();
      updateSoloHud();
      ArcadeAudio.play('match');
      ArcadeUI.vibrate([18, 20, 28]);
      if (soloMatched.every(Boolean)) {
        after(function () { if (phase === 'playing') finishStage1P(); }, 480);
      } else {
        after(function () { soloLock = false; }, 260);
      }
    } else {
      soloMisses++;
      updateSoloHud();
      ArcadeAudio.play('miss');
      after(function () {
        if (mode !== '1p' || phase !== 'playing') return;
        soloFlipped = [];
        soloLock = false;
        updateSoloCards();
      }, 820);
    }
  }

  function finishStage1P() {
    if (phase !== 'playing' && phase !== 'cleared') return;
    if (phase === 'cleared') return;
    phase = 'cleared';
    clearSoloTimer();
    updateSoloTime();
    var st = STAGES[stageIdx];
    var stars = soloMisses <= Math.ceil(soloPairs * 0.75) ? 3 : (soloMisses <= Math.ceil(soloPairs * 1.75) ? 2 : 1);
    ArcadeStorage.recordStars(GAME_ID, 's' + (stageIdx + 1), stars);
    ArcadeStorage.recordBest(GAME_ID, 'time_s' + (stageIdx + 1), Math.round(soloElapsed), true);
    ArcadeStorage.recordBest(GAME_ID, 'miss_s' + (stageIdx + 1), soloMisses, true);
    ArcadeAudio.play('win');
    ArcadeUI.confetti(stars === 3 ? 46 : 26);
    ArcadeUI.vibrate([45, 35, 70]);
    renderStages();
    var idx = stageIdx;
    var hasNext = idx < STAGES.length - 1;
    var html =
      '<div class="big-stars">' + ArcadeUI.starsHTML(stars, 3) + '</div>' +
      '<div class="result-line">실수 <b>' + soloMisses + '번</b> · ⏱ ' + fmtTime(soloElapsed / 1000) + '</div>' +
      '<div class="result-line small">' + (stars === 3 ? '완벽한 기억력! 냠냠! 🍬' : (stars === 2 ? '냠냠 잘했어요! ✨' : '모두 찾았어요! 다음엔 실수를 줄여 봐요!')) + '</div>';
    currentModal = ArcadeUI.modal({
      icon: '🍬',
      title: '별사탕 냠냠 성공!',
      subtitle: (idx + 1) + '단계 · ' + ArcadeUI.esc(st.name) + ' (' + st.rows + '×' + st.cols + ')',
      html: html,
      buttons: [
        { label: hasNext ? '다음 스테이지 ▶' : '🗺 스테이지 목록', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { if (hasNext) startStage1P(idx + 1); else exitToMenu(true); }, 60); } },
        { label: '🔁 다시 도전', variant: 'blue', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { startStage1P(idx); }, 60); } },
        { label: '🗺 스테이지 목록', variant: 'white', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { exitToMenu(true); }, 60); } }
      ],
      dismissible: false
    });
  }

  /* ----------------------- v1.3.0: 3~6인 파티 / 💖 응원 모드 ----------------------- */
  function copyObj(o) { var r = {}; for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) r[k] = o[k]; return r; }

  function copyPf() {
    if (!pf) return null;
    return {
      deck: pf.deck.slice(), matched: pf.matched.slice(), flipped: pf.flipped.slice(),
      turn: pf.turn, order: pf.order.slice(), score: copyObj(pf.score),
      locked: !!pf.locked, done: !!pf.done, ranking: pf.ranking ? pf.ranking.slice() : null, winnerId: pf.winnerId || null
    };
  }

  function pfOnlineIds() {
    var ps = session.getPlayers();
    var out = [];
    for (var i = 0; i < pf.order.length; i++) {
      for (var j = 0; j < ps.length; j++) if (ps[j].id === pf.order[i]) { out.push(pf.order[i]); break; }
    }
    return out.length ? out : pf.order.slice();
  }

  function nextPartyTurn(who) {
    var ids = pfOnlineIds();
    var i = ids.indexOf(who);
    if (i < 0) return ids[0];
    return ids[(i + 1) % ids.length];
  }

  function buildPartyRanking() {
    var ps = session.getPlayers();
    var arr = ps.map(function (p) { return { id: p.id, name: p.name, color: p.color, avatar: p.avatar, score: Number(pf.score[p.id]) || 0 }; });
    arr.sort(function (a, b) { return b.score - a.score; });
    arr.forEach(function (r, i) { r.rank = i + 1; });
    return arr;
  }

  function pfMatchedPairs() {
    if (!pf) return 0;
    var n = 0;
    for (var i = 0; i < pf.matched.length; i++) if (pf.matched[i]) n++;
    return Math.floor(n / 2);
  }

  function updatePartyCards() {
    if (!pf) return;
    for (var i = 0; i < pf.deck.length; i++) {
      var up = pf.matched[i] || pf.flipped.indexOf(i) >= 0;
      setCardClass(i, up, pf.matched[i], pf.deck[i]);
    }
    var myTurn = session && pf.turn === session.me.id;
    boardEl.classList.toggle('waiting-turn', !myTurn && !pf.done);
    boardEl.classList.remove('previewing');
  }

  function updatePartyHud() {
    if (!pf) return;
    var myId = session ? session.me.id : 'host';
    var ps = session ? session.getPlayers() : [];
    var turnP = null;
    ps.forEach(function (p) { if (p.id === pf.turn) turnP = p; });
    if (pf.done) {
      battleTurn.textContent = '🎉 모든 짝을 찾았어요!';
      battleTurn.classList.remove('my-turn', 'opp-turn');
    } else if (pf.turn === myId) {
      battleTurn.textContent = '👉 내 차례! 카드 두 장을 골라요!';
      battleTurn.classList.add('my-turn');
      battleTurn.classList.remove('opp-turn');
    } else {
      battleTurn.textContent = '⏳ ' + (turnP ? turnP.name : '친구') + ' 차례를 기다려요...';
      battleTurn.classList.remove('my-turn');
      battleTurn.classList.add('opp-turn');
    }
    if (partyMode === 'cheer') return;
    var rows = ps.map(function (p) {
      var sc = Number(pf.score[p.id]) || 0;
      return { id: p.id, value: Math.min(100, sc / BATTLE_PAIRS * 100), text: sc + '쌍', sub: (p.id === pf.turn && !pf.done ? '👉 차례! · ' : '') + '찾은 짝' };
    });
    rows.sort(function (a, b) { return (Number(pf.score[b.id]) || 0) - (Number(pf.score[a.id]) || 0); });
    if (lbCtl) lbCtl.update(rows);
  }

  function openPartyFromLobby(s, kind) {
    partyMode = kind;
    session = s; role = s.role; mode = 'party';
    players.me = { name: s.me.name, color: s.me.color };
    party = { active: true, totalPairs: BATTLE_PAIRS };
    pf = null; cfState = null;
    battlePhase = 'waiting';
    battleResultShown = false;
    phase = 'playing';
    lobbyWrap.classList.add('hidden');
    showPlayScreen();
    playBarCtl = ArcadeMP.mountPlayBar(playBarEl, s, { onLeave: confirmExit });
    soloHud.classList.add('hidden');
    battleHud.classList.remove('hidden');
    var bp = battleHud.querySelector('.battle-players');
    if (bp) bp.classList.add('hidden');
    btnReset.classList.add('hidden');
    boardEl.innerHTML = '';
    boardEl.style.setProperty('--cols', 4);
    boardEl.classList.remove('waiting-turn', 'previewing');
    battleTurn.textContent = '곧 시작...';
    candyTipEl.className = 'candy-tip';
    candyTipEl.textContent = role === 'host' ? '🍬 별사탕을 섞고 있어요!' : '호스트가 별사탕을 섞는 중...';
    if (partyMode === 'cheer') {
      cheerKit = ArcadeMP.createCheerKit(s, {
        container: playBarEl,
        title: '🍬 별사탕 응원 모드',
        panelTitle: '💖 우리 팀 별빛 게이지',
        goalLabel: '모두 함께 별사탕 짝을 다 찾으면 100%! 승패는 없어요',
        onFinish: function () { party.active = false; clearTimers(); },
        onRestart: function () { hostStartPartyMatch(); },
        onExit: function () { exitToMenu(false); }
      });
    } else {
      lbCtl = ArcadeMP.mountLeaderboard(playBarEl, s, { title: '🏆 실시간 순위 (찾은 짝)' });
    }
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
      }
    });
    s.on('peerJoin', function (d) { if (d && d.reconnected) ArcadeUI.toast('다시 연결됐어요! 🎉', 1400); });
    s.on('error', function (e) { if (playEl && !playEl.classList.contains('hidden')) ArcadeUI.toast(ArcadeMP.errorMessageFor(e)); });
    if (role === 'host') {
      after(function () { if (session && role === 'host') hostStartPartyMatch(); }, 300);
    }
  }

  function hostStartPartyMatch() {
    if (!session || session.closed || role !== 'host') return;
    clearTimers(); closeCurrentModal();
    if (partyResultTimer) { clearTimeout(partyResultTimer); partyResultTimer = null; }
    battleResultShown = false;
    party.active = true;
    if (partyMode === 'cheer' && cheerKit) cheerKit.reset();
    var deck = [];
    for (var i = 0; i < BATTLE_PAIRS; i++) { deck.push(SYMBOLS[i]); deck.push(SYMBOLS[i]); }
    shuffle(deck);
    var order = session.getPlayers().map(function (p) { return p.id; });
    var score = {};
    order.forEach(function (id) { score[id] = 0; });
    pf = { deck: deck, matched: new Array(deck.length).fill(false), flipped: [], turn: order[0], order: order, score: score, locked: false, done: false, ranking: null, winnerId: null };
    battlePhase = 'playing';
    buildCards(deck, 4);
    updatePartyCards(); updatePartyHud();
    candyTipEl.className = 'candy-tip';
    candyTipEl.textContent = '💡 짝을 맞추면 한 번 더! 틀리면 다음 친구 차례가 돼요!';
    session.send('cfp:start', { deck: deck, order: order, turn: pf.turn, cheer: partyMode === 'cheer' });
    ArcadeAudio.play('tick');
  }

  function broadcastPartyState() {
    if (!session || session.closed || !pf) return;
    session.send('cfp:state', { state: copyPf() });
  }

  function hostPartyFinish(ranking) {
    if (role !== 'host' || !pf) return;
    if (partyMode === 'cheer') {
      if (cheerKit && !cheerKit.isFinished()) cheerKit.finish();
      party.active = false;
      return;
    }
    pf.ranking = ranking;
    pf.winnerId = ranking && ranking.length ? (ranking[0].score > (ranking[1] ? ranking[1].score : -1) ? ranking[0].id : null) : null;
    session.send('cfp:over', { ranking: ranking, winnerId: pf.winnerId });
    showPartyFinal(ranking, pf.winnerId);
  }

  function applyPartyFlipHost(who, idx) {
    if (!pf || pf.done || pf.locked || pf.turn !== who) return;
    if (typeof idx !== 'number' || idx < 0 || idx >= pf.deck.length) return;
    if (pf.matched[idx] || pf.flipped.indexOf(idx) >= 0) return;
    pf.flipped.push(idx);
    ArcadeAudio.play('flip');
    ArcadeUI.vibrate(12);
    updatePartyCards(); updatePartyHud();
    if (pf.flipped.length < 2) { broadcastPartyState(); return; }
    var a = pf.flipped[0], b = pf.flipped[1];
    if (pf.deck[a] === pf.deck[b]) {
      pf.matched[a] = true; pf.matched[b] = true;
      pf.score[who] = (Number(pf.score[who]) || 0) + 1;
      pf.flipped = [];
      updatePartyCards(); updatePartyHud();
      broadcastPartyState();
      ArcadeAudio.play('match');
      ArcadeUI.vibrate([18, 20, 28]);
      if (partyMode === 'cheer' && cheerKit) {
        var pct = Math.min(100, Math.round(pfMatchedPairs() / BATTLE_PAIRS * 100));
        pfOnlineIds().forEach(function (id) { cheerKit.setPlayerProgress(id, pct); });
      }
      if (pf.matched.every(Boolean)) {
        pf.done = true;
        var ranking = buildPartyRanking();
        pf.ranking = ranking;
        pf.winnerId = ranking.length && ranking[0].score > (ranking[1] ? ranking[1].score : -1) ? ranking[0].id : null;
        battlePhase = 'done';
        broadcastPartyState();
        updatePartyCards(); updatePartyHud();
        if (partyResultTimer) clearTimeout(partyResultTimer);
        partyResultTimer = setTimeout(function () { if (role === 'host') hostPartyFinish(ranking); }, 750);
      }
    } else {
      pf.locked = true;
      updatePartyCards(); updatePartyHud();
      broadcastPartyState();
      ArcadeAudio.play('miss');
      after(function () {
        if (!pf || pf.done || mode !== 'party') return;
        pf.flipped = []; pf.locked = false;
        pf.turn = nextPartyTurn(who);
        updatePartyCards(); updatePartyHud();
        broadcastPartyState();
        ArcadeAudio.play('tick');
      }, 1050);
    }
  }

  function onCardClickParty(idx) {
    if (mode !== 'party' || battlePhase !== 'playing' || !pf || pf.done || pf.locked) return;
    if (!session || session.closed) return;
    if (session.status !== 'connected') { ArcadeAudio.play('bump'); return; }
    if (pf.turn !== session.me.id) {
      ArcadeAudio.play('bump');
      var ps = session.getPlayers(); var nm = '친구';
      ps.forEach(function (p) { if (p.id === pf.turn) nm = p.name; });
      ArcadeUI.toast(nm + ' 차례예요! 잠시 기다려 주세요 😊', 1300);
      return;
    }
    if (pf.matched[idx] || pf.flipped.indexOf(idx) >= 0) return;
    if (role === 'host') applyPartyFlipHost('host', idx);
    else {
      ArcadeAudio.play('flip');
      ArcadeUI.vibrate(12);
      session.send('cfp:flip', { idx: idx });
    }
  }

  function applyPartyState(st) {
    if (!st) return;
    var prev = pf;
    pf = {
      deck: (st.deck || []).slice(), matched: (st.matched || []).slice(), flipped: (st.flipped || []).slice(),
      turn: st.turn, order: (st.order || []).slice(), score: copyObj(st.score || {}),
      locked: !!st.locked, done: !!st.done, ranking: st.ranking || (prev ? prev.ranking : null), winnerId: st.winnerId || null
    };
    updatePartyCards(); updatePartyHud();
    if (pf.done) {
      if (battlePhase !== 'done') battlePhase = 'done';
      return;
    }
    if (battlePhase === 'paused') battlePhase = 'playing';
  }

  function showPartyFinal(ranking, winnerId) {
    var myId = session.me.id;
    var myRank = 1;
    ranking.forEach(function (r) { if (r.id === myId) myRank = r.rank; });
    var medals = ['🥇', '🥈', '🥉'];
    var html = '<div class="mp-final-rank">';
    ranking.forEach(function (r, i) {
      html += '<div class="mp-final-row' + (r.id === myId ? ' me' : '') + '"><span>' + (i < 3 ? medals[i] : (i + 1)) + '</span>' +
        '<span class="mfr-dot" style="background:' + ArcadeUI.esc(r.color) + '">' + ArcadeUI.esc(r.avatar || '') + '</span>' +
        '<b>' + ArcadeUI.esc(r.name) + '</b><span>' + r.score + '쌍</span></div>';
    });
    html += '</div><div class="result-line small">🍬 별사탕 ' + BATTLE_PAIRS + '쌍 완성!</div>';
    var buttons = [];
    if (role === 'host') {
      buttons.push({ label: '🔁 다시 대결', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { hostStartPartyMatch(); }, 60); } });
    } else {
      buttons.push({ label: '🔁 다시 대결 요청', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; if (session) { session.send('cfp:rematch', {}); ArcadeUI.toast('다시 대결을 요청했어요! 🍬'); } } });
    }
    buttons.push({ label: '🏠 게임 메뉴로', variant: 'white', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { exitToMenu(false); }, 60); } });
    currentModal = ArcadeUI.modal({
      icon: winnerId === myId ? '🏆' : (winnerId ? '👏' : '🤝'),
      title: winnerId === myId ? '별사탕 승리! 1위예요!' : (winnerId ? myRank + '위! 잘했어요!' : '🤝 무승부예요! 다 같이 잘했어요!'),
      subtitle: '별사탕 ' + BATTLE_PAIRS + '쌍 · ' + ranking.length + '명 기억력 대결',
      html: html,
      buttons: buttons,
      dismissible: false
    });
    if (winnerId === myId) { ArcadeAudio.play('win'); ArcadeUI.confetti(44); }
    else ArcadeAudio.play('connect');
  }

  function onPartyMessage(msg) {
    if (!session || session.closed) return;
    var t = msg.type, data = msg.data || {};
    if (role === 'host') {
      if (t === 'cfp:flip') { if (battlePhase === 'playing') applyPartyFlipHost(msg.from, Number(data.idx)); }
      else if (t === 'cfp:rematch') { if (partyMode === 'party' && pf && pf.done) { closeCurrentModal(); hostStartPartyMatch(); } }
      return;
    }
    if (t === 'cfp:start') {
      clearTimers(); closeCurrentModal();
      battleResultShown = false;
      battlePhase = 'playing';
      pf = { deck: (data.deck || []).slice(), matched: new Array((data.deck || []).length).fill(false), flipped: [], turn: data.turn, order: (data.order || []).slice(), score: {}, locked: false, done: false, ranking: null, winnerId: null };
      (data.order || []).forEach(function (id) { pf.score[id] = 0; });
      buildCards(pf.deck, 4);
      updatePartyCards(); updatePartyHud();
      candyTipEl.className = 'candy-tip';
      candyTipEl.textContent = '💡 짝을 맞추면 한 번 더! 틀리면 다음 친구 차례가 돼요!';
      ArcadeAudio.play('tick');
    } else if (t === 'cfp:state') {
      if (data.state) applyPartyState(data.state);
    } else if (t === 'cfp:over') {
      if (partyMode === 'party' && data.ranking) showPartyFinal(data.ranking, data.winnerId);
    }
  }

  /* ----------------------- 2인 대결 ----------------------- */
  function openLobby2P() {
    stagePanel.classList.add('hidden');
    lobbyWrap.classList.remove('hidden');
    if (lobbyCtl) { try { lobbyCtl.destroy(); } catch (e) {} }
    lobbyCtl = ArcadeMP.openLobby(lobbyBox, {
      gameId: GAME_ID,
      icon: '🍬',
      onStart: function (s) {
        if (s.roomMode === 'cheer') return openPartyFromLobby(s, 'cheer');
        if (s.getPlayers().length <= 2) return startBattleFromLobby(s);
        return openPartyFromLobby(s, 'party');
      },
      onCancel: function () { lobbyCtl = null; lobbyWrap.classList.add('hidden'); }
    });
  }

  function startBattleFromLobby(s) {
    session = s; role = s.role; mode = 'battle';
    players.me = { name: s.me.name, color: s.me.color };
    players.opp = s.peerInfo ? { name: s.peerInfo.name, color: s.peerInfo.color } : { name: '친구', color: '#4f9dff' };
    cfState = null;
    battlePhase = 'waiting';
    battleResultShown = false;
    phase = 'playing';
    lobbyWrap.classList.add('hidden');
    showPlayScreen();
    playBarCtl = ArcadeMP.mountPlayBar(playBarEl, s, { onLeave: confirmExit });
    soloHud.classList.add('hidden');
    battleHud.classList.remove('hidden');
    btnReset.classList.add('hidden');
    boardEl.innerHTML = '';
    boardEl.style.setProperty('--cols', 4);
    boardEl.classList.remove('waiting-turn', 'previewing');
    battleMeName.textContent = players.me.name;
    battleOppName.textContent = players.opp.name;
    battleMeScore.textContent = '0';
    battleOppScore.textContent = '0';
    battleTurn.textContent = '곧 시작...';
    candyTipEl.className = 'candy-tip';
    candyTipEl.textContent = role === 'host' ? '🍬 별사탕을 섞고 있어요!' : '호스트가 별사탕을 섞는 중...';

    s.on('message', onBattleMessage);
    s.on('peer', function (d) {
      if (d && d.peer) { players.opp = { name: d.peer.name, color: d.peer.color }; if (cfState) updateBattleHud(); }
    });
    s.on('peerBye', function (d) {
      clearTimers();
      if (playEl.classList.contains('hidden')) return;
      battlePhase = 'over'; phase = 'over';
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
      if (playEl.classList.contains('hidden') || battlePhase === 'over') return;
      battlePhase = 'paused';
      ArcadeUI.toast('연결이 잠시 끊겼어요. 다시 연결하는 중...', 2000);
    });
    s.on('peerJoin', function (d) {
      if (!d || !d.reconnected || battlePhase === 'over') return;
      ArcadeUI.toast('다시 연결됐어요! 🎉', 1600);
      if (role === 'host' && cfState && session) {
        session.send('cf:sync', { state: copyState(cfState) });
        if (battlePhase === 'paused') battlePhase = cfState.done ? 'done' : 'playing';
        updateBattleCards(); updateBattleHud();
      } else if (role === 'guest' && cfState) {
        if (battlePhase === 'paused') battlePhase = cfState.done ? 'done' : 'playing';
        updateBattleCards(); updateBattleHud();
      }
    });
    s.on('error', function (e) { if (!playEl.classList.contains('hidden')) ArcadeUI.toast(ArcadeMP.errorMessageFor(e)); });

    if (role === 'host') {
      after(function () { if (session && role === 'host') startBattle2P('host'); }, 300);
    }
  }

  function copyState(st) {
    return {
      deck: st.deck.slice(),
      matched: st.matched.slice(),
      flipped: st.flipped.slice(),
      turn: st.turn,
      score: { host: st.score.host, guest: st.score.guest },
      locked: !!st.locked,
      done: !!st.done,
      winner: st.winner || null
    };
  }

  function startBattle2P(firstTurn) {
    if (!session || session.closed || role !== 'host') return;
    clearTimers(); closeCurrentModal();
    battleFirst = firstTurn === 'guest' ? 'guest' : 'host';
    battleResultShown = false;
    var deck = [];
    for (var i = 0; i < BATTLE_PAIRS; i++) { deck.push(SYMBOLS[i]); deck.push(SYMBOLS[i]); }
    shuffle(deck);
    cfState = {
      deck: deck,
      matched: new Array(deck.length).fill(false),
      flipped: [],
      turn: battleFirst,
      score: { host: 0, guest: 0 },
      locked: false,
      done: false,
      winner: null
    };
    battlePhase = 'playing';
    buildCards(deck, 4);
    updateBattleCards();
    updateBattleHud();
    candyTipEl.className = 'candy-tip';
    candyTipEl.textContent = '💡 짝을 맞추면 한 번 더! 틀리면 상대 차례가 돼요!';
    session.send('cf:start', { deck: deck, turn: battleFirst });
    ArcadeAudio.play('tick');
  }

  function broadcastBattleState() {
    if (!session || session.closed || !cfState) return;
    session.send('cf:state', { state: copyState(cfState) });
  }

  function updateBattleHud() {
    if (!cfState) return;
    var myScore = role === 'host' ? cfState.score.host : cfState.score.guest;
    var oppScore = role === 'host' ? cfState.score.guest : cfState.score.host;
    battleMeName.textContent = players.me.name;
    battleOppName.textContent = players.opp.name;
    battleMeScore.textContent = String(myScore);
    battleOppScore.textContent = String(oppScore);
    var myTurn = cfState.turn === role;
    battleMeCard.classList.toggle('active', myTurn && !cfState.done);
    battleOppCard.classList.toggle('active', !myTurn && !cfState.done);
    if (cfState.done) {
      battleTurn.textContent = '🎉 모든 짝을 찾았어요!';
      battleTurn.classList.remove('my-turn', 'opp-turn');
    } else if (myTurn) {
      battleTurn.textContent = '👉 내 차례! 카드 두 장을 골라요!';
      battleTurn.classList.add('my-turn');
      battleTurn.classList.remove('opp-turn');
    } else {
      battleTurn.textContent = '⏳ ' + players.opp.name + ' 차례를 기다려요...';
      battleTurn.classList.remove('my-turn');
      battleTurn.classList.add('opp-turn');
    }
  }

  function applyFlipHost(who, idx) {
    if (!cfState || cfState.done || cfState.locked || cfState.turn !== who) return;
    if (idx < 0 || idx >= cfState.deck.length) return;
    if (cfState.matched[idx] || cfState.flipped.indexOf(idx) >= 0) return;
    cfState.flipped.push(idx);
    ArcadeAudio.play('flip');
    ArcadeUI.vibrate(12);
    updateBattleCards();
    updateBattleHud();
    if (cfState.flipped.length < 2) {
      broadcastBattleState();
      return;
    }
    var a = cfState.flipped[0], b = cfState.flipped[1];
    if (cfState.deck[a] === cfState.deck[b]) {
      cfState.matched[a] = true;
      cfState.matched[b] = true;
      cfState.score[who]++;
      cfState.flipped = [];
      updateBattleCards();
      updateBattleHud();
      broadcastBattleState();
      ArcadeAudio.play('match');
      ArcadeUI.vibrate([18, 20, 28]);
      if (cfState.matched.every(Boolean)) {
        cfState.done = true;
        cfState.winner = cfState.score.host > cfState.score.guest ? 'host' : (cfState.score.guest > cfState.score.host ? 'guest' : 'tie');
        battlePhase = 'done';
        broadcastBattleState();
        updateBattleHud();
        after(function () { showBattleResult(cfState); }, 700);
      }
    } else {
      cfState.locked = true;
      updateBattleCards();
      updateBattleHud();
      broadcastBattleState();
      ArcadeAudio.play('miss');
      after(function () {
        if (!cfState || cfState.done || mode !== 'battle') return;
        cfState.flipped = [];
        cfState.locked = false;
        cfState.turn = cfState.turn === 'host' ? 'guest' : 'host';
        updateBattleCards();
        updateBattleHud();
        broadcastBattleState();
        ArcadeAudio.play('tick');
      }, 1050);
    }
  }

  function onCardClickBattle(idx) {
    if (mode === 'party') { onCardClickParty(idx); return; }
    if (mode !== 'battle' || battlePhase !== 'playing' || !cfState || cfState.done || cfState.locked) return;
    if (!session || session.closed) return;
    if (!session.peerOnline) { ArcadeAudio.play('bump'); return; }
    if (cfState.turn !== role) {
      ArcadeAudio.play('bump');
      ArcadeUI.toast('상대 차례예요! 잠시 기다려 주세요 😊', 1200);
      return;
    }
    if (cfState.matched[idx] || cfState.flipped.indexOf(idx) >= 0) return;
    if (role === 'host') {
      applyFlipHost('host', idx);
    } else {
      ArcadeAudio.play('flip');
      ArcadeUI.vibrate(12);
      session.send('cf:flip', { idx: idx });
    }
  }

  function onBattleMessage(msg) {
    if (!session || session.closed) return;
    var type = msg.type;
    var data = msg.data || {};
    if (role === 'host') {
      if (type === 'cf:flip') {
        if (battlePhase === 'playing') applyFlipHost('guest', Number(data.idx));
      } else if (type === 'cf:rematch') {
        if (battlePhase === 'done' || battlePhase === 'paused') {
          closeCurrentModal();
          startBattle2P(battleFirst === 'host' ? 'guest' : 'host');
        }
      }
      return;
    }
    // 게스트
    if (type === 'cf:start') {
      clearTimers(); closeCurrentModal();
      battleResultShown = false;
      cfState = {
        deck: (data.deck || []).slice(),
        matched: new Array((data.deck || []).length).fill(false),
        flipped: [],
        turn: data.turn === 'guest' ? 'guest' : 'host',
        score: { host: 0, guest: 0 },
        locked: false,
        done: false,
        winner: null
      };
      battlePhase = 'playing';
      buildCards(cfState.deck, 4);
      updateBattleCards();
      updateBattleHud();
      candyTipEl.className = 'candy-tip';
      candyTipEl.textContent = '💡 짝을 맞추면 한 번 더! 틀리면 상대 차례가 돼요!';
      ArcadeAudio.play('tick');
    } else if (type === 'cf:state' || type === 'cf:sync') {
      if (!data.state) return;
      var prevScore = cfState ? cfState.score.host + cfState.score.guest : 0;
      var prevLocked = cfState ? cfState.locked : false;
      var prevFlippedLen = cfState ? cfState.flipped.length : 0;
      var prevTurn = cfState ? cfState.turn : null;
      cfState = copyState(data.state);
      updateBattleCards();
      updateBattleHud();
      var newScore = cfState.score.host + cfState.score.guest;
      if (newScore > prevScore) {
        ArcadeAudio.play('match');
        ArcadeUI.vibrate([18, 20, 28]);
      } else if (cfState.locked && !prevLocked) {
        ArcadeAudio.play('miss');
      } else if (cfState.flipped.length === prevFlippedLen + 1 && prevTurn === cfState.turn && cfState.turn !== role) {
        ArcadeAudio.play('flip');
      } else if (prevTurn && prevTurn !== cfState.turn) {
        ArcadeAudio.play('tick');
      }
      if (cfState.done) {
        if (battlePhase !== 'done') battlePhase = 'done';
        if (!battleResultShown) {
          after(function () { showBattleResult(cfState); }, 700);
        }
      } else if (battlePhase === 'paused') {
        battlePhase = 'playing';
      }
    }
  }

  function showBattleResult(st) {
    if (battleResultShown || !st) return;
    battleResultShown = true;
    battlePhase = 'done';
    var winner = st.winner;
    var didIWin = winner === role;
    var tie = winner === 'tie';
    var hostName = role === 'host' ? players.me.name : players.opp.name;
    var guestName = role === 'guest' ? players.me.name : players.opp.name;
    var html =
      '<div class="result-line"><b>' + ArcadeUI.esc(hostName) + ' ' + st.score.host + ' : ' + st.score.guest + ' ' + ArcadeUI.esc(guestName) + '</b></div>' +
      '<div class="result-line small">🍬 별사탕 ' + (st.matched.filter(Boolean).length / 2) + '쌍 완성!</div>';
    var buttons = [];
    if (role === 'host') {
      buttons.push({ label: '🔁 다시 대결', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { startBattle2P(battleFirst === 'host' ? 'guest' : 'host'); }, 60); } });
    } else {
      buttons.push({ label: '🔁 다시 대결 요청', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; if (session) { session.send('cf:rematch', {}); ArcadeUI.toast('다시 대결을 요청했어요! 🍬'); } } });
    }
    buttons.push({ label: '🏠 게임 메뉴로', variant: 'white', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { exitToMenu(false); }, 60); } });
    currentModal = ArcadeUI.modal({
      icon: tie ? '🤝' : (didIWin ? '🏆' : '😢'),
      title: tie ? '무승부!' : (didIWin ? '별사탕 승리!' : '아쉽게 졌어요!'),
      subtitle: '2인 실시간 기억력 대결',
      html: html,
      buttons: buttons,
      dismissible: false
    });
    if (tie) ArcadeAudio.play('connect');
    else if (didIWin) { ArcadeAudio.play('win'); ArcadeUI.confetti(42); }
    else ArcadeAudio.play('lose');
  }

  /* ----------------------- 초기화 ----------------------- */
  function init() {
    menuEl = $('menu'); playEl = $('play');
    stagePanel = $('stagePanel'); stageGrid = $('stageGrid');
    lobbyWrap = $('lobbyWrap'); lobbyBox = $('lobbyBox'); playBarEl = $('playBar');
    soloHud = $('soloHud'); battleHud = $('battleHud');
    hudStage = $('hudStage'); hudPairs = $('hudPairs'); hudMiss = $('hudMiss'); hudTime = $('hudTime');
    battleMeCard = $('battleMeCard'); battleOppCard = $('battleOppCard');
    battleMeName = $('battleMeName'); battleOppName = $('battleOppName');
    battleMeScore = $('battleMeScore'); battleOppScore = $('battleOppScore'); battleTurn = $('battleTurn');
    boardEl = $('candyBoard'); candyTipEl = $('candyTip');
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
      var b = e.target.closest ? e.target.closest('.candy-stage-btn') : null;
      if (!b) return;
      startStage1P(Number(b.getAttribute('data-idx')) || 0);
    });
    boardEl.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.card') : null;
      if (!b) return;
      var idx = Number(b.getAttribute('data-idx'));
      if (mode === '1p') onCardClickSolo(idx);
      else onCardClickBattle(idx);
    });
    btnReset.addEventListener('click', function () {
      if (mode === '1p' && (phase === 'playing' || phase === 'preview')) startStage1P(stageIdx);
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

  window.__cfDebug = {
    getState: function () {
      return {
        mode: mode, phase: phase, stageIdx: stageIdx, previewing: soloPreviewing, locked: soloLock,
        flipped: soloFlipped.slice(), misses: soloMisses, pairs: soloPairs,
        matchedCount: soloMatched.filter(function (x) { return !!x; }).length,
        deck: soloDeck.slice(), battlePhase: battlePhase, battleResultShown: battleResultShown,
        partyMode: partyMode, partyActive: party ? !!party.active : false,
        pf: pf ? { turn: pf.turn, order: pf.order.slice(), score: copyObj(pf.score), locked: pf.locked, done: pf.done, matched: pf.matched.slice(), flipped: pf.flipped.slice(), deck: pf.deck.slice(), winnerId: pf.winnerId } : null,
        gauge: cheerKit ? cheerKit.getGauge() : null, playerCount: session ? session.getPlayers().length : 0,
        cf: cfState ? {
          turn: cfState.turn, score: { host: cfState.score.host, guest: cfState.score.guest },
          locked: cfState.locked, done: cfState.done, flipped: cfState.flipped.slice(),
          matched: cfState.matched.slice(), deck: cfState.deck.slice(), winner: cfState.winner
        } : null
      };
    },
    getSoloPairs: function () {
      var res = [], seen = {};
      if (mode === '1p') {
        for (var i = 0; i < soloDeck.length; i++) {
          if (soloMatched[i]) continue;
          if (seen[soloDeck[i]] === undefined) seen[soloDeck[i]] = [];
          seen[soloDeck[i]].push(i);
        }
        Object.keys(seen).forEach(function (k) { if (seen[k].length >= 2) res.push([seen[k][0], seen[k][1]]); });
      }
      return res;
    }
  };
})();
