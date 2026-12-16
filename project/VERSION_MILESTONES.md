# Folia version milestones

Plan the next number only after confirming the current release is published. Before committing a version change, check the independent repository's tags and releases and confirm that the candidate warrants the number.

| Milestone | Meaning | Release criteria |
| --- | --- | --- |
| `v0.0.1` | First installable independent release | One verified source commit and version for Web, Windows, macOS, Linux, and Android; basic playback, package integrity, install and profile safety. Document where platform capabilities differ. |
| `v0.1.0` | First substantial compatible feature milestone | Ship a coherent user-facing step beyond the initial release, such as a more complete library and metadata workflow. Keep existing data compatible and verify the affected platforms. |
| `v1.0.0` | Mature, supported stable line | Define supported capabilities, make routine use reliable, and verify migration, signed updates where supported, backup and recovery. A larger version number is not a substitute for those checks. |

Use consecutive patch numbers for compatible fixes, such as `v0.0.2`. When a new candidate merits a public test release, use that upcoming version and an ordered suffix, such as `v0.0.2-dev.1`. Do not create a version for every commit, reuse a published tag or skip numbers without a documented reason. The numeric version must match the package, lockfile, platform metadata, notes and artifacts.

Checking for a published update and installing it in the app are separate. Desktop startup notifications read only this distribution's public stable GitHub Releases. Development tags such as `v0.0.1-dev.1` are offered separately through an explicit test-build check. Looking at or downloading a test build does not change the default stable feed or permit a downgrade. In-app downloads and installation remain gated until signed artifacts, trusted metadata, normal upgrade and rollback are verified. Web deployments and the native Android package have their own delivery paths.
