// Only opted-in public register assets. Never cache API traffic or the authenticated workspace.
// Only retire this PWA's own cache namespace. Never clear other origin storage.
async function retireShells(){
  const keys=await caches.keys();
  await Promise.all(keys.filter(name=>name.startsWith("finansas-pwa-")).map(name=>caches.delete(name)));
}
self.addEventListener("install",event=>event.waitUntil(self.skipWaiting()));
self.addEventListener("activate",event=>event.waitUntil((async()=>{
  await retireShells();
  await self.clients.claim();
})()));
self.addEventListener("message",event=>{
  if(event.origin===self.location.origin&&event.data==="finansas:reset")event.waitUntil(retireShells());
});

function unavailable(){
  const es=self.navigator.language?.toLowerCase().startsWith("es");
  const title=es?"No se pudo conectar":"Unable to connect";
  const help=es?"Comprueba tu conexión y vuelve a la página de ingreso. Si aún no activaste tu cuenta, abre de nuevo la invitación original.":
    "Check your connection and return to the sign-in page. If you have not activated your account, reopen the original invitation.";
  const retry=es?"Volver a intentar":"Try again";
  return new Response(`<!doctype html><html lang="${es?"es":"en"}"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>Finansas · ${title}</title>
    <style>
      body{font:1.2rem/1.55 system-ui,sans-serif;color:#162f46;background:#f2f5f8;margin:0}
      main{max-width:32rem;margin:8vh auto;padding:1rem;overflow-wrap:anywhere}
      h1{font-size:1.6rem}a{display:inline-block;padding:.7rem 1.1rem;background:#08645f;color:white;border-radius:.5rem}
      a:focus{outline:3px solid #285bb4;outline-offset:5px}
    </style><main id="pwa-unavailable"><strong>Sistema Control Finansas</strong>
    <h1>${title}</h1><p>${help}</p><a href="/">${retry}</a></main></html>`,{
      status:503,headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store",
        "Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'",
        "Referrer-Policy":"no-referrer"}
    });
}

const packageName="finansas-register-v1";
const assets=new Set(["/offline","/offline.js","/offline-store.js","/offline-package.js","/offline.css","/quantity.js","/visit-supplies.js","/service-supplies.css","/field-help.css","/field-help.js","/currency-catalog.js",
  "/book-pages.js","/diagnostic-log.js","/report-export.js","/expense-analysis.js","/portraits.js","/icon.png"]);
self.addEventListener("fetch",event=>{
  const {request}=event;
  if(request.method!=="GET")return;
  const url=new URL(request.url);
  if(url.origin!==self.location.origin)return;
  const home=request.mode==="navigate" && ["/","/index.html"].includes(url.pathname);
  if(!home && !assets.has(url.pathname))return;
  event.respondWith(fetch(request,{cache:"no-store"}).catch(async error=>{
    const path=home?"/offline":url.pathname;
    const asset=await caches.match(path,{cacheName:packageName});
    if(asset)return asset;
    if(request.mode==="navigate")return unavailable();
    throw error;
  }));
});
