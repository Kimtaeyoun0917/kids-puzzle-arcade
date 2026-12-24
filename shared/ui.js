/*
 * 공용 UI 도우미: 별 표시, 토스트, 색종이, 모달
 */
(function () {
  'use strict';

  function esc(s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function layer(id, cls) {
    var el = document.getElementById(id);
    if (!el) {
      el = document.createElement('div');
      el.id = id;
      el.className = cls;
      document.body.appendChild(el);
    }
    return el;
  }

  function starsHTML(n, max) {
    max = max || 3;
    n = Math.max(0, Math.min(max, Number(n) || 0));
    var html = '<span class="stars" aria-label="별 ' + n + '/' + max + '">';
    for (var i = 0; i < max; i++) {
      html += '<span class="star' + (i < n ? ' on' : '') + '">★</span>';
    }
    html += '</span>';
    return html;
  }

  function toast(msg, ms) {
    var l = layer('toastLayer', 'toast-layer');
    var t = document.createElement('div');
    t.className = 'toast';
    t.textContent = msg;
    l.appendChild(t);
    setTimeout(function () { t.classList.add('out'); }, (ms || 1800) - 250);
    setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, ms || 1800);
  }

  function confetti(count) {
    count = count || 42;
    var l = layer('confettiLayer', 'confetti-layer');
    var colors = ['#ff74b1', '#59a8ff', '#ffd94a', '#7ee8d3', '#a78bfa', '#ffa94d', '#ff6b6b', '#7ef58a'];
    var shapes = ['circle', 'rect', 'star'];
    for (var i = 0; i < count; i++) {
      var p = document.createElement('i');
      var c = colors[i % colors.length];
      p.className = 'confetti-piece ' + shapes[i % shapes.length];
      p.style.left = (Math.random() * 100) + 'vw';
      p.style.background = c;
      p.style.color = c;
      p.style.animationDelay = (Math.random() * 0.45) + 's';
      p.style.animationDuration = (1.5 + Math.random() * 1.2) + 's';
      p.style.setProperty('--drift', (Math.random() * 160 - 80) + 'px');
      p.style.setProperty('--spin', (Math.random() * 720 - 360) + 'deg');
      l.appendChild(p);
      (function (node) {
        setTimeout(function () { if (node.parentNode) node.parentNode.removeChild(node); }, 3200);
      })(p);
    }
  }

  /**
   * 모달 열기
   * opts: { icon, title, subtitle, html, buttons:[{label, variant, sfx, onClick, keepOpen}], dismissible }
   */
  function modal(opts) {
    opts = opts || {};
    var root = document.getElementById('modalRoot');
    if (!root) {
      root = document.createElement('div');
      root.id = 'modalRoot';
      document.body.appendChild(root);
    }
    var overlay = document.createElement('div');
    overlay.className = 'modal-overlay' + (opts.className ? ' ' + opts.className : '');

    var card = document.createElement('div');
    card.className = 'modal-card';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');

    var html = '';
    if (opts.icon) html += '<div class="modal-icon">' + opts.icon + '</div>';
    if (opts.title) html += '<h2 class="modal-title">' + esc(opts.title) + '</h2>';
    if (opts.subtitle) html += '<p class="modal-sub">' + opts.subtitle + '</p>';
    if (opts.html) html += '<div class="modal-body">' + opts.html + '</div>';

    var btns = opts.buttons || [{ label: '확인', variant: 'pink' }];
    html += '<div class="modal-actions"></div>';
    card.innerHTML = html;
    var actions = card.querySelector('.modal-actions');
    btns.forEach(function (b, i) {
      var btn = document.createElement('button');
      btn.className = 'btn ' + (b.variant ? 'btn-' + b.variant : 'btn-pink') + (b.small ? ' btn-sm' : '');
      btn.type = 'button';
      btn.innerHTML = b.label;
      if (b.sfx) btn.setAttribute('data-sfx', b.sfx);
      btn.setAttribute('data-modal-btn', String(i));
      actions.appendChild(btn);
    });
    overlay.appendChild(card);

    var closed = false;
    function close() {
      if (closed) return;
      closed = true;
      overlay.classList.add('closing');
      setTimeout(function () {
        if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
      }, 160);
      document.removeEventListener('keydown', onKey);
    }
    function onKey(e) {
      if (e.key === 'Escape' && opts.dismissible) close();
    }
    document.addEventListener('keydown', onKey);

    btns.forEach(function (b, i) {
      var btn = actions.querySelector('[data-modal-btn="' + i + '"]');
      btn.addEventListener('click', function () {
        if (b.onClick) {
          try { b.onClick(); } catch (err) { console.error(err); }
        }
        if (!b.keepOpen) close();
      });
    });

    if (opts.dismissible) {
      overlay.addEventListener('click', function (e) {
        if (e.target === overlay) close();
      });
    }

    root.appendChild(overlay);
    // 등장 애니메이션 후 첫 버튼에 포커스 (키보드 접근성)
    setTimeout(function () {
      var first = actions.querySelector('button');
      if (first && document.activeElement === document.body) {
        try { first.focus({ preventScroll: true }); } catch (e) {}
      }
    }, 50);

    return { close: close, element: overlay, card: card };
  }

  function vibrate(pattern) {
    try {
      if (navigator.vibrate) navigator.vibrate(pattern);
    } catch (e) {}
  }

  function fmtSec(ms) {
    if (ms === null || ms === undefined || !isFinite(ms)) return '-';
    var s = ms / 1000;
    return (s < 10 ? s.toFixed(2) : s.toFixed(1)) + '초';
  }

  window.ArcadeUI = {
    esc: esc,
    starsHTML: starsHTML,
    toast: toast,
    confetti: confetti,
    modal: modal,
    vibrate: vibrate,
    fmtSec: fmtSec,
    layer: layer
  };
})();
