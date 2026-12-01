// Service worker بسيط: يحفظ ملفات الواجهة، وكل شيء آخر (Firebase) يمر مباشرة للشبكة.
const CACHE = 'office-v3';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'firebase-config.js', 'manifest.webmanifest', 'logo.png', 'fonts/din-next-arabic.woff2', 'vendor/html2pdf.bundle.min.js', 'icons/icon-192.png', 'icons/favicon-48.png'];
const FB = 'https://www.gstatic.com/firebasejs/10.14.1/';
// حمّل مكتبات Firebase (ومعتمداتها) للتخزين المحلي حتى يعمل التطبيق بدون إنترنت
async function cacheModule(url, c, seen) {
  if (seen.has(url)) return; seen.add(url);
  const r = await fetch(url, { mode: 'cors' }); if (!r.ok) return;
  await c.put(url, r.clone());
  const t = await r.text(), re = /(?:from\s*|import\s*)["']([^"']+\.js)["']/g; let m;
  while ((m = re.exec(t))) { const u = new URL(m[1], url).href; if (u.startsWith(FB)) await cacheModule(u, c, seen); }
}
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(async c => { await c.addAll(SHELL); const seen = new Set(); for (const f of ['firebase-app.js', 'firebase-auth.js', 'firebase-firestore.js']) { try { await cacheModule(FB + f, c, seen); } catch (x) { } } })); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method === 'GET' && u.href.startsWith(FB)) {
    e.respondWith(caches.match(e.request).then(m => m || fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); } return r; })));
    return;
  }
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});

// إشعارات الجوال
self.addEventListener('push', e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (x) { }
  e.waitUntil(self.registration.showNotification(d.title || 'مشروع جديد', {
    body: d.body || '', icon: d.icon || 'icons/icon-192.png', badge: 'icons/favicon-48.png', dir: 'rtl', lang: 'ar', tag: d.tag || 'aca', renotify: true, data: { url: d.url || './' }
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) { if ('focus' in c) return c.focus(); }
    return self.clients.openWindow((e.notification.data && e.notification.data.url) || './');
  }));
});
