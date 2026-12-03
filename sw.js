const CACHE="pibic-ultra-v7-validacao";
const FILES=["./","./index.html","./style.css","./app.js","./manifest.webmanifest","./assets/icon-192.svg","./assets/icon-512.svg"];
self.addEventListener("install",e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES))));
self.addEventListener("activate",e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith("pibic-ultra-")&&k!==CACHE).map(k=>caches.delete(k))))));
self.addEventListener("fetch",e=>{
 if(e.request.method!=="GET"||!e.request.url.startsWith(self.registration.scope))return;
 e.respondWith(caches.open(CACHE).then(async c=>{const cached=await c.match(e.request);if(cached)return cached;try{return await fetch(e.request)}catch(err){if(e.request.mode==="navigate"){const fallback=await c.match("./index.html");if(fallback)return fallback;}return Response.error();}}));
});
