/* 🧩 움직이는 동물·캐릭터 퍼즐
 * - 살아 움직이는 장면(캔버스 애니메이션)을 조각으로 잘라 맞추는 퍼즐
 * - 1인 8스테이지 (동물 4 + 여자 캐릭터 4, 2×2 → 3×3 → 4×4)
 * - 기본: 톡톡 교환 모드 / 전환: 빈칸 슬라이딩 모드
 * - 2인 실시간 레이스 (같은 그림·같은 배치, 진행률 대결, 3판 2선승)
 */
(function () {
  'use strict';

  var GAME_ID = 'moving-puzzle';
  var MODE_KEY = 'arcade_mv_mode_v1';
  var LOGICAL = 600;      // 장면을 그리는 논리 좌표 크기
  var MASTER = 720;       // 장면 원본 캔버스(px) — 조각들이 여기서 잘려 나간다
  var TAU = Math.PI * 2;

  var $ = function (id) { return document.getElementById(id); };

  /* ==================================================================
   * 0. 작은 도우미들 (난수·도형)
   * ================================================================== */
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

  function rgb(hex, alpha) {
    var h = String(hex || '#ffffff').replace('#', '');
    if (h.length === 3) h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
    var n = parseInt(h, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + alpha + ')';
  }

  function bg(ctx, c1, c2, c3) {
    var g = ctx.createLinearGradient(0, 0, 0, LOGICAL);
    g.addColorStop(0, c1); g.addColorStop(0.6, c2); g.addColorStop(1, c3 || c2);
    ctx.fillStyle = g; ctx.fillRect(0, 0, LOGICAL, LOGICAL);
  }
  function circle(ctx, x, y, r, fill) {
    ctx.beginPath(); ctx.arc(x, y, Math.max(0.01, r), 0, TAU); ctx.fillStyle = fill; ctx.fill();
  }
  function ellipse(ctx, x, y, rx, ry, rot, fill) {
    ctx.beginPath(); ctx.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), rot || 0, 0, TAU); ctx.fillStyle = fill; ctx.fill();
  }
  function rr(ctx, x, y, w, h, r, fill) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
  }
  function tri(ctx, a, b, c, fill) {
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(c[0], c[1]); ctx.closePath();
    ctx.fillStyle = fill; ctx.fill();
  }
  function strokeLine(ctx, pts, color, w) {
    ctx.beginPath(); ctx.moveTo(pts[0], pts[1]);
    for (var i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
    ctx.strokeStyle = color; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke();
  }
  function strokeCurve(ctx, x0, y0, cx, cy, x1, y1, color, w) {
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(cx, cy, x1, y1);
    ctx.strokeStyle = color; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.stroke();
  }
  function heart(ctx, x, y, s, rot, fill) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot || 0);
    ctx.beginPath();
    ctx.moveTo(0, s * 0.95);
    ctx.bezierCurveTo(-s * 1.45, s * 0.05, -s * 0.85, -s * 1.05, 0, -s * 0.32);
    ctx.bezierCurveTo(s * 0.85, -s * 1.05, s * 1.45, s * 0.05, 0, s * 0.95);
    ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
    ctx.restore();
  }
  function starPath(ctx, x, y, R, r, n, rot) {
    ctx.beginPath();
    for (var i = 0; i < n * 2; i++) {
      var a = (rot || 0) + (i * Math.PI) / n;
      var rad = i % 2 === 0 ? R : r;
      var px = x + Math.cos(a - Math.PI / 2) * rad;
      var py = y + Math.sin(a - Math.PI / 2) * rad;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }
  function star(ctx, x, y, R, r, n, fill, rot) {
    starPath(ctx, x, y, R, r, n, rot); ctx.fillStyle = fill; ctx.fill();
  }
  function sparkle(ctx, x, y, R, fill, alpha) {
    ctx.save(); ctx.globalAlpha = alpha === undefined ? 1 : alpha;
    ctx.beginPath();
    ctx.moveTo(x, y - R);
    ctx.quadraticCurveTo(x + R * 0.12, y - R * 0.12, x + R, y);
    ctx.quadraticCurveTo(x + R * 0.12, y + R * 0.12, x, y + R);
    ctx.quadraticCurveTo(x - R * 0.12, y + R * 0.12, x - R, y);
    ctx.quadraticCurveTo(x - R * 0.12, y - R * 0.12, x, y - R);
    ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); ctx.restore();
  }
  function crescent(ctx, x, y, r, fill) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.arc(x + r * 0.44, y - r * 0.1, r * 0.86, 0, TAU, true);
    ctx.fillStyle = fill; ctx.fill('evenodd');
    ctx.restore();
  }
  function cloud(ctx, x, y, s, alpha) {
    ctx.save(); ctx.globalAlpha = alpha; ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x, y, 30 * s, 0, TAU);
    ctx.arc(x + 34 * s, y - 14 * s, 26 * s, 0, TAU);
    ctx.arc(x + 68 * s, y, 28 * s, 0, TAU);
    ctx.arc(x + 34 * s, y + 10 * s, 26 * s, 0, TAU);
    ctx.fill(); ctx.restore();
  }
  function daisy(ctx, x, y, r, petal, center, sway) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(sway || 0);
    for (var i = 0; i < 6; i++) {
      var a = (i / 6) * TAU;
      ellipse(ctx, Math.cos(a) * r, Math.sin(a) * r, r * 0.62, r * 0.42, a, petal);
    }
    circle(ctx, 0, 0, r * 0.52, center);
    ctx.restore();
  }

  function blinkOpen(t, phase) {
    var p = (((t + (phase || 0)) % 3.7) + 3.7) % 3.7;
    if (p < 0.16) return Math.max(0.06, Math.abs(p - 0.08) / 0.08);
    return 1;
  }
  function eye(ctx, x, y, r, open, iris) {
    if (open <= 0.14) {
      ctx.beginPath(); ctx.lineWidth = Math.max(2.5, r * 0.36); ctx.strokeStyle = '#3a2748'; ctx.lineCap = 'round';
      ctx.arc(x, y + r * 0.1, r * 0.95, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
      return;
    }
    ellipse(ctx, x, y, r, r * Math.max(0.14, open), 0, '#33213f');
    ellipse(ctx, x, y + r * 0.12, r * 0.74, r * 0.74 * open, 0, iris || '#7a56b8');
    ellipse(ctx, x, y + r * 0.18, r * 0.42, r * 0.42 * open, 0, '#1f1530');
    circle(ctx, x - r * 0.32, y - r * 0.34 * open, r * 0.3, '#ffffff');
    circle(ctx, x + r * 0.34, y + r * 0.3 * open, r * 0.14, 'rgba(255,255,255,0.9)');
  }

  function twinkles(ctx, t, count, seed, colors, yMax) {
    var rng = mulberry32(seed);
    for (var i = 0; i < count; i++) {
      var x = rng() * 600, y = rng() * (yMax || 420);
      var r = 2 + rng() * 4;
      var ph = rng() * TAU;
      var sp = 1.1 + rng() * 1.4;
      var a = 0.3 + 0.7 * Math.abs(Math.sin(t * sp + ph));
      sparkle(ctx, x, y, r * (1.3 + rng() * 0.6) * (0.8 + 0.4 * a), colors[i % colors.length], a);
    }
  }

  function floaters(ctx, t, kind, colors, count, seed, opts) {
    opts = opts || {};
    var rng = mulberry32(seed);
    var speed = opts.speed === undefined ? 16 : opts.speed;
    var sizeMin = opts.sizeMin || 8, sizeMax = opts.sizeMax || 15;
    for (var i = 0; i < count; i++) {
      var bx = rng() * 620 - 10;
      var by0 = rng() * 600;
      var sp = speed * (0.5 + rng());
      var sz = sizeMin + rng() * (sizeMax - sizeMin);
      var ph = rng() * TAU;
      var y = ((((by0 - t * sp) % 640) + 640) % 640) - 20;
      var x = bx + Math.sin(t * 1.4 + ph) * 16;
      var col = colors[i % colors.length];
      var rot = Math.sin(t * 1.6 + ph) * 0.5;
      ctx.save();
      ctx.globalAlpha = opts.alpha === undefined ? 0.82 : opts.alpha;
      if (kind === 'heart') heart(ctx, x, y, sz, rot, col);
      else if (kind === 'star') star(ctx, x, y, sz, sz * 0.46, 5, col, rot);
      else if (kind === 'sparkle') sparkle(ctx, x, y, sz, col, 0.55 + 0.45 * Math.sin(t * 4 + ph));
      else if (kind === 'petal') { ctx.translate(x, y); ctx.rotate(rot + ph); ellipse(ctx, 0, 0, sz, sz * 0.55, 0, col); }
      else if (kind === 'leaf') {
        ctx.translate(x, y); ctx.rotate(rot * 1.4);
        ellipse(ctx, 0, 0, sz, sz * 0.42, 0, col);
        strokeLine(ctx, [-sz * 0.8, 0, sz * 0.8, 0], 'rgba(255,255,255,0.55)', 1.6);
      } else if (kind === 'bubble') {
        circle(ctx, x, y, sz, col);
        circle(ctx, x - sz * 0.3, y - sz * 0.3, sz * 0.28, 'rgba(255,255,255,0.75)');
      } else if (kind === 'note') {
        ctx.translate(x, y); ctx.rotate(rot * 0.6);
        ellipse(ctx, 0, 0, sz, sz * 0.72, -0.3, col);
        strokeLine(ctx, [sz * 0.8, -sz * 0.2, sz * 0.8, -sz * 2.1], col, Math.max(2, sz * 0.26));
        strokeLine(ctx, [sz * 0.8, -sz * 2.1, sz * 1.7, -sz * 1.7], col, Math.max(2, sz * 0.26));
      } else if (kind === 'paw') {
        ctx.translate(x, y); ctx.rotate(rot * 0.5);
        circle(ctx, 0, sz * 0.3, sz * 0.7, col);
        circle(ctx, -sz * 0.8, -sz * 0.35, sz * 0.32, col);
        circle(ctx, -sz * 0.28, -sz * 0.75, sz * 0.32, col);
        circle(ctx, sz * 0.28, -sz * 0.75, sz * 0.32, col);
        circle(ctx, sz * 0.8, -sz * 0.35, sz * 0.32, col);
      }
      ctx.restore();
    }
  }

  /* ==================================================================
   * 1. 살아 움직이는 장면 8종 (t = 초, d = 축하 댄스 0~1)
   * ================================================================== */

  /* 🐰 깡총 아기 토끼 */
  function drawRabbit(ctx, t, d) {
    bg(ctx, '#b6e5ff', '#d8f4ff', '#e8fbe2');
    circle(ctx, 512, 84, 62, 'rgba(255,236,140,0.28)');
    circle(ctx, 512, 84, 42, 'rgba(255,236,140,0.95)');
    cloud(ctx, ((60 + t * 9) % 700) - 60, 108, 1.0, 0.9);
    cloud(ctx, ((380 + t * 6) % 700) - 60, 172, 0.75, 0.8);
    ellipse(ctx, 300, 640, 430, 130, 0, '#a5e5ad');
    ellipse(ctx, 90, 660, 250, 110, 0, '#8fdb99');
    ellipse(ctx, 520, 660, 240, 100, 0, '#96dfa0');
    daisy(ctx, 84, 548, 11, '#ffffff', '#ffd94a', Math.sin(t * 2) * 0.12);
    daisy(ctx, 512, 536, 12, '#ffe1ef', '#ffd94a', Math.sin(t * 2 + 1) * 0.12);
    daisy(ctx, 452, 566, 9, '#ffffff', '#ffb3d0', Math.sin(t * 2 + 2) * 0.12);
    daisy(ctx, 140, 578, 9, '#fff3b8', '#ffb13f', Math.sin(t * 2 + 3) * 0.12);
    floaters(ctx, t, 'heart', ['#ffd0e2', '#ffe6f1', '#ffc1d8'], 7, 11, { sizeMin: 8, sizeMax: 15 });
    floaters(ctx, t, 'sparkle', ['#fff8c4'], 6, 29, { sizeMin: 5, sizeMax: 10, speed: 10 });

    var hop = Math.abs(Math.sin(t * 3.0)) * (16 + 16 * d);
    var sk = 1 - Math.min(0.28, hop / 130);
    ellipse(ctx, 300, 548, 96 * sk, 17 * sk, 0, 'rgba(40,100,60,0.18)');

    ctx.save();
    ctx.translate(0, -hop);
    circle(ctx, 370, 452, 27, '#ffffff');
    ellipse(ctx, 258, 506, 35, 17, -0.16 + Math.sin(t * 3) * 0.12, '#f4f4fc');
    ellipse(ctx, 342, 506, 35, 17, 0.16 - Math.sin(t * 3 + 0.4) * 0.12, '#f4f4fc');
    ellipse(ctx, 300, 436, 76, 80, 0, '#ffffff');
    ellipse(ctx, 300, 458, 46, 46, 0, '#fff0f6');
    var armL = -0.85 + Math.sin(t * 4) * 0.35 * (1 + d);
    var armR = 0.8 - Math.sin(t * 4 + 1) * 0.35 * (1 + d);
    ctx.save(); ctx.translate(236, 418); ctx.rotate(armL); ellipse(ctx, 0, 28, 15, 36, 0, '#ffffff'); ctx.restore();
    ctx.save(); ctx.translate(366, 418); ctx.rotate(armR); ellipse(ctx, 0, 28, 15, 36, 0, '#ffffff'); ctx.restore();
    // 당근
    ctx.save(); ctx.translate(392, 462); ctx.rotate(0.55 + Math.sin(t * 4 + 1) * 0.2);
    tri(ctx, [-16, -30], [16, -30], [0, 34], '#ff9a3d');
    strokeLine(ctx, [-6, -26, -8, -4], 'rgba(255,255,255,0.5)', 3);
    ellipse(ctx, -10, -38, 8, 14, -0.5, '#5fc46a');
    ellipse(ctx, 8, -40, 8, 14, 0.4, '#6fd17a');
    ellipse(ctx, 0, -44, 7, 15, 0, '#58bd63');
    ctx.restore();
    // 귀
    ctx.save(); ctx.translate(264, 232); ctx.rotate(-0.16 + Math.sin(t * 2.2) * 0.14);
    ellipse(ctx, 0, -88, 27, 88, 0, '#ffffff'); ellipse(ctx, 0, -88, 13, 62, 0, '#ffc3da'); ctx.restore();
    ctx.save(); ctx.translate(336, 232); ctx.rotate(0.16 + Math.sin(t * 2.2 + 1.2) * 0.14);
    ellipse(ctx, 0, -88, 27, 88, 0, '#ffffff'); ellipse(ctx, 0, -88, 13, 62, 0, '#ffc3da'); ctx.restore();
    // 머리
    circle(ctx, 300, 292, 86, '#ffffff');
    ellipse(ctx, 244, 326, 18, 12, 0, 'rgba(255,150,180,0.55)');
    ellipse(ctx, 356, 326, 18, 12, 0, 'rgba(255,150,180,0.55)');
    var eo = blinkOpen(t, 0.5);
    eye(ctx, 268, 292, 13, eo, '#8a5a6a');
    eye(ctx, 332, 292, 13, eo, '#8a5a6a');
    ellipse(ctx, 300, 312, 9, 7, 0, '#ff8fb1');
    ctx.beginPath(); ctx.lineWidth = 4; ctx.strokeStyle = '#b07a8a'; ctx.lineCap = 'round';
    ctx.arc(291, 320, 9, 0.08 * Math.PI, 0.92 * Math.PI); ctx.stroke();
    ctx.beginPath(); ctx.arc(309, 320, 9, 0.08 * Math.PI, 0.92 * Math.PI); ctx.stroke();
    ctx.restore();
  }

  /* 🐱 윙크 아기 고양이 */
  function catEar(ctx, bx, by, dir, wig) {
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(dir * 0.16 + wig);
    ctx.scale(dir, 1);
    tri(ctx, [-30, 22], [2, -76], [48, 8], '#f7b267');
    tri(ctx, [-14, 8], [2, -48], [28, 2], '#ffc3da');
    ctx.restore();
  }
  function drawCat(ctx, t, d) {
    bg(ctx, '#ffe0ee', '#fff2ea', '#fff9f0');
    // 부드러운 배경 동그라미
    circle(ctx, 92, 110, 66, 'rgba(255,255,255,0.5)');
    circle(ctx, 508, 170, 84, 'rgba(255,255,255,0.45)');
    circle(ctx, 460, 70, 26, 'rgba(255,255,255,0.6)');
    ellipse(ctx, 300, 610, 380, 100, 0, '#ffd3e6');
    // 실뭉치
    circle(ctx, 100, 520, 36, '#ffb6d8');
    strokeLine(ctx, [74, 506, 104, 530, 78, 548, 110, 556], 'rgba(255,255,255,0.6)', 5);
    floaters(ctx, t, 'bubble', ['rgba(255,255,255,0.55)'], 8, 41, { sizeMin: 7, sizeMax: 16, speed: 12 });
    floaters(ctx, t, 'heart', ['#ffc4de', '#ffd9ec'], 6, 17, { sizeMin: 8, sizeMax: 14 });

    ellipse(ctx, 300, 546, 100, 18, 0, 'rgba(150,70,100,0.15)');

    // 꼬리
    var sway = Math.sin(t * 2.6) * 38;
    ctx.save(); ctx.lineCap = 'round'; ctx.strokeStyle = '#f2a65a'; ctx.lineWidth = 24;
    ctx.beginPath(); ctx.moveTo(374, 486); ctx.quadraticCurveTo(470, 474, 452 + sway * 0.5, 384 + sway * 0.6); ctx.stroke();
    ctx.restore();

    // 몸통 + 앞발
    ellipse(ctx, 300, 448, 80, 82, 0, '#fff2dd');
    ellipse(ctx, 258, 512, 32, 19, 0, '#fff6e8');
    ellipse(ctx, 342, 512, 32, 19, 0, '#fff6e8');
    ellipse(ctx, 258, 512, 13, 8, 0, '#ffc4de');
    ellipse(ctx, 342, 512, 13, 8, 0, '#ffc4de');

    // 목걸이 + 방울
    rr(ctx, 264, 372, 72, 16, 8, '#ff6b8a');
    var bellSw = Math.sin(t * 2.6 + 0.5) * 7;
    circle(ctx, 300 + bellSw, 398, 13, '#ffd94a');
    circle(ctx, 297 + bellSw, 394, 4, 'rgba(255,255,255,0.8)');

    // 귀 + 머리
    var twitchL = Math.sin(t * 2.9) * 0.1;
    var twitchR = Math.sin(t * 2.9 + 1.4) * 0.1;
    ctx.save(); ctx.translate(300, 296);
    ctx.rotate(Math.sin(t * 1.4) * 0.02 * (1 + d));
    ctx.translate(-300, -296);
    catEar(ctx, 226, 240, -1, twitchL);
    catEar(ctx, 374, 240, 1, twitchR);
    circle(ctx, 300, 296, 88, '#fff2dd');
    // 무늬
    ctx.save(); ctx.beginPath(); ctx.arc(300, 296, 86, 0, TAU); ctx.clip();
    ellipse(ctx, 258, 226, 52, 34, -0.3, '#f7b267');
    ellipse(ctx, 300, 214, 16, 26, 0, '#f7b267');
    ctx.restore();
    ellipse(ctx, 246, 330, 18, 12, 0, 'rgba(255,140,170,0.55)');
    ellipse(ctx, 354, 330, 18, 12, 0, 'rgba(255,140,170,0.55)');
    // 왼쪽 눈: 깜빡 깜빡
    var eo = blinkOpen(t, 0.8);
    eye(ctx, 264, 298, 14, eo, '#8a5a2a');
    // 오른쪽 눈: 윙크!
    var wk = Math.sin(t * 2.2) * 2.5;
    ctx.beginPath(); ctx.lineWidth = 6; ctx.strokeStyle = '#3a2a3a'; ctx.lineCap = 'round';
    ctx.moveTo(318, 298); ctx.quadraticCurveTo(336, 282 + wk, 354, 298); ctx.stroke();
    sparkle(ctx, 368, 274, 7 + Math.sin(t * 5) * 2.5, '#fff3b0', 0.95);
    // 코·입
    tri(ctx, [292, 322], [308, 322], [300, 333], '#ff8fb1');
    ctx.beginPath(); ctx.lineWidth = 4; ctx.strokeStyle = '#a06848'; ctx.lineCap = 'round';
    ctx.arc(291, 334, 9, 0.08 * Math.PI, 0.92 * Math.PI); ctx.stroke();
    ctx.arc(309, 334, 9, 0.08 * Math.PI, 0.92 * Math.PI); ctx.stroke();
    // 수염
    var ws = Math.sin(t * 3) * 3;
    strokeLine(ctx, [232, 316, 168, 304 + ws], '#c99878', 3);
    strokeLine(ctx, [230, 328, 164, 330 + ws], '#c99878', 3);
    strokeLine(ctx, [232, 340, 170, 356 + ws], '#c99878', 3);
    strokeLine(ctx, [368, 316, 432, 304 + ws], '#c99878', 3);
    strokeLine(ctx, [370, 328, 436, 330 + ws], '#c99878', 3);
    strokeLine(ctx, [368, 340, 430, 356 + ws], '#c99878', 3);
    ctx.restore();
  }

  /* 🐼 대나무 냠냠 판다 */
  function bambooStalk(ctx, x, w, phase, t) {
    ctx.save();
    ctx.translate(x, 0);
    ctx.rotate(Math.sin(t * 1.1 + phase) * 0.012);
    rr(ctx, -w / 2, -20, w, 660, w / 2, '#7cc96a');
    rr(ctx, -w / 2 + 4, -20, w * 0.26, 660, w * 0.13, 'rgba(255,255,255,0.22)');
    for (var y = 60; y < 620; y += 100) rr(ctx, -w / 2 - 4, y, w + 8, 10, 5, '#5fae52');
    // 잎
    ellipse(ctx, w * 0.7, 90, 30, 10, -0.5, '#6cc25c');
    ellipse(ctx, -w * 0.7, 160, 30, 10, 0.5, '#6cc25c');
    ellipse(ctx, w * 0.7, 250, 28, 9, -0.4, '#79ce69');
    ctx.restore();
  }
  function drawPanda(ctx, t, d) {
    bg(ctx, '#dff5cc', '#f0fae2', '#f8fdf0');
    bambooStalk(ctx, 52, 26, 0.2, t);
    bambooStalk(ctx, 112, 20, 1.4, t);
    bambooStalk(ctx, 512, 24, 2.2, t);
    bambooStalk(ctx, 560, 20, 3.1, t);
    ellipse(ctx, 300, 615, 400, 100, 0, '#bfe6a4');
    floaters(ctx, t, 'leaf', ['#8fd67a', '#a8e394', '#7cc96a'], 9, 71, { sizeMin: 9, sizeMax: 16, speed: 12 });

    ellipse(ctx, 300, 548, 100, 18, 0, 'rgba(60,110,50,0.16)');

    var bob = Math.abs(Math.sin(t * 2.2)) * (4 + 6 * d) * 0.5;
    ctx.save(); ctx.translate(0, -bob);

    // 다리
    ellipse(ctx, 250, 512, 38, 25, 0, '#2e2a35');
    ellipse(ctx, 350, 512, 38, 25, 0, '#2e2a35');
    ellipse(ctx, 250, 520, 14, 8, 0, '#59516a');
    ellipse(ctx, 350, 520, 14, 8, 0, '#59516a');
    // 몸통
    ellipse(ctx, 300, 448, 90, 88, 0, '#ffffff');
    ellipse(ctx, 300, 392, 86, 28, 0, '#2e2a35');
    ellipse(ctx, 300, 470, 54, 48, 0, 'rgba(225,235,225,0.55)');
    // 팔
    ctx.save(); ctx.translate(212, 420); ctx.rotate(0.5); ellipse(ctx, 0, 30, 25, 48, 0, '#2e2a35'); ctx.restore();
    ctx.save(); ctx.translate(388, 420); ctx.rotate(-0.5); ellipse(ctx, 0, 30, 25, 48, 0, '#2e2a35'); ctx.restore();

    // 냠냠 대나무
    var chew = d ? Math.abs(Math.sin(t * 8)) : Math.abs(Math.sin(t * 5));
    ctx.save(); ctx.translate(342, 356); ctx.rotate(0.14 + Math.sin(t * 5) * 0.03 - chew * 0.03);
    rr(ctx, -13, -170, 26, 300, 12, '#7cc96a');
    rr(ctx, -8, -170, 7, 300, 4, 'rgba(255,255,255,0.25)');
    for (var y = -130; y < 130; y += 70) rr(ctx, -16, y, 32, 8, 4, '#5fae52');
    ellipse(ctx, 20, -168, 34, 12, -0.5, '#6cc25c');
    ellipse(ctx, -18, -150, 30, 11, 0.6, '#79ce69');
    ellipse(ctx, 12, -186, 26, 10, -0.9, '#58bd63');
    ctx.restore();
    // 대나무 잡은 발
    circle(ctx, 344, 392, 20, '#2e2a35');

    // 머리
    var earWig = Math.sin(t * 3.4) * 0.08;
    ctx.save(); ctx.translate(226, 216); ctx.rotate(earWig); circle(ctx, 0, 0, 31, '#2e2a35'); ctx.restore();
    ctx.save(); ctx.translate(374, 216); ctx.rotate(-earWig); circle(ctx, 0, 0, 31, '#2e2a35'); ctx.restore();
    circle(ctx, 300, 290, 92, '#ffffff');
    ellipse(ctx, 262, 286, 27, 34, -0.35, '#2e2a35');
    ellipse(ctx, 338, 286, 27, 34, 0.35, '#2e2a35');
    var eo = blinkOpen(t, 1.2);
    if (eo > 0.14) {
      circle(ctx, 266, 288, 11, '#ffffff');
      circle(ctx, 334, 288, 11, '#ffffff');
      ellipse(ctx, 267, 289, 6, 6 * Math.max(0.2, eo), 0, '#1d1926');
      ellipse(ctx, 333, 289, 6, 6 * Math.max(0.2, eo), 0, '#1d1926');
      circle(ctx, 264, 286, 2.2, '#ffffff');
      circle(ctx, 331, 286, 2.2, '#ffffff');
    } else {
      strokeLine(ctx, [257, 288, 275, 288], '#ffffff', 4);
      strokeLine(ctx, [325, 288, 343, 288], '#ffffff', 4);
    }
    ellipse(ctx, 232, 322, 14, 9, 0, 'rgba(255,150,170,0.6)');
    ellipse(ctx, 368, 322, 14, 9, 0, 'rgba(255,150,170,0.6)');
    ellipse(ctx, 300, 318, 13, 9, 0, '#1d1926');
    // 냠냠 입
    ellipse(ctx, 300, 340, 15 + chew * 3, 4 + chew * 10, 0, '#7a2f3a');
    if (chew > 0.3) ellipse(ctx, 300, 344 + chew * 4, 9, 5 * chew, 0, '#ff9fb5');
    ctx.restore();
  }

  /* 🐶 산책 강아지 */
  function dogLeg(ctx, hx, hy, phase, t, col) {
    ctx.save(); ctx.translate(hx, hy); ctx.rotate(Math.sin(t * 7 + phase) * 0.5);
    ellipse(ctx, 0, 20, 16, 32, 0, col);
    ellipse(ctx, 0, 46, 19, 12, 0, '#fff3dd');
    ctx.restore();
  }
  function drawDog(ctx, t, d) {
    bg(ctx, '#c9e8ff', '#e6f8ff', '#f2fdff');
    // 해
    ctx.save(); ctx.translate(496, 90);
    for (var r = 0; r < 8; r++) { ctx.rotate(TAU / 8); tri(ctx, [-6, -56 - Math.sin(t * 2 + r) * 4], [6, -56 - Math.sin(t * 2 + r) * 4], [0, -78], 'rgba(255,224,120,0.75)'); }
    ctx.restore();
    circle(ctx, 496, 90, 38, '#ffe36e');
    cloud(ctx, ((40 + t * 12) % 700) - 60, 128, 0.95, 0.9);
    cloud(ctx, ((340 + t * 8) % 700) - 60, 200, 0.7, 0.8);
    // 잔디·산책길
    ellipse(ctx, 300, 640, 440, 150, 0, '#98dd8e');
    ellipse(ctx, 300, 585, 250, 46, 0, '#f5dfb8');
    floaters(ctx, t, 'paw', ['rgba(255,255,255,0.75)', 'rgba(255,240,200,0.8)'], 7, 91, { sizeMin: 8, sizeMax: 13, speed: 12 });
    floaters(ctx, t, 'sparkle', ['#fff8c4'], 5, 15, { sizeMin: 5, sizeMax: 9, speed: 8 });

    var run = Math.abs(Math.sin(t * 7)) * (4 + 8 * d);
    ellipse(ctx, 300, 548, 100, 17, 0, 'rgba(40,100,60,0.18)');

    ctx.save(); ctx.translate(0, -run);
    // 꼬리
    var wag = Math.sin(t * 8) * 32;
    ctx.save(); ctx.lineCap = 'round'; ctx.strokeStyle = '#b97a45'; ctx.lineWidth = 20;
    ctx.beginPath(); ctx.moveTo(384, 420); ctx.quadraticCurveTo(444, 408, 448 + wag * 0.3, 358 + wag * 0.5); ctx.stroke();
    ctx.restore();
    // 뒷다리
    dogLeg(ctx, 230, 470, Math.PI, t, '#b97a45');
    dogLeg(ctx, 370, 470, 0, t, '#b97a45');
    // 몸통
    ellipse(ctx, 300, 424, 100, 72, 0, '#d99a5c');
    ellipse(ctx, 300, 450, 64, 42, 0, '#f8ddb8');
    // 앞다리
    dogLeg(ctx, 256, 466, 0.4, t, '#c98a50');
    dogLeg(ctx, 344, 466, 0.4 + Math.PI, t, '#c98a50');
    // 목걸이 + 하트 꼬리표
    rr(ctx, 258, 352, 84, 18, 9, '#ff5f7a');
    var tagSw = Math.sin(t * 8) * 0.35;
    ctx.save(); ctx.translate(300, 374); ctx.rotate(tagSw); heart(ctx, 0, 12, 12, 0, '#ffd94a'); ctx.restore();

    // 머리
    var tilt = Math.sin(t * 3.5) * 0.05;
    ctx.save(); ctx.translate(300, 300); ctx.rotate(tilt); ctx.translate(-300, -300);
    // 흔들 귀
    var flap = Math.sin(t * 7 + 0.6) * 0.22 * (1 + d * 0.5);
    ctx.save(); ctx.translate(216, 262); ctx.rotate(0.22 + flap); ellipse(ctx, 0, 34, 24, 56, 0, '#b97a45'); ctx.restore();
    ctx.save(); ctx.translate(384, 262); ctx.rotate(-0.22 - flap); ellipse(ctx, 0, 34, 24, 56, 0, '#b97a45'); ctx.restore();
    circle(ctx, 300, 284, 84, '#e9b679');
    ellipse(ctx, 300, 322, 44, 34, 0, '#fff3dd');
    ellipse(ctx, 300, 306, 15, 11, 0, '#3a2a2a');
    circle(ctx, 294, 302, 4, 'rgba(255,255,255,0.65)');
    // 입 + 혀
    ctx.beginPath(); ctx.lineWidth = 4; ctx.strokeStyle = '#8a5a3a'; ctx.lineCap = 'round';
    ctx.arc(290, 330, 10, 0.08 * Math.PI, 0.92 * Math.PI); ctx.stroke();
    ctx.arc(310, 330, 10, 0.08 * Math.PI, 0.92 * Math.PI); ctx.stroke();
    var pant = Math.sin(t * 7) * 4;
    ellipse(ctx, 300, 352 + pant * 0.5, 13, 19 + Math.abs(pant), 0, '#ff7d9c');
    strokeLine(ctx, [300, 340 + pant * 0.5, 300, 362 + pant * 0.5], '#e0506f', 2.5);
    // 눈썹 점
    ellipse(ctx, 262, 250, 10, 7, 0, '#fff3dd');
    ellipse(ctx, 338, 250, 10, 7, 0, '#fff3dd');
    var eo = blinkOpen(t, 0.3);
    eye(ctx, 268, 282, 13, eo, '#6a4422');
    eye(ctx, 332, 282, 13, eo, '#6a4422');
    ellipse(ctx, 240, 312, 16, 10, 0, 'rgba(255,140,150,0.5)');
    ellipse(ctx, 360, 312, 16, 10, 0, 'rgba(255,140,150,0.5)');
    ctx.restore();
    ctx.restore();
  }

  /* 👸 별빛 드레스 공주 */
  function drawPrincess(ctx, t, d) {
    bg(ctx, '#221a55', '#46358f', '#7c5cba');
    twinkles(ctx, t, 26, 901, ['#fff7c2', '#ffe1f4', '#cfe8ff'], 430);
    crescent(ctx, 110, 110, 46, '#ffe98a');
    // 멀리 성 실루엣
    ctx.save(); ctx.globalAlpha = 0.6;
    rr(ctx, 52, 486, 54, 110, 4, '#362a78');
    rr(ctx, 108, 446, 66, 150, 4, '#3d2f85');
    tri(ctx, [100, 446], [141, 402], [182, 446], '#2c2368');
    rr(ctx, 182, 504, 44, 92, 4, '#392c7c');
    rr(ctx, 396, 496, 46, 100, 4, '#392c7c');
    rr(ctx, 444, 448, 66, 148, 4, '#3d2f85');
    tri(ctx, [436, 448], [477, 404], [518, 448], '#2c2368');
    rr(ctx, 512, 486, 46, 110, 4, '#362a78');
    circle(ctx, 141, 474, 6, 'rgba(255,232,150,0.85)');
    circle(ctx, 477, 476, 6, 'rgba(255,232,150,0.85)');
    ctx.restore();
    ellipse(ctx, 300, 615, 430, 80, 0, '#3a2c7e');
    floaters(ctx, t, 'star', ['#fff3a8', '#ffe98a'], 7, 61, { sizeMin: 7, sizeMax: 13, speed: 10 });
    floaters(ctx, t, 'sparkle', ['#ffe9ff', '#fff7c2'], 7, 83, { sizeMin: 5, sizeMax: 10, speed: 8 });

    // 은은한 빛
    var glow = ctx.createRadialGradient(300, 330, 20, 300, 330, 240);
    glow.addColorStop(0, 'rgba(255,235,255,0.28)'); glow.addColorStop(1, 'rgba(255,235,255,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(300, 330, 240, 0, TAU); ctx.fill();

    // 뒷머리
    ellipse(ctx, 300, 318, 104, 116, 0, '#ffd35e');
    ellipse(ctx, 208, 388, 22, 62, 0.12, '#ffd35e');
    ellipse(ctx, 392, 388, 22, 62, -0.12, '#ffd35e');

    // 드레스
    var swing = Math.sin(t * 1.9) * (0.05 + 0.04 * d);
    ctx.save();
    ctx.translate(300, 352);
    ctx.rotate(swing);
    var grd = ctx.createLinearGradient(0, 0, 0, 210);
    grd.addColorStop(0, '#ffc4ec'); grd.addColorStop(0.55, '#d9a6ff'); grd.addColorStop(1, '#a585ff');
    ctx.beginPath();
    ctx.moveTo(-40, 0);
    ctx.quadraticCurveTo(-70, 92, -136, 172);
    ctx.quadraticCurveTo(-72, 206, 0, 204);
    ctx.quadraticCurveTo(72, 206, 136, 172);
    ctx.quadraticCurveTo(70, 92, 40, 0);
    ctx.closePath(); ctx.fillStyle = grd; ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-136, 172); ctx.quadraticCurveTo(-72, 206, 0, 204); ctx.quadraticCurveTo(72, 206, 136, 172);
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 8; ctx.lineCap = 'round'; ctx.stroke();
    var st = [[-70, 76], [0, 116], [66, 70], [-34, 150], [44, 150], [0, 40]];
    for (var si = 0; si < st.length; si++) {
      var tw = 0.5 + 0.5 * Math.sin(t * 3 + si * 1.3);
      sparkle(ctx, st[si][0], st[si][1], 6 + tw * 5, 'rgba(255,252,200,' + (0.45 + 0.55 * tw) + ')', 1);
    }
    ctx.restore();

    // 허리띠 + 리본
    rr(ctx, 258, 344, 84, 20, 10, '#fff6fb');
    tri(ctx, [300, 354], [266, 336], [266, 374], '#ff8fc4');
    tri(ctx, [300, 354], [334, 336], [334, 374], '#ff8fc4');
    circle(ctx, 300, 354, 9, '#ffd35e');

    // 팔
    circle(ctx, 234, 376, 28, '#ffc4ec');
    var dw = Math.sin(t * 2.4) * 6;
    strokeCurve(ctx, 232, 394, 214, 420, 210, 444 + dw, '#ffe1d0', 15);
    circle(ctx, 209, 448 + dw, 13, '#ffffff');
    circle(ctx, 366, 376, 28, '#ffc4ec');
    var wv = Math.sin(t * 3.2) * 10 * (1 + d * 0.8);
    strokeCurve(ctx, 368, 394, 398, 372, 406 + wv, 338, '#ffe1d0', 15);
    circle(ctx, 406 + wv, 332, 13, '#ffffff');

    // 머리
    circle(ctx, 300, 286, 74, '#ffe1d0');
    circle(ctx, 224, 336, 5, '#ffd35e');
    circle(ctx, 376, 336, 5, '#ffd35e');
    ellipse(ctx, 300, 234, 78, 36, 0, '#ffd35e');
    ellipse(ctx, 244, 262, 17, 36, 0.5, '#ffd35e');
    ellipse(ctx, 356, 262, 17, 36, -0.5, '#ffd35e');
    // 왕관
    ctx.save(); ctx.translate(300, 186);
    ctx.beginPath();
    ctx.moveTo(-46, 22); ctx.lineTo(-46, -12); ctx.lineTo(-22, 6); ctx.lineTo(0, -28);
    ctx.lineTo(22, 6); ctx.lineTo(46, -12); ctx.lineTo(46, 22); ctx.closePath();
    ctx.fillStyle = '#ffd94a'; ctx.fill();
    ctx.strokeStyle = '#e5a51c'; ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.stroke();
    circle(ctx, 0, 2, 7, '#ff6fa8');
    circle(ctx, -26, 10, 5, '#6fd0ff');
    circle(ctx, 26, 10, 5, '#6fd0ff');
    sparkle(ctx, 0, -34, 8 + Math.sin(t * 4) * 2, '#fffbe0', 1);
    ctx.restore();
    // 얼굴
    var eo = blinkOpen(t, 0.9);
    eye(ctx, 268, 290, 15, eo, '#7a5ae0');
    eye(ctx, 332, 290, 15, eo, '#7a5ae0');
    strokeLine(ctx, [250, 282, 242, 274], '#b07a5a', 3);
    strokeLine(ctx, [248, 290, 239, 288], '#b07a5a', 3);
    strokeLine(ctx, [350, 282, 358, 274], '#b07a5a', 3);
    strokeLine(ctx, [352, 290, 361, 288], '#b07a5a', 3);
    strokeCurve(ctx, 254, 266, 268, 258, 282, 264, '#c98f2e', 3.5);
    strokeCurve(ctx, 318, 264, 332, 258, 346, 266, '#c98f2e', 3.5);
    ellipse(ctx, 246, 318, 15, 10, 0, 'rgba(255,150,180,0.55)');
    ellipse(ctx, 354, 318, 15, 10, 0, 'rgba(255,150,180,0.55)');
    ellipse(ctx, 300, 328 + Math.sin(t * 2) * 1.5, 10, 8 + d * 3, 0, '#ff7d9c');
  }

  /* 🧚‍♀️ 꽃요정 소녀 */
  function fairyWing(ctx, t, side, d) {
    var flap = 0.68 + 0.32 * Math.abs(Math.cos(t * 7 + d * 3));
    ctx.save();
    ctx.translate(300, 344);
    ctx.scale(side * flap, 1);
    ctx.beginPath(); ctx.moveTo(0, 0);
    ctx.bezierCurveTo(40, -96, 148, -104, 140, -16);
    ctx.bezierCurveTo(136, 22, 60, 26, 0, 6); ctx.closePath();
    ctx.fillStyle = 'rgba(176,232,255,0.74)'; ctx.fill();
    ctx.beginPath(); ctx.moveTo(0, 10);
    ctx.bezierCurveTo(50, 30, 118, 52, 100, 96);
    ctx.bezierCurveTo(84, 128, 26, 96, 0, 34); ctx.closePath();
    ctx.fillStyle = 'rgba(255,200,235,0.7)'; ctx.fill();
    strokeCurve(ctx, 8, 2, 60, -40, 120, -26, 'rgba(255,255,255,0.7)', 3);
    strokeCurve(ctx, 8, 20, 48, 58, 88, 78, 'rgba(255,255,255,0.7)', 3);
    ctx.restore();
  }
  function drawFairy(ctx, t, d) {
    bg(ctx, '#ffe8f2', '#f6f8e4', '#e6fad2');
    // 부드러운 햇살
    ctx.save(); ctx.globalAlpha = 0.5;
    for (var r = 0; r < 5; r++) {
      ctx.save(); ctx.translate(80, 60); ctx.rotate(-0.2 + r * 0.16 + Math.sin(t * 0.8) * 0.04);
      tri(ctx, [-14, 0], [14, 0], [0, 420], 'rgba(255,255,255,0.35)');
      ctx.restore();
    }
    ctx.restore();
    // 꽃밭
    ellipse(ctx, 300, 630, 430, 110, 0, '#b9e8a0');
    var fx = [52, 118, 190, 420, 492, 552];
    var fc = ['#ffffff', '#ffd0e6', '#fff3b8', '#ffd0e6', '#ffffff', '#fff3b8'];
    for (var fi = 0; fi < fx.length; fi++) {
      var sw = Math.sin(t * 2 + fi) * 0.12;
      strokeCurve(ctx, fx[fi], 566, fx[fi] + sw * 30, 534, fx[fi] + sw * 60, 508, '#6cc25c', 6);
      daisy(ctx, fx[fi] + sw * 60, 502, 17, fc[fi], '#ffcf3f', sw);
    }
    floaters(ctx, t, 'petal', ['#ffc4de', '#ffd9ec', '#fff0c8'], 9, 33, { sizeMin: 7, sizeMax: 13, speed: 12 });
    floaters(ctx, t, 'sparkle', ['#fff8c4'], 7, 57, { sizeMin: 5, sizeMax: 10, speed: 8 });

    var bob = Math.sin(t * 2.6) * (12 + 8 * d);
    ellipse(ctx, 300, 578, 80, 14, 0, 'rgba(60,120,60,0.14)');
    ctx.save(); ctx.translate(0, -bob - 20);

    // 날개 (뒤)
    fairyWing(ctx, t, -1, d);
    fairyWing(ctx, t, 1, d);

    // 뒷머리
    ellipse(ctx, 300, 296, 86, 92, 0, '#ff9dc4');
    // 다리
    var legSw = Math.sin(t * 2.6 + 0.5) * 10;
    strokeCurve(ctx, 288, 478, 284, 500, 280 + legSw, 524, '#ffe3d2', 12);
    strokeCurve(ctx, 312, 478, 316, 502, 326 - legSw, 528, '#ffe3d2', 12);
    ellipse(ctx, 278 + legSw, 532, 14, 9, -0.2, '#8fd67a');
    ellipse(ctx, 328 - legSw, 536, 14, 9, 0.2, '#8fd67a');

    // 잎 드레스
    ctx.save(); ctx.translate(300, 356); ctx.rotate(Math.sin(t * 2.2) * 0.05);
    var lg = ctx.createLinearGradient(0, 0, 0, 130);
    lg.addColorStop(0, '#c4f3aa'); lg.addColorStop(1, '#58c96a');
    ctx.beginPath(); ctx.moveTo(-28, 0);
    ctx.quadraticCurveTo(-48, 52, -80, 112);
    ctx.quadraticCurveTo(0, 146, 80, 112);
    ctx.quadraticCurveTo(48, 52, 28, 0);
    ctx.closePath(); ctx.fillStyle = lg; ctx.fill();
    strokeLine(ctx, [0, 8, 0, 124], 'rgba(255,255,255,0.5)', 4);
    strokeLine(ctx, [0, 40, -34, 74], 'rgba(255,255,255,0.45)', 3);
    strokeLine(ctx, [0, 40, 34, 74], 'rgba(255,255,255,0.45)', 3);
    ctx.restore();
    rr(ctx, 272, 348, 56, 16, 8, '#ffe36e');

    // 팔 + 요술봉
    var wv = Math.sin(t * 3) * 7;
    circle(ctx, 376, 318 + wv * 0.4, 11, '#ffe3d2');
    strokeLine(ctx, [376, 326 + wv * 0.4, 404 + wv, 300, 424 + wv * 1.2, 264], '#ffd35e', 6);
    var pulse = 1 + 0.14 * Math.sin(t * 5);
    var gl = ctx.createRadialGradient(428 + wv * 1.2, 256, 2, 428 + wv * 1.2, 256, 40 * pulse);
    gl.addColorStop(0, 'rgba(255,248,190,0.95)'); gl.addColorStop(1, 'rgba(255,235,140,0)');
    ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(428 + wv * 1.2, 256, 40 * pulse, 0, TAU); ctx.fill();
    star(ctx, 428 + wv * 1.2, 256, 20 * pulse, 9 * pulse, 5, '#ffe36e', Math.PI / 2 + Math.sin(t * 3) * 0.25);
    circle(ctx, 222, 384, 11, '#ffe3d2');
    strokeLine(ctx, [232, 370, 222, 384], '#ffe3d2', 12);

    // 머리
    circle(ctx, 300, 286, 70, '#ffe3d2');
    ellipse(ctx, 300, 232, 74, 36, 0, '#ff9dc4');
    ellipse(ctx, 238, 298, 14, 40, 0.3, '#ff9dc4');
    ellipse(ctx, 362, 298, 14, 40, -0.3, '#ff9dc4');
    // 꽃머리띠
    var flowerCols = ['#ffffff', '#ffd0e6', '#fff3b8', '#ffd0e6', '#ffffff'];
    for (var k = 0; k < 5; k++) {
      var a = -Math.PI * (0.86 - k * 0.18);
      var fx2 = 300 + Math.cos(a) * 62;
      var fy2 = 286 + Math.sin(a) * 62 - 6;
      var tw = 1 + 0.1 * Math.sin(t * 3 + k);
      for (var p2 = 0; p2 < 5; p2++) {
        var pa = p2 / 5 * TAU + k;
        circle(ctx, fx2 + Math.cos(pa) * 9 * tw, fy2 + Math.sin(pa) * 9 * tw, 6 * tw, flowerCols[k]);
      }
      circle(ctx, fx2, fy2, 5 * tw, '#ffcf3f');
    }
    // 얼굴
    var eo = blinkOpen(t, 1.1);
    eye(ctx, 272, 290, 14, eo, '#3f9a6a');
    eye(ctx, 328, 290, 14, eo, '#3f9a6a');
    strokeLine(ctx, [256, 280, 249, 272], '#c47a5a', 3);
    strokeLine(ctx, [344, 280, 351, 272], '#c47a5a', 3);
    ellipse(ctx, 252, 318, 14, 9, 0, 'rgba(255,150,180,0.55)');
    ellipse(ctx, 348, 318, 14, 9, 0, 'rgba(255,150,180,0.55)');
    ctx.beginPath(); ctx.lineWidth = 4; ctx.strokeStyle = '#c4597a'; ctx.lineCap = 'round';
    ctx.arc(300, 322, 11, 0.14 * Math.PI, 0.86 * Math.PI); ctx.stroke();
    // 반짝 가루
    sparkle(ctx, 232, 330, 6 + Math.sin(t * 4) * 2, '#fff8c4', 0.9);
    sparkle(ctx, 372, 356, 5 + Math.sin(t * 4 + 2) * 2, '#fff8c4', 0.9);
    ctx.restore();
  }

  /* 🪄 마법소녀 루나 */
  function drawLuna(ctx, t, d) {
    bg(ctx, '#161845', '#342a80', '#6a50b8');
    twinkles(ctx, t, 24, 777, ['#fff7c2', '#cfe8ff', '#ffd7f2'], 400);
    crescent(ctx, 482, 100, 42, '#ffe98a');
    ellipse(ctx, 300, 640, 430, 120, 0, 'rgba(38,28,104,0.9)');
    floaters(ctx, t, 'star', ['#ffe98a', '#fff3b8'], 6, 55, { sizeMin: 7, sizeMax: 13, speed: 10 });

    ellipse(ctx, 300, 572, 86, 15, 0, 'rgba(20,10,60,0.35)');

    ellipse(ctx, 300, 276, 86, 88, 0, '#8f78ff');

    // 망토
    var fl = Math.sin(t * 2.6) * 10;
    ctx.beginPath(); ctx.moveTo(236, 372);
    ctx.quadraticCurveTo(196, 460, 176 + fl, 528);
    ctx.lineTo(424 + fl * 0.6, 528);
    ctx.quadraticCurveTo(404, 460, 364, 372); ctx.closePath();
    var cg = ctx.createLinearGradient(0, 372, 0, 528);
    cg.addColorStop(0, '#ff7aa8'); cg.addColorStop(1, '#ffb3d1');
    ctx.fillStyle = cg; ctx.fill();

    // 양갈래 머리 (망토 위로 살랑살랑)
    ctx.save(); ctx.translate(224, 238); ctx.rotate(0.32 + Math.sin(t * 2.4) * 0.16); ellipse(ctx, 0, 112, 28, 100, 0, '#8f78ff'); ellipse(ctx, 0, 152, 15, 46, 0, '#a995ff'); circle(ctx, 0, 16, 16, '#ff7fb5'); ctx.restore();
    ctx.save(); ctx.translate(376, 238); ctx.rotate(-0.32 - Math.sin(t * 2.4 + 0.8) * 0.16); ellipse(ctx, 0, 112, 28, 100, 0, '#8f78ff'); ellipse(ctx, 0, 152, 15, 46, 0, '#a995ff'); circle(ctx, 0, 16, 16, '#ff7fb5'); ctx.restore();

    // 다리 + 부츠
    rr(ctx, 268, 496, 24, 60, 12, '#ffffff');
    rr(ctx, 308, 496, 24, 60, 12, '#ffffff');
    ellipse(ctx, 280, 562, 20, 12, 0, '#ff7fb5');
    ellipse(ctx, 320, 562, 20, 12, 0, '#ff7fb5');

    // 주름 치마
    var sw = Math.sin(t * 2.2) * 0.04;
    ctx.save(); ctx.translate(300, 444); ctx.rotate(sw);
    ctx.beginPath(); ctx.moveTo(-42, 0); ctx.lineTo(-66, 76);
    for (var i = 0; i < 6; i++) { ctx.lineTo(-66 + (i + 0.5) * 22, 66); ctx.lineTo(-66 + (i + 1) * 22, 76); }
    ctx.lineTo(42, 0); ctx.closePath();
    var sg = ctx.createLinearGradient(0, 0, 0, 80);
    sg.addColorStop(0, '#ff9cc6'); sg.addColorStop(1, '#ff6fb0');
    ctx.fillStyle = sg; ctx.fill();
    ctx.restore();

    // 상의 + 세일러 칼라
    rr(ctx, 256, 354, 88, 94, 26, '#ffffff');
    ctx.beginPath(); ctx.moveTo(262, 360); ctx.lineTo(338, 360); ctx.lineTo(300, 420); ctx.closePath(); ctx.fillStyle = '#6a52c8'; ctx.fill();
    tri(ctx, [268, 364], [284, 364], [286, 388], '#ffffff');
    tri(ctx, [332, 364], [316, 364], [314, 388], '#ffffff');
    tri(ctx, [292, 410], [258, 392], [258, 428], '#ff6fa8');
    tri(ctx, [308, 410], [342, 392], [342, 428], '#ff6fa8');
    circle(ctx, 300, 410, 10, '#ffd35e');

    // 왼팔
    circle(ctx, 244, 380, 22, '#ffffff');
    var lw = Math.sin(t * 2.2) * 5;
    strokeCurve(ctx, 240, 394, 220, 420, 208, 444 + lw, '#ffe2d2', 14);
    circle(ctx, 206, 448 + lw, 11, '#ffe2d2');

    // 오른팔 + 요술봉
    circle(ctx, 356, 380, 22, '#ffffff');
    var lift = Math.sin(t * 2.8) * 8 * (1 + d);
    strokeCurve(ctx, 360, 392, 392, 366, 406, 336 + lift, '#ffe2d2', 14);
    circle(ctx, 408, 332 + lift, 11, '#ffe2d2');
    ctx.save(); ctx.translate(412, 328 + lift); ctx.rotate(0.42);
    rr(ctx, -4, -92, 8, 96, 4, '#ffd35e');
    var pulse = 1 + 0.12 * Math.sin(t * 5);
    var gl = ctx.createRadialGradient(0, -104, 2, 0, -104, 46 * pulse);
    gl.addColorStop(0, 'rgba(255,246,180,0.95)'); gl.addColorStop(1, 'rgba(255,230,120,0)');
    ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(0, -104, 46 * pulse, 0, TAU); ctx.fill();
    star(ctx, 0, -104, 24 * pulse, 11 * pulse, 5, '#ffe36e', Math.PI / 2 + Math.sin(t * 3) * 0.2);
    ctx.restore();

    // 머리
    circle(ctx, 300, 282, 72, '#ffe2d2');
    ellipse(ctx, 300, 232, 76, 38, 0, '#8f78ff');
    ellipse(ctx, 240, 264, 15, 34, 0.5, '#8f78ff');
    ellipse(ctx, 360, 264, 15, 34, -0.5, '#8f78ff');
    // 티아라
    ctx.beginPath(); ctx.moveTo(278, 218); ctx.quadraticCurveTo(300, 194, 322, 218);
    ctx.strokeStyle = '#ffd35e'; ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.stroke();
    circle(ctx, 300, 206, 5, '#ff7fb5');
    // 얼굴
    var eo = blinkOpen(t, 0.4);
    eye(ctx, 270, 288, 15, eo, '#7c5cff');
    eye(ctx, 330, 288, 15, eo, '#7c5cff');
    strokeLine(ctx, [253, 279, 246, 271], '#7a4a8a', 3);
    strokeLine(ctx, [347, 279, 354, 271], '#7a4a8a', 3);
    ellipse(ctx, 246, 316, 14, 9, 0, 'rgba(255,150,180,0.55)');
    ellipse(ctx, 354, 316, 14, 9, 0, 'rgba(255,150,180,0.55)');
    ellipse(ctx, 300, 326 + Math.abs(Math.sin(t * 2.4)) * 3, 11, 8, 0, '#ff7d9c');
    // 반짝 마법별
    sparkle(ctx, 208, 250, 6 + Math.sin(t * 4) * 2, '#fff8c4', 0.9);
    sparkle(ctx, 392, 220, 5 + Math.sin(t * 4 + 1.7) * 2, '#fff8c4', 0.9);
    sparkle(ctx, 236, 300, 4 + Math.sin(t * 4 + 3) * 2, '#ffe9ff', 0.9);
  }

  /* 🎀 리본 발레리나 */
  function drawBallerina(ctx, t, d) {
    bg(ctx, '#fff1f8', '#ffe3f0', '#ffd6e8');
    // 무대 막
    ctx.fillStyle = '#ff9ac7';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(600, 0); ctx.lineTo(600, 50);
    for (var x = 600; x > 0; x -= 60) ctx.quadraticCurveTo(x - 30, 100, x - 60, 50);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ff8fc0';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(86, 0); ctx.quadraticCurveTo(28, 250, 0, 370); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(600, 0); ctx.lineTo(514, 0); ctx.quadraticCurveTo(572, 250, 600, 370); ctx.closePath(); ctx.fill();
    // 무대 바닥
    ellipse(ctx, 300, 610, 430, 100, 0, '#f3cdbf');
    ellipse(ctx, 300, 622, 360, 70, 0, '#f8dccf');
    floaters(ctx, t, 'note', ['#ff9ac7', '#c7a8ff', '#7fc8ff'], 5, 31, { sizeMin: 9, sizeMax: 14, speed: 10 });
    floaters(ctx, t, 'heart', ['#ffd0e2', '#ffe6f1'], 5, 47, { sizeMin: 7, sizeMax: 12 });
    floaters(ctx, t, 'sparkle', ['#fff8c4'], 5, 67, { sizeMin: 5, sizeMax: 9, speed: 8 });

    // 휘날리는 리본
    var rb = Math.sin(t * 1.8) * 30;
    ctx.save(); ctx.globalAlpha = 0.85;
    ctx.beginPath(); ctx.moveTo(70, 260 + rb * 0.4);
    ctx.bezierCurveTo(140, 420, 210, 250 - rb, 300, 360);
    ctx.bezierCurveTo(390, 470, 450, 300 + rb, 530, 400 - rb * 0.5);
    ctx.strokeStyle = '#ff9cc6'; ctx.lineWidth = 16; ctx.lineCap = 'round'; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 5; ctx.stroke();
    ctx.restore();

    ellipse(ctx, 300, 566, 66, 12, 0, 'rgba(150,70,90,0.15)');

    var spin = Math.sin(t * 2.0) * (0.05 + 0.05 * d);
    ctx.save(); ctx.translate(300, 300); ctx.rotate(spin); ctx.translate(-300, -300);

    // 튀튀
    var tf = Math.sin(t * 2.2) * 0.05 + d * Math.sin(t * 8) * 0.04;
    ctx.save(); ctx.translate(300, 376); ctx.rotate(tf);
    ellipse(ctx, 0, 12, 146, 46, 0, '#ff9ec8');
    ellipse(ctx, 0, 2, 124, 42, 0, '#ffb6d8');
    ellipse(ctx, 0, -10, 100, 36, 0, '#ffd3e6');
    for (var k = 0; k < 9; k++) {
      var a = Math.PI * (k + 0.5) / 9;
      circle(ctx, 146 * Math.cos(a), 12 + 46 * Math.sin(a), 6, 'rgba(255,255,255,0.85)');
    }
    ctx.restore();

    // 다리 (한쪽은 포인트, 한쪽은 옆으로)
    strokeCurve(ctx, 292, 400, 292, 470, 292, 528, '#ffe3d2', 16);
    ellipse(ctx, 292, 546, 15, 24, 0, '#ff86b8');
    strokeLine(ctx, [284, 498, 298, 512, 284, 522], '#ff86b8', 4);
    var legSw = Math.sin(t * 2.0) * 0.12 * (1 + d);
    ctx.save(); ctx.translate(306, 396); ctx.rotate(-0.35 + legSw);
    strokeCurve(ctx, 0, 0, 70, 8, 128, 20, '#ffe3d2', 15);
    ellipse(ctx, 140, 24, 24, 11, 0.15, '#ff86b8');
    ctx.restore();

    // 몸통 + 목
    rr(ctx, 290, 262, 20, 26, 8, '#ffe3d2');
    rr(ctx, 270, 292, 60, 92, 26, '#ff86b8');
    ellipse(ctx, 300, 300, 30, 16, 0, '#ffd3e6');
    tri(ctx, [300, 316], [278, 304], [278, 328], '#ffd35e');
    tri(ctx, [300, 316], [322, 304], [322, 328], '#ffd35e');
    circle(ctx, 300, 316, 5, '#ffb13f');

    // 팔 (머리 위 5번 포지션)
    var aw = Math.sin(t * 2.4) * 8 * (1 + d * 0.6);
    circle(ctx, 262, 300, 20, '#ffb6d8');
    circle(ctx, 338, 300, 20, '#ffb6d8');
    strokeCurve(ctx, 260, 292, 222, 208 + aw, 294, 150 - aw * 0.4, '#ffe3d2', 14);
    strokeCurve(ctx, 340, 292, 378, 208 + aw, 306, 150 - aw * 0.4, '#ffe3d2', 14);

    // 머리
    circle(ctx, 300, 224, 62, '#ffe3d2');
    ellipse(ctx, 300, 190, 66, 36, 0, '#8a5a3a');
    ellipse(ctx, 240, 224, 12, 30, 0.35, '#8a5a3a');
    ellipse(ctx, 360, 224, 12, 30, -0.35, '#8a5a3a');
    circle(ctx, 300, 148, 30, '#8a5a3a');
    // 번 리본
    tri(ctx, [278, 148], [246, 128], [246, 168], '#ff86b8');
    tri(ctx, [322, 148], [354, 128], [354, 168], '#ff86b8');
    circle(ctx, 300, 148, 10, '#ffd3e6');
    sparkle(ctx, 300, 112, 9 + Math.sin(t * 4) * 2, '#fff2b0', 1);
    // 얼굴
    var eo = blinkOpen(t, 1.5);
    eye(ctx, 276, 228, 12, eo, '#8a5a3a');
    eye(ctx, 324, 228, 12, eo, '#8a5a3a');
    strokeLine(ctx, [262, 219, 256, 213], '#8a4a3a', 3);
    strokeLine(ctx, [338, 219, 344, 213], '#8a4a3a', 3);
    ellipse(ctx, 256, 252, 12, 8, 0, 'rgba(255,150,180,0.55)');
    ellipse(ctx, 344, 252, 12, 8, 0, 'rgba(255,150,180,0.55)');
    ellipse(ctx, 300, 258, 8, 6, 0, '#ff7d9c');
    ctx.restore();
  }

  /* 축하 반짝임 (완성되면 장면 위에) */
  function celebrateFX(ctx, t) {
    var rng = mulberry32(4242);
    for (var i = 0; i < 14; i++) {
      var a = rng() * TAU;
      var base = 140 + rng() * 150;
      var sp = 0.8 + rng() * 1.2;
      var r = base + ((t * 60 * sp) % 90);
      var x = 300 + Math.cos(a) * r;
      var y = 310 + Math.sin(a) * r * 0.85 - 30;
      var tw = Math.abs(Math.sin(t * 5 + i));
      if (i % 3 === 0) heart(ctx, x, y, 10 + tw * 6, Math.sin(t * 3 + i) * 0.4, 'rgba(255,150,190,' + (0.5 + 0.5 * tw) + ')');
      else sparkle(ctx, x, y, 8 + tw * 8, 'rgba(255,250,190,' + (0.55 + 0.45 * tw) + ')', 1);
    }
  }

  var THEMES = {
    rabbit: { emoji: '🐰', name: '깡총 아기 토끼', color: '#8fd5ff', draw: drawRabbit },
    cat: { emoji: '🐱', name: '윙크 아기 고양이', color: '#ffc4de', draw: drawCat },
    panda: { emoji: '🐼', name: '대나무 냠냠 판다', color: '#b6e39c', draw: drawPanda },
    dog: { emoji: '🐶', name: '산책 강아지', color: '#ffd9a0', draw: drawDog },
    princess: { emoji: '👸', name: '별빛 드레스 공주', color: '#c9b3ff', draw: drawPrincess },
    fairy: { emoji: '🧚‍♀️', name: '꽃요정 소녀', color: '#ffc4de', draw: drawFairy },
    luna: { emoji: '🪄', name: '마법소녀 루나', color: '#a99cff', draw: drawLuna },
    ballerina: { emoji: '🎀', name: '리본 발레리나', color: '#ffb3d1', draw: drawBallerina }
  };

  var STAGES = [
    { theme: 'rabbit', name: '깡총 아기 토끼', emoji: '🐰', rows: 2, cols: 2, level: '입문', seed: 1201 },
    { theme: 'cat', name: '윙크 아기 고양이', emoji: '🐱', rows: 2, cols: 2, level: '입문', seed: 1202 },
    { theme: 'panda', name: '대나무 냠냠 판다', emoji: '🐼', rows: 3, cols: 3, level: '보통', seed: 1203 },
    { theme: 'dog', name: '산책 강아지', emoji: '🐶', rows: 3, cols: 3, level: '보통', seed: 1204 },
    { theme: 'princess', name: '별빛 드레스 공주', emoji: '👸', rows: 3, cols: 3, level: '보통', seed: 1205 },
    { theme: 'fairy', name: '꽃요정 소녀', emoji: '🧚‍♀️', rows: 3, cols: 3, level: '보통', seed: 1206 },
    { theme: 'luna', name: '마법소녀 루나', emoji: '🪄', rows: 4, cols: 4, level: '도전', seed: 1207 },
    { theme: 'ballerina', name: '리본 발레리나', emoji: '🎀', rows: 4, cols: 4, level: '도전', seed: 1208 }
  ];

  var RACE_STAGES = [
    { theme: 'cat', name: '윙크 고양이', rows: 2, cols: 2 },
    { theme: 'panda', name: '냠냠 판다', rows: 3, cols: 3 },
    { theme: 'princess', name: '별빛 공주', rows: 4, cols: 4 }
  ];

  /* ==================================================================
   * 2. 퍼즐 섞기 (시드 기반 — 두 기기가 같은 배치를 만들 수 있다)
   * ================================================================== */
  function cyclesOf(arr) {
    var n = arr.length, seen = [], c = 0;
    for (var i = 0; i < n; i++) {
      if (seen[i]) continue;
      c++;
      var j = i;
      while (!seen[j]) { seen[j] = true; j = arr[j]; }
    }
    return c;
  }
  function swapPar(board) { return board.length - cyclesOf(board); }
  function isBoardSolved(arr) {
    for (var i = 0; i < arr.length; i++) if (arr[i] !== -1 && arr[i] !== i) return false;
    return arr[arr.length - 1] === arr.length - 1;
  }
  function neighborIdx(pos, rows, cols) {
    var r = Math.floor(pos / cols), c = pos % cols, out = [];
    if (r > 0) out.push(pos - cols);
    if (r < rows - 1) out.push(pos + cols);
    if (c > 0) out.push(pos - 1);
    if (c < cols - 1) out.push(pos + 1);
    return out;
  }
  function shuffleSwap(rows, cols, seed) {
    var n = rows * cols, rng = mulberry32(seed), arr, tries = 0, par = 0;
    do {
      arr = [];
      for (var i = 0; i < n; i++) arr.push(i);
      for (var j = n - 1; j > 0; j--) {
        var k = Math.floor(rng() * (j + 1));
        var tmp = arr[j]; arr[j] = arr[k]; arr[k] = tmp;
      }
      par = swapPar(arr);
      tries++;
    } while (tries < 30 && (par < Math.min(2, n - 1)));
    return { board: arr, blank: -1, par: par, slideSolution: null };
  }
  function shuffleSlide(rows, cols, seed, steps) {
    var n = rows * cols, rng = mulberry32(seed);
    var arr = [];
    for (var i = 0; i < n; i++) arr.push(i);
    var blank = n - 1;
    steps = steps || Math.max(6, Math.round(n * 1.5));
    var hist = [], prevBlank = -1;
    for (var s = 0; s < steps; s++) {
      var nb = neighborIdx(blank, rows, cols);
      var cand = nb.filter(function (x) { return x !== prevBlank; });
      if (!cand.length) cand = nb;
      var pick = cand[Math.floor(rng() * cand.length)];
      hist.push(blank);
      arr[blank] = arr[pick];
      arr[pick] = -1;
      prevBlank = blank;
      blank = pick;
    }
    // 되돌아가면 풀리는 순서 (hist 의 역순 위치를 누르면 된다)
    var solution = hist.slice().reverse();
    return { board: arr, blank: blank, par: steps, slideSolution: solution };
  }

  /* ==================================================================
   * 3. 상태와 DOM
   * ================================================================== */
  var menuEl, playEl, stagePanel, stageGrid, lobbyWrap, lobbyBox, playBarEl;
  var soloHud, raceHud, hudStage, hudMoves, hudMatch, hudMode;
  var raceMeName, raceOppName, raceMeDot, raceOppDot, raceMeFill, raceOppFill, raceMePct, raceOppPct;
  var raceRoundPill, raceScorePill, raceMovesPill;
  var boardEl, previewEl, raceBanner, mvTipEl, btnPeek, btnReset, btnMode, btnQuit, backLink, btnStageBack;
  var modeSwapBtn, modeSlideBtn;

  var master, masterCtx, pctx;
  var tileEls = [], tileCanvases = [], tileCtxs = [];
  var rafId = 0, lastDraw = 0, animStart = 0, running = false, peekTimer = null;
  var timers = [];
  var currentModal = null;

  var state = {
    mode: '1p', role: 'host', phase: 'idle', stageIdx: 0,
    theme: 'rabbit', rows: 2, cols: 2, moveMode: 'swap',
    board: [], blank: -1, moves: 0, selected: -1, par: 0, slideSolution: null,
    matched: 0, total: 4, pct: 0, cleared: false
  };

  var session = null, role = 'host', lobbyCtl = null, playBarCtl = null;
  var players = { me: { name: '아이1', color: '#ff6fa8' }, opp: { name: '친구', color: '#4f9dff' } };

  // 2인 레이스 상태
  var raceRound = 0, raceScore = { me: 0, opp: 0 }, racePhase = 'idle';
  var myPct = 0, oppPct = 0, oppMoves = 0;
  var hostDoneLocal = false, guestDone = false;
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
  function savedMoveMode() {
    try { return window.localStorage.getItem(MODE_KEY) === 'slide' ? 'slide' : 'swap'; } catch (e) { return 'swap'; }
  }
  function saveMoveMode(m) {
    try { window.localStorage.setItem(MODE_KEY, m === 'slide' ? 'slide' : 'swap'); } catch (e) {}
  }
  function starBonus(par) { return Math.max(2, Math.round(par * 0.3)); }
  function starsFor(moves, par) {
    if (moves <= par + starBonus(par)) return 3;
    if (moves <= Math.max(par + 4, par * 2)) return 2;
    return 1;
  }

  /* ==================================================================
   * 4. 캔버스 그리기 루프
   * ================================================================== */
  function drawMaster(t, d) {
    var k = MASTER / LOGICAL;
    masterCtx.setTransform(1, 0, 0, 1, 0, 0);
    masterCtx.clearRect(0, 0, MASTER, MASTER);
    masterCtx.save();
    masterCtx.scale(k, k);
    var th = THEMES[state.theme];
    if (th && th.draw) th.draw(masterCtx, t, d);
    if (d > 0) celebrateFX(masterCtx, t);
    masterCtx.restore();
  }
  function drawTiles() {
    var cols = state.cols, src = MASTER / cols;
    for (var pos = 0; pos < tileCanvases.length; pos++) {
      var c = tileCanvases[pos], cx = tileCtxs[pos];
      var piece = state.board[pos];
      cx.clearRect(0, 0, c.width, c.height);
      if (piece === undefined || piece < 0) continue;
      var sr = Math.floor(piece / cols), sc = piece % cols;
      cx.drawImage(master, sc * src, sr * src, src, src, 0, 0, c.width, c.height);
    }
  }
  function drawPreview() {
    if (!pctx) return;
    pctx.clearRect(0, 0, previewEl.width, previewEl.height);
    pctx.drawImage(master, 0, 0, MASTER, MASTER, 0, 0, previewEl.width, previewEl.height);
  }
  function frame(now) {
    if (!running) return;
    rafId = requestAnimationFrame(frame);
    if (now - lastDraw < 32) return;
    lastDraw = now;
    var t = (now - animStart) / 1000;
    var d = state.phase === 'cleared' ? 1 : 0;
    drawMaster(t, d);
    drawTiles();
    if (previewEl && !previewEl.classList.contains('hidden')) drawPreview();
  }
  function startAnim() {
    if (running) return;
    running = true;
    lastDraw = 0;
    if (!animStart) animStart = performance.now();
    rafId = requestAnimationFrame(frame);
  }
  function stopAnim() {
    running = false;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
  }

  /* ==================================================================
   * 5. 판 만들기·그리기
   * ================================================================== */
  function sizeTileCanvases() {
    if (!tileCanvases.length) return;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var rect = tileEls[0].getBoundingClientRect();
    var css = rect && rect.width ? rect.width : 84;
    var px = Math.max(64, Math.round(css * dpr));
    for (var i = 0; i < tileCanvases.length; i++) {
      if (tileCanvases[i].width !== px) { tileCanvases[i].width = px; tileCanvases[i].height = px; }
    }
  }
  function buildBoard() {
    var n = state.rows * state.cols;
    boardEl.style.setProperty('--cols', state.cols);
    boardEl.style.setProperty('--rows', state.rows);
    boardEl.classList.remove('celebrate');
    boardEl.innerHTML = '';
    tileEls = []; tileCanvases = []; tileCtxs = [];
    for (var i = 0; i < n; i++) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'mv-tile';
      b.setAttribute('data-pos', String(i));
      b.setAttribute('aria-label', '퍼즐 조각 ' + (i + 1));
      b.style.setProperty('--i', i);
      var c = document.createElement('canvas');
      b.appendChild(c);
      boardEl.appendChild(b);
      tileEls.push(b); tileCanvases.push(c); tileCtxs.push(c.getContext('2d'));
    }
    sizeTileCanvases();
    syncTileClasses();
    drawMaster((performance.now() - animStart) / 1000, state.phase === 'cleared' ? 1 : 0);
    drawTiles();
  }
  function syncTileClasses() {
    for (var i = 0; i < tileEls.length; i++) {
      tileEls[i].classList.toggle('blank', state.board[i] === -1);
      tileEls[i].classList.toggle('sel', state.selected === i);
    }
  }
  function clearSelect() {
    if (state.selected >= 0 && tileEls[state.selected]) tileEls[state.selected].classList.remove('sel');
    state.selected = -1;
  }
  function popTile(pos) {
    var el = tileEls[pos]; if (!el) return;
    el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
  }
  function shakeTile(pos) {
    var el = tileEls[pos]; if (!el) return;
    el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake');
  }

  /* ==================================================================
   * 6. HUD·배너·화면 전환
   * ================================================================== */
  function refreshMatched() {
    var m = 0, n = state.board.length;
    for (var i = 0; i < n; i++) if (state.board[i] === i) m++;
    state.matched = m;
    state.pct = state.total > 0 ? Math.min(100, Math.round(100 * m / state.total)) : 0;
    state.cleared = m >= state.total;
  }
  function updateSoloHud() {
    var st = STAGES[state.stageIdx];
    hudStage.textContent = '스테이지 ' + (state.stageIdx + 1) + '/' + STAGES.length + ' · ' + st.name;
    hudMoves.textContent = (state.moveMode === 'slide' ? '밀기 ' : '바꾸기 ') + state.moves;
    hudMatch.textContent = '맞춘 조각 ' + state.pct + '%';
    hudMode.textContent = state.moveMode === 'slide' ? '🕳 빈칸' : '🧩 교환';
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
    var rs = RACE_STAGES[Math.min(Math.max(raceRound - 1, 0), RACE_STAGES.length - 1)];
    raceRoundPill.textContent = '라운드 ' + Math.max(1, raceRound) + '/3 · ' + rs.name;
    raceScorePill.textContent = '나 ' + raceScore.me + ' : ' + raceScore.opp + ' 상대';
    raceMovesPill.textContent = '바꾸기 ' + state.moves;
  }
  function updateTip() {
    if (state.mode === 'race') {
      mvTipEl.textContent = '💡 먼저 완성하면 1승! 3판 2선승 레이스 — 👀 그림 보기로 원본을 확인해요!';
      return;
    }
    if (state.moveMode === 'slide') {
      mvTipEl.textContent = '🕳 빈칸 옆 조각을 눌러 밀어 넣어요! 별 3개 도전: ' + (state.par + starBonus(state.par)) + '번 이하 (기준 ' + state.par + '번)';
    } else {
      mvTipEl.textContent = '🧩 조각 두 개를 톡톡 눌러 바꿔요! 별 3개 도전: ' + (state.par + starBonus(state.par)) + '번 이하 (기준 ' + state.par + '번)';
    }
  }
  function showRaceBanner(title, sub, kind) {
    raceBanner.className = 'race-banner ' + (kind || 'wait');
    raceBanner.innerHTML = '<div class="rb-title">' + ArcadeUI.esc(title) + '</div>' + (sub ? '<div class="rb-sub">' + ArcadeUI.esc(sub) + '</div>' : '');
  }
  function hideRaceBanner() { raceBanner.className = 'race-banner hidden'; }

  function renderStages() {
    var html = '';
    for (var i = 0; i < STAGES.length; i++) {
      var st = STAGES[i];
      var stars = ArcadeStorage.getStars(GAME_ID, 's' + (i + 1));
      var best = ArcadeStorage.getBest(GAME_ID, 'moves_s' + (i + 1), null);
      var lvCls = st.level === '입문' ? 'easy' : (st.level === '보통' ? 'mid' : 'hard');
      html +=
        '<button type="button" class="mv-stage-btn" data-idx="' + i + '" data-sfx="tap">' +
          '<span class="st-top"><span class="st-num">' + (i + 1) + '단계</span><span class="st-emoji">' + st.emoji + '</span><span class="st-stars">' + ArcadeUI.starsHTML(stars, 3) + '</span></span>' +
          '<span class="st-name">' + ArcadeUI.esc(st.name) + '<span class="st-level ' + lvCls + '">' + st.level + '</span></span>' +
          '<span class="st-sub">' + st.rows + '×' + st.cols + (best !== null ? ' · 최고 ' + best + '번' : ' · 아직 안 풀었어요') + '</span>' +
        '</button>';
    }
    stageGrid.innerHTML = html;
  }
  function syncModeButtons() {
    var m = savedMoveMode();
    if (modeSwapBtn) modeSwapBtn.classList.toggle('active', m === 'swap');
    if (modeSlideBtn) modeSlideBtn.classList.toggle('active', m === 'slide');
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
  function hidePreview() {
    if (peekTimer) { clearTimeout(peekTimer); peekTimer = null; }
    previewEl.classList.add('hidden');
  }
  function exitToMenu(openStages) {
    clearTimers();
    closeCurrentModal();
    state.phase = 'idle'; racePhase = 'idle';
    party = null; partyMode = null; state.mode = '1p';
    cleanupSession();
    stopAnim();
    hidePreview();
    playBarEl.innerHTML = '';
    hideRaceBanner();
    boardEl.classList.remove('celebrate');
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
      subtitle: state.mode === 'race' ? '2인 레이스 연결이 끊어져요.' : '지금 나가면 이번 스테이지는 기록되지 않아요.',
      buttons: [
        { label: '▶ 계속 놀기', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; } },
        { label: '← 그만두기', variant: 'white', sfx: 'tap', onClick: function () { currentModal = null; clearTimers(); setTimeout(function () { exitToMenu(false); }, 60); } }
      ],
      dismissible: true
    });
  }

  /* ==================================================================
   * 7. 조각 누르기 (교환 / 슬라이딩)
   * ================================================================== */
  function tapSwap(pos) {
    if (state.board[pos] === -1) return false;
    if (state.selected === pos) { clearSelect(); ArcadeAudio.play('tap'); return false; }
    if (state.selected < 0) {
      state.selected = pos;
      if (tileEls[pos]) tileEls[pos].classList.add('sel');
      ArcadeAudio.play('flip');
      return false;
    }
    var a = state.selected, b = pos;
    clearSelect();
    var tmp = state.board[a]; state.board[a] = state.board[b]; state.board[b] = tmp;
    state.moves++;
    popTile(a); popTile(b);
    ArcadeAudio.play('pop'); ArcadeUI.vibrate(8);
    return true;
  }
  function tapSlide(pos) {
    if (pos === state.blank) return false;
    var nb = neighborIdx(state.blank, state.rows, state.cols);
    if (nb.indexOf(pos) < 0) { shakeTile(pos); ArcadeAudio.play('bump'); return false; }
    var to = state.blank;
    state.board[to] = state.board[pos];
    state.board[pos] = -1;
    state.blank = pos;
    state.moves++;
    if (tileEls[pos]) tileEls[pos].classList.add('blank');
    if (tileEls[to]) tileEls[to].classList.remove('blank');
    popTile(to);
    ArcadeAudio.play('push'); ArcadeUI.vibrate(8);
    return true;
  }
  function onTileTap(pos) {
    if (state.phase !== 'playing') return;
    if (state.mode === 'race') {
      if (racePhase !== 'playing' || !session || session.closed || !session.peerOnline) return;
      if (state.cleared) return;
      if (role === 'host' && hostDoneLocal) return;
      if (role === 'guest' && guestDone) return;
    }
    if (state.mode === 'party') {
      if (racePhase !== 'playing' || !session || session.closed || !party || !party.roundActive) return;
      var mine = party.progress[session.me.id];
      if (mine && mine.done) return;
      if (state.cleared) return;
    }
    var moved = state.moveMode === 'slide' ? tapSlide(pos) : tapSwap(pos);
    if (!moved) return;
    refreshMatched();
    if (state.mode === '1p') {
      updateSoloHud();
      if (state.cleared) finishStage1P();
    } else if (state.mode === 'party') {
      myPct = state.cleared ? 100 : Math.min(99, state.pct);
      reportPartyProgress(myPct, state.moves);
    } else {
      myPct = state.cleared ? 100 : Math.min(99, state.pct);
      updateRaceHud();
      session.send('mv:progress', { pct: myPct, moves: state.moves });
      if (state.cleared) onLocalWinRace();
    }
  }

  /* ==================================================================
   * 8. 1인 플레이
   * ================================================================== */
  function startStage1P(idx) {
    clearTimers(); closeCurrentModal(); cleanupSession();
    hidePreview();
    playBarEl.innerHTML = '';
    state.mode = '1p'; state.role = 'host';
    state.phase = 'playing';
    state.stageIdx = Math.max(0, Math.min(STAGES.length - 1, idx));
    var cfg = STAGES[state.stageIdx];
    state.theme = cfg.theme; state.rows = cfg.rows; state.cols = cfg.cols;
    state.moveMode = savedMoveMode();
    state.moves = 0; state.selected = -1; state.cleared = false;
    var bd = state.moveMode === 'slide'
      ? shuffleSlide(cfg.rows, cfg.cols, cfg.seed + 5000, Math.max(8, Math.round(cfg.rows * cfg.cols * 1.5)))
      : shuffleSwap(cfg.rows, cfg.cols, cfg.seed);
    state.board = bd.board.slice();
    state.blank = bd.blank;
    state.par = bd.par;
    state.slideSolution = bd.slideSolution;
    state.total = state.moveMode === 'slide' ? cfg.rows * cfg.cols - 1 : cfg.rows * cfg.cols;
    refreshMatched();
    soloHud.classList.remove('hidden');
    raceHud.classList.add('hidden');
    btnPeek.classList.remove('hidden'); btnReset.classList.remove('hidden'); btnMode.classList.remove('hidden');
    hideRaceBanner();
    showPlayScreen();
    buildBoard();
    updateSoloHud();
    updateTip();
    startAnim();
  }

  function finishStage1P() {
    if (state.phase !== 'playing') return;
    state.phase = 'cleared';
    var par = state.par, moves = state.moves;
    var stars = starsFor(moves, par);
    ArcadeStorage.recordStars(GAME_ID, 's' + (state.stageIdx + 1), stars);
    ArcadeStorage.recordBest(GAME_ID, 'moves_s' + (state.stageIdx + 1), moves, true);
    ArcadeAudio.play('win');
    ArcadeUI.confetti(stars === 3 ? 48 : 28);
    ArcadeUI.vibrate([45, 35, 70]);
    boardEl.classList.add('celebrate');
    renderStages();
    var idx = state.stageIdx;
    var slideMode = state.moveMode === 'slide';
    after(function () {
      if (state.phase !== 'cleared' || state.mode !== '1p') return;
      var hasNext = idx < STAGES.length - 1;
      var html =
        '<div class="big-stars">' + ArcadeUI.starsHTML(stars, 3) + '</div>' +
        '<div class="result-line">' + (slideMode ? '밀기 ' : '바꾸기 ') + '<b>' + moves + '번</b> · 기준 ' + par + '번</div>' +
        '<div class="result-line small">' + (stars === 3 ? '반짝반짝 완벽해요! 🌟' : (stars === 2 ? '아주 잘 맞췄어요! ✨' : '완성했어요! 다음엔 더 적게 움직여 봐요!')) + '</div>';
      currentModal = ArcadeUI.modal({
        icon: '🧩',
        title: '퍼즐 완성!',
        subtitle: (idx + 1) + '단계 · ' + ArcadeUI.esc(STAGES[idx].name),
        html: html,
        buttons: [
          { label: hasNext ? '다음 스테이지 ▶' : '🗺 스테이지 목록', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { if (hasNext) startStage1P(idx + 1); else exitToMenu(true); }, 60); } },
          { label: '🔁 다시 도전', variant: 'blue', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { startStage1P(idx); }, 60); } },
          { label: '🗺 스테이지 목록', variant: 'white', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { exitToMenu(true); }, 60); } }
        ],
        dismissible: false
      });
    }, 1500);
  }

  /* ==================================================================
   * 9. 2인 실시간 레이스 (3판 2선승)
   * ================================================================== */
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
      return { id: p.id, value: pct, text: pr.done ? '완성!' : Math.round(pct) + '%', sub: '누적 ' + tot + '점 · 라운드 ' + party.round + '/' + party.totalRounds, done: !!pr.done, pct: pct };
    });
    rows.sort(function (a, b) { if (a.pct !== b.pct) return b.pct - a.pct; return (party.totals[b.id] || 0) - (party.totals[a.id] || 0); });
    if (lbCtl) lbCtl.update(rows);
    raceRoundPill.textContent = '라운드 ' + Math.max(1, party.round) + '/' + party.totalRounds;
    raceScorePill.textContent = partyMode === 'cheer' ? '💖 응원 모드' : '🏆 3판 점수 합산';
    raceMovesPill.textContent = '바꾸기 ' + state.moves;
  }

  function openPartyFromLobby(s, kind) {
    partyMode = kind;
    session = s; role = s.role; state.role = s.role; state.mode = 'party';
    players.me = { name: s.me.name, color: s.me.color };
    party = { active: false, totalRounds: 3, round: 0, progress: {}, totals: {}, orderCounter: 0, roundActive: false, roundTimer: null };
    s.getPlayers().forEach(function (p) { party.totals[p.id] = 0; party.progress[p.id] = { pct: 0, taps: 0, done: false, order: 0 }; });
    raceRound = 0; raceScore = { me: 0, opp: 0 }; myPct = 0; oppPct = 0; oppMoves = 0;
    hostDoneLocal = false; guestDone = false;
    racePhase = 'waiting'; state.phase = 'playing';
    state.theme = RACE_STAGES[0].theme; state.rows = 2; state.cols = 2;
    state.board = []; state.total = 4; state.moves = 0; state.cleared = false;
    lobbyWrap.classList.add('hidden');
    showPlayScreen();
    playBarCtl = ArcadeMP.mountPlayBar(playBarEl, s, { onLeave: confirmExit });
    soloHud.classList.add('hidden');
    raceHud.classList.add('hidden');
    btnMode.classList.add('hidden');
    btnReset.classList.add('hidden');
    btnPeek.classList.remove('hidden');
    hidePreview();
    boardEl.innerHTML = '';
    tileEls = []; tileCanvases = []; tileCtxs = [];
    boardEl.classList.remove('celebrate');
    if (partyMode === 'cheer') {
      cheerKit = ArcadeMP.createCheerKit(s, {
        container: playBarEl,
        title: '🧩 움직이는 퍼즐 응원 모드',
        panelTitle: '💖 우리 팀 별빛 게이지',
        goalLabel: '세 판의 퍼즐 진행률을 모두 함께 모아 100%를 채워요! 승패는 없어요',
        onFinish: function () { party.active = false; clearTimers(); },
        onRestart: function () { hostStartPartyMatch(); },
        onExit: function () { exitToMenu(false); }
      });
      mvTipEl.textContent = '💖 같은 그림을 함께 맞춰 우리 팀 별빛 게이지를 채워요!';
    } else {
      lbCtl = ArcadeMP.mountLeaderboard(playBarEl, s, { title: '🏆 실시간 순위 (진행률 레이스)' });
      mvTipEl.textContent = '🏁 3판 점수 합산 레이스! 먼저 완성하면 높은 점수를 받아요!';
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
    session.send('mvp:start', { totalRounds: party.totalRounds, cheer: partyMode === 'cheer' });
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
    myPct = 0; oppPct = 0; oppMoves = 0;
    state.mode = 'party'; state.role = role;
    racePhase = 'playing';
    hideRaceBanner();
    setupRaceBoard(cfg.theme, cfg.rows, cfg.cols, seed);
    session.send('mvp:round', { round: party.round, totalRounds: party.totalRounds, theme: cfg.theme, rows: cfg.rows, cols: cfg.cols, seed: seed, name: cfg.name, cheer: partyMode === 'cheer' });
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
    session.send('mvp:standings', { round: party.round, standings: st, totals: copyObj(party.totals) });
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
    session.send('mvp:result', data);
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
    state.phase = myRow && myRow.done ? 'cleared' : 'playing';
    updatePartyUi();
    if (data.cheer) {
      showRaceBanner(myRow && myRow.done ? '👏 완성했어요!' : '💪 함께 채워 가요!', '라운드 ' + data.round + '/' + data.totalRounds + (myRow && myRow.done ? ' · ' + myRow.taps + '번 움직였어요' : ' · 진행 ' + Math.round(myRow ? myRow.pct : 0) + '%'), myRow && myRow.done ? 'win' : 'wait');
      if (myRow && myRow.done) { boardEl.classList.add('celebrate'); ArcadeAudio.play('star'); }
    } else {
      var rank = myRow ? myRow.rank : null;
      if (rank === 1) {
        boardEl.classList.add('celebrate');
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
      buttons.push({ label: '🔁 다시 레이스 요청', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; if (session) { session.send('mvp:rematch', {}); ArcadeUI.toast('다시 레이스를 요청했어요! ⚡'); } } });
    }
    buttons.push({ label: '🏠 게임 메뉴로', variant: 'white', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { exitToMenu(false); }, 60); } });
    currentModal = ArcadeUI.modal({
      icon: myRank === 1 ? '🏆' : '👏',
      title: myRank === 1 ? '레이스 승리! 1위예요!' : myRank + '위! 잘했어요!',
      subtitle: '3판 점수 합산 · ' + ranking.length + '명 움직이는 퍼즐 레이스',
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
      if (t === 'mvp:progress') hostSetProgress(msg.from, data.pct, data.moves);
      else if (t === 'mvp:rematch') { if (partyMode === 'party' && !party.active) { closeCurrentModal(); hostStartPartyMatch(); } }
      return;
    }
    if (t === 'mvp:start') {
      clearTimers(); closeCurrentModal();
      party.round = 0; party.totals = {}; party.totalRounds = data.totalRounds || 3; party.active = true;
      party.progress = {};
      session.getPlayers().forEach(function (p) { party.totals[p.id] = 0; party.progress[p.id] = { pct: 0, taps: 0, done: false, order: 0 }; });
      raceRound = 0; racePhase = 'waiting';
      updatePartyUi();
    } else if (t === 'mvp:round') {
      clearTimers(); closeCurrentModal(); hideRaceBanner(); hidePreview();
      party.round = data.round || 1;
      party.roundActive = true;
      myPct = 0; oppPct = 0; oppMoves = 0;
      raceRound = party.round;
      racePhase = 'playing'; state.phase = 'playing'; state.mode = 'party'; state.role = role;
      party.progress = party.progress || {};
      session.getPlayers().forEach(function (p) { if (!party.progress[p.id]) party.progress[p.id] = { pct: 0, taps: 0, done: false, order: 0 }; else { party.progress[p.id].pct = 0; party.progress[p.id].done = false; party.progress[p.id].taps = 0; } });
      setupRaceBoard(data.theme, data.rows, data.cols, data.seed);
      updatePartyUi();
      ArcadeAudio.play('tick');
    } else if (t === 'mvp:standings') {
      if (data.totals) party.totals = data.totals;
      (data.standings || []).forEach(function (st) {
        if (!party.progress[st.id]) party.progress[st.id] = { pct: 0, taps: 0, done: false, order: 0 };
        party.progress[st.id].pct = st.pct; party.progress[st.id].done = !!st.done; party.progress[st.id].taps = st.taps; party.progress[st.id].order = st.order;
      });
      updatePartyUi();
    } else if (t === 'mvp:result') {
      party.roundActive = false;
      applyPartyResult(data);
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
      session.send('mvp:progress', { pct: pct, moves: moves });
    }
  }

  function setupRaceBoard(theme, rows, cols, seed) {
    state.phase = 'playing';
    state.theme = theme; state.rows = rows; state.cols = cols; state.moveMode = 'swap';
    var bd = shuffleSwap(rows, cols, seed);
    state.board = bd.board.slice(); state.blank = -1; state.par = bd.par; state.slideSolution = null;
    state.moves = 0; state.selected = -1; state.total = rows * cols; state.cleared = false;
    refreshMatched();
    buildBoard();
    updateRaceHud();
    startAnim();
  }

  function startRaceFromLobby(s) {
    session = s; role = s.role; state.mode = 'race'; state.phase = 'playing';
    players.me = { name: s.me.name, color: s.me.color };
    players.opp = s.peerInfo ? { name: s.peerInfo.name, color: s.peerInfo.color } : { name: '친구', color: '#4f9dff' };
    state.role = role;
    raceRound = 0; raceScore = { me: 0, opp: 0 };
    myPct = 0; oppPct = 0; oppMoves = 0;
    hostDoneLocal = false; guestDone = false;
    racePhase = 'waiting';
    state.theme = RACE_STAGES[0].theme; state.rows = 2; state.cols = 2;
    state.board = []; state.total = 4; state.moves = 0; state.cleared = false;
    lobbyWrap.classList.add('hidden');
    showPlayScreen();
    playBarCtl = ArcadeMP.mountPlayBar(playBarEl, s, { onLeave: confirmExit });
    soloHud.classList.add('hidden');
    raceHud.classList.remove('hidden');
    btnMode.classList.add('hidden');
    btnReset.classList.add('hidden');
    btnPeek.classList.remove('hidden');
    hidePreview();
    boardEl.innerHTML = '';
    tileEls = []; tileCanvases = []; tileCtxs = [];
    boardEl.classList.remove('celebrate');
    updateRaceHud();
    showRaceBanner('곧 시작...', role === 'host' ? '첫 라운드를 준비해요!' : '호스트가 시작하길 기다리는 중...', 'wait');

    s.on('message', onRaceMessage);
    s.on('peer', function (d) {
      if (d && d.peer) { players.opp = { name: d.peer.name, color: d.peer.color }; updateRaceHud(); }
    });
    s.on('peerBye', function (d) {
      clearTimers();
      if (playEl.classList.contains('hidden')) return;
      racePhase = 'over'; state.phase = 'over';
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
    myPct = 0; oppPct = 0; oppMoves = 0;
    hostDoneLocal = false; guestDone = false;
    racePhase = 'playing';
    hideRaceBanner();
    setupRaceBoard(cfg.theme, cfg.rows, cfg.cols, seed);
    session.send('mv:round', { round: raceRound, theme: cfg.theme, rows: cfg.rows, cols: cfg.cols, seed: seed, name: cfg.name });
    ArcadeAudio.play('tick');
  }

  function onRaceProgress(msg) {
    oppPct = Math.max(0, Math.min(100, Number(msg.pct) || 0));
    oppMoves = Number(msg.moves) || 0;
    updateRaceHud();
  }

  function onGuestDone(msg) {
    if (role !== 'host' || racePhase !== 'playing' || hostDoneLocal) return;
    guestDone = true;
    oppPct = 100;
    finishRaceRound('guest', { guestMoves: Number(msg.moves) || 0 });
  }

  function finishRaceRound(winnerRole) {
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
      matchOver: over
    };
    session.send('mv:result', data);
    applyRaceResult(data);
  }

  function applyRaceResult(data) {
    clearTimers();
    racePhase = 'result';
    var myRole = role;
    state.phase = data.winner === myRole ? 'cleared' : 'playing';
    raceScore.me = myRole === 'host' ? data.score.host : data.score.guest;
    raceScore.opp = myRole === 'host' ? data.score.guest : data.score.host;
    raceRound = data.round || raceRound;
    var didIWin = data.winner === myRole;
    oppPct = 100;
    if (didIWin) myPct = 100;
    updateRaceHud();
    if (didIWin) {
      boardEl.classList.add('celebrate');
      showRaceBanner('⚡ ' + players.me.name + ' 승리!', '라운드 ' + data.round + (data.matchOver ? ' · 경기 종료!' : ' · 다음 라운드 준비!'), 'win');
      ArcadeAudio.play('star'); ArcadeAudio.play('win');
      ArcadeUI.confetti(30); ArcadeUI.vibrate([45, 35, 70]);
    } else {
      showRaceBanner('😤 아쉬워요!', '상대가 먼저 완성했어요!', 'lose');
      ArcadeAudio.play('lose'); ArcadeUI.vibrate([20, 40, 20]);
    }
    after(function () {
      if (state.mode !== 'race' || state.phase === 'idle') return;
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
      '<div class="result-line small">3판 2선승 움직이는 퍼즐 레이스</div>';
    var buttons = [];
    if (role === 'host') {
      buttons.push({ label: '🔁 다시 레이스', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { startRaceMatch(); }, 60); } });
    } else {
      buttons.push({ label: '🔁 다시 레이스 요청', variant: 'pink', sfx: 'tap', onClick: function () { currentModal = null; if (session) { session.send('mv:rematch', {}); ArcadeUI.toast('다시 레이스를 요청했어요! ⚡'); } } });
    }
    buttons.push({ label: '🏠 게임 메뉴로', variant: 'white', sfx: 'tap', onClick: function () { currentModal = null; setTimeout(function () { exitToMenu(false); }, 60); } });
    currentModal = ArcadeUI.modal({
      icon: didIWin ? '🏆' : '😢',
      title: didIWin ? '레이스 승리!' : '아쉽게 졌어요!',
      subtitle: '2인 실시간 움직이는 퍼즐 레이스',
      html: html,
      buttons: buttons,
      dismissible: false
    });
  }

  function onLocalWinRace() {
    if (role === 'host') {
      if (hostDoneLocal) return;
      hostDoneLocal = true;
      myPct = 100; updateRaceHud();
      boardEl.classList.add('celebrate');
      session.send('mv:progress', { pct: 100, moves: state.moves });
      session.send('mv:done', { moves: state.moves });
      showRaceBanner('완성했어요! 🎉', '결과를 확인하는 중...', 'wait');
      after(function () {
        if (racePhase === 'playing' && !guestDone) finishRaceRound('host');
      }, 180);
    } else {
      if (guestDone) return;
      guestDone = true;
      myPct = 100; updateRaceHud();
      racePhase = 'resolving';
      boardEl.classList.add('celebrate');
      session.send('mv:progress', { pct: 100, moves: state.moves });
      session.send('mv:done', { moves: state.moves });
      showRaceBanner('완성했어요! 🎉', '결과를 기다리는 중...', 'wait');
    }
  }

  function onRaceMessage(msg) {
    if (!session || session.closed) return;
    var type = msg.type;
    var data = msg.data || {};
    if (role === 'host') {
      if (type === 'mv:progress') onRaceProgress(data);
      else if (type === 'mv:done') onGuestDone(data);
      else if (type === 'mv:rematch') {
        if (racePhase === 'over') { closeCurrentModal(); startRaceMatch(); }
      }
      return;
    }
    // 게스트
    if (type === 'mv:round') {
      clearTimers(); closeCurrentModal(); hideRaceBanner(); hidePreview();
      if (data.round === 1) raceScore = { me: 0, opp: 0 };
      raceRound = data.round || 1;
      myPct = 0; oppPct = 0; oppMoves = 0;
      guestDone = false; hostDoneLocal = false;
      racePhase = 'playing';
      state.phase = 'playing';
      setupRaceBoard(data.theme, data.rows, data.cols, data.seed);
      ArcadeAudio.play('tick');
    } else if (type === 'mv:progress') {
      onRaceProgress(data);
    } else if (type === 'mv:result') {
      applyRaceResult(data);
    }
  }

  /* ==================================================================
   * 10. 초기화
   * ================================================================== */
  function init() {
    menuEl = $('menu'); playEl = $('play');
    stagePanel = $('stagePanel'); stageGrid = $('stageGrid');
    lobbyWrap = $('lobbyWrap'); lobbyBox = $('lobbyBox'); playBarEl = $('playBar');
    soloHud = $('soloHud'); raceHud = $('raceHud');
    hudStage = $('hudStage'); hudMoves = $('hudMoves'); hudMatch = $('hudMatch'); hudMode = $('hudMode');
    raceMeName = $('raceMeName'); raceOppName = $('raceOppName');
    raceMeDot = $('raceMeDot'); raceOppDot = $('raceOppDot');
    raceMeFill = $('raceMeFill'); raceOppFill = $('raceOppFill');
    raceMePct = $('raceMePct'); raceOppPct = $('raceOppPct');
    raceRoundPill = $('raceRoundPill'); raceScorePill = $('raceScorePill'); raceMovesPill = $('raceMovesPill');
    boardEl = $('mvBoard'); previewEl = $('previewCanvas'); raceBanner = $('raceBanner');
    mvTipEl = $('mvTip'); btnPeek = $('btnPeek'); btnReset = $('btnReset'); btnMode = $('btnMode'); btnQuit = $('btnQuit');
    backLink = $('backLink'); btnStageBack = $('btnStageBack');
    modeSwapBtn = $('modeSwap'); modeSlideBtn = $('modeSlide');

    master = document.createElement('canvas');
    master.width = master.height = MASTER;
    masterCtx = master.getContext('2d');
    pctx = previewEl ? previewEl.getContext('2d') : null;

    renderStages();
    syncModeButtons();

    $('btn1p').addEventListener('click', function () {
      if (lobbyCtl) { try { lobbyCtl.destroy(); } catch (e) {} lobbyCtl = null; }
      lobbyWrap.classList.add('hidden');
      stagePanel.classList.remove('hidden');
      syncModeButtons();
      renderStages();
    });
    $('btn2p').addEventListener('click', openLobby2P);
    btnStageBack.addEventListener('click', function () { stagePanel.classList.add('hidden'); });
    modeSwapBtn.addEventListener('click', function () { saveMoveMode('swap'); syncModeButtons(); ArcadeUI.toast('🧩 톡톡 교환 모드로 놀아요!', 1400); });
    modeSlideBtn.addEventListener('click', function () { saveMoveMode('slide'); syncModeButtons(); ArcadeUI.toast('🕳 빈칸 슬라이딩 모드로 놀아요!', 1400); });
    stageGrid.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.mv-stage-btn') : null;
      if (!b) return;
      startStage1P(Number(b.getAttribute('data-idx')) || 0);
    });
    boardEl.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.mv-tile') : null;
      if (!b) return;
      onTileTap(Number(b.getAttribute('data-pos')));
    });
    btnPeek.addEventListener('click', function () {
      if (state.phase === 'idle') return;
      if (!previewEl.classList.contains('hidden')) { hidePreview(); return; }
      previewEl.classList.remove('hidden');
      drawPreview();
      if (peekTimer) clearTimeout(peekTimer);
      peekTimer = setTimeout(function () { hidePreview(); }, 2300);
    });
    btnReset.addEventListener('click', function () {
      if (state.mode === '1p' && state.phase !== 'idle') startStage1P(state.stageIdx);
    });
    btnMode.addEventListener('click', function () {
      if (state.mode !== '1p' || state.phase === 'idle') return;
      var next = savedMoveMode() === 'slide' ? 'swap' : 'slide';
      saveMoveMode(next);
      syncModeButtons();
      ArcadeUI.toast(next === 'slide' ? '🕳 빈칸 슬라이딩 모드로 다시 섞었어요!' : '🧩 톡톡 교환 모드로 다시 섞었어요!', 1600);
      startStage1P(state.stageIdx);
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
    window.addEventListener('resize', function () {
      if (playEl.classList.contains('hidden')) return;
      sizeTileCanvases();
    });
    window.addEventListener('beforeunload', function () {
      if (session) { try { session.leave(); } catch (e) {} }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  /* ==================================================================
   * 11. 검증용 디버그 API
   * ================================================================== */
  function solveSwaps() {
    var arr = state.board.slice();
    var n = arr.length, pairs = [];
    for (var i = 0; i < n; i++) {
      if (arr[i] === i) continue;
      var j = arr.indexOf(i);
      if (j < 0) continue;
      var tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
      pairs.push([i, j]);
    }
    return pairs;
  }
  window.__mvDebug = {
    getState: function () {
      return {
        mode: state.mode, role: role, phase: state.phase, racePhase: racePhase,
        stageIdx: state.stageIdx, raceRound: raceRound, theme: state.theme,
        rows: state.rows, cols: state.cols, moveMode: state.moveMode,
        moves: state.moves, matched: state.matched, total: state.total, pct: state.pct,
        par: state.par, cleared: state.cleared, selected: state.selected, blank: state.blank,
        board: state.board.slice(), score: { me: raceScore.me, opp: raceScore.opp },
        myPct: myPct, oppPct: oppPct, oppMoves: oppMoves,
        partyMode: partyMode, partyActive: party ? !!party.active : false, partyRound: party ? party.round : 0,
        partyProgress: party ? (function () { var o = {}; Object.keys(party.progress).forEach(function (k) { o[k] = party.progress[k].pct; }); return o; })() : {},
        partyTotals: party ? copyObj(party.totals) : {}, gauge: cheerKit ? cheerKit.getGauge() : null,
        playerCount: session ? session.getPlayers().length : 0,
        boardRows: state.rows
      };
    },
    solveMoves: function () {
      if (state.moveMode === 'slide') return (state.slideSolution || []).slice();
      return solveSwaps();
    },
    masterHash: function () {
      try {
        var data = masterCtx.getImageData(0, 0, MASTER, MASTER).data;
        var h = 0;
        for (var i = 0; i < data.length; i += 4003) h = (h * 31 + data[i]) | 0;
        return h;
      } catch (e) { return 0; }
    },
    tileHash: function (pos) {
      try {
        var c = tileCanvases[pos];
        if (!c) return 0;
        var d = tileCtxs[pos].getImageData(0, 0, c.width, c.height).data;
        var h = 0;
        for (var i = 0; i < d.length; i += 307) h = (h * 31 + d[i]) | 0;
        return h;
      } catch (e) { return 0; }
    },
    _test: {
      STAGES: STAGES, RACE_STAGES: RACE_STAGES, THEMES: THEMES,
      shuffleSwap: shuffleSwap, shuffleSlide: shuffleSlide, swapPar: swapPar,
      isBoardSolved: isBoardSolved, neighborIdx: neighborIdx
    }
  };
})();
