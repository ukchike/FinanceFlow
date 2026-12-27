const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const A='financeflow-android/app/src/main/assets/';
const core=require('../'+A+'finance-core.js'),S=require('../'+A+'statement-import.js');
function app(){
  const source=fs.readFileSync(A+'index.html','utf8').match(/<script>([\s\S]*?)<\/script>/)[1].split('\nload();')[0];
  const els=new Map(),store=new Map(),el=id=>{if(!els.has(id))els.set(id,{innerHTML:'',style:{},value:'',remove(){},focus(){}});return els.get(id);};
  const RealDate=Date,NOW=new RealDate(2026,11,27,12).getTime();
  class D extends RealDate{constructor(...a){super(...(a.length?a:[NOW]));}static now(){return NOW;}}
  const ctx=vm.createContext({FinanceCore:core,StatementImport:S,console,Date:D,Intl,Set,Map,Math,JSON,window:{},document:{addEventListener(){},getElementById:el},
    localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)},alert(){},confirm:()=>true,prompt:(m,v)=>v,setTimeout:()=>0,clearTimeout(){}});
  for(const f of ['money-tools.js','share-sync.js'])vm.runInContext(fs.readFileSync(A+f,'utf8'),ctx);
  vm.runInContext(source,ctx);
  vm.runInContext(`save=()=>{ffxVer++;};showToast=()=>{};showUndoToast=(m,u)=>{globalThis.undo=u;};render=()=>{};ffxRender=()=>{};showModal=()=>{};
    accounts=[{id:'a',name:'Bank',currency:'NGN'}];pMode='month';pDate=new Date();
    globalThis.X=(date,category,amount,type='expense',more={})=>({id:'x'+txns.length+Math.random(),date,category,amount,type,accountId:'a',description:'d',...more});`,ctx);
  const run=c=>vm.runInContext(c,ctx);run.el=el;return run;
}
const near=(a,b)=>assert.ok(Math.abs(a-b)<0.02,`${a} ≠ ${b}`);

