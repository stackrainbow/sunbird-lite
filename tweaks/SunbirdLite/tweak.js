// Sunbird Lite - runs in the Discord app ("app" in package.json).
// SPDX-License-Identifier: EUPL-1.2
// The link rules are ported from the clear-urls and fix-embeds plugins, and the blocked routes are those of no-telemetry and silent-typing, of Sunbird
// (https://github.com/sunbird-tools/sunbird, EUPL-1.2).
//
// jinsb scripts see Objective-C objects only; Sunbird itself hooks the Rust core of Discord's native client. The link
// rules and the haptics work one layer up, on UIKit. The telemetry block reaches into the Rust client's own memory:
// the client is found through the live object graph, the build is checked, and its own gates are switched, one byte
// at a time. Silent typing stays at the NSURLSession layer, which only sees the requests that cross the main thread.

// ---------------- clear-urls ----------------
const EVERYWHERE = ["utm_*", "ref_src", "ref_url", "fbclid", "gclid", "dclid", "gbraid", "wbraid", "msclkid", "yclid",
  "twclid", "ttclid", "igshid", "igsh", "mc_eid", "mc_cid", "_hsenc", "_hsmi", "mkt_tok", "oly_anon_id", "oly_enc_id",
  "vero_id", "wickedid", "__s"];
const TWITTER = ["twitter.com", "x.com", "fixupx.com", "fixvx.com", "fxtwitter.com", "vxtwitter.com", "goyimx.com"];
const TIKTOK = ["tiktok.com", "tnktok.com", "vxtiktok.com", "tfxktok.com"];
const AMAZON = ["amazon.*"];
const SITES = [
  [TWITTER, ["s", "t"]],
  [TIKTOK, ["s", "t"]],
  [["youtube.com", "youtu.be"], ["feature", "pp", "si"]],
  [["spotify.com", "soundcloud.com"], ["si"]],
  [AMAZON, ["ref", "ref_*", "tag", "psc", "th", "content-id", "pd_rd_*", "pf_rd_*", "crid", "dib", "dib_tag", "sprefix",
    "qid", "sr", "linkCode", "linkId", "camp", "creative", "creativeASIN", "_encoding", "__mk_*", "ascsubtag",
    "social_share", "dchild", "rnid", "aaxitk", "hsa_cr_id", "colid", "coliid", "refRID", "spIA", "skipTwisterOG",
    "starsLeft"]],
  [["reddit.com"], ["share_id", "rdt", "ref_campaign", "ref_source"]],
  [["instagram.com", "threads.net", "threads.com"], ["xmt", "slof", "cnvx", "igsi", "evlk", "stkn", "rpxt", "srtk",
    "dlrf", "xtok", "vrfl", "obrf", "exln", "psln", "cplk", "mdxt"]],
  [["facebook.com", "fb.watch"], ["mibextid", "__cft__*", "__tn__", "rdid", "share_url", "sfnsn"]],
  [["google.*"], ["ved", "ei", "sca_esv", "sca_upv", "sxsrf", "gs_*", "oq", "aqs", "sourceid", "ie", "rlz", "uact",
    "sclient", "bih", "biw", "client"]],
  [["linkedin.com"], ["trk", "trkInfo", "trackingId", "rcm", "lipi", "refId", "midToken", "midSig", "eid",
    "originalSubdomain"]],
  [["ebay.*"], ["_trkparms", "_trksid", "hash", "amdata", "mkcid", "mkevt", "mkrid", "campid", "customid", "toolid",
    "_from"]],
  [["aliexpress.*", "aliexpress.us"], ["spm", "scm", "aff_*", "algo_*", "pdp_*", "utparam", "gps-id", "pvid", "btsid",
    "sk", "gatewayAdapt"]],
];

const lowerAscii = s => s.replace(/[A-Z]/g, c => c.toLowerCase());
const bytes = s => unescape(encodeURIComponent(s)).length;

