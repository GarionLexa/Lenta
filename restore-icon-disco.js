const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const root = __dirname;

// ---------- 1. Восстановить оригинальную иконку (самую большую в истории) ----------
function restoreIcon() {
  console.log('=== 1. RESTORE ORIGINAL ICON ===');
  const commits = execSync('git log --format=%H -- docs/icon.png', { cwd: root, stdio: 'pipe' })
    .toString().trim().split(/\r?\n/).filter(Boolean);
  let best = null, bestSize = 0;
  for (const c of commits) {
    try {
      const buf = execSync(`git show ${c}:docs/icon.png`, { cwd: root, stdio: 'pipe', maxBuffer: 20 * 1024 * 1024 });
      if (buf.length > bestSize) { bestSize = buf.length; best = c; }
    } catch (e) {}
  }
  if (!best) { console.error('Не найден icon в истории'); process.exit(1); }
  const buf = execSync(`git show ${best}:docs/icon.png`, { cwd: root, stdio: 'pipe', maxBuffer: 20 * 1024 * 1024 });
  fs.writeFileSync(path.join(root, 'docs', 'icon.png'), buf);
  console.log('OK: docs/icon.png <- коммит ' + best.slice(0, 8) + ' (' + buf.length + ' байт)');
}

// ---------- 2. Пересоздать mipmap-иконки из docs/icon.png ----------
function buildMipmaps() {
  console.log('=== 2. MIPMAPS ===');
  const psScript = [
    'Add-Type -AssemblyName System.Drawing',
    '$root = $PWD.Path',
    '$src = Join-Path $root "docs\\icon.png"',
    'if (-not (Test-Path $src)) { Write-Error "No icon"; exit 1 }',
    '$img = [System.Drawing.Image]::FromFile($src)',
    '$sizes = @(',
    '  @{n="mdpi";    s=48;  fg=108},',
    '  @{n="hdpi";    s=72;  fg=162},',
    '  @{n="xhdpi";   s=96;  fg=216},',
    '  @{n="xxhdpi";  s=144; fg=324},',
    '  @{n="xxxhdpi"; s=192; fg=432}',
    ')',
    'foreach ($x in $sizes) {',
    '  $folder = Join-Path $root "android\\app\\src\\main\\res\\mipmap-$($x.n)"',
    '  if (-not (Test-Path $folder)) { New-Item -ItemType Directory -Path $folder -Force | Out-Null }',
    '  $bmp = New-Object System.Drawing.Bitmap($x.s, $x.s)',
    '  $g = [System.Drawing.Graphics]::FromImage($bmp)',
    '  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic',
    '  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality',
    '  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality',
    '  $g.DrawImage($img, 0, 0, $x.s, $x.s)',
    '  $bmp.Save((Join-Path $folder "ic_launcher.png"), [System.Drawing.Imaging.ImageFormat]::Png)',
    '  $bmp.Save((Join-Path $folder "ic_launcher_round.png"), [System.Drawing.Imaging.ImageFormat]::Png)',
    '  $g.Dispose(); $bmp.Dispose()',
    '  $fgBmp = New-Object System.Drawing.Bitmap($x.fg, $x.fg)',
    '  $gf = [System.Drawing.Graphics]::FromImage($fgBmp)',
    '  $gf.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic',
    '  $gf.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality',
    '  $gf.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality',
    '  $gf.Clear([System.Drawing.Color]::Transparent)',
    '  $inner = [int]($x.fg * 0.72)',
    '  $pad = [int](($x.fg - $inner) / 2)',
    '  $gf.DrawImage($img, $pad, $pad, $inner, $inner)',
    '  $fgBmp.Save((Join-Path $folder "ic_launcher_foreground.png"), [System.Drawing.Imaging.ImageFormat]::Png)',
    '  $gf.Dispose(); $fgBmp.Dispose()',
    '  Write-Host "OK: mipmap-$($x.n)"',
    '}',
    '$img.Dispose()'
  ].join('\n');
  const psPath = path.join(root, 'temp-resize.ps1');
  fs.writeFileSync(psPath, psScript, 'utf8');
  try { execSync(`powershell -NoProfile -ExecutionPolicy Bypass -File "${psPath}"`, { cwd: root, stdio: 'inherit' }); }
  catch (e) { console.error('PowerShell error:', e.message); }
  try { fs.unlinkSync(psPath); } catch (e) {}
}

