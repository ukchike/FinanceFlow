// Two/three-phone sharing test. Run manually (not part of node --test). Needs the sync worker running: `cd sync-server && npx wrangler dev --local --port 8787`.
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const SYNC=process.env.SYNC_URL||'http://127.0.0.1:8787';
(async()=>{
  const root=path.resolve('financeflow-android/app/src/main/assets');
  const server=http.createServer((req,res)=>{const f=path.join(root,req.url==='/'?'index.html':req.url.split('?')[0]);try{res.setHeader('Content-Type',f.endsWith('.js')?'application/javascript':'text/html');res.end(fs.readFileSync(f));}catch(e){res.statusCode=404;res.end();}});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base='http://127.0.0.1:'+server.address().port+'/';
  const browser=await chromium.launch(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{});
  const errors=[];
  const phone=async(name)=>{
    const ctx=await browser.newContext({viewport:{width:390,height:800}}),page=await ctx.newPage();
    page.on('pageerror',e=>errors.push(name+': '+e.message));
    await page.addInitScript(n=>{window.FFS_TEST=true;window.confirm=()=>true;window.alert=m=>{window.__alerts=(window.__alerts||[]).concat(m);};localStorage.setItem('ffd_pro',JSON.stringify({name:n}));localStorage.setItem('ffd_onboard','true');},name);
    await page.goto(base);await page.waitForFunction(()=>typeof ffsCreate==='function'&&document.getElementById('main')&&document.getElementById('main').innerHTML.length>50);
    await page.evaluate(u=>{ffx.prefs.syncUrl=u;ffxSave();},SYNC);
    return page;
  };
  const A=await phone('Ada'),B=await phone('Ben'),C=await phone('Cy');
  try{
    // Ada makes a project with an expense and a private expense
    const pid=await A.evaluate(()=>{projects.push({id:'p1',name:'Wedding',budget:1000,status:'active',fundedAmount:0,startDate:'2026-01-01'});
      accounts=[{id:'cash',name:'Cash',type:'cash',currency:currency.code}];
      txns.push({id:'a1',date:'2026-11-01',description:'Venue',amount:100,type:'expense',category:'Other',accountId:'cash',projectId:'p1'},
                {id:'a2',date:'2026-11-02',description:'Secret gift',amount:40,type:'expense',category:'Other',accountId:'cash',projectId:'p1',private:true});
      save();return'p1';});
    await A.evaluate(()=>ffsCreate('project','p1'));
    assert.equal(await A.evaluate(()=>ffsSpaces().length),1,'space created '+JSON.stringify(await A.evaluate(()=>window.__alerts)));
    await A.evaluate(()=>ffsMakeInvite(ffsSpaces()[0].id,'editor'));
    const code=await A.evaluate(()=>ffsUI.invite.code);
    assert.ok(code.startsWith('FF1.'));

    // Ben joins: project appears with budget; Ada's shared entry shows, private one doesn't
    await B.evaluate(c=>ffsJoin('Join my project: '+c),code);
    assert.equal(await B.evaluate(()=>projects.length),1,'project created on Ben');
    assert.equal(await B.evaluate(()=>projects[0].name),'Wedding');
    assert.equal(await B.evaluate(()=>projects[0].budget),1000);
    assert.equal(await B.evaluate(()=>ffsProjectForeign(projects[0].id).length),1,'sees only the non-private entry');
    assert.equal(await B.evaluate(()=>ffxProjStats(projects[0]).spent),100);
    assert.equal(await B.evaluate(()=>txns.length),0,"foreign entries stay out of Ben's own transactions");
    // invite is single use
    await C.evaluate(c=>ffsJoin(c),code);assert.equal(await C.evaluate(()=>ffsSpaces().length),0,'used invite rejected');

    // Ben adds an entry; Ada receives it
    await B.evaluate(()=>{accounts=[{id:'cash',name:'Cash',type:'cash',currency:currency.code}];txns.push({id:'b1',date:'2026-11-03',description:'Cake',amount:50,type:'expense',category:'Other',accountId:'cash',projectId:projects[0].id});save();});
    await B.evaluate(()=>ffsSyncAll(false));await A.evaluate(()=>ffsSyncAll(false));
    assert.equal(await A.evaluate(()=>ffxProjStats(projects[0]).spent),190,'Ada total = 100 + 40 private + 50 from Ben');
    assert.equal(await B.evaluate(()=>ffxProjStats(projects[0]).spent),150,'Ben total = 100 from Ada + 50 own (not Ada\'s private)');
    assert.equal(await A.evaluate(()=>txns.length),2);
    assert.ok(await A.evaluate(()=>ffsForeignFor(ffsSpaces()[0])[0].authorName)==='Ben');

    // Edit + delete propagate
    await B.evaluate(()=>{txns.find(t=>t.id==='b1').amount=70;save();});await B.evaluate(()=>ffsSyncAll(false));await A.evaluate(()=>ffsSyncAll(false));
    assert.equal(await A.evaluate(()=>ffxProjStats(projects[0]).spent),210,'edit propagates');
    await B.evaluate(()=>{txns=txns.filter(t=>t.id!=='b1');save();});await B.evaluate(()=>ffsSyncAll(false));await A.evaluate(()=>ffsSyncAll(false));
    assert.equal(await A.evaluate(()=>ffxProjStats(projects[0]).spent),140,'delete propagates');

    // Owner edits project budget -> Ben gets it
    await A.evaluate(()=>{projects[0].budget=2000;save();});await A.evaluate(()=>ffsSyncAll(false));await B.evaluate(()=>ffsSyncAll(false));
    assert.equal(await B.evaluate(()=>projects[0].budget),2000,'budget change reaches Ben');

    // Viewer: can see, cannot push
    await A.evaluate(()=>ffsMakeInvite(ffsSpaces()[0].id,'viewer'));const vcode=await A.evaluate(()=>ffsUI.invite.code);
    await C.evaluate(c=>ffsJoin(c),vcode);
    assert.equal(await C.evaluate(()=>ffsSpaces()[0].role),'viewer');
    assert.equal(await C.evaluate(()=>ffxProjStats(projects[0]).spent),100,'viewer sees shared total');
    await C.evaluate(()=>{accounts=[{id:'cash',name:'Cash',type:'cash',currency:currency.code}];txns.push({id:'c1',date:'2026-11-05',description:'x',amount:9,type:'expense',category:'Other',accountId:'cash',projectId:projects[0].id});save();});
    await C.evaluate(()=>ffsSyncAll(false));await A.evaluate(()=>ffsSyncAll(false));
    assert.equal(await A.evaluate(()=>ffxProjStats(projects[0]).spent),140,"viewer's entries are not shared");

    // Backups carry no secrets
    const bk=await A.evaluate(()=>JSON.stringify(backupData().tools));
    assert.ok(!bk.includes('"token"')&&!bk.includes('"key"')&&!bk.includes('foreign'),'backup has no sync secrets');

    // Remove Ben -> locked out
    await A.evaluate(()=>{const sp=ffsSpaces()[0];return ffsSetRole(sp.id,sp.members.find(m=>m.label==='Ben').id,'revoke');});
    await B.evaluate(()=>ffsSyncAll(false));
    assert.equal(await B.evaluate(()=>!!ffsSpaces()[0].removed),true,'removed member is locked out');

    // Shared budget
    await A.evaluate(()=>{budgets.push({id:'bg1',cat:'Groceries',limit:500,period:'month'});save();});
    await A.evaluate(()=>ffsCreate('budget','bg1'));
    await A.evaluate(()=>ffsMakeInvite(ffsSpaces().find(s=>s.kind==='budget').id,'editor'));const bcode=await A.evaluate(()=>ffsUI.invite.code);
    await B.evaluate(()=>{ffx.spaces=[];save();});
    await B.evaluate(m=>{accounts=[{id:'cash',name:'Cash',type:'cash',currency:currency.code}];txns.push({id:'old-g',date:m+'-02',description:'Old rice',amount:999,type:'expense',category:'Groceries',accountId:'cash'});save();},await A.evaluate(()=>getRangeFor('month',new Date('2026-11-15')).startStr.slice(0,7)));
    await B.evaluate(c=>ffsJoin(c),bcode);
    assert.equal(await B.evaluate(()=>budgets.some(b=>b.cat==='Groceries'&&b.limit===500)),true,'budget created on Ben');
    const month=await A.evaluate(()=>getRangeFor('month',new Date('2026-11-15')).startStr.slice(0,7));
    await B.evaluate(m=>{accounts=[{id:'cash',name:'Cash',type:'cash',currency:currency.code}];txns.push({id:'bg-t',date:m+'-10',description:'Rice',amount:120,type:'expense',category:'Groceries',accountId:'cash'});save();},month);
    await B.evaluate(()=>ffsSyncAll(false));await A.evaluate(()=>ffsSyncAll(false));
    assert.equal(await A.evaluate(m=>getSpent('month',new Date(m+'-15T12:00:00'),'Groceries'),month),120,"Ada's budget counts Ben's new grocery spend but not his entries from before joining");
    await B.evaluate(m=>{accounts.push({id:'usd',name:'Dollar card',type:'bank',currency:'USD'});txns.push({id:'usd-t',date:m+'-11',description:'Lunch abroad',amount:50,type:'expense',category:'Groceries',accountId:'usd'});save();},month);
    await B.evaluate(()=>ffsSyncAll(false));await A.evaluate(()=>ffsSyncAll(false));
    assert.equal(await A.evaluate(m=>getSpent('month',new Date(m+'-15T12:00:00'),'Groceries'),month),120,'entries in another currency are not added at face value');
    assert.equal(await A.evaluate(()=>ffsOtherCurrency(ffsSpaces().find(s=>s.kind==='budget'))),1,'and are reported');

    // UI renders
    await A.evaluate(()=>openTool('share'));assert.ok((await A.locator('#toolsPanel').innerText()).includes('Wedding'));
    assert.deepEqual(errors,[],'no page errors');
    console.log('Sharing: create, invite, join/merge, add/edit/delete sync, roles, privacy, removal, shared budgets passed.');
  }finally{await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exit(1)});
