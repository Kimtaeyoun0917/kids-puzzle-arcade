/*
 * 별빛 퍼즐 아케이드 — 실시간 2인 통신 모듈
 * ============================================================
 * - 기본: PeerJS(WebRTC, CDN 로드 → 실패 시 vendor 내장본) + 4자리 방 코드
 * - config.js 의 FIREBASE_DB_URL 이 설정되면 Firebase Realtime Database
 *   REST + SSE 로 같은 인터페이스를 사용해 통신합니다.
 * - 제공 기능:
 *   · 방 만들기 / 4자리 코드로 참가 (닉네임 아이1/아이2 빠른 선택)
 *   · 연결 상태 표시 · 끊김 시 자동 재연결 · 핑/와치독
 *   · 서로의 준비(ready) 상태 · 이모지 리액션(떠오르는 이모지 + 소리)
 *   · 게임용 커스텀 메시지 send(type, data) / on('message', ...)
 *
 * 사용 예)
 *   const s = await ArcadeMP.host('1234', {name:'아이1', color:'#ff6fa8'}, {gameId:'star-reflex'});
 *   s.on('message', ({type, data}) => { ... });
 *   s.send('sr:tap', {ms: 231});
 *   s.setReady(true);
 *   s.leave();
 */
(function () {
  'use strict';

  var CFG = window.ARCADE_CONFIG || {};
  var SCRIPT_BASE = '';
  try {
    if (document.currentScript && document.currentScript.src) {
      SCRIPT_BASE = new URL('.', document.currentScript.src).href;
    }
  } catch (e) { SCRIPT_BASE = ''; }

  var BUILTIN = { _hello: 1, _welcome: 1, _ready: 1, _emoji: 1, _ping: 1, _pong: 1, _bye: 1 };

  var EMOJIS = ['😆', '🥰', '😱', '👏', '🍬', '⭐', '💪', '😴'];
  var BAR_EMOJIS = ['😆', '🥰', '👏', '😱'];

  function esc(s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function useFirebase() {
    var u = CFG.FIREBASE_DB_URL;
    return typeof u === 'string' && /^https?:\/\//i.test(u) && u.replace(/\/+$/, '').length > 12;
  }

  // 테스트·같은 기기 두 창 확인용 로컬 루프백 (?mp=loopback 또는 config.TRANSPORT==='loopback')
  // 실제 기본 통신은 PeerJS(WebRTC)이며, 이 값이 없으면 절대 쓰이지 않는다.
  function loopbackRequested() {
    try {
      if (CFG.TRANSPORT === 'loopback') return true;
      if (typeof location !== 'undefined' && location.search) {
        var q = new URLSearchParams(location.search);
        return q.get('mp') === 'loopback';
      }
    } catch (e) {}
    return false;
  }

  function colorForName(name, fallback) {
    var n = String(name || '').trim();
    if (CFG.PLAYER_COLORS && CFG.PLAYER_COLORS[n]) return CFG.PLAYER_COLORS[n];
    if (/아이1|핑크|분홍|공주/.test(n)) return '#ff6fa8';
    if (/아이2|파랑|블루|파란/.test(n)) return '#4f9dff';
    return fallback || '#ff6fa8';
  }

  function mkError(code, message) {
    var e = new Error(message || code || 'error');
    e.code = code || 'error';
    return e;
  }

  /* ------------------------------------------------------------------
   * PeerJS 로더 (CDN → 다른 CDN → 내장 vendor)
   * ------------------------------------------------------------------ */
  var peerPromise = null;
  function loadPeerJS() {
    if (window.Peer) return Promise.resolve(window.Peer);
    if (peerPromise) return peerPromise;
    var urls = [];
    if (CFG.PEERJS_CDN_URLS && CFG.PEERJS_CDN_URLS.length) {
      for (var i = 0; i < CFG.PEERJS_CDN_URLS.length; i++) urls.push(CFG.PEERJS_CDN_URLS[i]);
    } else {
      urls.push('https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js');
    }
    if (SCRIPT_BASE) urls.push(SCRIPT_BASE + 'vendor/peerjs.min.js');

    peerPromise = new Promise(function (resolve, reject) {
      var idx = 0;
      function tryNext() {
        if (window.Peer) return resolve(window.Peer);
        if (idx >= urls.length) {
          peerPromise = null;
          return reject(mkError('no-peerjs', 'PeerJS를 불러오지 못했어요'));
        }
        var url = urls[idx++];
        var s = document.createElement('script');
        var settled = false;
        var timer = setTimeout(function () {
          if (settled) return;
          settled = true;
          if (s.parentNode) s.parentNode.removeChild(s);
          tryNext();
        }, 4500);
        s.src = url;
        s.async = true;
        s.onload = function () {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          if (window.Peer) resolve(window.Peer);
          else tryNext();
        };
        s.onerror = function () {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          if (s.parentNode) s.parentNode.removeChild(s);
          tryNext();
        };
        document.head.appendChild(s);
      }
      tryNext();
    });
    return peerPromise;
  }

  /* ------------------------------------------------------------------
   * 떠오르는 이모지
   * ------------------------------------------------------------------ */
  function showFloatingEmoji(emoji, who) {
    try {
      var el = document.createElement('div');
      el.className = 'float-emoji';
      el.innerHTML = esc(emoji) + (who && who.name ? '<small>' + esc(who.name) + '</small>' : '');
      el.style.left = (34 + Math.random() * 32) + '%';
      document.body.appendChild(el);
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 1600);
    } catch (e) {}
  }

  /* ------------------------------------------------------------------
   * Session
   * ------------------------------------------------------------------ */
  function Session(opts) {
    opts = opts || {};
    this.gameId = opts.gameId || 'arcade';
    this.role = opts.role === 'guest' ? 'guest' : 'host';
    this.code = String(opts.code || '').replace(/\D/g, '').slice(0, 4);
    this.me = {
      name: String((opts.me && opts.me.name) || '아이1').trim().slice(0, 8) || '아이1',
      color: (opts.me && opts.me.color) || colorForName((opts.me && opts.me.name) || '아이1', this.role === 'host' ? '#ff6fa8' : '#4f9dff')
    };
    this.transport = opts.transport || (loopbackRequested() ? 'loopback' : (useFirebase() ? 'firebase' : 'peerjs'));
    this.peerInfo = null;
    this.peerOnline = false;
    this.peerReady = false;
    this.myReady = false;
    this.status = 'idle';
    this.statusDetail = '';
    this.isHost = this.role === 'host';
    this.closed = false;

    this._listeners = {};
    this._peer = null;
    this._conn = null;
    this._lastRecv = 0;
    this._lastSend = 0;
    this._watchdog = null;
    this._reconnectTimer = null;
    this._reconnectAttempts = 0;
    this._resolveReady = null;
    this._wasAllReady = false;
    this._reconnectedFlag = false;
    this._hadPeer = false;
    this._peerJsMod = null;
    this._loop = null;

    // Firebase transport state
    this._fbBase = '';
    this._fbClientId = '';
    this._fbRoomUrl = '';
    this._fbES = { players: null, messages: null };
    this._fbPlayers = {};
    this._fbMessages = {};
    this._fbSeenMsg = {};
    this._fbJoinTs = 0;
    this._fbHeartbeat = null;
    this._fbPresenceTimer = null;

    this._onVisible = null;
  }

  Session.prototype.on = function (evt, fn) {
    if (!this._listeners[evt]) this._listeners[evt] = [];
    this._listeners[evt].push(fn);
    var self = this;
    return function () { self.off(evt, fn); };
  };

  Session.prototype.off = function (evt, fn) {
    var arr = this._listeners[evt];
    if (!arr) return;
    var i = arr.indexOf(fn);
    if (i >= 0) arr.splice(i, 1);
  };

  Session.prototype._emit = function (evt, data) {
    var arr = this._listeners[evt];
    if (!arr || !arr.length) return;
    var copy = arr.slice();
    for (var i = 0; i < copy.length; i++) {
      try { copy[i](data); } catch (e) { console.error(e); }
    }
  };

  Session.prototype._setStatus = function (status, detail) {
    var changed = this.status !== status || this.statusDetail !== (detail || '');
    this.status = status;
    this.statusDetail = detail || '';
    if (changed) this._emit('status', { status: status, detail: this.statusDetail });
  };

  Session.prototype.bothReady = function () {
    return !!(this.myReady && this.peerReady && this.peerOnline && this.status === 'connected');
  };

  Session.prototype._emitReady = function () {
    this._emit('ready', {
      myReady: this.myReady,
      peerReady: this.peerReady,
      bothReady: this.bothReady()
    });
    var both = this.bothReady();
    if (both && !this._wasAllReady) {
      this._wasAllReady = true;
      this._emit('allReady', {});
    } else if (!both) {
      this._wasAllReady = false;
    }
  };

  Session.prototype._setPeerInfo = function (info, online) {
    if (!info) return;
    var changed = !this.peerInfo || this.peerInfo.name !== info.name || this.peerInfo.color !== info.color;
    this.peerInfo = {
      name: String(info.name || '친구').trim().slice(0, 8) || '친구',
      color: info.color || colorForName(info.name, '#4f9dff')
    };
    this.peerOnline = !!online;
    if (changed || online) this._emit('peer', { peer: this.peerInfo, online: this.peerOnline });
  };

  Session.prototype._markConnected = function () {
    clearTimeout(this._reconnectTimer);
    this._reconnectTimer = null;
    this._reconnectAttempts = 0;
    this._wasAllReady = false;
    this.peerOnline = true;
    this._setStatus('connected');
  };

  /* ----------------------- 공통 수신 처리 ----------------------- */
  Session.prototype._onData = function (msg) {
    if (!msg || typeof msg !== 'object') return;
    this._lastRecv = Date.now();
    var t = msg.t;
    if (t === '_ping') {
      if (this.role === 'host') this._sendRaw({ t: '_pong' });
      return;
    }
    if (t === '_pong') return;
    if (t === '_bye') {
      this._handlePeerBye();
      return;
    }
    if (t === '_hello') {
      // 호스트가 게스트의 인사(_hello)를 받음
      if (this.role === 'host') {
        var wasReconnected = this._hadPeer || this._reconnectedFlag;
        this._setPeerInfo(msg.me, true);
        this.peerReady = !!msg.ready;
        this.peerOnline = true;
        this._hadPeer = true;
        this._reconnectedFlag = false;
        var myWelcome = { t: '_welcome', me: this.me, ready: this.myReady, gameId: this.gameId, ts: Date.now() };
        this._sendRaw(myWelcome);
        this._markConnected();
        this._emit('peerJoin', { name: this.peerInfo.name, color: this.peerInfo.color, reconnected: wasReconnected });
        this._emitReady();
      }
      return;
    }
    if (t === '_welcome') {
      // 게스트가 호스트의 환영(_welcome)을 받음
      if (this.role === 'guest') {
        var wasConn = this._hadPeer || this._reconnectedFlag;
        if (msg.gameId && msg.gameId !== this.gameId) {
          this._emit('warning', { code: 'game-mismatch', message: '상대가 다른 게임 방에 있어요!' });
        }
        this._setPeerInfo(msg.me, true);
        this.peerReady = !!msg.ready;
        this.peerOnline = true;
        this._hadPeer = true;
        this._reconnectedFlag = false;
        this._joinPending = false;
        this._markConnected();
        var self = this;
        if (this._resolveReady) {
          var r = this._resolveReady;
          this._resolveReady = null;
          r(this);
        }
        this._emit('peerJoin', { name: this.peerInfo.name, color: this.peerInfo.color, reconnected: wasConn });
        this._emitReady();
        // 내 준비 상태를 다시 알려 준다
        if (this.myReady) this._sendRaw({ t: '_ready', ready: true });
        return;
      }
      return;
    }
    if (t === '_ready') {
      var nr = !!msg.ready;
      if (this.peerReady !== nr) {
        this.peerReady = nr;
        this._emit('peerReady', { ready: nr });
        this._emitReady();
      }
      return;
    }
    if (t === '_emoji') {
      if (msg.emoji) {
        ArcadeAudio.play('emoji');
        showFloatingEmoji(msg.emoji, this.peerInfo || { name: '' });
        this._emit('emoji', { emoji: msg.emoji, from: 'peer' });
      }
      return;
    }
    if (BUILTIN[t]) return;
    // 사용자(게임) 메시지
    this._emit('message', { type: t, data: msg.d, from: msg.from || 'peer', ts: msg.ts || Date.now() });
  };

  Session.prototype._handlePeerBye = function () {
    this.peerOnline = false;
    this.peerReady = false;
    this._hadPeer = false;
    this._reconnectedFlag = false;
    var name = this.peerInfo ? this.peerInfo.name : '상대';
    if (this._conn) {
      try { this._conn.close(); } catch (e) {}
      this._conn = null;
    }
    if (this.role === 'host') {
      this._setStatus('waiting', '상대가 나갔어요');
    } else {
      this._setStatus('error', '호스트가 나갔어요');
    }
    this._emit('peerBye', { name: name });
    this._emitReady();
  };

  Session.prototype._onConnLost = function () {
    if (this.closed) return;
    if (this._joinPending && !this._hadPeer) return; // 아직 첫 연결 전(참가 실패 처리 중)
    this.peerOnline = false;
    this.peerReady = false;
    this._wasAllReady = false;
    this._conn = null;
    this._reconnectedFlag = this._hadPeer;
    if (this.role === 'host') {
      this._setStatus('waiting', '연결이 끊겨 다시 기다리는 중');
      this._emit('peerLeave', { temporary: true });
      this._emitReady();
    } else {
      this._setStatus('reconnecting', '다시 연결 중...');
      this._emit('peerLeave', { temporary: true });
      this._emitReady();
      if (this.transport === 'peerjs') this._scheduleGuestReconnect();
    }
  };

  /* ----------------------- PeerJS: 호스트 ----------------------- */
  Session.prototype._startPeerHost = function () {
    var self = this;
    return new Promise(function (resolve, reject) {
      loadPeerJS().then(function (Peer) {
        self._peerJsMod = Peer;
        var prefix = CFG.ROOM_ID_PREFIX || 'kpa1-';
        var hostId = prefix + self.code;
        var peer;
        try {
          peer = new Peer(hostId, {
            debug: 0,
            config: { iceServers: CFG.ICE_SERVERS || [{ urls: 'stun:stun.l.google.com:19302' }] }
          });
        } catch (e) {
          self._setStatus('error', '연결을 시작하지 못했어요');
          return reject(mkError('peer-init', '연결을 시작하지 못했어요'));
        }
        self._peer = peer;
        self._setStatus('opening', '방을 여는 중...');
        var opened = false;

        peer.on('open', function () {
          if (self.closed) return;
          opened = true;
          self._setStatus('waiting', '상대를 기다리는 중...');
          self._startWatchdog();
          resolve(self);
        });

        peer.on('connection', function (conn) {
          if (self.closed) { try { conn.close(); } catch (e) {} return; }
          self._attachHostConn(conn);
        });

        peer.on('disconnected', function () {
          if (self.closed) return;
          self._setStatus(self._conn && self._conn.open ? 'connected' : 'waiting', '시그널 다시 연결 중...');
          if (!self._conn || !self._conn.open) self._setStatus('reconnecting', '방 연결을 다시 잡는 중...');
          setTimeout(function () {
            if (self.closed || !self._peer || self._peer.destroyed) return;
            try { self._peer.reconnect(); } catch (e) {}
          }, 1200);
        });

        peer.on('error', function (err) {
          var code = (err && err.type) || 'error';
          if (!opened) {
            if (code === 'unavailable-id') {
              self._setStatus('error', '이미 쓰고 있는 코드');
              reject(mkError('unavailable-id'));
            } else if (code === 'network' || code === 'server-error' || code === 'socket-error' || code === 'webrtc') {
              self._setStatus('error', '인터넷 연결 오류');
              reject(mkError('network'));
            } else {
              self._setStatus('error', code);
              reject(mkError(code));
            }
            return;
          }
          // 이미 열린 뒤의 소켓 오류 → 재연결 시도
          if (code === 'network' || code === 'disconnected' || code === 'socket-error' || code === 'server-error') {
            self._setStatus(self._conn && self._conn.open ? 'connected' : 'reconnecting', '다시 연결 중...');
            setTimeout(function () {
              if (self.closed || !self._peer || self._peer.destroyed) return;
              try { self._peer.reconnect(); } catch (e) {}
            }, 1500);
          } else {
            self._emit('warning', { code: code, message: (err && err.message) || code });
          }
        });
      }).catch(function (err) {
        self._setStatus('error', 'PeerJS를 불러오지 못했어요');
        reject(err);
      });
    });
  };

  Session.prototype._attachHostConn = function (conn) {
    var self = this;
    if (this._conn && this._conn !== conn) {
      var old = this._conn;
      this._conn = null;
      try { old.close(); } catch (e) {}
    }
    this._conn = conn;
    conn.on('open', function () {
      if (self.closed || self._conn !== conn) { try { conn.close(); } catch (e) {} return; }
      self._lastRecv = Date.now();
    });
    conn.on('data', function (data) {
      if (self._conn !== conn) return;
      self._onData(data);
    });
    conn.on('close', function () {
      if (self._conn !== conn) return;
      self._onConnLost();
    });
    conn.on('error', function () {
      if (self._conn !== conn) return;
      self._onConnLost();
    });
  };

  /* ----------------------- PeerJS: 게스트 ----------------------- */
  Session.prototype._createGuestPeer = function () {
    var self = this;
    return loadPeerJS().then(function (Peer) {
      self._peerJsMod = Peer;
      return new Promise(function (resolve, reject) {
        var peer;
        try {
          peer = new Peer(undefined, {
            debug: 0,
            config: { iceServers: CFG.ICE_SERVERS || [{ urls: 'stun:stun.l.google.com:19302' }] }
          });
        } catch (e) { return reject(mkError('peer-init')); }
        self._peer = peer;
        var opened = false;
        var timer = setTimeout(function () {
          if (opened) return;
          opened = true;
          reject(mkError('network'));
        }, 10000);
        peer.on('open', function () {
          if (opened) { return; }
          opened = true;
          clearTimeout(timer);
          resolve(peer);
        });
        peer.on('error', function (err) {
          var code = (err && err.type) || 'error';
          if (!opened) {
            opened = true;
            clearTimeout(timer);
            reject(mkError(code === 'network' || code === 'server-error' || code === 'socket-error' ? 'network' : code));
            return;
          }
          if (self._joinLateError) self._joinLateError(code);
          if (code === 'network' || code === 'disconnected' || code === 'socket-error' || code === 'server-error') {
            setTimeout(function () {
              if (self.closed || !self._peer || self._peer.destroyed) return;
              try { self._peer.reconnect(); } catch (e) {}
            }, 1500);
          }
        });
      });
    });
  };

  Session.prototype._startPeerJoin = function () {
    var self = this;
    this._joinPending = true;
    return new Promise(function (resolve, reject) {
      var settled = false;
      function abortJoin() {
        self._joinPending = false;
        self._joinLateError = null;
        if (self._conn) { var c = self._conn; self._conn = null; try { c.close(); } catch (e) {} }
        if (self._peer) { try { self._peer.destroy(); } catch (e) {} self._peer = null; }
      }
      var timer = setTimeout(function () {
        if (settled) return;
        settled = true;
        self._resolveReady = null;
        self._setStatus('error', '시간이 초과됐어요');
        abortJoin();
        reject(mkError('timeout'));
      }, 15000);
      function finish(err) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        self._resolveReady = null;
        if (err) { abortJoin(); reject(err); }
      }
      self._resolveReady = function (session) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        self._joinPending = false;
        self._joinLateError = null;
        resolve(session);
      };
      self._setStatus('opening', '방을 찾는 중...');
      self._createGuestPeer().then(function () {
        if (self.closed) return finish(mkError('closed'));
        self._connectGuestConn();
      }).catch(function (err) {
        self._setStatus('error', '인터넷 연결을 확인해 주세요');
        finish(err);
      });
      // peer-unavailable 오류를 잡기 위한 리스너 (peer 생성 후에도 peer.on('error')에 걸림)
      self._joinLateError = function (code) {
        if (settled) return;
        finish(mkError(code));
      };
    });
  };

  Session.prototype._connectGuestConn = function () {
    var self = this;
    if (this.closed || !this._peer || this._peer.destroyed || !window.Peer) return;
    var prefix = CFG.ROOM_ID_PREFIX || 'kpa1-';
    var hostId = prefix + this.code;
    var old = this._conn;
    this._conn = null;
    if (old) { try { old.close(); } catch (e) {} }
    var conn;
    try {
      conn = this._peer.connect(hostId, { reliable: true, serialization: 'json' });
    } catch (e) {
      if (this._joinLateError) this._joinLateError('network');
      return;
    }
    this._conn = conn;
    var opened = false;
    conn.on('open', function () {
      if (self.closed || self._conn !== conn) { try { conn.close(); } catch (e) {} return; }
      opened = true;
      self._lastRecv = Date.now();
      self._startWatchdog();
      self._setStatus(self._hadPeer ? 'reconnecting' : 'connecting', '연결하는 중...');
      self._sendRaw({ t: '_hello', me: self.me, ready: self.myReady, gameId: self.gameId, ts: Date.now() });
    });
    conn.on('data', function (data) {
      if (self._conn !== conn) return;
      self._onData(data);
    });
    conn.on('close', function () {
      if (self._conn !== conn) return;
      self._onConnLost();
    });
    conn.on('error', function (err) {
      if (self._conn !== conn) return;
      var code = (err && err.type) || '';
      if (code === 'peer-unavailable') {
        if (self._joinLateError) self._joinLateError('peer-unavailable');
      }
      self._onConnLost();
    });
  };

  Session.prototype._scheduleGuestReconnect = function () {
    var self = this;
    if (this.closed || this._reconnectTimer) return;
    this._reconnectAttempts = 0;
    function schedule() {
      if (self.closed || self._reconnectTimer) return;
      self._reconnectTimer = setTimeout(attempt, 1800);
    }
    function attempt() {
      self._reconnectTimer = null;
      if (self.closed) return;
      if (self.status === 'connected' && self._conn && self._conn.open) return;
      self._reconnectAttempts++;
      if (self._reconnectAttempts > 35) {
        self._setStatus('error', '다시 연결하지 못했어요');
        self._emit('error', mkError('reconnect-failed', '다시 연결하지 못했어요'));
        return;
      }
      if (!self._peer || self._peer.destroyed) {
        self._createGuestPeer().then(function () { self._connectGuestConn(); schedule(); }).catch(schedule);
      } else {
        if (self._peer.disconnected) { try { self._peer.reconnect(); } catch (e) {} }
        self._connectGuestConn();
        schedule();
      }
    }
    this._reconnectTimer = setTimeout(attempt, 1500);
  };

  /* ----------------------- 와치독(핑) ----------------------- */
  Session.prototype._startWatchdog = function () {
    if (this._watchdog) return;
    var self = this;
    this._watchdog = setInterval(function () {
      if (self.closed) return;
      var now = Date.now();
      if (self.transport === 'peerjs') {
        if (self._conn && self._conn.open) {
          if (now - self._lastSend > 2500) {
            self._sendRaw({ t: '_ping' });
            self._lastSend = now;
          }
          if (self.status === 'connected' && now - self._lastRecv > 12000) {
            // 데이터가 오래 안 옴 → 연결이 죽은 것으로 판단
            if (self.role === 'host') {
              try { self._conn.close(); } catch (e) {}
            } else {
              var c = self._conn;
              self._conn = null;
              try { c.close(); } catch (e) {}
              self._onConnLost();
            }
          }
        }
      }
    }, 2500);
  };

  /* ----------------------- Firebase RTDB (REST + SSE) ----------------------- */
  Session.prototype._fbInit = function () {
    this._fbBase = String(CFG.FIREBASE_DB_URL || '').replace(/\/+$/, '');
    this._fbClientId = 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    this._fbRoomUrl = this._fbBase + '/arcade_rooms/' + this.code;
    this._fbJoinTs = Date.now();
  };

  Session.prototype._fbFetch = function (url, opts) {
    opts = opts || {};
    opts.cache = 'no-store';
    return fetch(url, opts).then(function (r) {
      if (!r.ok) throw mkError('http-' + r.status);
      return r.text();
    });
  };

  Session.prototype._fbPresenceBody = function (online) {
    return JSON.stringify({
      id: this._fbClientId,
      name: this.me.name,
      color: this.me.color,
      role: this.role,
      ready: !!this.myReady,
      online: online !== false,
      lastSeen: Date.now()
    });
  };

  Session.prototype._fbUpdatePresence = function (online) {
    var self = this;
    var url = this._fbRoomUrl + '/players/' + this._fbClientId + '.json';
    return this._fbFetch(url, { method: 'PUT', body: this._fbPresenceBody(online) }).catch(function () {});
  };

  Session.prototype._fbStartHost = function () {
    var self = this;
    this._fbInit();
    this._setStatus('opening', '방을 여는 중...');
    var room = {
      meta: { gameId: this.gameId, hostId: this._fbClientId, createdAt: Date.now() },
      players: {},
      messages: {}
    };
    return this._fbFetch(this._fbRoomUrl + '.json', { method: 'PUT', body: JSON.stringify(room) })
      .then(function () {
        return self._fbUpdatePresence(true);
      })
      .then(function () {
        self._fbOpenStreams();
        self._setStatus('waiting', '상대를 기다리는 중...');
        self._startFirebaseHeartbeat();
        return self;
      })
      .catch(function (e) {
        self._setStatus('error', 'Firebase에 연결하지 못했어요');
        throw mkError(e && e.code === 'http-401' ? 'fb-auth' : 'network');
      });
  };

  Session.prototype._fbStartJoin = function () {
    var self = this;
    this._fbInit();
    this._setStatus('opening', '방을 찾는 중...');
    return this._fbFetch(this._fbRoomUrl + '/meta.json')
      .then(function (txt) {
        var meta;
        try { meta = JSON.parse(txt); } catch (e) { meta = null; }
        if (!meta) {
          self._setStatus('error', '방을 찾을 수 없어요');
          throw mkError('peer-unavailable');
        }
        if (meta.gameId && meta.gameId !== self.gameId) {
          self._emit('warning', { code: 'game-mismatch', message: '상대가 다른 게임 방에 있어요!' });
        }
        self._fbHostId = meta.hostId;
        return self._fbUpdatePresence(true);
      })
      .then(function () {
        // 호스트가 이미 방에 있으면 바로 연결 처리 (SSE 초기 이벤트에서도 처리)
        return new Promise(function (resolve, reject) {
          self._joinPending = true;
          var settled = false;
          var timer = setTimeout(function () {
            if (settled) return;
            settled = true;
            self._joinPending = false;
            self._resolveReady = null;
            if (self.status !== 'connected') {
              self._setStatus('error', '호스트를 찾지 못했어요');
              reject(mkError('timeout'));
            }
          }, 12000);
          self._resolveReady = function (session) {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            self._joinPending = false;
            resolve(session);
          };
          self._fbOpenStreams();
          self._startFirebaseHeartbeat();
        });
      })
      .catch(function (e) {
        if (!e || e.code !== 'peer-unavailable') self._setStatus('error', '연결하지 못했어요');
        throw e;
      });
  };

  Session.prototype._startFirebaseHeartbeat = function () {
    var self = this;
    if (this._fbHeartbeat) clearInterval(this._fbHeartbeat);
    this._fbHeartbeat = setInterval(function () {
      if (self.closed) return;
      self._fbUpdatePresence(true);
      self._fbEvalPlayers();
    }, 5000);
  };

  Session.prototype._fbOpenStreams = function () {
    var self = this;
    if (typeof EventSource === 'undefined') {
      this._emit('error', mkError('no-eventsource', '이 브라우저는 실시간 연결을 지원하지 않아요'));
      return;
    }
    function open(path, rootRef) {
      try {
        var es = new EventSource(self._fbRoomUrl + path + '.json');
        es.addEventListener('put', function (ev) { self._fbOnSse(rootRef, ev); });
        es.addEventListener('patch', function (ev) { self._fbOnSse(rootRef, ev); });
        es.onerror = function () {
          if (!self.closed && self.status === 'connected') self._setStatus('reconnecting', '다시 연결 중...');
        };
        return es;
      } catch (e) { return null; }
    }
    this._fbES.players = open('/players', 'players');
    this._fbES.messages = open('/messages', 'messages');
  };

  function deepPatch(target, data) {
    if (data === null || data === undefined) return data;
    if (typeof data !== 'object' || Array.isArray(data)) return data;
    var out = (target && typeof target === 'object' && !Array.isArray(target)) ? target : {};
    Object.keys(data).forEach(function (k) {
      if (k === '' || k === '/' || k === '.') return;
      var v = data[k];
      if (v === null) {
        delete out[k];
      } else if (typeof v === 'object' && !Array.isArray(v)) {
        out[k] = deepPatch(out[k], v);
      } else {
        out[k] = v;
      }
    });
    return out;
  }

  function applyPath(root, path, data) {
    var parts = String(path || '/').split('/').filter(Boolean);
    if (!parts.length) {
      if (data && typeof data === 'object' && !Array.isArray(data)) {
        // 루트 패치: 자식 병합
        var out = (root && typeof root === 'object') ? root : {};
        Object.keys(data).forEach(function (k) {
          var v = data[k];
          if (v === null) delete out[k];
          else if (v && typeof v === 'object' && !Array.isArray(v)) out[k] = deepPatch(out[k], v);
          else out[k] = v;
        });
        return out;
      }
      return data || {};
    }
    var cur = (root && typeof root === 'object') ? root : {};
    for (var i = 0; i < parts.length - 1; i++) {
      var p = parts[i];
      if (!cur[p] || typeof cur[p] !== 'object') cur[p] = {};
      cur = cur[p];
    }
    var last = parts[parts.length - 1];
    if (data === null) delete cur[last];
    else if (data && typeof data === 'object' && !Array.isArray(data)) cur[last] = deepPatch(cur[last], data);
    else cur[last] = data;
    return root || cur;
  }

  Session.prototype._fbOnSse = function (rootRef, ev) {
    if (this.closed) return;
    var payload;
    try { payload = JSON.parse(ev.data); } catch (e) { return; }
    if (!payload) return;
    if (rootRef === 'players') {
      this._fbPlayers = applyPath(this._fbPlayers, payload.path || '/', payload.data) || {};
      this._fbEvalPlayers();
    } else if (rootRef === 'messages') {
      this._fbMessages = applyPath(this._fbMessages, payload.path || '/', payload.data) || {};
      this._fbEvalMessages();
    }
  };

  Session.prototype._fbEvalPlayers = function () {
    var self = this;
    var players = this._fbPlayers || {};
    var peerEntry = null;
    var hostId = this._fbHostId || (players && (function () {
      var ids = Object.keys(players);
      for (var i = 0; i < ids.length; i++) if (players[ids[i]] && players[ids[i]].role === 'host') return ids[i];
      return null;
    })());
    if (this.role === 'host') {
      Object.keys(players).forEach(function (id) {
        if (id !== self._fbClientId && players[id] && players[id].role !== 'host') peerEntry = players[id];
      });
    } else {
      if (hostId && players[hostId]) peerEntry = players[hostId];
    }
    var now = Date.now();
    var online = !!(peerEntry && peerEntry.online !== false && (now - Number(peerEntry.lastSeen || 0) < 25000));

    if (peerEntry && online) {
      var wasOnline = this.peerOnline && this.status === 'connected';
      if (!wasOnline) {
        var wasReconn = this._hadPeer || this._reconnectedFlag;
        this._setPeerInfo({ name: peerEntry.name, color: peerEntry.color }, true);
        this.peerReady = !!peerEntry.ready;
        this.peerOnline = true;
        this._hadPeer = true;
        this._reconnectedFlag = false;
        this._markConnected();
        if (this._resolveReady) {
          var r = this._resolveReady;
          this._resolveReady = null;
          r(this);
        }
        if (this.role === 'guest' && this.myReady) this._sendRaw({ t: '_ready', ready: true });
        this._emit('peerJoin', { name: this.peerInfo.name, color: this.peerInfo.color, reconnected: wasReconn });
        this._emitReady();
      } else if (this.peerReady !== !!peerEntry.ready) {
        this.peerReady = !!peerEntry.ready;
        this._emit('peerReady', { ready: this.peerReady });
        this._emitReady();
      }
    } else if (this.peerOnline || this.status === 'connected') {
      this._onConnLost();
    }
  };

  Session.prototype._fbEvalMessages = function () {
    var msgs = this._fbMessages || {};
    var self = this;
    Object.keys(msgs).forEach(function (k) {
      var m = msgs[k];
      if (!m || typeof m !== 'object') return;
      var mid = m.id || k;
      if (self._fbSeenMsg[mid]) return;
      self._fbSeenMsg[mid] = true;
      if (m.from === self._fbClientId) return; // 내 메시지 에코 무시
      var ts = Number(m.ts || 0);
      if (ts && ts < self._fbJoinTs - 1500) return; // 입장 전 옛 메시지 무시
      self._onData({ t: m.t, d: m.d, from: m.from, ts: ts });
    });
  };

  Session.prototype._fbSend = function (obj) {
    if (this.closed || !this._fbRoomUrl) return false;
    var id = 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    var body = { id: id, from: this._fbClientId, t: obj.t, d: obj.d === undefined ? null : obj.d, ts: Date.now() };
    this._lastSend = Date.now();
    fetch(this._fbRoomUrl + '/messages/' + id + '.json', {
      method: 'PUT',
      cache: 'no-store',
      body: JSON.stringify(body)
    }).catch(function () {});
    return true;
  };

  Session.prototype._fbClose = function () {
    var self = this;
    if (this._fbHeartbeat) { clearInterval(this._fbHeartbeat); this._fbHeartbeat = null; }
    if (this._fbES.players) { try { this._fbES.players.close(); } catch (e) {} this._fbES.players = null; }
    if (this._fbES.messages) { try { this._fbES.messages.close(); } catch (e) {} this._fbES.messages = null; }
    if (this._fbRoomUrl && this._fbClientId) {
      var url = this._fbRoomUrl + (this.role === 'host' ? '.json' : '/players/' + this._fbClientId + '.json');
      try {
        fetch(url, { method: 'DELETE', keepalive: true }).catch(function () {});
      } catch (e) {}
    }
    void self;
  };

  /* ----------------------- 로컬 루프백(테스트·같은 기기) ----------------------- */
  Session.prototype._startLoopbackHost = function () {
    var self = this;
    return new Promise(function (resolve, reject) {
      if (typeof BroadcastChannel === 'undefined') return reject(mkError('no-broadcast', 'BroadcastChannel을 쓸 수 없어요'));
      var ch;
      try { ch = new BroadcastChannel('kpa_loop_' + self.code); } catch (e) { return reject(mkError('no-broadcast')); }
      var clientId = 'h' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      self._loop = { ch: ch, clientId: clientId, peerId: null };
      self._setStatus('opening', '방을 여는 중...');
      ch.onmessage = function (ev) { self._loopOnMessage(ev.data); };
      setTimeout(function () {
        if (self.closed) return;
        self._setStatus('waiting', '상대를 기다리는 중...');
        resolve(self);
      }, 130);
    });
  };

  Session.prototype._startLoopbackJoin = function () {
    var self = this;
    return new Promise(function (resolve, reject) {
      if (typeof BroadcastChannel === 'undefined') return reject(mkError('no-broadcast', 'BroadcastChannel을 쓸 수 없어요'));
      var ch;
      try { ch = new BroadcastChannel('kpa_loop_' + self.code); } catch (e) { return reject(mkError('no-broadcast')); }
      var clientId = 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      self._loop = { ch: ch, clientId: clientId, peerId: null, attempts: 0 };
      self._setStatus('opening', '방을 찾는 중...');
      var settled = false;
      ch.onmessage = function (ev) { self._loopOnMessage(ev.data); };
      var iv = null, timer = null;
      function hello() {
        if (settled || self.closed) return;
        self._loop.attempts++;
        if (self._loop.attempts > 1) self._setStatus('connecting', '방을 찾는 중...');
        try {
          ch.postMessage({ __loop: true, __sender: sideId(), __target: null, t: '_hello', me: self.me, ready: self.myReady, gameId: self.gameId, ts: Date.now() });
        } catch (e) {}
      }
      function sideId() { return self._loop ? self._loop.clientId : clientId; }
      self._resolveReady = function (session) {
        if (settled) return;
        settled = true;
        if (iv) clearInterval(iv);
        if (timer) clearTimeout(timer);
        resolve(session);
      };
      hello();
      iv = setInterval(hello, 420);
      timer = setTimeout(function () {
        if (settled) return;
        settled = true;
        clearInterval(iv);
        self._resolveReady = null;
        try { ch.close(); } catch (e) {}
        self._loop = null;
        self._setStatus('error', '방을 찾을 수 없어요');
        reject(mkError('peer-unavailable'));
      }, 2600);
    });
  };

  Session.prototype._loopOnMessage = function (d) {
    if (this.closed || !this._loop || !d || !d.__loop) return;
    if (d.__sender === this._loop.clientId) return;
    if (d.__target && d.__target !== this._loop.clientId) return;
    if (this.role === 'host') {
      if (d.t === '_hello') {
        if (this._loop.peerId && this._loop.peerId !== d.__sender) return;
        if (this._loop.peerId === d.__sender && this.status === 'connected') return;
        this._loop.peerId = d.__sender;
        this._onData(d);
      } else if (this._loop.peerId && d.__sender === this._loop.peerId) {
        this._onData(d);
      }
    } else {
      if (d.t === '_welcome') {
        this._loop.peerId = d.__sender;
        this._onData(d);
      } else if (this._loop.peerId && d.__sender === this._loop.peerId) {
        this._onData(d);
      }
    }
  };

  /* ----------------------- 공개 메서드 ----------------------- */
  Session.prototype._start = function () {
    if (this.transport === 'loopback') {
      return this.role === 'host' ? this._startLoopbackHost() : this._startLoopbackJoin();
    }
    if (this.transport === 'firebase') {
      return this.role === 'host' ? this._fbStartHost() : this._fbStartJoin();
    }
    return this.role === 'host' ? this._startPeerHost() : this._startPeerJoin();
  };

  Session.prototype.send = function (type, data) {
    if (this.closed) return false;
    if (!type || type.charAt(0) === '_') return false;
    return this._sendRaw({ t: type, d: data === undefined ? null : data, from: this.role, ts: Date.now() });
  };

  Session.prototype._sendRaw = function (msg) {
    if (this.closed) return false;
    if (this.transport === 'firebase') return this._fbSend(msg);
    if (this.transport === 'loopback') {
      if (!this._loop || !this._loop.ch) return false;
      try {
        var out = { __loop: true, __sender: this._loop.clientId, __target: this._loop.peerId || null };
        for (var k in msg) if (Object.prototype.hasOwnProperty.call(msg, k)) out[k] = msg[k];
        this._loop.ch.postMessage(out);
        this._lastSend = Date.now();
        return true;
      } catch (e) { return false; }
    }
    if (!this._conn || !this._conn.open) return false;
    try {
      this._conn.send(msg);
      this._lastSend = Date.now();
      return true;
    } catch (e) {
      return false;
    }
  };

  Session.prototype.setReady = function (ready) {
    ready = !!ready;
    if (this.myReady === ready) return;
    this.myReady = ready;
    this._sendRaw({ t: '_ready', ready: ready });
    if (this.transport === 'firebase') this._fbUpdatePresence(true);
    this._emitReady();
  };

  Session.prototype.sendEmoji = function (emoji) {
    if (!emoji) return;
    ArcadeAudio.play('emoji');
    showFloatingEmoji(emoji, this.me);
    this._sendRaw({ t: '_emoji', emoji: emoji });
    this._emit('emoji', { emoji: emoji, from: 'me' });
  };

  Session.prototype.leave = function () {
    if (this.closed) return;
    try { this._sendRaw({ t: '_bye' }); } catch (e) {}
    this.closed = true;
    if (this._watchdog) { clearInterval(this._watchdog); this._watchdog = null; }
    if (this._reconnectTimer) { clearTimeout(this._reconnectTimer); this._reconnectTimer = null; }
    if (this.transport === 'firebase') {
      this._fbClose();
    } else if (this.transport === 'loopback') {
      if (this._loop) { try { this._loop.ch.close(); } catch (e) {} this._loop = null; }
    } else {
      if (this._conn) { try { this._conn.close(); } catch (e) {} this._conn = null; }
      if (this._peer) { try { this._peer.destroy(); } catch (e) {} this._peer = null; }
    }
    this._setStatus('closed');
    this._emit('close', {});
  };

  /* ------------------------------------------------------------------
   * 상태 문구
   * ------------------------------------------------------------------ */
  function statusText(session) {
    var pname = session.peerInfo ? session.peerInfo.name : '상대';
    switch (session.status) {
      case 'idle': return '준비 중';
      case 'opening': return session._startLabel || '연결 중...';
      case 'waiting': return session.statusDetail || '상대를 기다리는 중...';
      case 'connecting': return '상대와 연결하는 중...';
      case 'connected': return pname + ' 연결됨';
      case 'reconnecting': return '다시 연결 중...';
      case 'error': return session.statusDetail || '연결 오류';
      case 'closed': return '종료됨';
      default: return session.status;
    }
  }

  function statusTextShort(session) {
    var pname = session.peerInfo ? session.peerInfo.name : '상대';
    switch (session.status) {
      case 'idle': return '준비 중';
      case 'opening': return '연결 중';
      case 'waiting': return '대기 중';
      case 'connecting': return '연결 중';
      case 'connected': return pname;
      case 'reconnecting': return '재연결...';
      case 'error': return '오류';
      case 'closed': return '종료됨';
      default: return session.status;
    }
  }

  function statusClass(status) {
    if (status === 'connected') return 'st-connected';
    if (status === 'opening' || status === 'connecting' || status === 'waiting') return 'st-connecting';
    if (status === 'reconnecting') return 'st-reconnecting';
    if (status === 'error') return 'st-error';
    return '';
  }

  function errorMessageFor(err) {
    var code = (err && (err.code || err.type || err.message)) || '';
    if (code === 'unavailable-id') return '이미 누군가 쓰고 있는 방 코드예요! 🎲 다른 코드로 다시 만들어 주세요.';
    if (code === 'peer-unavailable') return '방을 찾을 수 없어요. 4자리 코드를 다시 확인해 주세요!';
    if (code === 'timeout') return '연결 시간이 초과됐어요. 인터넷 연결과 코드를 확인해 주세요.';
    if (code === 'no-peerjs') return '통신 모듈을 불러오지 못했어요. 인터넷 연결을 확인해 주세요.';
    if (code === 'fb-auth') return 'Firebase 접근이 거부됐어요. (규칙 확인 필요)';
    if (code === 'network' || code === 'webrtc' || code === 'socket-error' || code === 'server-error') return '인터넷 연결을 확인해 주세요.';
    return '연결하지 못했어요. 인터넷 연결과 코드를 확인해 주세요.';
  }

  function randomRoomCode() {
    return String(1000 + Math.floor(Math.random() * 9000));
  }

  function avatarEmoji(name) {
    if (/아이1/.test(name)) return '🌸';
    if (/아이2/.test(name)) return '⭐';
    return (name || '?').slice(0, 1);
  }

  /* ------------------------------------------------------------------
   * 로비 UI
   * ------------------------------------------------------------------ */
  function openLobby(container, options) {
    options = options || {};
    var gameId = options.gameId || 'arcade';
    var saved = ArcadeStorage.getPlayer ? ArcadeStorage.getPlayer() : { name: '아이1', color: '#ff6fa8' };
    var myName = (saved && saved.name) || '아이1';
    var myColor = colorForName(myName, '#ff6fa8');
    var session = null;
    var started = false;
    var destroyed = false;
    var unsubs = [];
    var lastJoinSoundPeer = false;

    container.innerHTML =
      '<div class="mp-lobby">' +
        '<div class="mp-head">' + (options.icon || '🎮') + ' 2인 실시간 플레이</div>' +
        '<div class="mp-box">' +
          '<div class="mp-step-label">1. 내 이름을 골라요</div>' +
          '<div class="mp-nick-row">' +
            '<button type="button" class="mp-nick-btn pink" data-nick="아이1" data-sfx="tap">🌸 아이1</button>' +
            '<button type="button" class="mp-nick-btn blue" data-nick="아이2" data-sfx="tap">⭐ 아이2</button>' +
            '<input class="mp-nick-input" maxlength="6" placeholder="직접 입력" aria-label="내 이름" autocomplete="off">' +
          '</div>' +
        '</div>' +
        '<div class="mp-step mp-step-choose">' +
          '<div class="mp-box">' +
            '<div class="mp-step-label">2-A. 방을 만들면 이 코드가 생겨요</div>' +
            '<div class="mp-row">' +
              '<input class="mp-host-code" inputmode="numeric" pattern="[0-9]*" maxlength="4" aria-label="만들 방 4자리 코드" autocomplete="off">' +
              '<button class="mp-dice-btn" type="button" aria-label="코드 새로 뽑기" data-sfx="tap">🎲</button>' +
            '</div>' +
            '<div style="height:8px"></div>' +
            '<button class="btn btn-pink btn-block mp-host-btn" type="button" data-sfx="tap">🏠 이 코드로 방 만들기</button>' +
          '</div>' +
          '<div class="mp-or">또는</div>' +
          '<div class="mp-box">' +
            '<div class="mp-step-label">2-B. 상대가 알려준 코드를 넣어요</div>' +
            '<div class="mp-row">' +
              '<input class="mp-code-input" inputmode="numeric" pattern="[0-9]*" maxlength="4" placeholder="0000" aria-label="참가할 방 4자리 코드" autocomplete="off">' +
              '<button class="btn btn-blue mp-join-btn" type="button" data-sfx="tap">🚪 참가</button>' +
            '</div>' +
          '</div>' +
          '<div class="mp-msg" aria-live="polite"></div>' +
          '<div class="mp-hint">두 폰이 인터넷에 연결돼 있으면 바로 이어져요!</div>' +
        '</div>' +
        '<div class="mp-step mp-step-room hidden">' +
          '<div class="mp-box">' +
            '<div class="mp-room-code">방 코드 <b class="mp-code-show">----</b></div>' +
            '<div class="mp-players">' +
              '<div class="mp-player me"><span class="avatar"></span><span class="pname"></span><span class="pstate">나</span></div>' +
              '<div class="mp-vs">💫</div>' +
              '<div class="mp-player peer waiting"><span class="avatar">?</span><span class="pname">상대 기다리는 중...</span><span class="pstate">초대 중</span></div>' +
            '</div>' +
            '<div class="mp-status"><span class="dot"></span><span class="mp-status-text">연결 중...</span></div>' +
            '<button class="mp-ready-btn" type="button" data-sfx="tap">🙌 준비 완료!</button>' +
            '<div class="mp-hint mp-ready-hint">둘 다 준비되면 게임이 시작돼요!</div>' +
          '</div>' +
          '<div class="mp-emojis">' +
            EMOJIS.map(function (e) {
              return '<button type="button" class="mp-emoji-btn" data-emoji="' + e + '" aria-label="이모지 ' + e + '">' + e + '</button>';
            }).join('') +
          '</div>' +
          '<button class="btn btn-ghost mp-leave" type="button" data-sfx="tap">← 그만두기</button>' +
        '</div>' +
      '</div>';

    var root = container.querySelector('.mp-lobby');
    function scrollLobbyIntoView() {
      try {
        var y = container.getBoundingClientRect().top + window.pageYOffset - 64;
        if (y > 0) window.scrollTo({ top: y, behavior: 'smooth' });
      } catch (e) {}
    }
    scrollLobbyIntoView();
    var stepChoose = root.querySelector('.mp-step-choose');
    var stepRoom = root.querySelector('.mp-step-room');
    var nickBtns = root.querySelectorAll('.mp-nick-btn');
    var nickInput = root.querySelector('.mp-nick-input');
    var hostCode = root.querySelector('.mp-host-code');
    var diceBtn = root.querySelector('.mp-dice-btn');
    var hostBtn = root.querySelector('.mp-host-btn');
    var codeInput = root.querySelector('.mp-code-input');
    var joinBtn = root.querySelector('.mp-join-btn');
    var msgEl = root.querySelector('.mp-step-choose .mp-msg');
    var roomMsg = null;
    var codeShow = root.querySelector('.mp-code-show');
    var meCard = root.querySelector('.mp-player.me');
    var peerCard = root.querySelector('.mp-player.peer');
    var statusEl = root.querySelector('.mp-step-room .mp-status');
    var statusTextEl = root.querySelector('.mp-status-text');
    var readyBtn = root.querySelector('.mp-ready-btn');
    var readyHint = root.querySelector('.mp-ready-hint');
    var leaveBtn = root.querySelector('.mp-leave');

    function setMsg(text, ok) {
      msgEl.textContent = text || '';
      msgEl.className = 'mp-msg' + (ok ? ' ok' : '');
    }

    function refreshNick() {
      var n = nickInput.value.trim();
      if (n) myName = n;
      myColor = colorForName(myName, '#ff6fa8');
      for (var i = 0; i < nickBtns.length; i++) {
        nickBtns[i].classList.toggle('selected', nickBtns[i].getAttribute('data-nick') === myName);
      }
    }
    nickBtns.forEach(function (b) {
      b.addEventListener('click', function () {
        nickInput.value = b.getAttribute('data-nick');
        refreshNick();
      });
    });
    nickInput.addEventListener('input', function () {
      myName = nickInput.value.trim() || '아이1';
      myColor = colorForName(myName, '#ff6fa8');
      for (var i = 0; i < nickBtns.length; i++) {
        nickBtns[i].classList.toggle('selected', nickBtns[i].getAttribute('data-nick') === myName);
      }
    });
    if (saved && (saved.name === '아이1' || saved.name === '아이2')) {
      nickInput.value = saved.name;
      refreshNick();
    } else {
      nickInput.value = saved && saved.name ? saved.name : '';
      nickInput.placeholder = '직접 입력';
      refreshNick();
    }
    hostCode.value = randomRoomCode();
    diceBtn.addEventListener('click', function () {
      hostCode.value = randomRoomCode();
    });

    function cleanDigits(input, max) {
      input.value = String(input.value || '').replace(/\D/g, '').slice(0, max || 4);
    }
    hostCode.addEventListener('input', function () { cleanDigits(hostCode, 4); });
    codeInput.addEventListener('input', function () { cleanDigits(codeInput, 4); });

    function setBusy(busy) {
      hostBtn.disabled = busy;
      joinBtn.disabled = busy;
      diceBtn.disabled = busy;
      nickInput.disabled = busy;
      hostCode.disabled = busy;
      codeInput.disabled = busy;
      nickBtns.forEach(function (b) { b.disabled = busy; });
    }

    function renderMeCard() {
      var av = meCard.querySelector('.avatar');
      if (av) { av.textContent = avatarEmoji(session.me.name); av.style.background = session.me.color; }
      var nm = meCard.querySelector('.pname');
      if (nm) nm.textContent = session.me.name;
      meCard.classList.toggle('ready', !!session.myReady);
      var st = meCard.querySelector('.pstate');
      if (st) st.textContent = session.myReady ? '준비 완료!' : '나';
    }

    function renderPeerCard() {
      var av = peerCard.querySelector('.avatar');
      var nm = peerCard.querySelector('.pname');
      var st = peerCard.querySelector('.pstate');
      if (session.peerInfo && session.peerOnline) {
        peerCard.classList.remove('waiting');
        peerCard.classList.toggle('ready', !!session.peerReady);
        av.textContent = avatarEmoji(session.peerInfo.name);
        av.style.background = session.peerInfo.color;
        nm.textContent = session.peerInfo.name;
        st.textContent = session.peerReady ? '준비 완료!' : '접속됨';
      } else {
        peerCard.classList.add('waiting');
        peerCard.classList.remove('ready');
        av.textContent = '?';
        av.style.background = '#cfc4e6';
        nm.textContent = session.role === 'host' ? '상대 기다리는 중...' : '호스트 연결 중...';
        st.textContent = session.role === 'host' ? '초대 중' : '연결 중';
      }
    }

    function renderRoom() {
      if (!session) return;
      codeShow.textContent = session.code;
      renderMeCard();
      renderPeerCard();
      statusEl.className = 'mp-status ' + statusClass(session.status);
      statusTextEl.textContent = statusText(session);
      var both = session.bothReady();
      readyBtn.classList.toggle('on', !!session.myReady);
      readyBtn.textContent = session.myReady ? '✅ 준비 완료! (취소하려면 누르기)' : '🙌 준비 완료!';
      readyBtn.disabled = !(session.status === 'connected' || (session.myReady && session.peerOnline));
      if (both) {
        readyHint.textContent = '둘 다 준비 완료! 곧 시작해요 🎉';
      } else if (session.myReady && session.peerOnline) {
        readyHint.textContent = session.peerInfo ? session.peerInfo.name + ' 님이 준비할 차례예요!' : '상대가 준비할 차례예요!';
      } else if (session.peerReady) {
        readyHint.textContent = '이제 아래 준비 버튼을 눌러 주세요!';
      } else {
        readyHint.textContent = '둘 다 준비되면 게임이 시작돼요!';
      }
    }

    function attachSession(s) {
      session = s;
      session._startLabel = session.role === 'host' ? '방을 여는 중...' : '방을 찾는 중...';
      stepChoose.classList.add('hidden');
      stepRoom.classList.remove('hidden');
      renderRoom();
      scrollLobbyIntoView();

      unsubs.push(session.on('status', function () { renderRoom(); }));
      unsubs.push(session.on('peer', function () {
        if (session.peerOnline && !lastJoinSoundPeer) {
          ArcadeAudio.play('join');
          lastJoinSoundPeer = true;
        }
        if (!session.peerOnline) lastJoinSoundPeer = false;
        renderRoom();
      }));
      unsubs.push(session.on('peerJoin', function () { renderRoom(); }));
      unsubs.push(session.on('peerLeave', function () {
        if (!started) setMsg('');
        renderRoom();
      }));
      unsubs.push(session.on('peerBye', function (d) {
        lastJoinSoundPeer = false;
        ArcadeAudio.play('lose');
        renderRoom();
        if (session.role === 'guest') {
          readyHint.textContent = '호스트가 나갔어요. 그만두기를 눌러 처음으로 돌아가요.';
        } else {
          readyHint.textContent = (d && d.name ? d.name + ' 님이 나갔어요. 다시 초대 코드를 기다려요!' : '상대가 나갔어요. 다시 초대 코드를 기다려요!');
        }
      }));
      unsubs.push(session.on('ready', function () { renderRoom(); }));
      unsubs.push(session.on('error', function (e) {
        ArcadeAudio.play('error');
        readyHint.textContent = errorMessageFor(e);
      }));
      unsubs.push(session.on('allReady', function () {
        renderRoom();
        if (started || destroyed) return;
        started = true;
        ArcadeAudio.play('connect');
        setTimeout(function () {
          if (!destroyed && options.onStart) options.onStart(session);
        }, 420);
      }));

      // 방 UI 버튼
      readyBtn.addEventListener('click', function () {
        if (!session || session.closed) return;
        if (session.status !== 'connected' && !session.peerOnline) {
          ArcadeAudio.play('error');
          return;
        }
        session.setReady(!session.myReady);
        renderRoom();
      });
      leaveBtn.addEventListener('click', function () {
        if (destroyed) return;
        try { if (session) session.leave(); } catch (e) {}
        if (options.onCancel) {
          destroy();
          try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) {}
          options.onCancel();
        } else {
          stepRoom.classList.add('hidden');
          stepChoose.classList.remove('hidden');
          setBusy(false);
          session = null;
          started = false;
          lastJoinSoundPeer = false;
          scrollLobbyIntoView();
        }
      });
      root.querySelectorAll('.mp-emoji-btn').forEach(function (b) {
        b.addEventListener('click', function () {
          if (session) session.sendEmoji(b.getAttribute('data-emoji'));
        });
      });
    }

    hostBtn.addEventListener('click', function () {
      if (hostBtn.disabled) return;
      cleanDigits(hostCode, 4);
      if (hostCode.value.length !== 4) {
        setMsg('4자리 숫자 코드를 넣어 주세요!');
        ArcadeAudio.play('error');
        return;
      }
      var nm = nickInput.value.trim() || myName || '아이1';
      myName = nm;
      myColor = colorForName(myName, '#ff6fa8');
      ArcadeStorage.setPlayer({ name: myName, color: myColor });
      setMsg('방을 여는 중이에요...', true);
      setBusy(true);
      ArcadeMP.host(hostCode.value, { name: myName, color: myColor }, { gameId: gameId })
        .then(function (s) {
          if (destroyed) { s.leave(); return; }
          setBusy(false);
          setMsg('');
          attachSession(s);
        })
        .catch(function (err) {
          setBusy(false);
          ArcadeAudio.play('error');
          setMsg(errorMessageFor(err));
        });
    });

    joinBtn.addEventListener('click', function () {
      if (joinBtn.disabled) return;
      cleanDigits(codeInput, 4);
      if (codeInput.value.length !== 4) {
        setMsg('상대가 알려준 4자리 코드를 넣어 주세요!');
        ArcadeAudio.play('error');
        return;
      }
      var nm = nickInput.value.trim() || myName || '아이2';
      myName = nm;
      myColor = colorForName(myName, '#4f9dff');
      ArcadeStorage.setPlayer({ name: myName, color: myColor });
      setMsg('방을 찾는 중이에요...', true);
      setBusy(true);
      ArcadeMP.join(codeInput.value, { name: myName, color: myColor }, { gameId: gameId })
        .then(function (s) {
          if (destroyed) { s.leave(); return; }
          setBusy(false);
          setMsg('');
          attachSession(s);
        })
        .catch(function (err) {
          setBusy(false);
          ArcadeAudio.play('error');
          setMsg(errorMessageFor(err));
        });
    });

    codeInput.addEventListener('keydown', function (e) { if (e.key === 'Enter') joinBtn.click(); });
    hostCode.addEventListener('keydown', function (e) { if (e.key === 'Enter') hostBtn.click(); });
    nickInput.addEventListener('keydown', function (e) { if (e.key === 'Enter') hostCode.focus(); });

    function destroy() {
      if (destroyed) return;
      destroyed = true;
      unsubs.forEach(function (fn) { try { fn(); } catch (e) {} });
      unsubs = [];
      if (session && !session.closed) { try { session.leave(); } catch (e) {} }
    }

    return {
      destroy: destroy,
      getSession: function () { return session; }
    };
  }

  /* ------------------------------------------------------------------
   * 플레이 중 상단 바 (연결 상태 + 방 코드 + 이모지 + 나가기)
   * ------------------------------------------------------------------ */
  function mountPlayBar(container, session, opts) {
    opts = opts || {};
    if (!container || !session) return { destroy: function () {} };
    var unsubs = [];
    container.innerHTML =
      '<div class="mp-playbar">' +
        '<div class="mp-status"><span class="dot"></span><span class="mp-status-text"></span></div>' +
        '<span class="mp-room-pill">방 ' + esc(session.code) + '</span>' +
        BAR_EMOJIS.map(function (e) {
          return '<button type="button" class="mp-emoji-btn" data-emoji="' + e + '" aria-label="이모지 ' + e + '">' + e + '</button>';
        }).join('') +
        '<button type="button" class="mp-leave-btn">나가기</button>' +
      '</div>';
    var bar = container.querySelector('.mp-playbar');
    var statusEl = bar.querySelector('.mp-status');
    var statusTextEl = bar.querySelector('.mp-status-text');

    function render() {
      if (session.closed) {
        statusEl.className = 'mp-status st-error';
        statusTextEl.textContent = '종료됨';
        return;
      }
      statusEl.className = 'mp-status ' + statusClass(session.status);
      statusTextEl.textContent = statusTextShort(session);
    }
    render();
    unsubs.push(session.on('status', render));
    unsubs.push(session.on('peer', render));
    unsubs.push(session.on('peerJoin', render));

    bar.querySelectorAll('.mp-emoji-btn').forEach(function (b) {
      b.addEventListener('click', function () {
        session.sendEmoji(b.getAttribute('data-emoji'));
      });
    });
    bar.querySelector('.mp-leave-btn').addEventListener('click', function () {
      if (opts.onLeave) {
        opts.onLeave();
      } else {
        session.leave();
      }
    });
    return {
      destroy: function () {
        unsubs.forEach(function (fn) { try { fn(); } catch (e) {} });
        container.innerHTML = '';
      }
    };
  }

  /* ------------------------------------------------------------------
   * 공개 API
   * ------------------------------------------------------------------ */
  function host(code, me, opts) {
    opts = opts || {};
    var s = new Session({ role: 'host', code: code, me: me, gameId: opts.gameId, transport: opts.transport });
    return s._start();
  }

  function join(code, me, opts) {
    opts = opts || {};
    var s = new Session({ role: 'guest', code: code, me: me, gameId: opts.gameId, transport: opts.transport });
    return s._start();
  }

  window.ArcadeMP = {
    EMOJIS: EMOJIS,
    BAR_EMOJIS: BAR_EMOJIS,
    Session: Session,
    host: host,
    join: join,
    openLobby: openLobby,
    mountPlayBar: mountPlayBar,
    showFloatingEmoji: showFloatingEmoji,
    colorForName: colorForName,
    statusText: statusText,
    randomRoomCode: randomRoomCode,
    errorMessageFor: errorMessageFor,
    useFirebase: useFirebase
  };
})();
