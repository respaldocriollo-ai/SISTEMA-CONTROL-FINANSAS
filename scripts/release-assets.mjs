// Public files only. The offline allowlist must agree with the service worker.
import {readFileSync,writeFileSync,readdirSync} from "node:fs";
import {createHash} from "node:crypto";
const root=new URL("../public/",import.meta.url);
const paths=["offline","offline.js","offline-store.js","offline-package.js","offline.css","quantity.js","visit-supplies.js","service-supplies.css","field-help.css","field-help.js","icon.png","book-pages.js",
  "diagnostic-log.js","report-export.js","expense-analysis.js","portraits.js","currency-catalog.js"];
const bytes=name=>readFileSync(new URL(name==="offline"?"offline.html":name,root));
const files=Object.fromEntries(paths.map(name=>["/"+name,"sha256-"+createHash("sha256").update(bytes(name)).digest("base64")]));
const hash=createHash("sha256");
for(const name of readdirSync(root).sort().filter(name=>/\.(html|css|js|webmanifest|png|webp)$/.test(name)))
  hash.update(name).update(bytes(name));
const body=JSON.stringify({version:hash.digest("hex"),files},null,2)+"\n";
if(process.argv.includes("--check")){
  if(bytes("release.json").toString()!==body)throw Error("Run node scripts/release-assets.mjs after changing public assets");
}else writeFileSync(new URL("release.json",root),body);
