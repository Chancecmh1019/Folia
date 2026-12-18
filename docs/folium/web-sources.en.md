# External web music source modules (Web and Docker)

[繁體中文](web-sources.md) · **English** · [日本語](web-sources.ja.md) · [한국어](web-sources.ko.md)

The web app does not run desktop mods. Site maintainers can add a V1 ES module when they build or deploy the site. For the desktop integration, see the source-module guide.

[Folium sources](sources.md) · [Cloudflare](../../deploy/web/CLOUDFLARE_MIGRATION.md) · [Docker](../../deploy/docker/README.md)

## Deployment configuration

Use a build-time JSON array for static hosting and Cloudflare. Rebuild after changes. The example addresses are placeholders, not a working provider.

```env
VITE_FOLIA_WEB_SOURCES=[{"module":"https://source.example/_folia/web.mjs","apiBase":"https://source.example"}]
```

Docker uses `FOLIA_EXTRA_SOURCES=<id>=<upstream>` to add `webSources` to `/runtime-config.js` and proxy `/<id>/` to the service, which must serve the module at `/_folia/web.mjs`. Docker configuration precedes build configuration; the first entry for a module URL wins. `module` accepts a page-relative path or an HTTP(S) URL. `apiBase` accepts a same-origin absolute path or an absolute HTTP(S) URL, not `//host`; trailing slashes are removed.

## Module contract V1

```ts
export const foliaWebSource = 1;
export const manifest = { /* mod.json */ };
export const locales = { en: { /* ... */ } };
export function createSource(env) { /* FoliumSourceDef or FoliumSourceDef[] */ }
```

The manifest follows desktop `mod.json`: include `id`, `name`, `version`, and at least one entry in `sources`. Module IDs match `[a-z0-9][a-z0-9-]*`; source IDs match `[A-Za-z0-9][A-Za-z0-9_-]{0,63}` and are used without a module prefix. A source name can be a string or per-language map, with optional `requires` and `keepForMatching`. Supply language tables independently; the app does not derive Traditional Chinese from Simplified Chinese.

`createSource(env)` returns a definition or an array. Every ID must be declared; if one definition fails validation, the module registers no sources. The environment supplies `modId`, `text`, `translate`, `error`, `isPureMusicText`, `pageStore`, and `web.apiBase`. There is no desktop main process: `env.call` is unavailable.

[Types](api.md#foliumsourcedef) · [Loader](../../src/services/onlineMusic/web/externalWebSources.ts) · [Configuration parser](../../src/services/onlineMusic/web/externalWebSourceConfig.ts)

## Loading, troubleshooting, and access

Browser imports run in parallel with a 15-second timeout per module; registration follows config order. Startup and session recovery initially wait up to three seconds. A failed entry does not stop others. Consult `[ExternalWebSources]` logs. Module and source IDs cannot duplicate an already registered or bundled source.

Bundle dependencies with the module. Use HTTPS modules on HTTPS sites. Cross-origin module and API servers must permit the site origin; serve the module with a JavaScript MIME type. If you set CSP, allow only the origins you need in `script-src` and `connect-src`. A ZIP or forced-download attachment is not an ES module URL.

An external ES module runs in the page context and can access the local data that page can read. It is not a desktop sandbox. Load only reviewed, trusted modules, and never put credentials in build-time frontend variables.

## Anonymous lyric fallback

The browser uses the same-origin `/api/lyric-proxy` endpoint. Cloudflare Pages forwards that path to the bound Folia Worker; plain static hosting does not deploy this endpoint. Web defaults are QQ Music and KuGou; desktop and Docker also include NetEase. If setting `FOLIA_LYRIC_FALLBACK_PLATFORMS`, keep build and backend values identical (comma-separated; empty disables fallback). An integration for a built-in fallback provider must use the host’s track ID format.
