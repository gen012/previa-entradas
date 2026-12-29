/* deja la página lista para abrir como app, también con mala señal. __V__ y __LISTA__ se completan al compilar */
const V = 'nocheo-ba402a7ed3', LIST = ["./","./assets/archivo-latin-wdth-normal-BiZWqQLQ.woff2","./assets/index-DL2zgrxD.css","./assets/index-HeLWbSup.js","./assets/instrument-sans-latin-wght-normal-C3if3YWj.woff2","./assets/jsQR-DVrVthIr.js","./icono.svg"], HOME = new URL('./', self.registration.scope).href
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(LIST)).then(() => self.skipWaiting())))
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('nocheo-') && x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())))
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url)
  if (r.method !== 'GET' || u.origin !== location.origin || !u.href.startsWith(HOME)) return
  const keep = x => { if (x.ok && x.type === 'basic') { const y = x.clone(); e.waitUntil(caches.open(V).then(c => c.put(r.mode === 'navigate' ? HOME : r, y))) } return x }
  /* la página: siempre la última, y la guardada si no hay conexión. Las páginas para compartir no se guardan */
  if (r.mode === 'navigate') { if (u.pathname === new URL(HOME).pathname) e.respondWith(fetch(r).then(keep).catch(() => caches.match(HOME))); return }
  if (/\.(js|css|woff2|jpg|png|svg)$/.test(u.pathname)) e.respondWith(caches.match(r).then(m => m || fetch(r).then(keep)))
})
