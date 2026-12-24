const CACHE_NAME = 'lenta-cache-v18';
const ASSETS = [
  './',
  './index.html',
  './data.js',
  './data_services.js',
  './stories.js',
  './newyear.js',
  './geofence.js',
  './winter.js',
  './animations.css',
  './icon.png',
  './icon-192.png',
  './icon-ny.png',
  './icon-ny-192.png',
  './manifest.json',
  './offline.html'
];

// Установка: кэшируем локальные + пытаемся внешние.
// Новый SW не активируется сам — он ждёт команды со страницы (кнопка «Обновить»
// в баннере → applyUpdate → postMessage('SKIP_WAITING')), см. обработчик message ниже.
self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await cache.addAll(ASSETS);
      // Внешние ресурсы — опционально (не ломают установку при ошибке)
      try {
        await cache.addAll([
          'https://cdn.tailwindcss.com',
          'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Manrope:wght@600;700;800&display=swap'
        ]);
      } catch (err) {
        console.warn('[SW] Внешние ресурсы не закэшированы:', err);
      }
    })
  );
});

// Активация по команде из приложения (только после согласия пользователя)
self.addEventListener('message', (e) => {
  if (e.data === 'SKIP_WAITING') self.skipWaiting();
});

// Активация: чистим старые кэши
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.map((key) => key !== CACHE_NAME ? caches.delete(key) : null))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const request = e.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // 1. Навигация (HTML) — Network First → fallback на кэш → offline.html
  if (request.mode === 'navigate') {
    e.respondWith(
      fetch(request)
        .then((response) => {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          return response;
        })
        .catch(() =>
          caches.match(request).then((cached) => cached || caches.match('./offline.html'))
        )
    );
    return;
  }

  // 2. Локальная статика (CSS, JS, изображения, шрифты) — Stale-While-Revalidate
  if (url.origin === location.origin && url.pathname.match(/\.(css|js|png|jpg|jpeg|svg|woff2?|ttf|eot)$/)) {
    e.respondWith(
      caches.match(request).then((cached) => {
        const fetchPromise = fetch(request).then((response) => {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          return response;
        }).catch(() => cached);
        return cached || fetchPromise;
      })
    );
    return;
  }

  // 3. Внешние CDN (Tailwind, Google Fonts) — Cache First с обновлением в фоне
  if (url.origin !== location.origin) {
    e.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          return response;
        }).catch(() => new Response('', { status: 503 }));
      })
    );
    return;
  }

  // 4. Остальное — просто из сети
  e.respondWith(fetch(request).catch(() => caches.match(request)));
});

// Клик по уведомлению (в т.ч. геоуведомлению): фокусируем приложение или открываем его.
// Для геоуведомления передаём магазин: обычный клик — предложить отметить визит,
// действие «Отметить визит» — сразу добавить точку в календарь.
self.addEventListener('notificationclick', (e) => {
  const data = e.notification.data || {};
  const store = data.store || null;
  const isMark = e.action === 'mark-visit';
  e.notification.close();
  const targetUrl = new URL('./index.html', self.location.href);
  if (store) targetUrl.searchParams.set(isMark ? 'geo_mark' : 'geo_prompt', JSON.stringify(store));
  e.waitUntil((async () => {
    const clientList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of clientList) {
      if ('focus' in client) {
        try {
          await client.focus();
          if (store && client.postMessage) client.postMessage({ type: isMark ? 'geo-visit-mark' : 'geo-visit-prompt', store });
          return;
        } catch (err) {}
      }
    }
    if (self.clients.openWindow) await self.clients.openWindow(targetUrl.href);
  })());
});
