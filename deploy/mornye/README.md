# Private Mornye origin for Folia Web on-demand playback

This is an opt-in backend for a dedicated, approved remote audio source. It uses Mornye 2.3.7's real OpenSubsonic on-demand callbacks, not its default downloads. No tracks are imported or fetched during search. The first play fetches the exact approved recording, validates its length, media type and SHA-256, and serves it to the browser. Subsequent requests use the cache. The service does not make Spotify, YouTube Music or SoundCloud audio available by default.

Only search, lookup, stream and ping methods are enabled. The private instance requires a dedicated OpenSubsonic API key even when the Folia website does not require a visitor login. Do not expose this instance or the Mornye admin UI directly to visitors.

## Deployment prerequisites

- Use an isolated instance, a private persistent volume, **one** application worker, HTTPS and upstream rate/traffic limits. Keep the private API key out of HTTP request logs (including proxy and tracing tools); use `uvicorn --no-access-log`. Only the Folia gateway should be able to connect. Install the reviewed, exact Mornye 2.3.7 package and its verified dependencies in that environment.
- Set `MORNYE_SUBSONIC_API_KEY` (at least 32 characters), `MORNYE_DB_PATH` (dedicated database on the volume), `FOLIA_MORNYE_ON_DEMAND_CACHE` (private writable cache path), `FOLIA_MORNYE_ON_DEMAND_MEDIA_ORIGIN` (one origin serving approved HTTPS audio files), and `FOLIA_MORNYE_ON_DEMAND_CATALOG` (JSON metadata file). Do not set `MORNYE_SUBSONIC_PASSWORD` here.
- The catalog contains approved remote file descriptors only. Required fields: a stable 22-character alphanumeric `id`, `title`, `artist`, `duration_ms`, same-origin `path` (no URL, query or fragment), exact `bytes` and lowercase hex `sha256`. `album` is optional. Rights and availability must be provisioned explicitly; a searchable title is not a grant to play it. Use a media origin reserved for these files.
- From this directory, launch the factory using `uvicorn on_demand:create_app --factory --workers 1 --no-access-log` behind the private HTTPS ingress. The cache has a hard 256 MiB cap and two concurrent acquisitions. At the cap it refuses new files rather than deleting active streams; rotate cache safely during maintenance or use a fresh dedicated volume. Keep disk alerts and a volume quota in place.
- Give the Folia gateway this origin and its key through the existing server-side `FOLIA_MORNYE_ORIGIN` and `FOLIA_MORNYE_API_KEY` variables. Set `FOLIA_MORNYE_MODE=on-demand` and `FOLIA_MORNYE_PUBLIC=true` only for that dedicated, approved origin. Do not configure `FOLIA_MORNYE_PUBLIC_TRACK_IDS` in this mode. Apply public rate/traffic limits to `/api/public-library/*` before activation.
- Local qualification: `python -m unittest discover -s deploy/mornye -v` from the repository root, using a reviewed Mornye 2.3.7 environment. It requires no actual provider account or music catalog. Set an isolated home for tests.

A successful candidate test with original audio does not indicate that any external consumer service is enabled or authorized.

## Cloud-only deployment choices

A Folia operator does not need a home server. The existing Vercel gateway can
serve the Web UI's catalog API and hold private server-side configuration.
The unmodified, stateful Mornye origin is a separate concern: this factory
requires a persistent SQLite database and writable media cache. Vercel's
[container deployment](https://vercel.com/kb/guide/docker-on-vercel-vs-render)
runs bounded functions; it is not a persistent volume. Use a managed container
host with a persistent disk if the exact Mornye runtime and OpenSubsonic API
are required. Keep the admin interface private.

If all services must stay on Vercel, build a separate catalog adapter instead
of running Mornye unchanged. Serve approved metadata from managed storage;
serve approved media from object storage using scoped URLs and byte ranges,
not by buffering full recordings in a function. This design would retain
Folia guest search/playback but not Mornye's downloader or writeable
OpenSubsonic library. A rights-cleared catalog remains a prerequisite for
either option. Do not enable download extensions, shared credentials, or
upstream authentication bypass on a public Folia instance.
