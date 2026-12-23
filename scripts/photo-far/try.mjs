import {createServer} from "node:http";import {readFile} from "node:fs/promises";import {execFileSync} from "node:child_process";import {createRequire} from "node:module";import {join,extname} from "node:path";
const pw=createRequire(import.meta.url)("playwright"),root=process.cwd()+"/",T={".html":"text/html",".js":"text/javascript",".mjs":"text/javascript",".css":"text/css",".json":"application/json"};
const old={};if(process.env.OLD)for(const f of["index.html","map3d.js"])old[f]=execFileSync("git",["-C",root,"show","origin/main:"+f],{maxBuffer:1e8});
const s=createServer(async(q,r)=>{let p=decodeURIComponent(new URL(q.url,"http://x").pathname).slice(1)||"index.html";try{const b=old[p]||await readFile(join(root,p));r.writeHead(200,{"content-type":T[extname(p)]||"application/octet-stream"}).end(b)}catch{r.writeHead(404).end()}});await new Promise(o=>s.listen(0,"127.0.0.1",o));
const b=await pw[process.env.BROWSER||"webkit"].launch();const PHONE = {
  viewport: { width: 430, height: 932 }, deviceScaleFactor: 2, hasTouch: true, ...(true ? { isMobile: true } : {}),
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  geolocation: { latitude: 50.1163, longitude: -122.9574 },   // Whistler village
  permissions: ["geolocation"], locale: "en-CA", timezoneId: "America/Vancouver",
  // The app's offline helper (sw.js) would fetch outside on its own, past the cut-off below (in WebKit).
  serviceWorkers: "block",
};
const ALLOWED=new Set(["ibasemaps-api.arcgis.com","tile.openstreetmap.org","tiles.openfreemap.org"]);
const phone=async()=>{const ctx=await b.newContext(PHONE);await ctx.route("**/*",r=>{const u=new URL(r.request().url());if(u.hostname==="localhost"||ALLOWED.has(u.hostname)||/data:|blob:/.test(u.protocol))return r.continue();return r.abort()});const page=await ctx.newPage();return{ctx,page,errors:[]}};
const step=async(p,sp,n,f)=>{const t=Date.now();try{await f();console.log("ok  ",sp,n,Date.now()-t+"ms")}catch(e){console.log("FAIL",sp,n,String(e.message).split("\n")[0])}};
const m=await import(root+"scripts/photo-far/check.mjs");await m.photoFarCheck({phone,step,SITE:`http://localhost:${s.address().port}/`,SPORTS:["mtb"],root:process.env.OLD?"/tmp/oldroot":root}).catch(e=>console.log("ERR",e.message));process.exit(0)
