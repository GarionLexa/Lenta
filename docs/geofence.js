// ========== ГЕОУВЕДОМЛЕНИЯ: 200 М ДО ГИПЕРМАРКЕТА / РЦ ==========
// Цели: гипермаркеты ЛЕНТА, О'КЕЙ и РЦ Монетка.
// Два режима работы:
// 1) Android APK — через нативный мост AndroidGeofence: фоновая служба следит за геолокацией
//    и показывает системные уведомления, даже когда приложение свёрнуто или экран выключен.
//    В уведомлении есть кнопка «✅ Отметить визит», а нажатие на само уведомление открывает
//    приложение с предложением отметить визит — точка попадает в календарь на сегодня.
// 2) Браузер/PWA — пока приложение открыто: navigator.geolocation.watchPosition + Notification API
//    (если системные уведомления недоступны — показываем баннер поверх приложения).
(function () {
  'use strict';

  var RADIUS_ENTER_M = 200;      // порог срабатывания
  var RADIUS_EXIT_M = 300;       // порог выхода из зоны (гистерезис, чтобы не спамить у границы)
  var MAX_ACCURACY_M = 100;      // точнее этого — можно уведомлять
  var SKIP_ACCURACY_M = 150;     // слишком грубая геолокация — пропускаем замер
  var MIN_NOTIFY_GAP_MS = 10 * 60 * 1000;

  var STORAGE_ENABLED = 'lenta_geo_enabled_v1';
  var STORAGE_CTA_HIDDEN = 'lenta_geo_cta_hidden_v1';
  var STORAGE_STATE = 'lenta_geo_state_v1';

  var targets = [];
  var state = { inside: {}, last: {} };
  var nativeStatus = null;
  var lastError = null;
  var pendingEnable = false;
  var webWatchId = null;
  var geoAlertTimer = null;
  var visitPromptStore = null;

  try {
    var savedState = JSON.parse(localStorage.getItem(STORAGE_STATE) || 'null');
    if (savedState && typeof savedState === 'object') {
      state.inside = savedState.inside && typeof savedState.inside === 'object' ? savedState.inside : {};
      state.last = savedState.last && typeof savedState.last === 'object' ? savedState.last : {};
    }
  } catch (e) {}

  function getNative() {
    try {
      if (window.AndroidGeofence && typeof window.AndroidGeofence.start === 'function') return window.AndroidGeofence;
    } catch (e) {}
    return null;
  }

  function isEnabledPref() {
    try { return localStorage.getItem(STORAGE_ENABLED) === '1'; } catch (e) { return false; }
  }
  function setEnabledPref(on) {
    try {
      if (on) localStorage.setItem(STORAGE_ENABLED, '1');
      else localStorage.removeItem(STORAGE_ENABLED);
    } catch (e) {}
  }
  function saveState() {
    try { localStorage.setItem(STORAGE_STATE, JSON.stringify(state)); } catch (e) {}
  }
  function tick() {
    try { if (typeof playTickSound === 'function') playTickSound(); } catch (e) {}
  }
  function toast(msg) {
    try { if (typeof showToast === 'function') showToast(msg); } catch (e) {}
  }

  function errorMessage(code) {
    switch (code) {
      case 'location_denied': return 'Нужен доступ к геолокации';
      case 'notifications_denied': return 'Разрешите уведомления в настройках';
      case 'permissions_denied': return 'Нужны разрешения: геолокация и уведомления';
      case 'no_geo': return 'Геолокация не поддерживается';
      case 'no_targets': return 'Нет координат гипермаркетов и РЦ';
      case 'start_failed': return 'Не удалось включить отслеживание';
      default: return 'Не удалось включить уведомления';
    }
  }

  // Цели: гипермаркеты ЛЕНТА, О'КЕЙ и РЦ Монетка (РЦ Молл не считаем).
  function buildTargets() {
    var out = [];
    try {
      if (!window.storeCoords) return out;
      var list = (typeof stores !== 'undefined' && Array.isArray(stores)) ? stores : [];
      for (var i = 0; i < list.length; i++) {
        var s = list[i];
        var c = window.storeCoords[s.tk];
        if (!c || typeof c.lat !== 'number' || typeof c.lon !== 'number') continue;
        var brand = (typeof getStoreBrand === 'function') ? getStoreBrand(s) : 'ЛЕНТА';
        if (brand !== 'ЛЕНТА' && brand !== "О'КЕЙ" && brand !== 'МОНЕТКА') continue;
        var addr = String(s.address || '')
          .replace(/^ООО\s*["']?Лента["']?,?\s*/i, '')
          .replace(/^ООО\s*ОКЕЙ,?\s*/i, '')
          .replace(/^РЦ\s*["']?Монетка["']?,?\s*/i, '')
          .replace(/^\d{6},?\s*/, '')
          .trim();
        out.push({
          tk: String(s.tk),
          brand: brand,
          city: String(s.city || ''),
          address: addr,
          lat: c.lat,
          lon: c.lon
        });
      }
    } catch (e) { console.warn('geofence targets error', e); }
    return out;
  }

  function distMeters(lat1, lon1, lat2, lon2) {
    var R = 6371000;
    var toRad = Math.PI / 180;
    var dLat = (lat2 - lat1) * toRad;
    var dLon = (lon2 - lon1) * toRad;
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  // ---------- Нативный режим (Android APK) ----------
  function applyNativeStatus(st, userInitiated) {
    if (!st || typeof st !== 'object') return;
    nativeStatus = st;
    if (st.enabled) {
      setEnabledPref(true);
    } else if (!pendingEnable) {
      setEnabledPref(false);
    }
    if (st.error) lastError = st.error;
    else if (st.enabled) lastError = null;
    if (userInitiated) {
      pendingEnable = false;
      if (st.enabled) {
        lastError = null;
        toast('✅ Уведомления включены');
      } else {
        setEnabledPref(false);
        toast(errorMessage(st.error || 'start_failed'));
      }
    }
    updateUI();
  }

  function refreshNativeStatus() {
    var native = getNative();
    if (!native || typeof native.getStatus !== 'function') return null;
    try {
      var st = JSON.parse(native.getStatus());
      applyNativeStatus(st, false);
      // Если уведомления были включены, а службу остановили (смахнули из шторки / система убила) —
      // тихо перезапускаем, пока разрешения на месте и приложение открыто.
      if (st && st.enabled && !st.running && !pendingEnable && st.location && st.notifications && targets.length) {
        try { native.start(JSON.stringify(targets)); } catch (e) {}
      }
      return nativeStatus;
    } catch (e) { return nativeStatus; }
  }

  window.onNativeGeofenceStatus = function (raw) {
    var st = null;
    try { st = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch (e) { st = null; }
    if (!st) return;
    applyNativeStatus(st, pendingEnable);
  };

  // ---------- Браузерный режим (пока приложение открыто) ----------
  function startWebWatch() {
    if (webWatchId !== null) return;
    if (!('geolocation' in navigator) || !navigator.geolocation) return;
    try {
      webWatchId = navigator.geolocation.watchPosition(handleWebPosition, handleWebGeoError, {
        enableHighAccuracy: true,
        maximumAge: 5000,
        timeout: 30000
      });
    } catch (e) { webWatchId = null; }
  }

  function stopWebWatch() {
    if (webWatchId !== null) {
      try { if (navigator.geolocation) navigator.geolocation.clearWatch(webWatchId); } catch (e) {}
    }
    webWatchId = null;
  }

  function failWeb(code) {
    pendingEnable = false;
    lastError = code;
    setEnabledPref(false);
    stopWebWatch();
    toast(errorMessage(code));
    updateUI();
  }

  function handleWebGeoError(err) {
    if (err && err.code === 1) {
      if (isEnabledPref() || pendingEnable) {
        pendingEnable = false;
        lastError = 'location_denied';
        setEnabledPref(false);
        stopWebWatch();
        toast(errorMessage('location_denied'));
        updateUI();
      }
    }
    // Таймаут/недоступность GPS — не выключаем, ждём следующий замер.
  }

  function handleWebPosition(pos) {
    if (!isEnabledPref()) return;
    var c = pos && pos.coords;
    if (!c || typeof c.latitude !== 'number' || typeof c.longitude !== 'number') return;
    var acc = (typeof c.accuracy === 'number') ? c.accuracy : 9999;
    if (acc > SKIP_ACCURACY_M) return;
    var lat = c.latitude, lon = c.longitude;
    var changed = false;
    var nearest = null, nearestD = Infinity, entered = [];
    for (var i = 0; i < targets.length; i++) {
      var t = targets[i];
      var d = distMeters(lat, lon, t.lat, t.lon);
      if (state.inside[t.tk]) {
        if (d > RADIUS_EXIT_M) { delete state.inside[t.tk]; changed = true; }
      } else if (d <= RADIUS_ENTER_M) {
        entered.push(t);
        if (d < nearestD) { nearest = t; nearestD = d; }
      }
    }
    if (nearest && entered.length && acc <= MAX_ACCURACY_M) {
      var tk = nearest.tk, now = Date.now();
      var last = state.last[tk] || 0;
      for (var j = 0; j < entered.length; j++) state.inside[entered[j].tk] = true;
      changed = true;
      if (now - last >= MIN_NOTIFY_GAP_MS) {
        state.last[tk] = now;
        notifyStoreWeb(nearest, nearestD);
      }
    }
    if (changed) saveState();
  }

  // ---------- Отметка визита в календаре ----------
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }

  function storeShortName(store) {
    if (!store) return '';
    if (store.brand === "О'КЕЙ") return "гипермаркет О'КЕЙ";
    if (store.brand === 'МОНЕТКА') return 'РЦ Монетка' + (store.tk && store.tk !== '-' ? ' ' + store.tk : '');
    return 'гипермаркет ' + (store.brand || 'ЛЕНТА') + (store.tk && store.tk !== '-' ? ' ТК ' + store.tk : '');
  }

  function addVisitToCalendar(store) {
    if (!store || !store.tk) return 'error';
    try {
      if (typeof myShifts === 'undefined' || typeof saveShifts !== 'function') return 'error';
      var now = new Date();
      var dateStr = (typeof getTodayStr === 'function') ? getTodayStr()
        : (now.getFullYear() + '-' + pad2(now.getMonth() + 1) + '-' + pad2(now.getDate()));
      var timeStr = pad2(now.getHours()) + ':' + pad2(now.getMinutes());
      var ts = Date.now();
      var list = myShifts[dateStr] || (myShifts[dateStr] = []);
      var existing = null;
      for (var i = 0; i < list.length; i++) {
        if (String(list[i].tk) === String(store.tk) && String(list[i].brand) === String(store.brand)) { existing = list[i]; break; }
      }
      if (existing) {
        var already = !!existing.visited;
        existing.visited = true;
        existing.visitedAt = ts;
        if (!existing.time || existing.time === '-') existing.time = timeStr;
        saveShifts();
        return already ? 'already' : 'added';
      }
      list.push({
        tk: String(store.tk),
        brand: store.brand || 'ЛЕНТА',
        city: store.city || '',
        address: store.address || '',
        time: timeStr,
        timestamp: ts,
        visited: true,
        visitedAt: ts
      });
      saveShifts();
      return 'added';
    } catch (e) { console.warn('addVisitToCalendar error', e); return 'error'; }
  }

  // Добавляет точку в календарь на сегодня как посещённую и открывает календарь.
  window.markGeoVisit = function (store, opts) {
    opts = opts || {};
    var res = addVisitToCalendar(store);
    if (res !== 'added' && res !== 'already') { toast('Не удалось отметить визит'); return false; }
    if (opts.openCalendar === false) {
      if (typeof renderCalendar === 'function') renderCalendar();
      if (typeof showDayShifts === 'function' && typeof selectedDate !== 'undefined' && selectedDate) showDayShifts(selectedDate);
    } else if (typeof openCalendarModal === 'function') {
      openCalendarModal();
    }
    if (!opts.silent) toast(res === 'already' ? '✅ Визит уже отмечен в календаре' : '✅ Визит отмечен в календаре');
    return true;
  };

  // ---------- Системные уведомления и баннер ----------
  function legacyNotification(title, opts, store) {
    try {
      var n = new Notification(title, opts);
      n.onclick = function () {
        try { window.focus(); } catch (e) {}
        try { n.close(); } catch (e) {}
        if (store) showVisitPrompt(store);
      };
      return true;
    } catch (e) { return false; }
  }

  function showWebNotification(title, text, tag, store) {
    var opts = {
      body: text,
      tag: tag || 'geo',
      icon: 'icon-ny-192.png',
      badge: 'icon-ny-192.png',
      data: { url: './index.html', store: store || null }
    };
    if (store) opts.actions = [{ action: 'mark-visit', title: '✅ Отметить визит' }];
    if (!('Notification' in window) || Notification.permission !== 'granted') return Promise.resolve(false);
    try {
      if (navigator.serviceWorker && typeof navigator.serviceWorker.getRegistration === 'function') {
        return navigator.serviceWorker.getRegistration().then(function (reg) {
          if (reg && typeof reg.showNotification === 'function') {
            return reg.showNotification(title, opts).then(function () { return true; })
              .catch(function () { return legacyNotification(title, opts, store); });
          }
          return legacyNotification(title, opts, store);
        }).catch(function () { return legacyNotification(title, opts, store); });
      }
    } catch (e) {}
    return Promise.resolve(legacyNotification(title, opts, store));
  }

  // Адрес магазина уже хранится в едином формате «регион, город, улица, дом»,
  // поэтому город отдельно не приклеиваем (иначе он задваивается).
  function storeFullAddress(store) {
    if (!store) return '';
    var addr = String(store.address || '').trim();
    if (!addr) addr = String(store.city || '').trim();
    return addr;
  }

  function storeAlertText(store, dist) {
    var title;
    if (store.brand === "О'КЕЙ") title = "🚚 Рядом гипермаркет О'КЕЙ";
    else if (store.brand === 'МОНЕТКА') title = '🚚 Рядом РЦ Монетка' + (store.tk && store.tk !== '-' ? ' ' + store.tk : '');
    else title = '🚚 Рядом гипермаркет ' + store.brand + (store.tk && store.tk !== '-' ? ' ТК ' + store.tk : '');
    return {
      title: title,
      body: storeFullAddress(store) + ' · ' + Math.round(dist) + ' м'
    };
  }

  function showGeoBanner(title, text, store, autoHideMs) {
    var el = document.getElementById('geoAlert');
    if (!el) return;
    visitPromptStore = store || null;
    var t = document.getElementById('geoAlertTitle'), b = document.getElementById('geoAlertText');
    var visitBtn = document.getElementById('geoAlertVisitBtn');
    if (t) t.textContent = title;
    if (b) b.textContent = text;
    if (visitBtn) visitBtn.classList.toggle('hidden', !store);
    el.classList.remove('hidden');
    if (geoAlertTimer) { clearTimeout(geoAlertTimer); geoAlertTimer = null; }
    if (autoHideMs) {
      geoAlertTimer = setTimeout(function () { window.hideGeoAlert(); }, autoHideMs);
    }
  }

  function showVisitPrompt(store, dist) {
    if (!store) return;
    var title = '🚚 Рядом ' + storeShortName(store) + '?';
    var text = storeFullAddress(store);
    if (typeof dist === 'number' && isFinite(dist)) text += (text ? ' · ' : '') + Math.round(dist) + ' м';
    text += (text ? '. ' : '') + 'Отметить визит в календаре?';
    showGeoBanner(title, text, store, 0);
  }

  window.hideGeoAlert = function () {
    var el = document.getElementById('geoAlert');
    if (el) el.classList.add('hidden');
    visitPromptStore = null;
    if (geoAlertTimer) { clearTimeout(geoAlertTimer); geoAlertTimer = null; }
  };

  window.markGeoAlertVisit = function () {
    tick();
    var store = visitPromptStore;
    window.hideGeoAlert();
    if (store) window.markGeoVisit(store, {});
  };

  function notifyStoreWeb(store, dist) {
    var msg = storeAlertText(store, dist);
    showVisitPrompt(store, dist);
    showWebNotification(msg.title, msg.body, 'geo-store-' + store.tk, store).catch(function () {});
    try { if (navigator.vibrate) navigator.vibrate([200, 100, 200]); } catch (e) {}
  }

  // ---------- События из нативного приложения (отметка визита из уведомления) ----------
  function pollNativeEvents() {
    var native = getNative();
    if (!native) return;
    var anyAdded = false, anyAlready = false;
    try {
      if (typeof native.takePendingVisits === 'function') {
        var rawVisits = native.takePendingVisits();
        var visits = rawVisits ? JSON.parse(rawVisits) : [];
        if (Array.isArray(visits)) {
          for (var i = 0; i < visits.length; i++) {
            var res = addVisitToCalendar(visits[i]);
            if (res === 'added') anyAdded = true;
            else if (res === 'already') anyAlready = true;
          }
        }
      }
    } catch (e) {}
    if (anyAdded || anyAlready) {
      if (typeof openCalendarModal === 'function') openCalendarModal();
      toast(anyAdded ? '✅ Визит отмечен в календаре' : '✅ Визит уже отмечен в календаре');
    }
    try {
      if (typeof native.takePendingPrompt === 'function') {
        var rawPrompt = native.takePendingPrompt();
        if (rawPrompt) {
          var promptStore = JSON.parse(rawPrompt);
          if (promptStore) showVisitPrompt(promptStore);
        }
      }
    } catch (e) {}
  }
  window.onNativeGeofenceEvent = pollNativeEvents;

  function handleGeoPromptFromUrl() {
    try {
      var u = new URL(window.location.href);
      var markRaw = u.searchParams.get('geo_mark');
      var promptRaw = u.searchParams.get('geo_prompt');
      if (!markRaw && !promptRaw) return;
      u.searchParams.delete('geo_mark');
      u.searchParams.delete('geo_prompt');
      try { history.replaceState(null, '', u.pathname + (u.search ? u.search : '') + u.hash); } catch (e) {}
      var store = JSON.parse(markRaw || promptRaw);
      if (!store) return;
      if (markRaw) window.markGeoVisit(store, {});
      else showVisitPrompt(store);
    } catch (e) {}
  }

  function enableWebMode() {
    if (!('geolocation' in navigator) || !navigator.geolocation) { failWeb('no_geo'); return; }
    var p = Promise.resolve();
    try {
      if ('Notification' in window && Notification.permission === 'default' && typeof Notification.requestPermission === 'function') {
        p = Notification.requestPermission().catch(function () { return 'default'; });
      }
    } catch (e) {}
    p.then(function () {
      var g = Promise.resolve('granted');
      try {
        if (navigator.permissions && navigator.permissions.query) {
          g = navigator.permissions.query({ name: 'geolocation' })
            .then(function (res) { return res.state; })
            .catch(function () { return 'granted'; });
        }
      } catch (e) {}
      return g;
    }).then(function (geoState) {
      if (geoState === 'denied') { failWeb('location_denied'); return; }
      webWatchId = null;
      startWebWatch();
      if (webWatchId === null) { failWeb('no_geo'); return; }
      pendingEnable = false;
      setEnabledPref(true);
      lastError = null;
      toast('✅ Уведомления включены');
      updateUI();
    }).catch(function () { failWeb('start_failed'); });
  }

  // ---------- Включение / выключение ----------
  function enableGeo() {
    if (pendingEnable) return;
    if (!targets.length) { lastError = 'no_targets'; toast(errorMessage('no_targets')); updateUI(); return; }
    var native = getNative();
    lastError = null;
    pendingEnable = true;
    if (native) {
      try {
        native.start(JSON.stringify(targets));
      } catch (e) {
        pendingEnable = false;
        lastError = 'start_failed';
        toast(errorMessage('start_failed'));
      }
      updateUI();
      return;
    }
    updateUI();
    enableWebMode();
  }

  function disableGeo() {
    var native = getNative();
    lastError = null;
    pendingEnable = false;
    setEnabledPref(false);
    try { localStorage.setItem(STORAGE_CTA_HIDDEN, '1'); } catch (e) {}
    if (native) {
      try { native.stop(); } catch (e) {}
      updateUI();
      return;
    }
    stopWebWatch();
    toast('Уведомления выключены');
    updateUI();
  }

  window.toggleGeoNotifications = function () {
    tick();
    if (pendingEnable) return;
    if (isEnabledPref()) disableGeo(); else enableGeo();
  };

  window.testGeoNotification = function () {
    tick();
    if (!isEnabledPref()) return;
    var native = getNative();
    var title = '🔔 Лента Навигатор';
    var body = 'Тестовое уведомление: всё работает! Пришлём, когда будете в 200 м от гипермаркета или РЦ. В уведомлении можно отметить визит в календаре.';
    if (native) {
      if (typeof native.notifyTest === 'function') {
        var ok = false;
        try { ok = native.notifyTest(); } catch (e) { ok = false; }
        if (ok === false) toast(errorMessage('notifications_denied'));
        else toast('🔔 Тестовое уведомление отправлено');
      }
      return;
    }
    showWebNotification(title, body, 'geo-test-' + Date.now()).then(function (ok) {
      if (!ok) {
        showGeoBanner(title, 'Системные уведомления недоступны — покажем предупреждение на экране.', null, 15000);
        toast('Показали предупреждение на экране');
      } else {
        toast('🔔 Тестовое уведомление отправлено');
      }
    });
  };

  // ---------- Интерфейс ----------
  function renderCta(enabled) {
    var host = document.getElementById('geoCta');
    if (!host) return;
    var hidden = false;
    try { hidden = localStorage.getItem(STORAGE_CTA_HIDDEN) === '1'; } catch (e) {}
    if (enabled || hidden) host.classList.add('hidden');
    else host.classList.remove('hidden');
  }

  function updateUI() {
    var enabled = isEnabledPref();
    var native = getNative();
    var isNative = !!native;

    var btn = document.getElementById('geoNotifyBtn');
    if (btn) {
      btn.classList.toggle('geo-on', enabled);
      btn.classList.toggle('geo-warn', !enabled && !!lastError);
      btn.title = enabled ? 'Уведомления у гипермаркетов включены' : 'Уведомления у гипермаркетов';
    }
    renderCta(enabled);

    var titleEl = document.getElementById('geoStatusTitle');
    if (!titleEl) return;
    var textEl = document.getElementById('geoStatusText');
    var card = document.getElementById('geoStatusCard');
    var countEl = document.getElementById('geoCountLabel');
    var enableBtn = document.getElementById('geoEnableBtn');
    var testBtn = document.getElementById('geoTestBtn');
    var settingsBtn = document.getElementById('geoSettingsBtn');
    var hintEl = document.getElementById('geoModeHint');
    if (countEl) countEl.textContent = 'точек: ' + targets.length;

    var showSettings = false;
    var title, text;
    if (enabled) {
      title = '✅ Уведомления включены';
      if (isNative) {
        text = 'Сообщим, когда до гипермаркета или РЦ останется 200 м. Отслеживание работает в фоне — приложение можно свернуть. В уведомлении можно сразу отметить визит в календаре.';
        if (nativeStatus && nativeStatus.precise === false) {
          text += ' ⚠️ Разрешена только примерная геолокация: радиус может работать неточно. Включите «Точное местоположение» в настройках.';
          showSettings = true;
        }
        if (nativeStatus && nativeStatus.running === false && !pendingEnable) {
          text += ' Запускаем службу отслеживания…';
        }
      } else {
        text = 'Сообщим, когда до гипермаркета или РЦ останется 200 м. Работает, пока приложение открыто. В баннере можно сразу отметить визит в календаре.';
        var notifOk = ('Notification' in window) && Notification.permission === 'granted';
        if (!notifOk) text += ' Системные уведомления недоступны — покажем предупреждение на экране.';
      }
      if (card) { card.classList.remove('geo-status-off'); card.classList.add('geo-status-on'); }
      titleEl.classList.remove('geo-title-off');
      titleEl.classList.add('geo-title-on');
    } else {
      title = '🔕 Уведомления выключены';
      if (pendingEnable) {
        text = isNative ? 'Запрашиваем разрешения…' : 'Включаем…';
      } else if (lastError) {
        text = errorMessage(lastError);
        if (isNative && (lastError === 'permissions_denied' || lastError === 'location_denied' || lastError === 'notifications_denied')) {
          text += ' Откройте настройки приложения и разрешите геолокацию и уведомления.';
          showSettings = true;
        }
      } else {
        text = "Пришлём уведомление, когда вы окажетесь в 200 м от гипермаркета ЛЕНТА, О'КЕЙ или РЦ Монетка. В уведомлении можно отметить визит — он попадёт в календарь.";
      }
      if (card) { card.classList.remove('geo-status-on'); card.classList.add('geo-status-off'); }
      titleEl.classList.remove('geo-title-on');
      titleEl.classList.add('geo-title-off');
    }
    titleEl.textContent = title;
    if (textEl) textEl.textContent = text;

    if (enableBtn) {
      enableBtn.disabled = pendingEnable;
      enableBtn.textContent = pendingEnable ? 'Подождите…' : (enabled ? 'Выключить уведомления' : 'Включить уведомления');
      enableBtn.classList.toggle('geo-btn-on', enabled);
      enableBtn.classList.toggle('geo-btn-off', !enabled);
      enableBtn.style.opacity = pendingEnable ? '0.7' : '';
    }
    if (testBtn) testBtn.classList.toggle('hidden', !enabled || pendingEnable);
    if (settingsBtn) settingsBtn.classList.toggle('hidden', !(isNative && showSettings));
    if (hintEl) {
      hintEl.textContent = isNative
        ? 'Работает в фоне, даже если приложение свёрнуто. Уведомление приходит при въезде в радиус 200 м. Кнопка «Отметить визит» в уведомлении добавит точку в календарь на сегодня.'
        : 'В браузере уведомления работают, пока приложение открыто. В Android-приложении — работают в фоне. Отметка визита добавляет точку в календарь на сегодня.';
    }
  }

  window.openGeoModal = function () {
    tick();
    if (getNative()) refreshNativeStatus();
    updateUI();
    var m = document.getElementById('geoModal');
    if (m) m.classList.remove('hidden');
  };
  window.closeGeoModal = function () {
    var m = document.getElementById('geoModal');
    if (m) m.classList.add('hidden');
  };
  window.openGeoNativeSettings = function () {
    tick();
    var native = getNative();
    if (native && typeof native.openSettings === 'function') {
      try { native.openSettings(); } catch (e) {}
    }
  };
  window.enableGeoFromCta = function (e) {
    if (e) e.stopPropagation();
    tick();
    try { localStorage.setItem(STORAGE_CTA_HIDDEN, '1'); } catch (err) {}
    enableGeo();
  };
  window.dismissGeoCta = function (e) {
    if (e) e.stopPropagation();
    tick();
    try { localStorage.setItem(STORAGE_CTA_HIDDEN, '1'); } catch (err) {}
    updateUI();
  };

  // ---------- Init ----------
  function init() {
    targets = buildTargets();
    var native = getNative();
    if (native) {
      var st = null;
      try { st = JSON.parse(native.getStatus()); } catch (e) { st = null; }
      if (st) nativeStatus = st;
      if (st && st.enabled) setEnabledPref(true);
      if (st && st.error) lastError = st.error;
      if (isEnabledPref()) {
        if (st && st.location && st.notifications) {
          try { native.start(JSON.stringify(targets)); } catch (e) {}
        } else if (st) {
          setEnabledPref(false);
          lastError = !st.location ? 'location_denied' : 'notifications_denied';
        }
      }
    } else if (isEnabledPref()) {
      if (('geolocation' in navigator) && navigator.geolocation) startWebWatch();
      else { setEnabledPref(false); lastError = 'no_geo'; }
    }
    try {
      if (navigator.serviceWorker && navigator.serviceWorker.addEventListener) {
        navigator.serviceWorker.addEventListener('message', function (ev) {
          var d = ev.data;
          if (!d || !d.store) return;
          if (d.type === 'geo-visit-mark') window.markGeoVisit(d.store, {});
          else if (d.type === 'geo-visit-prompt') showVisitPrompt(d.store);
        });
      }
    } catch (e) {}
    handleGeoPromptFromUrl();
    pollNativeEvents();
    updateUI();

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) return;
      if (getNative()) { refreshNativeStatus(); pollNativeEvents(); }
      updateUI();
    });
    window.addEventListener('focus', function () {
      if (getNative()) { pollNativeEvents(); }
    });
    // Службу могли остановить из шторки уведомлений, пока приложение открыто — синхронизируем статус
    setInterval(function () {
      if (document.hidden) return;
      if (getNative()) {
        pollNativeEvents();
        if (!pendingEnable) refreshNativeStatus();
      }
    }, 4000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
