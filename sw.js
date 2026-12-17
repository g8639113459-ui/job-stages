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
// Revalidate in the background. The already cached HTML can start parsing
// immediately, without reading and decoding a clone before returning it.
async function fresh(req,c,previous){
  const r=await fetch(req.url.split("?")[0],{cache:"no-cache",priority:"low"});
  if(!r.ok||r.type!=="basic")return;
  const etag=r.headers.get("etag");
  if(etag&&etag===previous.headers.get("etag"))return;
  const [old,nb]=await Promise.all([previous.text().then(build),r.clone().text().then(build)]);
  if(!nb||old>nb)return;
  await c.put(key(req.url),r);
  if(old&&old!==nb)for(const cl of await self.clients.matchAll({type:"window"}))cl.postMessage({t:"tjs-new",build:nb});
}
async function page(e){
  const req=e.request;
  let c,hit;
  try{c=await caches.open(PAGE);hit=await c.match(key(req.url))}catch{}
  if(hit){e.waitUntil(fresh(req,c,hit.clone()).catch(()=>{}));return hit}
  try{
    const r=await fetch(req);
    if(c&&r.ok&&r.type==="basic")e.waitUntil(c.put(key(req.url),r.clone()).catch(()=>{}));
    return r;
  }catch(err){
    const any=c&&await c.match(new URL("./",self.registration.scope).href);
    if(any)return any;
    throw err;
  }
}
// One eviction pass for pictures arriving together. Never delay display
// on a cache write or retry a successful download if storage is full.
const trims=new Map();
function trim(name,c,max){
  if(!trims.has(name)){
    const work=new Promise(done=>setTimeout(done,250)).then(async()=>{
      trims.delete(name);
      const keys=await c.keys();
      if(keys.length>max)await Promise.all(keys.slice(0,keys.length-max).map(k=>c.delete(k)));
    });
    trims.set(name,work);
  }
  return trims.get(name);
}
async function keep(e,name,max){
  const req=e.request;
  let c;
  try{
    c=await caches.open(name);
    const hit=await c.match(req.url);
    if(hit)return hit;
  }catch{}
  const r=await fetch(req);
  if(c&&r.ok&&(r.type==="cors"||r.type==="basic")){
    e.waitUntil(c.put(req.url,r.clone()).then(()=>trim(name,c,max)).catch(()=>{}));
  }
  return r;
}
self.addEventListener("fetch",e=>{
  const u=new URL(e.request.url);
  if(e.request.method==="GET"&&e.request.mode==="navigate"&&u.origin===location.origin){e.respondWith(page(e));return}
  if(e.request.method==="GET"&&u.hostname==="lh3.googleusercontent.com"&&e.request.mode==="cors"){e.respondWith(keep(e,IMG,400));return}
  if(e.request.method==="GET"&&(u.hostname==="fonts.googleapis.com"||u.hostname==="fonts.gstatic.com")){e.respondWith(keep(e,FONT,60));return}
  if(e.request.method!=="POST"||!u.pathname.endsWith("/share"))return;
  e.respondWith((async()=>{
    try{const fd=await e.request.formData(),f=fd.getAll("file").find(x=>x&&x.size);
      if(f){const c=await caches.open("tjs-share");await c.put("shared-file",new Response(f,{headers:{"content-type":f.type||"application/octet-stream","x-name":encodeURIComponent(f.name||"work-order")}}))}}
    catch(err){}
    return Response.redirect("./?shared=1",303)})());
});
