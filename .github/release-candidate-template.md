# {{TAG}}

## Release scope

Stable releases require Web, Windows, macOS, Linux and Android, all verified at the same public version and source SHA. A scoped prerelease may include only verified targets and must disclose omissions.

## Downloads and evidence

For each included target, provide a verified delivery link, architecture, common version, signing status, SHA-256 and the matching CI and platform acceptance evidence. Keep unverified builds in CI.

- Public version: `{{VERSION}}`
- Source: `{{SOURCE_COMMIT}}`
- Comparison against previous published tag: `{{COMPARE_URL}}`
- Stable offline preflight: `node project/verify-coordinated-release.cjs <manifest.json> <candidate-directory>`

## Changes and limitations

Use English for the public GitHub notes. List only verified changes and include relevant installation or recovery instructions.

[Release policy](../docs/release-policy.en.md)