// ---------- 3. Перезаписать winter.js (убрать подавление дискошара) ----------
function writeWinter() {
  console.log('=== 3. WINTER.JS (без подавления дискошара) ===');
  const winterCode = `(function () {
  'use strict';

  var style = document.createElement('style');
  style.id = 'winter-styles';
  style.textContent =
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
  fs.writeFileSync(path.join(root, 'docs', 'winter.js'), winterCode, 'utf8');
  try { execSync('node --check docs/winter.js', { cwd: root, stdio: 'pipe' }); console.log('OK: winter.js синтаксически корректен'); }
  catch (e) { console.error('Ошибка синтаксиса winter.js:', (e.stderr || '').toString()); process.exit(1); }
}

// ---------- 4. Правка newyear.js: вернуть дискошар, компактный ----------
function patchNewyear() {
  console.log('=== 4. NEWYEAR.JS: ДИСКОШАР =====');
  const file = path.join(root, 'docs', 'newyear.js');
  let s = fs.readFileSync(file, 'utf8');

  const oldBlockRe = /\/\* ===== Отключаем старую "светомузыку" ===== \*\/[\s\S]*?\.disco-ball, \.disco-rays \{ display: none !important; \}/;
  const newBlock = `/* ===== Дискошар — компактный, в правом верхнем углу ===== */
    #discoBall { display: none !important; }
    #discoBall.ny-disco-on { display: block !important; position: fixed !important; top: 64px !important; right: 16px !important; left: auto !important; bottom: auto !important; width: 60px !important; height: 60px !important; z-index: 45 !important; pointer-events: none !important; transform: none !important; }
    #discoBall .disco-ball-inner { width: 100% !important; height: 100% !important; border-radius: 50% !important; background: radial-gradient(circle at 30% 30%, #fff, #b3e5fc 40%, #0288d1 90%) !important; box-shadow: 0 0 20px 4px rgba(129,212,250,.65) !important; animation: ny-disco-spin 6s linear infinite !important; }
    #discoBall .disco-rays { position: absolute !important; inset: -20px !important; background: conic-gradient(from 0deg, rgba(255,255,255,0) 0deg, rgba(255,255,255,.35) 10deg, rgba(255,255,255,0) 20deg, rgba(255,255,255,0) 90deg, rgba(255,255,255,.35) 100deg, rgba(255,255,255,0) 110deg, rgba(255,255,255,0) 180deg, rgba(255,255,255,.35) 190deg, rgba(255,255,255,0) 200deg, rgba(255,255,255,0) 270deg, rgba(255,255,255,.35) 280deg, rgba(255,255,255,0) 290deg) !important; animation: ny-disco-spin 10s linear infinite reverse !important; opacity: .7 !important; pointer-events: none !important; }
    @keyframes ny-disco-spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
    #controlPanel.dancing { animation: none !important; }
    #controlPanel { animation: none !important; }
    #logoImage.record-spin { animation: none !important; }`;

  if (oldBlockRe.test(s)) {
    s = s.replace(oldBlockRe, newBlock);
    console.log('OK: блок дискошара заменён');
  } else {
    console.log('WARN: старый блок дискошара не найден — проверьте newyear.js');
  }

  // вызов bindDiscoMusic
  if (s.indexOf('bindDiscoMusic') === -1) {
    s = s.replace('bindBackgroundMusic();', 'bindBackgroundMusic(); bindDiscoMusic();');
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
    console.log('OK: bindDiscoMusic добавлена');
  } else {
    console.log('ℹ bindDiscoMusic уже есть');
  }

  fs.writeFileSync(file, s, 'utf8');
}

// ---------- 5. Кэш Service Worker ----------
function bumpSw() {
  console.log('=== 5. SW.JS ===');
  const swFile = path.join(root, 'docs', 'sw.js');
  if (!fs.existsSync(swFile)) return;
  let sw = fs.readFileSync(swFile, 'utf8');
  sw = sw.replace(/(CACHE_NAME\s*[:=]\s*['"])[^'"]+(['"])/, '$1lenta-disco-v19$2');
  fs.writeFileSync(swFile, sw, 'utf8');
  console.log('OK: версия кэша -> lenta-disco-v19');
}

// ---------- 6. Git ----------
function git(args) {
  try { return execSync('git ' + args, { cwd: root, stdio: 'pipe' }).toString(); }
  catch (e) { return (e.stdout || '').toString() + (e.stderr || '').toString(); }
}

// run
restoreIcon();
buildMipmaps();
writeWinter();
patchNewyear();
bumpSw();

git('add docs/icon.png android/app/src/main/res docs/winter.js docs/newyear.js docs/sw.js restore-icon-disco.js');
const res = git('commit -m "Restore original icon and compact disco ball"');
console.log('\n=== 6. COMMIT ===');
console.log(res.trim() || 'коммит не создан');

console.log('\nДальше:');
console.log('1) push.bat: git push https://GarionLexa:ТОКЕН@github.com/GarionLexa/Lenta.git main');
console.log('2) GitHub Actions -> Build Android APK -> Run workflow');
console.log('3) Удалите старое приложение с телефона, установите новое');
console.log('4) Проверьте: оригинальный подсолнух, название ЛЕНТА Логистика, дискошар в правом верхнем углу при включении музыки');