test('left to spend counts yearly, quarterly and weekly budgets at their monthly share',()=>{
  const run=app();
  run(`budgets=[{id:'1',cat:'Food',limit:60000,period:'month',subs:[]},{id:'2',cat:'Housing',limit:1200000,period:'year',subs:[]},
    {id:'3',cat:'Health',limit:90000,period:'quarter',subs:[]},{id:'4',cat:'Transport',limit:12000,period:'week',subs:[]}];
    txns=[];txns.push(X('2026-12-05','Food',20000));`);
  near(run('ffxPacing().limit'),60000+100000+30000+52000);
  near(run('ffxPacing().spent'),20000);
  // Home hero, Budgets summary, widget and zero-based all use the same figure
  near(run(`ffxPlanTotals('month',new Date()).limit`),242000);
  near(run('ffxZeroBased().assigned'),242000);
  near(run(`ffxPlanTotals('year',new Date()).limit`),60000*12+1200000+90000*4+12000*52);
  assert.equal(run(`ffxPlanTotals('month',new Date()).spent`),run('ffxPacing().spent'));
});
test('a big payment inside a yearly budget does not sink the month; exceeding the year does',()=>{
  const run=app();
  run(`budgets=[{id:'2',cat:'Housing',limit:1200000,period:'year',subs:[]}];txns=[];txns.push(X('2026-12-05','Housing',700000));`);
  near(run('ffxPacing().limit'),100000);near(run('ffxPacing().spent'),100000);near(run('ffxPacing().left'),0);
  run(`txns.push(X('2026-02-05','Housing',480000));save()`);           // 1.18M of 1.2M used: still inside the year
  near(run('ffxPacing().limit'),100000);near(run('ffxPacing().left'),0);
  run(`txns.push(X('2026-12-06','Housing',50000));save()`);
  assert.ok(run('ffxPacing().left')<0);
  run(`txns=[];txns.push(X('2026-01-05','Housing',1200000));save()`);  // already used up: nothing left to spend this month
  near(run('ffxPacing().limit'),0);assert.doesNotThrow(()=>run('ffxPulseHTML()'));
});
test('a yearly subcategory limit added under a monthly category stays yearly',()=>{
  const run=app();
  run(`budgets=[{id:'h',cat:'Housing',limit:0,period:'month',subs:[{name:'Electricity',limit:20000}]}];txns=[];nbMode='sub';`);
  run.el('nbc').value='Housing';run.el('nbl').value='1,200,000';run.el('nbPer').value='year';run.el('nbSubSel').value='Rent';
  run('addBudget()');
  assert.equal(run('budgets[0].subs[1].period'),'year');
  near(run('budgetBaseLimit(budgets[0])'),120000);near(run('ffxPacing().limit'),120000);
  assert.equal(run('ffxBudgetPace(budgets[0],"month",pDate).eff'),120000);
  // one already saved with the wrong period can be corrected from the breakdown
  run(`budgets=[{id:'h',cat:'Housing',limit:0,period:'month',subs:[{name:'Rent',limit:1200000}]}];save()`);
  near(run('ffxPacing().limit'),1200000);run(`ffxSetLinePeriod('h','Rent','year')`);near(run('ffxPacing().limit'),100000);
});
test('expected income: totals, plan balance, backup round trip and category rename',()=>{
  const run=app();
  run(`txns=[];txns.push(X('2026-12-01','Salary',500000,'income'));ffx.incomePlans=[{id:'p',cat:'Salary',limit:750000,period:'month'},{id:'q',cat:'Business',limit:1200000,period:'year'}];
    budgets=[{id:'1',cat:'Food',limit:100000,period:'month',subs:[]}];`);
  const t=run(`ffxIncomeTotals('month',new Date())`);near(t.expected,850000);near(t.received,500000);near(t.left,350000);
  assert.match(run(`ffxPlanBalanceHTML('month',new Date())`),/750,000/);
  assert.match(run('ffxPulseHTML()'),/Income this month/);
  assert.equal(run('ffxNormalize(JSON.parse(JSON.stringify(ffxBackupView()))).incomePlans.length'),2);
  assert.throws(()=>run('ffxValidateBackup({incomePlans:{}})'));
  run(`userIC.Salary=['x'];renameCategory('income','Salary','Wages')`);assert.equal(run('ffx.incomePlans[0].cat'),'Wages');
  assert.doesNotThrow(()=>run('ffxIncomeHTML()'));
});
test('statement dates use one order for the whole file, detected from the file',()=>{
  const run=app();
  const o=v=>run(`ffDateOrder(${JSON.stringify(v)},'2026-12-27')`);
  assert.deepEqual({...o(['10/01/2026','10/15/2026'])},{order:'mdy',sure:true});
  assert.deepEqual({...o(['01/10/2026','15/10/2026'])},{order:'dmy',sure:true});
  assert.deepEqual({...o(['10/01/2026','10/02/2026','10/03/2026'])},{order:'mdy',sure:false});
  assert.deepEqual({...o(['01/10/2026','02/10/2026','03/10/2026'])},{order:'dmy',sure:false});
  run(`statementReview={dateOrder:'dmy'}`);assert.equal(run(`statementDate('10/15/2026')`),null);assert.equal(run(`statementDate('01/10/2026')`),'2026-10-01');
  run(`statementReview={dateOrder:'mdy'}`);assert.equal(run(`statementDate('10/01/2026')`),'2026-10-01');
  run(`window._uploadAcc='a';txns=[];const rows=[['Date','Description','Debit','Credit'],['10/01/2026','A','10',''],['10/15/2026','B','20','']];
    statementReview={rows,header:0,mapping:StatementImport.mapping(rows[0]),name:'b.csv',dateOrder:'dmy',polarity:'explicit',review:[]};reviewStatement();`);
  assert.equal(run(`statementReview.review.map(r=>r.tx.date).join()`),'2026-10-01,2026-10-15');
});
test('swapped dates from an old import are found, fixed and undoable; correct files are left alone',()=>{
  const run=app();
  // what the old importer stored for a month-first October statement
  run(`txns=[];for(let d=1;d<=31;d++){const p=n=>String(n).padStart(2,'0');txns.push(X(d<=12?'2026-'+p(d)+'-10':'2026-10-'+p(d),'Food',100,'expense',{importBatchId:'B',statementRow:d+1}));}
    importHistory=[{id:'B',filename:'oct.csv',importedAt:'2026-11-02T10:00:00Z',count:31}];`);
  assert.equal(run('txns[0].date'),'2026-01-10');
  assert.equal(run('ffDateSuspectCount()'),11);          // 10 Oct reads the same either way
  assert.match(run('ffDatesHTML()'),/10 Jan 2026.*1 Oct 2026/s);
  run('ffDatesFix(0)');
  assert.equal(run(`txns.every((t,i)=>t.date==='2026-10-'+String(i+1).padStart(2,'0'))`),true);
  assert.equal(run('ffDateSuspectCount()'),0);
  run('undo()');assert.equal(run('txns[0].date'),'2026-01-10');
  // a correct day-first year of transactions, newest first
  run(`txns=[];let d=new Date(2026,10,30);for(let i=0;i<200;i++){txns.push(X(toLocalISODate(d),'Food',1,'expense',{importBatchId:'C',statementRow:i}));d.setDate(d.getDate()-(i%3));}save()`);
  assert.equal(run('ffDateSuspectCount()'),0);
  // typed by hand on 1 Oct but stored as 10 Jan; a genuine backdated entry is ignored
  run(`txns=[];const at=new Date(2026,9,1,9).getTime().toString(36)+'abcde';txns.push(X('2026-01-10','Food',1,'expense',{id:at}),X('2026-03-07','Food',1,'expense',{id:at.slice(0,8)+'zzzzz'}));save()`);
  assert.equal(run('ffDateSuspectCount()'),1);
  run('ffDatesKeep(0)');assert.equal(run('ffDateSuspectCount()'),0);
});
