const root = new URL('./',self.location.href);
const prefix = 'agenda-padel:'+root.pathname+':';
const cacheName = prefix+'v13';
const files = ['./','./index.html','./style.css','./app.js','./store.js','./cloud.js','./manifest.webmanifest','./icons/touch.png?v=2','./icons/icon-192.png?v=2','./icons/icon-512.png?v=2'];
const assets = new Set(files.map(path=>new URL(path,root).href));
self.addEventListener('install',event=>{
  const requests = files.map(path=>new Request(new URL(path,root),{cache:'reload'}));
  event.waitUntil(caches.open(cacheName).then(cache=>cache.addAll(requests)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith(prefix)&&k!==cacheName).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET')return;
  const url=new URL(event.request.url);
  if(url.origin!==root.origin || !url.pathname.startsWith(root.pathname))return;
  if(event.request.mode==='navigate' && (url.pathname===root.pathname || url.pathname===root.pathname+'index.html')) {
    event.respondWith(caches.open(cacheName).then(async c=>(await c.match(new URL('index.html',root).href))||fetch(event.request)));
  } else if(assets.has(url.href)) {
    event.respondWith(caches.open(cacheName).then(async c=>(await c.match(event.request))||fetch(event.request)));
  }
});
