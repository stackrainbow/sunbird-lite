// Mocked-memory tests for Sunbird Lite's native telemetry control (tweak.js, "no-telemetry (the native client)").
// A whole fake Discord is laid out in Buffers: image, shared-cache code, heap, and the scratch that the remote
// data objects use. The tweak walks that graph, switches the two bytes, and puts them back; every rule it claims
// (exact build, exact type, one byte at a time, neighbours kept, order, restoration, a restart of jinsb) is checked.
import fs from 'fs'; import vm from 'vm'; import assert from 'assert';
const src = fs.readFileSync(new URL('../sunbird-lite/tweaks/SunbirdLite/tweak.js', import.meta.url), 'utf8');
const UUID = 'db47c4002f68395d8fc4a11e2f369736';

// ---------------- a fake phone ----------------
const IMG = 0x101000000, SHARED = 0x180000000, HEAP = 0x1000000000, SCR = 0x7000000000;
const DESCRIBE = 0x50b5004, TLV = 0x577cb50, VT = 0x559e7e0, REG = 0x12d8, STOP = 0x520, ENABLED = 0x7bd;
const img = Buffer.alloc(0x5800000), heap = Buffer.alloc(0x400000), scratch = Buffer.alloc(0x400000), shared = Buffer.alloc(0x10000);
const regions = [[IMG, img], [HEAP, heap], [SCR, scratch], [SHARED, shared]];
const at = (a, l) => { const r = regions.find(([b, m]) => a >= b && a + l <= b + m.length); if (!r) throw Error('UNMAPPED 0x' + a.toString(16)); return r[1].subarray(a - r[0], a - r[0] + l); };
const wr32 = (m, base) => (a, v) => m.writeUInt32LE(v >>> 0, a - base);
const wr64 = (m, base) => (a, v) => m.writeBigUInt64LE(BigInt(v), a - base);
const i32 = wr32(img, IMG), i64 = wr64(img, IMG), h32 = wr32(heap, HEAP), h64 = wr64(heap, HEAP);

