/*
 * 🐱 미야오도쿠 — 퍼즐 생성기 & 유일해 솔버 (MeowCore)
 * ------------------------------------------------------------
 * 규칙(퀸즈 퍼즐 계열):
 *   1) 색깔(영역)마다 고양이 정확히 1마리
 *   2) 가로줄·세로줄마다 고양이 정확히 1마리
 *   3) 고양이끼리 8방향(상·하·좌·우 + 대각선)으로 닿으면 안 돼요
 *
 * - solve(n, regions, limit): 백트래킹으로 해(정답)의 개수를 센다 (최대 limit개까지)
 * - generatePuzzle(n, seed): 시드 기반으로 '해가 정확히 1개(유일해)'인 퍼즐을 만든다
 *   (무한 레벨·데일리 퍼즐용. 같은 seed → 언제나 같은 퍼즐)
 * - validatePuzzle(puzzle): 유일해·영역 연결·정답 유효성 종합 검증
 *
 * 모든 좌표: regions[cells] 는 길이 n*n 의 1차원 배열, index = r*n + c, 값 = 영역 번호(0..n-1).
 * solution: 길이 n 배열, solution[r] = r번째 가로줄 고양이의 열 번호.
 */
(function (global) {
  'use strict';

  /* ---------------------------- 난수 ---------------------------- */
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function randInt(rng, n) { return Math.floor(rng() * n) % n; }

  function shuffle(arr, rng) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = randInt(rng, i + 1);
      var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }

  /* ------------------------ 고양이 배치(순열) ------------------------ */
  // |cols[r] - cols[r+1]| >= 2 : 세로로 이웃한 행끼리 대각선으로도 닿지 않게
  function genQueens(n, rng) {
    var cols = [];
    for (var i = 0; i < n; i++) cols.push(i);
    for (var guard = 0; guard < 8000; guard++) {
      shuffle(cols, rng);
      var ok = true;
      for (var r = 0; r < n - 1; r++) {
        if (Math.abs(cols[r] - cols[r + 1]) < 2) { ok = false; break; }
      }
      if (ok) return cols.slice();
    }
    return null;
  }

  /* ------------------------ 영역 나누기 (성장) ------------------------ */
  // 각 고양이 자리에서 시작해 영역을 키운다. 영역 번호 = 고양이의 행 번호.
  // 목표 크기를 무작위로 정해 두어 영역이 한쪽으로 너무 쏠리지 않게 한다.
  function growTarget(n, cols, rng) {
    var total = n * n;
    var target = [], w = [], sumW = 0, i;
    for (i = 0; i < n; i++) { w[i] = Math.pow(rng(), 1.5) + 0.15; sumW += w[i]; }
    for (i = 0; i < n; i++) {
      target[i] = Math.max(1.0, Math.min(total - (n - 1), total * w[i] / sumW));
    }
    var reg = new Int16Array(total);
    for (i = 0; i < total; i++) reg[i] = -1;
    var frontier = [], sizes = [];
    for (i = 0; i < n; i++) { frontier.push([]); sizes.push(1); }
    var DR = [-1, 1, 0, 0], DC = [0, 0, -1, 1];
    for (var r = 0; r < n; r++) {
      var c = cols[r];
      reg[r * n + c] = r;
    }
    for (r = 0; r < n; r++) {
      c = cols[r];
      for (var d = 0; d < 4; d++) {
        var nr = r + DR[d], nc = c + DC[d];
        if (nr >= 0 && nr < n && nc >= 0 && nc < n && reg[nr * n + nc] < 0) frontier[r].push(nr * n + nc);
      }
    }
    var remaining = total - n;
    while (remaining > 0) {
      var active = [];
      for (i = 0; i < n; i++) if (frontier[i].length) active.push(i);
      if (!active.length) return null;
      var pool = [];
      for (i = 0; i < active.length; i++) if (sizes[active[i]] < target[active[i]]) pool.push(active[i]);
      if (!pool.length) pool = active;
      var ws = [], sum = 0;
      for (i = 0; i < pool.length; i++) {
        var wv = Math.max(0.05, target[pool[i]] - sizes[pool[i]] + 0.3);
        ws.push(wv); sum += wv;
      }
      var pick = rng() * sum, chosen = pool[pool.length - 1];
      for (i = 0; i < pool.length; i++) { pick -= ws[i]; if (pick <= 0) { chosen = pool[i]; break; } }
      var fr = frontier[chosen];
      var idx = randInt(rng, fr.length);
      var cell = fr[idx]; fr[idx] = fr[fr.length - 1]; fr.pop();
      if (reg[cell] >= 0) continue;
      reg[cell] = chosen; sizes[chosen]++; remaining--;
      var cr = Math.floor(cell / n), cc = cell % n;
      for (d = 0; d < 4; d++) {
        var ar = cr + DR[d], ac = cc + DC[d];
        if (ar >= 0 && ar < n && ac >= 0 && ac < n) {
          var aidx = ar * n + ac;
          if (reg[aidx] < 0) fr.push(aidx);
        }
      }
    }
    return reg;
  }

  /* ---------------------------- 솔버 ---------------------------- */
  // 해의 개수를 센다. limit 개를 찾으면 멈춘다(유일해 확인에는 limit=2면 충분).
  function solve(n, regions, limit) {
    limit = limit || 2;
    var count = 0;
    function bt(r, prevCol, usedCols, usedRegs) {
      if (count >= limit) return;
      if (r === n) { count++; return; }
      var base = r * n;
      for (var c = 0; c < n; c++) {
        if ((usedCols >> c) & 1) continue;
        if (Math.abs(c - prevCol) < 2) continue;
        var g = regions[base + c];
        if ((usedRegs >> g) & 1) continue;
        bt(r + 1, c, usedCols | (1 << c), usedRegs | (1 << g));
        if (count >= limit) return;
      }
    }
    bt(0, -9, 0, 0);
    return count;
  }

  function allSolutions(n, regions, limit) {
    var sols = [], cur = new Array(n);
    function bt(r, prevCol, usedCols, usedRegs) {
      if (sols.length >= limit) return;
      if (r === n) { sols.push(cur.slice()); return; }
      var base = r * n;
      for (var c = 0; c < n; c++) {
        if ((usedCols >> c) & 1) continue;
        if (Math.abs(c - prevCol) < 2) continue;
        var g = regions[base + c];
        if ((usedRegs >> g) & 1) continue;
        cur[r] = c;
        bt(r + 1, c, usedCols | (1 << c), usedRegs | (1 << g));
        if (sols.length >= limit) return;
      }
    }
    bt(0, -9, 0, 0);
    return sols;
  }

  /* --------------------- 영역 다듬기(유일해 만들기) --------------------- */
  function regionCells(regions, n, g) {
    var out = [], total = n * n;
    for (var i = 0; i < total; i++) if (regions[i] === g) out.push(i);
    return out;
  }

  function isConnected(cells, n) {
    if (cells.length <= 1) return true;
    var inSet = {};
    for (var i = 0; i < cells.length; i++) inSet[cells[i]] = true;
    var seen = {}, stack = [cells[0]]; seen[cells[0]] = true; var cnt = 1;
    var DR = [-1, 1, 0, 0], DC = [0, 0, -1, 1];
    while (stack.length) {
      var cell = stack.pop(), r = Math.floor(cell / n), c = cell % n;
      for (var d = 0; d < 4; d++) {
        var nr = r + DR[d], nc = c + DC[d];
        if (nr < 0 || nr >= n || nc < 0 || nc >= n) continue;
        var q = nr * n + nc;
        if (inSet[q] && !seen[q]) { seen[q] = true; cnt++; stack.push(q); }
      }
    }
    return cnt === cells.length;
  }

  // 영역 g 에서 cell 을 떼어내도 g 가 연결된 채 남는가?
  function isMovable(regions, n, cell, g) {
    var cells = regionCells(regions, n, g);
    if (cells.length <= 1) return false;
    var rest = [];
    for (var i = 0; i < cells.length; i++) if (cells[i] !== cell) rest.push(cells[i]);
    return isConnected(rest, n);
  }

  function isQueenCell(cell, n, cols) {
    var r = Math.floor(cell / n), c = cell % n;
    return cols[r] === c;
  }

  // 대안 해(S)를 깨는 이동이 있으면 하고, 없으면 무작위 경계 이동으로 흔든다.
  function repair(n, regions, cols, rng, maxIter) {
    maxIter = maxIter || 220;
    var reg = new Int16Array(regions);
    var DR = [-1, 1, 0, 0], DC = [0, 0, -1, 1];
    for (var it = 0; it < maxIter; it++) {
      var sols = allSolutions(n, reg, 8);
      if (sols.length === 1) return { ok: true, regions: reg, iterations: it };
      var moved = false;
      for (var si = 0; si < sols.length && !moved; si++) {
        var S = sols[si];
        // 이 해가 진짜 정답(고양이 배치)과 같으면 건드리지 않는다.
        var same = true;
        for (var rr = 0; rr < n; rr++) if (S[rr] !== cols[rr]) { same = false; break; }
        if (same) continue;
        var cells = [];
        for (rr = 0; rr < n; rr++) cells.push(rr * n + S[rr]);
        for (var ci = 0; ci < cells.length && !moved; ci++) {
          var x = cells[ci];
          if (isQueenCell(x, n, cols)) continue;
          var g = reg[x];
          if (!isMovable(reg, n, x, g)) continue;
          var sRegs = {};
          for (var k = 0; k < cells.length; k++) if (cells[k] !== x) sRegs[reg[cells[k]]] = true;
          var xr = Math.floor(x / n), xc = x % n, cands = [];
          for (var d = 0; d < 4; d++) {
            var nr = xr + DR[d], nc = xc + DC[d];
            if (nr < 0 || nr >= n || nc < 0 || nc >= n) continue;
            var h = reg[nr * n + nc];
            if (h !== g && sRegs[h]) cands.push(h);
          }
          if (cands.length) {
            reg[x] = cands[randInt(rng, cands.length)];
            moved = true;
          }
        }
      }
      if (moved) continue;
      // 무작위 경계 이동 (퀸 칸은 옮기지 않는다)
      var tweaked = false;
      for (var t = 0; t < 300; t++) {
        var cell = randInt(rng, n * n);
        if (isQueenCell(cell, n, cols)) continue;
        var gg = reg[cell];
        if (!isMovable(reg, n, cell, gg)) continue;
        var cr = Math.floor(cell / n), cc = cell % n, nbs = [];
        for (var dd = 0; dd < 4; dd++) {
          var ar = cr + DR[dd], ac = cc + DC[dd];
          if (ar < 0 || ar >= n || ac < 0 || ac >= n) continue;
          var hn = reg[ar * n + ac];
          if (hn !== gg) nbs.push(hn);
        }
        if (!nbs.length) continue;
        reg[cell] = nbs[randInt(rng, nbs.length)];
        tweaked = true;
        break;
      }
      if (!tweaked) return { ok: false, regions: reg, iterations: it };
    }
    return { ok: solve(n, reg, 2) === 1, regions: reg, iterations: maxIter };
  }

  /* --------------------------- 검증 --------------------------- */
  function validatePuzzle(puzzle) {
    var errs = [];
    if (!puzzle || !puzzle.size || !puzzle.regions || !puzzle.solution) return { ok: false, errors: ['형식 오류'] };
    var n = puzzle.size, reg = puzzle.regions, sol = puzzle.solution;
    if (reg.length !== n * n) errs.push('regions 길이');
    if (sol.length !== n) errs.push('solution 길이');
    var used = {}, i, r, c;
    for (i = 0; i < reg.length; i++) {
      if (!(reg[i] >= 0 && reg[i] < n)) { errs.push('영역 번호 범위'); break; }
      used[reg[i]] = true;
    }
    for (i = 0; i < n; i++) if (!used[i]) errs.push('빈 영역 ' + i);
    for (i = 0; i < n; i++) {
      var cells = regionCells(reg, n, i);
      if (!isConnected(cells, n)) errs.push('영역 ' + i + ' 끊김');
    }
    var seenC = {}, seenG = {};
    for (r = 0; r < n; r++) {
      c = sol[r];
      if (!(c >= 0 && c < n)) { errs.push('정답 열 범위'); break; }
      if (seenC[c]) errs.push('정답 세로줄 중복');
      seenC[c] = true;
      var g = reg[r * n + c];
      if (seenG[g]) errs.push('정답 영역 중복');
      seenG[g] = true;
      if (r > 0 && Math.abs(sol[r] - sol[r - 1]) < 2) errs.push('정답 인접');
      // 영역 번호 = 고양이의 행 번호 규약 확인(각 영역이 자기 고양이를 품고 있는지)
      if (g !== r) errs.push('영역-고양이 규약');
    }
    var cnt = solve(n, reg, 2);
    if (cnt !== 1) errs.push('해 개수 ' + cnt);
    return { ok: errs.length === 0, errors: errs, solutions: cnt };
  }

  /* --------------------------- 생성 --------------------------- */
  function generatePuzzle(n, seed) {
    n = Math.max(5, Math.min(9, n || 5));
    var s = (seed >>> 0) || 1;
    var rng = mulberry32(s);
    for (var attempt = 0; attempt < 400; attempt++) {
      var cols = genQueens(n, rng);
      if (!cols) continue;
      var reg = growTarget(n, cols, rng);
      if (!reg) continue;
      var rep = repair(n, reg, cols, rng, 220);
      if (!rep.ok) continue;
      if (solve(n, rep.regions, 2) !== 1) continue;
      var flat = [];
      for (var i = 0; i < n * n; i++) flat.push(rep.regions[i]);
      var puzzle = { size: n, regions: flat, solution: cols, seed: s, attempts: attempt + 1 };
      if (validatePuzzle(puzzle).ok) return puzzle;
    }
    return null;
  }

  global.MeowCore = {
    mulberry32: mulberry32,
    genQueens: genQueens,
    growTarget: growTarget,
    solve: solve,
    allSolutions: allSolutions,
    validatePuzzle: validatePuzzle,
    generatePuzzle: generatePuzzle
  };
})(typeof window !== 'undefined' ? window : this);
