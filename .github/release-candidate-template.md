# {{TAG}}

## Release scope

Web, Windows, macOS, Linux, Android and iOS must all be ready at the same public version and source SHA. Mark the GitHub Release as a prerelease when appropriate. Do not publish an incomplete candidate.

## Downloads and evidence

For each of the six targets, provide a verified delivery link, architecture, common version, signing status, SHA-256 and the matching CI and platform acceptance evidence. Keep unverified builds in CI.

- Public version: `{{VERSION}}`
- Source: `{{SOURCE_COMMIT}}`
- Offline preflight: `node project/verify-coordinated-release.cjs <manifest.json> <candidate-directory>`

## Changes and limitations

Use English for the public GitHub notes. List only verified changes and include relevant installation or recovery instructions.

[Release policy](../docs/release-policy.en.md)
