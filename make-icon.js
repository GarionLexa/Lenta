const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const root = __dirname;
const docsDir = path.join(root, 'docs');
const resDir = path.join(root, 'android', 'app', 'src', 'main', 'res');

// --- Устанавливаем и загружаем рендерер SVG ---
function tryInstallAndLoad(pkg) {
  let installed = false;
  try {
    execSync('npm ls ' + pkg, { cwd: root, stdio: 'pipe' });
    installed = true;
    console.log('OK: ' + pkg + ' уже установлен');
  } catch (e) {
    console.log('Устанавливаю ' + pkg + '...');
    try {
      execSync('npm install ' + pkg + ' --save-dev --no-audit --no-fund', { cwd: root, stdio: 'inherit' });
      installed = true;
    } catch (e2) {
      console.log('Не удалось установить ' + pkg);
      return null;
    }
  }
  if (!installed) return null;
  try {
    return require(pkg);
  } catch (e) {
    console.log(pkg + ' не загружается: ' + e.message);
    return null;
  }
}

let renderSvg = null;
let rendererName = null;

const resvgMod = tryInstallAndLoad('@resvg/resvg-js');
if (resvgMod && resvgMod.Resvg) {
  const { Resvg } = resvgMod;
  renderSvg = (svgString, width) => {
    const resvg = new Resvg(svgString, { fitTo: { mode: 'width', value: width } });
    return resvg.render().asPng();
  };
  rendererName = '@resvg/resvg-js';
}

if (!renderSvg) {
  const sharpMod = tryInstallAndLoad('sharp');
  if (sharpMod) {
    renderSvg = async (svgString, width) => {
      return sharpMod(Buffer.from(svgString), { density: 400 }).resize(width, width).png().toBuffer();
    };
    rendererName = 'sharp';
  }
}

if (!renderSvg) {
  console.error('Не удалось установить ни @resvg/resvg-js, ни sharp.');
  console.error('Вручную: npm install @resvg/resvg-js --save-dev');
  process.exit(1);
}
console.log('Рендерер: ' + rendererName);

// --- SVG подсолнуха ---
function buildFullSvg(opts) {
  const scale = opts.scale || 1.0;
  const withBg = opts.withBg;

  const petals = [];
  for (let i = 0; i < 16; i++) petals.push('<use href="#petal" transform="rotate(' + (i * 22.5).toFixed(1) + ')"/>');

  const seeds = [];
  const N = 70, R = 78;
  const phi = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < N; i++) {
    const r = Math.sqrt(i / N) * R;
    const th = i * phi;
    seeds.push('<circle cx="' + (Math.cos(th) * r).toFixed(1) + '" cy="' + (Math.sin(th) * r).toFixed(1) + '" r="2.6"/>');
  }

  const bg = withBg ? '<rect width="512" height="512" fill="url(#bgGrad)"/>' : '';

  return '<?xml version="1.0" encoding="UTF-8"?>\n' +
'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">\n' +
'  <defs>\n' +
'    <radialGradient id="bgGrad" cx="50%" cy="42%" r="75%">\n' +
'      <stop offset="0%" stop-color="#0A5FA8"/>\n' +
'      <stop offset="55%" stop-color="#004182"/>\n' +
'      <stop offset="100%" stop-color="#001E44"/>\n' +
'    </radialGradient>\n' +
'    <radialGradient id="glowGrad" cx="50%" cy="50%" r="50%">\n' +
'      <stop offset="0%" stop-color="#FFE066" stop-opacity="0.55"/>\n' +
'      <stop offset="45%" stop-color="#FDCB05" stop-opacity="0.22"/>\n' +
'      <stop offset="100%" stop-color="#FDCB05" stop-opacity="0"/>\n' +
'    </radialGradient>\n' +
'    <linearGradient id="petalGrad" x1="50%" y1="0%" x2="50%" y2="100%">\n' +
'      <stop offset="0%" stop-color="#FFF08A"/>\n' +
'      <stop offset="45%" stop-color="#FDCB05"/>\n' +
'      <stop offset="100%" stop-color="#B27700"/>\n' +
'    </linearGradient>\n' +
'    <radialGradient id="centerGrad" cx="40%" cy="35%" r="65%">\n' +
'      <stop offset="0%" stop-color="#7A4520"/>\n' +
'      <stop offset="55%" stop-color="#3D1E08"/>\n' +
'      <stop offset="100%" stop-color="#1A0A00"/>\n' +
'    </radialGradient>\n' +
'    <radialGradient id="centerShine" cx="35%" cy="30%" r="45%">\n' +
'      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.30"/>\n' +
'      <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0"/>\n' +
'    </radialGradient>\n' +
'    <path id="petal" d="M 0 -88 C -32 -140, -34 -210, 0 -246 C 34 -210, 32 -140, 0 -88 Z"/>\n' +
'  </defs>\n' +
'  ' + bg + '\n' +
'  <g transform="translate(256,256) scale(' + scale + ') translate(-256,-256)">\n' +
'    <circle cx="256" cy="256" r="235" fill="url(#glowGrad)"/>\n' +
'    <g transform="translate(256,256)">\n' +
'      <circle cx="0" cy="8" r="230" fill="#000" opacity="0.18"/>\n' +
'      <g fill="url(#petalGrad)">\n        ' + petals.join('\n        ') + '\n      </g>\n' +
'      <circle cx="0" cy="0" r="98" fill="url(#centerGrad)" stroke="#1A0A00" stroke-width="3"/>\n' +
'      <g fill="#0F0500" opacity="0.85">\n        ' + seeds.join('\n        ') + '\n      </g>\n' +
'      <circle cx="0" cy="0" r="98" fill="url(#centerShine)"/>\n' +
'    </g>\n' +
'  </g>\n' +
'</svg>';
}

