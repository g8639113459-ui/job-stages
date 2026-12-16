/* Job Stages service worker (v34).
   1. Opening the app: the newest board from the network; if the network is slow (over 2.5 s) or offline, the last copy opens at once.
   2. Card pictures are kept on the phone after the first view, so they appear instantly next time (newest 400 kept).
   3. Receives a work order shared from WhatsApp (Android Share > Job Stages) and hands it to the board.
   Board data (Google Apps Script) is never cached here. */
const PAGE="tjs-page-v34",IMG="tjs-img-v1";
self.addEventListener("install",()=>self.skipWaiting());
self.addEventListener("activate",e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith("tjs-page-")&&k!==PAGE)await caches.delete(k);await self.clients.claim()})()));
async function page(req){
  const c=await caches.open(PAGE);
  const net=fetch(req,{cache:"no-store"}).then(r=>{if(r&&r.ok)c.put(req.url.split("?")[0],r.clone());return r});
  const cached=await c.match(req.url.split("?")[0]);
  if(!cached)return net.catch(()=>fetch(req));
  return Promise.race([net.catch(()=>cached),new Promise(r=>setTimeout(()=>r(cached),2500))]);
}
async function img(req){
  const c=await caches.open(IMG),hit=await c.match(req.url);if(hit)return hit;
  const r=await fetch(req);
  if(r&&r.ok&&r.type==="cors"){await c.put(req.url,r.clone());c.keys().then(k=>{if(k.length>400)for(const x of k.slice(0,k.length-400))c.delete(x)})}
  return r;
}
self.addEventListener("fetch",e=>{
  const u=new URL(e.request.url);
  if(e.request.method==="GET"&&e.request.mode==="navigate"&&u.origin===location.origin){e.respondWith(page(e.request));return}
  if(e.request.method==="GET"&&u.hostname==="lh3.googleusercontent.com"&&e.request.mode==="cors"){e.respondWith(img(e.request).catch(()=>fetch(e.request)));return}
  if(e.request.method!=="POST"||!u.pathname.endsWith("/share"))return;
  e.respondWith((async()=>{
    try{const fd=await e.request.formData(),f=fd.getAll("file").find(x=>x&&x.size);
      if(f){const c=await caches.open("tjs-share");await c.put("shared-file",new Response(f,{headers:{"content-type":f.type||"application/octet-stream","x-name":encodeURIComponent(f.name||"work-order")}}))}}
    catch(err){}
    return Response.redirect("./?shared=1",303)})());
});
