const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const root = __dirname;
const docs = path.join(root, 'docs');
const indexFile = path.join(docs, 'index.html');
const geoCoords = path.join(docs, 'geo-coords.js');
const geofence = path.join(docs, 'geofence.js');

function checkFiles() {
  if (!fs.existsSync(geoCoords)) { console.error('Нет docs/geo-coords.js'); process.exit(1); }
  if (!fs.existsSync(geofence))   { console.error('Нет docs/geofence.js');   process.exit(1); }
  console.log('OK: geo-coords.js и geofence.js на месте');
}

function patchIndex() {
  let html = fs.readFileSync(indexFile, 'utf8');
  const hasGeo = html.indexOf('geo-coords.js') !== -1;
  const hasFence = html.indexOf('geofence.js') !== -1;
  let insert = '';
  if (!hasGeo)   insert += '<script src="geo-coords.js"></script>\n';
  if (!hasFence) insert += '<script src="geofence.js"></script>\n';
  if (!insert) {
    console.log('Уже подключено — index.html не меняем');
    return;
  }
  if (html.indexOf('</body>') !== -1) {
    html = html.replace('</body>', insert + '</body>');
  } else {
    html += '\n' + insert;
  }
  fs.writeFileSync(indexFile, html, 'utf8');
  console.log('OK: подключения добавлены в docs/index.html');
}

function git(args) {
  try {
    return execSync('git ' + args, { cwd: root, stdio: 'pipe' }).toString();
  } catch (e) {
    return (e.stdout || '').toString() + (e.stderr || '').toString();
  }
}

function commit() {
  const status = git('status --porcelain');
  if (!status.trim()) {
    console.log('Нет изменений для коммита');
    return;
  }
  git('add docs/index.html docs/geo-coords.js docs/geofence.js apply-geo.js');
  const res = git('commit -m "Connect geo-coords.js and geofence.js in index.html"');
  console.log(res.trim() || 'OK: коммит создан');
}

function showPushHint() {
  console.log('Следующий шаг:');
  console.log('1) Создайте токен: https://github.com/settings/tokens (галочки repo и workflow)');
  console.log('2) Выполните, заменив TOKEN:');
  console.log('   git remote set-url origin https://GarionLexa:TOKEN@github.com/GarionLexa/Lenta.git');
  console.log('   git push origin main');
  console.log('3) После отправки:');
  console.log('   git remote set-url origin https://github.com/GarionLexa/Lenta.git');
  console.log('4) Соберите APK: https://github.com/GarionLexa/Lenta/actions/workflows/android-build.yml');
}

checkFiles();
patchIndex();
commit();
showPushHint();