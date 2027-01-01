import fs from 'fs'; import vm from 'vm'; import assert from 'assert';
const src=fs.readFileSync(process.argv[2],'utf8');
function run(o={}){
const BASE=0x104a3c000,TEXT=0x8000,N=0x60000,DATA=TEXT+N; const img=Buffer.alloc(DATA+0x4000),HEAP=0x300000000,heap=Buffer.alloc(0x200000),OWN=0x310000000,own=Buffer.alloc(0x200000); let used=0;
const regs=[[BASE,img],[HEAP,heap],[OWN,own]], w32=(a,v)=>img.writeUInt32LE(v>>>0,a),q=(a,v,b=heap)=>b.writeBigUInt64LE(BigInt(v),a),str=(a,s)=>img.write(s,a,'latin1');
[0xfeedfacf,0x0100000c,0,6,3,248].forEach((v,i)=>w32(i*4,v));w32(32,0x19);w32(36,152);str(40,'__TEXT');q(64,DATA,img);w32(96,1);str(104,'__text');q(136,TEXT,img);q(144,N,img);
w32(184,0x1b);w32(188,24);Buffer.from(o.uuid||'db47c4002f68395d8fc4a11e2f369736','hex').copy(img,192);w32(208,0x19);w32(212,72);str(216,'__DATA');q(232,DATA,img);q(240,0x4000,img);
const H=x=>HEAP+x;q(0x10040,H(0x20000));q(0x10048,0x3f0000000);q(0x20018,H(0x140000));q(0x20020,H(0x1c0000));
const D=o.shift||0;if(o.code){const wl=(b,f,r)=>(0xb9400000|((f>>2)<<10)|(b<<5)|r)>>>0;const site=(a,b,d,x)=>{const T=0x3910+D-d,V=0x3888+D-d;const ls=x?[wl(b,V,11),wl(b,T,9),wl(b,T+8,10)]:[wl(b,T,9),wl(b,T+8,10),wl(b,V,11)];[...ls,0x7100013f,0x1a9f1149,0x7200011f,0x1a9f1168,0x2a090108].forEach((v,i)=>w32(TEXT+a+i*4,v))};for(let i=0;i<5;i++){site(0x1000+i*0x100,i+1,0,i&1);if(o.code!=='half')site(0x3000+i*0x100,i+19,16)}site(0x1fff0,8,0);w32(TEXT+0x1000+36,(0xf9400000|(((0x38a8+D)>>3)<<10)|(1<<5))>>>0);w32(TEXT+0x1000+44,0x52800282)}
const kept=o.kept||{};const mk=(S,counted=true)=>{if(counted){q(S,7);q(S+8,2)}const L=S+0x10;for(let i=0x10;i<0x3000;i+=16)q(L+i,H(0x50000+i));q(L+D+0x3880,1);q(L+D+0x3888,0x20040);q(L+D+0x38a8,0x0123456789abcdefn);q(L+D+0x3918,0xdead0000);return L};
const L=o.none?0:mk(0x140000); if(o.two)mk(0x1c0000);if(o.latest){q(0x140000,2);q(0x140008,1);q(0x1c0000,1);q(0x1c0008,1);q(0x1c0010+0x3910,1);q(0x1c0010+0x3918,128);}if(o.decoy)mk(0x1c0000,false); /* other ids, and the same id in places that are no store */ for(let i=0;i<400;i++){q(0x60000+i*0x90,0x0123000000000000n+BigInt(i));q(0x60000+i*0x90-0x28+0,1)} for(let i=0;i<50;i++)q(0x90000+i*0x98,0x0123456789abcdefn); const before=Buffer.from(heap);
const at=(a,l)=>{const r=regs.find(([b,m])=>a>=b&&a+l<=b+m.length);if(!r)throw Error('UNMAPPED '+a.toString(16));return r[1].subarray(a-r[0],a-r[0]+l)};
const logs=[],later=[],prefs={staff:true},on=[],sw=[];let clock=0,wrote=[];
const C=n=>({toString:()=>n,_methodDescription:()=>`<x>:\nin ${n}:\n\t- a; (0x${(BASE+TEXT+0x5000).toString(16)})\nin U:\n`});
const copy=b=>({base64EncodedStringWithOptions_:()=>Buffer.from(b).toString('base64')});
vm.runInNewContext(src,{log:s=>logs.push(s),after:(s,f)=>later.push(f),pref:k=>prefs[k],onPrefs:f=>on.push(f),onSwitch:f=>sw.push(f),Date:{now:()=>clock+=1},cls:n=>({
 NSData:{alloc:()=>({initWithBase64EncodedString_options_:s=>Buffer.from(s,'base64')})},
 NSPurgeableData:{dataWithBytes_length_:(a,l)=>copy(at(a,l)),dataWithLength_:n=>{const base=used;used+=n+0x1000;let len=n;return{call:k=>k==='length'?len:OWN+base,appendData_:d=>{d.copy(own,base+len);len+=d.length},subdataWithRange_:([a,l])=>copy(own.subarray(base+a,base+a+l)),getBytes_range_:(p,[a,l])=>{own.copy(at(p,l),0,base+a,base+a+l);wrote.push([p,l])}}}},
 NSConcreteData:{dataWithBytesNoCopy_length_freeWhenDone_:(a,l,f)=>({writeToFile_atomically_:()=>{try{at(a,l);return true}catch{return false}},rangeOfData_options_range_:(d,o2,[f,n])=>{assert(f+n<=l);const i=at(a,l).subarray(f,f+n).indexOf(d);return i<0?[9223372036854775807,0]:[f+i,d.length]}})},
 NSUserDefaults:{alloc:()=>({initWithSuiteName_:()=>({stringForKey_:k=>kept[k]||null,setObject_forKey_:(v,k)=>{kept[k]=v}})})},
 NSFileManager:{defaultManager:()=>({removeItemAtPath_error_(){},contentsOfDirectoryAtPath_error_:p=>{assert(p==='/home/Library/Application Support/store');return o.noacct?null:o.deep?null:['11122233344455566','notes.txt']},subpathsOfDirectoryAtPath_error_:()=>o.noacct?['a/b']:['x/store/11122233344455566/cache.sqlite']})},NSProcessInfo:{processInfo:()=>({environment:()=>({TMPDIR:'/tmp/',HOME:'/home'})})},
 UIApplication:{sharedApplication:()=>({delegate:()=>({class:()=>C('LibdiscordHost.AppDelegate'),respondsToSelector_:()=>false,hash:()=>H(0x10000)}),windows:()=>[]})},
 NSBundle:{bundleForClass_:()=>({executablePath:()=>'/A/PhoenixFatClient'})}})[n]});
while(later.length)later.shift()(); const diff=()=>{const d=[];for(let i=0;i<heap.length;i++)if(heap[i]!==before[i])d.push(i);return d};
return{kept,logs,diff,L,heap,prefs,on,sw,wrote:()=>wrote.filter(w=>w[0]>=HEAP&&w[0]<OWN)}}
let r=run();console.log(r.logs.join('\n'));assert.equal(r.heap.readUInt32LE(r.L+0x3910),1);assert.equal(r.heap.readUInt32LE(r.L+0x3918),1);assert(r.diff().every(i=>i>=r.L+0x3910&&i<r.L+0x391c&&!(i>=r.L+0x3914&&i<r.L+0x3918)));assert(r.logs.at(-1).includes('override bit written'));
r.prefs.staff=false;r.on.forEach(f=>f());assert.equal(r.diff().length,0);r.prefs.staff=true;r.on.forEach(f=>f());r.sw.forEach(f=>f(false));assert.equal(r.diff().length,0);
for(const [o,t] of [[{two:1},'more than one'],[{none:1},'was not found'],[{noacct:1},'no account folder'],[{uuid:'00'.repeat(16)},'too different'],[{uuid:'00'.repeat(16),code:'half'},'too different']]){const x=run(o);assert(x.logs.at(-1).includes(t),x.logs.at(-1));assert.equal(x.wrote().length,0);}
r=run({deep:1});assert(r.logs.at(-1).includes('override bit written'));r=run({decoy:1});assert(r.logs.at(-1).includes('override bit written'));assert(r.diff().every(i=>i>=r.L+0x3910&&i<r.L+0x391c)); const U='11'.repeat(16);r=run({uuid:U,code:1,shift:0x40});console.log(r.logs.join('\n'));assert(r.logs.at(-1).includes('override bit written'));assert.equal(r.heap.readUInt32LE(r.L+0x3950),1);assert.equal(r.kept[U],[0x38c0,0x38e8,0x3950].join(','));r=run({uuid:U,shift:0x40,kept:r.kept});assert(r.logs.at(-1).includes('override bit written')&&!r.logs.join().includes('reading its code'));console.log('staff ok');

// Ambiguity is preserved after the diagnostic pass, even when an Arc-shaped candidate has a root path.
r=run({two:1});assert.equal(r.wrote().length,0);assert(r.logs.some(x=>x.includes('root diagnostic done')));assert(r.logs.some(x=>x.startsWith('candidate ')&&x.includes('delegate ')),r.logs.join('\n'));assert(r.logs.at(-1).includes('more than one'));assert(!r.logs.join('\n').includes('11122233344455566'));assert(!r.logs.join('\n').includes('123456789abcdef'));
console.log('staff ambiguity diagnostics ok');

// The latest device log has a counted-2/unset candidate and counted-1/128 candidate: neither wins.
r=run({two:1,latest:1});assert.equal(r.wrote().length,0);assert.equal(r.diff().length,0);assert(r.logs.some(x=>x.includes('counts 2/1, override unset')));assert(r.logs.some(x=>x.includes('counts 1/1, override 128')));assert(r.logs.at(-1).includes('more than one'));console.log('staff latest-log ambiguity ok');
