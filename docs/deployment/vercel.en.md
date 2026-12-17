# Host the Folia Web app on Vercel

[繁體中文](vercel.md) · **English** · [日本語](vercel.ja.md) · [한국어](vercel.ko.md)

This configuration is for [Chancecmh1019/Folia](https://github.com/Chancecmh1019/Folia). It builds the browser frontend and retains the existing API entry points. It does not build desktop or mobile installers or supply music accounts or provider services.

## Connect GitHub

Open [Vercel's project import](https://vercel.com/new/import) and select **Chancecmh1019/Folia**, not upstream. First verify that the branch contains [this distribution's Vercel configuration](../../vercel.json). Select the repository root, not `public/` or `dist/`, and use a Node.js 24-compatible environment.

GitHub pushes and merges do not deploy automatically. GitHub Actions still verifies the code. When a web preview or release is needed, create a deployment for the full commit SHA in the connected Vercel project and check its environment and access settings. Verify that same commit in a protected preview before promoting it to production. The initial Vercel import may deploy immediately; check access settings first. See [Git deployment settings](https://vercel.com/docs/project-configuration/git-configuration) and [promoting a deployment](https://vercel.com/docs/deployments/promoting-a-deployment).

## Services and routing

`folia-one` builds and serves the website and guide with Vite. The Express service `folia-one-gateway` receives the existing same-origin QQ, lyrics, and optional AI routes. QQ and lyrics requests use the Vercel runtime binding `FOLIA_WEB_API_URL` to reach private `folia-one-api`. Do not set the binding manually or expose it through `VITE_*`. This setup excludes the Windows wallpaper helper, Docker backend, and sync server. Restrict site access before enabling paid AI features.

## Build the frontend first, then configure providers

No provider or AI key is required to check the frontend. An unconfigured provider is not a working playback source.

Set the server-only `FOLIA_KUGOU_CATALOG_ORIGIN` to an authorized HTTPS catalog service in a protected preview. Use an origin only, without a path, credentials or query string. `GET /api/kugou-catalog/search` supports song, album and public playlist search. It does not forward account credentials or support sign-in, playback or lyrics. Do not use it as the full provider’s `VITE_KUGOU_API_BASE`. Set `VITE_KUGOU_GUEST_CATALOG=true` and rebuild that same preview to enable the guest catalog in the existing KuGou search view. It is off by default. A configured full provider still takes precedence.

Set `FOLIA_KUGOU_GUEST_CATALOG=true` on the Vercel gateway to enable guest search, or `false` to turn it off. The gateway’s `/runtime-config.js` exposes only the switch, not the catalog service URL. Redeploy the gateway after changing it; no frontend rebuild is needed. The switch stays off if the catalog origin is missing or invalid.

- KuGou: set `VITE_KUGOU_API_BASE` to a reachable, authorized provider service you manage. For an authorized KuGou backend already exposed on this site, set a path such as `/api/kugou` in `musicApiBases.kugou` in `/runtime-config.js` without rebuilding the frontend. This does not provision a backend. Do not include credentials or keys in this public configuration.
- QQ Music: use a verified API, or set `VITE_QQ_API_BASE=/api/qq` for the included Vercel handler and store `QQ_SESSION_SECRET` as a server-side secret on Vercel. Verify that `/api/qq/...` reaches the handler rather than the homepage. See the [QQ Music deployment reference](qq-vercel.en.md).
- AI is optional. Do not prefix `GEMINI_API_KEY` or `OPENAI_API_KEY` with `VITE_`, commit them, or post them publicly. Load external source modules only from reviewed sources. See the [example environment file](../../.env.example).

## Verify a deployment

Check the homepage, open `/guide/index.html`, switch among Traditional Chinese, English, Japanese, and Korean, and return to the player. For enabled APIs, verify real endpoint responses, sign-in, and playback with an authorized account. A visible page does not prove playback. Publish a Production URL only after confirming the Preview.

These instructions do not imply that the project already has a hosted URL. `npm run build` and `npm run preview` provide a local check but do not verify Vercel Functions or deploy the site.
