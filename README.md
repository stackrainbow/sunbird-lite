# Sunbird Lite

Sunbird's privacy features for Discord's native (Phoenix) iOS client, as a
[jinsb](https://github.com/34306/jinsb) tweak — no fork, no new app: it runs inside
the jinsb you already have and works on the Discord you already have installed.

## Add it

In jinsb, add this one source:

```
https://raw.githubusercontent.com/stackrainbow/sunbird-lite/main/source.json
```

Install **Sunbird Lite**, then force-close Discord, reopen it and inject. The
tweak's switches live in jinsb's Tweaks tab, under Sunbird Lite.

## What it does

- **Block telemetry** — Discord's own Rust client sends "science" events and a
  metrics poll without going through NSURLSession, so no request hook ever saw
  them. This switches off the client's own two gates, inside its memory: one
  byte stops batches from being prepared, one makes the client behave as if
  telemetry were not enabled. The client is found through the live object
  graph, the exact build is checked before anything is written, one byte at a
  time is written and read back, and both bytes are put back — exactly as they
  were — when the switch goes off. A restart of jinsb does not lose the
  original values; a restart of Discord resets them by itself. An unsupported
  build, a guest that is not signed in, a state that does not add up: nothing
  is written, and the log says why.
- **Strip trackers from pasted and copied links** — the clear-urls rules,
  applied when you paste, before you send.
- **Fix embeds** — X/Twitter, Instagram and TikTok links are rewritten to their
  mirror hosts as you paste them; custom mirrors and other rewrites can be set.
- **No haptics** — every UIKit feedback generator does nothing.
- **Silent typing** (experimental) — caught where the Swift host hands the
  request to NSURLSession. This only sees requests that cross the app's main
  thread; if Discord sends from elsewhere, the indicator still goes out.

The telemetry switch is in-memory and lasts while Discord runs; the tweak
re-applies it when Discord starts. It cannot retract requests that were
already prepared or are in flight.

## Source

`tweaks/SunbirdLite/tweak.js` is the whole tweak; `source.json` is the built
source that the URL above serves, with the same script inline. The mocked
tests (`test/telemetry.mjs`, `test/test.mjs`) lay out a fake Discord in
buffers and check the lookup, the refusals, the byte writes and the
restoration, including a restart of jinsb while Discord stays alive.

Ported from [Sunbird](https://github.com/sunbird-tools/sunbird) (EUPL-1.2);
the licence is kept. Unofficial, not associated with either project.
