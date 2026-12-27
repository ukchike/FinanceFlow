'use strict';
// Shared projects & budgets: end-to-end encrypted sync through the user's own relay
// (see /sync-server). Everything that leaves the phone is AES-GCM encrypted with a key that only
// travels inside invite codes. Other people's entries live in ffx.foreign (never in txns) and are
// merged only into the math of the shared project / budget.

const FFS_ROLES={owner:"Owner",editor:"Editor",viewer:"Viewer"};
let ffsBusy=false,ffsTimer=null,ffsN=0,ffsUI={};

const ffsSpaces=()=>ffx.spaces||(ffx.spaces=[]);
const ffsForeign=()=>ffx.foreign||(ffx.foreign={});
const ffsSpace=id=>ffsSpaces().find(s=>s.id===id);
const ffsAvailable=()=>{try{const net=window.Android?(window.Android.syncAvailable?window.Android.syncAvailable():false):(window.FFS_TEST||location.protocol==="https:");return !!net&&!!(window.crypto&&crypto.subtle);}catch(e){return false;}};
const ffsMyLabel=()=>(profile&&profile.name&&profile.name.trim())||"Me";

// ── crypto ──
const ffsB64=u8=>{let s="";for(const b of u8)s+=String.fromCharCode(b);return btoa(s).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");};
const ffsUnB64=s=>{s=String(s).replace(/-/g,"+").replace(/_/g,"/");while(s.length%4)s+="=";const r=atob(s),u=new Uint8Array(r.length);for(let i=0;i<r.length;i++)u[i]=r.charCodeAt(i);return u;};
const ffsKeyCache={};
async function ffsKey(b64){return ffsKeyCache[b64]||(ffsKeyCache[b64]=await crypto.subtle.importKey("raw",ffsUnB64(b64),"AES-GCM",false,["encrypt","decrypt"]));}
async function ffsEnc(keyB64,obj){
  const iv=crypto.getRandomValues(new Uint8Array(12)),ct=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv},await ffsKey(keyB64),new TextEncoder().encode(JSON.stringify(obj))));
  const out=new Uint8Array(12+ct.length);out.set(iv);out.set(ct,12);return ffsB64(out);
}
async function ffsDec(keyB64,text){
  try{const u=ffsUnB64(text),pt=await crypto.subtle.decrypt({name:"AES-GCM",iv:u.slice(0,12)},await ffsKey(keyB64),u.slice(12));return JSON.parse(new TextDecoder().decode(pt));}catch(e){return null;}
}
const ffsHash=o=>{const s=JSON.stringify(o);let h=5381;for(let i=0;i<s.length;i++)h=((h<<5)+h+s.charCodeAt(i))|0;return String(h);};

// ── network ──
function ffsCall(url,op,body){
  const u=String(url||"").replace(/\/+$/,"")+"/v1/"+op,payload=JSON.stringify(body||{});
  return new Promise(resolve=>{
    const done=txt=>{let r;try{r=JSON.parse(txt);}catch(e){r={ok:false,error:"network",message:"Can't reach the server"};}resolve(r);};
    if(window.Android&&window.Android.syncCall){const cb="ffsCb"+(++ffsN)+"_"+Date.now().toString(36);window[cb]=t=>{delete window[cb];done(t);};window.Android.syncCall(u,payload,cb);return;}
    fetch(u,{method:"POST",headers:{"content-type":"application/json"},body:payload}).then(r=>r.text()).then(done).catch(()=>done(""));
  });
}
const ffsRoleLabel=r=>FFS_ROLES[r]||r;

