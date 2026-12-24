/*
 * 귀여운 카툰·8비트 효과음 (Web Audio API, 외부 음원 없음)
 * - ArcadeAudio.play('go') 처럼 이름으로 재생
 * - 🔊 버튼(.sound-btn)은 ArcadeAudio.bindMuteButton / 자동 바인딩
 * - [data-sfx="tap"] 버튼을 누르면 자동으로 효과음 재생
 */
(function () {
  'use strict';

  var MUTE_KEY = 'arcade_muted_v1';
  var ctx = null;
  var muted = false;

  try { muted = window.localStorage.getItem(MUTE_KEY) === '1'; } catch (e) { muted = false; }

  function audioCtx() {
    if (muted) return null;
    try {
      if (!ctx) {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        ctx = new AC();
      }
      if (ctx.state === 'suspended' && ctx.resume) {
        try { ctx.resume(); } catch (e) {}
      }
      return ctx;
    } catch (e) {
      return null;
    }
  }

  function tone(freq, start, dur, type, vol, slideTo, when) {
    var ac = audioCtx();
    if (!ac) return;
    try {
      var t0 = (when || ac.currentTime) + (start || 0);
      var osc = ac.createOscillator();
      var gain = ac.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      if (slideTo) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
      }
      var v = (vol === undefined ? 0.16 : vol);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(v, t0 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.03);
    } catch (e) { /* 소리 실패는 게임에 영향 없음 */ }
  }

  function seq(notes, type, vol) {
    var ac = audioCtx();
    if (!ac) return;
    var base = ac.currentTime;
    notes.forEach(function (n) {
      tone(n[0], n[1], n[2], n[3] || type || 'triangle', n[4] === undefined ? (vol === undefined ? 0.16 : vol) : n[4], n[5], base);
    });
  }

  var SOUNDS = {
    tap: function () { tone(720, 0, 0.055, 'triangle', 0.11); },
    pop: function () { tone(520, 0, 0.07, 'sine', 0.14, 900); },
    flip: function () { tone(520, 0, 0.06, 'sine', 0.13, 760); },
    rotate: function () { tone(620, 0, 0.045, 'square', 0.06, 700); tone(930, 0.035, 0.05, 'triangle', 0.08); },
    push: function () { tone(150, 0, 0.12, 'square', 0.09, 90); tone(220, 0.02, 0.05, 'triangle', 0.06); },
    bump: function () { tone(120, 0, 0.08, 'square', 0.08, 80); },
    star: function () { tone(1320, 0, 0.09, 'triangle', 0.14); tone(1760, 0.07, 0.12, 'triangle', 0.12); },
    match: function () { seq([[660, 0, 0.09], [880, 0.08, 0.09], [1175, 0.16, 0.16]], 'triangle', 0.17); },
    miss: function () { seq([[330, 0, 0.11, 'sine', 0.14], [247, 0.11, 0.16, 'sine', 0.12]]); },
    go: function () {
      tone(880, 0, 0.08, 'triangle', 0.2);
      tone(1320, 0.05, 0.1, 'triangle', 0.2);
      tone(1760, 0.12, 0.22, 'triangle', 0.2);
    },
    fake: function () {
      tone(320, 0, 0.12, 'sawtooth', 0.1, 220);
      tone(260, 0.12, 0.16, 'sawtooth', 0.09, 150);
    },
    tick: function () { tone(660, 0, 0.04, 'square', 0.06); },
    connect: function () { seq([[660, 0, 0.08], [990, 0.07, 0.1], [1320, 0.15, 0.14]], 'triangle', 0.16); },
    join: function () { seq([[784, 0, 0.08], [1047, 0.08, 0.14]], 'triangle', 0.16); },
    win: function () {
      seq([[523, 0, 0.12], [659, 0.11, 0.12], [784, 0.22, 0.12], [1047, 0.33, 0.26]], 'triangle', 0.2);
      tone(1568, 0.42, 0.3, 'sine', 0.09);
    },
    complete: function () {
      seq([[523, 0, 0.11], [659, 0.1, 0.11], [784, 0.2, 0.11], [1047, 0.3, 0.16], [1319, 0.42, 0.3]], 'triangle', 0.2);
    },
    lose: function () { seq([[392, 0, 0.14, 'triangle', 0.14], [330, 0.13, 0.14, 'triangle', 0.13], [262, 0.26, 0.16, 'triangle', 0.12], [196, 0.4, 0.26, 'sine', 0.12]]); },
    error: function () { seq([[220, 0, 0.1, 'square', 0.09], [196, 0.11, 0.14, 'square', 0.08]]); },
    emoji: function () { tone(880, 0, 0.06, 'sine', 0.1, 1180); }
  };

  function updateMuteButtons() {
    var btns = document.querySelectorAll('.sound-btn');
    for (var i = 0; i < btns.length; i++) {
      var b = btns[i];
      b.textContent = muted ? '🔇' : '🔊';
      b.setAttribute('aria-label', muted ? '소리 켜기' : '소리 끄기');
      b.setAttribute('aria-pressed', muted ? 'true' : 'false');
    }
  }

  var ArcadeAudio = {
    isMuted: function () { return muted; },
    setMuted: function (m) {
      muted = !!m;
      try { window.localStorage.setItem(MUTE_KEY, muted ? '1' : '0'); } catch (e) {}
      updateMuteButtons();
    },
    toggleMute: function () {
      ArcadeAudio.setMuted(!muted);
      if (!muted) ArcadeAudio.play('pop');
    },
    play: function (name) {
      if (muted) return;
      var fn = SOUNDS[name];
      if (fn) { try { fn(); } catch (e) {} }
    },
    bindMuteButton: function (btn) {
      if (!btn || btn.__arcadeBound) return;
      btn.__arcadeBound = true;
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        ArcadeAudio.toggleMute();
      });
      updateMuteButtons();
    },
    bindMuteButtons: function () {
      var btns = document.querySelectorAll('.sound-btn');
      for (var i = 0; i < btns.length; i++) ArcadeAudio.bindMuteButton(btns[i]);
      updateMuteButtons();
    }
  };

  window.ArcadeAudio = ArcadeAudio;

  // 공통 클릭 효과음: [data-sfx] 속성이 있는 요소
  document.addEventListener('click', function (e) {
    var target = e.target && e.target.closest ? e.target.closest('[data-sfx]') : null;
    if (!target) return;
    var name = target.getAttribute('data-sfx');
    if (name && name !== 'none') ArcadeAudio.play(name);
  }, true);

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { ArcadeAudio.bindMuteButtons(); });
  } else {
    ArcadeAudio.bindMuteButtons();
  }
  window.addEventListener('pageshow', function () { updateMuteButtons(); });
})();
