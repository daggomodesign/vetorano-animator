// Service worker da versão web do Vetorano Animator.
// Navegação: rede primeiro (o utilizador recebe sempre a versão publicada), com fallback para a cache quando não há ligação.
// Outros pedidos do mesmo endereço: cache primeiro. As caches de versões anteriores são removidas na ativação.
// Nota: o nome da cache tem de mudar em cada versão (o script de entrega confirma-o automaticamente).
const CACHE = "vetorano-1.0.0-rc.18";
const ANTIGAS = /^(vetorano|vetoranima)-/;

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', './index.html', './icon.svg']).catch(() => {})));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => ANTIGAS.test(k) && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'precache') e.waitUntil(caches.open(CACHE).then((c) => Promise.all(e.data.urls.map((u) => c.add(u).catch(() => {})))));
});

self.addEventListener('fetch', (e) => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  if (r.mode === 'navigate') {
    e.respondWith(fetch(r)
      .then((res) => { if (res.ok) caches.open(CACHE).then((c) => c.put(r, res.clone())); return res; })
      .catch(() => caches.match(r).then((hit) => hit || caches.match('./index.html'))));
    return;
  }
  e.respondWith(caches.match(r).then((hit) => {
    const net = fetch(r).then((res) => { if (res.ok) { const cp = res.clone(); caches.open(CACHE).then((c) => c.put(r, cp)); } return res; }).catch(() => hit || (r.destination === 'document' ? caches.match('./index.html') : undefined));
    return hit || net;
  }));
});