function world(o = {}) {
  img.fill(0); heap.fill(0); scratch.fill(0); shared.fill(0);
  // the image: a dylib header with one load command, the UUID
  [0xfeedfacf, 0x0100000c, 0, 6, 1, 32].forEach((v, i) => i32(IMG + i * 4, v));
  i32(IMG + 32, 0x1b); i32(IMG + 36, 24); Buffer.from(o.uuid || UUID, 'hex').copy(img, 40);
  // Foundation's -[NSThread threadPriority], in the shared cache
  // the real Foundation prologue, as read off the phone: pacibsp, a stack frame, class loads, then the verified pair
  const CODE = SHARED + 0x1000, words = o.foundation || [0xd503237f, 0xd10103ff, 0xa9024ff4, 0xa9037bfd, 0x9100c3fd, 0xaa0003f3, 0xf02f9fe8, 0xf9479508, 0xf9400108, 0xf9000fe8, 0xf9400408, 0xf9404900, 0xd2800001, 0x95cf41e3];
  words.forEach((w, i) => shared.writeUInt32LE(w >>> 0, CODE - SHARED + i * 4));
  // the description prints a class method first (a signed pointer to elsewhere), a property, and the real IMP signed
  const sig = o.unsignedImp ? BigInt(CODE) : (0xdc4d10n << 33n) | BigInt(CODE);
  const cls = (0x50683801n << 33n) | BigInt(CODE + 0x10000000);
  const desc = `\t\t+ (double) threadPriority; (0x${cls.toString(16)})\n\t@property double threadPriority;\n\t\t- (double) threadPriority; (0x${sig.toString(16)})\n\t- (void)start (0x${(SHARED + 0x2000).toString(16)})`;
  // the live object graph
  const META = HEAP + 0x1000, HOST = HEAP + 0x2000, GUESTRUNTIME = HEAP + 0x2100, THREAD = HEAP + 0x3000,
    PRIV = HEAP + 0x4000, PTHREAD = HEAP + 0x5000, ALLOC = HEAP + 0x6000, RUNTIME = HEAP + 0x7000, WRAP = HEAP + 0x8000,
    CTRL = HEAP + 0x20000, ACCT_ENTRY = CTRL - 24, DECOY_ENTRY = CTRL - 48, ACCT = HEAP + 0x21000,
    CLIENT = HEAP + 0x22000, DECOY = HEAP + 0x24000;
  const ld = x => ((x & 0xffc00000) >>> 0) === 0xf9400000 ? [(x >>> 5 & 31), (x >>> 10 & 0xfff) * 8, x & 31] : null;
  let pthreadOff = 0x90; for (let i = 0; i + 1 < words.length; i++) { const a = ld(words[i]), b = ld(words[i + 1]); if (a && b && a[0] === 0 && b[0] === a[2] && a[1] === 8) { pthreadOff = b[1]; break; } }
  const field = 0x30, key = 270, tlvOffset = 1632;
  h64(META + 0x40, IMG + DESCRIBE); h64(META + 120, field);
  h64(HOST, o.signedIsa ? 0x6000000000000000n + BigInt(META) : BigInt(META));      // the isa may carry signature bits
  h64(HOST + 16, THREAD); h64(HOST + field, o.guest === null ? 0 : GUESTRUNTIME);
  h64(THREAD + 8, PRIV); h64(PRIV + pthreadOff, PTHREAD);
  i32(IMG + TLV + 8, key); i32(IMG + TLV + 12, tlvOffset); i64(IMG + TLV, IMG + 0x1000);
  h64(PTHREAD + 224 + key * 8, ALLOC);
  const PAYLOAD = ALLOC + tlvOffset;
  h32(PAYLOAD, o.borrow || 0); h64(PAYLOAD + 8, RUNTIME); heap.writeUInt8(o.closing ? 1 : 0, PAYLOAD - HEAP + 16);
  h64(RUNTIME, 3); h64(RUNTIME + 8, 2); h64(RUNTIME + 16, WRAP);
  const mask = o.mask === undefined ? 511 : o.mask;
  h64(WRAP + REG, CTRL); h64(WRAP + REG + 8, mask); h64(WRAP + REG + 24, o.items === undefined ? 212 : o.items);
  // the account registry: one exact account, one entry of a different type
  for (let i = 0; i <= mask; i++) heap.writeUInt8(i === 0 ? (!o.noAccount && !o.decoy ? 0 : 0x80) : i === 1 ? (o.decoy ? 0 : 0x80) : 0x80, CTRL - HEAP + i);
  if (!o.noAccount && !o.decoy) { h32(ACCT_ENTRY, 7); h64(ACCT_ENTRY + 8, ACCT); h64(ACCT_ENTRY + 16, IMG + VT); }
  if (o.decoy) { h32(DECOY_ENTRY, 9); h64(DECOY_ENTRY + 8, DECOY); h64(DECOY_ENTRY + 16, IMG + VT + 8); }
  if (!o.noAccount) h64(ACCT + 0x70, CLIENT);
  h64(CLIENT, 16); h64(CLIENT + 8, 176); h64(CLIENT + 0x48, HEAP + 0x2f000);
  heap.writeUInt8(o.stop || 0, CLIENT - HEAP + STOP); heap.writeUInt8(0x33, CLIENT - HEAP + STOP + 1);
  heap.writeUInt8(o.enabled === undefined ? 1 : o.enabled, CLIENT - HEAP + ENABLED);
  heap.writeUInt8(0x44, CLIENT - HEAP + ENABLED - 1); heap.writeUInt8(0x55, CLIENT - HEAP + ENABLED + 1);
  h64(CLIENT + 0x1020, HEAP + 0x2e000);
  h64(DECOY, 1); h64(DECOY + 8, 1); heap.writeUInt8(0, DECOY - HEAP + STOP); heap.writeUInt8(1, DECOY - HEAP + ENABLED);

  // the jinsb environment
  const kept = o.kept || {}; const logs = [], later = [], onp = [], sw = [], prefs = { noTelemetry: o.noTelemetry === undefined ? true : o.noTelemetry, ...o.prefs };
  const writes = []; let pens = 0, failNth = o.failNth || null;
  const ivarText = () => `<LibdiscordHost.SceneDelegate: 0x100>\n    host (GuestHost): <LibdiscordHost.GuestHost: 0x${HOST.toString(16)}>\n    other (X): <X: 0x1>`;
  const scene = { delegate: () => ({ _ivarDescription: () => o.longdesc ? { substringToIndex_: n => ivarText().slice(0, n) } : ivarText() }) };
  const newPen = () => { const base = SCR + 0x1000 + pens++ * 0x50000; let len = 0; return {
    call: s => s === 'length' ? len : base,
    appendData_: d => { at(base + len, d.bytes.length).set(d.bytes); len += d.bytes.length; },
    subdataWithRange_: ([a, l]) => ({ base64EncodedStringWithOptions_: () => Buffer.from(at(base + a, l)).toString('base64') }),
    getBytes_range_: (p, [a, l]) => { assert.equal(l, 1, 'only one byte at a time is written');
      if (failNth !== null && writes.length === failNth - 1) { failNth = null; throw Error('remote call failed'); }
      writes.push([p, at(base + a, l)[0]]); at(p, l).set(at(base + a, l)); } }; };
  const ctx = vm.createContext({
    log: (...a) => logs.push(a.join(' ')), after: (s, f) => later.push(f), hook: () => {}, always: () => (() => {}),
    pref: k => prefs[k], onPrefs: f => onp.push(f), onSwitch: f => sw.push(f),
    cls: n => ({
      NSPurgeableData: { dataWithBytes_length_: (a, l) => ({ base64EncodedStringWithOptions_: () => Buffer.from(at(a, l)).toString('base64') }), dataWithLength_: () => newPen() },
      NSData: { alloc: () => ({ initWithBase64EncodedString_options_: s => ({ get bytes() { return Buffer.from(s, 'base64'); } }) }) },
      NSUserDefaults: { alloc: () => ({ initWithSuiteName_: () => ({ stringForKey_: k => kept[k] || null, setObject_forKey_: (v, k) => { kept[k] = String(v); }, removeObjectForKey_: k => { delete kept[k]; } }) }) },
      NSThread: { _shortMethodDescription: () => desc },
      UIApplication: { sharedApplication: () => ({ connectedScenes: () => ({ allObjects: () => o.noScene ? [] : [scene] }) }) },
      UIPasteboard: { generalPasteboard: () => ({ class: () => '_UIConcretePasteboard' }) },
      NSURL: { URLWithString_: u => u }, NSURLRequest: { requestWithURL_: u => ({ to: u }) },
    }[n] || null),
  });
  vm.runInContext(src, ctx);
  const drain = (n = 50) => { for (let i = 0; i < n && later.length; i++) later.shift()(); };
  const step = () => later.length && later.shift()();
  if (!o.noDrain) drain();
  const byte = a => heap.readUInt8(a - HEAP);
  const clientWrites = () => writes.filter(w => w[0] >= HEAP && w[0] < HEAP + heap.length);
  return { kept, logs, prefs, onp, sw, later, drain, step, byte, clientWrites, CLIENT, DECOY, KEY: 'telemetry.v1' };
}

