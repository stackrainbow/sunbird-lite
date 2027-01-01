import fs from 'fs'; import vm from 'vm'; import {execFileSync} from 'child_process'; import assert from 'assert';
const dir=new URL('../sunbird-lite/tweaks/SunbirdLite/',import.meta.url);
const src=fs.readFileSync(new URL('tweak.js',dir),'utf8'), pkg=JSON.parse(fs.readFileSync(new URL('package.json',dir)));
const P={}; for(const p of pkg.prefs) if(p.key) P[p.key]=p.default; P.customRules="https://Reddit.com/=rxddit.com, bsky.app=bskx.app,bad,=x";
const hooks={}, always=[], later=[], onp=[], sw=[], logs=[];
const ctx=vm.createContext({pref:k=>P[k],onPrefs:f=>onp.push(f),onSwitch:f=>sw.push(f),log:(...a)=>logs.push(a.join(' ')),after:(s,f)=>later.push(f),
 hook:(c,s,f)=>{hooks[c+' '+s]=f},always:(c,s,v)=>{const e={c,s,on:true};always.push(e);return b=>{e.on=b}},
 cls:n=>n==='UIPasteboard'?{generalPasteboard:()=>({class:()=>'_UIConcretePasteboard'})}:n==='NSURL'?{URLWithString_:u=>u}:n==='NSURLRequest'?{requestWithURL_:u=>({to:u})}:null});
vm.runInContext(src+';this.T={clean,mirrored,options,linkEdits,applyEdits}',ctx); const T=ctx.T, O=T.options();
// differential
let seed=7; const R=n=>(seed=(seed*1103515245+12345)&0x7fffffff)%n, pick=a=>a[R(a.length)];
const hosts=['x.com','twitter.com','www.x.com','mobile.twitter.com','m.x.com','WWW.X.com','tiktok.com','vm.tiktok.com','www.tiktok.com','abc.tiktok.com','instagram.com','m.instagram.com','mobile.instagram.com','amazon.co.uk','www.amazon.com','smile.amazon.co.jp','amazon.evil.example','youtube.com','youtu.be','google.com','www.google.co.uk','reddit.com','old.reddit.com','www.reddit.com','bsky.app','ebay.de','aliexpress.us','open.spotify.com','notx.com','x.com:443','user@x.com','x.com.','en.wikipedia.org','linkedin.com','facebook.com','é.com'];
const paths=['','/','/a/status/123','/a/status/abc','/@u/video/99','/@u/photo/9','/reel/Ab_1/','/dp/B00/ref=sr_1_1','/s/ref=x/more','/wiki/A_(b)','/watch','/🦆','//x'];
const keys=['utm_source','utm_','t','s','si','v','igsh','ref','ref_x','pd_rd_w','q','ved','gs_lcp','th','%75tm_source','%zz','%FF','','tag','__cft__[0]','hash','spm','feature','q=a=b'];
const text=['hi ','(','[a](','<','"','','see: ','||','`','日本語 ','🦆 ','HTTP://x.com?s=1 '], end=['','.',')','>','~~','!?','_','||',' ok',"'",' https://youtu.be/a?si=1',', x','**'];
const L=[]; const url=()=>pick(['https://','http://','HTTPS://'])+pick(hosts)+pick(paths)+(R(4)?'?'+Array.from({length:R(4)+1},()=>pick(keys)+(R(5)?'='+R(99):'')).join('&'):'')+(R(4)?'':'#f?utm_a=1');
for(let i=0;i<60000;i++) L.push(R(2)?url():pick(text)+url()+pick(end));
const reference=new URL('./ref',import.meta.url);
if(fs.existsSync(reference)){
const out=execFileSync(reference,{input:L.join('\n')+'\n',maxBuffer:1e9}).toString().split('\n'); let bad=0;
L.forEach((l,i)=>{const [c,m,k]=out[i].split('\t'); const mine=[/^https?:/i.test(l)?T.clean(l):c,/^https?:/i.test(l)?T.mirrored(l,O):m,T.applyEdits(l,T.linkEdits(l,T.clean))];
 [c,m,k].forEach((w,j)=>{if(w!==mine[j]&&bad++<8)console.log(['clean','mirror','text'][j],JSON.stringify(l),'\n  rust',w,'\n  js  ',mine[j])})});
console.log('differential:',L.length,'inputs, mismatches',bad);
assert.equal(bad,0);
} else console.log('Rust differential reference is not built; running UIKit behavior checks only.');
// mock text view
function view(t,cur=t.length){return {t,sel:[cur,0],typed:0,text(){return this.t},selectedRange(){return [...this.sel]},setSelectedRange_(r){this.sel=[...r]},insertText_(x){this.typed++;this.t=this.t.slice(0,this.sel[0])+x+this.t.slice(this.sel[0]+this.sel[1]);this.sel=[this.sel[0]+x.length,0]}}}
const paste=hooks['UITextView paste:'];
let v=view('🦆 '),p='https://x.com/a/status/1?s=46&t=zz and https://youtu.be/q?si=abc&t=30 done'; 
paste(v,()=>{v.t+=p;v.sel=[v.t.length,0]}); assert.equal(v.t,'🦆 https://fixupx.com/a/status/1 and https://youtu.be/q?t=30 done'); assert.equal(v.sel[0],v.t.length); const n=v.typed; later.splice(0).forEach(f=>f()); assert.equal(v.typed,n);
v=view('');paste(v,()=>{}); v.t='https://www.instagram.com/reel/A/?igsh=1';v.sel=[v.t.length,0];later.splice(0).forEach(f=>f());assert.equal(v.t,'https://www.kkinstagram.com/reel/A/'.replace('www.',''));assert.equal(v.sel[0],v.t.length);
const set=hooks['_UIConcretePasteboard setString:']; let got; set({}, (...a)=>{got=a},'https://x.com/a/status/1?s=46'); assert.deepEqual([...got],['https://x.com/a/status/1']); set({},(...a)=>{got=a},null); assert.equal(got.length,0);
assert(always.length===8&&always.every(a=>!a.on)); P.noHaptics=true; onp.forEach(f=>f()); assert(always.every(a=>a.on));
const net=hooks['NSURLSession dataTaskWithRequest:completionHandler:']; const go=(m,u)=>net({},(...a)=>a.length?a[0].to:'sent',{HTTPMethod:()=>m,URL:()=>({absoluteString:()=>u})});
const D='https://discord.com/api/v9',X='https://127.0.0.1:9/';
// telemetry (/science, /metrics/v2) is switched off inside the native client now, not at NSURLSession
for(const [m,u] of [['GET',D+'/science'],['POST',D+'/science'],['POST',D+'/metrics/v2'],['POST',D+'/channels/123/messages'],['POST','https://example.com/api/v9/science'],['POST','https://discord.com.evil.test/api/v9/science'],['POST',D+'/channels/123/typing/x']]) assert.equal(go(m,u),'sent',u);
assert.equal(go('POST',D+'/channels/123/typing'),X);
P.silentTyping=false; assert.equal(go('POST',D+'/channels/123/typing'),'sent'); assert.equal(net({},()=>'sent',null),'sent');
console.log('behaviour ok;',logs);
