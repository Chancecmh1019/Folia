# Folia {{TAG}}

{{INTRO}}

- Release channel: {{CHANNEL}}
- Source revision: [`{{SOURCE_COMMIT}}`]({{SOURCE_URL}})
- Full comparison: [`{{PREVIOUS_TAG}}` → `{{TAG}}`]({{COMPARE_URL}})

## Features

- `feat({{SCOPE}})`: {{USER_VISIBLE_CHANGE}}

## Fixes

- `fix({{SCOPE}})`: {{WHAT_CHANGED_AND_WHY}}

## Downloads and verification

| Platform | Architecture | Download | Signing or trust status | SHA-256 |
| --- | --- | --- | --- | --- |
| {{PLATFORM}} | {{ARCHITECTURE}} | [{{ARTIFACT_NAME}}]({{VERIFIED_ASSET_URL}}) | {{STATUS}} | {{SHA256}} |

- [Installation guide]({{INSTALLATION_URL}})
- [Checksums]({{CHECKSUMS_URL}})
- [Build and platform verification]({{VERIFICATION_URL}})

## Compatibility and known limitations

{{PLATFORM_SCOPE_PROVIDER_REQUIREMENTS_AND_KNOWN_LIMITATIONS}}

## Upgrade and rollback

{{DATA_PRESERVATION_AND_ROLLBACK_INSTRUCTIONS}}

Folia is an independent distribution of [chthollyphile/folia-major](https://github.com/chthollyphile/folia-major), licensed under AGPL-3.0. Original authorship and source history are retained.

<!-- Maintainer checklist: remove this comment and replace all placeholders before publishing.
Use English only for the GitHub Release body. Do not add a language heading or use emojis.
Use plain English after each feat(scope) or fix(scope) prefix. Omit empty sections.
For the first stable release, fold all relevant shipped preview changes into the body once,
then add intervening verified changes through the exact candidate. For later releases,
compare the prior published tag in the same channel. Never treat an unmerged PR as shipped.
Stable and Dev releases require Web, Windows, macOS, Linux and Android at one version and source SHA.
Dev tags use vX.Y.Z-dev.N only; list all cumulative changes in the same series without duplication.
A version-only Dev must say there are no new functional changes while retaining prior entries.
Publish only actual, verified downloads. Do not publish subsets.
Use node project/verify-coordinated-release.cjs <manifest.json> <candidate-directory> for the stable preflight.
Keep the app's localized notes aligned with the exact shipped version.
-->
