const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const root = __dirname;
const docsDir = path.join(root, 'docs');
const winterFile = path.join(docsDir, 'winter.js');
const indexFile = path.join(docsDir, 'index.html');
const swFile = path.join(docsDir, 'sw.js');

const winterCode = `(function () {
  'use strict';

  var style = document.createElement('style');
  style.id = 'winter-styles';
  style.textContent =
    '#discoBall, #discoBall * { display: none !important; visibility: hidden !important; opacity: 0 !important; }' +
    '#winter-icicles { position: fixed; top: 0; left: 0; right: 0; height: 48px; z-index: 46; pointer-events: none; overflow: hidden; }' +
    '#winter-icicles .icicle { position: absolute; top: 0; width: 12px; height: 100%; background: linear-gradient(to bottom, rgba(200,235,255,.95) 0%, rgba(180,220,255,.7) 55%, rgba(180,220,255,0) 100%); clip-path: polygon(50% 100%, 0 0, 100% 0); filter: drop-shadow(0 2px 4px rgba(80,150,220,.4)); animation: icicleShine 3s ease-in-out infinite; }' +
    '@keyframes icicleShine { 0%, 100% { opacity: .85; } 50% { opacity: 1; } }' +
    '#winter-frost { position: fixed; inset: 0; z-index: 37; pointer-events: none; overflow: hidden; }' +
    '#winter-frost .frost-corner { position: absolute; width: 180px; height: 180px; opacity: .55; background-image: radial-gradient(circle at center, rgba(255,255,255,.9) 1px, transparent 1.5px), radial-gradient(circle at center, rgba(200,235,255,.7) 0.7px, transparent 1.2px); background-size: 22px 22px, 14px 14px; background-position: 0 0, 7px 7px; -webkit-mask-image: radial-gradient(circle at 0 0, #000 0%, transparent 70%); mask-image: radial-gradient(circle at 0 0, #000 0%, transparent 70%); }' +
    '#winter-frost .frost-tl { top: 0; left: 0; }' +
    '#winter-frost .frost-tr { top: 0; right: 0; transform: scaleX(-1); }' +
    '#winter-frost .frost-bl { bottom: 0; left: 0; transform: scaleY(-1); }' +
    '#winter-frost .frost-br { bottom: 0; right: 0; transform: scale(-1,-1); }' +
    '#winter-stars { position: fixed; inset: 0; z-index: 41; pointer-events: none; overflow: hidden; }' +
    '#winter-stars .wstar { position: absolute; width: 3px; height: 3px; border-radius: 50%; background: #fff; box-shadow: 0 0 6px 1px rgba(200,235,255,.9); animation: starTwinkle 3.5s ease-in-out infinite; }' +
    '@keyframes starTwinkle { 0%, 100% { opacity: .15; transform: scale(.7); } 50% { opacity: .95; transform: scale(1.15); } }' +
    '#ny-snowman.ny-breathing::after { content: ""; position: absolute; top: 8px; right: 4px; width: 14px; height: 14px; border-radius: 50%; background: radial-gradient(circle, rgba(255,255,255,.7), transparent 70%); animation: snowmanBreath 3.5s ease-in-out infinite; pointer-events: none; }' +
    '@keyframes snowmanBreath { 0%, 100% { opacity: .2; transform: translate(0, 0) scale(.7); } 50% { opacity: .85; transform: translate(8px, -6px) scale(1.3); } }' +
    '@media (prefers-reduced-motion: reduce) { #winter-icicles .icicle, #winter-stars .wstar, #ny-snowman.ny-breathing::after { animation: none; } }';
  document.head.appendChild(style);

  function suppressDiscoBall() {
    var el = document.getElementById('discoBall');
    if (!el) return;
    el.classList.remove('dropped');
    el.style.display = 'none';
  }

  function startDiscoWatch() {
    suppressDiscoBall();
    if (!document.body) return;
    var obs = new MutationObserver(function () {
      var el = document.getElementById('discoBall');
      if (el && (el.classList.contains('dropped') || el.style.display !== 'none')) {
        el.classList.remove('dropped');
        el.style.display = 'none';
      }
    });
    obs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] });
  }

  function buildIcicles() {
    if (document.getElementById('winter-icicles')) return;
    var wrap = document.createElement('div');
    wrap.id = 'winter-icicles';
    wrap.setAttribute('aria-hidden', 'true');
    var count = Math.max(10, Math.min(24, Math.floor(window.innerWidth / 34)));
    for (var i = 0; i < count; i++) {
      var ic = document.createElement('div');
      ic.className = 'icicle';
      ic.style.left = ((i + 0.5) * (100 / count)) + '%';
      ic.style.height = (14 + Math.random() * 26) + 'px';
      ic.style.width = (8 + Math.random() * 8) + 'px';
      ic.style.animationDelay = (Math.random() * 3) + 's';
      wrap.appendChild(ic);
    }
    document.body.appendChild(wrap);
  }

  function buildFrost() {
    if (document.getElementById('winter-frost')) return;
    var wrap = document.createElement('div');
    wrap.id = 'winter-frost';
    wrap.setAttribute('aria-hidden', 'true');
    wrap.innerHTML =
      '<div class="frost-corner frost-tl"></div>' +
      '<div class="frost-corner frost-tr"></div>' +
      '<div class="frost-corner frost-bl"></div>' +
      '<div class="frost-corner frost-br"></div>';
    document.body.appendChild(wrap);
  }

  function buildStars() {
    if (document.getElementById('winter-stars')) return;
    var wrap = document.createElement('div');
    wrap.id = 'winter-stars';
    wrap.setAttribute('aria-hidden', 'true');
    for (var i = 0; i < 22; i++) {
      var s = document.createElement('div');
      s.className = 'wstar';
      s.style.left = (Math.random() * 100) + '%';
      s.style.top = (Math.random() * 100) + '%';
      s.style.animationDelay = (Math.random() * 3.5) + 's';
      s.style.animationDuration = (2.5 + Math.random() * 2.5) + 's';
      wrap.appendChild(s);
    }
    document.body.appendChild(wrap);
  }

  function enableSnowmanBreath() {
    var sm = document.getElementById('ny-snowman');
    if (sm) sm.classList.add('ny-breathing');
  }

  function init() {
    if (!document.body) return;
    startDiscoWatch();
    buildIcicles();
    buildFrost();
    buildStars();
    setTimeout(enableSnowmanBreath, 800);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else { init(); }
})();
`;

