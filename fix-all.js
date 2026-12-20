const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const root = __dirname;
const APP_NAME = 'ЛЕНТА Логистика';

console.log('=== 1. APP NAME ===');
const resDir = path.join(root, 'android', 'app', 'src', 'main', 'res');
const stringsFile = path.join(resDir, 'values', 'strings.xml');
if (!fs.existsSync(stringsFile)) { console.error('Нет', stringsFile); process.exit(1); }

let xml = fs.readFileSync(stringsFile, 'utf8');
const appMatch = xml.match(/name="app_name"[^>]*>([^<]*)</);
const titleMatch = xml.match(/name="title_activity_main"[^>]*>([^<]*)</);
console.log('Current app_name:', appMatch ? appMatch[1] : '(not found)');
console.log('Current title_activity_main:', titleMatch ? titleMatch[1] : '(not found)');

let before = xml;
xml = xml.replace(/(<string[^>]*name="app_name"[^>]*>)[\s\S]*?(<\/string>)/, (m, p1, p2) => p1 + APP_NAME + p2);
xml = xml.replace(/(<string[^>]*name="title_activity_main"[^>]*>)[\s\S]*?(<\/string>)/, (m, p1, p2) => p1 + APP_NAME + p2);
if (xml !== before) { fs.writeFileSync(stringsFile, xml, 'utf8'); console.log('✓ strings.xml updated -> ' + APP_NAME); }
else console.log('ℹ strings.xml: уже правильно');

console.log('\n=== 2. ICON RESTORE ===');
try {
  execSync('git checkout 932774a^ -- docs/icon.png', { cwd: root, stdio: 'pipe' });
  const stats = fs.statSync(path.join(root, 'docs', 'icon.png'));
  console.log('✓ docs/icon.png восстановлен (размер:', stats.size, 'байт)');
} catch (e) { console.error('✗ Не удалось восстановить:', e.message); process.exit(1); }

console.log('\n=== 3. MIPMAPS ===');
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

console.log('\n=== 4. NY GREETING (наступающий/с Новым) ===');
const nyFile = path.join(root, 'docs', 'newyear.js');
if (fs.existsSync(nyFile)) {
  let ny = fs.readFileSync(nyFile, 'utf8');

  // Убираем старый date-gate, если был
  ny = ny.replace(/var _nyNow = new Date\(\);[\s\S]*?if \(!_nyDateGate\) return;\s*/, '');

  // Меняем текст приветствия
  ny = ny.replace(/showToast\('🎄 С Новым годом! ❄️'\);/, "showToast(_nyGreetingText());");

  // Добавляем функцию выбора текста + date-gate
  if (ny.indexOf('_nyGreetingText') === -1) {
    const insertBefore = "function showGreeting() {";
    const idx = ny.indexOf(insertBefore);
    if (idx !== -1) {
      const helper =
        "function _nyGreetingText() {\n" +
        "    var now = new Date();\n" +
        "    var m = now.getMonth();\n" +
        "    var d = now.getDate();\n" +
        "    if (m === 11 && d === 31) return '🎄 С наступающим Новым годом! ❄️';\n" +
        "    if (m === 11) return '🎄 С наступающим Новым годом! ❄️';\n" +
        "    return '🎄 С Новым годом! ❄️';\n" +
        "  }\n\n  ";
      ny = ny.slice(0, idx) + helper + ny.slice(idx);
    }
  }

  // Date-gate: только с 20 декабря по 14 января
  if (ny.indexOf('_nySeasonGate') === -1) {
    const marker = "function showGreeting() {";
    const idx = ny.indexOf(marker);
    if (idx !== -1) {
      const guard =
        "function showGreeting() {\n" +
        "    var now = new Date();\n" +
        "    var m = now.getMonth();\n" +
        "    var d = now.getDate();\n" +
        "    var _nySeasonGate = (m === 11 && d >= 20) || (m === 0 && d <= 14);\n" +
        "    if (!_nySeasonGate) return;\n";
      ny = ny.slice(0, idx) + guard + ny.slice(idx + marker.length);
    }
  }

  fs.writeFileSync(nyFile, ny, 'utf8');
  console.log('✓ newyear.js: сезон 20 дек — 14 янв, текст "С наступающим" → "С Новым годом"');
} else {
  console.log('✗ newyear.js не найден');
}

console.log('\n=== 5. COMMIT ===');
function git(args) {
  try { return execSync('git ' + args, { cwd: root, stdio: 'pipe' }).toString(); }
  catch (e) { return (e.stdout || '').toString() + (e.stderr || '').toString(); }
}
git('add android/app/src/main/res docs/icon.png docs/newyear.js fix-all.js');
const res = git('commit -m "Restore icon, fix app name, NY greeting with countdown text"');
console.log(res.trim() || 'коммит не создан');

console.log('\n=== NEXT ===');
console.log('1) push.bat: git push https://GarionLexa:ТОКЕН@github.com/GarionLexa/Lenta.git main');
console.log('2) GitHub Actions -> Build Android APK -> Run workflow');
console.log('3) ПЕРЕД УСТАНОВКОЙ УДАЛИТЕ старое приложение полностью с телефона (Android кэширует название).');
console.log('4) Установите новый APK из Artifacts.');