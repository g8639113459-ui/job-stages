/* Job Stages v163. Keep the existing offline copy, including on an upgrade.
   Uncached versions, explicit refreshes and outdated copies check the network first.
   The normal, current board still opens instantly. Job data is never cached here. */
const PAGE="tjs-page-v43",IMG="tjs-img-v1",FONT="tjs-font-v1";
const MIN_BUILD="202612202203";
const root=new URL("./",self.registration.scope).href;
const entry=new URL("index.html",root).href;
const board=url=>{const u=new URL(url);u.search=u.hash="";return u.href===root||u.href===entry};
const build=t=>{const m=/name="tjs-build" content="(\d+)"/.exec(t||"");return m?m[1]:""};
const versions=new WeakMap();
function version(r){
  if(!r)return Promise.resolve("");
  // Pages stored by this worker have already been read and validated in full.
  const marker=r.headers.get("X-TJS-Build");
  if(marker&&/^\d{12}$/.test(marker))return Promise.resolve(marker);
  if(!versions.has(r))versions.set(r,r.clone().text().then(build).catch(()=>""));
  return versions.get(r);
}
const store=()=>caches.open(PAGE).catch(()=>null);
const read=async c=>c?c.match(root).catch(()=>null):null;
self.addEventListener("install",e=>e.waitUntil(self.skipWaiting()));
self.addEventListener("activate",e=>e.waitUntil((async()=>{
  await self.clients.claim();
  const c=await store(),previous=await read(c);
  // A page opened just before this worker took over may still be running the old code.
  if(!previous||await version(previous)<MIN_BUILD)await latest(c,previous,MIN_BUILD,true);
})().catch(()=>{})));

// Serialize writes so a slower, older response cannot replace a newer page.
let writes=Promise.resolve();
function remember(c,r,next,notify){
  writes=writes.then(async()=>{
    const old=await version(await read(c));
    if(old>=next)return;
    const headers=new Headers(r.headers);
    headers.set("X-TJS-Build",next);
    headers.delete("Content-Encoding");headers.delete("Content-Length");
    await c.put(root,new Response(r.body,{status:r.status,statusText:r.statusText,headers}));
    if(old&&notify)for(const cl of await self.clients.matchAll({type:"window"})){
      if(board(cl.url))cl.postMessage({t:"tjs-new",build:next});
    }
  }).catch(()=>{});
  return writes;
}
async function latest(c,hit,requested,notify){
  // Preserve the version on the network request. Do not forward private URL parameters.
  const url=requested?entry+"?v="+requested:entry;
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),hit&&(!requested||await version(hit)>=MIN_BUILD)?6000:30000);
  let res,next;
  try{
    res=await fetch(url,{cache:requested?"no-store":"no-cache",priority:notify?"low":"auto",signal:controller.signal});
    if(res.status!==200||res.type!=="basic"||res.redirected)throw Error("No board response");
    next=build(await res.clone().text());
  }finally{clearTimeout(timer)}
  if(!next)throw Error("Missing board version");
  if(hit){
    const old=await version(hit);
    if(next<=old)return next===old?res:hit;
  }
  if(c)await remember(c,res.clone(),next,notify);
  return res;
}
async function page(e){
  const req=e.request,u=new URL(req.url),v=u.searchParams.get("v")||"";
  const c=await store(),hit=await read(c);
  const reload=["reload","no-cache","no-store"].includes(req.cache);
  const old=await version(hit).catch(()=>"");
  if(!reload&&old>=MIN_BUILD&&(!v||(/^\d{12}$/.test(v)&&old>=v))){
    e.waitUntil(latest(c,hit,"",true).catch(()=>{}));
    return hit;
  }
  const wanted=v.length===12&&/^\d+$/.test(v)&&v>=MIN_BUILD?v:MIN_BUILD;
  try{return await latest(c,hit,wanted,false)}
  catch(err){if(hit)return hit;return fetch(req)}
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
  if(e.request.method==="GET"&&e.request.mode==="navigate"&&u.origin===location.origin&&board(u.href)){e.respondWith(page(e));return}
  if(e.request.method==="GET"&&u.hostname==="lh3.googleusercontent.com"&&e.request.mode==="cors"){e.respondWith(keep(e,IMG,400));return}
  if(e.request.method==="GET"&&(u.hostname==="fonts.googleapis.com"||u.hostname==="fonts.gstatic.com")){e.respondWith(keep(e,FONT,60));return}
  if(e.request.method!=="POST"||!u.pathname.endsWith("/share"))return;
  e.respondWith((async()=>{
    try{const fd=await e.request.formData(),f=fd.getAll("file").find(x=>x&&x.size);
      if(f){const c=await caches.open("tjs-share");await c.put("shared-file",new Response(f,{headers:{"content-type":f.type||"application/octet-stream","x-name":encodeURIComponent(f.name||"work-order")}}))}}
    catch(err){}
    return Response.redirect("./?shared=1",303)})());
});