if (!fs.existsSync(indexFile)) { console.error('Нет', indexFile); process.exit(1); }

fs.writeFileSync(winterFile, winterCode, 'utf8');
console.log('OK: docs/winter.js создан (' + winterCode.length + ' байт)');

// Синтаксическая проверка
try {
  execSync('node --check docs/winter.js', { cwd: root, stdio: 'pipe' });
  console.log('OK: winter.js синтаксически корректен');
} catch (e) {
  console.error('Ошибка синтаксиса в winter.js:', (e.stderr || '').toString());
  fs.unlinkSync(winterFile);
  process.exit(1);
}

let html = fs.readFileSync(indexFile, 'utf8');
if (html.indexOf('winter.js') === -1) {
  if (html.indexOf('</body>') === -1) { console.error('В index.html нет </body>'); process.exit(1); }
  html = html.replace('</body>', '<script src="winter.js"></script>\n</body>');
  fs.writeFileSync(indexFile, html, 'utf8');
  console.log('OK: winter.js подключён в index.html');
} else {
  console.log('ℹ winter.js уже подключён');
}

if (fs.existsSync(swFile)) {
  let sw = fs.readFileSync(swFile, 'utf8');
  sw = sw.replace(/(CACHE_NAME\s*[:=]\s*['"])[^'"]+(['"])/, '$1lenta-winter-v18$2');
  if (sw.indexOf('winter.js') === -1 && /addAll\s*\(\s*\[/.test(sw)) {
    sw = sw.replace(/(addAll\s*\(\s*\[)/, "$1\n    './winter.js',");
    console.log('OK: winter.js добавлен в кэш sw.js');
  } else if (sw.indexOf('winter.js') !== -1) {
    console.log('ℹ winter.js уже в кэше sw.js');
  } else {
    console.log('ℹ sw.js: список addAll не найден, версия кэша поднята до v18');
  }
  fs.writeFileSync(swFile, sw, 'utf8');
}

function git(args) {
  try { return execSync('git ' + args, { cwd: root, stdio: 'pipe' }).toString(); }
  catch (e) { return (e.stdout || '').toString() + (e.stderr || '').toString(); }
}
git('add docs/winter.js docs/index.html docs/sw.js make-winter.js');
const res = git('commit -m "Add winter animations and hide disco ball"');
console.log(res.trim() || 'коммит не создан');

console.log('\nДальше:');
console.log('1) Если ещё не запускали fix-all.js — запустите: node fix-all.js');
console.log('2) push.bat: git push https://GarionLexa:ТОКЕН@github.com/GarionLexa/Lenta.git main');
console.log('3) GitHub Actions -> Build Android APK -> Run workflow');
console.log('4) Удалите старое приложение с телефона и установите новое из Artifacts');