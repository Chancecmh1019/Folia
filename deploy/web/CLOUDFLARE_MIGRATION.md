# Folia: full migration off Vercel

Do not alter other projects, account-level integrations, billing, or shared
storage. Do not delete, pause, or reassign the current Folia deployment until
the replacement passes acceptance and its backup is available.

1. Create a separate Cloudflare Worker for Folia with the same reviewed Git
   commit for code and static assets; start on its temporary `workers.dev`
   URL. Build Folia's existing Vite output, keep the generated build receipt,
   and deploy the repository's Worker alongside `dist`. Use Git-connected
   deployment or an approved GitHub Actions identity scoped to that Worker.
2. Exercise `/build-info.json`, `/runtime-config.js`, application deep links,
   existing service-worker updates and unknown API 404 responses. The
   build receipt should be JSON with the exact full Git SHA and
   `Cache-Control: no-store`, never the single-page app HTML. Workers
   Builds receives the SHA from the provider, not a guessed branch tip. Search and
   play per provider with an authorized tester; record real audio evidence
   separately from fixture results. QQ sessions, approved upstream KuGou,
   external Mornye and third-party credentials require their own new-host
   configuration. The Apple Music token route uses the same Web Crypto
   implementation on both hosts; keep it off until the intended HTTPS
   origin is configured and real sign-in and playback are qualified.
   The SoundCloud internal catalog module is not deployed. Do not proxy to
   Vercel as a fallback for a missing route.
3. Inventory Vercel project-specific secrets and data without exporting them
   into the repository. Set needed secrets separately on the replacement;
   do not change other projects' keys. Export Folia-only data where
   supported and test recovery. With a hostname change, browser-local
   library data and sessions stay isolated to the old origin; export or
   migrate supported data before retiring it, and have users reauthorize
   affected services on the new origin.
4. Use only Folia's own custom hostname, if available; the existing
   `vercel.app` hostname cannot be reassigned to Cloudflare. Update Folia's
   guide URL, release links and documentation after the replacement is ready.
   During cutover check live build SHA, CORS, auth callbacks and streaming
   ranges, and confirm no dependence on the old Folia Vercel deployment.
5. Only after acceptance, stop Folia's old deployments and examine which
   storage truly belongs only to Folia. Back up any such storage before
   removing data; never delete shared stores or make account-wide changes.
   Keep an independent rollback artifact that does not use the old host.

The full stateful Mornye runtime is not part of the free Cloudflare Worker.
It needs independent persistent hosting, or a separate catalog with approved
media stored on a non-Vercel origin. See [Cloudflare SPA
routing](https://developers.cloudflare.com/workers/static-assets/routing/single-page-application/)
and [Mornye hosting options](../mornye/README.md).
