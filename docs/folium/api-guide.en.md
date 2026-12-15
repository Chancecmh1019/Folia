# Choose a Folium API and entry point

[繁體中文](api-guide.md) · **English** · [日本語](api-guide.ja.md) · [한국어](api-guide.ko.md)

## Check host compatibility

The current source implements Folium 2.2. Read `folium.host.folium` to find the version presented to your mod at runtime. If `mod.json` declares `"folium": 1`, a Folium 2 host still presents the 1.10 interface. Do not call 2.x members merely because the Folia app was updated. The app release and the Folium contract have separate versions.

## Choose the context and permissions

Export the `client` activation function as `export default function activate(folium)`. Use `folium.env.context` to distinguish the main window (`main`) from the video-export window (`export`). The context value `main` is not the manifest's `main` entry: that entry runs in the desktop Node.js main process and exports a function with `module.exports`. Add it only when you need main-process capabilities and load only mods you trust.

Declare permissions per operation. Playback control requires `playback.control`, but replacing the entire queue requires `playback.queue`. The former does not grant the latter. Verify that timers and listeners are cleaned up when a mod is disabled or reloaded.

## Find signatures and examples

See the [generated API reference](api.md) or the [type definitions](../../mods/folium.d.ts) for exact signatures. The generated reference and original contract comments retain their source language; regeneration overwrites manual edits. Start with the [mod quickstart](quickstart.en.md). The web preview does not verify desktop mod support.
