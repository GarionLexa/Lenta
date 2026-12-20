(function () {
  'use strict';

  var RADIUS = 200;
  var COOLDOWN = 30 * 60 * 1000;
  var STORAGE_KEY = 'lenta_geo_state';

  var geoState = {};
  try { geoState = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}'); } catch (e) { geoState = {}; }
  function saveState() { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(geoState)); } catch (e) {} }

  function haversine(lat1, lon1, lat2, lon2) {
    var R = 6371000;
    var toRad = function (d) { return d * Math.PI / 180; };
    var dLat = toRad(lat2 - lat1);
    var dLon = toRad(lon2 - lon1);
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
            Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function getStores() {
    return (typeof window.stores !== 'undefined' && Array.isArray(window.stores)) ? window.stores : [];
  }

  function getCoord(store) {
    var coords = window.geoCoords || {};
    var c = coords[store.tk];
    if (c && typeof c.lat === 'number' && typeof c.lng === 'number') return c;
    return null;
  }

  function findNearest(lat, lng) {
    var list = getStores();
    var best = null;
    for (var i = 0; i < list.length; i++) {
      var c = getCoord(list[i]);
      if (!c) continue;
      var d = haversine(lat, lng, c.lat, c.lng);
      if (!best || d < best.distance) best = { store: list[i], distance: d };
    }
    return best;
  }

  function storeKey(s) { return String(s.tk || s.address || ''); }
  function canPrompt(s) { var k = storeKey(s); return (Date.now() - (geoState[k] || 0)) > COOLDOWN; }
  function markPrompted(s) { geoState[storeKey(s)] = Date.now(); saveState(); }

  function showPrompt(store, distance) {
    if (document.getElementById('geofence-prompt')) return;
    var overlay = document.createElement('div');
    overlay.id = 'geofence-prompt';
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:99998;display:flex;align-items:center;justify-content:center;padding:16px;backdrop-filter:blur(4px);';

    var title = store.tk ? ('ТК/РЦ ' + store.tk) : (store.address || 'Гипермаркет');
    var brand = (store.address || '').indexOf('ОКЕЙ') >= 0 ? "О'КЕЙ"
              : (store.address || '').indexOf('Молл') >= 0 ? 'РЦ МОЛЛ'
              : (store.address || '').indexOf('Монетка') >= 0 ? 'МОНЕТКА'
              : 'ЛЕНТА';

    overlay.innerHTML =
      '<div style="background:#fff;color:#1f2937;max-width:360px;width:100%;border-radius:20px;padding:22px;text-align:center;box-shadow:0 20px 50px rgba(0,0,0,.4);">' +
        '<div style="font-size:32px;margin-bottom:8px;">📍</div>' +
        '<h3 style="font-size:18px;font-weight:800;margin-bottom:8px;">Вы рядом с гипермаркетом</h3>' +
        '<div style="font-size:14px;margin-bottom:4px;font-weight:700;">' + brand + ' ' + title + '</div>' +
        '<div style="font-size:12px;color:#6b7280;margin-bottom:14px;">' + (store.city || '') + (store.address ? ', ' + store.address : '') + '</div>' +
        '<div style="font-size:12px;color:#059669;font-weight:700;margin-bottom:16px;">До него ' + Math.round(distance) + ' м</div>' +
        '<button id="geofence-yes" style="display:block;width:100%;padding:13px;border-radius:12px;font-weight:700;font-size:15px;border:none;cursor:pointer;margin-bottom:8px;background:#7c3aed;color:#fff;">✅ Отметить посещение</button>' +
        '<button id="geofence-no" style="display:block;width:100%;padding:10px;border-radius:12px;font-weight:700;font-size:14px;border:none;cursor:pointer;background:transparent;color:#6b7280;">Не сейчас</button>' +
      '</div>';
    document.body.appendChild(overlay);
    markPrompted(store);

    document.getElementById('geofence-yes').onclick = function () {
      overlay.remove();
      try {
        if (typeof window.addToShifts === 'function') {
          window.addToShifts(store.tk || '-', brand, store.address || '', store.city || '');
        } else {
          var today = new Date();
          var dateStr = today.getFullYear() + '-' +
            String(today.getMonth() + 1).padStart(2, '0') + '-' +
            String(today.getDate()).padStart(2, '0');
          var shifts = {};
          try { shifts = JSON.parse(localStorage.getItem('lenta_shifts_v1') || '{}'); } catch (e) {}
          if (!shifts[dateStr]) shifts[dateStr] = [];
          var now = new Date();
          var timeStr = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
          shifts[dateStr].push({
            tk: store.tk || '-', brand: brand,
            address: store.address || '', city: store.city || '',
            time: timeStr, timestamp: Date.now()
          });
          localStorage.setItem('lenta_shifts_v1', JSON.stringify(shifts));
        }
        if (typeof window.showToast === 'function') {
          window.showToast('✅ Посещение добавлено в календарь');
        }
      } catch (e) { console.error('Geofence error:', e); }
    };
    document.getElementById('geofence-no').onclick = function () { overlay.remove(); };
  }

  function onPosition(pos) {
    if (!pos || !pos.coords) return;
    var nearest = findNearest(pos.coords.latitude, pos.coords.longitude);
    if (!nearest) return;
    if (nearest.distance > RADIUS) return;
    if (!canPrompt(nearest.store)) return;
    showPrompt(nearest.store, nearest.distance);
  }

  function startWatching() {
    if (!navigator.geolocation) return;
    navigator.geolocation.watchPosition(
      onPosition,
      function (err) { console.warn('Geofence error:', err.message); },
      { enableHighAccuracy: true, maximumAge: 30000, timeout: 20000 }
    );
  }

  function init() {
    if (!document.body) return;
    setTimeout(startWatching, 1500);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(onPosition, function () {}, { enableHighAccuracy: true });
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else { init(); }
})();