/* Job Stages service worker.
   1. Opening the app always fetches the newest board from the network (no stale copy).
   2. Receives a work order shared from WhatsApp (Android Share > Job Stages) and hands it to the board.
   Nothing else is cached. */
self.addEventListener("install",()=>self.skipWaiting());
self.addEventListener("activate",e=>e.waitUntil(self.clients.claim()));
self.addEventListener("fetch",e=>{
  const u=new URL(e.request.url);
  if(e.request.method==="GET"&&e.request.mode==="navigate"&&u.origin===location.origin){
    e.respondWith(fetch(e.request,{cache:"no-store"}).catch(()=>fetch(e.request)));return}
  if(e.request.method!=="POST"||!u.pathname.endsWith("/share"))return;
  e.respondWith((async()=>{
    try{const fd=await e.request.formData(),f=fd.getAll("file").find(x=>x&&x.size);
      if(f){const c=await caches.open("tjs-share");await c.put("shared-file",new Response(f,{headers:{"content-type":f.type||"application/octet-stream","x-name":encodeURIComponent(f.name||"work-order")}}))}}
    catch(err){}
    return Response.redirect("./?shared=1",303)})());
});
