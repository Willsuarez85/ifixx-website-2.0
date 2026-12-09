import fs from 'fs'; import vm from 'vm';
const code = fs.readFileSync(process.argv[2],'utf8');
function store(){const m=new Map();return{getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),clear:()=>m.clear()}}
// A visit is a path, or { path, newSession, now, referrer }. newSession clears sessionStorage
// (a return visit days later); now fakes the clock for that page load.
function visitAll(visits,{cookie=''}={}){const ss=store(),ls=store();let w;
 for(const raw of visits){const v=typeof raw==='string'?{path:raw}:raw;
  if(v.newSession)ss.clear();
  const u=new URL('https://x.com'+v.path);
  const FakeDate=v.now?class extends Date{static now(){return v.now}}:Date;
  w={sessionStorage:ss,localStorage:ls,location:{pathname:u.pathname,search:u.search}};
  const ctx={window:w,document:{cookie,referrer:v.referrer||''},URLSearchParams,Date:FakeDate,JSON,isFinite,Number,String,decodeURIComponent};
  vm.runInNewContext(code,ctx);}
 return w}
function run(visits,opts){return visitAll(visits,opts).ifixxAttribution.get()}
let fail=0;const t=(n,got,exp)=>{const ok=Object.entries(exp).every(([k,v])=>got[k]===v);if(!ok)fail++;console.log(ok?'PASS':'FAIL',n,ok?'':JSON.stringify(got))};
const DAY=24*60*60*1000;

// Last touch: utm_* always describe one single visit.
t('google -> facebook same session: utm from facebook, the ad click id stays', run(['/deck-repair-south-charlotte?utm_source=google&utm_medium=cpc&utm_campaign=deck&gclid=A','/lp/handyman?utm_source=facebook&utm_medium=social&utm_campaign=handyman']),{gclid:'A',utm_campaign:'handyman',utm_source:'facebook',landing_page:'/lp/handyman'});
t('facebook visit with old google cookie', run(['/lp/handyman?utm_source=facebook&utm_campaign=h'],{cookie:'_gcl_aw=GCL.1.A'}),{gclid:'',utm_source:'facebook'});
t('campaign A -> campaign B both google', run(['/a?utm_source=google&utm_campaign=deck&gclid=A&utm_term=x','/b?utm_source=google&utm_campaign=handy&gclid=B']),{gclid:'B',utm_campaign:'handy',utm_term:''});
t('ad click then internal nav keeps set', run(['/a?utm_source=google&utm_campaign=deck&gclid=A','/contact']),{gclid:'A',utm_campaign:'deck',landing_page:'/a'});
t('no params, cookie only (auto-tag handled by gtag)', run(['/contact'],{cookie:'_gcl_aw=GCL.1.C'}),{gclid:'C'});
const fresh='_gcl_aw=GCL.'+Math.floor(Date.now()/1000+5)+'.C';
t('auditor: new google campaign without gclid does NOT inherit an old cookie click', run(['/lp/handyman?utm_source=google&utm_campaign=nueva'],{cookie:'_gcl_aw=GCL.1.A'}),{gclid:'',utm_campaign:'nueva'});
t('google paid utm without gclid uses the cookie written on that same visit', run(['/a?utm_source=google&utm_medium=cpc&utm_campaign=deck'],{cookie:fresh}),{gclid:'C',utm_campaign:'deck'});
t('google business profile link (organic) never takes the ads cookie', run(['/?utm_source=google&utm_medium=organic&utm_campaign=gbp'],{cookie:fresh}),{gclid:'',utm_campaign:'gbp'});
t('google_ads and adwords sources still accept a same-visit cookie', run(['/a?utm_source=adwords&utm_campaign=x'],{cookie:fresh}),{gclid:'C'});
t('bing visit with google cookie present', run(['/a?utm_source=bing&utm_medium=cpc'],{cookie:fresh}),{gclid:''});
t('gbraid click ignores old cookie', run(['/a?gbraid=G1'],{cookie:'_gcl_aw=GCL.1.C'}),{gclid:'',gbraid:'G1'});

