const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const root = __dirname;
const capFile = path.join(root, 'capacitor.config.json');
const wfFile = path.join(root, '.github', 'workflows', 'android-build.yml');
const swFile = path.join(root, 'docs', 'sw.js');

// 1. capacitor.config.json — боевые настройки (без server.url)
const cap = {
  appId: "com.garionlexa.lenta",
  appName: "ЛЕНТА",
  webDir: "docs"
};
fs.writeFileSync(capFile, JSON.stringify(cap, null, 2) + '\n', 'utf8');
console.log('OK: capacitor.config.json -> боевые настройки');

// 2. android-build.yml — боевой workflow (без TEST иконки и test2)
const wf = `name: Build Android APK

on:
  push:
    tags:
      - 'v*'
  workflow_dispatch:

permissions:
  contents: write

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: 24
          cache: 'npm'

      - name: Install dependencies
        run: npm install

      - name: Sync Capacitor
        run: npx cap sync android

      - name: Setup Java
        uses: actions/setup-java@v4
        with:
          distribution: 'temurin'
          java-version: '21'

      - name: Setup Maven mirror
        run: |
          mkdir -p ~/.gradle/init.d
          cat > ~/.gradle/init.d/maven-mirror.gradle << 'EOF'
          allprojects {
              repositories {
                  all { ArtifactRepository repo ->
                      if (repo instanceof MavenArtifactRepository) {
                          def url = repo.url.toString()
                          if (url.startsWith('https://repo.maven.apache.org/maven2')) {
                              remove repo
                          }
                      }
                  }
                  maven { url 'https://maven-central.storage-download.googleapis.com/maven2/' }
              }
          }
          EOF

      - name: Decode keystore
        env:
          KEYSTORE_BASE64: \${{ secrets.ANDROID_KEYSTORE_BASE64 }}
        run: |
          echo "\$KEYSTORE_BASE64" | tr -d '[:space:]' | base64 -d > android/app/my-release-key.jks
          ls -l android/app/my-release-key.jks

      - name: Build signed release APK
        env:
          KEYSTORE_PASSWORD: \${{ secrets.ANDROID_KEYSTORE_PASSWORD }}
          KEY_ALIAS: \${{ secrets.ANDROID_KEY_ALIAS }}
          KEY_PASSWORD: \${{ secrets.ANDROID_KEY_PASSWORD }}
        run: |
          KS_PASS="\$(printf '%s' "\$KEYSTORE_PASSWORD" | tr -d '\\r\\n')"
          K_PASS="\$(printf '%s' "\$KEY_PASSWORD" | tr -d '\\r\\n')"
          ALIAS="\$(printf '%s' "\$KEY_ALIAS" | tr -d '\\r\\n')"
          cd android
          chmod +x gradlew
          ./gradlew assembleRelease \\
            -Pandroid.injected.signing.store.file="\$PWD/app/my-release-key.jks" \\
            -Pandroid.injected.signing.store.password="\$KS_PASS" \\
            -Pandroid.injected.signing.key.alias="\$ALIAS" \\
            -Pandroid.injected.signing.key.password="\$K_PASS"

      - name: Upload APK
        uses: actions/upload-artifact@v4
        with:
          name: app-release
          path: android/app/build/outputs/apk/release/app-release.apk

      - name: Create Release
        uses: softprops/action-gh-release@v2
        if: startsWith(github.ref, 'refs/tags/')
        with:
          files: android/app/build/outputs/apk/release/app-release.apk
          generate_release_notes: true
`;
fs.mkdirSync(path.dirname(wfFile), { recursive: true });
fs.writeFileSync(wfFile, wf, 'utf8');
console.log('OK: android-build.yml -> боевой workflow');

// 3. sw.js — поднять версию кэша и добавить файлы
if (fs.existsSync(swFile)) {
  let sw = fs.readFileSync(swFile, 'utf8');
  sw = sw.replace(/(CACHE_NAME\s*[:=]\s*['"])[^'"]+(['"])/, "$1lenta-ny-snowman-v17$2");
  const files = ['./geo-coords.js', './geofence.js', './newyear.js', './snowman.mp3'];
  const missing = files.filter(f => sw.indexOf(f) === -1);
  if (missing.length && /addAll\s*\(\s*\[/.test(sw)) {
    const inject = missing.map(f => `    '${f}',`).join('\n') + '\n';
    sw = sw.replace(/(addAll\s*\(\s*\[)/, "$1\n" + inject);
    console.log('OK: sw.js -> добавлены файлы в кэш:', missing.join(', '));
  } else {
    console.log('OK: sw.js -> версия кэша поднята до v17 (список addAll не найден или файлы уже есть)');
  }
  fs.writeFileSync(swFile, sw, 'utf8');
} else {
  console.log('WARN: docs/sw.js не найден');
}

// 4. Git commit
function git(args) {
  try { return execSync('git ' + args, { cwd: root, stdio: 'pipe' }).toString(); }
  catch (e) { return (e.stdout || '').toString() + (e.stderr || '').toString(); }
}
git('add capacitor.config.json .github/workflows/android-build.yml docs/sw.js prepare-main.js');
const res = git('commit -m "Prepare production config, workflow and SW cache"');
console.log(res.trim() || 'OK: коммит создан');

console.log('\nГотово. Теперь отправьте в основной репозиторий:');
console.log('1) Токен: https://github.com/settings/tokens -> Generate new token (classic) -> галочки repo, workflow');
console.log('2) git remote set-url origin https://GarionLexa:TOKEN@github.com/GarionLexa/Lenta.git');
console.log('3) git push origin main');
console.log('   Если отклонено: git pull origin main --rebase && git push origin main');
console.log('4) git remote set-url origin https://github.com/GarionLexa/Lenta.git');
console.log('5) Сборка APK: https://github.com/GarionLexa/Lenta/actions/workflows/android-build.yml');