# Host the Folia Web app on Vercel

[繁體中文](vercel.md) · **English** · [日本語](vercel.ja.md) · [한국어](vercel.ko.md)

This configuration is for [Chancecmh1019/Folia](https://github.com/Chancecmh1019/Folia). It builds the browser frontend and retains the existing API entry points. It does not build desktop or mobile installers or supply music accounts or provider services.

## Connect GitHub

Open [Vercel's project import](https://vercel.com/new/import) and select **Chancecmh1019/Folia**, not upstream. First verify that the branch contains [this distribution's Vercel configuration](../../vercel.json). Select the repository root, not `public/` or `dist/`, and use a Node.js 24-compatible environment.

Both services declare Express server entry points. Vite still builds the frontend and Vercel serves its static files through its CDN. Do not override the per-service build settings in the project dashboard.

Check the Production Branch before previewing. Vercel builds other connected branches as Previews. Selecting **Deploy** on the initial import can create a Production Deployment. Verify access settings before building or sharing anything you do not intend to make public. See the [Git integration](https://vercel.com/docs/git) and [Vite docs](https://vercel.com/docs/frameworks/frontend/vite).

## Services and routing

`folia-one` is the public service. The browser keeps using same-origin `/api/qq`, `/api/qq/…`, and `/api/lyric-proxy`; an app server function forwards these routes to private `folia-one-api`. Vercel injects `FOLIA_WEB_API_URL` at runtime. Do not set it manually or expose it through `VITE_*`. This setup excludes the Windows wallpaper helper, Docker backend, and sync server. Restrict access before enabling paid AI functionality.

## Build the frontend first, then configure providers

No provider or AI key is required to check the frontend. An unconfigured provider is not a working playback source.

- KuGou: set `VITE_KUGOU_API_BASE` to a reachable, authorized provider service you manage.
- QQ Music: use a verified API, or set `VITE_QQ_API_BASE=/api/qq` for the included Vercel handler and store `QQ_SESSION_SECRET` as a server-side secret on Vercel. Verify that `/api/qq/...` reaches the handler rather than the homepage. See the [QQ Music deployment reference](../qq-music-deployment.md).
- AI is optional. Do not prefix `GEMINI_API_KEY` or `OPENAI_API_KEY` with `VITE_`, commit them, or post them publicly. Load external source modules only from reviewed sources. See the [example environment file](../../.env.example).

## Verify a deployment

Check the homepage, open `/guide/index.html`, switch among Traditional Chinese, English, Japanese, and Korean, and return to the player. For enabled APIs, verify real endpoint responses, sign-in, and playback with an authorized account. A visible page does not prove playback. Publish a Production URL only after confirming the Preview.

These instructions do not imply that the project already has a hosted URL. `npm run build` and `npm run preview` provide a local check but do not verify Vercel Functions or deploy the site.
