(function () {
  'use strict';

  var STORAGE_KEY = 'lenta_newyear_snow';
  var enabled = localStorage.getItem(STORAGE_KEY) !== 'off';

  // ---------- CSS ----------
  var style = document.createElement('style');
  style.id = 'ny-styles';
  style.textContent = `
    #ny-garland {
      position: fixed;
      top: 0; left: 0; right: 0;
      height: 26px;
      z-index: 9995;
      pointer-events: none;
      display: flex;
      justify-content: space-around;
      align-items: flex-start;
      padding: 0 6px;
      overflow: hidden;
    }
    #ny-garland .ny-wire {
      position: absolute;
      top: 0; left: 0; right: 0;
      height: 12px;
      background: linear-gradient(180deg, rgba(20,40,70,.85), rgba(20,40,70,0));
      border-bottom: 1px solid rgba(255,255,255,.25);
      border-radius: 0 0 50% 50% / 0 0 12px 12px;
    }
    #ny-garland .ny-bulb {
      position: relative;
      width: 10px; height: 14px;
      margin-top: 4px;
      border-radius: 50% 50% 45% 45%;
      background: #ff3b3b;
      box-shadow: 0 0 8px 2px rgba(255,59,59,.75);
      animation: ny-twinkle 1.8s infinite ease-in-out;
    }
    #ny-garland .ny-bulb:nth-child(4n+1) { background:#ff3b3b; box-shadow:0 0 8px 2px rgba(255,59,59,.75); animation-delay:0s; }
    #ny-garland .ny-bulb:nth-child(4n+2) { background:#ffd43b; box-shadow:0 0 8px 2px rgba(255,212,59,.8); animation-delay:.35s; }
    #ny-garland .ny-bulb:nth-child(4n+3) { background:#4dabf7; box-shadow:0 0 8px 2px rgba(77,171,247,.8); animation-delay:.7s; }
    #ny-garland .ny-bulb:nth-child(4n+4) { background:#51cf66; box-shadow:0 0 8px 2px rgba(81,207,102,.8); animation-delay:1.05s; }

    @keyframes ny-twinkle {
      0%,100% { opacity:1; transform:scale(1); }
      50% { opacity:.45; transform:scale(.88); }
    }

    #ny-snow-canvas {
      position: fixed;
      inset: 0;
      width: 100vw;
      height: 100vh;
      z-index: 9990;
      pointer-events: none;
    }

    #ny-badge {
      position: fixed;
      right: 12px;
      bottom: 86px;
      z-index: 9996;
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 7px 10px;
      border-radius: 999px;
      background: rgba(18, 38, 63, 0.82);
      color: #fff;
      font-size: 12px;
      font-weight: 700;
      border: 1px solid rgba(255,255,255,.25);
      box-shadow: 0 4px 14px rgba(0,0,0,.25);
      cursor: pointer;
      user-select: none;
      backdrop-filter: blur(6px);
      transition: transform .15s ease, opacity .2s ease;
    }
    #ny-badge:active { transform: scale(.95); }
    #ny-badge .ny-dot {
      width: 8px; height: 8px; border-radius: 50%;
      background: #51cf66;
      box-shadow: 0 0 6px #51cf66;
    }
    #ny-badge.off .ny-dot {
      background: #868e96;
      box-shadow: none;
    }

    #ny-toast {
      position: fixed;
      left: 50%;
      top: 42px;
      transform: translateX(-50%) translateY(-12px);
      z-index: 9997;
      padding: 10px 16px;
      border-radius: 14px;
      background: linear-gradient(135deg, #0b3d91, #1971c2);
      color: #fff;
      font-weight: 700;
      font-size: 14px;
      box-shadow: 0 8px 24px rgba(0,0,0,.3);
      opacity: 0;
      pointer-events: none;
      transition: opacity .4s ease, transform .4s ease;
      border: 1px solid rgba(255,255,255,.25);
      text-align: center;
      max-width: 90vw;
    }
    #ny-toast.show {
      opacity: 1;
      transform: translateX(-50%) translateY(0);
    }

    @media (prefers-reduced-motion: reduce) {
      #ny-garland .ny-bulb { animation: none; }
    }
  `;
  document.head.appendChild(style);

  // ---------- Garland ----------
  function buildGarland() {
    if (document.getElementById('ny-garland')) return;
    var g = document.createElement('div');
    g.id = 'ny-garland';
    g.setAttribute('aria-hidden', 'true');

    var wire = document.createElement('div');
    wire.className = 'ny-wire';
    g.appendChild(wire);

    var count = Math.max(12, Math.min(28, Math.floor(window.innerWidth / 28)));
    for (var i = 0; i < count; i++) {
      var b = document.createElement('span');
      b.className = 'ny-bulb';
      g.appendChild(b);
    }
    document.body.appendChild(g);
  }

  // ---------- Snow canvas ----------
  var canvas = null;
  var ctx = null;
  var flakes = [];
  var rafId = null;
  var lastTime = 0;

  function resizeCanvas() {
    if (!canvas) return;
    var dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    canvas.style.width = window.innerWidth + 'px';
    canvas.style.height = window.innerHeight + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function createFlakes() {
    flakes = [];
    var w = window.innerWidth;
    var h = window.innerHeight;
    var count = Math.max(45, Math.min(110, Math.floor(w / 10)));
    for (var i = 0; i < count; i++) {
      flakes.push({
        x: Math.random() * w,
        y: Math.random() * h,
        r: 0.8 + Math.random() * 2.6,
        vy: 0.35 + Math.random() * 1.15,
        vx: -0.35 + Math.random() * 0.7,
        sway: Math.random() * Math.PI * 2,
        swaySpeed: 0.01 + Math.random() * 0.02,
        opacity: 0.35 + Math.random() * 0.55
      });
    }
  }

  function drawSnow(now) {
    if (!ctx || !canvas) return;
    var dt = Math.min(32, now - lastTime || 16);
    lastTime = now;

    var w = window.innerWidth;
    var h = window.innerHeight;
    ctx.clearRect(0, 0, w, h);

    for (var i = 0; i < flakes.length; i++) {
      var f = flakes[i];
      f.sway += f.swaySpeed * dt * 0.06;
      f.x += (f.vx + Math.sin(f.sway) * 0.35) * dt * 0.06;
      f.y += f.vy * dt * 0.06;

      if (f.y > h + 6) {
        f.y = -6;
        f.x = Math.random() * w;
      }
      if (f.x < -8) f.x = w + 8;
      if (f.x > w + 8) f.x = -8;

      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,' + f.opacity + ')';
      ctx.fill();

      if (f.r > 2.1) {
        ctx.strokeStyle = 'rgba(220,240,255,' + (f.opacity * 0.65) + ')';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(f.x - f.r * 1.6, f.y);
        ctx.lineTo(f.x + f.r * 1.6, f.y);
        ctx.moveTo(f.x, f.y - f.r * 1.6);
        ctx.lineTo(f.x, f.y + f.r * 1.6);
        ctx.stroke();
      }
    }
    rafId = requestAnimationFrame(drawSnow);
  }

  function ensureCanvas() {
    if (canvas) return;
    canvas = document.createElement('canvas');
    canvas.id = 'ny-snow-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.appendChild(canvas);
    ctx = canvas.getContext('2d');
    resizeCanvas();
    createFlakes();
  }

  function startSnow() {
    if (!enabled) return;
    ensureCanvas();
    if (!rafId) {
      lastTime = performance.now();
      rafId = requestAnimationFrame(drawSnow);
    }
  }

  function stopSnow() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (ctx && canvas) {
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    }
  }

  // ---------- Badge toggle ----------
  function buildBadge() {
    if (document.getElementById('ny-badge')) return;
    var badge = document.createElement('button');
    badge.id = 'ny-badge';
    badge.type = 'button';
    badge.title = 'Новогодний снег';
    badge.innerHTML = '<span class="ny-dot"></span><span>❄️ Снег</span>';
    if (!enabled) badge.classList.add('off');

    badge.addEventListener('click', function () {
      enabled = !enabled;
      localStorage.setItem(STORAGE_KEY, enabled ? 'on' : 'off');
      badge.classList.toggle('off', !enabled);
      if (enabled) startSnow(); else stopSnow();
    });

    document.body.appendChild(badge);
  }

  // ---------- Toast greeting ----------
  function showGreeting() {
    if (sessionStorage.getItem('ny_greeted')) return;
    sessionStorage.setItem('ny_greeted', '1');

    var t = document.createElement('div');
    t.id = 'ny-toast';
    t.textContent = '🎄 С Новым годом! ❄️';
    document.body.appendChild(t);

    requestAnimationFrame(function () {
      t.classList.add('show');
    });

    setTimeout(function () {
      t.classList.remove('show');
      setTimeout(function () {
        if (t.parentNode) t.parentNode.removeChild(t);
      }, 500);
    }, 3200);
  }

  // ---------- Init ----------
  function init() {
    if (!document.body) return;
    buildGarland();
    buildBadge();
    if (enabled) startSnow();
    showGreeting();

    window.addEventListener('resize', function () {
      if (!canvas) return;
      resizeCanvas();
      createFlakes();
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        stopSnow();
      } else if (enabled) {
        startSnow();
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
