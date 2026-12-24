/*
 * 진행도·별점·플레이어 이름 저장 (localStorage)
 * - 게임별 스테이지 별점(최고 기록 유지), 최고 기록, 마지막 플레이어 이름/색
 */
(function () {
  'use strict';

  var KEY = 'arcade_progress_v1';

  function emptyState() {
    return { games: {}, player: { name: '아이1', color: '#ff6fa8' } };
  }

  function load() {
    try {
      var raw = window.localStorage.getItem(KEY);
      if (!raw) return emptyState();
      var data = JSON.parse(raw);
      if (!data || typeof data !== 'object') return emptyState();
      if (!data.games || typeof data.games !== 'object') data.games = {};
      if (!data.player) data.player = { name: '아이1', color: '#ff6fa8' };
      return data;
    } catch (e) {
      return emptyState();
    }
  }

  function save(state) {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(state));
      return true;
    } catch (e) {
      return false;
    }
  }

  function game(state, gameId) {
    if (!state.games[gameId]) state.games[gameId] = { stars: {}, best: {} };
    if (!state.games[gameId].stars) state.games[gameId].stars = {};
    if (!state.games[gameId].best) state.games[gameId].best = {};
    return state.games[gameId];
  }

  var ArcadeStorage = {
    /**
     * 스테이지 별점을 기록한다(기존보다 높을 때만 갱신).
     * @returns {{saved:boolean, best:number, improved:boolean}}
     */
    recordStars: function (gameId, stageKey, stars) {
      var state = load();
      var g = game(state, gameId);
      var k = String(stageKey);
      var prev = Number(g.stars[k] || 0);
      var next = Math.max(prev, Math.min(3, Math.max(0, Number(stars) || 0)));
      var improved = next > prev;
      g.stars[k] = next;
      save(state);
      return { saved: true, best: next, improved: improved };
    },

    getStars: function (gameId, stageKey) {
      var g = game(load(), gameId);
      return Number(g.stars[String(stageKey)] || 0);
    },

    getStarsMap: function (gameId) {
      return game(load(), gameId).stars;
    },

    totalStars: function (gameId) {
      var g = game(load(), gameId);
      return Object.keys(g.stars).reduce(function (sum, k) {
        return sum + Number(g.stars[k] || 0);
      }, 0);
    },

    /**
     * 최고 기록(시간/횟수 등). lowerIsBetter=true면 작을수록 좋은 기록.
     * @returns {{value:number, improved:boolean}}
     */
    recordBest: function (gameId, key, value, lowerIsBetter) {
      var state = load();
      var g = game(state, gameId);
      var k = String(key);
      var num = Number(value);
      if (!isFinite(num)) return { value: 0, improved: false };
      var prev = g.best[k];
      var improved = false;
      if (prev === undefined || prev === null) {
        g.best[k] = num;
        improved = true;
      } else if (lowerIsBetter ? num < Number(prev) : num > Number(prev)) {
        g.best[k] = num;
        improved = true;
      }
      save(state);
      return { value: g.best[k], improved: improved };
    },

    getBest: function (gameId, key, fallback) {
      var g = game(load(), gameId);
      var v = g.best[String(key)];
      return (v === undefined || v === null) ? fallback : Number(v);
    },

    getPlayer: function () {
      return load().player;
    },

    setPlayer: function (player) {
      var state = load();
      var name = String((player && player.name) || '아이1').trim().slice(0, 8) || '아이1';
      var color = (player && player.color) || '#ff6fa8';
      state.player = { name: name, color: color };
      save(state);
    },

    resetGame: function (gameId) {
      var state = load();
      delete state.games[gameId];
      save(state);
    }
  };

  window.ArcadeStorage = ArcadeStorage;
})();
