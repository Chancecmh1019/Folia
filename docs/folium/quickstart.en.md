# Develop your first Folium mod

[臺灣繁體中文](quickstart.md) · **English** · [日本語](quickstart.ja.md) · [한국어](quickstart.ko.md)

This example creates a lyric animation mod in a source checkout for development and testing. The Web preview archive does not include the development tools or run this desktop workflow.

## Create and check the mod

Prepare Node.js and dependencies as described in [Contributing](../../CONTRIBUTING.en.md). From the repository root:

```bash
npm run folium:new my-first-mod
npm run folium:check my-first-mod
```

The first command creates `mods/my-first-mod/` without overwriting an existing folder. IDs start with a lowercase ASCII letter or digit and may include hyphens after that.

- `mod.json` declares the mod ID, version, and entry point.
- `client.mjs` exports `activate(folium)` and registers the example animation, which centers the current lyric line.
- Editor completion comes from `mods/folium.d.ts`; the declaration file is not executed.

The second command checks the manifest, entry files, recognizable API use and permissions, and reports signature status. It does not execute the mod or prove that it mounts, works, or cleans up correctly.

## Verify in the development app

On a computer set up for desktop development, run `npm run dev:electron`. Reload under Settings → Mods and verify that the mod system is enabled. Enable `my-first-mod`, choose it in lyric styles, and play a track with lyrics. Verify that the display follows the active line. Reload after editing the files; if anything fails, check the mod's diagnostics first.

`ctx.onChange(draw)` updates the view when the active line, playback state, theme, or display settings change. Folia removes the listeners it manages; clean up any resources you create with `ctx.onDispose`. See the [Folium API](api.md) and [mod specification](../../mods/README.md). For provider integrations, read the [source mod guide](sources.md).
