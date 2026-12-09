// Builds the installable web app (iPhone/iPad, any browser) from the same files the Android app
// ships: financeflow-android/app/src/main/assets/* + web/*. Output: dist-web/ (deployed to GitHub Pages).
import fs from "node:fs";import path from "node:path";import crypto from "node:crypto";
const root=path.resolve(path.dirname(new URL(import.meta.url).pathname),"..");
const assets=path.join(root,"financeflow-android/app/src/main/assets"),web=path.join(root,"web"),out=path.join(root,"dist-web");
fs.rmSync(out,{recursive:true,force:true});fs.mkdirSync(path.join(out,"icons"),{recursive:true});
const appFiles=fs.readdirSync(assets).filter(f=>/\.(js|html)$/.test(f)&&f!=="desktop.html");
for(const f of appFiles)fs.copyFileSync(path.join(assets,f),path.join(out,f));
for(const f of fs.readdirSync(path.join(web,"icons")))fs.copyFileSync(path.join(web,"icons",f),path.join(out,"icons",f));
fs.copyFileSync(path.join(web,"manifest.webmanifest"),path.join(out,"manifest.webmanifest"));
let html=fs.readFileSync(path.join(out,"index.html"),"utf8");
// The web app talks to the user's sync server directly (Android uses the native bridge instead).
const csp=html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]*)">/);
if(!csp)throw new Error("CSP meta not found");
// …and needs its own service worker for offline use.
html=html.replace(csp[0],csp[0].replace(/connect-src [^;]*;/,"connect-src 'self' https:;").replace("worker-src 'none'","worker-src 'self'"));
const head=`<link rel="manifest" href="manifest.webmanifest">
<meta name="theme-color" content="#0b0e1a">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black">
<meta name="apple-mobile-web-app-title" content="FinanceFlow">
<link rel="apple-touch-icon" href="icons/apple-touch-icon.png">
<link rel="icon" type="image/png" sizes="192x192" href="icons/icon-192.png">`;
if(!html.includes("</head>"))throw new Error("no </head>");
html=html.replace("</head>",head+"\n</head>");
html=html.replace("</body>",`<script>if("serviceWorker" in navigator&&(location.protocol==="https:"||location.hostname==="localhost"))navigator.serviceWorker.register("sw.js").catch(()=>{});</script>\n</body>`);
fs.writeFileSync(path.join(out,"index.html"),html);
const files=["./","index.html","manifest.webmanifest",...appFiles.filter(f=>f!=="index.html"),...fs.readdirSync(path.join(out,"icons")).map(f=>"icons/"+f)];
const hash=crypto.createHash("sha256");for(const f of files.slice(1))hash.update(fs.readFileSync(path.join(out,f)));
const sw=fs.readFileSync(path.join(web,"sw.template.js"),"utf8").replace("__VERSION__",hash.digest("hex").slice(0,12)).replace("__FILES__",JSON.stringify(files));
fs.writeFileSync(path.join(out,"sw.js"),sw);
fs.writeFileSync(path.join(out,".nojekyll"),"");
console.log("dist-web:",files.length,"files");