// "amazon.*" stands for amazon under any country domain, such as amazon.co.jp
function on(host, domains) {
  return domains.some(domain => {
    if (!domain.endsWith(".*")) return host === domain || host.endsWith("." + domain);
    const labels = host.split("."), at = labels.lastIndexOf(domain.slice(0, -2));
    if (at < 0) return false;
    const tld = labels.slice(at + 1);
    return tld.length >= 1 && tld.length <= 2 && tld.every(l => bytes(l) >= 2 && bytes(l) <= 3);
  });
}
const matches = (pattern, key) => pattern.endsWith("*") ? key.startsWith(pattern.slice(0, -1)) : pattern === key;
const tracker = (key, host) => EVERYWHERE.some(p => matches(p, key))
  || SITES.some(([domains, params]) => on(host, domains) && params.some(p => matches(p, key)));

// Posts on X and TikTok take no query: whatever is there tracks the share.
function isPost(host, path) {
  const idAfter = marker => { const at = path.indexOf(marker); return at >= 0 && /^[0-9]/.test(path.slice(at + marker.length)); };
  return (on(host, TWITTER) && idAfter("/status/")) || (on(host, TIKTOK) && (idAfter("/video/") || idAfter("/photo/")));
}
function decoded(key) { try { return decodeURIComponent(key); } catch (e) { return null; } }

function clean(url) {
  const hash = url.indexOf("#"), before = hash < 0 ? url : url.slice(0, hash), fragment = hash < 0 ? "" : url.slice(hash);
  const mark = before.indexOf("?"), base = mark < 0 ? before : before.slice(0, mark), query = mark < 0 ? null : before.slice(mark + 1);
  const slashes = base.indexOf("//"), authorityAt = slashes < 0 ? base.length : slashes + 2;
  const slash = base.indexOf("/", authorityAt), pathAt = slash < 0 ? base.length : slash;
  const origin = base.slice(0, pathAt); let path = base.slice(pathAt);
  const host = lowerAscii(origin.slice(authorityAt).split("@").pop().split(":")[0]).replace(/\.+$/, "");
  if (on(host, AMAZON)) path = path.split("/ref=")[0];        // the last segment of product and search links
  const post = isPost(host, path), pairs = query === null ? [] : query.split("&");
  const kept = pairs.filter(pair => {
    if (post || !pair) return false;
    const key = decoded(pair.split("=")[0]);
    return key === null || !tracker(key, host);
  });
  if (kept.length === pairs.length && path.length + origin.length === base.length) return url;
  return origin + path + (kept.length ? "?" + kept.join("&") : "") + fragment;
}