// ---------------- the switch works ----------------
{
  const w = world();
  assert(w.byte(w.CLIENT + STOP) === 1 && w.byte(w.CLIENT + ENABLED) === 0, 'the gates were switched');
  assert(w.byte(w.CLIENT + STOP + 1) === 0x33 && w.byte(w.CLIENT + ENABLED - 1) === 0x44 && w.byte(w.CLIENT + ENABLED + 1) === 0x55, 'the neighbours were kept');
  const targets = w.clientWrites().map(x => x[0]);
  assert.deepStrictEqual(targets, [w.CLIENT + STOP, w.CLIENT + ENABLED], 'stop first, then the telemetry byte');
  assert(w.clientWrites().every(x => x[1] === 1 || x[1] === 0), 'only the two values were written');
  assert(w.byte(w.DECOY + ENABLED) === 1, 'memory that is nobody\'s was not touched');
  const record = JSON.parse(w.kept[w.KEY])[0];
  assert(record.stop === 0 && record.enabled === 1 && record.handle === 7, 'the original bytes were kept');
  assert(w.logs.some(l => l.includes('blocked on 1 client')), w.logs.join('\n'));

  // off: everything goes back, the record goes away
  w.prefs.noTelemetry = false; w.onp.forEach(f => f());
  assert.deepStrictEqual(w.clientWrites().map(x => x[0]), [w.CLIENT + STOP, w.CLIENT + ENABLED, w.CLIENT + ENABLED, w.CLIENT + STOP], 'telemetry byte back first, then batches');
  assert(w.byte(w.CLIENT + STOP) === 0 && w.byte(w.CLIENT + ENABLED) === 1, 'the gates went back');
  assert(w.byte(w.CLIENT + STOP + 1) === 0x33 && w.byte(w.CLIENT + ENABLED - 1) === 0x44 && w.byte(w.CLIENT + ENABLED + 1) === 0x55, 'the neighbours are still theirs');
  assert(!(w.KEY in w.kept), 'nothing is remembered any more');
  assert(w.logs.some(l => l.includes('put back on 1')), w.logs.join('\n'));

  // the whole tweak switched off restores too
  w.prefs.noTelemetry = true; w.onp.forEach(f => f()); w.drain();
  assert(w.byte(w.CLIENT + STOP) === 1, 'blocked again');
  w.sw.forEach(f => f(false));
  assert(w.byte(w.CLIENT + STOP) === 0 && w.byte(w.CLIENT + ENABLED) === 1, 'onSwitch(false) put it back');
  assert(!(w.KEY in w.kept), 'and again nothing is remembered');
  console.log('on, off and whole-tweak disable ok');
}