// ── what gets shared ──
function ffsObject(sp){
  if(sp.kind==="project"){const p=projects.find(x=>x.id===sp.localId);return p?{k:"project",name:p.name,budget:Number(p.budget)||0,status:p.status,startDate:p.startDate||"",expectedEndDate:p.expectedEndDate||"",description:p.description||""}:null;}
  const b=budgets.find(x=>x.id===sp.localId);return b?{k:"budget",cat:b.cat,limit:Number(b.limit)||0,period:b.period||"month",subs:(b.subs||[]).map(s=>({name:s.name,limit:Number(s.limit)||0,...(s.period?{period:s.period}:{})}))}:null;
}
function ffsOwnEntries(sp){
  const out={};
  // Entries that already existed when you joined someone else's space stay private (baseline).
  const excl=sp.baseline?new Set(sp.baseline):null;
  if(sp.kind==="project"){txns.forEach(t=>{if(!(excl&&excl.has(t.id))&&t.projectId===sp.localId&&!t.private&&!t.foreign&&!t.sharedFrom)out[t.id]=ffsPack(t);});}
  else{const b=budgets.find(x=>x.id===sp.localId);if(b)txns.forEach(t=>{if(!(excl&&excl.has(t.id))&&t.type==="expense"&&t.category===b.cat&&!t.private&&!t.foreign&&!t.sharedFrom)out[t.id]=ffsPack(t);});}
  return out;
}
const ffsPack=t=>({d:t.date,a:Number(t.amount)||0,ty:t.type,c:t.category||"",sc:t.subcategory||"",ds:t.description||"",f:t.funding?1:0,cur:(accounts.find(a=>a.id===t.accountId)||{}).currency||currency.code});
function ffsUnpack(sp,id,o,author){
  if(!o||!FinanceCore.date(o.d)||!Number.isFinite(o.a)||o.a<=0||(o.ty!=="expense"&&o.ty!=="income"))return null;
  // Amounts in another currency are converted with the account rate of the sender; we only trust same-currency.
  return{id:"f_"+id,fid:id,foreign:true,spaceId:sp.id,author,date:o.d,amount:o.a,type:o.ty,category:String(o.c||"").slice(0,60),subcategory:String(o.sc||"").slice(0,60),description:String(o.ds||"").slice(0,200),funding:!!o.f,cur:o.cur||"",accountId:""};
}
function ffsAuthorName(sp,mid){const m=(sp.members||[]).find(x=>x.id===mid);return m?m.label:"Someone";}

// Foreign entries for a shared project/budget, ready to merge into totals.
function ffsForeignFor(sp){
  const store=ffsForeign()[sp.id]||{},out=[];
  for(const id of Object.keys(store)){const e=store[id];const t=ffsUnpack(sp,id,e.o,e.by);if(!t)continue;if(t.cur&&t.cur!==currency.code)continue;t.authorName=ffsAuthorName(sp,e.by);if(sp.kind==="project")t.projectId=sp.localId;out.push(t);}
  return out;
}
function ffsOtherCurrency(sp){const store=ffsForeign()[sp.id]||{};return Object.values(store).filter(e=>e&&e.o&&e.o.cur&&e.o.cur!==currency.code).length;}
function ffsProjectForeign(pid){const sp=ffsSpaces().find(s=>s.kind==="project"&&s.localId===pid);return sp?ffsForeignFor(sp):[];}
function ffsBudgetForeignSpent(cat,sub,startStr,endStr){
  let sum=0;
  for(const sp of ffsSpaces()){
    if(sp.kind!=="budget")continue;const b=budgets.find(x=>x.id===sp.localId);if(!b||b.cat!==cat)continue;
    for(const t of ffsForeignFor(sp)){if(t.type!=="expense"||t.date<startStr||t.date>endStr)continue;if(sub&&t.subcategory!==sub)continue;sum+=t.amount;}
  }
  return sum;
}
const ffsSharedProject=pid=>ffsSpaces().find(s=>s.kind==="project"&&s.localId===pid)||null;
const ffsSharedBudget=bid=>ffsSpaces().find(s=>s.kind==="budget"&&s.localId===bid)||null;

