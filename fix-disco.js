const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const root = __dirname;
const file = path.join(root, 'docs', 'newyear.js');

let s = fs.readFileSync(file, 'utf8');

// --- 1. Найти template literal style.textContent = `...` ---
const startMarker = 'style.textContent = `';
const startIdx = s.indexOf(startMarker);
if (startIdx === -1) { console.error('Не найден style.textContent = `'); process.exit(1); }
const contentStart = startIdx + startMarker.length;
const endMarker = '`;';
const endIdx = s.indexOf(endMarker, contentStart);
if (endIdx === -1) { console.error('Не найден закрывающий `;'); process.exit(1); }

let css = s.slice(contentStart, endIdx);

// --- 2. Удалить старые правила дискошара ---
const lines = css.split('\n');
const filtered = lines.filter(line => {
  const t = line.trim();
  if (!t) return true;
  if (/^#discoBall\b/.test(t)) return false;
  if (/^#discoBall\./.test(t)) return false;
  if (/^\.disco-ball\b/.test(t)) return false;
  if (/^\.disco-rays\b/.test(t)) return false;
  if (/^@keyframes\s+ny-disco-spin/.test(t)) return false;
  if (/^@keyframes\s+discoSpin/.test(t)) return false;
  return true;
});
css = filtered.join('\n');

// --- 3. Добавить компактные правила дискошара ---
const discoCss = `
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

css = css + discoCss;

s = s.slice(0, contentStart) + css + s.slice(endIdx);

// --- 4. Проверить bindDiscoMusic ---
if (s.indexOf('function bindDiscoMusic') === -1) {
  const func = `function bindDiscoMusic() {
    var bg = document.getElementById('bgMusic');
    var db = document.getElementById('discoBall');
    if (!bg || !db) return;
    bg.addEventListener('play', function () { db.classList.add('ny-disco-on'); });
    bg.addEventListener('pause', function () { db.classList.remove('ny-disco-on'); });
    bg.addEventListener('ended', function () { db.classList.remove('ny-disco-on'); });
  }

  `;
  s = s.replace('function init() {', func + 'function init() {');
  console.log('OK: функция bindDiscoMusic добавлена');
} else {
  console.log('OK: функция bindDiscoMusic уже есть');
}

// --- 5. Проверить вызов в init() ---
if (s.indexOf('bindDiscoMusic();') === -1) {
  s = s.replace('bindBackgroundMusic();', 'bindBackgroundMusic(); bindDiscoMusic();');
  console.log('OK: вызов bindDiscoMusic() добавлен');
} else {
  console.log('OK: вызов bindDiscoMusic() уже есть');
}

fs.writeFileSync(file, s, 'utf8');

// --- 6. Проверка синтаксиса ---
try {
  execSync('node --check docs/newyear.js', { cwd: root, stdio: 'pipe' });
  console.log('OK: newyear.js синтаксически корректен');
} catch (e) {
  console.error('Ошибка синтаксиса newyear.js:', (e.stderr || '').toString());
  process.exit(1);
}

// --- 7. SW кэш ---
const swFile = path.join(root, 'docs', 'sw.js');
if (fs.existsSync(swFile)) {
  let sw = fs.readFileSync(swFile, 'utf8');
  sw = sw.replace(/(CACHE_NAME\s*[:=]\s*['"])[^'"]+(['"])/, '$1lenta-disco-v20$2');
  fs.writeFileSync(swFile, sw, 'utf8');
  console.log('OK: sw.js -> lenta-disco-v20');
}

// --- 8. Коммит ---
function git(args) {
  try { return execSync('git ' + args, { cwd: root, stdio: 'pipe' }).toString(); }
  catch (e) { return (e.stdout || '').toString() + (e.stderr || '').toString(); }
}
git('add docs/newyear.js docs/sw.js fix-disco.js');
const res = git('commit -m "Fix disco ball CSS (compact, top-right)"');
console.log(res.trim() || 'коммит не создан');

console.log('\nДальше:');
console.log('1) push.bat: git push https://GarionLexa:ТОКЕН@github.com/GarionLexa/Lenta.git main');
console.log('2) Actions -> Build Android APK -> Run workflow');
console.log('3) Удалите старое приложение с телефона, установите новое');