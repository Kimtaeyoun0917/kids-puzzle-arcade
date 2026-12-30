/* ⚡ 별빛 찰나 대결 — 반응속도 대결 (1인 AI Lv.1~10 / 2인 실시간) */
(function () {
  'use strict';

  var GAME_ID = 'star-reflex';
  var LEVEL_NAMES = ['느긋 별빛이', '꼬마 별빛이', '반짝 별빛이', '폴짝 별빛이', '새침 별빛이', '장난 별빛이', '속임 별빛이', '재빠른 별빛이', '번쩍 별빛이', '전설 별빛이'];
  var AI_BASE = [950, 770, 620, 500, 400, 330, 285, 250, 222, 198];
  var FAKE_PROB = [0, 0, 0, 0, 0, 0.45, 0.55, 0.65, 0.72, 0.78];
  var AI_FOOL_PROB = [0, 0, 0, 0, 0, 0.55, 0.45, 0.35, 0.26, 0.18];

  var $ = function (id) { return document.getElementById(id); };
  var menuEl, playEl, levelPanel, levelGrid, lobbyWrap, lobbyBox, playBarEl;
  var arena, arenaMsg, arenaSub, arenaMe, arenaOpp, tapStrip, tipPill;
  var sbMeCard, sbMeBlob, sbMeName, sbMeScore, sbOppCard, sbOppBlob, sbOppName, sbOppScore;
  var roundLabel, roundDots, backLink, btnQuitPlay;

  var mode = '1p';
  var level = 1;
  var phase = 'idle';
  var inPlay = false;
  var matchOver = false;
  var match = { need: 2, me: 0, opp: 0, round: 0 };
  var players = { me: { name: '아이1', color: '#ff6fa8' }, opp: { name: '별빛 로봇', color: '#9b7cf7' } };
  var timers = [];
  var roundState = {};
  var hostRound = { goAt: 0, taps: { host: null, guest: null }, settled: true };
  var hostScore = { host: 0, guest: 0 };

  var session = null;
  var role = 'host';
  var lobbyCtl = null;
  var playBarCtl = null;
  var currentModal = null;
  // v1.3.0: 3~6인 파티 모드 / 💖 응원 모드
  var partyMode = null;   // null | 'party' | 'cheer'
  var party = null;
  var lbCtl = null;
  var cheerKit = null;
  var partyGoAt = 0;
  var partyMyTapped = false;
  var partyMyFalse = false;

  /* ----------------------- 타이머 유틸 ----------------------- */
  function after(fn, ms) {
    var id = setTimeout(function () {
      var i = timers.indexOf(id);
      if (i >= 0) timers.splice(i, 1);
      fn();
    }, ms);
    timers.push(id);
    return id;
  }
  function clearTimers() {
    for (var i = 0; i < timers.length; i++) clearTimeout(timers[i]);
    timers = [];
    if (hostRound.settleTimer) { clearTimeout(hostRound.settleTimer); hostRound.settleTimer = null; }
    if (hostRound.goTimeout) { clearTimeout(hostRound.goTimeout); hostRound.goTimeout = null; }
  }
  function closeCurrentModal() {
    if (currentModal) {
      try { currentModal.close(); } catch (e) {}
      currentModal = null;
    }
  }
  function fmtSec(ms) {
    if (ms === null || ms === undefined || !isFinite(ms)) return '-';
    return (Number(ms) / 1000).toFixed(2) + '초';
  }
  function colorClass(color) {
    if (!color) return 'pink';
    var c = String(color).toLowerCase();
    if (c.indexOf('4f9dff') >= 0 || c.indexOf('59a8') >= 0 || c.indexOf('blue') >= 0) return 'blue';
    if (c.indexOf('9b7c') >= 0 || c.indexOf('a78b') >= 0 || c.indexOf('purple') >= 0) return 'purple';
    return 'pink';
  }

  /* ----------------------- 화면/UI ----------------------- */
  function setArenaPhase(p, msg, sub) {
    phase = p;
    arena.className = 'arena phase-' + p;
    arenaMsg.textContent = msg;
    if (sub !== undefined) arenaSub.innerHTML = sub;
  }

  function updateScoreboard() {
    sbMeName.textContent = players.me.name;
    sbOppName.textContent = players.opp.name;
    sbMeScore.textContent = String(match.me);
    sbOppScore.textContent = String(match.opp);
    sbMeBlob.className = 'blob sb-blob ' + colorClass(players.me.color);
    sbOppBlob.className = 'blob sb-blob ' + (mode === '1p' ? 'purple' : colorClass(players.opp.color));
    arenaMe.className = 'blob arena-me ' + colorClass(players.me.color);
    arenaOpp.className = 'blob arena-opp ' + (mode === '1p' ? 'purple' : colorClass(players.opp.color));
    sbMeCard.classList.toggle('leading', match.me > match.opp);
    sbOppCard.classList.toggle('leading', match.opp > match.me);
    roundLabel.textContent = match.round > 0 ? ('라운드 ' + match.round) : '3판 2선승';
    var need = match.need || 2;
    function dots(n) {
      var s = '';
      for (var i = 0; i < need; i++) s += (i < n ? '●' : '○');
      return s;
    }
    roundDots.innerHTML = '<span>' + dots(match.me) + '</span><span class="sep">:</span><span class="opp">' + dots(match.opp) + '</span>';
  }

  function renderLevels() {
    var html = '';
    var saved = ArcadeStorage.getPlayer();
    void saved;
    for (var lv = 1; lv <= 10; lv++) {
      var stars = ArcadeStorage.getStars(GAME_ID, 'lv' + lv);
      var best = ArcadeStorage.getBest(GAME_ID, 'best_lv' + lv, null);
      var fake = lv >= 6;
      html +=
        '<button type="button" class="level-btn' + (fake ? ' hard' : '') + '" data-lv="' + lv + '" data-sfx="tap">' +
          (fake ? '<span class="fake-tag">가짜 신호!</span>' : '') +
          '<span class="lv-top"><span class="lv-num">LV.' + lv + '</span></span>' +
          '<span class="lv-name">' + LEVEL_NAMES[lv - 1] + '</span>' +
          '<span class="lv-stars">' + ArcadeUI.starsHTML(stars, 3) + '</span>' +
          '<span class="lv-best">' + (best !== null ? '⚡ 최고 ' + fmtSec(best) : '도전해 보세요!') + '</span>' +
        '</button>';
    }
    levelGrid.innerHTML = html;
  }

  function showPlayScreen() {
    menuEl.classList.add('hidden');
    playEl.classList.remove('hidden');
    inPlay = true;
    window.scrollTo(0, 0);
  }

  function cleanupSession() {
    if (playBarCtl) { try { playBarCtl.destroy(); } catch (e) {} playBarCtl = null; }
    if (lbCtl) { try { lbCtl.destroy(); } catch (e) {} lbCtl = null; }
    if (cheerKit) { try { cheerKit.destroy(); } catch (e) {} cheerKit = null; }
    if (lobbyCtl) { try { lobbyCtl.destroy(); } catch (e) {} lobbyCtl = null; }
    if (session) { try { session.leave(); } catch (e) {} session = null; }
  }

  function exitToMenu(openLevels) {
    clearTimers();
    closeCurrentModal();
    inPlay = false;
    matchOver = false;
    phase = 'idle';
    party = null; partyMode = null;
    cleanupSession();
    playBarEl.innerHTML = '';
    playEl.classList.add('hidden');
    menuEl.classList.remove('hidden');
    lobbyWrap.classList.add('hidden');
    levelPanel.classList.toggle('hidden', !openLevels);
    if (openLevels) renderLevels();
    window.scrollTo(0, 0);
  }

  function confirmExit() {
    if (!inPlay) return;
    currentModal = ArcadeUI.modal({
      icon: '🚪',
      title: '게임을 그만둘까요?',
      subtitle: session ? '2인 연결이 끊어져요.' : '지금 나가면 이번 대결은 기록되지 않아요.',
      buttons: [
        { label: '▶ 계속 놀기', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; } },
        { label: '← 그만두기', variant: 'white', sfx: 'tap', onClick: function () { currentModal = null; clearTimers(); setTimeout(function () { exitToMenu(false); }, 60); } }
      ],
      dismissible: true
    });
  }

  /* ----------------------- 1인 모드 ----------------------- */
  function startMatch1P(lv) {
    clearTimers();
    closeCurrentModal();
    cleanupSession();
    playBarEl.innerHTML = '';
    mode = '1p';
    level = lv;
    party = null; partyMode = null;
    var duelEl = document.querySelector('.duel-board');
    if (duelEl) duelEl.classList.remove('hidden');
    match = { need: 2, me: 0, opp: 0, round: 0 };
    matchOver = false;
    var saved = ArcadeStorage.getPlayer();
    players.me = { name: (saved && saved.name) || '아이1', color: (saved && saved.color) || '#ff6fa8' };
    players.opp = { name: '별빛 로봇 Lv.' + lv, color: '#9b7cf7' };
    tipPill.textContent = lv >= 6 ? '💡 보라색 가짜 신호(아니야! ✖)엔 누르지 마!' : '💡 별이 번쩍일 때 가장 먼저 톡!';
    showPlayScreen();
    updateScoreboard();
    phase = 'intro';
    setArenaPhase('waiting', 'Lv.' + lv + ' 대결!', LEVEL_NAMES[lv - 1] + ' 와 3판 2선승!');
    after(function () {
      if (mode !== '1p' || !inPlay) return;
      match.round = 1;
      updateScoreboard();
      beginRound1P();
    }, 950);
  }

  function beginRound1P() {
    if (mode !== '1p' || !inPlay || matchOver) return;
    clearTimers();
    updateScoreboard();
    setArenaPhase('waiting', '준비...', '별이 번쩍일 때까지 기다려요!');
    var lv = level;
    var lo = lv <= 3 ? 1700 : 1250;
    var hi = lv <= 3 ? 3200 : 2900;
    var d1 = lo + Math.random() * (hi - lo);
    var hasFake = lv >= 6 && Math.random() < FAKE_PROB[lv];
    var aiMs = Math.round(AI_BASE[lv - 1] * (0.82 + Math.random() * 0.44));
    roundState = { aiMs: aiMs, hasFake: hasFake, goAt: 0 };

    if (hasFake) {
      after(function () {
        if (phase !== 'waiting') return;
        showFake1P();
      }, d1);
    } else {
      after(function () {
        if (phase !== 'waiting') return;
        showGo1P();
      }, d1);
    }
  }

  function showFake1P() {
    if (phase !== 'waiting') return;
    setArenaPhase('fake', '아니야! ✖', '가짜 신호예요! 누르면 안 돼요 😆');
    ArcadeAudio.play('fake');
    ArcadeUI.vibrate([25, 30, 25]);
    var fakeDur = 650 + Math.random() * 300;
    var fool = Math.random() < AI_FOOL_PROB[level];
    if (fool) {
      var aiFakeMs = 280 + Math.random() * 280;
      if (aiFakeMs < fakeDur - 70) {
        after(function () {
          if (phase === 'fake') endRound1P('me', 'ai-fake', null);
        }, aiFakeMs);
      }
    }
    after(function () {
      if (phase !== 'fake') return;
      setArenaPhase('waiting', '준비...', '앗! 진짜 신호는 아직이에요!');
      var d2 = 700 + Math.random() * 1200;
      after(function () {
        if (phase === 'waiting') showGo1P();
      }, d2);
    }, fakeDur);
  }

  function showGo1P() {
    if (phase !== 'waiting') return;
    roundState.goAt = performance.now();
    setArenaPhase('go', '지금!!', '화면을 톡!!');
    ArcadeAudio.play('go');
    ArcadeUI.vibrate([35, 25, 55]);
    roundState.aiTimer = after(function () {
      if (phase === 'go') endRound1P('opp', 'ai-fast', roundState.aiMs);
    }, roundState.aiMs);
  }

  function tap1P() {
    if (phase === 'go') {
      var ms = performance.now() - roundState.goAt;
      clearTimers();
      endRound1P('me', 'fast', ms);
    } else if (phase === 'waiting') {
      clearTimers();
      endRound1P('opp', 'me-early', null);
    } else if (phase === 'fake') {
      clearTimers();
      endRound1P('opp', 'me-fake', null);
    }
  }

  function endRound1P(winner, reason, ms) {
    if (phase === 'result' || phase === 'over') return;
    clearTimers();
    phase = 'result';
    if (winner === 'me') match.me++; else match.opp++;
    if (reason === 'fast' && ms) {
      ArcadeStorage.recordBest(GAME_ID, 'best_lv' + level, Math.round(ms), true);
    }
    var msg = '';
    var sub = '';
    if (winner === 'me') {
      if (reason === 'fast') {
        msg = '⚡ 승리!';
        sub = '반응 속도 ' + fmtSec(ms) + ' · 로봇 ' + fmtSec(roundState.aiMs);
      } else if (reason === 'ai-fake') {
        msg = '🎉 승리!';
        sub = '로봇이 가짜 신호에 속았어요! 😆';
      }
    } else {
      if (reason === 'fast') {
        msg = '😤 아쉬워요';
        sub = '로봇이 ' + fmtSec(roundState.aiMs) + ' 만에 눌렀어요!';
      } else if (reason === 'me-early') {
        msg = '🎨 페인트!';
        sub = '너무 빨랐어요! 아직 신호 전이었어요!';
      } else if (reason === 'me-fake') {
        msg = '🎨 페인트!';
        sub = '앗! 그건 보라색 가짜 신호였어요!';
      }
    }
    setArenaPhase(winner === 'me' ? 'result-win' : 'result-lose', msg, sub);
    if (winner === 'me') { ArcadeAudio.play('star'); ArcadeUI.vibrate(40); }
    else { ArcadeAudio.play('lose'); ArcadeUI.vibrate([20, 40, 20]); }
    updateScoreboard();
    after(function () {
      if (mode !== '1p' || !inPlay) return;
      if (match.me >= match.need || match.opp >= match.need) {
        finishMatch1P();
      } else {
        match.round++;
        updateScoreboard();
        beginRound1P();
      }
    }, 1650);
  }

  function finishMatch1P() {
    phase = 'over';
    matchOver = true;
    var won = match.me > match.opp;
    var stars = won ? (match.opp === 0 ? 3 : 2) : 0;
    if (won) {
      ArcadeStorage.recordStars(GAME_ID, 'lv' + level, stars);
      ArcadeAudio.play('win');
      ArcadeUI.confetti(48);
      ArcadeUI.vibrate([50, 40, 80]);
    } else {
      ArcadeAudio.play('lose');
    }
    var best = ArcadeStorage.getBest(GAME_ID, 'best_lv' + level, null);
    var html =
      '<div class="big-stars">' + ArcadeUI.starsHTML(stars, 3) + '</div>' +
      '<div class="result-line">스코어 <b>' + match.me + ' : ' + match.opp + '</b></div>' +
      (best !== null ? '<div class="result-line small">⚡ 내 최고 반응속도 <b>' + fmtSec(best) + '</b></div>' : '');
    currentModal = ArcadeUI.modal({
      icon: won ? '🏆' : '💪',
      title: won ? '별빛 승리!' : '아쉽게 졌어요!',
      subtitle: 'Lv.' + level + ' ' + LEVEL_NAMES[level - 1],
      html: html,
      buttons: [
        { label: '🔁 다시 대결', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { startMatch1P(level); }, 60); } },
        { label: '🎯 다른 단계 고르기', variant: 'blue', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { exitToMenu(true); }, 60); } },
        { label: '🏠 아케이드 홈', variant: 'white', sfx: 'tap', onClick: function () { location.href = '../../index.html'; } }
      ],
      dismissible: false
    });
    renderLevels();
  }

  /* ----------------------- 2인 로비 ----------------------- */
  function openLobby2P() {
    levelPanel.classList.add('hidden');
    lobbyWrap.classList.remove('hidden');
    if (lobbyCtl) { try { lobbyCtl.destroy(); } catch (e) {} }
    lobbyCtl = ArcadeMP.openLobby(lobbyBox, {
      gameId: GAME_ID,
      icon: '⚡',
      onStart: function (s) {
        if (s.roomMode === 'cheer') return openPartyFromLobby(s, 'cheer');
        if (s.getPlayers().length <= 2) return onLobbyStart(s);
        return openPartyFromLobby(s, 'party');
      },
      onCancel: function () {
        lobbyCtl = null;
        lobbyWrap.classList.add('hidden');
      }
    });
  }

  function onLobbyStart(s) {
    session = s;
    role = s.role;
    mode = '2p';
    party = null; partyMode = null;
    var duelEl = document.querySelector('.duel-board');
    if (duelEl) duelEl.classList.remove('hidden');
    matchOver = false;
    match = { need: 2, me: 0, opp: 0, round: 0 };
    hostScore = { host: 0, guest: 0 };
    players.me = { name: s.me.name, color: s.me.color };
    players.opp = s.peerInfo ? { name: s.peerInfo.name, color: s.peerInfo.color } : { name: '친구', color: '#4f9dff' };
    tipPill.textContent = '💡 둘 다 같은 신호를 봐요! 먼저 톡! (보라색 가짜 신호 조심)';
    lobbyWrap.classList.add('hidden');
    showPlayScreen();
    playBarCtl = ArcadeMP.mountPlayBar(playBarEl, s, { onLeave: confirmExit });
    updateScoreboard();

    s.on('message', onSessionMessage);
    s.on('peer', function (d) {
      if (d && d.peer) {
        players.opp = { name: d.peer.name, color: d.peer.color };
        updateScoreboard();
      }
    });
    s.on('peerBye', function (d) {
      clearTimers();
      if (!inPlay) return;
      phase = 'waiting';
      matchOver = true;
      closeCurrentModal();
      currentModal = ArcadeUI.modal({
        icon: '😢',
        title: '상대가 나갔어요',
        subtitle: (d && d.name ? d.name + ' 님이 ' : '') + '게임을 나갔어요.',
        buttons: [
          { label: '🎮 게임 메뉴로', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { exitToMenu(false); }, 60); } }
        ],
        dismissible: false
      });
    });
    s.on('peerLeave', function () {
      if (!inPlay || matchOver) return;
      clearTimers();
      phase = 'waiting';
      setArenaPhase('waiting', '연결 다시 잡는 중...', '잠시만 기다려 주세요!');
      ArcadeUI.toast('연결이 잠시 끊겼어요. 다시 연결하는 중...');
    });
    s.on('peerJoin', function (d) {
      if (!d) return;
      if (d.reconnected && inPlay && !matchOver) {
        ArcadeUI.toast('다시 연결됐어요! 🎉');
        if (role === 'host') {
          after(function () {
            if (inPlay && !matchOver && session && !session.closed) startRound2P(true);
          }, 700);
        } else {
          setArenaPhase('waiting', '다시 연결됐어요!', '곧 다음 신호가 와요!');
        }
      }
    });
    s.on('error', function (e) {
      if (!inPlay) return;
      ArcadeUI.toast(ArcadeMP.errorMessageFor(e));
    });

    if (role === 'host') {
      startMatch2P();
    } else {
      phase = 'waiting';
      setArenaPhase('waiting', '곧 시작...', '호스트가 시작하길 기다리는 중...');
      roundLabel.textContent = '3판 2선승';
    }
  }

  function startMatch2P() {
    if (!session || session.closed || role !== 'host') return;
    clearTimers();
    closeCurrentModal();
    match = { need: 2, me: 0, opp: 0, round: 0 };
    hostScore = { host: 0, guest: 0 };
    matchOver = false;
    updateScoreboard();
    session.send('sr:start', { ts: Date.now() });
    phase = 'waiting';
    setArenaPhase('waiting', '곧 시작...', '첫 라운드를 준비해요!');
    after(function () {
      if (inPlay && !matchOver) startRound2P(false);
    }, 320);
  }

  /* ----------------------- 2인 라운드 (호스트) ----------------------- */
  function isHostActive() {
    return !!(inPlay && !matchOver && session && !session.closed && role === 'host');
  }

  function startRound2P(isReplay) {
    if (!isHostActive()) return;
    clearTimers();
    if (!isReplay) match.round++;
    var hasFake = match.round >= 2 && Math.random() < 0.34;
    hostRound = { goAt: 0, taps: { host: null, guest: null }, settled: false, settleTimer: null, goTimeout: null };
    phase = 'waiting';
    setArenaPhase('waiting', '준비...', hasFake ? '보라색 가짜 신호 조심! 누르지 마!' : '별이 번쩍일 때까지 기다려요!');
    updateScoreboard();
    session.send('sr:round', { round: match.round, hasFake: hasFake, replay: !!isReplay });
    ArcadeAudio.play('tick');
    var d1 = 1400 + Math.random() * 1700;
    if (hasFake) {
      after(function () { if (isHostActive() && phase === 'waiting') hostFakeSignal(); }, d1);
    } else {
      after(function () { if (isHostActive() && phase === 'waiting') hostGoSignal(); }, d1);
    }
  }

  function hostFakeSignal() {
    if (!isHostActive()) return;
    setArenaPhase('fake', '아니야! ✖', '가짜 신호예요! 누르면 안 돼요 😆');
    ArcadeAudio.play('fake');
    ArcadeUI.vibrate([25, 30, 25]);
    session.send('sr:signal', { kind: 'fake' });
    var dur = 680;
    after(function () {
      if (phase !== 'fake' || !isHostActive()) return;
      setArenaPhase('waiting', '준비...', '진짜 신호는 아직!');
      session.send('sr:signal', { kind: 'fakeEnd' });
      var d2 = 700 + Math.random() * 900;
      after(function () {
        if (isHostActive() && phase === 'waiting') hostGoSignal();
      }, d2);
    }, dur);
  }

  function hostGoSignal() {
    if (!isHostActive()) return;
    hostRound.goAt = performance.now();
    hostRound.taps = { host: null, guest: null };
    hostRound.settled = false;
    setArenaPhase('go', '지금!!', '화면을 톡!!');
    ArcadeAudio.play('go');
    ArcadeUI.vibrate([35, 25, 55]);
    session.send('sr:signal', { kind: 'go' });
    hostRound.goTimeout = after(function () {
      hostResolveRound();
    }, 3200);
  }

  function hostResolveRound() {
    if (!isHostActive() || hostRound.settled) return;
    hostRound.settled = true;
    if (hostRound.settleTimer) { clearTimeout(hostRound.settleTimer); hostRound.settleTimer = null; }
    if (hostRound.goTimeout) { clearTimeout(hostRound.goTimeout); hostRound.goTimeout = null; }
    var h = hostRound.taps.host;
    var g = hostRound.taps.guest;
    if (h === null && g === null) {
      session.send('sr:replay', {});
      setArenaPhase('waiting', '다시!', '아무도 안 눌렀어요 😆');
      after(function () {
        if (isHostActive()) startRound2P(true);
      }, 1100);
      return;
    }
    var winner = (g === null || (h !== null && h <= g)) ? 'host' : 'guest';
    finishRound2P(winner, { reason: 'fast', times: { host: h, guest: g } });
  }

  function finishRound2P(winnerRole, info) {
    if (!isHostActive()) return;
    hostRound.settled = true;
    clearTimers();
    hostScore[winnerRole]++;
    var over = hostScore.host >= 2 || hostScore.guest >= 2;
    var data = {
      round: match.round,
      winner: winnerRole,
      reason: info.reason,
      times: info.times || { host: null, guest: null },
      score: { host: hostScore.host, guest: hostScore.guest },
      matchOver: over
    };
    session.send('sr:result', data);
    applyResult2P(data);
  }

  function tapHost2P() {
    if (!isHostActive() || hostRound.settled) return;
    if (phase === 'waiting' || phase === 'fake') {
      var reason = phase === 'fake' ? 'host-fake' : 'host-early';
      hostRound.settled = true;
      clearTimers();
      setArenaPhase('result-lose', '앗! 눌렀어요!', reason === 'host-fake' ? '가짜 신호를 눌렀어요!' : '아직 신호 전이었어요!');
      ArcadeAudio.play('fake');
      finishRound2P('guest', { reason: reason, times: { host: null, guest: null } });
    } else if (phase === 'go') {
      var ms = Math.round(performance.now() - hostRound.goAt);
      if (hostRound.taps.host === null) hostRound.taps.host = ms;
      phase = 'tapped';
      setArenaPhase('go', '눌렀어요! ⚡', fmtSec(ms) + ' · 결과를 기다리는 중...');
      ArcadeAudio.play('star');
      if (hostRound.taps.guest !== null) {
        hostResolveRound();
      } else if (!hostRound.settleTimer) {
        hostRound.settleTimer = after(hostResolveRound, 480);
      }
    }
  }

  function onHostGuestTap(msg) {
    if (!isHostActive() || hostRound.settled) return;
    if (msg.kind === 'false') {
      hostRound.settled = true;
      clearTimers();
      finishRound2P('host', { reason: 'guest-false', times: { host: null, guest: null } });
      return;
    }
    if (msg.kind === 'go' && hostRound.goAt && !hostRound.settled && typeof msg.ms === 'number') {
      if (hostRound.taps.guest === null) hostRound.taps.guest = Math.max(0, Math.round(msg.ms));
      if (hostRound.taps.host !== null) {
        hostResolveRound();
      } else if (!hostRound.settleTimer) {
        hostRound.settleTimer = after(hostResolveRound, 420);
      }
    }
  }

  /* ----------------------- 2인 라운드 (공통 결과 표시 / 게스트) ----------------------- */
  function applyResult2P(data) {
    if (!inPlay) return;
    clearTimers();
    phase = 'result';
    var myRole = role;
    var myScore = myRole === 'host' ? data.score.host : data.score.guest;
    var oppScore = myRole === 'host' ? data.score.guest : data.score.host;
    match.me = myScore;
    match.opp = oppScore;
    match.round = data.round;
    var didWin = data.winner === myRole;
    var t = data.times || {};
    var myMs = myRole === 'host' ? t.host : t.guest;
    var oppMs = myRole === 'host' ? t.guest : t.host;
    var winnerMs = data.winner === 'host' ? t.host : t.guest;
    var loserMs = data.winner === 'host' ? t.guest : t.host;
    var msg = '';
    var sub = '';
    if (data.reason === 'fast') {
      if (didWin) {
        msg = '⚡ 승리!';
        sub = '내 기록 ' + fmtSec(winnerMs) + (loserMs !== null && loserMs !== undefined ? ' · 상대 ' + fmtSec(loserMs) : ' · 상대가 못 눌렀어요!');
      } else {
        msg = '😤 아쉬워요';
        sub = '상대 ' + fmtSec(winnerMs) + (myMs !== null && myMs !== undefined ? ' · 내 기록 ' + fmtSec(myMs) : '');
      }
      if (myMs !== null && myMs !== undefined) ArcadeStorage.recordBest(GAME_ID, 'best_2p', myMs, true);
    } else if (data.reason === 'guest-false') {
      if (myRole === 'guest') { msg = '🎨 페인트!'; sub = '너무 빨리 눌렀어요! 신호 전이었어요!'; }
      else { msg = '🎉 승리!'; sub = players.opp.name + ' 님이 너무 빨리 눌렀어요! 😆'; }
    } else if (data.reason === 'host-false') {
      if (myRole === 'host') { msg = '🎨 페인트!'; sub = '너무 빨리 눌렀어요! 신호 전이었어요!'; }
      else { msg = '🎉 승리!'; sub = players.opp.name + ' 님이 너무 빨리 눌렀어요! 😆'; }
    } else if (data.reason === 'host-early' || data.reason === 'host-fake') {
      if (myRole === 'host') { msg = '🎨 페인트!'; sub = data.reason === 'host-fake' ? '가짜 신호를 눌렀어요!' : '아직 신호 전이었어요!'; }
      else { msg = '🎉 승리!'; sub = '상대가 ' + (data.reason === 'host-fake' ? '가짜 신호를 눌렀어요! 😆' : '너무 빨리 눌렀어요! 😆'); }
    } else {
      msg = didWin ? '⚡ 승리!' : '😤 아쉬워요';
      sub = '';
    }
    setArenaPhase(didWin ? 'result-win' : 'result-lose', msg, sub);
    if (didWin) {
      ArcadeAudio.play('star');
      ArcadeUI.vibrate(40);
    } else {
      ArcadeAudio.play('lose');
      ArcadeUI.vibrate([20, 40, 20]);
    }
    updateScoreboard();
    after(function () {
      if (!inPlay) return;
      if (data.matchOver) {
        finishMatch2P(data);
      } else if (role === 'host') {
        startRound2P(false);
      } else {
        setArenaPhase('waiting', '다음 판 준비 중...', '호스트가 다음 라운드를 준비해요');
      }
    }, 1700);
  }

  function tapGuest2P() {
    if (!inPlay || !session || session.closed) return;
    if (phase === 'waiting' || phase === 'fake') {
      var wasFake = phase === 'fake';
      phase = 'tapped';
      setArenaPhase('result-lose', '앗! 눌렀어요!', wasFake ? '가짜 신호를 눌렀어요!' : '아직 신호 전이었어요!');
      ArcadeAudio.play('fake');
      session.send('sr:tap', { kind: 'false', at: Date.now() });
    } else if (phase === 'go') {
      var ms = Math.round(performance.now() - guestGoAt);
      phase = 'tapped';
      setArenaPhase('go', '눌렀어요! ⚡', fmtSec(ms) + ' · 결과를 기다리는 중...');
      ArcadeAudio.play('star');
      session.send('sr:tap', { kind: 'go', ms: ms });
    }
  }

  var guestGoAt = 0;

  function onSessionMessage(msg) {
    if (!session || session.closed) return;
    var type = msg.type;
    var data = msg.data || {};
    if (role === 'host') {
      if (type === 'sr:tap') onHostGuestTap(data);
      else if (type === 'sr:rematch') {
        if (matchOver || !inPlay) { closeCurrentModal(); startMatch2P(); }
      }
      return;
    }
    // 게스트
    if (type === 'sr:start') {
      clearTimers();
      closeCurrentModal();
      match = { need: 2, me: 0, opp: 0, round: 0 };
      matchOver = false;
      updateScoreboard();
      phase = 'waiting';
      setArenaPhase('waiting', '곧 시작...', '첫 라운드를 준비해요!');
    } else if (type === 'sr:round') {
      clearTimers();
      match.round = data.round || match.round;
      phase = 'waiting';
      setArenaPhase('waiting', '준비...', data.hasFake ? '보라색 가짜 신호 조심! 누르지 마!' : '별이 번쩍일 때까지 기다려요!');
      updateScoreboard();
      ArcadeAudio.play('tick');
    } else if (type === 'sr:signal') {
      if (data.kind === 'fake') {
        setArenaPhase('fake', '아니야! ✖', '가짜 신호예요! 누르면 안 돼요 😆');
        ArcadeAudio.play('fake');
        ArcadeUI.vibrate([25, 30, 25]);
      } else if (data.kind === 'fakeEnd') {
        setArenaPhase('waiting', '준비...', '진짜 신호는 아직!');
      } else if (data.kind === 'go') {
        guestGoAt = performance.now();
        setArenaPhase('go', '지금!!', '화면을 톡!!');
        ArcadeAudio.play('go');
        ArcadeUI.vibrate([35, 25, 55]);
      }
    } else if (type === 'sr:result') {
      applyResult2P(data);
    } else if (type === 'sr:replay') {
      phase = 'waiting';
      setArenaPhase('waiting', '다시!', '아무도 안 눌렀어요 😆');
    }
  }

  function finishMatch2P(data) {
    matchOver = true;
    var didWin = data.winner === role;
    var score = data.score || { host: 0, guest: 0 };
    var hostName = role === 'host' ? players.me.name : players.opp.name;
    var guestName = role === 'guest' ? players.me.name : players.opp.name;
    var html =
      '<div class="result-line"><b>' + ArcadeUI.esc(hostName) + ' ' + score.host + ' : ' + score.guest + ' ' + ArcadeUI.esc(guestName) + '</b></div>' +
      '<div class="result-line small">3판 2선승 대결</div>';
    var buttons = [];
    if (role === 'host') {
      buttons.push({ label: '🔁 다시 대결', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { startMatch2P(); }, 60); } });
    } else {
      buttons.push({ label: '🔁 다시 대결 요청', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; if (session) { session.send('sr:rematch', {}); ArcadeUI.toast('다시 대결을 요청했어요! 🎉'); } } });
    }
    buttons.push({ label: '🏠 게임 메뉴로', variant: 'white', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { exitToMenu(false); }, 60); } });
    currentModal = ArcadeUI.modal({
      icon: didWin ? '🏆' : '😢',
      title: didWin ? '별빛 승리!' : '아쉽게 졌어요!',
      subtitle: '2인 실시간 대결',
      html: html,
      buttons: buttons,
      dismissible: false
    });
    if (didWin) {
      ArcadeAudio.play('win');
      ArcadeUI.confetti(46);
    } else {
      ArcadeAudio.play('lose');
    }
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
    if (partyMode === 'cheer') {
      roundLabel.textContent = '💖 응원 모드 ' + Math.min(party.round, party.totalRounds) + '/' + party.totalRounds;
      if (roundDots) roundDots.innerHTML = '<span>💖</span>';
      return;
    }
    var ps = session ? session.getPlayers() : [];
    var maxT = 1;
    ps.forEach(function (p) { maxT = Math.max(maxT, party.totals[p.id] || 0); });
    var rows = ps.map(function (p) {
      var v = party.totals[p.id] || 0;
      return { id: p.id, value: Math.round(v / maxT * 100), text: v + '점', sub: '라운드 ' + party.round + '/' + party.totalRounds };
    });
    rows.sort(function (a, b) { return b.value - a.value; });
    if (lbCtl) lbCtl.update(rows);
    roundLabel.textContent = '라운드 ' + party.round + '/' + party.totalRounds;
    if (roundDots) roundDots.innerHTML = '<span>🏆</span><span class="sep">5판 합산</span>';
  }

  function openPartyFromLobby(s, kind) {
    partyMode = kind;
    session = s; role = s.role; mode = 'party';
    partyGoAt = 0; partyMyTapped = false; partyMyFalse = false;
    players.me = { name: s.me.name, color: s.me.color };
    matchOver = false;
    party = { active: false, totalRounds: 5, round: 0, totals: {}, roundData: null };
    s.getPlayers().forEach(function (p) { party.totals[p.id] = 0; });
    lobbyWrap.classList.add('hidden');
    showPlayScreen();
    playBarCtl = ArcadeMP.mountPlayBar(playBarEl, s, { onLeave: confirmExit });
    var duel = document.querySelector('.duel-board');
    if (duel) duel.classList.add('hidden');
    if (partyMode === 'cheer') {
      cheerKit = ArcadeMP.createCheerKit(s, {
        container: playBarEl,
        title: '⚡ 별빛 찰나 응원 모드',
        panelTitle: '💖 우리 팀 별빛 게이지',
        goalLabel: '다섯 판 반응 속도를 모두 함께 모아 100%를 채워요! 승패는 없어요',
        onFinish: function () { party.active = false; clearTimers(); },
        onRestart: function () { hostStartPartyMatch(); },
        onExit: function () { exitToMenu(false); }
      });
      tipPill.textContent = '💖 모두 함께! 반응 속도를 모아요 (보라색 가짜 신호 조심)';
    } else {
      lbCtl = ArcadeMP.mountLeaderboard(playBarEl, s, { title: '🏆 실시간 순위 (5판 점수 합산)' });
      tipPill.textContent = '🏆 5판 점수 합산! 먼저 톡 누른 사람이 점수를 많이 받아요 (가짜 신호 조심)';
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
    s.on('error', function (e) { if (inPlay) ArcadeUI.toast(ArcadeMP.errorMessageFor(e)); });
    if (role === 'host') {
      after(function () { if (session && !session.closed) hostStartPartyMatch(); }, 400);
    } else {
      phase = 'waiting';
      setArenaPhase('waiting', '곧 시작...', '호스트가 시작하길 기다리는 중...');
    }
  }

  function hostStartPartyMatch() {
    if (!session || session.closed || role !== 'host') return;
    clearTimers(); closeCurrentModal();
    var ps = session.getPlayers();
    party.totals = {};
    ps.forEach(function (p) { party.totals[p.id] = 0; });
    party.round = 0; party.active = true;
    if (partyMode === 'cheer' && cheerKit) cheerKit.reset();
    session.send('srp:start', { totalRounds: party.totalRounds, cheer: partyMode === 'cheer' });
    phase = 'waiting';
    setArenaPhase('waiting', '곧 시작...', '첫 판을 준비해요!');
    updatePartyUi();
    after(function () { if (party.active && session && !session.closed) hostStartPartyRound(false); }, 350);
  }

  function hostStartPartyRound(isReplay) {
    if (!session || session.closed || role !== 'host' || !party || !party.active) return;
    clearTimers();
    if (!isReplay) party.round++;
    var hasFake = party.round >= 2 && Math.random() < 0.34;
    party.roundData = { goAt: 0, taps: {}, falseIds: {}, settled: false, settleTimer: null, goTimeout: null };
    phase = 'waiting';
    setArenaPhase('waiting', '준비...', hasFake ? '보라색 가짜 신호 조심! 누르지 마!' : '별이 번쩍일 때까지 기다려요!');
    updatePartyUi();
    session.send('srp:round', { round: party.round, totalRounds: party.totalRounds, hasFake: hasFake, replay: !!isReplay, cheer: partyMode === 'cheer' });
    ArcadeAudio.play('tick');
    var d1 = 1400 + Math.random() * 1700;
    if (hasFake) after(function () { if (party.active && phase === 'waiting') hostPartyFake(); }, d1);
    else after(function () { if (party.active && phase === 'waiting') hostPartyGo(); }, d1);
  }

  function hostPartyFake() {
    if (!party || !party.active) return;
    setArenaPhase('fake', '아니야! ✖', '가짜 신호예요! 누르면 안 돼요 😆');
    ArcadeAudio.play('fake');
    ArcadeUI.vibrate([25, 30, 25]);
    session.send('srp:signal', { kind: 'fake' });
    after(function () {
      if (phase !== 'fake' || !party.active) return;
      setArenaPhase('waiting', '준비...', '진짜 신호는 아직!');
      session.send('srp:signal', { kind: 'fakeEnd' });
      var d2 = 700 + Math.random() * 900;
      after(function () { if (party.active && phase === 'waiting') hostPartyGo(); }, d2);
    }, 680);
  }

  function hostPartyGo() {
    if (!party || !party.active) return;
    party.roundData.goAt = performance.now();
    party.roundData.taps = {};
    party.roundData.falseIds = {};
    party.roundData.settled = false;
    setArenaPhase('go', '지금!!', '화면을 톡!!');
    ArcadeAudio.play('go');
    ArcadeUI.vibrate([35, 25, 55]);
    session.send('srp:signal', { kind: 'go' });
    party.roundData.goTimeout = after(function () { hostPartyResolveRound(); }, 3200);
  }

  function hostPartyTap(who, kind, ms) {
    if (!party || !party.active || !party.roundData || party.roundData.settled) return;
    var rd = party.roundData;
    if (kind === 'false') rd.falseIds[who] = true;
    else if (typeof ms === 'number' && !rd.goAt) return;
    else if (typeof ms === 'number') rd.taps[who] = Math.max(0, Math.round(ms));
    if (rd.goAt) {
      var total = session.getPlayers().length;
      var got = Object.keys(rd.taps).length + Object.keys(rd.falseIds).length;
      if (got >= total && !rd.settleTimer) {
        rd.settleTimer = after(function () { hostPartyResolveRound(); }, 300);
      }
    }
  }

  function hostPartyResolveRound() {
    if (!party || !party.active || !party.roundData || party.roundData.settled) return;
    var rd = party.roundData;
    rd.settled = true;
    if (rd.settleTimer) clearTimeout(rd.settleTimer);
    if (rd.goTimeout) clearTimeout(rd.goTimeout);
    var ps = session.getPlayers();
    var ids = ps.map(function (p) { return p.id; });
    var n = Math.max(1, ids.length);
    var valid = [];
    ids.forEach(function (id) { if (typeof rd.taps[id] === 'number') valid.push({ id: id, ms: rd.taps[id] }); });
    valid.sort(function (a, b) { return a.ms - b.ms; });
    var rows = []; var used = {};
    valid.forEach(function (v, i) { used[v.id] = true; rows.push({ id: v.id, ms: v.ms, pts: n - i, false: false, rank: i + 1 }); });
    ids.forEach(function (id) { if (!used[id]) rows.push({ id: id, ms: null, pts: 0, false: !!rd.falseIds[id], rank: null }); });
    rows.sort(function (a, b) { if (a.rank && b.rank) return a.rank - b.rank; if (a.rank) return -1; if (b.rank) return 1; return 0; });
    var data;
    if (partyMode === 'cheer') {
      rows.forEach(function (r) {
        var contrib = r.ms === null ? 15 : Math.max(25, Math.round(100 - Math.max(0, (r.ms - 150)) * 0.11));
        party.totals[r.id] = (party.totals[r.id] || 0) + contrib;
        r.contrib = contrib;
      });
      data = { round: party.round, totalRounds: party.totalRounds, cheer: true, rows: rows, totals: copyObj(party.totals), matchOver: false };
      var target = party.totalRounds * 70;
      ids.forEach(function (id) {
        var pct = Math.min(100, Math.round((party.totals[id] || 0) / target * 100));
        if (cheerKit) cheerKit.setPlayerProgress(id, pct);
      });
    } else {
      rows.forEach(function (r) { party.totals[r.id] = (party.totals[r.id] || 0) + (r.pts || 0); });
      var over = party.round >= party.totalRounds;
      data = { round: party.round, totalRounds: party.totalRounds, cheer: false, rows: rows, totals: copyObj(party.totals), matchOver: over };
      if (over) data.finalRanking = buildPartyRanking();
    }
    session.send('srp:result', data);
    applyPartyResult(data);
    if (partyMode === 'cheer') {
      if (cheerKit && cheerKit.isFinished()) { party.active = false; return; }
      if (party.round >= party.totalRounds) {
        party.active = false;
        after(function () { if (cheerKit && !cheerKit.isFinished()) cheerKit.finish(); }, 1500);
        return;
      }
      after(function () { if (party.active && session && !session.closed) hostStartPartyRound(false); }, 1700);
    } else if (!data.matchOver) {
      after(function () { if (party.active && session && !session.closed) hostStartPartyRound(false); }, 1700);
    } else {
      party.active = false;
    }
  }

  function applyPartyResult(data) {
    if (!inPlay || !party) return;
    clearTimers();
    party.round = data.round || party.round;
    if (data.totals) party.totals = data.totals;
    var myId = session ? session.me.id : 'host';
    var myRow = null;
    (data.rows || []).forEach(function (r) { if (r.id === myId) myRow = r; });
    phase = 'result';
    updatePartyUi();
    if (data.cheer) {
      var cmsg = myRow && myRow.ms !== null ? '👏 좋았어요! +' + myRow.contrib : '💪 괜찮아요! 다음 판에 또!';
      var csub = myRow && myRow.ms !== null ? ('내 기록 ' + fmtSec(myRow.ms)) : (myRow && myRow.false ? '앗! 일찍 눌렀어요 😅' : '아직 신호 전이었어요');
      setArenaPhase('result-win', cmsg, csub);
      ArcadeAudio.play('star');
      after(function () {
        if (!party || party.active === false) return;
        if (data.round >= data.totalRounds) {
          setArenaPhase('waiting', '🎉 다 함께 완주했어요!', '결과를 모으는 중...');
        } else {
          phase = 'waiting';
          setArenaPhase('waiting', '다음 판 준비 중...', '곧 신호가 와요!');
        }
      }, 1400);
      return;
    }
    var rank = myRow ? myRow.rank : null;
    if (rank === 1) {
      setArenaPhase('result-win', '🥇 1위! ⚡', '내 기록 ' + fmtSec(myRow.ms) + ' · +' + myRow.pts + '점');
      ArcadeAudio.play('star');
      ArcadeUI.vibrate(40);
    } else if (rank) {
      setArenaPhase('result-lose', '👏 ' + rank + '위!', '내 기록 ' + fmtSec(myRow.ms) + ' · +' + myRow.pts + '점');
      ArcadeAudio.play('tick');
    } else {
      setArenaPhase('result-lose', '아직 신호 전!', '이번 판은 0점이에요');
      ArcadeAudio.play('lose');
    }
    after(function () {
      if (data.matchOver) {
        showPartyFinal(data);
      } else if (role === 'guest') {
        phase = 'waiting';
        setArenaPhase('waiting', '다음 판 준비 중...', '호스트가 다음 판을 준비해요');
      }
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
      buttons.push({ label: '🔁 다시 대결', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { hostStartPartyMatch(); }, 60); } });
    } else {
      buttons.push({ label: '🔁 다시 대결 요청', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; if (session) { session.send('srp:rematch', {}); ArcadeUI.toast('다시 대결을 요청했어요! ⚡'); } } });
    }
    buttons.push({ label: '🏠 게임 메뉴로', variant: 'white', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { exitToMenu(false); }, 60); } });
    currentModal = ArcadeUI.modal({
      icon: myRank === 1 ? '🏆' : '👏',
      title: myRank === 1 ? '별빛 승리! 1위예요!' : myRank + '위! 잘했어요!',
      subtitle: '5판 점수 합산 · ' + ranking.length + '명 실시간 대결',
      html: html,
      buttons: buttons,
      dismissible: false
    });
    if (myRank === 1) { ArcadeAudio.play('win'); ArcadeUI.confetti(48); }
    else ArcadeAudio.play('connect');
  }

  function onPartyMessage(msg) {
    if (!session || session.closed || !party) return;
    var t = msg.type, data = msg.data || {};
    if (role === 'host') {
      if (t === 'srp:tap') hostPartyTap(msg.from, data.kind, data.ms);
      else if (t === 'srp:rematch') {
        if (partyMode === 'party' && !party.active) { closeCurrentModal(); hostStartPartyMatch(); }
      }
      return;
    }
    if (t === 'srp:start') {
      clearTimers(); closeCurrentModal();
      party.round = 0; party.totals = {}; party.totalRounds = data.totalRounds || 5; party.active = true;
      phase = 'waiting';
      setArenaPhase('waiting', '곧 시작...', '첫 판을 준비해요!');
      updatePartyUi();
    } else if (t === 'srp:round') {
      clearTimers();
      party.round = data.round || party.round;
      partyMyTapped = false; partyMyFalse = false;
      phase = 'waiting';
      setArenaPhase('waiting', '준비...', data.hasFake ? '보라색 가짜 신호 조심! 누르지 마!' : '별이 번쩍일 때까지 기다려요!');
      updatePartyUi();
      ArcadeAudio.play('tick');
    } else if (t === 'srp:signal') {
      if (data.kind === 'fake') {
        setArenaPhase('fake', '아니야! ✖', '가짜 신호예요! 누르면 안 돼요 😆');
        ArcadeAudio.play('fake'); ArcadeUI.vibrate([25, 30, 25]);
      } else if (data.kind === 'fakeEnd') {
        setArenaPhase('waiting', '준비...', '진짜 신호는 아직!');
      } else if (data.kind === 'go') {
        partyGoAt = performance.now();
        partyMyTapped = false; partyMyFalse = false;
        setArenaPhase('go', '지금!!', '화면을 톡!!');
        ArcadeAudio.play('go'); ArcadeUI.vibrate([35, 25, 55]);
      }
    } else if (t === 'srp:result') {
      applyPartyResult(data);
    }
  }

  function tapHostParty() {
    if (!party || !party.active || !party.roundData) return;
    if (phase === 'waiting' || phase === 'fake') {
      if (party.roundData.falseIds.host) return;
      hostPartyTap('host', 'false');
      ArcadeAudio.play('fake');
      ArcadeUI.toast('앗! 아직 신호 전이었어요! 이번 판은 0점 😅', 1400);
    } else if (phase === 'go') {
      if (typeof party.roundData.taps.host === 'number') return;
      var ms = Math.round(performance.now() - party.roundData.goAt);
      hostPartyTap('host', 'go', ms);
      phase = 'tapped';
      setArenaPhase('go', '눌렀어요! ⚡', fmtSec(ms) + ' · 기다리는 중...');
      ArcadeAudio.play('star');
    }
  }

  function tapGuestParty() {
    if (!session || session.closed) return;
    if (phase === 'waiting' || phase === 'fake') {
      if (partyMyFalse) return;
      partyMyFalse = true;
      ArcadeAudio.play('fake');
      ArcadeUI.toast('앗! 아직 신호 전이었어요! 이번 판은 0점 😅', 1400);
      session.send('srp:tap', { kind: 'false' });
    } else if (phase === 'go') {
      if (partyMyTapped) return;
      partyMyTapped = true;
      var ms = Math.round(performance.now() - partyGoAt);
      phase = 'tapped';
      setArenaPhase('go', '눌렀어요! ⚡', fmtSec(ms) + ' · 결과를 기다리는 중...');
      ArcadeAudio.play('star');
      session.send('srp:tap', { kind: 'go', ms: ms });
    }
  }

  /* ----------------------- 입력 ----------------------- */
  function handleTap() {
    if (!inPlay || matchOver) return;
    if (mode === '1p') tap1P();
    else if (mode === 'party') { if (role === 'host') tapHostParty(); else tapGuestParty(); }
    else if (role === 'host') tapHost2P();
    else tapGuest2P();
  }

  function init() {
    menuEl = $('menu'); playEl = $('play');
    levelPanel = $('levelPanel'); levelGrid = $('levelGrid');
    lobbyWrap = $('lobbyWrap'); lobbyBox = $('lobbyBox'); playBarEl = $('playBar');
    arena = $('arena'); arenaMsg = $('arenaMsg'); arenaSub = $('arenaSub');
    arenaMe = $('arenaMe'); arenaOpp = $('arenaOpp'); tapStrip = $('tapStrip'); tipPill = $('tipPill');
    sbMeCard = $('sbMeCard'); sbMeBlob = $('sbMeBlob'); sbMeName = $('sbMeName'); sbMeScore = $('sbMeScore');
    sbOppCard = $('sbOppCard'); sbOppBlob = $('sbOppBlob'); sbOppName = $('sbOppName'); sbOppScore = $('sbOppScore');
    roundLabel = $('roundLabel'); roundDots = $('roundDots');
    backLink = $('backLink'); btnQuitPlay = $('btnQuitPlay');

    renderLevels();

    $('btn1p').addEventListener('click', function () {
      if (lobbyCtl) { try { lobbyCtl.destroy(); } catch (e) {} lobbyCtl = null; }
      lobbyWrap.classList.add('hidden');
      levelPanel.classList.remove('hidden');
      renderLevels();
    });
    $('btnLevelBack').addEventListener('click', function () { levelPanel.classList.add('hidden'); });
    $('btn2p').addEventListener('click', function () { openLobby2P(); });

    levelGrid.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('.level-btn') : null;
      if (!btn) return;
      startMatch1P(Number(btn.getAttribute('data-lv')) || 1);
    });

    arena.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      handleTap();
    });
    arena.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    document.addEventListener('keydown', function (e) {
      if (!inPlay || matchOver) return;
      var ae = document.activeElement;
      var onArena = ae === arena || ae === document.body || ae === null;
      if (onArena && (e.code === 'Space' || e.key === ' ' || e.key === 'Enter')) {
        e.preventDefault();
        handleTap();
      }
    });

    btnQuitPlay.addEventListener('click', confirmExit);

    backLink.addEventListener('click', function (e) {
      if (inPlay) { e.preventDefault(); confirmExit(); return; }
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

  // 검증용 읽기 전용 디버그
  window.__srDebug = {
    getState: function () {
      return { mode: mode, level: level, phase: phase, inPlay: inPlay, matchOver: matchOver, role: role, match: { me: match.me, opp: match.opp, round: match.round },
        partyMode: partyMode, partyActive: party ? !!party.active : false, partyRound: party ? party.round : 0,
        partyTotals: party ? copyObj(party.totals) : {}, gauge: cheerKit ? cheerKit.getGauge() : null,
        playerCount: session ? session.getPlayers().length : 0 };
    }
  };
})();
