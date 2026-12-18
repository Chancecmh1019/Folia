# Folia Web：Cloudflare Pages 與 Workers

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
   separately from fixture results. QQ sessions, approved upstream KuGou
   and other authorized third-party services require their own new-host
   configuration. The Apple Music token route uses the same Web Crypto
   implementation on both hosts; keep it off until the intended HTTPS
   origin is configured and real sign-in and playback are qualified.
   The SoundCloud internal catalog module is not deployed. Do not proxy to
   previous host as a fallback for a missing route.
3. Inventory previous host project-specific secrets and data without exporting them
   into the repository. Set needed secrets separately on the replacement;
   do not change other projects' keys. Export Folia-only data where
   supported and test recovery. With a hostname change, browser-local
   library data and sessions stay isolated to the old origin; export or
   migrate supported data before retiring it, and have users reauthorize
   affected services on the new origin.
4. Use only Folia's own custom hostname, if available; the previous
   provider hostname cannot be reassigned to Cloudflare. Update Folia's
   guide URL, release links and documentation after the replacement is ready.
   During cutover check live build SHA, CORS, auth callbacks and streaming
   ranges, and confirm no dependence on the old Folia deployment.
5. Only after acceptance, stop Folia's old deployments and examine which
   storage truly belongs only to Folia. Back up any such storage before
   removing data; never delete shared stores or make account-wide changes.
   Keep an independent rollback artifact that does not use the old host.

See [Cloudflare SPA routing](https://developers.cloudflare.com/workers/static-assets/routing/single-page-application/) for static routing behavior.

## First isolated Cloudflare deployment

On 2026-12-18 (Taipei), the isolated Folia Worker test site
deployed `v0.0.1-dev.2` from exact Git commit
`d7d1135ef9cc4daaab579efaf563008e36500d16`. The live JSON build receipt
matched, runtime config was JavaScript and exposed only readiness flags,
and unknown API routes returned a JSON 404. The browser mounted Folia and
showed the candidate version. QQ anonymous search with limit 5 returned
five results for 周杰倫 from the real catalog; no QQ playback was tested.
Separate real Audius search selected a documented streamable test track and
HTML audio progressed past one second. Natural completion was not checked.
QQ sealed login had no secret configured, Apple Music was disabled,
KuGou's authorized catalog backend was missing, and the optional Mornye
library flag was off. This is a parallel test deployment, not the official
cutover or approval to retire any previous host project.

## Optional clean Pages hostname

Choose `folia.pages.dev` when available, otherwise try `folia-one.pages.dev`.
Do not change the account-wide `workers.dev` subdomain. Create a separate
Pages project from the reviewed Git revision. Run the Folia build at the
repository root and use `dist` as the output directory. This repository
uses the dashboard for Pages configuration; the root Wrangler file instead
configures the existing Worker.

Add the Pages service binding `FOLIA_WORKER` to the established Cloudflare
Worker `folia`. The generated `_routes.json` reserves only API, runtime and
receipt requests; the frontend and other static files are served directly.
The Pages receipt describes its own bundle, not the Worker behind it.
Test both revisions, redirects and actual media before adopting the Pages
URL. The binding sends the original request so provider authorization may
require the new HTTPS origin and browser sessions may need fresh login.
Do not point the binding at previous host or an external URL.

### Short Pages hostname acceptance evidence

The [short Pages test hostname](https://folia-one.pages.dev/) returned
`v0.0.1-dev.2` and full Pages SHA `4425cc76557432f59d1f7d9d9927bda519f163df`.
After adding the project-scoped `FOLIA_WORKER` service binding and rebuilding
that same source, runtime configuration returned JavaScript and unknown APIs
returned a JSON 404; neither response used previous host. Live QQ guest search
`PENTAGON Coward` returned five results with PENTAGON's
`겁쟁이 (Coward)` first. This is catalog evidence, not proof of recording
edition or verified full playback for that song. QQ login remains unconfigured.
Separately, the original Cloudflare Worker URL played Audius track `8ZozM6O`
in an unsigned Chromium session to the natural end at 48.4815 seconds.
An independent signed-out Chromium run on the Pages URL searched for the
same recording and also reached natural completion at 48.4815 seconds.
These runs do not establish playback for every Audius recording or another
provider. Audius was subsequently removed from the source and future builds at the maintainer’s request; the above is historical. The original Worker test URL was not changed. The former public production site was separately paused at the maintainer’s request; the Cloudflare site remained reachable.

## Validate the dev.2 branch without replacing production

A production build pinned to an approved SHA will reject any other commit
before running Vite. This happened to the Pages build for `784deba`; adding
npm lifecycle permissions or retrying the same deployment does not resolve
the mismatch. Keep the current production pin in place while changes are
still being reviewed.

Use the read-only Folia Integration Build check on the same-repository
`engineering/dev2-parity-validation` PR to test the exact candidate and
produce a Web artifact. It does not include native installer validation
or publish to Cloudflare. If a hosted preview is needed, use a separate
non-production Pages project or preview branch and configure the preview
Worker binding there. Advance the Production SHA pin only after candidate
review and release approval, then verify the Pages and Worker receipts.