// ---------------- jinsb restarts, Discord does not ----------------
{
  const kept = {};
  const first = world({ kept });
  assert(first.byte(first.CLIENT + STOP) === 1, 'first run blocked');
  // a restart of jinsb: the same Discord memory (the bytes as they were left), the same defaults, a fresh script
  const again = world({ kept, stop: 1, enabled: 0 });
  assert(again.logs.some(l => l.includes('blocked on 1 client')), again.logs.join('\n'));
  assert(again.byte(again.CLIENT + STOP) === 1, 'still blocked after the restart');
  assert(!again.clientWrites().length, 'the restart had nothing to write');
  again.prefs.noTelemetry = false; again.onp.forEach(f => f()); again.drain();
  assert(again.byte(again.CLIENT + STOP) === 0 && again.byte(again.CLIENT + ENABLED) === 1, 'the restart could still put it back');
  assert.deepStrictEqual(again.clientWrites().map(x => x[0]), [again.CLIENT + ENABLED, again.CLIENT + STOP], 'restored in the right order');
  assert(!(again.KEY in again.kept), 'the record went away');
  console.log('jinsb restart ok');
}

// ---------------- a blocked client with no memory of how ----------------
{
  const w = world({ stop: 1, enabled: 0, noTelemetry: true });       // blocked by a session that left no record
  assert(!w.clientWrites().length, 'an unknown state is not adopted');
  assert(w.logs.some(l => l.includes('original state is unknown')), w.logs.join('\n'));
  w.prefs.noTelemetry = false; w.onp.forEach(f => f());
  assert(!w.clientWrites().length, 'it is not touched either');
  assert(w.logs.some(l => l.includes('where it came from is not known')), w.logs.join('\n'));
  assert(w.byte(w.CLIENT + STOP) === 1 && w.byte(w.CLIENT + ENABLED) === 0, 'left as it was');
  console.log('unknown provenance ok');
}

