(function () {
  'use strict';

  var STORAGE_KEY = 'lenta_newyear_snow';
  var DANCE_KEY = 'ny_dance_style';
  var SNOW_AUDIO_SRC = 'snowman.mp3';
  var enabled = localStorage.getItem(STORAGE_KEY) !== 'off';

  // ---------- CSS ----------
  var style = document.createElement('style');
  style.id = 'ny-styles';
  style.textContent = `
    #ny-garland {
      position: fixed;
      top: 0; left: 0; right: 0;
      height: 26px;
      z-index: 45;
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
      z-index: 40;
      pointer-events: none;
    }

    #ny-badge {
      position: fixed;
      right: 10px;
      bottom: calc(80px + env(safe-area-inset-bottom, 0px));
      z-index: 60;
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 6px 9px;
      border-radius: 999px;
      background: rgba(18, 38, 63, 0.82);
      color: #fff;
      font-size: 11px;
      font-weight: 700;
      border: 1px solid rgba(255,255,255,.25);
      box-shadow: 0 4px 14px rgba(0,0,0,.25);
      cursor: pointer;
      user-select: none;
      backdrop-filter: blur(6px);
      transition: transform .15s ease, opacity .25s ease;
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

    /* ---------- СНЕГОВИК ---------- */
    #ny-snowman {
      position: fixed;
      left: 10px;
      bottom: calc(80px + env(safe-area-inset-bottom, 0px));
      width: 54px;
      height: 62px;
      z-index: 60;
      cursor: pointer;
      user-select: none;
      border: none;
      background: transparent;
      padding: 0;
      filter: drop-shadow(0 6px 10px rgba(0,0,0,.25));
      transition: transform .15s ease, opacity .25s ease;
      animation: ny-snowman-sway 3.2s ease-in-out infinite;
    }
    #ny-snowman:hover { transform: scale(1.06); }
    #ny-snowman:active { transform: scale(.94); }
    #ny-snowman svg {
      width: 100%; height: 100%; display: block;
      transform-origin: 50% 95%;
      will-change: transform;
    }
    #ny-snowman .ny-note {
      position: absolute;
      top: -8px; right: -6px;
      font-size: 14px;
      line-height: 1;
      opacity: .95;
      animation: ny-note-float 2s ease-in-out infinite;
      pointer-events: none;
      z-index: 2;
    }
    @keyframes ny-snowman-sway {
      0%, 100% { transform: translateY(0) rotate(-2deg); }
      50% { transform: translateY(-3px) rotate(2deg); }
    }
    @keyframes ny-note-float {
      0%, 100% { transform: translateY(0) rotate(-8deg); opacity: .9; }
      50% { transform: translateY(-4px) rotate(8deg); opacity: .55; }
    }
    #ny-snowman.ny-clicked {
      animation: ny-snowman-jump .45s cubic-bezier(.16,1,.3,1);
    }
    @keyframes ny-snowman-jump {
      0% { transform: scale(1) rotate(0); }
      35% { transform: scale(1.18) rotate(-8deg); }
      70% { transform: scale(.95) rotate(6deg); }
      100% { transform: scale(1) rotate(0); }
    }

    #ny-snowman.ny-dancing { animation: none; }
    #ny-snowman.ny-lambada svg {
      transform-origin: 50% 95%;
      animation: ny-lambada 0.9s ease-in-out infinite;
    }
    @keyframes ny-lambada {
      0%   { transform: rotate(-11deg) translateX(-5px) scale(1); }
      25%  { transform: rotate(10deg)  translateX(5px)  scale(1.03); }
      50%  { transform: rotate(-11deg) translateX(-5px) scale(1); }
      75%  { transform: rotate(10deg)  translateX(5px)  scale(1.03); }
      100% { transform: rotate(-11deg) translateX(-5px) scale(1); }
    }
    #ny-snowman.ny-breakdance svg {
      transform-origin: 50% 50%;
      animation: ny-breakdance 1.15s linear infinite;
    }
    @keyframes ny-breakdance {
      0%   { transform: rotate(0deg)   translateY(0)    scale(1); }
      25%  { transform: rotate(90deg)  translateY(-6px) scale(.94); }
      50%  { transform: rotate(180deg) translateY(-10px) scale(.9); }
      75%  { transform: rotate(270deg) translateY(-6px) scale(.94); }
      100% { transform: rotate(360deg) translateY(0)    scale(1); }
    }

    /* Скрываем снеговика и кнопку во время прокрутки */
    #ny-snowman.ny-scrolling,
    #ny-badge.ny-scrolling {
      opacity: 0;
      pointer-events: none;
    }

    #ny-toast {
      position: fixed;
      left: 50%;
      top: 42px;
      transform: translateX(-50%) translateY(-12px);
      z-index: 65;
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
      #ny-garland .ny-bulb,
      #ny-snowman,
      #ny-snowman .ny-note,
      #ny-snowman.ny-lambada svg,
      #ny-snowman.ny-breakdance svg { animation: none; }
    }
  
    /* ===== Дискошар: компактный, в правом верхнем углу ===== */
    #discoBall { display: none !important; }
    #discoBall.ny-disco-on {
      display: block !important;
      position: fixed !important;
      top: 64px !important;
      right: 16px !important;
      left: auto !important;
      bottom: auto !important;
      width: 62px !important;
      height: 62px !important;
      z-index: 45 !important;
      pointer-events: none !important;
      transform: none !important;
      margin: 0 !important;
    }
    #discoBall .disco-ball-inner {
      width: 100% !important;
      height: 100% !important;
      border-radius: 50% !important;
      background: radial-gradient(circle at 30% 30%, #ffffff, #b3e5fc 40%, #0288d1 90%) !important;
      box-shadow: 0 0 22px 5px rgba(129,212,250,.65) !important;
      animation: ny-disco-spin 6s linear infinite !important;
    }
    #discoBall .disco-rays {
      position: absolute !important;
      inset: -22px !important;
      background: conic-gradient(
        from 0deg,
        rgba(255,255,255,0) 0deg,
        rgba(255,255,255,.35) 10deg,
        rgba(255,255,255,0) 20deg,
        rgba(255,255,255,0) 90deg,
        rgba(255,255,255,.35) 100deg,
        rgba(255,255,255,0) 110deg,
        rgba(255,255,255,0) 180deg,
        rgba(255,255,255,.35) 190deg,
        rgba(255,255,255,0) 200deg,
        rgba(255,255,255,0) 270deg,
        rgba(255,255,255,.35) 280deg,
        rgba(255,255,255,0) 290deg
      ) !important;
      animation: ny-disco-spin 12s linear infinite reverse !important;
      opacity: .65 !important;
      pointer-events: none !important;
      border-radius: 50% !important;
    }
    @keyframes ny-disco-spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
    #controlPanel.dancing { animation: none !important; }
    #controlPanel { animation: none !important; }
    #logoImage.record-spin { animation: none !important; }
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

  // ---------- Snow canvas (оптимизировано) ----------
  var canvas = null;
  var ctx = null;
  var flakes = [];
  var rafId = null;
  var lastDraw = 0;

  function resizeCanvas() {
    if (!canvas) return;
    var dpr = Math.min(1.5, window.devicePixelRatio || 1); // ограничиваем DPR для производительности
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
    var count = Math.max(30, Math.min(70, Math.floor(w / 14)));
    for (var i = 0; i < count; i++) {
      flakes.push({
        x: Math.random() * w,
        y: Math.random() * h,
        r: 0.8 + Math.random() * 2.2,
        vy: 0.4 + Math.random() * 1.1,
        vx: -0.35 + Math.random() * 0.7,
        sway: Math.random() * Math.PI * 2,
        swaySpeed: 0.01 + Math.random() * 0.02,
        opacity: 0.35 + Math.random() * 0.55
      });
    }
  }

  function drawSnow(now) {
    rafId = requestAnimationFrame(drawSnow);
    if (now - lastDraw < 33) return; // ~30 fps — снижает нагрузку
    var dt = Math.min(64, now - lastDraw || 16);
    lastDraw = now;

    var w = window.innerWidth;
    var h = window.innerHeight;
    ctx.clearRect(0, 0, w, h);

    for (var i = 0; i < flakes.length; i++) {
      var f = flakes[i];
      f.sway += f.swaySpeed * dt * 0.06;
      f.x += (f.vx + Math.sin(f.sway) * 0.35) * dt * 0.06;
      f.y += f.vy * dt * 0.06;

      if (f.y > h + 6) { f.y = -6; f.x = Math.random() * w; }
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
  }

  function ensureCanvas() {
    if (canvas) return;
    canvas = document.createElement('canvas');
    canvas.id = 'ny-snow-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.appendChild(canvas);
    ctx = canvas.getContext('2d', { alpha: true });
    resizeCanvas();
    createFlakes();
  }

  function startSnow() {
    if (!enabled) return;
    ensureCanvas();
    if (!rafId) {
      lastDraw = 0;
      rafId = requestAnimationFrame(drawSnow);
    }
  }

  function stopSnow() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    if (ctx && canvas) ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
  }

  // ---------- Snowman audio ----------
  var snowAudio = null;

  function ensureSnowAudio() {
    if (snowAudio) return snowAudio;
    snowAudio = document.createElement('audio');
    snowAudio.id = 'ny-snow-audio';
    snowAudio.preload = 'auto';
    snowAudio.style.display = 'none';
    document.body.appendChild(snowAudio);

    snowAudio.addEventListener('ended', stopDance);
    snowAudio.addEventListener('pause', stopDance);
    snowAudio.addEventListener('error', function () {
      showToast('Не удалось загрузить песню снеговика');
      stopDance();
    });
    return snowAudio;
  }

  function getNextDanceStyle() {
    var v = parseInt(localStorage.getItem(DANCE_KEY) || '0', 10);
    if (isNaN(v)) v = 0;
    var s = (v % 2 === 0) ? 'lambada' : 'breakdance';
    try { localStorage.setItem(DANCE_KEY, String(v + 1)); } catch (e) {}
    return s;
  }

  function startDance(s) {
    var btn = document.getElementById('ny-snowman');
    if (!btn) return;
    btn.classList.add('ny-dancing');
    btn.classList.remove('ny-lambada', 'ny-breakdance');
    btn.classList.add(s === 'lambada' ? 'ny-lambada' : 'ny-breakdance');
    var note = btn.querySelector('.ny-note');
    if (note) note.textContent = '🎶';
    btn.dataset.dance = s;
  }

  function stopDance() {
    var btn = document.getElementById('ny-snowman');
    if (!btn) return;
    btn.classList.remove('ny-dancing', 'ny-lambada', 'ny-breakdance');
    var note = btn.querySelector('.ny-note');
    if (note) note.textContent = '🎵';
    delete btn.dataset.dance;
  }

  function stopSnowmanSong() {
    if (snowAudio && !snowAudio.paused) snowAudio.pause();
    stopDance();
  }

  function toggleSnowmanSong() {
    ensureSnowAudio();
    if (snowAudio && !snowAudio.paused && !snowAudio.ended) {
      snowAudio.pause(); stopDance(); return;
    }
    var bg = document.getElementById('bgMusic');
    if (bg && !bg.paused) bg.pause();

    var s = getNextDanceStyle();
    if (!snowAudio.src) snowAudio.src = SNOW_AUDIO_SRC;
    snowAudio.currentTime = 0;

    var p = snowAudio.play();
    if (p && p.then) {
      p.then(function () { startDance(s); }).catch(function () {
        showToast('Не удалось запустить песню снеговика');
      });
    } else { startDance(s); }
  }

  function bindBackgroundMusic() {
    var bg = document.getElementById('bgMusic');
    if (!bg) return;
    bg.addEventListener('play', stopSnowmanSong);
  }

  // ---------- Snowman button ----------
  function buildSnowman() {
    if (document.getElementById('ny-snowman')) return;
    var btn = document.createElement('button');
    btn.id = 'ny-snowman';
    btn.type = 'button';
    btn.title = 'Снеговик: нажми — включи/выключи песню и танец';
    btn.setAttribute('aria-label', 'Снеговик — включить или выключить песню и танец');
    btn.innerHTML = `
      <span class="ny-note">🎵</span>
      <svg viewBox="0 0 100 115" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <ellipse cx="50" cy="108" rx="30" ry="6" fill="rgba(0,0,0,0.18)"/>
        <circle cx="50" cy="86" r="22" fill="#ffffff" stroke="#cfe3f5" stroke-width="2"/>
        <circle cx="50" cy="59" r="17" fill="#ffffff" stroke="#cfe3f5" stroke-width="2"/>
        <circle cx="50" cy="34" r="13" fill="#ffffff" stroke="#cfe3f5" stroke-width="2"/>
        <path d="M35 24 L65 24 L61 7 L39 7 Z" fill="#37474f"/>
        <rect x="33" y="22" width="34" height="5" rx="2.5" fill="#455a64"/>
        <circle cx="45" cy="32" r="2" fill="#1f2937"/>
        <circle cx="55" cy="32" r="2" fill="#1f2937"/>
        <polygon points="50,36 63,39 50,42" fill="#f97316"/>
        <path d="M44 43 Q50 47 56 43" fill="none" stroke="#1f2937" stroke-width="1.5" stroke-linecap="round"/>
        <path d="M36 46 Q50 52 64 46 L64 51 Q50 57 36 51 Z" fill="#e53935"/>
        <path d="M62 49 L68 62 L63 64 L58 52 Z" fill="#c62828"/>
        <circle cx="50" cy="59" r="2.2" fill="#37474f"/>
        <circle cx="50" cy="68" r="2.2" fill="#37474f"/>
        <circle cx="50" cy="82" r="2.2" fill="#37474f"/>
        <circle cx="50" cy="92" r="2.2" fill="#37474f"/>
        <path d="M31 58 L16 49 M20 51 L15 46 M20 51 L24 45" fill="none" stroke="#6d4c41" stroke-width="2.5" stroke-linecap="round"/>
        <path d="M69 58 L84 49 M80 51 L85 46 M80 51 L76 45" fill="none" stroke="#6d4c41" stroke-width="2.5" stroke-linecap="round"/>
        <text x="72" y="22" font-size="10" fill="#90caf9">❄</text>
        <text x="18" y="86" font-size="9" fill="#90caf9">❄</text>
      </svg>
    `;

    btn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      btn.classList.remove('ny-clicked');
      void btn.offsetWidth;
      btn.classList.add('ny-clicked');
      setTimeout(function () { btn.classList.remove('ny-clicked'); }, 500);
      toggleSnowmanSong();
    });

    document.body.appendChild(btn);
  }

  // ---------- Badge ----------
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

  // ---------- Toast ----------
  function showToast(msg) {
    var t = document.createElement('div');
    t.id = 'ny-toast';
    t.textContent = msg;
    document.body.appendChild(t);
    requestAnimationFrame(function () { t.classList.add('show'); });
    setTimeout(function () {
      t.classList.remove('show');
      setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 500);
    }, 3200);
  }

  function showGreeting() {
    var now = new Date();
    var m = now.getMonth();
    var d = now.getDate();
    var _nySeasonGate = (m === 11 && d >= 20) || (m === 0 && d <= 14);
    if (!_nySeasonGate) return;

    if (sessionStorage.getItem('ny_greeted')) return;
    sessionStorage.setItem('ny_greeted', '1');
    showToast(_nyGreetingText());
  }

  // ---------- Скрытие кнопок во время прокрутки ----------
  function bindScrollHide() {
    var timer = null;
    window.addEventListener('scroll', function () {
      var ns = document.getElementById('ny-snowman');
      var nb = document.getElementById('ny-badge');
      if (ns) ns.classList.add('ny-scrolling');
      if (nb) nb.classList.add('ny-scrolling');
      clearTimeout(timer);
      timer = setTimeout(function () {
        if (ns) ns.classList.remove('ny-scrolling');
        if (nb) nb.classList.remove('ny-scrolling');
      }, 700);
    }, { passive: true });
  }

  // ---------- Init ----------
  function bindDiscoMusic() {
    var bg = document.getElementById('bgMusic');
    var db = document.getElementById('discoBall');
    if (!bg || !db) return;
    bg.addEventListener('play', function () { db.classList.add('ny-disco-on'); });
    bg.addEventListener('pause', function () { db.classList.remove('ny-disco-on'); });
    bg.addEventListener('ended', function () { db.classList.remove('ny-disco-on'); });
  }
  function init() {
    if (!document.body) return;
    buildGarland();
    buildSnowman();
    buildBadge();
    if (enabled) startSnow();
    showGreeting();
    bindBackgroundMusic(); bindDiscoMusic();
    bindScrollHide();

    window.addEventListener('resize', function () {
      if (!canvas) return;
      resizeCanvas();
      createFlakes();
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { stopSnow(); stopSnowmanSong(); }
      else if (enabled) startSnow();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
