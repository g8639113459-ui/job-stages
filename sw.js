/* Job Stages service worker (v43).
   1. Opening the app: the copy kept on the phone opens at once (no waiting for the internet).
      The newest board is fetched in the background; if it is a new version, the open page is told and refreshes itself.
   2. Fonts and card pictures are kept on the phone after the first view, so they appear instantly next time (newest 400 pictures kept).
   3. Receives a work order shared from WhatsApp (Android Share > Job Stages) and hands it to the board.
   Board data (Google Apps Script) is never cached here. */
const PAGE="tjs-page-v43",IMG="tjs-img-v1",FONT="tjs-font-v1";
self.addEventListener("install",e=>{self.skipWaiting();e.waitUntil(caches.open(PAGE).then(c=>fetch("./",{cache:"no-store"}).then(r=>{if(r&&r.ok)return c.put(new URL("./",self.registration.scope).href,r)})).catch(()=>{}))});
self.addEventListener("activate",e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith("tjs-page-")&&k!==PAGE)await caches.delete(k);await self.clients.claim()})()));
const build=t=>{const m=/name="tjs-build" content="(\d+)"/.exec(t||"");return m?m[1]:""};
const key=u=>{const x=new URL(u);x.search="";x.hash="";if(x.pathname.endsWith("/index.html"))x.pathname=x.pathname.slice(0,-10);return x.href};
async function fresh(req,c,old){
  const r=await fetch(req.url.split("?")[0],{cache:"no-store"});if(!r||!r.ok)return null;
  const t=await r.clone().text();await c.put(key(req.url),r);
  const nb=build(t);
  if(old&&nb&&nb!==old){for(const cl of await self.clients.matchAll({type:"window"}))cl.postMessage({t:"tjs-new",build:nb})}
  return t;
}
async function page(e){
  const req=e.request,c=await caches.open(PAGE),hit=await c.match(key(req.url));
  if(hit){const old=build(await hit.clone().text());e.waitUntil(fresh(req,c,old).catch(()=>{}));return hit}
  try{const r=await fetch(req);if(r&&r.ok&&r.type==="basic")c.put(key(req.url),r.clone());return r}
  catch(err){const any=await c.match(new URL("./",self.registration.scope).href);if(any)return any;throw err}
}
async function keep(cacheName,req,max){
  const c=await caches.open(cacheName),hit=await c.match(req.url);if(hit)return hit;
  const r=await fetch(req);
  if(r&&r.ok&&(r.type==="cors"||r.type==="basic")){await c.put(req.url,r.clone());if(max)c.keys().then(k=>{if(k.length>max)for(const x of k.slice(0,k.length-max))c.delete(x)})}
  return r;
}
self.addEventListener("fetch",e=>{
  const u=new URL(e.request.url);
  if(e.request.method==="GET"&&e.request.mode==="navigate"&&u.origin===location.origin){e.respondWith(page(e));return}
  if(e.request.method==="GET"&&u.hostname==="lh3.googleusercontent.com"&&e.request.mode==="cors"){e.respondWith(keep(IMG,e.request,400).catch(()=>fetch(e.request)));return}
  if(e.request.method==="GET"&&(u.hostname==="fonts.googleapis.com"||u.hostname==="fonts.gstatic.com")){e.respondWith(keep(FONT,e.request,60).catch(()=>fetch(e.request)));return}
  if(e.request.method!=="POST"||!u.pathname.endsWith("/share"))return;
  e.respondWith((async()=>{
    try{const fd=await e.request.formData(),f=fd.getAll("file").find(x=>x&&x.size);
      if(f){const c=await caches.open("tjs-share");await c.put("shared-file",new Response(f,{headers:{"content-type":f.type||"application/octet-stream","x-name":encodeURIComponent(f.name||"work-order")}}))}}
    catch(err){}
    return Response.redirect("./?shared=1",303)})());
});
