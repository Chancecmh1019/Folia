# Folia v0.0.1-dev.5

Changes in Folia v0.0.1-dev.5 since v0.0.1-dev.4.

## Features

- `feat(updates):` Notify and download desktop updates
  Desktop checks periodically for eligible releases and can download an installer in the background and verify its SHA-256. Installation still requires a manual action.
- `feat(ytm):` Add redacted sign-in diagnostics
  Show session status for troubleshooting without exposing cookies or tokens. The sign-in policy is unchanged.
- `feat(docs):` Refresh the four-language project pages
  Refresh the English, Traditional Chinese, Japanese and Korean README pages with light and dark artwork and clearer guide and download entry points.

## Fixes

- `fix(library):` Localize YouTube Music library labels
  Built-in Uploads and Liked Music follow the interface language in library cards, shortcuts and collection headings. User-created playlist names are preserved, and YouTube Music Uploads are distinct from other providers’ cloud drives.
- `fix(ytm):` Keep library and saved Mixes tied to the signed-in account
  Use account-scoped library requests, isolate playlist pagination by account, and check the original account before reopening saved Mixes after a restart. Personalization has not been tested with a real account.
- `fix(ytm):` Revalidate restored private uploads
  When reopening a private upload, check ownership through the current account’s paginated uploads. Playback with a real account is still unverified.
- `fix(backup):` Preserve legacy Ponder backup data
  Keep the legacy Ponder preference through backup and restore.
- `fix(desktop):` Register existing metadata and language settings
  Register the existing desktop metadata channels and the metadata-language preference.
- `fix(i18n):` Align Traditional Chinese tool messages and documentation
  Use Traditional Chinese wording in development diagnostics and triage replies. Align manifest test expectations with the localized messages.
- `fix(sync):` Update the optional sync server dependency
  Pin the optional sync server to Hono 4.13.26. The four player downloads do not add a new sync service.

## Platform scope

- `scope(release):` Keep platform and account limits explicit
  Targets Windows x64, macOS Apple silicon, Linux x64 and Web. This release does not add guest YouTube Music streaming or unattended installation.
