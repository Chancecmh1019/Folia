# Develop a Folium music provider

[繁體中文](source-start.md) · **English** · [日本語](source-start.ja.md) · [한국어](source-start.ko.md)

## Choose the right interface

A provider mod registers a new source in desktop Folia. To search enabled providers or read their lyrics, start with `folium.omni`. To provide a web source, follow the [web source guide](web-sources.en.md) instead of using the desktop entry point.

## Start with the offline fixture

Read the [complete sample manifest](../../dev/folium/sample-source-full/mod.json). The sample uses synthetic audio and test data without contacting external services or signing in. Run the check below from the repository root, then load the mod in a test environment using the [desktop development workflow](quickstart.en.md). Static checks do not verify playback.

```bash
npm run folium:check dev/folium/sample-source-full
```

## Register early and classify results

Declare `"folium": 2`, a `client` entry, and a nonempty `sources` array in `mod.json`. Export `export default function activate(folium)` and call `folium.sources.register` before its first asynchronous wait. Match the registered source ID to the manifest and list the required standard capability versions in `requires`.

Return an empty result only when it is confirmed. For network failures, timeouts, or unreadable upstream responses, throw a classified error with `folium.sources.error` so a temporary failure is not recorded as missing lyrics.

See the [source contract](../../src/mods/folium/sources/contract.ts) and [full provider reference](sources.md) for exact return types and capabilities.
