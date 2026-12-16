# Folia repository layout

[繁體中文](repository-layout.md) · **English** · [日本語](repository-layout.ja.md) · [한국어](repository-layout.ko.md)

Start with the [documentation index](README.en.md), [contribution guide](../CONTRIBUTING.en.md), or [release policy](release-policy.en.md). Keep one shared interface for the web and desktop apps.

| Area | Location |
| --- | --- |
| Shared web and desktop UI, playback and lyrics | [Application](../src/), [Browser entry point](../index.html) |
| Public website guides and assets | [Public assets](../public/) |
| Web APIs and deployment | [API handlers](../api/), [TypeScript API sources](../api-ts/), [Vercel services](../deploy/vercel/), [Self-hosted services](../deploy/docker/) |
| Windows, macOS, and Linux | [Electron process and bridge](../electron/), [Platform packaging](../packaging/), [Build tools](../build/) |
| Android | [Native app and acceptance checks](../native/android/) |
| Music sources, plug-ins, and libraries | [Music sources](../sources/), [Plug-ins](../mods/), [Libraries](../packages/), [Shared code](../shared/) |
| Development and releases | [Development tools](../dev/), [Tests](../test/), [CI](../.github/workflows/), [Requirements and release checks](../project/), [Bilingual updates](../updates/) |

The Android app does not use the shared web UI. Keep compatibility layers, storage keys, licenses and author notices intact. Put README images in [documentation media](media/) and comparison-only images in [test fixtures](../test/fixtures/artwork-comparison/); neither belongs on the public website. See the [maintenance tool index](repository-layout.md#維護工具索引).