// ── create / invite / join ──
async function ffsCreate(kind,localId){
  if(!ffsAvailable())return alert("Sharing needs the Full app version and an internet connection.");
  const url=(ffx.prefs.syncUrl||"").trim();
  if(!url){alert("First enter your sync server address (Settings → Shared spaces).");closeSettings&&closeSettings();openTool("share");return;}
  const dup=ffsSpaces().find(s=>s.kind===kind&&s.localId===localId);if(dup){openTool("share");return;}
  const local=kind==="project"?projects.find(p=>p.id===localId):budgets.find(b=>b.id===localId);if(!local)return;
  const name=kind==="project"?local.name:local.cat;
  const key=ffsB64(crypto.getRandomValues(new Uint8Array(32)));
  const meta=await ffsEnc(key,{kind,name});
  const r=await ffsCall(url,"create",{meta,label:await ffsEnc(key,{n:ffsMyLabel()})});
  if(!r.ok)return alert(r.message||"Couldn't create the shared space.");
  ffsSpaces().push({id:r.gid,url,token:r.token,mid:r.mid,role:"owner",key,kind,localId,name,cursor:0,members:[{id:r.mid,role:"owner",label:ffsMyLabel(),revoked:false}],sent:{},objHash:"",lastSync:0,error:""});
  ffxSave();
  await ffsSyncSpace(ffsSpace(r.gid));
  ffsUI.openSpace=r.gid;openTool("share");
  showToast("👥 Shared. Now invite someone.","green");
}
async function ffsMakeInvite(spaceId,role){
  const sp=ffsSpace(spaceId);if(!sp||sp.role!=="owner")return;
  const r=await ffsCall(sp.url,"invite",{token:sp.token,role});
  if(!r.ok)return alert(r.message||"Couldn't create the invite.");
  const code="FF1."+ffsB64(new TextEncoder().encode(JSON.stringify({u:sp.url,g:r.gid,i:r.inviteId,s:r.secret,k:sp.key,n:sp.name,t:sp.kind,r:role})));
  const what=sp.kind==="project"?"project":"budget";
  ffsUI.invite={spaceId,role,code,expiresAt:r.expiresAt};ffxRender();
}
function ffsInviteText(code,sp){
  return "Join my "+(sp.kind==="project"?"project":"budget")+" “"+sp.name+"” on FinanceFlow.\nOpen FinanceFlow → Settings → Shared spaces → Join, and paste this code (valid 7 days, works once):\n\n"+code;
}
function ffsParseCode(text){
  const m=String(text||"").match(/FF1\.([A-Za-z0-9_-]{20,})/);if(!m)return null;
  try{const o=ffSafeDeep(JSON.parse(new TextDecoder().decode(ffsUnB64(m[1]))));if(!o||!/^https:\/\//.test(o.u)&&!window.FFS_TEST)return null;if(!o.g||!o.i||!o.s||!o.k)return null;return o;}catch(e){return null;}
}
async function ffsJoin(text){
  if(!ffsAvailable())return alert("Sharing needs the Full app version and an internet connection.");
  const o=ffsParseCode(text);if(!o)return alert("That doesn't look like a FinanceFlow invite code.");
  if(ffsSpace(o.g))return alert("You're already in this shared space.");
  const r=await ffsCall(o.u,"join",{gid:o.g,inviteId:o.i,secret:o.s,label:await ffsEnc(o.k,{n:ffsMyLabel()})});
  if(!r.ok)return alert(r.message||"Couldn't join.");
  const meta=ffSafeDeep(await ffsDec(o.k,r.meta)||{kind:o.t,name:o.n});
  const kind=meta.kind==="budget"?"budget":"project",name=String(meta.name||o.n||"Shared").slice(0,80);
  // Merge: link to an existing local project/budget of the same name instead of duplicating it.
  let localId=null;
  const existing=kind==="project"?projects.find(p=>p.name.trim().toLowerCase()===name.trim().toLowerCase()):budgets.find(b=>b.cat.trim().toLowerCase()===name.trim().toLowerCase());
  if(existing&&confirm("You already have a "+kind+" called “"+name+"”.\n\nOK = merge it with the shared one (your existing entries become shared too).\nCancel = add the shared one as a separate "+kind+".")){localId=existing.id;}
  const sp={id:o.g,url:o.u,token:r.token,mid:r.mid,role:r.role,key:o.k,kind,localId:localId||"",needBaseline:!localId,name,cursor:0,members:[],sent:{},objHash:"",lastSync:0,error:"",pendingCreate:!localId,merged:!!localId};
  ffsSpaces().push(sp);ffxSave();
  await ffsSyncSpace(sp);
  ffsUI.openSpace=sp.id;ffsUI.joinText="";openTool("share");
  showToast("👥 Joined “"+name+"”","green");
}

// ── applying what others changed ──
function ffsApplyObject(sp,o){
  if(!o||sp.role==="owner")return;
  if(sp.kind==="project"){
    let p=projects.find(x=>x.id===sp.localId);
    if(!p){p={id:uid(),name:o.name,budget:0,status:"active",fundedAmount:0,startDate:toLocalISODate(new Date()),createdAt:new Date().toISOString()};projects.push(p);sp.localId=p.id;}
    p.name=String(o.name||p.name).slice(0,80);p.budget=Math.max(0,Number(o.budget)||0);
    if(["active","paused","completed","cancelled"].includes(o.status))p.status=o.status;
    if(FinanceCore.date(o.startDate))p.startDate=o.startDate;
    p.expectedEndDate=FinanceCore.date(o.expectedEndDate)?o.expectedEndDate:"";p.description=String(o.description||"").slice(0,300);
    sp.name=p.name;
  }else{
    let b=budgets.find(x=>x.id===sp.localId);
    if(!b){b=budgets.find(x=>x.cat===o.cat);if(b)sp.localId=b.id;}
    if(!b){b={id:uid(),cat:o.cat,limit:0,period:"month",subs:[]};budgets.push(b);sp.localId=b.id;b.rolloverStart=getRangeFor("month",new Date()).startStr;b.rolloverPeriod="month";}
    b.limit=Math.max(0,Number(o.limit)||0);if(PERIOD_LABELS[o.period])b.period=o.period;
    if(Array.isArray(o.subs)&&o.subs.length)b.subs=o.subs.map(s=>({name:String(s.name).slice(0,60),limit:Math.max(0,Number(s.limit)||0),...(PERIOD_LABELS[s.period]?{period:s.period}:{})}));
    sp.name=b.cat;
  }
}

// ── one round trip: pull everything new, then push what changed ──
async function ffsSyncSpace(sp){
  if(!sp||!sp.token)return false;
  try{
    let guard=0,incoming=0,more=true;
    while(more&&guard++<30){
      const r=await ffsCall(sp.url,"pull",{token:sp.token,since:sp.cursor});
      if(!r.ok){sp.error=r.error==="unauthorized"?"removed":(r.message||"offline");if(r.error==="unauthorized"){sp.removed=true;}ffxSave();return false;}
      sp.role=r.role;sp.members=await Promise.all((r.members||[]).map(async m=>({id:m.id,role:m.role,revoked:m.revoked,label:ffSafeStr(String(((await ffsDec(sp.key,m.label))||{}).n||"Member").slice(0,40))})));
      const store=ffsForeign()[sp.id]||(ffsForeign()[sp.id]={});
      for(const it of r.items){
        const o=ffSafeDeep(await ffsDec(sp.key,it.payload));
        if(it.kind==="tx"){
          if(it.author===sp.mid)continue;
          if(it.deleted||!o){delete store[it.id];continue;}
          if(!store[it.id])incoming++;
          store[it.id]={o,by:it.author};
        }else if(it.kind==="project"||it.kind==="budget"){
          if(o&&!it.deleted){const h=ffsHash(o);if(h!==sp.objHash){sp.objHash=h;ffsApplyObject(sp,o);}}
        }
      }
      sp.cursor=r.cursor;more=!!r.more;
    }
    // push local changes
    const items=[],sentNow=Object.assign({},sp.sent);
    if(sp.role==="owner"){const obj=ffsObject(sp);if(obj){const h=ffsHash(obj);if(h!==sp.objHash){items.push({id:"obj",kind:sp.kind,payload:await ffsEnc(sp.key,obj),_h:h});}}}
    if(sp.needBaseline&&sp.localId){sp.baseline=Object.keys(ffsOwnEntries(sp));sp.needBaseline=false;}
    if(sp.role!=="viewer"&&sp.localId){
      const own=ffsOwnEntries(sp);
      for(const id of Object.keys(own)){const h=ffsHash(own[id]);if(sp.sent[id]!==h)items.push({id,kind:"tx",payload:await ffsEnc(sp.key,own[id]),_h:h});}
      for(const id of Object.keys(sp.sent)){if(!own[id])items.push({id,kind:"tx",payload:await ffsEnc(sp.key,{gone:1}),deleted:true,_h:null});}
    }
    for(let i=0;i<items.length;i+=100){
      const chunk=items.slice(i,i+100),r=await ffsCall(sp.url,"push",{token:sp.token,items:chunk.map(c=>({id:c.id,kind:c.kind,payload:c.payload,deleted:!!c.deleted}))});
      if(!r.ok){sp.error=r.message||"offline";ffxSave();return false;}
      const rej=new Set(r.rejected||[]);
      chunk.forEach(c=>{if(c.id==="obj"){if(!rej.has("obj"))sp.objHash=c._h;return;}if(c.deleted)delete sentNow[c.id];else if(!rej.has(c.id))sentNow[c.id]=c._h;});
      if(r.seq!==null&&r.seq!==undefined&&r.seq>sp.cursor){/* our own writes come back on the next pull; cursor stays so others' interleaved items aren't skipped */}
    }
    sp.sent=sentNow;sp.error="";sp.lastSync=Date.now();ffxSave();
    if(incoming>0){try{pushNotif("share:"+sp.id+":"+Date.now(),"share","👥 "+sp.name,incoming+" new shared entr"+(incoming===1?"y":"ies"),"");}catch(e){}}
    return true;
  }catch(e){sp.error="offline";return false;}
}
async function ffsSyncAll(manual){
  if(ffsBusy||!ffsAvailable()||!ffsSpaces().length)return;
  ffsBusy=true;
  try{
    for(const sp of ffsSpaces().slice())await ffsSyncSpace(sp);
    if(manual)showToast("🔄 Shared spaces up to date","green");
  }finally{ffsBusy=false;ffsQuiet=true;try{save();}catch(e){}ffsQuiet=false;ffsRefreshUI();}
}
function ffsRefreshUI(){try{if(typeof render==="function")render();if(ffxView==="share")ffxRender();}catch(e){}}
let ffsQuiet=false;
function ffsSyncSoon(){if(ffsQuiet||!ffsSpaces().length)return;clearTimeout(ffsTimer);ffsTimer=setTimeout(()=>{ffsSyncAll(false);},4000);}
function ffsStart(){
  if(ffsStart.done)return;ffsStart.done=true;
  setInterval(()=>{if(!document.hidden)ffsSyncAll(false);},60000);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)ffsSyncSoon();});
  setTimeout(()=>ffsSyncAll(false),2500);
}