// Ad click record: a later visit with other tags never clears the click id.
t('ad click survives a Business Profile visit days later', run(['/a?utm_source=google&utm_medium=cpc&utm_campaign=deck&gclid=A',{path:'/?utm_source=google&utm_medium=organic&utm_campaign=gbp',newSession:true}]),{gclid:'A',utm_campaign:'gbp',utm_medium:'organic',landing_page:'/'});
t('ad click survives a return visit without tags', run(['/a?utm_source=google&utm_campaign=deck&gclid=A',{path:'/contact',newSession:true}]),{gclid:'A',utm_campaign:'deck'});
t('gbraid click survives a facebook visit, never mixed with a gclid', run(['/a?gbraid=G1',{path:'/b?utm_source=facebook&utm_medium=social',newSession:true}],{cookie:fresh}),{gbraid:'G1',gclid:'',utm_source:'facebook'});
t('a newer click replaces the stored one as a whole set', run(['/a?gclid=A',{path:'/b?wbraid=W2',newSession:true},{path:'/?utm_source=google&utm_medium=organic&utm_campaign=gbp',newSession:true}]),{gclid:'',wbraid:'W2',utm_campaign:'gbp'});
t('an ad click older than 90 days is dropped', run([{path:'/a?gclid=OLD',now:Date.now()-91*DAY},{path:'/?utm_source=google&utm_medium=organic&utm_campaign=gbp',newSession:true}]),{gclid:'',utm_campaign:'gbp'});
t('an ad click within 90 days is kept', run([{path:'/a?gclid=RECENT',now:Date.now()-89*DAY},{path:'/?utm_source=google&utm_medium=organic&utm_campaign=gbp',newSession:true}]),{gclid:'RECENT'});

// First touch, last touch and lead id in the payload.
{
  const w=visitAll([{path:'/blog/deck-care',referrer:'https://www.google.com/'},{path:'/deck-repair-south-charlotte?utm_source=google&utm_medium=cpc&utm_campaign=deck&gclid=A',newSession:true},{path:'/?utm_source=google&utm_medium=organic&utm_campaign=gbp',newSession:true}]);
  const p=w.ifixxAttribution.payload('Test Form');
  const tt=p.touches;
  t('first touch is the first page ever, untagged, with its referrer', tt.first||{}, {landing_page:'/blog/deck-care',referrer:'https://www.google.com/'});
  t('last touch is the Business Profile visit', tt.last||{}, {landing_page:'/',utm_campaign:'gbp',utm_medium:'organic'});
  t('ad click record keeps the ad landing and campaign', tt.ad_click||{}, {landing_page:'/deck-repair-south-charlotte',utm_campaign:'deck',gclid:'A'});
  t('payload sends the ad click id with the last-touch utm', p, {gclid:'A',utm_campaign:'gbp',source:'Test Form'});
  const okId=/^web-[a-z0-9]{8,40}$/.test(p.lead_id)&&w.ifixxAttribution.leadId()===p.lead_id;
  t('payload creates a lead id and keeps it for the thank-you page', {ok:okId}, {ok:true});
  const p2=w.ifixxAttribution.payload('Test Form');
  t('a new submission gets a new lead id', {ok:p2.lead_id!==p.lead_id&&w.ifixxAttribution.leadId()===p2.lead_id}, {ok:true});
}
{
  const w=visitAll(['/contact']);
  const p=w.ifixxAttribution.payload();
  t('no tags and no click: no last touch and no ad click', {last:p.touches.last,ad:p.touches.ad_click}, {last:null,ad:null});
  t('first touch still recorded for an untagged first visit', p.touches.first||{}, {landing_page:'/contact'});
}
process.exit(fail?1:0)