// ---------------- fix-embeds ----------------
const cleanHost = value => value.trim().replace(/^https?:\/\//i, "").split("/")[0];
const bareHost = host => host.replace(/^(www|mobile|m)\./, "");
function parseRules(raw) {
  const rules = [];
  for (const part of String(raw || "").split(",")) {
    const at = part.indexOf("="); if (at < 0) continue;
    const from = lowerAscii(cleanHost(part.slice(0, at))), to = cleanHost(part.slice(at + 1));
    if (from && to) rules.push([from, to]);
  }
  return rules;
}
function mirrorHost(host, o) {
  const bare = bareHost(host);
  if (o.twitter && !host.startsWith("m.") && (bare === "twitter.com" || bare === "x.com")) return o.twitter;
  if (o.instagram && !host.startsWith("mobile.") && bare === "instagram.com") return o.instagram;
  if (o.tiktok && /^(www\.|m\.|vm\.|vt\.)?tiktok\.com$/.test(host)) return host.slice(0, -"tiktok.com".length) + o.tiktok;
  const rule = o.rules.find(([from]) => host === from || bare === from);
  return rule ? rule[1] : null;
}
function mirrored(url, o) {
  const at = url.indexOf("://") + 3, after = url.slice(at), authority = after.split(/[\/?#\\]/)[0];
  if (authority.includes("@")) return url;                    // leads elsewhere than it seems
  const host = authority.split(":")[0], next = mirrorHost(lowerAscii(host), o);
  return next ? url.slice(0, at) + next + after.slice(host.length) : url;
}

// ---------------- links in a text ----------------
// The end of the link at the start of `text`, with balanced parentheses like those of a Wikipedia address.
const stops = c => /[ \t\n\f\r<>()`|]/.test(c);
function linkLength(text) {
  let at = 0;
  while (at < text.length) {
    if (!stops(text[at])) { at++; continue; }
    if (text[at] !== "(") break;
    let close = at + 1; while (close < text.length && !stops(text[close])) close++;
    if (text[close] !== ")") break;
    at = close + 1;
  }
  return at;
}
function trailing(link) {       // punctuation that belongs to the sentence
  let rest = link;
  for (;;) {
    if (rest.endsWith("~~")) rest = rest.slice(0, -2);
    else if (rest && ".,!?;:]\"'*".includes(rest[rest.length - 1])) rest = rest.slice(0, -1);
    else return link.length - rest.length;
  }
}
// [{ at, length, to }] for the links `change` rewrites; offsets are UTF-16 units, as in an NSString.
function linkEdits(text, change) {
  const edits = [], lower = lowerAscii(text); let from = 0;
  for (;;) {
    const found = [lower.indexOf("https://", from), lower.indexOf("http://", from)].filter(i => i >= 0);
    if (!found.length) return edits;
    const at = Math.min(...found), link = text.slice(at, at + linkLength(text.slice(at)));
    const url = link.slice(0, link.length - trailing(link)), to = change(url);
    if (to !== url) edits.push({ at, length: url.length, to });
    from = at + link.length;
  }
}
function applyEdits(text, edits) {
  for (const e of [...edits].reverse()) text = text.slice(0, e.at) + e.to + text.slice(e.at + e.length);
  return text;
}

// ---------------- Discord ----------------
function options() {
  const domain = (key, custom) => pref(key) ? cleanHost(String(pref(custom) || "")) || String(pref(key + "Domain")) : null;
  return { twitter: domain("twitter", "customTwitter"), instagram: domain("instagram", "customInstagram"),
    tiktok: domain("tiktok", "customTiktok"), rules: parseRules(pref("customRules")) };
}
function outgoing() {
  const o = options(), strip = !!pref("clean");
  return url => mirrored(strip ? clean(url) : url, o);
}

// Rewrites the links in a text view. Each goes in as if it were typed, so that Discord hears of it.
function tidy(view) {
  const text = view.text(); if (!text || !/https?:\/\//i.test(text)) return;
  const edits = linkEdits(text, outgoing()); if (!edits.length) return;
  let [cursor, selected] = view.selectedRange();
  for (const e of [...edits].reverse()) {
    view.setSelectedRange_([e.at, e.length]); view.insertText_(e.to);
    if (cursor >= e.at + e.length) cursor += e.to.length - e.length;
    else if (cursor > e.at) cursor = e.at + e.to.length;
  }
  view.setSelectedRange_([cursor, selected]);
  log(edits.length + " link(s) tidied");
}
const attempt = view => { try { tidy(view); } catch (e) { log("paste: " + e); } };
hook("UITextView", "paste:", (self, orig) => {
  orig();
  attempt(self);
  after(0.4, () => attempt(self));          // text that iOS hands over late; nothing is left to do if it was there already
});

// Copy Link and the like. The general pasteboard is a private subclass, asked for by name; that reads nothing from it.
const board = cls("UIPasteboard");
if (board) hook(String(board.generalPasteboard().class()), "setString:", (self, orig, text) => {
  if (!pref("cleanCopied") || typeof text !== "string") { orig(); return; }
  orig(applyEdits(text, linkEdits(text, clean)));
});

// ---------------- silent-typing ----------------
// Experimental. Typing is caught where the Swift host hands the request to NSURLSession. jinsb runs a hook on the
// app's main thread only: if Discord sends from another thread the original runs, the request goes out, and jinsb
// logs "... is also called on other threads". Blocked ones are sent to a closed port on the phone, without headers
// or body. The telemetry routes are not handled here any more: the native client's own bytes do that, below.
function blockedBy(method, url) {
  if (method !== "POST") return null;
  const m = /^https:\/\/(?:[a-z]+\.)?discord(?:app)?\.com\/api(?:\/v\d+)?(\/[^?#]*)/i.exec(url);
  if (!m) return null;
  if (/^\/channels\/\d+\/typing\/?$/.test(m[1])) return pref("silentTyping") ? "typing" : null;
  return null;
}
const blocked = {}; let seen = false;
function request(self, orig, req) {
  let kind = null, instead = null;
  try {
    if (!seen) { seen = true; log("network: requests can be seen here"); }
    kind = req ? blockedBy(String(req.HTTPMethod()), String(req.URL().absoluteString())) : null;
    if (kind) instead = cls("NSURLRequest").requestWithURL_(cls("NSURL").URLWithString_("https://127.0.0.1:9/"));
  } catch (e) { log("network: " + e); }
  if (!instead) return orig();
  blocked[kind] = (blocked[kind] || 0) + 1;
  if (blocked[kind] === 1 || blocked[kind] % 25 === 0) log("blocked " + kind + ": " + blocked[kind]);
  return orig(instead);                     // the arguments after the first stay as they were
}
for (const sel of ["dataTaskWithRequest:", "dataTaskWithRequest:completionHandler:", "uploadTaskWithRequest:fromData:",
  "uploadTaskWithRequest:fromData:completionHandler:"]) hook("NSURLSession", sel, request);

// ---------------- no-telemetry (the native client) ----------------
// The "science" events and the metrics poll are sent by Discord's own Rust client, not through NSURLSession, so no
// request hook sees them. That client keeps two bytes that act as its own gates: one stops batches from being
// prepared, one makes it behave as if telemetry were not enabled. The client is found through the live object graph
// (scene delegate -> GuestHost -> GuestThread -> pthread -> thread-locals -> runtime -> account registry), the exact
// build is checked before any offset is trusted, one byte at a time is written and read back, and both bytes are put
// back when the switch goes off. A client that cannot be found, or a state that does not add up, means no write.
const Remote = cls("NSPurgeableData"), Local = cls("NSData"), Defaults = cls("NSUserDefaults");
const SIX = new Uint8Array(128);
for (let i = 0; i < 64; i++) { const c = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"[i]; SIX[c.charCodeAt(0)] = i; }
function read(address, length) {
  const s = Remote.dataWithBytes_length_(address, length).base64EncodedStringWithOptions_(0), out = new Uint8Array(length);
  for (let i = 0, o = 0; i < s.length; i += 4) {
    const v = SIX[s.charCodeAt(i)] << 18 | SIX[s.charCodeAt(i + 1)] << 12 | SIX[s.charCodeAt(i + 2)] << 6 | SIX[s.charCodeAt(i + 3)];
    if (o < length) out[o++] = v >> 16; if (o < length) out[o++] = v >> 8; if (o < length) out[o++] = v;
  }
  return new DataView(out.buffer);
}
const q = (v, at) => v.getUint32(at, true) + v.getUint32(at + 4, true) * 4294967296;       // a pointer word, exact below 2^53
const within = (a, align = 8) => a >= 0x100000000 && a < 0x8000000000 && !(a % align);      // a plausible userspace pointer

// Offsets that belong to this exact build; anything else and nothing is written.
const BUILD = "db47c4002f68395d8fc4a11e2f369736", DESCRIBE = 0x50b5004, TLV = 0x577cb50, VT = 0x559e7e0, REG = 0x12d8, STOP = 0x520, ENABLED = 0x7bd;

// -[NSThread threadPriority] loads self->_private and then that object's pthread. The offsets are read out of the
// method's own code (the shared cache is at the same address in both processes), so an iOS that moves them is
// refused instead of guessed. The IMP is printed as a signed pointer (arm64e: the signature lives above the address
// bits), and a stack frame is opened before the two loads, so the pair is looked for anywhere in the first words.
function pthreadOffsets() {
  const text = String(cls("NSThread")._shortMethodDescription());
  for (const line of text.split("\n")) {
    if (!line.includes("threadPriority") || line.includes("+ (") || line.includes("@property")) continue;
    const m = /\(0x([0-9a-f]+)\)/.exec(line); if (!m) continue;
    const code = Number(BigInt("0x" + m[1]) & 0x1ffffffffn);              // the address, without the signature
    if (!within(code)) continue;
    const w = read(code, 0x60), ldr = x => ((x & 0xffc00000) >>> 0) === 0xf9400000 ? [(x >>> 5 & 31), (x >>> 10 & 0xfff) * 8, x & 31] : null;
    for (let i = 0; i < 23; i++) {
      const a = ldr(w.getUint32(i * 4, true)), b = ldr(w.getUint32((i + 1) * 4, true));
      if (a && b && a[0] === 0 && b[0] === a[2] && a[1] === 8) return { priv: a[1], pthread: b[1] };
    }
  }
  return null;
}

// The whole lookup. Only reads; `complete` says the chain held together, so an empty client list is a fact.
function find() {
  const out = { clients: [], complete: false, why: "" };
  const hosts = [];
  for (const scene of cls("UIApplication").sharedApplication().connectedScenes().allObjects()) {
    const d = scene.delegate(); if (!d) continue;
    const v = d._ivarDescription(), t = typeof v === "string" ? v : v.substringToIndex_(20000);
    const m = /host \(GuestHost\):[^\n]*0x([0-9a-f]+)/.exec(t);
    if (m && !hosts.includes(parseInt(m[1], 16))) hosts.push(parseInt(m[1], 16));
  }
  if (!hosts.length) { out.why = "the native client is not on screen"; return out; }
  const layout = pthreadOffsets(); if (!layout) { out.why = "this iOS moves NSThread's fields"; return out; }
  const seenClient = new Set();
  for (const host of hosts) {
    if (!within(host)) continue;
    const isa = read(host, 8);                                  // the isa may carry signature bits: keep the low 43
    const meta = isa.getUint32(0, true) + (isa.getUint32(4, true) & 0x7ff) * 4294967296;
    if (!within(meta)) continue;
    const md = read(meta, 0x80), base = q(md, 0x40) - DESCRIBE; // the class description gives the image base
    if (!within(base, 0x1000)) continue;                        // an image header is page-aligned
    const head = read(base, 32);
    if (head.getUint32(0, true) !== 0xfeedfacf || head.getUint32(4, true) !== 0x100000c || head.getUint32(12, true) !== 6) { out.why = "the client's image is not what it seems"; return out; }
    const size = head.getUint32(20, true); if (size < 24 || size > 0x40000 - 32) { out.why = "the client's header is odd"; return out; }
    const v = read(base + 32, size); let uuid = "", at = 0;
    while (at + 8 <= size) {
      const cmd = v.getUint32(at, true), step = v.getUint32(at + 4, true); if (step < 8) break;
      if (cmd === 0x1b && step >= 24) { for (let k = 0; k < 16; k++) uuid += v.getUint8(at + 8 + k).toString(16).padStart(2, "0"); break; }
      at += step;
    }
    if (uuid !== BUILD) { out.why = "another Discord build"; return out; }
    const guest = q(read(host + q(md, 120), 8), 0);              // where this build's metadata keeps the guest pointer
    if (!within(guest)) { out.why = "no guest is signed in"; return out; }
    const thread = q(read(host + 16, 8), 0); if (!within(thread)) continue;
    const priv = q(read(thread + layout.priv, 8), 0); if (!within(priv)) continue;
    const pthread = q(read(priv + layout.pthread, 8), 0); if (!within(pthread)) continue;
    const tv = read(base + TLV, 24), key = tv.getUint32(8, true), off = tv.getUint32(12, true);
    if (!(key > 0 && key < 4096) || !(off >= 8 && off < 0x100000)) { out.why = "the guest's thread locals moved"; return out; }
    const allocation = q(read(pthread + 224 + key * 8, 8), 0); if (!within(allocation)) continue;
    const payload = read(allocation + off, 24);
    if (payload.getUint32(0, true)) { out.why = "the guest is busy at this moment"; return out; }   // RefCell borrowed
    const runtime = q(payload, 8); if (!within(runtime)) continue;
    if (payload.getUint8(16)) { out.why = "the guest is closing"; return out; }
    const counts = read(runtime, 24), strong = q(counts, 0), weak = q(counts, 8);
    if (!(strong > 0 && strong < 0x100000 && weak > 0 && weak < 0x100000)) continue;
    const wrapper = q(counts, 16); if (!within(wrapper)) continue;
    const rv = read(wrapper + REG, 40), ctrl = q(rv, 0), mask = q(rv, 8), items = q(rv, 24);
    if (!(mask > 0 && mask < 0x10000 && (mask + 1 & mask) === 0 && items <= mask + 1 && within(ctrl))) { out.why = "the client's registry is odd"; return out; }
    const controls = read(ctrl, mask + 1);
    for (let i = 0; i <= mask; i++) {
      if (controls.getUint8(i) & 128) continue;                  // an empty bucket
      const ev = read(ctrl - 24 * (i + 1), 24), data = q(ev, 8), table = q(ev, 16);
      if (table !== base + VT || !within(data)) continue;        // only the exact account type
      const client = q(read(data + 0x70, 8), 0); if (!within(client) || seenClient.has(client)) continue;
      seenClient.add(client);
      const cv = read(client, 0x1028), c = { handle: ev.getUint32(0, true), client, strong: q(cv, 0), weak: q(cv, 8), store: q(cv, 0x48), stop: cv.getUint8(STOP), enabled: cv.getUint8(ENABLED), clock: q(cv, 0x1020) };
      if (c.strong > 0 && c.strong < 0x100000 && c.weak > 0 && c.weak < 0x100000 && within(c.store)) out.clients.push(c);
    }
    out.complete = true;                                        // at least one host walked to the end
  }
  if (!out.clients.length) out.why = out.why || "no account client is in the registry";
  return out;
}

// ---------------- one byte at a time ----------------
// A byte crosses as the tail of a large data object in Discord (large enough that jinsb keeps it a reference, small
// enough to check on the way), and from there to the address by -getBytes:range:. Nothing wider is ever written.
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const base64 = b => { let t = ""; for (let i = 0; i < b.length; i += 3) { const v = b[i] << 16 | (b[i + 1] || 0) << 8 | (b[i + 2] || 0); t += B64[v >> 18] + B64[v >> 12 & 63] + (i + 1 < b.length ? B64[v >> 6 & 63] : "=") + (i + 2 < b.length ? B64[v & 63] : "="); } return t; };
const FILL = 0x48000; let pen = null;
function put(at, one) {
  if (!pen || Number(pen.call("length")) > FILL / 2) pen = Remote.dataWithLength_(FILL);
  const from = Number(pen.call("length")), text = base64([one]);
  pen.appendData_(Local.alloc().initWithBase64EncodedString_options_(text, 0));
  if (Number(pen.call("length")) !== from + 1 || pen.subdataWithRange_([from, 1]).base64EncodedStringWithOptions_(0) !== text) throw Error("the byte did not arrive");
  pen.getBytes_range_(at, [from, 1]);
}
// Tried on memory of our own before Discord's is touched.
function penWorks() {
  const page = Remote.dataWithLength_(FILL), at = Number(page.call("bytes"));
  if (!within(at, 16)) return false;
  const before = read(at, 24);
  try { put(at + 8, 0x5a); } catch (e) { return false; }
  const after = read(at, 24);
  return after.getUint8(8) === 0x5a && after.getUint32(4, true) === before.getUint32(4, true) && after.getUint32(12, true) === before.getUint32(12, true);
}
// Write one byte of the client, keep its neighbours as they were, and read the result back.
function setByte(c, which, value) {
  const at = c.client + which, was = read(at - 8, 24);
  if (was.getUint8(8) === value) return true;
  put(at, value);
  const now = read(at - 8, 24);
  return now.getUint8(8) === value && now.getUint32(0, true) === was.getUint32(0, true) && now.getUint32(4, true) === was.getUint32(4, true) && now.getUint32(12, true) === was.getUint32(12, true) && now.getUint32(16, true) === was.getUint32(16, true);
}

// ---------------- the switch ----------------
// What the bytes were before the block is kept twice: here, and in a small defaults suite of Discord itself, so that a
// restart of jinsb (not of Discord) can still put them back. A record is only trusted while its client is still
// found with the very same shape - handle, address, counts - so a freed client is never mistaken for a live one.
const KEY = "telemetry.v1", suite = () => Defaults.alloc().initWithSuiteName_("sunbird-lite");
const remembered = () => { try { const v = JSON.parse(String(suite().stringForKey_(KEY) || "")); return Array.isArray(v) ? v : []; } catch (e) { return []; } };
const remember = all => { try { suite().setObject_forKey_(JSON.stringify(all), KEY); } catch (e) { report("the original state could not be kept for a jinsb restart"); } };
const forget = () => { try { suite().removeObjectForKey_(KEY); } catch (e) { } };
const same = (c, r) => c.handle === r.handle && c.client === r.client && c.strong === r.strong && c.weak === r.weak && c.store === r.store && c.clock === r.clock;

let active = true, tries = 0, said = "";
function report(line) { if (line !== said) { said = line; log("telemetry: " + line); } }
function schedule(again) { if (again) after([1, 5, 15, 60, 120, 300][Math.min(tries++, 5)], reconcile); else tries = 0; }

// Bring the live clients to the state the switches ask for.
function reconcile() {
  let records = remembered();
  const want = active && !!pref("noTelemetry");
  let found; try { found = find(); } catch (e) { report(String(e)); schedule(want || records.length); return; }
  if (!want && !records.length) {
    if (found.complete && found.clients.some(c => c.stop === 1 && c.enabled === 0)) report("it is on, but where it came from is not known - close Discord to reset it");
    else report("off");
    schedule(false); return;
  }
  if (!found.complete && !records.length) { report("not active (" + found.why + ")"); schedule(want); return; }
  try { if (!penWorks()) { report("writing does not work here, nothing was changed"); schedule(want || records.length); return; } }
  catch (e) { report("writing does not work here: " + e); schedule(want || records.length); return; }
  let done = 0, stuck = 0, gone = 0, unknown = 0;
  if (want) {
    for (const c of found.clients) {
      let r = records.find(x => same(c, x));
      if (!r && c.stop === 1 && c.enabled === 0) { unknown++; continue; }    // already blocked, by whom is not known
      if (!r) { r = { handle: c.handle, client: c.client, strong: c.strong, weak: c.weak, store: c.store, clock: c.clock, stop: c.stop, enabled: c.enabled }; records.push(r); remember(records); }
      try {
        if (!setByte(c, STOP, 1)) throw Error("the batch gate did not stick");        // stop the preparation of batches first,
        if (!setByte(c, ENABLED, 0)) throw Error("the telemetry byte did not stick");  // then the client believes telemetry is off
        done++;
      } catch (e) { stuck++; log("telemetry: one client could not be changed: " + e); }
    }
    if (done) { said = ""; log("telemetry: blocked on " + done + " client(s)" + (stuck ? ", " + stuck + " failed" : "")); }
    else if (unknown) log("telemetry: " + unknown + " client(s) are blocked but their original state is unknown - close Discord to reset " + (unknown > 1 ? "them" : "it"));
    else report("not active (" + found.why + ")");
    schedule(want && !done && !unknown);
  } else {
    if (!found.complete) { report("could not check the client(s) yet (" + found.why + ")"); schedule(true); return; }
    const keep = [];
    for (const r of records) {
      const c = found.clients.find(x => same(x, r));
      if (!c) { gone++; continue; }                                          // the account went away, and its memory with it
      try {
        if (!setByte(c, ENABLED, r.enabled) || !setByte(c, STOP, r.stop)) throw Error("a byte did not go back");   // telemetry byte first, batches last
        done++;
      } catch (e) { stuck++; keep.push(r); }
    }
    if (keep.length) remember(keep); else forget();
    if (done || gone || stuck) { said = ""; log("telemetry: put back on " + done + " client(s)" + (gone ? ", " + gone + " had gone" : "") + (stuck ? ", " + stuck + " could not be restored - close Discord to reset " + (stuck > 1 ? "them" : "it") : "")); }
    schedule(!!keep.length);
  }
}
onSwitch(on => { active = on; reconcile(); });
onPrefs(reconcile);
after(2, reconcile);

// no-haptics: every feedback generator of UIKit does nothing.
const quiet = [
  ["UIImpactFeedbackGenerator", "impactOccurred"], ["UIImpactFeedbackGenerator", "impactOccurredWithIntensity:"],
  ["UIImpactFeedbackGenerator", "impactOccurredAtLocation:"], ["UIImpactFeedbackGenerator", "impactOccurredWithIntensity:atLocation:"],
  ["UISelectionFeedbackGenerator", "selectionChanged"], ["UISelectionFeedbackGenerator", "selectionChangedAtLocation:"],
  ["UINotificationFeedbackGenerator", "notificationOccurred:"], ["UINotificationFeedbackGenerator", "notificationOccurred:atLocation:"],
].map(([c, sel]) => always(c, sel, 0));
function apply() { for (const turn of quiet) turn(!!pref("noHaptics")); }
apply();
onPrefs(apply);
log("Sunbird Lite is in Discord");