// ── management ──
async function ffsSetRole(spaceId,member,role){
  const sp=ffsSpace(spaceId);if(!sp)return;
  if(role==="revoke"&&!confirm("Remove this person from the shared "+sp.kind+"? They'll stop seeing new entries."))return;
  const r=await ffsCall(sp.url,"member",{token:sp.token,member,role});
  if(!r.ok)return alert(r.message||"Couldn't change that.");
  await ffsSyncSpace(sp);ffxRender();
}
async function ffsLeave(spaceId){
  const sp=ffsSpace(spaceId);if(!sp)return;
  const owner=sp.role==="owner";
  if(!confirm(owner?"Stop sharing “"+sp.name+"”? It will be removed for everyone. Everyone keeps their own entries.":"Leave “"+sp.name+"”? You keep your own entries; other people's entries disappear from your totals."))return;
  if(!sp.removed)await ffsCall(sp.url,owner?"destroy":"leave",{token:sp.token});
  ffx.spaces=ffsSpaces().filter(s=>s.id!==spaceId);delete ffsForeign()[spaceId];ffxSave();ffsUI.openSpace=null;
  save();render();ffxRender();
}
function ffsTogglePrivate(id,on){const t=txns.find(x=>x.id===id);if(!t)return;if(on)t.private=true;else delete t.private;save();}
function ffsSetUrl(v){ffx.prefs.syncUrl=String(v||"").trim().replace(/\/+$/,"");ffxSave();}
async function ffsTestUrl(){
  const url=(ffx.prefs.syncUrl||"").trim();if(!/^https:\/\//.test(url)&&!window.FFS_TEST)return alert("The address must start with https://");
  ffsUI.test="…";ffxRender();
  const r=await ffsCall(url,"nothing",{});
  ffsUI.test=r&&r.error==="unknown_operation"?"ok":"bad";ffxRender();
}

// ── screens ──
function ffsEditExtra(t){
  if(!t||t.foreign)return"";
  if(!(ffsSpaces().length))return"";
  const shared=ffsSpaces().some(sp=>(sp.kind==="project"&&t.projectId===sp.localId)||(sp.kind==="budget"&&t.type==="expense"&&(budgets.find(b=>b.id===sp.localId)||{}).cat===t.category));
  if(!shared)return"";
  return`<label class="flex g6 fz11 mb10"><input type="checkbox" ${t.private?"checked":""} onchange="ffsTogglePrivate('${escJs(t.id)}',this.checked)"> 🔒 Keep this entry private (don't share it)</label>`;
}
function ffsShareButton(kind,localId){
  const sp=kind==="project"?ffsSharedProject(localId):ffsSharedBudget(localId);
  if(sp)return`<button class="btn btn-g btn-sm" onclick="ffsUI.openSpace='${escJs(sp.id)}';openTool('share')">👥 Shared · ${(sp.members||[]).filter(m=>!m.revoked).length||1}</button>`;
  return`<button class="btn btn-g btn-sm" onclick="${ffsAvailable()?`ffsCreate('${kind}','${escJs(localId)}')`:`alert('Sharing needs the Full app version.')`}">👥 Share</button>`;
}
function ffsStatusLine(sp){
  if(sp.removed)return`<span class="red">You were removed from this space</span>`;
  if(sp.error)return`<span class="red">⚠ ${esc(sp.error)}</span>`;
  return sp.lastSync?"Synced "+new Date(sp.lastSync).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"}):"Not synced yet";
}
function ffsSpaceHTML(sp){
  const members=(sp.members||[]).filter(m=>!m.revoked),owner=sp.role==="owner";
  const inv=ffsUI.invite&&ffsUI.invite.spaceId===sp.id?ffsUI.invite:null;
  const oc=ffsOtherCurrency(sp);
  return`<div class="card mb8">${oc?`<div class="msg msg-err fz11 mb8" style="display:block">${oc} shared entr${oc===1?"y is":"ies are"} in another currency and not counted in your totals.</div>`:""}<div class="flex-b"><div style="min-width:0"><div class="fz13 fw8 ellip">${sp.kind==="project"?"📁":"🎯"} ${esc(sp.name)}</div><div class="fz10 muted">${esc(ffsRoleLabel(sp.role))} · ${ffsStatusLine(sp)}</div></div><button class="btn btn-g btn-sm" onclick="ffsUI.openSpace=${ffsUI.openSpace===sp.id?"null":`'${escJs(sp.id)}'`};ffxRender()">${ffsUI.openSpace===sp.id?"Hide":"Open"}</button></div>
  ${ffsUI.openSpace===sp.id?`<div class="mt8">
    <div class="fz11 fw7 mb6">People</div>
    ${members.map(m=>`<div class="ffx-row"><div style="min-width:0"><div class="fz12 fw6 ellip">${esc(m.label)}${m.id===sp.mid?" (you)":""}</div><div class="fz10 muted">${esc(ffsRoleLabel(m.role))}</div></div>${owner&&m.role!=="owner"?`<div class="flex g6"><button class="btn btn-g btn-sm" onclick="ffsSetRole('${escJs(sp.id)}','${escJs(m.id)}','${m.role==="editor"?"viewer":"editor"}')">Make ${m.role==="editor"?"viewer":"editor"}</button><button class="btn btn-rd btn-sm" onclick="ffsSetRole('${escJs(sp.id)}','${escJs(m.id)}','revoke')">Remove</button></div>`:""}</div>`).join("")}
    ${owner?`<div class="flex g6 mt8"><button class="btn btn-p" style="flex:1;justify-content:center" onclick="ffsMakeInvite('${escJs(sp.id)}','editor')">+ Invite editor</button><button class="btn btn-g" style="flex:1;justify-content:center" onclick="ffsMakeInvite('${escJs(sp.id)}','viewer')">+ Invite viewer</button></div>`:""}
    ${inv?`<div class="msg msg-ok mt8" style="display:block"><div class="fz11 fw7 mb6">Invite for a ${esc(inv.role)} — works once, valid 7 days</div><div class="fz10" style="word-break:break-all;max-height:70px;overflow:auto;user-select:all">${esc(inv.code)}</div><button class="btn btn-p w100 mt8" style="justify-content:center" onclick="ffxShareText(ffsInviteText(ffsUI.invite.code,ffsSpace('${escJs(sp.id)}')))">Send via WhatsApp / Messages</button></div>`:""}
    <div class="fz10 muted mt8">${sp.role==="viewer"?"You can see this "+sp.kind+" but not add to it.":"Entries you add to this "+sp.kind+" are shared automatically. Mark an entry private in its edit screen to keep it to yourself."}</div>
    <button class="btn btn-rd btn-sm w100 mt8" style="justify-content:center" onclick="ffsLeave('${escJs(sp.id)}')">${owner?"Stop sharing":"Leave"}</button>
  </div>`:""}</div>`;
}
function ffsShareHTML(){
  if(!ffsAvailable())return`<div class="card tac" style="padding:22px"><div style="font-size:34px">👥</div><div class="fz13 fw7 mt8">Sharing needs the Full app (or the web app)</div><div class="fz11 muted mt4">Install the Full version (it has internet access) to share projects and budgets with family.</div></div>`;
  const url=ffx.prefs.syncUrl||"",spaces=ffsSpaces();
  return`<div class="fz11 muted mb10">Share a project or budget with family. Everyone needs FinanceFlow. Entries are end-to-end encrypted — the server can't read them.</div>
  <div class="card mb8"><div class="fz12 fw7 mb6">Sync server</div><input class="inp mb6" id="ffsUrl" value="${esc(url)}" placeholder="https://financeflow-sync.yourname.workers.dev" autocapitalize="off" autocorrect="off" onchange="ffsSetUrl(this.value)"><div class="flex g6"><button class="btn btn-g btn-sm" onclick="ffsSetUrl($('ffsUrl').value);ffsTestUrl()">Test connection</button><span class="fz11 ${ffsUI.test==="ok"?"green":"red"}">${ffsUI.test==="ok"?"✓ Connected":ffsUI.test==="bad"?"✗ Not a FinanceFlow server":ffsUI.test==="…"?"Checking…":""}</span></div><div class="fz10 muted mt6">The owner sets this up once; people you invite get it automatically from the invite.</div></div>
  <div class="card mb8"><div class="fz12 fw7 mb6">Join with an invite</div><textarea class="inp mb6" id="ffsJoin" rows="2" placeholder="Paste the invite message or code (FF1.…)">${esc(ffsUI.joinText||"")}</textarea><button class="btn btn-p w100" style="justify-content:center" onclick="ffsJoin($('ffsJoin').value)">Join</button></div>
  <div class="flex-b mb6"><div class="fz12 fw7">Your shared spaces</div>${spaces.length?`<button class="btn btn-g btn-sm" onclick="ffsSyncAll(true)">🔄 Sync now</button>`:""}</div>
  ${spaces.map(ffsSpaceHTML).join("")||`<div class="card tac fz11 muted" style="padding:18px">Nothing shared yet. Open a project or a budget and tap 👥 Share.</div>`}`;
}