// --- Генерация ---
const svgWithBg = buildFullSvg({ withBg: true, scale: 1.0 });
const svgForeground = buildFullSvg({ withBg: false, scale: 0.60 });

fs.writeFileSync(path.join(docsDir, 'icon.svg'), svgWithBg, 'utf8');
console.log('OK: docs/icon.svg');

async function renderAndWrite(svgString, width, outPath) {
  const result = renderSvg(svgString, width);
  const buf = (result && typeof result.then === 'function') ? await result : result;
  fs.writeFileSync(outPath, buf);
}

(async () => {
  await renderAndWrite(svgWithBg, 512, path.join(docsDir, 'icon.png'));
  console.log('OK: docs/icon.png 512x512');

  const densities = [
    { n: 'mdpi',    s: 48,  fg: 108 },
    { n: 'hdpi',    s: 72,  fg: 162 },
    { n: 'xhdpi',   s: 96,  fg: 216 },
    { n: 'xxhdpi',  s: 144, fg: 324 },
    { n: 'xxxhdpi', s: 192, fg: 432 }
  ];
  for (const d of densities) {
    const folder = path.join(resDir, 'mipmap-' + d.n);
    if (!fs.existsSync(folder)) fs.mkdirSync(folder, { recursive: true });
    await renderAndWrite(svgWithBg, d.s, path.join(folder, 'ic_launcher.png'));
    await renderAndWrite(svgWithBg, d.s, path.join(folder, 'ic_launcher_round.png'));
    await renderAndWrite(svgForeground, d.fg, path.join(folder, 'ic_launcher_foreground.png'));
    console.log('OK: mipmap-' + d.n);
  }

  const bgXml = path.join(resDir, 'values', 'ic_launcher_background.xml');
  if (fs.existsSync(bgXml)) {
    let xml = fs.readFileSync(bgXml, 'utf8');
    xml = xml.replace(/(<color name="ic_launcher_background">)[^<]*(<\/color>)/, '$1#004182$2');
    fs.writeFileSync(bgXml, xml, 'utf8');
    console.log('OK: ic_launcher_background.xml -> #004182');
  }

  function git(args) {
    try { return execSync('git ' + args, { cwd: root, stdio: 'pipe' }).toString(); }
    catch (e) { return (e.stdout || '').toString() + (e.stderr || '').toString(); }
  }
  git('add docs/icon.svg docs/icon.png android/app/src/main/res package.json package-lock.json make-icon.js');
  const res = git('commit -m "New sunflower icon"');
  console.log(res.trim() || 'коммит не создан');

  console.log('\nДальше:');
  console.log('1) Токен: https://github.com/settings/tokens -> Generate new token (classic), галочки repo и workflow');
  console.log('2) push.bat с одной строкой:');
  console.log('   git push https://GarionLexa:ТОКЕН@github.com/GarionLexa/Lenta.git main');
  console.log('3) Удалите токен и push.bat');
  console.log('4) Сборка APK: https://github.com/GarionLexa/Lenta/actions/workflows/android-build.yml -> Run workflow');
})();