// ---------------- a client that went away ----------------
{
  const w = world();
  assert(w.byte(w.CLIENT + STOP) === 1, 'blocked');
  heap.writeUInt8(0x80, 0x20000);                                     // the registry entry is gone (freed account)
  w.prefs.noTelemetry = false; w.onp.forEach(f => f());
  assert(w.logs.some(l => l.includes('1 had gone')), w.logs.join('\n'));
  assert(!(w.KEY in w.kept), 'the record of the gone client was dropped');
  assert(w.byte(w.CLIENT + STOP) === 1, 'a freed client is not written to');
  console.log('freed client ok');
}

// ---------------- one write fails on the way ----------------
{
  const w = world({ failNth: 3, noDrain: true });                   // the telemetry byte's write fails once
  w.step();
  assert(w.logs.some(l => l.includes('could not be changed')), w.logs.join('\n'));
  assert(w.byte(w.CLIENT + STOP) === 1 && w.byte(w.CLIENT + ENABLED) === 1, 'only the stop byte was written');
  assert(w.KEY in w.kept, 'the record is kept for the retry');
  w.drain();                                                         // the retry completes it
  assert(w.byte(w.CLIENT + STOP) === 1 && w.byte(w.CLIENT + ENABLED) === 0, 'blocked on the second try');
  assert(w.logs.some(l => l.includes('blocked on 1 client')), w.logs.join('\n'));
  w.prefs.noTelemetry = false; w.onp.forEach(f => f());
  assert(w.byte(w.CLIENT + STOP) === 0 && w.byte(w.CLIENT + ENABLED) === 1, 'still put back correctly');
  assert(!(w.KEY in w.kept), 'and the record dropped');
  console.log('partial failure ok');
}

// ---------------- every refusal ----------------
const refuse = (o, text) => { const w = world(o); assert(!w.clientWrites().length, o.name + ': no write');
  assert(w.logs.some(l => l.includes(text)), o.name + ': ' + w.logs.join('\n')); };
refuse({ uuid: '00'.repeat(16) }, 'another Discord build');
refuse({ guest: null }, 'no guest is signed in');
refuse({ borrow: 1 }, 'busy at this moment');
refuse({ closing: 1 }, 'the guest is closing');
refuse({ mask: 512 }, 'registry is odd');
refuse({ noAccount: true }, 'no account client');
refuse({ decoy: true }, 'no account client');
refuse({ noScene: true }, 'not on screen');
refuse({ foundation: [0xf9400408, 0xd503201f] }, "moves NSThread's fields");
{                                                                     // the code begins with its landing pad
  const w = world({ foundation: [0xd503245f, 0xf9400408, 0xf9404900] });
  assert(w.byte(w.CLIENT + STOP) === 1 && w.byte(w.CLIENT + ENABLED) === 0, 'a bti c before the loads is skipped');
}
{                                                                     // and the address may be printed without a signature
  const w = world({ unsignedImp: true });
  assert(w.byte(w.CLIENT + STOP) === 1 && w.byte(w.CLIENT + ENABLED) === 0, 'an unsigned IMP still works');
}
{                                                                     // a description too long to copy still finds the host
  const w = world({ longdesc: true });
  assert(w.byte(w.CLIENT + STOP) === 1 && w.byte(w.CLIENT + ENABLED) === 0, 'a proxy description still works');
}
{
  const w = world({ signedIsa: true });
  assert(w.byte(w.CLIENT + STOP) === 1 && w.byte(w.CLIENT + ENABLED) === 0, 'a signed isa is not in the way');
  const record = JSON.parse(w.kept[w.KEY])[0];
  assert(record.stop === 0 && record.enabled === 1, 'and the originals were still taken before the write');
}
console.log('refusals ok');
