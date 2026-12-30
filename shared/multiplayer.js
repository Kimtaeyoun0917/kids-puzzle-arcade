/*
 * 별빛 퍼즐 아케이드 — 실시간 2~6인 통신 모듈 (v1.3.0)
 * ============================================================
 * - 기본: PeerJS(WebRTC, CDN 로드 → 실패 시 vendor 내장본) + 4자리 초대코드
 * - config.js 의 FIREBASE_DB_URL 이 설정되면 Firebase Realtime Database
 *   REST + SSE 로 같은 인터페이스를 사용해 통신합니다.
 * - 구조: 스타(Star) 토폴로지 — 방장(Host) 1명 + 게스트 최대 5명 = 최대 6명(MAX_PLAYERS)
 *   · 방장이 모든 게스트 연결을 관리하고, 상태·이벤트·순위표를 전원에게 브로드캐스트
 *   · 게스트는 방장에게만 보내고, 방장이 전원에게 중계 (기존 2인 호환 유지)
 * - 제공 기능:
 *   · 초대코드 방 만들기 / 코드·초대 링크(?room=CODE)로 참가
 *   · 6칸 참여자 로비 (닉네임·아바타·색상·방장 왕관·준비 완료·연결 상태)
 *   · 정원 6명 (7번째 입장 거절: "방이 가득 찼어요 (최대 6명)")
 *   · 연결 상태 표시 · 끊김 시 자동 재연결 · 핑/와치독
 *   · 이모지 리액션 · 게임용 커스텀 메시지 send / sendTo / broadcast
 *   · 실시간 순위표(1~6위) 공통 UI: mountLeaderboard()
 *
 * 사용 예)
 *   const s = await ArcadeMP.host('1234', {name:'아이1', color:'#ff6fa8'}, {gameId:'star-reflex'});
 *   s.on('message', ({type, data, from}) => { ... });
 *   s.send('sr:tap', {ms: 231});          // 게스트→방장 / 방장→전원 브로드캐스트
 *   s.sendTo(guestId, 'sr:pong', {...});  // 방장→특정 게스트
 *   s.getPlayers();                        // [{id,name,color,ready,isHost,online}]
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

  var MAX_PLAYERS = 6;
  var MAX_GUESTS = MAX_PLAYERS - 1;
  var FULL_MESSAGE = '방이 가득 찼어요 (최대 6명)';

  var BUILTIN = { _hello: 1, _welcome: 1, _ready: 1, _emoji: 1, _ping: 1, _pong: 1, _bye: 1, _full: 1, _players: 1, _start: 1 };

  var EMOJIS = ['😆', '🥰', '😱', '👏', '🍬', '⭐', '💪', '😴'];
  var BAR_EMOJIS = ['😆', '🥰', '👏', '😱'];
  var AVATARS = ['🌸', '⭐', '🍀', '🔥', '💎', '🐣'];
  var PALETTE = ['#ff6fa8', '#4f9dff', '#ffb020', '#36c26e', '#a06bff', '#ff7a45'];

  function esc(s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function clampName(n) {
    return String(n === undefined || n === null ? '' : n).trim().slice(0, 8);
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

  function uid(prefix) {
    return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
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
   * Session (방장 1 + 게스트 최대 5)
   * ------------------------------------------------------------------ */
  function Session(opts) {
    opts = opts || {};
    this.gameId = opts.gameId || 'arcade';
    this.role = opts.role === 'guest' ? 'guest' : 'host';
    this.code = String(opts.code || '').replace(/[^0-9A-Za-z]/g, '').toUpperCase().slice(0, 6);
    var myName = clampName(opts.me && opts.me.name) || (this.role === 'host' ? '아이1' : '친구');
    this.me = {
      id: this.role === 'host' ? 'host' : uid('g'),
      name: myName,
      color: (opts.me && opts.me.color) || colorForName(myName, this.role === 'host' ? PALETTE[0] : PALETTE[1])
    };
    this.maxPlayers = MAX_PLAYERS;
    // 방 모드: 'battle' (🏆 대결 모드 · 1~6위 순위) | 'cheer' (💖 응원 모드 · 승패 없이 팀 목표)
    this.roomMode = opts.roomMode === 'cheer' ? 'cheer' : 'battle';
    this.transport = opts.transport || (loopbackRequested() ? 'loopback' : (useFirebase() ? 'firebase' : 'peerjs'));
    this.peerInfo = null;        // (호환) 첫 번째 상대 정보
    this.peerOnline = false;
    this.peerReady = false;
    this.myReady = false;
    this.status = 'idle';
    this.statusDetail = '';
    this.isHost = this.role === 'host';
    this.closed = false;

    this._listeners = {};
    this._peer = null;
    this._conn = null;           // guest: host conn
    this._lastRecv = 0;
    this._lastSend = 0;
    this._watchdog = null;
    this._reconnectTimer = null;
    this._reconnectAttempts = 0;
    this._resolveReady = null;
    this._joinFail = null;
    this._wasAllReady = false;
    this._reconnectedFlag = false;
    this._hadPeer = false;
    this._peerJsMod = null;
    this._loop = null;
    this._joinPending = false;
    this._joinLateError = null;

    // host: guest registry
    this._guests = {};           // id -> {id,name,color,ready,online,everOnline,addr,conn,lastSeen,lastSend,joinedAt,slot}
    this._guestOrder = [];
    this._hostInfo = { id: 'host', name: this.role === 'host' ? myName : '방장', color: PALETTE[0] };
    // guest: players list cached from host
    this._players = null;
    this._firstPeerShown = null;

    // Firebase transport state
    this._fbBase = '';
    this._fbClientId = this.me.id;
    this._fbRoomUrl = '';
    this._fbES = { players: null, messages: null };
    this._fbPlayers = {};
    this._fbMessages = {};
    this._fbSeenMsg = {};
    this._fbJoinTs = 0;
    this._fbHeartbeat = null;
    this._fbHostId = 'host';
    this._fbWelcomed = false;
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
    if (changed) {
      this._emit('status', { status: status, detail: this.statusDetail });
      this._emit('players', { players: this.getPlayers() });
    }
  };

  /* ----------------------- 참여자 목록 ----------------------- */
  // [{id, name, color, ready, isHost, online, avatar}]
  Session.prototype.getPlayers = function () {
    var list = [];
    if (this.role === 'host') {
      list.push({
        id: 'host', name: this.me.name, color: this.me.color, ready: !!this.myReady,
        isHost: true, online: true, avatar: AVATARS[0]
      });
      for (var i = 0; i < this._guestOrder.length; i++) {
        var g = this._guests[this._guestOrder[i]];
        if (!g || !g.online) continue;
        list.push({
          id: g.id, name: g.name, color: g.color, ready: !!g.ready,
          isHost: false, online: true, avatar: AVATARS[(g.slot || 1) % AVATARS.length]
        });
      }
      return list;
    }
    var arr = this._players || [];
    var out = [];
    for (var k = 0; k < arr.length; k++) {
      var p = arr[k];
      if (!p || p.online === false) continue;
      if (p.id === this.me.id) {
        out.push({ id: p.id, name: this.me.name, color: this.me.color, ready: !!this.myReady, isHost: false, online: true, avatar: p.avatar || AVATARS[1] });
      } else {
        out.push({
          id: p.id, name: p.name, color: p.color, ready: !!p.ready,
          isHost: !!p.isHost, online: p.online !== false, avatar: p.avatar || AVATARS[0]
        });
      }
    }
    if (!out.length) {
      out.push({ id: 'host', name: this._hostInfo.name, color: this._hostInfo.color, ready: false, isHost: true, online: false, avatar: AVATARS[0] });
      out.push({ id: this.me.id, name: this.me.name, color: this.me.color, ready: !!this.myReady, isHost: false, online: true, avatar: AVATARS[1] });
    }
    return out;
  };

  Session.prototype.count = function () {
    var n = 0;
    if (this.role === 'host') {
      n = 1 + this._onlineGuestCount();
    } else {
      var ps = this._players || [];
      n = 1;
      for (var i = 0; i < ps.length; i++) if (ps[i] && ps[i].id !== this.me.id && ps[i].online !== false) n++;
    }
    return n;
  };

  Session.prototype._onlineGuestCount = function () {
    var n = 0;
    for (var i = 0; i < this._guestOrder.length; i++) {
      var g = this._guests[this._guestOrder[i]];
      if (g && g.online) n++;
    }
    return n;
  };

  Session.prototype._firstOnlineGuest = function () {
    for (var i = 0; i < this._guestOrder.length; i++) {
      var g = this._guests[this._guestOrder[i]];
      if (g && g.online) return g;
    }
    return null;
  };

  Session.prototype._hostPlayersPayload = function () {
    return this.getPlayers();
  };

  Session.prototype._broadcastPlayers = function () {
    if (this.role !== 'host' || this.closed) return;
    var payload = { t: '_players', players: this._hostPlayersPayload() };
    this._sendRaw(payload);
    this._emit('players', { players: this.getPlayers() });
  };

  Session.prototype._emitPlayers = function () {
    this._emit('players', { players: this.getPlayers() });
  };

  /* ----------------------- 준비 상태 ----------------------- */
  Session.prototype._allGuestsReady = function () {
    var n = 0;
    for (var i = 0; i < this._guestOrder.length; i++) {
      var g = this._guests[this._guestOrder[i]];
      if (!g || !g.online) continue;
      n++;
      if (!g.ready) return false;
    }
    return n > 0;
  };

  Session.prototype.allReady = function () {
    if (this.status !== 'connected') return false;
    if (this.role === 'host') return !!(this.myReady && this._allGuestsReady());
    return !!(this.myReady && this.peerReady);
  };
  Session.prototype.bothReady = Session.prototype.allReady;

  Session.prototype._emitReady = function () {
    var all = this.allReady();
    this._emit('ready', {
      myReady: this.myReady,
      peerReady: this.peerReady,
      allReady: all,
      bothReady: all,
      players: this.getPlayers()
    });
    if (all && !this._wasAllReady) {
      this._wasAllReady = true;
      this._emit('allReady', {});
    } else if (!all) {
      this._wasAllReady = false;
    }
  };

  Session.prototype._syncLegacyPeer = function () {
    // 기존 2인 코드 호환: peerInfo = 첫 번째 상대
    if (this.role === 'host') {
      var g = this._firstOnlineGuest();
      var prev = this.peerInfo;
      this.peerOnline = !!g;
      this.peerReady = !!g && this._allGuestsReady() && this._onlineGuestCount() === 1 ? true : (!!g && this._allGuestsReady());
      if (g) {
        var info = { name: g.name, color: g.color };
        this.peerInfo = info;
        this._emit('peer', { peer: info, online: true });
      } else if (prev) {
        this.peerInfo = prev;
        this._emit('peer', { peer: prev, online: false });
      }
    } else {
      if (this.peerOnline && this.peerInfo) this._emit('peer', { peer: this.peerInfo, online: true });
    }
  };

  Session.prototype._markConnected = function () {
    clearTimeout(this._reconnectTimer);
    this._reconnectTimer = null;
    this._reconnectAttempts = 0;
    this._wasAllReady = false;
    this.peerOnline = true;
    if (this.role === 'host') {
      this._setStatus('connected');
    } else if (this.status !== 'connected') {
      this._setStatus('connected');
    } else {
      this._emit('status', { status: 'connected', detail: '' });
    }
  };

  /* ----------------------- 공통 수신 처리 ----------------------- */
  Session.prototype._onData = function (msg, fromId) {
    if (!msg || typeof msg !== 'object') return;
    this._lastRecv = Date.now();
    var t = msg.t;
    if (this.role === 'host' && fromId && this._guests[fromId]) this._guests[fromId].lastSeen = Date.now();

    if (t === '_ping') {
      if (this.role === 'host') this._sendRaw({ t: '_pong' }, fromId);
      else this._sendRaw({ t: '_pong' });
      return;
    }
    if (t === '_pong') return;
    if (t === '_full') {
      if (this.role === 'guest') this._handleFull(msg);
      return;
    }
    if (t === '_bye') {
      if (this.role === 'host') this._hostRemoveGuest(fromId);
      else this._handleHostBye();
      return;
    }
    if (t === '_welcome') {
      if (this.role === 'guest') this._guestOnWelcome(msg);
      return;
    }
    if (t === '_players') {
      if (this.role === 'guest') this._guestApplyPlayers(msg.players);
      return;
    }
    if (t === '_ready') {
      if (this.role === 'host') {
        var g = this._guests[fromId];
        if (g && g.ready !== !!msg.ready) {
          g.ready = !!msg.ready;
          this.peerReady = this._allGuestsReady();
          this._broadcastPlayers();
          this._emit('peerReady', { ready: this.peerReady });
          this._emitReady();
        }
      }
      return;
    }
    if (t === '_start') {
      if (this.role === 'guest') this._emit('gamestart', { by: 'host' });
      return;
    }
    if (t === '_emoji') {
      if (msg.emoji) {
        var who = { name: msg.name || (fromId === 'host' ? (this._hostInfo ? this._hostInfo.name : '') : (msg.name || '')) };
        ArcadeAudio.play('emoji');
        showFloatingEmoji(msg.emoji, who);
        this._emit('emoji', { emoji: msg.emoji, from: fromId || 'host', name: who.name });
      }
      return;
    }
    if (BUILTIN[t]) return;
    // 사용자(게임) 메시지
    this._emit('message', { type: t, data: msg.d, from: fromId || 'host', ts: msg.ts || Date.now() });
  };

  /* ----------------------- 방장: 게스트 등록 ----------------------- */
  Session.prototype._hostOnHello = function (addr, msg) {
    if (this.closed || this.role !== 'host') return;
    var me = (msg && msg.me) || {};
    var gid = clampName(me.id) ? String(me.id).slice(0, 24) : uid('g');
    var name = clampName(me.name) || '친구';
    var ex = this._guests[gid];
    var now = Date.now();

    if (!ex) {
      if (this._onlineGuestCount() >= MAX_GUESTS) {
        this._sendToAddr(addr, { t: '_full', message: FULL_MESSAGE });
        try {
          if (addr && typeof addr.close === 'function') setTimeout(function () { try { addr.close(); } catch (e) {} }, 250);
        } catch (e) {}
        return;
      }
      var slot = 1;
      for (var s = 1; s < MAX_PLAYERS; s++) {
        var used = false;
        for (var i = 0; i < this._guestOrder.length; i++) {
          var gg = this._guests[this._guestOrder[i]];
          if (gg && gg.online && gg.slot === s) { used = true; break; }
        }
        if (!used) { slot = s; break; }
      }
      var color = (me.color && /^#[0-9a-fA-F]{3,8}$/.test(me.color)) ? me.color : null;
      if (CFG.PLAYER_COLORS && CFG.PLAYER_COLORS[name]) color = CFG.PLAYER_COLORS[name];
      if (!color) color = colorForName(name, PALETTE[slot % PALETTE.length]);
      ex = this._guests[gid] = {
        id: gid, name: name, color: color, ready: !!msg.ready, online: true, everOnline: false,
        addr: addr, conn: (addr && typeof addr === 'object') ? addr : null, slot: slot,
        lastSeen: now, lastSend: 0, joinedAt: now
      };
      this._guestOrder.push(gid);
      var reconnected = false;
      ex.everOnline = true;
      this._registerGuestAddr(ex, addr);
      this._sendToAddr(addr, {
        t: '_welcome', me: { id: 'host', name: this.me.name, color: this.me.color },
        players: this._hostPlayersPayload(), ready: this.myReady, gameId: this.gameId, maxPlayers: MAX_PLAYERS, roomMode: this.roomMode
      });
      if (msg.gameId && msg.gameId !== this.gameId) {
        this._emit('warning', { code: 'game-mismatch', message: '상대가 다른 게임 방에 있어요!' });
      }
      this._setStatus('connected');
      this._syncLegacyPeer();
      this._emit('peerJoin', { id: gid, name: ex.name, color: ex.color, reconnected: reconnected });
      this._broadcastPlayers();
      this._emitReady();
      return;
    }

    // 기존 게스트 (재연결 또는 중복 hello)
    var wasOnline = !!ex.online;
    var sameAddr = ex.addr === addr;
    var wasReconnected = !!ex.everOnline && (!wasOnline || !sameAddr);
    if (ex.addr && ex.addr !== addr && ex.addr && typeof ex.addr.close === 'function' && !sameAddr) {
      try { ex.addr.close(); } catch (e) {}
    }
    ex.name = name || ex.name;
    ex.color = ex.color || colorForName(name, PALETTE[ex.slot % PALETTE.length]);
    ex.ready = !!msg.ready;
    ex.online = true;
    ex.everOnline = true;
    ex.addr = addr;
    ex.conn = (addr && typeof addr === 'object') ? addr : null;
    ex.lastSeen = now;
    this._registerGuestAddr(ex, addr);
    this._sendToAddr(addr, {
      t: '_welcome', me: { id: 'host', name: this.me.name, color: this.me.color },
      players: this._hostPlayersPayload(), ready: this.myReady, gameId: this.gameId, maxPlayers: MAX_PLAYERS, roomMode: this.roomMode
    });
    this._setStatus('connected');
    this._syncLegacyPeer();
    if (wasReconnected) {
      this._emit('peerJoin', { id: gid, name: ex.name, color: ex.color, reconnected: true });
    }
    this._broadcastPlayers();
    this._emitReady();
  };

  Session.prototype._registerGuestAddr = function (ex, addr) {
    if (addr && typeof addr === 'object') {
      try { addr.__guestId = ex.id; } catch (e) {}
      ex.conn = addr;
    } else {
      ex.addr = addr;
    }
  };

  Session.prototype._hostRemoveGuest = function (gid) {
    var g = this._guests[gid];
    if (!g) return;
    delete this._guests[gid];
    var idx = this._guestOrder.indexOf(gid);
    if (idx >= 0) this._guestOrder.splice(idx, 1);
    if (g.addr && typeof g.addr.close === 'function') { try { g.addr.close(); } catch (e) {} }
    if (this._onlineGuestCount() > 0) this._setStatus('connected');
    else this._setStatus('waiting', '상대를 기다리는 중... (최대 6명)');
    this._syncLegacyPeer();
    this._emit('peerBye', { id: gid, name: g.name });
    this._broadcastPlayers();
    this._emitReady();
  };

  Session.prototype._onAddrLost = function (addr) {
    if (this.closed) return;
    var gid = null;
    if (addr && addr.__guestId) gid = addr.__guestId;
    var g = gid ? this._guests[gid] : null;
    if (!g) {
      for (var i = 0; i < this._guestOrder.length; i++) {
        var cand = this._guests[this._guestOrder[i]];
        if (cand && cand.online && cand.addr === addr) { g = cand; break; }
      }
    }
    if (!g || !g.online) return;
    g.online = false;
    g.addr = null;
    g.conn = null;
    if (this._onlineGuestCount() > 0) this._setStatus('connected');
    else this._setStatus('waiting', '연결이 끊겨 다시 기다리는 중');
    this._syncLegacyPeer();
    this._emit('peerLeave', { id: g.id, name: g.name, temporary: true });
    this._broadcastPlayers();
    this._emitReady();
  };

  Session.prototype._handleFull = function (msg) {
    var text = (msg && msg.message) || FULL_MESSAGE;
    this._setStatus('error', text);
    if (this._joinFail) {
      var f = this._joinFail;
      this._joinFail = null;
      f(mkError('full', text));
    }
  };

  /* ----------------------- 게스트: 환영·목록 ----------------------- */
  Session.prototype._guestApplyPlayers = function (rawList) {
    if (!Array.isArray(rawList)) return;
    var prev = this._players || [];
    var prevIds = {};
    for (var i = 0; i < prev.length; i++) if (prev[i] && prev[i].online !== false) prevIds[prev[i].id] = true;
    this._players = rawList.map(function (p) {
      return { id: p.id, name: p.name, color: p.color, ready: !!p.ready, isHost: !!p.isHost, online: p.online !== false, avatar: p.avatar };
    });
    // 내 색·아바타 동기화
    for (var k = 0; k < this._players.length; k++) {
      var p = this._players[k];
      if (p.id === this.me.id) {
        this.me.color = p.color || this.me.color;
        this._myAvatar = p.avatar || AVATARS[1];
      }
      if (p.isHost) {
        this._hostInfo = { id: 'host', name: p.name, color: p.color };
        this.peerInfo = { name: p.name, color: p.color };
        this.peerReady = !!p.ready;
      }
    }
    // 새로 들어온 참가자 알림
    for (var j = 0; j < this._players.length; j++) {
      var q = this._players[j];
      if (q.isHost || q.id === this.me.id) continue;
      if (!prevIds[q.id] && q.online !== false && this._hadPeer) {
        this._emit('peerJoin', { id: q.id, name: q.name, color: q.color, reconnected: false });
      }
    }
    this._emitPlayers();
    if (this.status === 'connected') this._emitReady();
  };

  Session.prototype._guestOnWelcome = function (msg) {
    if (this.role !== 'guest') return;
    var wasConn = this._hadPeer || this._reconnectedFlag;
    if (msg.gameId && msg.gameId !== this.gameId) {
      this._emit('warning', { code: 'game-mismatch', message: '상대가 다른 게임 방에 있어요!' });
    }
    var hostMe = msg.me || {};
    this.roomMode = msg.roomMode === 'cheer' ? 'cheer' : 'battle';
    this._hostInfo = { id: 'host', name: clampName(hostMe.name) || '방장', color: hostMe.color || PALETTE[0] };
    this.peerInfo = { name: this._hostInfo.name, color: this._hostInfo.color };
    this.peerReady = !!msg.ready;
    this.peerOnline = true;
    this._hadPeer = true;
    this._reconnectedFlag = false;
    this._joinPending = false;
    if (Array.isArray(msg.players)) {
      this._players = msg.players.map(function (p) {
        return { id: p.id, name: p.name, color: p.color, ready: !!p.ready, isHost: !!p.isHost, online: p.online !== false, avatar: p.avatar };
      });
      for (var k = 0; k < this._players.length; k++) {
        var p = this._players[k];
        if (p.id === this.me.id) { this.me.color = p.color || this.me.color; this._myAvatar = p.avatar || AVATARS[1]; }
      }
    }
    this._markConnected();
    if (this._resolveReady) {
      var r = this._resolveReady;
      this._resolveReady = null;
      r(this);
    }
    this._emit('peerJoin', { id: 'host', name: this.peerInfo.name, color: this.peerInfo.color, reconnected: wasConn });
    this._emitPlayers();
    this._emitReady();
    if (this.myReady) this._sendRaw({ t: '_ready', ready: true });
  };

  Session.prototype._handleHostBye = function () {
    var name = this.peerInfo ? this.peerInfo.name : '방장';
    this.peerOnline = false;
    this.peerReady = false;
    this._hadPeer = false;
    this._reconnectedFlag = false;
    if (this._players) {
      for (var i = 0; i < this._players.length; i++) if (this._players[i].isHost) this._players[i].online = false;
    }
    if (this._conn) {
      try { this._conn.close(); } catch (e) {}
      this._conn = null;
    }
    this._setStatus('error', '호스트가 나갔어요');
    this._emit('peerBye', { id: 'host', name: name });
    this._emitPlayers();
    this._emitReady();
  };

  Session.prototype._onConnLost = function () {
    if (this.closed) return;
    if (this._joinPending && !this._hadPeer) return; // 아직 첫 연결 전(참가 실패 처리 중)
    if (this.role === 'host') return;
    this.peerOnline = false;
    this.peerReady = false;
    this._wasAllReady = false;
    this._conn = null;
    this._reconnectedFlag = this._hadPeer;
    this._setStatus('reconnecting', '다시 연결 중...');
    if (this._players) {
      for (var i = 0; i < this._players.length; i++) if (this._players[i].isHost) this._players[i].online = false;
    }
    this._emit('peerLeave', { id: 'host', name: this.peerInfo ? this.peerInfo.name : '방장', temporary: true });
    this._emitPlayers();
    this._emitReady();
    if (this.transport === 'peerjs') this._scheduleGuestReconnect();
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
          self._setStatus('waiting', '상대를 기다리는 중... (최대 6명)');
          self._startWatchdog();
          resolve(self);
        });

        peer.on('connection', function (conn) {
          if (self.closed) { try { conn.close(); } catch (e) {} return; }
          self._attachHostConn(conn);
        });

        peer.on('disconnected', function () {
          if (self.closed) return;
          if (self._onlineGuestCount() > 0) self._setStatus('connected', '시그널 다시 연결 중...');
          else self._setStatus('reconnecting', '방 연결을 다시 잡는 중...');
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
          if (code === 'network' || code === 'disconnected' || code === 'socket-error' || code === 'server-error') {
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
    var helloSeen = false;
    conn.on('open', function () {
      if (self.closed) { try { conn.close(); } catch (e) {} return; }
      self._lastRecv = Date.now();
    });
    conn.on('data', function (data) {
      if (self.closed || !data || typeof data !== 'object') return;
      if (data.t === '_hello') {
        helloSeen = true;
        self._hostOnHello(conn, data);
        return;
      }
      var gid = conn.__guestId;
      if (gid && self._guests[gid]) self._onData(data, gid);
    });
    conn.on('close', function () {
      if (self.closed) return;
      if (helloSeen) self._onAddrLost(conn);
    });
    conn.on('error', function () {
      if (self.closed) return;
      if (helloSeen) self._onAddrLost(conn);
    });
    // hello 없이 끊긴 연결 정리
    setTimeout(function () {
      if (!helloSeen && conn.open) { try { conn.close(); } catch (e) {} }
    }, 9000);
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
          if (opened) return;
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
        self._joinFail = null;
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
        self._joinFail = null;
        if (err) { abortJoin(); reject(err); }
      }
      self._joinFail = finish;
      self._resolveReady = function (session) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        self._joinPending = false;
        self._joinLateError = null;
        self._joinFail = null;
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
      self._joinLateError = function (code) {
        if (settled) return;
        if (code === 'peer-unavailable') finish(mkError(code));
        else if (code === 'full') finish(mkError('full'));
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
    conn.on('open', function () {
      if (self.closed || self._conn !== conn) { try { conn.close(); } catch (e) {} return; }
      self._lastRecv = Date.now();
      self._startWatchdog();
      if (self.status !== 'connected') self._setStatus(self._hadPeer ? 'reconnecting' : 'connecting', '연결하는 중...');
      self._sendRaw({ t: '_hello', me: { id: self.me.id, name: self.me.name, color: self.me.color }, ready: self.myReady, gameId: self.gameId, ts: Date.now() });
    });
    conn.on('data', function (data) {
      if (self._conn !== conn) return;
      self._onData(data, 'host');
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
      if (self.transport === 'loopback') {
        // 루프백도 탭 닫힘을 감지할 수 있게 가벼운 핑/타임아웃
        if (self.role === 'host') {
          for (var li = 0; li < self._guestOrder.length; li++) {
            var lg = self._guests[self._guestOrder[li]];
            if (lg && lg.online && now - lg.lastSeen > 12000) {
              lg.online = false;
              if (self._onlineGuestCount() > 0) self._setStatus('connected');
              else self._setStatus('waiting', '상대를 기다리는 중... (최대 6명)');
              self._syncLegacyPeer();
              self._emit('peerLeave', { id: lg.id, name: lg.name, temporary: true });
              self._broadcastPlayers();
              self._emitReady();
            }
          }
        } else if (self.status === 'connected' && now - self._lastSend > 2500) {
          self._sendRaw({ t: '_ping' });
          self._lastSend = now;
        }
        return;
      }
      if (self.transport !== 'peerjs') return;
      if (self.role === 'host') {
        for (var i = 0; i < self._guestOrder.length; i++) {
          var g = self._guests[self._guestOrder[i]];
          if (!g || !g.online || !g.conn) continue;
          try {
            if (g.conn.open) {
              if (now - g.lastSend > 2500) { g.conn.send({ t: '_ping' }); g.lastSend = now; }
              if (now - g.lastSeen > 12000) { try { g.conn.close(); } catch (e) {} }
            }
          } catch (e) {}
        }
      } else if (self._conn && self._conn.open) {
        if (now - self._lastSend > 2500) { self._sendRaw({ t: '_ping' }); self._lastSend = now; }
        if (self.status === 'connected' && now - self._lastRecv > 12000) {
          var c = self._conn;
          self._conn = null;
          try { c.close(); } catch (e) {}
          self._onConnLost();
        }
      }
    }, 2500);
  };

  /* ----------------------- 세션 시작 ----------------------- */
  Session.prototype._start = function () {
    if (this.transport === 'loopback') {
      return this.role === 'host' ? this._startLoopbackHost() : this._startLoopbackJoin();
    }
    if (this.transport === 'firebase') {
      return this.role === 'host' ? this._fbStartHost() : this._fbStartJoin();
    }
    return this.role === 'host' ? this._startPeerHost() : this._startPeerJoin();
  };

  /* ----------------------- 메시지 전송 ----------------------- */
  Session.prototype.send = function (type, data) {
    if (this.closed) return false;
    if (!type || type.charAt(0) === '_') return false;
    return this._sendRaw({ t: type, d: data === undefined ? null : data, from: this.me.id, ts: Date.now() });
  };

  // 방장 → 특정 게스트. 게스트가 호출하면 send()와 같다.
  Session.prototype.sendTo = function (guestId, type, data) {
    if (this.closed) return false;
    if (!type || type.charAt(0) === '_') return false;
    if (this.role !== 'host') return this.send(type, data);
    if (!guestId || guestId === 'host') return false;
    return this._sendRaw({ t: type, d: data === undefined ? null : data, from: 'host', ts: Date.now() }, guestId);
  };

  // 방장 전용: 시작 신호
  Session.prototype.startGame = function () {
    if (this.closed || this.role !== 'host') return false;
    if (this._onlineGuestCount() < 1) return false;
    this._sendRaw({ t: '_start', ts: Date.now() });
    this._emit('gamestart', { by: 'host' });
    return true;
  };

  Session.prototype._sendRaw = function (msg, toId) {
    if (this.closed) return false;
    if (this.transport === 'firebase') {
      var out = { t: msg.t, d: msg.d === undefined ? null : msg.d, from: this.me.id, ts: msg.ts || Date.now(), to: toId || null };
      if (msg.me) out.me = msg.me;
      if (msg.players) out.players = msg.players;
      if (msg.ready !== undefined) out.ready = msg.ready;
      if (msg.emoji) out.emoji = msg.emoji;
      if (msg.name) out.name = msg.name;
      if (msg.roomMode) out.roomMode = msg.roomMode;
      return this._fbSend(out);
    }
    if (this.transport === 'loopback') {
      if (!this._loop || !this._loop.ch) return false;
      try {
        var m = { __loop: true, __sender: this.role === 'host' ? 'host' : this.me.id };
        if (this.role === 'host') m.__target = toId || null;
        else m.__target = 'host';
        for (var k in msg) if (Object.prototype.hasOwnProperty.call(msg, k)) m[k] = msg[k];
        this._loop.ch.postMessage(m);
        this._lastSend = Date.now();
        if (this.role === 'host' && toId && this._guests[toId]) this._guests[toId].lastSend = Date.now();
        return true;
      } catch (e) { return false; }
    }
    // peerjs
    if (this.role === 'host') {
      if (toId) {
        var g = this._guests[toId];
        if (g && g.conn && g.conn.open) {
          try { g.conn.send(msg); g.lastSend = Date.now(); return true; } catch (e) { return false; }
        }
        return false;
      }
      var sent = false;
      for (var i = 0; i < this._guestOrder.length; i++) {
        var gg = this._guests[this._guestOrder[i]];
        if (gg && gg.online && gg.conn && gg.conn.open) {
          try { gg.conn.send(msg); gg.lastSend = Date.now(); sent = true; } catch (e) {}
        }
      }
      return sent;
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

  Session.prototype._sendToAddr = function (addr, msg) {
    if (this.transport === 'firebase') {
      var out = { t: msg.t, d: msg.d === undefined ? null : msg.d, from: this.me.id, ts: Date.now() };
      if (msg.me) out.me = msg.me;
      if (msg.players) out.players = msg.players;
      if (msg.ready !== undefined) out.ready = msg.ready;
      if (msg.message) out.message = msg.message;
      if (msg.roomMode) out.roomMode = msg.roomMode;
      // firebase: 대상 게스트 id는 addr 문자열
      if (typeof addr === 'string') out.to = addr;
      return this._fbSend(out);
    }
    if (this.transport === 'loopback') {
      try {
        var m = { __loop: true, __sender: 'host', __target: typeof addr === 'string' ? addr : (addr && addr.__loopId) || null };
        for (var k in msg) if (Object.prototype.hasOwnProperty.call(msg, k)) m[k] = msg[k];
        this._loop.ch.postMessage(m);
        return true;
      } catch (e) { return false; }
    }
    try {
      if (addr && typeof addr.send === 'function') { addr.send(msg); return true; }
    } catch (e) {}
    return false;
  };

  Session.prototype.setReady = function (ready) {
    ready = !!ready;
    if (this.myReady === ready) return;
    this.myReady = ready;
    if (this.transport === 'firebase') this._fbUpdatePresence(true);
    else this._sendRaw({ t: '_ready', ready: ready });
    if (this.role === 'host') {
      this._broadcastPlayers();
      this._emitReady();
    } else {
      this._emitReady();
    }
  };

  Session.prototype.sendEmoji = function (emoji) {
    if (!emoji) return;
    ArcadeAudio.play('emoji');
    showFloatingEmoji(emoji, this.me);
    if (this.role === 'host') {
      this._sendRaw({ t: '_emoji', emoji: emoji, name: this.me.name });
      this._emit('emoji', { emoji: emoji, from: 'me', name: this.me.name });
    } else {
      this._sendRaw({ t: '_emoji', emoji: emoji, name: this.me.name });
      this._emit('emoji', { emoji: emoji, from: 'me', name: this.me.name });
    }
  };

  Session.prototype.leave = function () {
    if (this.closed) return;
    try {
      if (this.role === 'host') this._sendRaw({ t: '_bye', from: 'host' });
      else this._sendRaw({ t: '_bye', from: this.me.id });
    } catch (e) {}
    this.closed = true;
    if (this._watchdog) { clearInterval(this._watchdog); this._watchdog = null; }
    if (this._reconnectTimer) { clearTimeout(this._reconnectTimer); this._reconnectTimer = null; }
    if (this.transport === 'firebase') {
      this._fbClose();
    } else if (this.transport === 'loopback') {
      if (this._loop) { try { this._loop.ch.close(); } catch (e) {} this._loop = null; }
    } else {
      if (this._conn) { try { this._conn.close(); } catch (e) {} this._conn = null; }
      if (this.role === 'host') {
        for (var i = 0; i < this._guestOrder.length; i++) {
          var g = this._guests[this._guestOrder[i]];
          if (g && g.conn) { try { g.conn.close(); } catch (e) {} }
        }
      }
      if (this._peer) { try { this._peer.destroy(); } catch (e) {} this._peer = null; }
    }
    this._setStatus('closed');
    this._emit('close', {});
  };

  /* ----------------------- Firebase RTDB (REST + SSE) ----------------------- */
  Session.prototype._fbInit = function () {
    this._fbBase = String(CFG.FIREBASE_DB_URL || '').replace(/\/+$/, '');
    this._fbClientId = this.role === 'host' ? 'host' : this.me.id;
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
      lastSeen: Date.now(),
      joinedAt: this._fbJoinTs
    });
  };

  Session.prototype._fbUpdatePresence = function (online) {
    var url = this._fbRoomUrl + '/players/' + this._fbClientId + '.json';
    return this._fbFetch(url, { method: 'PUT', body: this._fbPresenceBody(online) }).catch(function () {});
  };

  Session.prototype._fbStartHost = function () {
    var self = this;
    this._fbInit();
    this._setStatus('opening', '방을 여는 중...');
    var room = {
      meta: { gameId: this.gameId, hostId: 'host', createdAt: Date.now() },
      players: {},
      messages: {}
    };
    return this._fbFetch(this._fbRoomUrl + '.json', { method: 'PUT', body: JSON.stringify(room) })
      .then(function () { return self._fbUpdatePresence(true); })
      .then(function () {
        self._fbOpenStreams();
        self._setStatus('waiting', '상대를 기다리는 중... (최대 6명)');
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
        return self._fbUpdatePresence(true);
      })
      .then(function () {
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
          self._joinFail = function (err) {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            self._joinPending = false;
            reject(err);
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
      if (v === null) delete out[k];
      else if (typeof v === 'object' && !Array.isArray(v)) out[k] = deepPatch(out[k], v);
      else out[k] = v;
    });
    return out;
  }

  function applyPath(root, path, data) {
    var parts = String(path || '/').split('/').filter(Boolean);
    if (!parts.length) {
      if (data && typeof data === 'object' && !Array.isArray(data)) {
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
    var now = Date.now();
    var ids = Object.keys(players).filter(function (id) { return players[id] && typeof players[id] === 'object'; });
    var hostEntry = players['host'] || null;
    if (!hostEntry) {
      for (var i = 0; i < ids.length; i++) if (players[ids[i]].role === 'host') { hostEntry = players[ids[i]]; break; }
    }
    if (this.role === 'host') {
      // 게스트 목록 갱신
      var onlineIds = [];
      ids.forEach(function (id) {
        var p = players[id];
        if (!p || p.role === 'host' || id === 'host') return;
        var fresh = p.online !== false && (now - Number(p.lastSeen || 0) < 25000);
        if (fresh) onlineIds.push(p);
      });
      // 정원 초과: 초과 게스트 거절
      onlineIds.sort(function (a, b) { return Number(a.joinedAt || 0) - Number(b.joinedAt || 0); });
      onlineIds.forEach(function (p, idx) {
        if (idx >= MAX_GUESTS) {
          if (p.id) {
            self._sendToAddr(p.id, { t: '_full', message: FULL_MESSAGE });
            fetch(self._fbRoomUrl + '/players/' + p.id + '.json', { method: 'DELETE', keepalive: true }).catch(function () {});
          }
          return;
        }
        var g = self._guests[p.id];
        if (!g) {
          g = self._guests[p.id] = {
            id: p.id, name: clampName(p.name) || '친구', color: p.color || PALETTE[1], ready: !!p.ready,
            online: true, everOnline: true, addr: p.id, conn: null, slot: 1, lastSeen: now, lastSend: 0, joinedAt: Number(p.joinedAt) || now
          };
          self._guestOrder.push(p.id);
          self._sendToAddr(p.id, {
            t: '_welcome', me: { id: 'host', name: self.me.name, color: self.me.color },
            players: self._hostPlayersPayload(), ready: self.myReady, gameId: self.gameId, maxPlayers: MAX_PLAYERS, roomMode: self.roomMode
          });
          self._setStatus('connected');
          self._syncLegacyPeer();
          self._emit('peerJoin', { id: p.id, name: g.name, color: g.color, reconnected: false });
          self._broadcastPlayers();
          self._emitReady();
        } else {
          var wasOnline = g.online;
          g.online = true; g.ready = !!p.ready; g.name = clampName(p.name) || g.name; g.lastSeen = now;
          if (!wasOnline) {
            self._setStatus('connected');
            self._syncLegacyPeer();
            self._emit('peerJoin', { id: p.id, name: g.name, color: g.color, reconnected: true });
          }
          if (g.ready !== !!p.ready) { self._emitReady(); }
          if (!wasOnline) self._broadcastPlayers();
        }
      });
      // 끊긴 게스트
      var onlineSet = {};
      onlineIds.forEach(function (p) { onlineSet[p.id] = true; });
      self._guestOrder.forEach(function (gid) {
        var g = self._guests[gid];
        if (g && g.online && !onlineSet[gid]) {
          g.online = false;
          self._emit('peerLeave', { id: g.id, name: g.name, temporary: true });
          if (self._onlineGuestCount() > 0) self._setStatus('connected');
          else self._setStatus('waiting', '상대를 기다리는 중... (최대 6명)');
          self._syncLegacyPeer();
          self._broadcastPlayers();
          self._emitReady();
        }
      });
      return;
    }
    // guest
    var list = [];
    var hostFresh = hostEntry && hostEntry.online !== false && (now - Number(hostEntry.lastSeen || 0) < 25000);
    if (hostFresh) {
      list.push({ id: 'host', name: hostEntry.name || '방장', color: hostEntry.color || PALETTE[0], ready: !!hostEntry.ready, isHost: true, online: true, avatar: AVATARS[0] });
    }
    var guests = ids.map(function (id) { return players[id]; }).filter(function (p) {
      return p && p.role !== 'host' && p.id !== 'host' && p.online !== false && (now - Number(p.lastSeen || 0) < 25000);
    }).sort(function (a, b) { return Number(a.joinedAt || 0) - Number(b.joinedAt || 0); });
    guests.slice(0, MAX_GUESTS).forEach(function (p, i) {
      list.push({ id: p.id, name: p.name || '친구', color: p.color || PALETTE[1 + i], ready: !!p.ready, isHost: false, online: true, avatar: AVATARS[(i + 1) % AVATARS.length] });
    });
    var wasConnected = this.status === 'connected' && this.peerOnline;
    this._players = list;
    for (var k = 0; k < list.length; k++) {
      if (list[k].id === this.me.id) { this.me.color = list[k].color || this.me.color; this._myAvatar = list[k].avatar; }
      if (list[k].isHost) { this._hostInfo = { id: 'host', name: list[k].name, color: list[k].color }; this.peerInfo = { name: list[k].name, color: list[k].color }; this.peerReady = !!list[k].ready; }
    }
    if (hostFresh) {
      if (!wasConnected) {
        var wasReconn = this._hadPeer || this._reconnectedFlag;
        this._hadPeer = true;
        this._reconnectedFlag = false;
        this._joinPending = false;
        this._markConnected();
        if (this._resolveReady) { var r = this._resolveReady; this._resolveReady = null; r(this); }
        this._emit('peerJoin', { id: 'host', name: this.peerInfo.name, color: this.peerInfo.color, reconnected: wasReconn });
        this._emitPlayers();
        this._emitReady();
      } else {
        this._emitPlayers();
      }
    } else if (wasConnected) {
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
      if (m.to && m.to !== self._fbClientId) return; // 다른 사람에게 보낸 메시지
      var msg = { t: m.t, d: m.d, from: m.from, ts: ts, me: m.me, players: m.players, ready: m.ready, emoji: m.emoji, name: m.name, roomMode: m.roomMode };
      if (m.t === '_welcome' || m.t === '_full' || m.t === '_start' || m.t === '_players' || m.t === '_emoji') {
        self._onData(msg, m.from);
      } else if (m.t === '_ready') {
        // presence로 동기화
      } else {
        self._onData(msg, m.from === 'host' ? 'host' : m.from);
      }
    });
  };

  Session.prototype._fbSend = function (obj) {
    if (this.closed || !this._fbRoomUrl) return false;
    var id = 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    var body = {
      id: id, from: this._fbClientId, to: obj.to || null,
      t: obj.t, d: obj.d === undefined ? null : obj.d, ts: Date.now()
    };
    if (obj.me) body.me = obj.me;
    if (obj.players) body.players = obj.players;
    if (obj.ready !== undefined) body.ready = obj.ready;
    if (obj.emoji) body.emoji = obj.emoji;
    if (obj.name) body.name = obj.name;
    if (obj.message) body.message = obj.message;
    if (obj.roomMode) body.roomMode = obj.roomMode;
    this._lastSend = Date.now();
    fetch(this._fbRoomUrl + '/messages/' + id + '.json', {
      method: 'PUT',
      cache: 'no-store',
      body: JSON.stringify(body)
    }).catch(function () {});
    return true;
  };

  Session.prototype._fbClose = function () {
    if (this._fbHeartbeat) { clearInterval(this._fbHeartbeat); this._fbHeartbeat = null; }
    if (this._fbES.players) { try { this._fbES.players.close(); } catch (e) {} this._fbES.players = null; }
    if (this._fbES.messages) { try { this._fbES.messages.close(); } catch (e) {} this._fbES.messages = null; }
    if (this._fbRoomUrl && this._fbClientId) {
      var url = this._fbRoomUrl + (this.role === 'host' ? '.json' : '/players/' + this._fbClientId + '.json');
      try { fetch(url, { method: 'DELETE', keepalive: true }).catch(function () {}); } catch (e) {}
    }
  };

  /* ----------------------- 로컬 루프백(테스트·같은 기기) ----------------------- */
  Session.prototype._startLoopbackHost = function () {
    var self = this;
    return new Promise(function (resolve, reject) {
      if (typeof BroadcastChannel === 'undefined') return reject(mkError('no-broadcast', 'BroadcastChannel을 쓸 수 없어요'));
      var ch;
      try { ch = new BroadcastChannel('kpa_loop_' + self.code); } catch (e) { return reject(mkError('no-broadcast')); }
      self._loop = { ch: ch };
      self._setStatus('opening', '방을 여는 중...');
      ch.onmessage = function (ev) { self._loopOnMessage(ev.data); };
      setTimeout(function () {
        if (self.closed) return;
        self._setStatus('waiting', '상대를 기다리는 중... (최대 6명)');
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
      self._loop = { ch: ch, attempts: 0 };
      self._setStatus('opening', '방을 찾는 중...');
      var settled = false;
      ch.onmessage = function (ev) { self._loopOnMessage(ev.data); };
      var iv = null, timer = null;
      function hello() {
        if (settled || self.closed) return;
        self._loop.attempts++;
        if (self._loop.attempts > 1) self._setStatus('connecting', '방을 찾는 중...');
        try {
          ch.postMessage({
            __loop: true, __sender: self.me.id, __target: 'host',
            t: '_hello', me: { id: self.me.id, name: self.me.name, color: self.me.color },
            ready: self.myReady, gameId: self.gameId, ts: Date.now()
          });
        } catch (e) {}
      }
      function stop() { if (iv) clearInterval(iv); if (timer) clearTimeout(timer); }
      self._resolveReady = function (session) {
        if (settled) return;
        settled = true;
        stop();
        self._joinFail = null;
        resolve(session);
      };
      self._joinFail = function (err) {
        if (settled) return;
        settled = true;
        stop();
        self._resolveReady = null;
        try { ch.close(); } catch (e) {}
        self._loop = null;
        reject(err);
      };
      hello();
      iv = setInterval(hello, 380);
      timer = setTimeout(function () {
        if (settled) return;
        settled = true;
        stop();
        self._resolveReady = null;
        self._joinFail = null;
        try { ch.close(); } catch (e) {}
        self._loop = null;
        self._setStatus('error', '방을 찾을 수 없어요');
        reject(mkError('peer-unavailable'));
      }, 2600);
    });
  };

  Session.prototype._loopOnMessage = function (d) {
    if (this.closed || !this._loop || !d || !d.__loop) return;
    if (d.__sender === this.me.id) return;
    if (d.__target && d.__target !== this.me.id) return;
    if (this.role === 'host') {
      if (d.__sender === 'host') return;
      if (d.t === '_hello') {
        this._hostOnHello(d.__sender, d);
      } else {
        var g = this._guests[d.__sender];
        if (g && g.online) this._onData(d, d.__sender);
      }
    } else {
      if (d.__sender !== 'host') return;
      this._onData(d, 'host');
    }
  };

  /* ------------------------------------------------------------------
   * 상태 문구
   * ------------------------------------------------------------------ */
  function statusText(session) {
    var pname = session.peerInfo ? session.peerInfo.name : '친구';
    switch (session.status) {
      case 'idle': return '준비 중';
      case 'opening': return session._startLabel || '연결 중...';
      case 'waiting': return session.statusDetail || '상대를 기다리는 중... (최대 6명)';
      case 'connecting': return '방과 연결하는 중...';
      case 'connected': {
        var n = session.count();
        if (session.role === 'host') {
          var g = session._firstOnlineGuest();
          var gn = g ? g.name : pname;
          if (n <= 2) return gn + ' 연결됨';
          return gn + ' 외 ' + (n - 2) + '명 연결됨 (' + n + '명)';
        }
        var hn = (session._hostInfo && session._hostInfo.name) || pname;
        if (n <= 2) return hn + ' 연결됨';
        return hn + ' 외 ' + (n - 2) + '명 연결됨 (' + n + '명)';
      }
      case 'reconnecting': return '다시 연결 중...';
      case 'error': return session.statusDetail || '연결 오류';
      case 'closed': return '종료됨';
      default: return session.status;
    }
  }

  function statusTextShort(session) {
    switch (session.status) {
      case 'idle': return '준비 중';
      case 'opening': return '연결 중';
      case 'waiting': return '대기 중';
      case 'connecting': return '연결 중';
      case 'connected': return session.count() + '명 연결됨';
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
    if (code === 'full') return FULL_MESSAGE;
    if (code === 'network' || code === 'webrtc' || code === 'socket-error' || code === 'server-error') return '인터넷 연결을 확인해 주세요.';
    if (code === 'closed') return '방 연결이 닫혔어요.';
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

  function inviteLink(code) {
    try {
      var base = location.origin + location.pathname;
      return base + '?room=' + encodeURIComponent(code);
    } catch (e) { return '?room=' + encodeURIComponent(code); }
  }

  function copyText(text) {
    return new Promise(function (resolve) {
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(function () { resolve(true); }).catch(function () { resolve(fallbackCopy(text)); });
          return;
        }
      } catch (e) {}
      resolve(fallbackCopy(text));
    });
  }
  function fallbackCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand && document.execCommand('copy');
      document.body.removeChild(ta);
      return !!ok;
    } catch (e) { return false; }
  }

  /* ------------------------------------------------------------------
   * 로비 UI (2~6명)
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
    var lastJoinSoundCount = 0;

    container.innerHTML =
      '<div class="mp-lobby">' +
        '<div class="mp-head">' + (options.icon || '🎮') + ' 실시간 함께 놀기 <span class="mp-head-sub">2~6명 · 초대코드</span></div>' +
        '<div class="mp-box">' +
          '<div class="mp-step-label">1. 내 이름을 골라요</div>' +
          '<div class="mp-nick-row">' +
            '<button type="button" class="mp-nick-btn pink" data-nick="아이1" data-sfx="tap">🌸 아이1</button>' +
            '<button type="button" class="mp-nick-btn blue" data-nick="아이2" data-sfx="tap">⭐ 아이2</button>' +
            '<input class="mp-nick-input" maxlength="6" placeholder="직접 입력" aria-label="내 이름" autocomplete="off">' +
          '</div>' +
          '<div class="mp-step-label" style="margin-top:10px">놀이 방식 (방장이 고른 방식으로 시작해요)</div>' +
          '<div class="mp-mode-row" role="group" aria-label="놀이 방식">' +
            '<button type="button" class="mp-mode-btn selected" data-mode="battle" data-sfx="tap">🏆 대결 모드</button>' +
            '<button type="button" class="mp-mode-btn cheer" data-mode="cheer" data-sfx="tap">💖 응원 모드</button>' +
          '</div>' +
          '<div class="mp-mode-desc" id="mpModeDesc">1~6위 순위를 겨루는 신나는 대결 모드예요!</div>' +
        '</div>' +
        '<div class="mp-step mp-step-choose">' +
          '<div class="mp-box">' +
            '<div class="mp-step-label">2-A. 방을 만들면 초대코드가 생겨요 <b>(최대 6명)</b></div>' +
            '<div class="mp-row">' +
              '<input class="mp-host-code" inputmode="numeric" pattern="[0-9]*" maxlength="4" aria-label="만들 방 4자리 초대코드" autocomplete="off">' +
              '<button class="mp-dice-btn" type="button" aria-label="코드 새로 뽑기" data-sfx="tap">🎲</button>' +
            '</div>' +
            '<div style="height:8px"></div>' +
            '<button class="btn btn-pink btn-block mp-host-btn" type="button" data-sfx="tap">🏠 이 코드로 방 만들기</button>' +
          '</div>' +
          '<div class="mp-or">또는</div>' +
          '<div class="mp-box mp-box-join">' +
            '<div class="mp-step-label">2-B. 초대코드를 넣어요</div>' +
            '<div class="mp-row">' +
              '<input class="mp-code-input" inputmode="numeric" pattern="[0-9]*" maxlength="4" placeholder="0000" aria-label="참가할 방 4자리 초대코드" autocomplete="off">' +
              '<button class="btn btn-blue mp-join-btn" type="button" data-sfx="tap">🚪 참가</button>' +
            '</div>' +
            '<div class="mp-invite-note hidden"></div>' +
          '</div>' +
          '<div class="mp-msg" aria-live="polite"></div>' +
          '<div class="mp-hint">2~6명이 인터넷에 연결돼 있으면 바로 이어져요!</div>' +
        '</div>' +
        '<div class="mp-step mp-step-room hidden">' +
          '<div class="mp-box">' +
            '<div class="mp-room-code">초대코드 <b class="mp-code-show">----</b>' +
              '<span class="mp-code-actions">' +
                '<button type="button" class="mp-copy-btn" data-sfx="tap">📋 복사</button>' +
                '<button type="button" class="mp-share-btn" data-sfx="tap">🔗 초대 링크</button>' +
              '</span>' +
            '</div>' +
            '<div class="mp-players mp-slots"></div>' +
            '<div class="mp-status"><span class="dot"></span><span class="mp-status-text">연결 중...</span></div>' +
            '<div class="mp-room-actions">' +
              '<button class="mp-ready-btn" type="button" data-sfx="tap">🙌 준비 완료!</button>' +
              '<button class="mp-start-btn" type="button" data-sfx="tap">🚀 게임 시작</button>' +
            '</div>' +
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
    var modeBtns = root.querySelectorAll('.mp-mode-btn');
    var modeDesc = root.querySelector('#mpModeDesc');
    var selectedMode = 'battle';
    function refreshModeUI() {
      for (var i = 0; i < modeBtns.length; i++) {
        modeBtns[i].classList.toggle('selected', modeBtns[i].getAttribute('data-mode') === selectedMode);
      }
      if (modeDesc) {
        modeDesc.textContent = selectedMode === 'cheer'
          ? '💖 승패·꿀등 없이! 모두의 점수를 하나로 모아 우리 팀 별빛 게이지를 채우고, 서로 응원 스티커를 보내요!'
          : '🏆 1~6위 순위를 겨루는 신나는 대결 모드예요!';
      }
    }
    modeBtns.forEach(function (b) {
      b.addEventListener('click', function () {
        selectedMode = b.getAttribute('data-mode') === 'cheer' ? 'cheer' : 'battle';
        refreshModeUI();
      });
    });
    refreshModeUI();
    var nickInput = root.querySelector('.mp-nick-input');
    var hostCode = root.querySelector('.mp-host-code');
    var diceBtn = root.querySelector('.mp-dice-btn');
    var hostBtn = root.querySelector('.mp-host-btn');
    var codeInput = root.querySelector('.mp-code-input');
    var joinBtn = root.querySelector('.mp-join-btn');
    var msgEl = root.querySelector('.mp-step-choose .mp-msg');
    var inviteNote = root.querySelector('.mp-invite-note');
    var codeShow = root.querySelector('.mp-code-show');
    var copyBtn = root.querySelector('.mp-copy-btn');
    var shareBtn = root.querySelector('.mp-share-btn');
    var slotsEl = root.querySelector('.mp-slots');
    var statusEl = root.querySelector('.mp-step-room .mp-status');
    var statusTextEl = root.querySelector('.mp-status-text');
    var readyBtn = root.querySelector('.mp-ready-btn');
    var startBtn = root.querySelector('.mp-start-btn');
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
    } else if (saved && saved.name) {
      nickInput.value = saved.name;
      myName = saved.name;
      myColor = colorForName(myName, '#ff6fa8');
    } else {
      nickInput.placeholder = '직접 입력';
      refreshNick();
    }
    hostCode.value = randomRoomCode();
    diceBtn.addEventListener('click', function () { hostCode.value = randomRoomCode(); });

    function cleanDigits(input, max) {
      input.value = String(input.value || '').replace(/\D/g, '').slice(0, max || 4);
    }
    hostCode.addEventListener('input', function () { cleanDigits(hostCode, 4); });
    codeInput.addEventListener('input', function () { cleanDigits(codeInput, 4); });

    // 초대 링크(?room=CODE) 자동 입력
    var roomFromUrl = '';
    try {
      var q = new URLSearchParams(location.search);
      roomFromUrl = String(q.get('room') || '').replace(/\D/g, '').slice(0, 4);
      if (!roomFromUrl && q.get('room')) roomFromUrl = String(q.get('room') || '').toUpperCase().slice(0, 6);
    } catch (e) {}
    if (roomFromUrl) {
      codeInput.value = roomFromUrl;
      codeInput.classList.add('prefilled');
      try { root.querySelector('.mp-box-join').classList.add('invite-found'); } catch (e) {}
      inviteNote.classList.remove('hidden');
      inviteNote.textContent = '🎉 초대 링크로 들어왔어요! 이름을 고르고 [참가]를 누르면 바로 들어가요.';
      setMsg('초대코드 ' + roomFromUrl + ' 가 입력됐어요!', true);
    }

    function setBusy(busy) {
      hostBtn.disabled = busy;
      joinBtn.disabled = busy;
      diceBtn.disabled = busy;
      nickInput.disabled = busy;
      hostCode.disabled = busy;
      codeInput.disabled = busy;
      nickBtns.forEach(function (b) { b.disabled = busy; });
    }

    function renderSlots() {
      var ps = session.getPlayers();
      var meId = session.me.id;
      // 항상 내가 첫 번째(방장이면 0번), 나머지는 getPlayers 순서
      var ordered = ps.slice().sort(function (a, b) {
        if (a.id === meId) return -1;
        if (b.id === meId) return 1;
        if (a.isHost) return -1;
        if (b.isHost) return 1;
        return 0;
      });
      var html = '';
      for (var i = 0; i < MAX_PLAYERS; i++) {
        var p = ordered[i];
        if (p) {
          var cls = 'mp-player' + (p.id === meId ? ' me' : ' peer') + (p.ready ? ' ready' : '');
          var stateTxt = p.isHost ? '👑 방장' : (p.ready ? '✅ 준비 완료' : '⏳ 기다리는 중');
          if (p.id === meId) stateTxt = (p.isHost ? '👑 방장 · ' : '') + (session.myReady ? '✅ 준비 완료' : '나');
          html += '<div class="' + cls + '" data-slot="' + i + '" data-pid="' + esc(p.id) + '">' +
            '<span class="avatar" style="background:' + esc(p.color) + '">' + esc(p.avatar || avatarEmoji(p.name)) + '</span>' +
            '<span class="pname">' + esc(p.name) + '</span>' +
            '<span class="pstate">' + stateTxt + '</span>' +
          '</div>';
        } else {
          html += '<div class="mp-player slot-empty" data-slot="' + i + '">' +
            '<span class="avatar">＋</span><span class="pname">빈 자리</span><span class="pstate">초대 중</span></div>';
        }
      }
      slotsEl.innerHTML = html;
    }

    function renderRoom() {
      if (!session) return;
      codeShow.textContent = session.code;
      renderSlots();
      statusEl.className = 'mp-status ' + statusClass(session.status);
      statusTextEl.textContent = statusText(session);
      var count = session.count();
      var isHost = session.role === 'host';
      readyBtn.classList.toggle('on', !!session.myReady);
      readyBtn.textContent = session.myReady ? '✅ 준비 완료! (취소하려면 누르기)' : '🙌 준비 완료!';
      readyBtn.disabled = !(session.status === 'connected' || (session.myReady && session.peerOnline));
      startBtn.classList.toggle('hidden', !isHost);
      startBtn.disabled = !(isHost && count >= 2);
      startBtn.textContent = '🚀 게임 시작 (' + count + '명)';
      var all = session.allReady();
      if (all) {
        readyHint.textContent = '모두 준비 완료! 곧 시작해요 🎉';
      } else if (isHost) {
        if (count >= 2) readyHint.textContent = count + '명 참가 중! 모두 준비되면 자동 시작, 아니면 [게임 시작]을 눌러요. (최대 6명)';
        else readyHint.textContent = '초대코드를 친구에게 알려 주세요! 2명부터 시작할 수 있어요. (최대 6명)';
      } else if (session.myReady && session.peerOnline) {
        readyHint.textContent = '방장이 시작하기를 기다리는 중이에요!';
      } else if (session.peerReady) {
        readyHint.textContent = '이제 아래 준비 버튼을 눌러 주세요!';
      } else {
        readyHint.textContent = '준비 버튼을 누르고 방장이 시작하면 게임이 시작돼요!';
      }
    }

    function beginGame() {
      if (started || destroyed) return;
      started = true;
      ArcadeAudio.play('connect');
      setTimeout(function () {
        if (!destroyed && options.onStart) options.onStart(session);
      }, 380);
    }

    function attachSession(s) {
      session = s;
      if (session.roomMode === 'cheer') { selectedMode = 'cheer'; refreshModeUI(); }
      session._startLabel = session.role === 'host' ? '방을 여는 중...' : '방을 찾는 중...';
      stepChoose.classList.add('hidden');
      stepRoom.classList.remove('hidden');
      renderRoom();
      scrollLobbyIntoView();

      unsubs.push(session.on('status', function () { renderRoom(); }));
      unsubs.push(session.on('players', function () {
        var cnt = session.count();
        if (session.role === 'host' && cnt > lastJoinSoundCount && lastJoinSoundCount > 0) ArcadeAudio.play('join');
        lastJoinSoundCount = cnt;
        renderRoom();
      }));
      unsubs.push(session.on('peer', function () { renderRoom(); }));
      unsubs.push(session.on('peerJoin', function () {
        renderRoom();
      }));
      unsubs.push(session.on('peerLeave', function () {
        if (!started) setMsg('');
        renderRoom();
      }));
      unsubs.push(session.on('peerBye', function (d) {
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
        if (session.role === 'host') session.startGame();
      }));
      unsubs.push(session.on('gamestart', function () {
        beginGame();
      }));
      // 방장이 응원 모드로 열었는데 게스트가 나중에 welcome 목록을 받으면 roomMode를 맞춘다
      unsubs.push(session.on('players', function () {
        if (session.role === 'guest' && session.roomMode === 'cheer' && selectedMode !== 'cheer') { selectedMode = 'cheer'; refreshModeUI(); }
      }));

      readyBtn.addEventListener('click', function () {
        if (!session || session.closed) return;
        if (session.status !== 'connected' && !session.peerOnline) {
          ArcadeAudio.play('error');
          return;
        }
        session.setReady(!session.myReady);
        renderRoom();
      });
      startBtn.addEventListener('click', function () {
        if (!session || session.closed || session.role !== 'host') return;
        if (session.count() < 2) { ArcadeAudio.play('error'); return; }
        session.startGame();
      });
      copyBtn.addEventListener('click', function () {
        copyText(session.code).then(function (ok) {
          ArcadeAudio.play('tap');
          ArcadeUI.toast(ok ? '초대코드 ' + session.code + ' 를 복사했어요! 📋' : '초대코드: ' + session.code, 1700);
        });
      });
      shareBtn.addEventListener('click', function () {
        var url = inviteLink(session.code);
        var title = '별빛 퍼즐 아케이드 — ' + session.code;
        var text = '별빛 퍼즐 아케이드 같이 놀자! 초대코드 ' + session.code + ' (최대 6명)';
        try {
          if (navigator.share) {
            navigator.share({ title: title, text: text, url: url }).catch(function () {});
            return;
          }
        } catch (e) {}
        copyText(url).then(function (ok) {
          ArcadeAudio.play('tap');
          ArcadeUI.toast(ok ? '초대 링크를 복사했어요! 🔗 ' + url : url, 2200);
        });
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
          lastJoinSoundCount = 0;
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
      ArcadeMP.host(hostCode.value, { name: myName, color: myColor }, { gameId: gameId, roomMode: selectedMode })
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
      ArcadeMP.join(codeInput.value, { name: myName, color: myColor }, { gameId: gameId, roomMode: selectedMode })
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
   * 플레이 중 상단 바 (연결 상태 + 방 코드 + 인원 + 이모지 + 나가기)
   * ------------------------------------------------------------------ */
  function mountPlayBar(container, session, opts) {
    opts = opts || {};
    if (!container || !session) return { destroy: function () {} };
    var unsubs = [];
    container.innerHTML =
      '<div class="mp-playbar">' +
        '<div class="mp-status"><span class="dot"></span><span class="mp-status-text"></span></div>' +
        '<span class="mp-room-pill">방 ' + esc(session.code) + '</span>' +
        '<span class="mp-count-pill">👥 ' + session.count() + '</span>' +
        BAR_EMOJIS.map(function (e) {
          return '<button type="button" class="mp-emoji-btn" data-emoji="' + e + '" aria-label="이모지 ' + e + '">' + e + '</button>';
        }).join('') +
        '<button type="button" class="mp-leave-btn">나가기</button>' +
      '</div>';
    var bar = container.querySelector('.mp-playbar');
    var statusEl = bar.querySelector('.mp-status');
    var statusTextEl = bar.querySelector('.mp-status-text');
    var countEl = bar.querySelector('.mp-count-pill');

    function render() {
      if (session.closed) {
        statusEl.className = 'mp-status st-error';
        statusTextEl.textContent = '종료됨';
        return;
      }
      statusEl.className = 'mp-status ' + statusClass(session.status);
      statusTextEl.textContent = statusTextShort(session);
      if (countEl) countEl.textContent = '👥 ' + session.count();
    }
    render();
    unsubs.push(session.on('status', render));
    unsubs.push(session.on('peer', render));
    unsubs.push(session.on('peerJoin', render));
    unsubs.push(session.on('players', render));

    bar.querySelectorAll('.mp-emoji-btn').forEach(function (b) {
      b.addEventListener('click', function () {
        session.sendEmoji(b.getAttribute('data-emoji'));
      });
    });
    bar.querySelector('.mp-leave-btn').addEventListener('click', function () {
      if (opts.onLeave) opts.onLeave();
      else session.leave();
    });
    return {
      destroy: function () {
        unsubs.forEach(function (fn) { try { fn(); } catch (e) {} });
        container.innerHTML = '';
      }
    };
  }

  /* ------------------------------------------------------------------
   * 실시간 순위표 (1~6위) 공통 UI
   * rows: [{ id, value, text, sub }] — 표시 순서대로 넘기면 그대로 렌더
   * ------------------------------------------------------------------ */
  function mountLeaderboard(container, session, opts) {
    opts = opts || {};
    if (!container || !session) return { update: function () {}, destroy: function () {}, el: null };
    var wrap = document.createElement('div');
    wrap.className = 'mp-leaderboard';
    wrap.innerHTML =
      '<div class="mp-lb-head"><span class="mp-lb-title">' + esc(opts.title || '🏆 실시간 순위') + '</span>' +
      '<span class="mp-lb-count"></span></div>' +
      '<ol class="mp-lb-list"></ol>';
    container.appendChild(wrap);
    var listEl = wrap.querySelector('.mp-lb-list');
    var countEl = wrap.querySelector('.mp-lb-count');
    var unsub = session.on('players', function () { if (lastRows) render(lastRows); });
    var lastRows = null;

    function render(rows) {
      lastRows = rows || [];
      var players = session.getPlayers();
      var byId = {};
      players.forEach(function (p) { byId[p.id] = p; });
      var seen = {};
      var full = [];
      lastRows.forEach(function (r) {
        if (!r || !r.id) return;
        var p = byId[r.id] || { name: r.name || '친구', color: '#cfc4e6', avatar: '?' };
        seen[r.id] = true;
        full.push({
          id: r.id, name: p.name, color: p.color, avatar: p.avatar || avatarEmoji(p.name),
          isMe: r.id === session.me.id, value: Number(r.value) || 0,
          text: (r.text !== undefined && r.text !== null) ? String(r.text) : String(Math.round(Number(r.value) || 0)),
          sub: r.sub ? String(r.sub) : ''
        });
      });
      players.forEach(function (p) {
        if (seen[p.id]) return;
        full.push({
          id: p.id, name: p.name, color: p.color, avatar: p.avatar || avatarEmoji(p.name),
          isMe: p.id === session.me.id, value: 0, text: '-', sub: ''
        });
      });
      countEl.textContent = full.length + '명';
      var medals = ['🥇', '🥈', '🥉'];
      var html = '';
      full.forEach(function (r, i) {
        var pct = Math.max(0, Math.min(100, r.value));
        html += '<li class="mp-lb-row rank-' + (i + 1) + (r.isMe ? ' me' : '') + '" data-pid="' + esc(r.id) + '">' +
          '<span class="mp-lb-rank">' + (i < 3 ? medals[i] : (i + 1)) + '</span>' +
          '<span class="mp-lb-dot" style="background:' + esc(r.color) + '">' + esc(r.avatar) + '</span>' +
          '<span class="mp-lb-info">' +
            '<span class="mp-lb-name">' + esc(r.name) + (r.isMe ? ' <i class="mp-lb-me">나</i>' : '') + '</span>' +
            (r.sub ? '<span class="mp-lb-sub">' + esc(r.sub) + '</span>' : '') +
            '<span class="mp-lb-bar"><i style="width:' + pct + '%"></i></span>' +
          '</span>' +
          '<span class="mp-lb-val">' + esc(r.text) + '</span>' +
        '</li>';
      });
      listEl.innerHTML = html;
    }

    return {
      el: wrap,
      update: render,
      destroy: function () {
        try { unsub(); } catch (e) {}
        if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
      }
    };
  }

  /* ------------------------------------------------------------------
   * 💖 응원 모드 (비경쟁 협동): 팀 별빛 게이지 + 응원 스티커 + 따뜻한 마무리
   * ------------------------------------------------------------------ */
  var CHEER_STICKERS = [
    { key: 'clap', label: '👏 잘했어!' },
    { key: 'heart', label: '💖 힘내!' },
    { key: 'star', label: '✨ 대단해!' },
    { key: 'hype', label: '🙌 화이팅!' },
    { key: 'rainbow', label: '🌈 멋져!' }
  ];

  function showCheerFly(sticker, name) {
    try {
      var el = document.createElement('div');
      el.className = 'cheer-fly';
      el.innerHTML = '<span class="cf-sticker">' + esc(sticker) + '</span>' + (name ? '<small>' + esc(name) + '</small>' : '');
      el.style.left = (18 + Math.random() * 56) + '%';
      document.body.appendChild(el);
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 1900);
    } catch (e) {}
  }

  function mountCheerPanel(container, session, opts) {
    opts = opts || {};
    if (!container || !session) return { setState: function () {}, destroy: function () {}, el: null, sendCheer: function () {} };
    var wrap = document.createElement('div');
    wrap.className = 'mp-cheer';
    wrap.innerHTML =
      '<div class="mp-cheer-head">' +
        '<span class="mp-cheer-title">' + esc(opts.title || '💖 우리 팀 별빛 게이지') + '</span>' +
        '<b class="mp-cheer-pct">0%</b>' +
      '</div>' +
      '<div class="mp-cheer-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i class="mp-cheer-fill"></i></div>' +
      '<div class="mp-cheer-goal">' + esc(opts.goalLabel || '모두의 점수를 하나로 모아 100%를 채워요! 승패는 없어요 💖') + '</div>' +
      '<div class="mp-cheer-chips"></div>' +
      '<div class="mp-cheer-btns" role="group" aria-label="응원 보내기">' +
        CHEER_STICKERS.map(function (s) {
          return '<button type="button" class="mp-cheer-btn" data-sticker="' + esc(s.label) + '" data-sfx="tap">' + esc(s.label) + '</button>';
        }).join('') +
      '</div>' +
      '<div class="mp-cheer-meta"><span class="mp-cheer-count">주고받은 응원 0번</span><span class="mp-cheer-bonus">응원 보너스 +0%</span></div>';
    container.appendChild(wrap);
    var pctEl = wrap.querySelector('.mp-cheer-pct');
    var barEl = wrap.querySelector('.mp-cheer-bar');
    var fillEl = wrap.querySelector('.mp-cheer-fill');
    var chipsEl = wrap.querySelector('.mp-cheer-chips');
    var countEl = wrap.querySelector('.mp-cheer-count');
    var bonusEl = wrap.querySelector('.mp-cheer-bonus');

    function setState(st) {
      st = st || {};
      var gauge = Math.max(0, Math.min(100, Math.round(Number(st.gauge) || 0)));
      pctEl.textContent = gauge + '%';
      fillEl.style.width = gauge + '%';
      barEl.setAttribute('aria-valuenow', String(gauge));
      wrap.classList.toggle('full', gauge >= 100);
      var players = session.getPlayers();
      var prog = st.progress || {};
      var html = '';
      players.forEach(function (p) {
        var pv = Math.max(0, Math.min(100, Math.round(Number(prog[p.id]) || 0)));
        html += '<span class="mp-cheer-chip' + (p.id === session.me.id ? ' me' : '') + '" data-pid="' + esc(p.id) + '">' +
          '<span class="cc-dot" style="background:' + esc(p.color) + '">' + esc(p.avatar || avatarEmoji(p.name)) + '</span>' +
          esc(p.name) + ' <b>' + pv + '%</b></span>';
      });
      chipsEl.innerHTML = html;
      var cheers = st.cheers || {};
      var given = cheers.given || {};
      var received = cheers.received || {};
      var total = 0;
      Object.keys(given).forEach(function (k) { total += Number(given[k]) || 0; });
      var mine = (Number(given[session.me.id]) || 0) + (Number(received[session.me.id]) || 0);
      countEl.textContent = '주고받은 응원 ' + total + '번 (내가 ' + mine + '번)';
      bonusEl.textContent = '응원 보너스 +' + (Number(st.bonus) || 0) + '%';
    }

    wrap.querySelectorAll('.mp-cheer-btn').forEach(function (b) {
      b.addEventListener('click', function () {
        if (opts.onCheer) opts.onCheer(b.getAttribute('data-sticker'));
      });
    });
    return {
      el: wrap,
      setState: setState,
      destroy: function () { if (wrap.parentNode) wrap.parentNode.removeChild(wrap); }
    };
  }

  /**
   * 응원 모드 키트 — 팀 공동 게이지 집계 + 응원 스티커 중계 + 따뜻한 마무리 화면
   * opts: { icon, title, goal, goalLabel, onFinish(stats), onRestart(), onExit() }
   */
  function createCheerKit(session, opts) {
    opts = opts || {};
    var isHost = session.role === 'host';
    var progress = {},
      reports = {},
      given = {},
      received = {},
      bonus = 0,
      gauge = 0,
      finished = false;
    var panelCtl = null;
    var finishModal = null;
    var unsubs = [];
    var container = opts.container || null;

    function ids() {
      var out = [], ps = session.getPlayers();
      for (var i = 0; i < ps.length; i++) out.push(ps[i].id);
      if (out.indexOf('host') < 0) out.push('host');
      if (out.indexOf(session.me.id) < 0) out.push(session.me.id);
      return out;
    }
    function ensure() {
      var all = ids();
      for (var i = 0; i < all.length; i++) {
        if (progress[all[i]] === undefined) progress[all[i]] = 0;
        if (reports[all[i]] === undefined) reports[all[i]] = 0;
        if (given[all[i]] === undefined) given[all[i]] = 0;
        if (received[all[i]] === undefined) received[all[i]] = 0;
      }
    }
    function totalCheers() {
      var t = 0;
      Object.keys(given).forEach(function (k) { t += Number(given[k]) || 0; });
      return t;
    }
    function stateObj() {
      return { gauge: gauge, progress: progress, bonus: bonus, cheers: { given: given, received: received }, reports: reports };
    }
    function renderPanel() {
      if (panelCtl) panelCtl.setState(stateObj());
    }

    function hostUpdate() {
      ensure();
      var all = session.getPlayers().map(function (p) { return p.id; });
      if (!all.length) all = ids();
      var sum = 0;
      for (var i = 0; i < all.length; i++) sum += Number(progress[all[i]]) || 0;
      var avg = all.length ? sum / all.length : 0;
      bonus = Math.min(20, totalCheers() * 2);
      gauge = Math.min(100, Math.round(avg + bonus));
      session.send('ch:gauge', stateObj());
      renderPanel();
      if (gauge >= 100 && !finished) hostFinish();
    }

    function onCheerAll(fromId, name, sticker) {
      var mine = fromId === session.me.id;
      ArcadeAudio.play('emoji');
      showCheerFly(sticker, name);
      var text = mine ? '내 응원을 모두에게 보냈어요! ' + sticker : (name || '친구') + '님이 응원했어요! ' + sticker;
      try { ArcadeUI.toast(text, 1700); } catch (e) {}
      renderPanel();
    }

    function hostCheer(fromId, fromName, sticker) {
      ensure();
      given[fromId] = (Number(given[fromId]) || 0) + 1;
      var ps = session.getPlayers();
      for (var i = 0; i < ps.length; i++) {
        if (ps[i].id !== fromId) received[ps[i].id] = (Number(received[ps[i].id]) || 0) + 1;
      }
      bonus = Math.min(20, totalCheers() * 2);
      session.send('ch:cheerAll', { from: fromId, name: fromName, sticker: sticker });
      onCheerAll(fromId, fromName, sticker);
      hostUpdate();
    }

    function sendCheer(sticker) {
      if (!sticker) return;
      if (isHost) hostCheer(session.me.id, session.me.name, sticker);
      else session.send('ch:cheer', { sticker: sticker });
    }

    function report(pct) {
      ensure();
      pct = Math.max(0, Math.min(100, Number(pct) || 0));
      if (isHost) {
        if (pct > (progress[session.me.id] || 0)) progress[session.me.id] = Math.round(pct);
        reports[session.me.id] = (Number(reports[session.me.id]) || 0) + 1;
        hostUpdate();
      } else {
        if (pct > (progress[session.me.id] || 0)) progress[session.me.id] = Math.round(pct);
        reports[session.me.id] = (Number(reports[session.me.id]) || 0) + 1;
        session.send('ch:progress', { pct: Math.round(pct) });
      }
    }

    // 방장: 특정 플레이어 진행률 직접 설정 (스타 반응 등 호스트가 계산한 경우)
    function setPlayerProgress(id, pct) {
      if (!isHost) return;
      ensure();
      pct = Math.max(0, Math.min(100, Number(pct) || 0));
      if (pct > (progress[id] || 0)) progress[id] = Math.round(pct);
      reports[id] = (Number(reports[id]) || 0) + 1;
      hostUpdate();
    }

    function badgeMap(players) {
      // 칭찬 배지: 최고 기록에게 하나씩 + 모두에게 기본 배지
      var out = {};
      players.forEach(function (p) { out[p.id] = []; });
      function topOf(map) {
        var best = null, bestV = 0;
        players.forEach(function (p) {
          var v = Number(map[p.id]) || 0;
          if (v > bestV) { bestV = v; best = p.id; }
        });
        return bestV > 0 ? best : null;
      }
      var cheerKing = topOf(given);
      if (cheerKing) out[cheerKing].push('📣 응원대장');
      var popular = topOf(received);
      if (popular && popular !== cheerKing) out[popular].push('💖 인기스타');
      var grit = topOf(reports);
      if (grit) out[grit].push('🔥 끈기왕');
      var star = topOf(progress);
      if (star) out[star].push('✨ 콤보요정');
      players.forEach(function (p) {
        if (!out[p.id].length) out[p.id].push('🌟 별빛 친구');
      });
      return out;
    }

    function showFinish(data) {
      if (finishModal) { try { finishModal.close(); } catch (e) {} finishModal = null; }
      finished = true;
      gauge = Number(data.gauge) || gauge;
      progress = data.progress || progress;
      bonus = Number(data.bonus) || bonus;
      if (data.cheers) { given = data.cheers.given || given; received = data.cheers.received || received; }
      reports = data.reports || reports;
      renderPanel();
      var ps = session.getPlayers();
      var badges = badgeMap(ps);
      var stars = gauge >= 100 ? 5 : (gauge >= 70 ? 4 : 3);
      var totalGiven = totalCheers();
      var html =
        '<div class="big-stars mp-cheer-stars">' + (typeof ArcadeUI !== 'undefined' ? ArcadeUI.starsHTML(stars, 5) : '') + '</div>' +
        '<div class="result-line"><b>함께 모은 별</b> ⭐ ' + stars + '개 · 팀 게이지 <b>' + gauge + '%</b></div>' +
        '<div class="result-line">주고받은 응원 <b>' + totalGiven + '번</b> (응원 보너스 +' + (Number(data.bonus) || 0) + '%)</div>' +
        '<div class="mp-cheer-records">';
      ps.forEach(function (p) {
        var pv = Math.round(Number(progress[p.id]) || 0);
        var myG = Number(given[p.id]) || 0;
        var myR = Number(received[p.id]) || 0;
        html += '<div class="mp-cheer-record" data-pid="' + esc(p.id) + '">' +
          '<span class="mcr-dot" style="background:' + esc(p.color) + '">' + esc(p.avatar || avatarEmoji(p.name)) + '</span>' +
          '<span class="mcr-info"><b>' + esc(p.name) + '</b>' +
            '<span class="mcr-badges">' + (badges[p.id] || []).map(function (b) { return '<i>' + esc(b) + '</i>'; }).join('') + '</span>' +
            '<span class="mcr-sub">진행 ' + pv + '% · 보낸 응원 ' + myG + ' · 받은 응원 ' + myR + '</span>' +
          '</span></div>';
      });
      html += '</div>';
      var buttons = [];
      if (isHost) {
        if (opts.onRestart) buttons.push({ label: '🔁 한 번 더 함께', variant: 'pink', sfx: 'tap', onClick: function () { finishModal = null; reset(); if (opts.onRestart) opts.onRestart(); } });
      } else {
        buttons.push({ label: '🔁 다시 함께 놀기 요청', variant: 'pink', sfx: 'tap', onClick: function () { finishModal = null; session.send('ch:rematch', {}); ArcadeUI.toast('다시 함께 놀자고 요청했어요! 💖', 1600); } });
      }
      buttons.push({ label: '🎮 게임 메뉴로', variant: 'white', sfx: 'tap', onClick: function () { finishModal = null; if (opts.onExit) opts.onExit(); } });
      finishModal = ArcadeUI.modal({
        icon: '🎉💖',
        title: '우리 팀 성공! 모두가 최고예요!',
        subtitle: (opts.title || '응원 모드') + ' · 승패 없이 함께 만든 별빛',
        html: html,
        buttons: buttons,
        dismissible: false
      });
      ArcadeAudio.play('win');
      ArcadeUI.confetti(52);
      ArcadeUI.vibrate([45, 35, 70]);
      if (opts.onFinish) opts.onFinish(data);
    }

    function hostFinish() {
      if (!isHost || finished) return;
      ensure();
      var all = session.getPlayers().map(function (p) { return p.id; });
      var sum = 0;
      for (var i = 0; i < all.length; i++) sum += Number(progress[all[i]]) || 0;
      var avg = all.length ? sum / all.length : 0;
      bonus = Math.min(20, totalCheers() * 2);
      gauge = Math.min(100, Math.round(avg + bonus));
      var data = stateObj();
      data.gauge = gauge;
      session.send('ch:finish', data);
      showFinish(data);
    }

    function applyGauge(st) {
      gauge = Math.max(0, Math.min(100, Math.round(Number(st.gauge) || 0)));
      if (st.progress) progress = st.progress;
      if (st.cheers) { given = st.cheers.given || given; received = st.cheers.received || received; }
      if (st.reports) reports = st.reports;
      bonus = Number(st.bonus) || 0;
      renderPanel();
    }

    function reset() {
      finished = false;
      progress = {}; reports = {}; given = {}; received = {}; bonus = 0; gauge = 0;
      ensure();
      if (isHost) { session.send('ch:reset', {}); hostUpdate(); } else renderPanel();
    }

    unsubs.push(session.on('message', function (msg) {
      if (!msg) return;
      var t = msg.type, d = msg.data || {};
      if (isHost) {
        if (t === 'ch:progress') {
          ensure();
          var pv = Math.max(0, Math.min(100, Number(d.pct) || 0));
          if (pv > (progress[msg.from] || 0)) progress[msg.from] = Math.round(pv);
          reports[msg.from] = (Number(reports[msg.from]) || 0) + 1;
          hostUpdate();
        } else if (t === 'ch:cheer') {
          var p = null, ps = session.getPlayers();
          for (var i = 0; i < ps.length; i++) if (ps[i].id === msg.from) p = ps[i];
          hostCheer(msg.from, p ? p.name : '친구', d.sticker || '💖 힘내!');
        } else if (t === 'ch:rematch') {
          if (finished && opts.onRestart) { reset(); opts.onRestart(); }
        }
      } else {
        if (t === 'ch:gauge') applyGauge(d);
        else if (t === 'ch:cheerAll') onCheerAll(d.from, d.name, d.sticker);
        else if (t === 'ch:finish') showFinish(d);
        else if (t === 'ch:reset') { finished = false; progress = {}; reports = {}; given = {}; received = {}; bonus = 0; gauge = 0; renderPanel(); }
      }
    }));
    unsubs.push(session.on('players', function () { ensure(); renderPanel(); }));

    ensure();
    if (container) {
      panelCtl = mountCheerPanel(container, session, {
        title: opts.panelTitle || '💖 우리 팀 별빛 게이지',
        goalLabel: opts.goalLabel,
        onCheer: sendCheer
      });
      renderPanel();
    }

    return {
      panel: function () { return panelCtl; },
      report: report,
      setPlayerProgress: setPlayerProgress,
      sendCheer: sendCheer,
      finish: hostFinish,
      isFinished: function () { return finished; },
      getGauge: function () { return gauge; },
      getState: function () { return stateObj(); },
      reset: reset,
      closeFinish: function () { if (finishModal) { try { finishModal.close(); } catch (e) {} finishModal = null; } },
      destroy: function () {
        unsubs.forEach(function (fn) { try { fn(); } catch (e) {} });
        unsubs = [];
        if (panelCtl) { try { panelCtl.destroy(); } catch (e) {} panelCtl = null; }
        if (finishModal) { try { finishModal.close(); } catch (e) {} finishModal = null; }
      }
    };
  }

  /* ------------------------------------------------------------------
   * 공개 API
   * ------------------------------------------------------------------ */
  function host(code, me, opts) {
    opts = opts || {};
    var s = new Session({ role: 'host', code: code, me: me, gameId: opts.gameId, transport: opts.transport, roomMode: opts.roomMode });
    return s._start();
  }

  function join(code, me, opts) {
    opts = opts || {};
    var s = new Session({ role: 'guest', code: code, me: me, gameId: opts.gameId, transport: opts.transport, roomMode: opts.roomMode });
    return s._start();
  }

  window.ArcadeMP = {
    MAX_PLAYERS: MAX_PLAYERS,
    FULL_MESSAGE: FULL_MESSAGE,
    EMOJIS: EMOJIS,
    BAR_EMOJIS: BAR_EMOJIS,
    AVATARS: AVATARS,
    PALETTE: PALETTE,
    Session: Session,
    host: host,
    join: join,
    openLobby: openLobby,
    mountPlayBar: mountPlayBar,
    mountLeaderboard: mountLeaderboard,
    CHEER_STICKERS: CHEER_STICKERS,
    mountCheerPanel: mountCheerPanel,
    createCheerKit: createCheerKit,
    showCheerFly: showCheerFly,
    showFloatingEmoji: showFloatingEmoji,
    colorForName: colorForName,
    statusText: statusText,
    randomRoomCode: randomRoomCode,
    errorMessageFor: errorMessageFor,
    inviteLink: inviteLink,
    useFirebase: useFirebase
  };
})();
