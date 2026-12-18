# Folia development, architecture, and deployment

[繁體中文](technical.md) · **English** · [日本語](technical.ja.md) · [한국어](technical.ko.md)

This document applies to the independent [Chancecmh1019/Folia](https://github.com/Chancecmh1019/Folia) distribution. Check [Folia Releases](https://github.com/Chancecmh1019/Folia/releases) for actual assets. The published preview is an archive of the Web frontend; no stable desktop or mobile installer has been published for this distribution. Upstream release channels, AUR packages, deployment buttons, and download links do not apply here.

## Develop from source

Use Node.js 24 as recorded in [.nvmrc](../.nvmrc). Run from the repository root. See [package.json](../package.json) for the script definitions.

```bash
npm ci --ignore-scripts
npm run dev
```

Run the type and test checks in [Contributing](../CONTRIBUTING.en.md) after making changes. To build and preview the browser frontend:

```bash
npm run build
npm run preview
```

`npm run preview` is for local verification. To host the Web frontend, serve `dist/` from a revision of this distribution you have reviewed. That step does not start a provider backend or API and does not create a GitHub Release. For Cloudflare API features, separately review [Cloudflare deployment](../deploy/web/CLOUDFLARE_MIGRATION.md) and the server entry points; uploading the static directory alone does not enable them.

## Providers and environment

See the [example environment file](../.env.example) for configuration. Seeing a provider interface does not mean that a provider has been connected.

| Variable | Purpose and conditions |
| --- | --- |
| `VITE_KUGOU_API_BASE`, `VITE_QQ_API_BASE` | Optional Web API origins. Require reachable and authorized provider services. |
| `VITE_FOLIA_WEB_SOURCES` | Optional list of external source modules. These run in the browser; load only reviewed and trusted modules. |
| `GEMINI_API_KEY`, `OPENAI_API_KEY` | Optional server-side keys. Keep them out of `VITE_*`, frontend archives, version control, and public logs. |

See [Web source modules](folium/web-sources.en.md), the [QQ Music deployment reference](qq-music-deployment.md), and the [Docker technical reference](../deploy/docker/README.md). Those deeper references still need individual review; they do not establish the availability of a hosted source, image, or public service for this distribution.

## Desktop development, integrations, and releases

`npm run dev:electron` starts a development environment once its dependencies are installed. It is not an installer. Desktop packaging remains gated by independent identity, data isolation, and coexistence testing. Web checks do not satisfy those requirements. Automatic updates remain disabled. See the [release policy](release-policy.en.md) for qualification and naming, and the [macOS safety guide](desktop/macos-app-damaged.en.md) for security warnings.

Use `npm run stage:client` for the local [Stage API test client](../test/manual/stage-client/README.md). Once enabled, the Electron [lyrics API](lyric-api.en.md) exposes `GET http://127.0.0.1:32109/v1/lyric` locally. Do not expose an unverified local interface to the Internet. Verify Linux panels and window-manager rules with the installed build and actual runtime identifiers rather than assuming upstream window classes.

## Where to read the code

| Area | Path |
| --- | --- |
| App, player, and queue | `src/App.tsx`, `src/components/app/playback/` |
| Settings, command palette, and interface locales | `src/components/modal/settings/`, `src/components/command-palette/`, `src/i18n/` |
| Lyrics and visualizers | `src/utils/lyrics/`, `src/components/visualizer/` |
| Local music, transitions, and providers | `src/services/localMusicService.ts`, `src/services/automix/`, `sources/` |
| Desktop process and packaging | `electron/`, `build/`, `packaging/` |

Documentation uses four languages. App locales are maintained separately; this documentation migration does not remove Simplified Chinese from the interface.

The [earlier documentation snapshot](https://github.com/Chancecmh1019/Folia/blob/360aeedd3720ed716789c8d6c0cdaa201e1e0f86/docs/technical.md) preserves historical upstream integration and Linux window-rule details. It is not current installation, update, or deployment guidance for this distribution.
